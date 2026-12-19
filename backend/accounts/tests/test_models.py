import secrets

import pytest
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction

pytestmark = pytest.mark.django_db
User = get_user_model()

# Random per run, so no credential-like literal is ever committed.
PW = secrets.token_urlsafe(16)


def test_create_user_normalises_email_and_hashes_the_secret():
    user = User.objects.create_user("  Analyst@Example.COM ", PW)
    assert user.email == "analyst@example.com"
    assert user.password != PW
    assert user.check_password(PW)
    assert not user.is_staff and not user.is_superuser


def test_login_field_is_email_and_there_is_no_username():
    assert User.USERNAME_FIELD == "email"
    assert not hasattr(User(email="a@example.com"), "username")


@pytest.mark.parametrize("email", ["", "   ", None])
def test_email_is_required(email):
    with pytest.raises(ValueError):
        User.objects.create_user(email, PW)


def test_email_uniqueness_is_case_insensitive_in_the_database():
    User.objects.create_user("a@example.com", PW)
    # bulk_create skips the manager, so only the DB constraint can stop this.
    with pytest.raises(IntegrityError):
        with transaction.atomic():
            User.objects.bulk_create([User(email="A@Example.com")])


def test_create_superuser_sets_flags():
    admin = User.objects.create_superuser("root@example.com", PW)
    assert admin.is_staff and admin.is_superuser


def test_create_superuser_rejects_non_staff():
    with pytest.raises(ValueError):
        User.objects.create_superuser("root@example.com", PW, is_staff=False)


def test_str_is_email():
    assert str(User(email="a@example.com")) == "a@example.com"
