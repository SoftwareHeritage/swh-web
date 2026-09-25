# Copyright (C) 2024-2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

from functools import partial

from django.db import migrations

from . import _canonicalise_forge_urls


class Migration(migrations.Migration):
    dependencies = [
        ("swh_web_add_forge_now", "0008_turn_request_forge_url_into_url_field"),
    ]

    operations = [
        migrations.RunPython(
            partial(_canonicalise_forge_urls, tsv="swh-afn-urls-canonicalise.txt"),
            migrations.RunPython.noop,
        )
    ]
