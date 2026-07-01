# Copyright (C) 2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

import json
from pathlib import Path
import re

issues_fn = Path(__file__).parent / "swh-afn-gitlab-issues.json"

request_re = re.compile(
    r"https?://archive\.softwareheritage\.org/admin/add-forge/request/(\d+)/"
)


def _get_gitlab_issues():
    import gitlab

    gl = gitlab.Gitlab("https://gitlab.softwareheritage.org")
    project_id = "swh/infra/add-forge-now-requests"
    project = gl.projects.get(project_id)
    keys = {"iid", "title", "description"}
    issues = project.issues.list(iterator=True)
    issues = [
        {k: v for k, v in issue.asdict().items() if k in keys} for issue in issues
    ]
    with open(issues_fn, "w") as issues_f:
        json.dump(issues, issues_f, indent=2)


def _map_gitlab_issues_to_requests():
    updates = {}
    with open(issues_fn, "r") as issues_f:
        for issue in json.load(issues_f):
            issue_id = issue["iid"]
            if issue["title"].startswith("[Add Forge Now] process ") and (
                request_ids := set(request_re.findall(issue["description"]))
            ):
                for request_id in request_ids:
                    if request_id not in updates:
                        updates[request_id] = issue_id
    return updates


def _add_gitlab_issue_id_to_requests(apps, schema_editor):
    updates = _map_gitlab_issues_to_requests()
    Request = apps.get_model("swh_web_add_forge_now", "Request")
    for add_forge_request in Request.objects.all():
        request_id = str(add_forge_request.id)
        if request_id in updates:
            add_forge_request.issue_id = updates[request_id]
            add_forge_request.save()


if __name__ == "__main__":

    import sys

    def usage():
        exit(f"Usage: {Path(__file__).name} download|parse")

    if len(sys.argv) != 2:
        usage()
    if sys.argv[1] == "download":
        _get_gitlab_issues()
    elif sys.argv[1] == "parse":
        _map_gitlab_issues_to_requests()
    else:
        usage()

else:

    from django.conf import settings
    from django.db import migrations, models

    class Migration(migrations.Migration):

        dependencies = [
            ("swh_web_add_forge_now", "0010_alter_request_forge_contact_comment"),
        ]

        operations = [
            migrations.AddField(
                model_name="request",
                name="issue_id",
                field=models.PositiveIntegerField(blank=True, null=True),
            ),
            *(
                (
                    migrations.RunPython(
                        _add_gitlab_issue_id_to_requests, migrations.RunPython.noop
                    ),
                )
                if getattr(settings, "AFN_ADD_PRODUCTION_GITLAB_ISSUE_IDS", True)
                else ()
            ),
        ]
