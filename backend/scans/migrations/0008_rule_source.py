from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('scans', '0007_rule_kind')]

    operations = [
        migrations.AddField(
            'rule', 'source', models.CharField(default='template', max_length=8)
        ),
    ]
