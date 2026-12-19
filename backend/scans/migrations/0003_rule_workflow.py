import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def map_old_statuses(apps, schema_editor):
    Rule = apps.get_model('scans', 'Rule')
    Rule.objects.filter(status='approved').update(status='saved')
    Rule.objects.exclude(status='saved').update(status='draft')


class Migration(migrations.Migration):
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('scans', '0002_finding_ai_summary_finding_category'),
    ]

    operations = [
        migrations.RenameField('rule', 'decided_by', 'saved_by'),
        migrations.RenameField('rule', 'decided_at', 'saved_at'),
        migrations.AddField(
            'rule',
            'kind',
            models.CharField(
                choices=[('suricata', 'Suricata'), ('elastic', 'Elastic')],
                default='suricata',
                max_length=10,
            ),
        ),
        migrations.AddField('rule', 'edited', models.BooleanField(default=False)),
        migrations.AddField(
            'rule',
            'test_status',
            models.CharField(
                choices=[('untested', 'Untested'), ('passed', 'Passed'), ('failed', 'Failed')],
                default='untested',
                max_length=8,
            ),
        ),
        migrations.AddField('rule', 'test_output', models.TextField(blank=True, default='')),
        migrations.AddField('rule', 'tested_at', models.DateTimeField(blank=True, null=True)),
        migrations.AddField(
            'rule',
            'deploy_status',
            models.CharField(
                choices=[
                    ('not_deployed', 'Not Deployed'),
                    ('deployed', 'Deployed'),
                    ('failed', 'Failed'),
                ],
                default='not_deployed',
                max_length=12,
            ),
        ),
        migrations.AddField('rule', 'deploy_output', models.TextField(blank=True, default='')),
        migrations.AddField('rule', 'deployed_at', models.DateTimeField(blank=True, null=True)),
        migrations.AlterField(
            'rule', 'sid', models.PositiveIntegerField(blank=True, null=True)
        ),
        migrations.AlterField(
            'rule',
            'status',
            models.CharField(
                choices=[('draft', 'Draft'), ('saved', 'Saved')], default='draft', max_length=8
            ),
        ),
        migrations.AddConstraint(
            'rule',
            models.UniqueConstraint(fields=('kind', 'sid'), name='rule_unique_kind_sid'),
        ),
        migrations.AddConstraint(
            'rule',
            models.UniqueConstraint(fields=('finding', 'kind'), name='rule_unique_finding_kind'),
        ),
        migrations.CreateModel(
            name='RuleEvent',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('action', models.CharField(max_length=16)),
                ('ok', models.BooleanField(default=True)),
                ('detail', models.TextField(blank=True, default='')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('rule', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='events', to='scans.rule')),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ['id']},
        ),
        migrations.CreateModel(
            name='SiemSettings',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('target_host', models.CharField(blank=True, default='', max_length=64)),
                ('siem_host', models.CharField(blank=True, default='', max_length=64)),
                ('ssh_port', models.PositiveIntegerField(default=22)),
                ('ssh_username', models.CharField(blank=True, default='', max_length=32)),
                ('ssh_password_encrypted', models.TextField(blank=True, default='')),
                ('rules_path', models.CharField(default='/etc/suricata/rules/rulebridge.rules', max_length=255)),
                ('host_key', models.CharField(blank=True, default='', max_length=128)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('user', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='siem_settings', to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.RunPython(map_old_statuses, migrations.RunPython.noop),
    ]
