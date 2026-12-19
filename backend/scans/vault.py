'''Encrypts the SIEM SSH password at rest.

The key is derived from SECRET_KEY, so a copy of the database alone does not reveal it.
'''
import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


def _fernet():
    digest = hashlib.sha256(('rulebridge-siem-password:' + settings.SECRET_KEY).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def seal(value):
    return _fernet().encrypt(value.encode()).decode() if value else ''


def unseal(token):
    if not token:
        return ''
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        return ''
