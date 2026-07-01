# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

from django.db import migrations, models


def _migrate_history_pipeline_role(apps, schema_editor):
    RequestHistory = apps.get_model("swh_web_add_forge_now", "RequestHistory")
    RequestHistory.objects.filter(
        actor="addforgenowbot", actor_role="MODERATOR"
    ).update(actor_role="PIPELINE")


class Migration(migrations.Migration):

    dependencies = [
        ("swh_web_add_forge_now", "0011_add_issue_id_field"),
        ("swh_web_auth", "0010_create_pipeline_permission"),
    ]

    operations = [
        migrations.AlterField(
            model_name="requesthistory",
            name="actor_role",
            field=models.TextField(
                choices=[
                    ("MODERATOR", "moderator"),
                    ("SUBMITTER", "submitter"),
                    ("FORGE_ADMIN", "forge admin"),
                    ("EMAIL", "email"),
                    ("PIPELINE", "pipeline"),
                ]
            ),
        ),
        migrations.RunPython(_migrate_history_pipeline_role, migrations.RunPython.noop),
    ]
