#!/usr/bin/env bash
set -euo pipefail

OUTPUT_DIR="${1:-backups}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_NAME="antigravity_backup_${TIMESTAMP}"
TEMP_DIR="/tmp/${BACKUP_NAME}"

echo "=== Starting Antigravity Enterprise Knowledge Base Backup ==="
echo "Timestamp: ${TIMESTAMP}"

mkdir -p "${OUTPUT_DIR}"
rm -rf "${TEMP_DIR}"
mkdir -p "${TEMP_DIR}"

cleanup() {
    rm -rf "${TEMP_DIR}"
}
trap cleanup EXIT

echo "[1/4] Dumping PostgreSQL database..."
docker exec -i note_postgres pg_dump -U notes_admin -d antigravity_notes --format=custom -f /tmp/antigravity_db.dump
docker cp note_postgres:/tmp/antigravity_db.dump "${TEMP_DIR}/database.dump"
docker exec -i note_postgres rm /tmp/antigravity_db.dump

echo "[2/4] Copying physical storage attachments..."
docker cp note_app:/app/data/storage "${TEMP_DIR}/"

echo "[3/4] Generating backup metadata manifest..."
cat <<EOF > "${TEMP_DIR}/manifest.json"
{
  "system": "Antigravity Knowledge Base",
  "version": "0.1.0",
  "timestamp": "${TIMESTAMP}",
  "backupDate": "$(date -Iseconds)",
  "database": "antigravity_notes"
}
EOF

ZIP_PATH="${OUTPUT_DIR}/${BACKUP_NAME}.tar.gz"
echo "[4/4] Creating backup archive at ${ZIP_PATH}..."
tar -czf "${ZIP_PATH}" -C "${TEMP_DIR}" .

sha256sum "${ZIP_PATH}" | awk '{print $1}' > "${OUTPUT_DIR}/${BACKUP_NAME}.sha256"

echo "=== Backup Completed Successfully ==="
echo "Archive: ${ZIP_PATH}"
