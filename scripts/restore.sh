#!/usr/bin/env bash
set -euo pipefail

BACKUP_ARCHIVE="${1:-}"

if [ -z "${BACKUP_ARCHIVE}" ] || [ ! -f "${BACKUP_ARCHIVE}" ]; then
    echo "Usage: ./restore.sh <path_to_backup.tar.gz>"
    exit 1
fi

echo "=== Starting Antigravity Enterprise Knowledge Base Restoration ==="
echo "Target Archive: ${BACKUP_ARCHIVE}"

SHA_FILE="${BACKUP_ARCHIVE%.tar.gz}.sha256"
if [ -f "${SHA_FILE}" ]; then
    echo "[1/5] Verifying SHA-256 checksum..."
    EXPECTED=$(cat "${SHA_FILE}" | tr -d '[:space:]')
    ACTUAL=$(sha256sum "${BACKUP_ARCHIVE}" | awk '{print $1}')
    if [ "${EXPECTED}" != "${ACTUAL}" ]; then
        echo "Checksum mismatch! Expected: ${EXPECTED}, Actual: ${ACTUAL}"
        exit 1
    fi
    echo "Checksum verified OK."
fi

TEMP_DIR="/tmp/antigravity_restore_$(date +%s)"
mkdir -p "${TEMP_DIR}"

cleanup() {
    rm -rf "${TEMP_DIR}"
}
trap cleanup EXIT

echo "[2/5] Extracting archive..."
tar -xzf "${BACKUP_ARCHIVE}" -C "${TEMP_DIR}"

echo "[3/5] Restoring PostgreSQL database..."
docker cp "${TEMP_DIR}/database.dump" note_postgres:/tmp/restore.dump
docker exec -i note_postgres psql -U notes_admin -d postgres -c \
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'antigravity_notes' AND pid <> pg_backend_pid();" > /dev/null || true
docker exec -i note_postgres pg_restore -U notes_admin -d antigravity_notes --clean --if-exists /tmp/restore.dump
docker exec -i note_postgres rm /tmp/restore.dump

echo "[4/5] Restoring storage files..."
docker exec -u 0 -i note_app sh -c "rm -rf /app/data/storage/*"
docker cp "${TEMP_DIR}/storage/." note_app:/app/data/storage/
docker exec -u 0 -i note_app chown -R node:node /app/data/storage

echo "[5/5] Verifying API health check..."
sleep 2
curl -fsS http://localhost:3000/api/health > /dev/null
echo "=== Restoration Completed Successfully ==="
