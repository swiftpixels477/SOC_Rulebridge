'''SSH access to the Suricata server, where the rules are shipped.

Rules are copied over SFTP and checked with `suricata -T` before anything is installed.
Suricata then loads them, and its alerts reach the SIEM on their own.
No text from a finding or a rule is ever put in a shell command: the only values that are
are the saved settings, and each of them is shlex-quoted. The SSH password is never logged
and is removed from any output that is shown.
'''
import base64
import hashlib
import logging
import posixpath
import re
import shlex
import socket
import uuid
from contextlib import contextmanager

import paramiko

from . import vault

logger = logging.getLogger(__name__)

SURICATA_CONFIG = '/etc/suricata/suricata.yaml'
HEADER = '# Managed by RuleBridge. Changes made here are overwritten on the next shipment.\n'
MAX_OUTPUT = 2000
MAX_READ = 200_000
TIMEOUT = 10
CONTROL_RE = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]')


class ServerError(Exception):
    '''The server could not be reached or refused the login. The message is safe to show.'''


def fingerprint(key):
    digest = hashlib.sha256(key.asbytes()).digest()
    return 'SHA256:' + base64.b64encode(digest).decode().rstrip('=')


class _PinHostKey(paramiko.MissingHostKeyPolicy):
    '''Trust on first use: the first host key is remembered and a different one is refused.'''

    def __init__(self, pinned):
        self.pinned = pinned
        self.seen = ''

    def missing_host_key(self, client, hostname, key):
        self.seen = fingerprint(key)
        if self.pinned and self.seen != self.pinned:
            raise ServerError(
                'The SSH host key of the Suricata server changed since the first connection. '
                'If you reinstalled the server, tick Forget host key on the Environment page. '
                'Otherwise someone may be impersonating it.'
            )


class Session:
    def __init__(self, client, secret, use_sudo):
        self.client = client
        self.secret = secret
        self.use_sudo = use_sudo

    def clean(self, text):
        if len(self.secret) >= 4:
            text = text.replace(self.secret, '***')
        return CONTROL_RE.sub('', text).strip()[-MAX_OUTPUT:]

    def run(self, command, sudo=False, timeout=60):
        wrap = sudo and self.use_sudo
        if wrap:
            command = "sudo -S -p '' " + command
        try:
            stdin, stdout, stderr = self.client.exec_command(command, timeout=timeout)
            if wrap:
                stdin.write(self.secret + '\n')
                stdin.flush()
            out = stdout.read(MAX_READ).decode('utf-8', 'replace')
            err = stderr.read(MAX_READ).decode('utf-8', 'replace')
            code = stdout.channel.recv_exit_status()
        except (socket.timeout, paramiko.SSHException, OSError, EOFError):
            raise ServerError('The server did not finish a command in time.') from None
        return code, self.clean(out + '\n' + err)

    def put(self, path, data):
        try:
            sftp = self.client.open_sftp()
        except (paramiko.SSHException, OSError, EOFError):
            raise ServerError('SFTP is not available on the server, so files cannot be copied.') from None
        try:
            with sftp.open(path, 'w') as handle:
                handle.write(data)
            sftp.chmod(path, 0o600)
        except (paramiko.SSHException, OSError, EOFError):
            raise ServerError('Could not copy the file to the server over SFTP.') from None
        finally:
            sftp.close()

    def temp_path(self):
        return '/tmp/rulebridge-' + uuid.uuid4().hex + '.rules'


@contextmanager
def session(cfg):
    if not (cfg and cfg.server_host and cfg.ssh_username):
        raise ServerError('Add the Suricata server address and SSH username on the Environment page first.')
    secret = vault.unseal(cfg.ssh_password_encrypted)
    if not secret:
        raise ServerError('Add the SSH password on the Environment page first.')
    policy = _PinHostKey(cfg.host_key)
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(policy)
    try:
        client.connect(
            cfg.server_host,
            port=cfg.ssh_port,
            username=cfg.ssh_username,
            password=secret,
            timeout=TIMEOUT,
            banner_timeout=TIMEOUT,
            auth_timeout=TIMEOUT,
            allow_agent=False,
            look_for_keys=False,
        )
    except ServerError:
        client.close()
        raise
    except paramiko.AuthenticationException:
        client.close()
        raise ServerError('The server refused the SSH username or password.') from None
    except (paramiko.SSHException, OSError, EOFError) as exc:
        client.close()
        logger.warning('server connect failed: %s', type(exc).__name__)
        raise ServerError(
            'Could not connect to the Suricata server over SSH (' + type(exc).__name__ + '). '
            'Check the address, the port and that SSH is running.'
        ) from None
    if not cfg.host_key and policy.seen:
        cfg.host_key = policy.seen
        cfg.save(update_fields=['host_key'])
    try:
        yield Session(client, secret, cfg.ssh_username != 'root')
    finally:
        client.close()


def check_connection(cfg):
    with session(cfg) as s:
        _, user = s.run('id -un')
        sudo_code, _ = s.run('true', sudo=True)
        version_code, version = s.run('suricata -V', sudo=True)
    return {
        'user': user,
        'sudo': sudo_code == 0,
        'suricata': version if version_code == 0 else '',
    }


def deploy_suricata(cfg, texts):
    '''Install the rules as one rules file, then ask Suricata to reload.

    Suricata checks the whole file first (suricata -T). If it rejects it, nothing is installed.
    '''
    body = HEADER + '\n'.join(texts) + '\n'
    with session(cfg) as s:
        path = s.temp_path()
        s.put(path, body)
        try:
            command = 'suricata -T -c ' + SURICATA_CONFIG + ' -S ' + shlex.quote(path)
            code, out = s.run(command, sudo=True, timeout=120)
            if code != 0:
                return False, 'Suricata rejected the rules, so nothing was installed.\n' + out
            command = 'install -m 644 -o root -g root ' + shlex.quote(path) + ' ' + shlex.quote(cfg.rules_path)
            code, out = s.run(command, sudo=True)
            if code != 0:
                return False, 'Could not write ' + cfg.rules_path + '.\n' + out
            notes = ['Suricata accepted the rules. Installed ' + str(len(texts)) + ' rule(s) in ' + cfg.rules_path + '.']
            name = posixpath.basename(cfg.rules_path)
            code, _ = s.run('grep -q ' + shlex.quote(name) + ' ' + SURICATA_CONFIG, sudo=True)
            if code != 0:
                notes.append(
                    'Add ' + name + ' under rule-files in ' + SURICATA_CONFIG + ' so Suricata loads it.'
                )
            code, out = s.run('systemctl kill -s USR2 suricata.service', sudo=True)
            if code == 0:
                notes.append('Suricata was told to reload its rules.')
            else:
                notes.append('The reload signal failed, reload Suricata yourself. ' + out)
            return True, '\n'.join(notes)
        finally:
            s.run('rm -f ' + shlex.quote(path))
