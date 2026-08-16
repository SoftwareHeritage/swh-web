# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

from django.db import migrations, models
import django.db.models.deletion


def _migrate_forge_contact_info(apps, schema_editor):
    AFNRequest = apps.get_model("swh_web_add_forge_now", "Request")
    ContactEmails = apps.get_model("swh_web_add_forge_now", "ForgeContactEmail")
    for afn_request in AFNRequest.objects.all():
        name = afn_request.forge_contact_name
        email = afn_request.forge_contact_email

        # Skip migrating bogus data
        if (name, email) in {
            ("N/A", "not@available.com"),
            ("None", "noreply@example.com"),
            ("Nune", "none@none.invalid"),
            ("Unknown", "none@example.invalid"),
        }:
            continue

        # Blank out bogus names
        if name in {
            # fmt: off
            email,
            "", " ",
            "N/A", "None",
            "Unknown", "unknown",
            "Info", "Information",
            "Hello",
            "Contact", "Contato", "Kontakt",
            "General Contact Info", "General Contact", "General inquiries", "General Requests",
            # fmt: on
        }:
            name = ""

        # Fix one bogus email address
        if (name, email) == ("AnnaArchivist", "you-know-better@example.com"):
            email = "AnnaArchivist@proton.me"

        contact_email = ContactEmails.objects.create(
            name=name, email=email, request=afn_request
        )
        contact_email.save()


class Migration(migrations.Migration):
    dependencies = [
        ("swh_web_add_forge_now", "0013_forge_contact_fields_optional"),
    ]

    operations = [
        migrations.CreateModel(
            name="ForgeContactEmail",
            fields=[
                (
                    "id",
                    models.AutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "request",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.DO_NOTHING,
                        related_name="forge_contact_emails",
                        to="swh_web_add_forge_now.request",
                    ),
                ),
                ("name", models.TextField(blank=True)),
                ("email", models.EmailField(max_length=254)),
            ],
            options={
                "db_table": "forge_contact_email",
            },
        ),
        migrations.RunPython(_migrate_forge_contact_info, migrations.RunPython.noop),
        migrations.RemoveField(
            model_name="request",
            name="forge_contact_name",
        ),
        migrations.RemoveField(
            model_name="request",
            name="forge_contact_email",
        ),
    ]
