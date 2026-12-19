"""Select settings by DEPLOYMENT_TARGET. Unset means PRODUCTION (strict)."""
from decouple import config

_TARGET = config("DEPLOYMENT_TARGET", default="PRODUCTION").upper()

if _TARGET == "DEVELOPMENT":
    from .dev import *  # noqa: F401,F403
elif _TARGET == "PRODUCTION":
    from .prod import *  # noqa: F401,F403
else:
    raise RuntimeError(
        "DEPLOYMENT_TARGET must be DEVELOPMENT or PRODUCTION, got %r" % _TARGET
    )
