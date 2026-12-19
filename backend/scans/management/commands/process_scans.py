"""The scan worker: writes the rules of uploaded scans, one at a time, in the background."""
import logging
import signal
import time

from django.core.management.base import BaseCommand
from django.db import DatabaseError, close_old_connections, connection

from scans.models import Scan
from scans.processing import claim_next, process_scan

logger = logging.getLogger(__name__)
IDLE_SECONDS = 2


class Command(BaseCommand):
    help = 'Write the rules of queued scans (runs until stopped).'

    def add_arguments(self, parser):
        parser.add_argument('--once', action='store_true', help='Stop when nothing is queued.')

    def handle(self, *args, once=False, **options):
        self.running = True
        signal.signal(signal.SIGTERM, self._stop)
        self._wait_for_database()
        # A scan left half done by a stopped worker starts again. Its rules are only added
        # where missing, so nothing is written twice.
        Scan.objects.filter(state=Scan.State.PROCESSING).update(state=Scan.State.QUEUED)
        self.stdout.write('scan worker ready')
        while self.running:
            self._fresh_connection()
            try:
                scan_id = claim_next()
            except DatabaseError:
                if once:
                    raise
                logger.exception('scan worker: database error, retrying')
                time.sleep(5)
                continue
            if scan_id is None:
                if once:
                    return
                time.sleep(IDLE_SECONDS)
                continue
            try:
                process_scan(scan_id)
            except Scan.DoesNotExist:
                logger.info('scan id=%s was deleted while it was processed', scan_id)

    @staticmethod
    def _fresh_connection():
        # Drop a broken or old connection between scans. Not inside a transaction: the
        # tests run the worker inside theirs.
        if not connection.in_atomic_block:
            close_old_connections()

    def _stop(self, *_):
        self.running = False

    def _wait_for_database(self):
        while self.running:
            try:
                Scan.objects.exists()
                return
            except DatabaseError:
                self.stdout.write('waiting for the database and its migrations')
                self._fresh_connection()
                time.sleep(3)
