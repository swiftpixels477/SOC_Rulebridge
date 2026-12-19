#!/bin/sh
# Creates .env with random secrets. Refuses to overwrite an existing file.
set -eu
cd "$(dirname "$0")/.."

if [ -e .env ]; then
  echo ".env already exists; not overwriting it." >&2
  exit 1
fi

gen() {
  python3 -c "import secrets; print(secrets.token_urlsafe($1))"
}

umask 077
cat > .env <<EOF
DEPLOYMENT_TARGET=DEVELOPMENT
SECRET_KEY=$(gen 50)
ALLOWED_HOSTS=localhost,127.0.0.1
CSRF_TRUSTED_ORIGINS=https://localhost:8443
LOG_LEVEL=INFO
STATIC_ROOT=/var/www/static
POSTGRES_DB=rulegen
POSTGRES_USER=rulegen
POSTGRES_PASSWORD=$(gen 32)
POSTGRES_HOST=db
POSTGRES_PORT=5432
EOF

echo "Created .env (mode 600). It is git-ignored; do not commit it."
