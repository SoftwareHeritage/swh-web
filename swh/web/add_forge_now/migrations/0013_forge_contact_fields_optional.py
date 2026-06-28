# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("swh_web_add_forge_now", "0012_add_request_history_actor_role_pipeline"),
    ]

    operations = [
        migrations.AlterField(
            model_name="request",
            name="forge_contact_name",
            field=models.TextField(blank=True),
        ),
        migrations.AlterField(
            model_name="request",
            name="forge_contact_email",
            field=models.EmailField(blank=True),
        ),
    ]
