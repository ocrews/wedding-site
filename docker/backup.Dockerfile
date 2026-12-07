# syntax=docker/dockerfile:1.7
# Nightly encrypted Postgres backups to R2 (ADR-0010). Same major as the database, so pg_dump matches.
FROM postgres:16-alpine
# gosu is only for the postgres server entrypoint, which this image never runs.
RUN apk upgrade --no-cache && apk add --no-cache age rclone && rm -f /usr/local/bin/gosu
COPY --chmod=755 docker/backup/entrypoint.sh docker/backup/backup.sh /usr/local/bin/
USER postgres
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
