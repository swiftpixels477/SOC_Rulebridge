from django.db import migrations


def drop_elastic(apps, schema_editor):
    '''Rules are Suricata only now: the SIEM reads Suricata's alerts by itself.'''
    apps.get_model('scans', 'Rule').objects.filter(kind='elastic').delete()


class Migration(migrations.Migration):
    dependencies = [('scans', '0003_rule_workflow')]

    operations = [migrations.RunPython(drop_elastic, migrations.RunPython.noop)]
