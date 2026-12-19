"""Development overrides. Cookies, CSRF and headers stay strict (see base.py)."""
from .base import *  # noqa: F401,F403

DEBUG = True
SESSION_COOKIE_AGE = 12 * 60 * 60
