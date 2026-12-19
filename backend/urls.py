"""Root URL routing. Apps expose API endpoints only, under <app>/api/."""
from django.contrib import admin
from django.db import OperationalError, connection
from django.http import JsonResponse
from django.urls import include, path
from django.views.decorators.http import require_GET


@require_GET
def health(request):
    """Liveness plus database reachability. Reveals nothing else."""
    try:
        connection.ensure_connection()
    except OperationalError:
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("accounts/api/", include("accounts.api.urls")),
    path("scans/api/", include("scans.api.urls")),
    path("system/api/health/", health),
]
