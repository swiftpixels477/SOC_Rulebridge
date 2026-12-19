FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# uid 1000 so files written to bind mounts belong to the host user.
RUN useradd --create-home --uid 1000 app \
 && mkdir -p /var/www/static \
 && chown app:app /var/www/static

WORKDIR /app
COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY --chown=app:app pyproject.toml ./
COPY --chown=app:app backend ./backend
COPY --chown=app:app docker/django/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

USER app
EXPOSE 8000
ENTRYPOINT ["/entrypoint.sh"]
