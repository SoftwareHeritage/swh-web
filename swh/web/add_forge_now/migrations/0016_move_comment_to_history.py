# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

import warnings

from django.conf import settings
from django.db import migrations

from swh.web.add_forge_now.models import RequestStatus


def _move_forge_contact_comment_to_history(apps, schema_editor):
    Request = apps.get_model("swh_web_add_forge_now", "Request")
    History = apps.get_model("swh_web_add_forge_now", "RequestHistory")
    for request in Request.objects.all():
        submission = History.objects.filter(request=request).order_by("id").first()
        if (
            submission
            and submission.new_status == RequestStatus.PENDING.name
            and not submission.text
        ):
            submission.text = request.forge_contact_comment
            submission.save()
        else:
            error = f'initial submission message "{submission}" should exist'
            if submission:
                error += f' and id "{submission.id}" should be positive'
                error += f' and new status "{submission.new_status}" should be PENDING'
                error += f' and text "{submission.text}" should be empty'
            if getattr(settings, "AFN_COMMENT_TO_HISTORY_MIGRATION_ERRORS", True):
                raise ValueError(error)
            else:
                warnings.warn(error, RuntimeWarning)


class Migration(migrations.Migration):
    dependencies = [
        ("swh_web_add_forge_now", "0015_forge_contact_url"),
    ]

    operations = [
        migrations.RunPython(
            _move_forge_contact_comment_to_history, migrations.RunPython.noop
        ),
        migrations.RemoveField(
            model_name="request",
            name="forge_contact_comment",
        ),
    ]
