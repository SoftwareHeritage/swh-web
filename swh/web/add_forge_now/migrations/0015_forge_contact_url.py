# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

from django.db import migrations, models
import django.db.models.deletion


def _migrate_forge_contact_urls(apps, schema_editor):
    ContactEmails = apps.get_model("swh_web_add_forge_now", "ForgeContactEmail")
    ContactURLs = apps.get_model("swh_web_add_forge_now", "ForgeContactURL")

    for contact_email in ContactEmails.objects.all():
        name = contact_email.name
        email = contact_email.email
        url = ""

        if (name, email) == ("https://www.studip.de/kontakt", "unknown@example.org"):
            url = name

        if (name, email) == ("NerdVPN.de", "none@none.invalid"):
            url = "https://matrix.to/#/@weidenwiesel:nerdvpn.de"

        if url:
            contact_url = ContactURLs.objects.create(
                url=url, request=contact_email.request
            )
            contact_url.save()
            contact_email.delete()


class Migration(migrations.Migration):

    dependencies = [
        ("swh_web_add_forge_now", "0014_multiple_forge_contact_emails"),
    ]

    operations = [
        migrations.CreateModel(
            name="ForgeContactURL",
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
                        related_name="forge_contact_urls",
                        to="swh_web_add_forge_now.request",
                    ),
                ),
                ("url", models.URLField()),
            ],
            options={
                "db_table": "forge_contact_url",
            },
        ),
        migrations.RunPython(_migrate_forge_contact_urls, migrations.RunPython.noop),
    ]
