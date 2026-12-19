from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('scans', '0009_scan_content_hash')]

    operations = [
        migrations.AddField(
            'scan',
            'state',
            models.CharField(
                choices=[
                    ('queued', 'Queued'),
                    ('processing', 'Processing'),
                    ('ready', 'Ready'),
                    ('failed', 'Failed'),
                ],
                default='ready',
                max_length=10,
            ),
        ),
        migrations.AddField('scan', 'stage', models.CharField(blank=True, default='', max_length=40)),
        migrations.AddField('scan', 'progress_done', models.PositiveIntegerField(default=0)),
        migrations.AddField('scan', 'progress_total', models.PositiveIntegerField(default=0)),
        migrations.AddField('scan', 'notice', models.TextField(blank=True, default='')),
        migrations.AddField('scan', 'new_count', models.PositiveIntegerField(default=0)),
        migrations.AddField('scan', 'merged_count', models.PositiveIntegerField(default=0)),
    ]
