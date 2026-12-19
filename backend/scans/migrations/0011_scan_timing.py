from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('scans', '0010_scan_processing')]

    operations = [
        migrations.AddField('scan', 'started_at', models.DateTimeField(blank=True, null=True)),
        migrations.AddField('scan', 'stage_started_at', models.DateTimeField(blank=True, null=True)),
        migrations.AddField('scan', 'finished_at', models.DateTimeField(blank=True, null=True)),
    ]
