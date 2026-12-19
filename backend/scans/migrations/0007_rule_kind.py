from django.db import migrations, models


class Migration(migrations.Migration):
    '''Rules come in two kinds again: Suricata (shipped) and Elastic (exported).
    Every existing rule is a Suricata rule.'''

    dependencies = [('scans', '0006_duplicates')]

    operations = [
        migrations.AddField(
            'rule',
            'kind',
            models.CharField(
                choices=[('suricata', 'Suricata'), ('elastic', 'Elastic')],
                default='suricata',
                max_length=8,
            ),
        ),
        migrations.RemoveConstraint('rule', 'rule_one_per_finding'),
        migrations.AddConstraint(
            'rule',
            models.UniqueConstraint(fields=('finding', 'kind'), name='rule_one_per_finding_kind'),
        ),
    ]
