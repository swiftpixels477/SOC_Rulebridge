from django.contrib import admin

from .models import Finding, Rule, RuleEvent, Scan, ServerSettings


@admin.register(Scan)
class ScanAdmin(admin.ModelAdmin):
    list_display = ("filename", "created_at", "finding_count", "skipped_count")


@admin.register(Finding)
class FindingAdmin(admin.ModelAdmin):
    list_display = ("title", "severity", "host", "port", "protocol", "scan")
    list_filter = ("severity",)


@admin.register(Rule)
class RuleAdmin(admin.ModelAdmin):
    list_display = ("sid", "status", "deploy_status", "finding")
    list_filter = ("status", "deploy_status")


@admin.register(RuleEvent)
class RuleEventAdmin(admin.ModelAdmin):
    list_display = ("rule", "action", "ok", "user", "created_at")


@admin.register(ServerSettings)
class ServerSettingsAdmin(admin.ModelAdmin):
    # The encrypted password is left out of the admin on purpose.
    fields = ("user", "target_host", "server_host", "ssh_port", "ssh_username", "rules_path", "host_key")
    list_display = ("user", "server_host", "ssh_username", "updated_at")
