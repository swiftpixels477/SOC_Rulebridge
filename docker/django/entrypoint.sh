#!/bin/sh
# With arguments: run them (for example pytest or manage.py commands).
# Without arguments: migrate, collect static files, serve with gunicorn.
set -eu

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

python backend/manage.py migrate --noinput
python backend/manage.py collectstatic --noinput
exec gunicorn --chdir backend --bind 0.0.0.0:8000 --workers 3 --timeout 660 \
  --access-logfile - wsgi:application
