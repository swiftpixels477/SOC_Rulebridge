"""Production settings. DEBUG off, short idle timeout."""
from .base import *  # noqa: F401,F403

DEBUG = False
# Rolling idle timeout: 30 minutes since the last request.
SESSION_COOKIE_AGE = 30 * 60
SESSION_SAVE_EVERY_REQUEST = True
