import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
from django.db.models import F


def remember_live_text(apps, schema_editor):
    Rule = apps.get_model('scans', 'Rule')
    Rule.objects.filter(deploy_status='deployed').update(deployed_text=F('text'))


class Migration(migrations.Migration):
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('scans', '0004_drop_elastic_rules'),
    ]

    operations = [
        migrations.RemoveConstraint('rule', 'rule_unique_kind_sid'),
        migrations.RemoveConstraint('rule', 'rule_unique_finding_kind'),
        migrations.RemoveField('rule', 'kind'),
        migrations.RemoveField('rule', 'test_status'),
        migrations.RemoveField('rule', 'test_output'),
        migrations.RemoveField('rule', 'tested_at'),
        migrations.AddField(
            'rule', 'deployed_text', models.TextField(blank=True, default='')
        ),
        migrations.AddConstraint(
            'rule', models.UniqueConstraint(fields=('sid',), name='rule_unique_sid')
        ),
        migrations.AddConstraint(
            'rule', models.UniqueConstraint(fields=('finding',), name='rule_one_per_finding')
        ),
        migrations.RenameModel('SiemSettings', 'ServerSettings'),
        migrations.RenameField('serversettings', 'siem_host', 'server_host'),
        migrations.AlterField(
            'serversettings',
            'user',
            models.OneToOneField(
                on_delete=django.db.models.deletion.CASCADE,
                related_name='server_settings',
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.RunPython(remember_live_text, migrations.RunPython.noop),
    ]
