# Copyright (C) 2017-2026  The Software Heritage developers
# See the AUTHORS file at the top-level directory of this distribution
# License: GNU Affero General Public License version 3, or any later version
# See top-level LICENSE file for more information

"""
Django production settings for swh-web.
"""

from swh.web.config import DEFAULT_CONFIG, oidc_enabled

from .common import (
    CACHES,
    DEBUG,
    INSTALLED_APPS,
    MIDDLEWARE,
    REST_FRAMEWORK,
    SECRET_KEY,
    WEBPACK_LOADER,
    swh_web_config,
)
from .common import *  # noqa

INSTALLED_APPS.append("django_minify_html")

MIDDLEWARE = MIDDLEWARE + [
    "django_minify_html.middleware.MinifyHtmlMiddleware",
]

if cache_uri := swh_web_config.get("throttling", {}).get("cache_uri"):
    memcache_settings = {
        "BACKEND": "django.core.cache.backends.memcached.PyMemcacheCache",
        "LOCATION": cache_uri,
        "OPTIONS": {
            # sets the TCP_NODELAY flag on the connection’s socket
            "no_delay": True,
            # memcache/network errors are treated as cache misses
            "ignore_exc": True,
        },
    }
    CACHES.update(
        {
            "default": memcache_settings,
            "rate-limit": memcache_settings,
        }
    )

# Setup support for proxy headers
USE_X_FORWARDED_HOST = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# We're going through seven (or, in that case, 2) proxies thanks to Varnish
REST_FRAMEWORK["NUM_PROXIES"] = 2

db_conf = swh_web_config["production_db"]
if db_conf.get("name", "").startswith("postgresql://"):
    # poor man's support for dsn connection string...
    import psycopg

    with psycopg.connect(db_conf.get("name")) as cnx:
        db_conf["name"] = cnx.info.dbname
        db_conf["host"] = cnx.info.host
        db_conf["port"] = cnx.info.port
        db_conf["user"] = cnx.info.user
        db_conf["password"] = cnx.info.password


# https://docs.djangoproject.com/en/1.10/ref/settings/#databases
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": db_conf.get("name"),
        "HOST": db_conf.get("host"),
        "PORT": db_conf.get("port"),
        "USER": db_conf.get("user"),
        "PASSWORD": db_conf.get("password"),
    }
}

WEBPACK_LOADER["DEFAULT"]["CACHE"] = not DEBUG

if SECRET_KEY == DEFAULT_CONFIG["secret_key"][-1]:
    raise ValueError(
        "The SECRET_KEY value matches the development default, "
        "check the contents of SWH_CONFIG_FILENAME"
    )

browse_content_rate_limit = swh_web_config.get("browse_content_rate_limit", {})
RATELIMIT_ENABLE = browse_content_rate_limit.get("enabled", True)

if oidc_enabled():
    # disable django admin logs as keycloak user id overflows the
    # user id integer column in webapp database
    INSTALLED_APPS.append("django_admin_logs")
    DJANGO_ADMIN_LOGS_ENABLED = False

AFN_ADD_PRODUCTION_GITLAB_ISSUE_IDS = True
AFN_COMMENT_TO_HISTORY_MIGRATION_ERRORS = True
