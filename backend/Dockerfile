FROM python:3.13-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
RUN addgroup --system kali && adduser --system --ingroup kali kali
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY alembic.ini ./
COPY migrations ./migrations
COPY app ./app
# Curated catalog media ships with the image. The entrypoint copies missing files into the persistent
# media volume without replacing anything uploaded or edited by an administrator.
COPY --chown=kali:kali media /opt/kali-seed-media
COPY --chown=kali:kali docker-entrypoint.sh /usr/local/bin/kali-entrypoint
RUN chmod 755 /usr/local/bin/kali-entrypoint && mkdir -p /app/media && chown -R kali:kali /app/media
USER kali
EXPOSE 8000
ENTRYPOINT ["kali-entrypoint"]
