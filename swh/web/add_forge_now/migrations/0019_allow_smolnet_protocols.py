# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

from django.db import migrations

from swh.web.add_forge_now.models import ForgeContactURLField


class Migration(migrations.Migration):

    dependencies = [
        ("swh_web_add_forge_now", "0018_add_user_role"),
    ]

    operations = [
        migrations.AlterField(
            model_name="forgecontacturl",
            name="url",
            field=ForgeContactURLField(),
        ),
    ]
