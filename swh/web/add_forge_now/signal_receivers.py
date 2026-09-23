# Copyright (C) 2022-2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

from email.message import EmailMessage
from typing import Type

from ..config import get_config
from ..inbound_email.signals import EmailProcessingStatus
from ..inbound_email.utils import (
    extract_future_recipients,
    extract_recipients,
    extract_senders,
    get_message_plaintext,
    get_pks_from_message,
)
from .apps import APP_LABEL
from .models import (
    ForgeContactEmail,
    Request,
    RequestActorRole,
    RequestHistory,
    RequestStatus,
)

IGNORE_ADDRESSES: set[str] = set()

IGNORE_DOMAINS = {
    "softwareheritage.org",
    "archive.softwareheritage.org",
    "inria.fr",  # FIXME: keep this?
}

IGNORE_USERNAMES = {
    "noreply",
    "no-reply",
    "no_reply",
    "daemon",
    "mailerdaemon",
    "mailer-daemon",
    "postmaster",
    "bounce",
}

IGNORE_USERNAME_PREFIXES = (
    "noreply+",
    "bounce+",
)


def handle_inbound_message(sender: Type, **kwargs) -> EmailProcessingStatus:
    """Handle inbound email messages for add forge now.

    This uses the from field in the message to set the actor for the new entry in the
    request history. We also unconditionally advance the status of requests in the
    ``PENDING`` or ``WAITING_FOR_FEEDBACK`` states.

    The message source is saved in the request history as an escape hatch if something
    goes wrong during processing.

    """

    message = kwargs["message"]
    assert isinstance(message, EmailMessage)

    base_address = get_config()["add_forge_now"]["email_address"]

    pks = get_pks_from_message(
        salt=APP_LABEL, base_address=base_address, message=message
    )

    if not pks:
        return EmailProcessingStatus.IGNORED

    for pk in pks:
        try:
            request = Request.objects.get(pk=pk)
        except Request.DoesNotExist:
            continue

        message_plaintext = get_message_plaintext(message)
        if message_plaintext:
            history_text = message_plaintext
        else:
            history_text = (
                "Could not parse the message contents, see the original message."
            )

        history_entry = RequestHistory(
            request=request,
            actor=str(message["from"]),
            actor_role=RequestActorRole.EMAIL.name,
            text=history_text,
            message_source=bytes(message),
        )

        new_status = {
            RequestStatus.PENDING: RequestStatus.WAITING_FOR_FEEDBACK,
            RequestStatus.WAITING_FOR_FEEDBACK: RequestStatus.FEEDBACK_TO_HANDLE,
        }.get(RequestStatus[request.status])

        if new_status:
            request.status = history_entry.new_status = new_status.name

        history_entry.save()
        # history_entry must be saved to have history.date set
        request.last_modified_date = history_entry.date
        request.save()

        contacts_email = ForgeContactEmail.objects.filter(request=request)
        emails = set(contact.email for contact in contacts_email)
        contacts_new = []

        for address in (
            extract_senders(message)
            + extract_recipients(message)
            + extract_future_recipients(message)
        ):
            if (
                address
                and (addr_spec := address.addr_spec)
                and addr_spec != request.submitter_email
                and addr_spec not in emails
                and addr_spec not in IGNORE_ADDRESSES
                and (domain := address.domain.lower())
                and domain not in IGNORE_DOMAINS
                and (username := address.username.lower())
                and username not in IGNORE_USERNAMES
                and not username.startswith(IGNORE_USERNAME_PREFIXES)
            ):
                emails.add(address.addr_spec)
                contacts_new.append(
                    ForgeContactEmail(
                        request=request, name=address.display_name, email=addr_spec
                    )
                )

        ForgeContactEmail.objects.bulk_create(contacts_new)

    return EmailProcessingStatus.PROCESSED
