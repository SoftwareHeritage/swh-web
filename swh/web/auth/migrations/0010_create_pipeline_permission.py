# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information


from django.db import migrations


def _create_pipeline_permission(apps, schema_editor):
    from swh.web.auth.utils import (
        ADD_FORGE_MODERATOR_PERMISSION,
        ADD_FORGE_PIPELINE_PERMISSION,
        get_or_create_django_permission,
    )

    User = apps.get_model("auth", "User")

    if pipeline := User.objects.filter(username="addforgenowbot").first():
        pipeline.user_permissions.remove(
            get_or_create_django_permission(ADD_FORGE_MODERATOR_PERMISSION)
        )
        pipeline.user_permissions.add(
            get_or_create_django_permission(ADD_FORGE_PIPELINE_PERMISSION)
        )
        pipeline.save()


class Migration(migrations.Migration):
    dependencies = [
        ("swh_web_auth", "0009_create_provenance_permission"),
    ]

    operations = [
        migrations.RunPython(_create_pipeline_permission, migrations.RunPython.noop),
    ]
