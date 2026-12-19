"""Shared pytest fixtures."""
import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def _clear_cache():
    """Throttle counters live in the cache; keep tests independent."""
    cache.clear()
    yield
    cache.clear()


@pytest.fixture(autouse=True)
def _ai_off(settings):
    """Tests never call the real AI proxy, whatever .env says. AI tests turn it on themselves."""
    settings.AI_API_URL = ""
    # Uploads write their rules in the request, as the worker would, so tests see them.
    settings.SCANS_INLINE = True
