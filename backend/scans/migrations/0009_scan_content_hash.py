from django.db import migrations, models

from scans.dedupe import scan_fingerprint


def fill_in(apps, schema_editor):
    Scan = apps.get_model('scans', 'Scan')
    for scan in Scan.objects.all():
        prints = scan.findings.values_list('fingerprint', flat=True)
        scan.content_hash = scan_fingerprint(prints)
        scan.save(update_fields=['content_hash'])


class Migration(migrations.Migration):
    dependencies = [('scans', '0008_rule_source')]

    operations = [
        migrations.AddField(
            'scan',
            'content_hash',
            models.CharField(blank=True, db_index=True, default='', max_length=64),
        ),
        migrations.RunPython(fill_in, migrations.RunPython.noop),
    ]
