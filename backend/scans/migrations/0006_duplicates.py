import django.db.models.deletion
from django.db import migrations, models

from scans.dedupe import finding_fingerprint, rule_signature


def fill_in(apps, schema_editor):
    '''Existing rows get their fingerprint and signature. Nothing is marked a duplicate.'''
    Finding = apps.get_model('scans', 'Finding')
    Rule = apps.get_model('scans', 'Rule')
    for finding in Finding.objects.all():
        finding.fingerprint = finding_fingerprint(
            finding.host, finding.port, finding.protocol, finding.cves, finding.title
        )
        finding.save(update_fields=['fingerprint'])
    for rule in Rule.objects.all():
        rule.signature = rule_signature(rule.text)
        rule.save(update_fields=['signature'])


class Migration(migrations.Migration):
    dependencies = [('scans', '0005_ship_flow')]

    operations = [
        migrations.AddField(
            'finding',
            'fingerprint',
            models.CharField(blank=True, db_index=True, default='', max_length=64),
        ),
        migrations.AlterField(
            'rule',
            'status',
            models.CharField(
                choices=[('draft', 'Draft'), ('saved', 'Saved'), ('duplicate', 'Duplicate')],
                default='draft',
                max_length=10,
            ),
        ),
        migrations.AddField(
            'rule',
            'duplicate_of',
            models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='duplicates',
                to='scans.rule',
            ),
        ),
        migrations.AddField(
            'rule',
            'signature',
            models.CharField(blank=True, db_index=True, default='', max_length=64),
        ),
        migrations.RunPython(fill_in, migrations.RunPython.noop),
    ]
