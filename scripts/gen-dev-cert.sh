#!/bin/sh
# Creates a self-signed TLS certificate for https://localhost:8443 (lab use only).
set -eu
cd "$(dirname "$0")/.."

mkdir -p secrets/tls
if [ -e secrets/tls/cert.pem ] || [ -e secrets/tls/key.pem ]; then
  echo "secrets/tls already has a certificate; not overwriting it." >&2
  exit 1
fi

umask 077
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -keyout secrets/tls/key.pem -out secrets/tls/cert.pem

echo "Created secrets/tls/cert.pem and key.pem (git-ignored)."
