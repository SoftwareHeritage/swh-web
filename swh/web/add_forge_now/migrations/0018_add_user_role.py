# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("swh_web_add_forge_now", "0017_canonicalise_forge_urls"),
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
                    ("USER", "user"),
                ]
            ),
        ),
    ]
