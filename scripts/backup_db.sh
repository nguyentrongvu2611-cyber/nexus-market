#!/bin/bash
set -e

BACKUP_DIR="/var/www/nexus-market/backups"
DB_NAME="nexusmarket_db"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.sql.gz"
LOG_FILE="${BACKUP_DIR}/backup.log"

mkdir -p "$BACKUP_DIR"

# Backup và nén gzip để tiết kiệm dung lượng
/usr/bin/mysqldump \
  --single-transaction \
  --routines \
  --triggers \
  --default-character-set=utf8mb4 \
  "$DB_NAME" | gzip > "$BACKUP_FILE"

# Xóa các bản backup cũ hơn 7 ngày
find "$BACKUP_DIR" -type f \( -name "${DB_NAME}_*.sql" -o -name "${DB_NAME}_*.sql.gz" \) -mtime +7 -delete

echo "[$(date '+%Y-%m-%d %H:%M:%S')] OK: ${BACKUP_FILE} ($(du -h "$BACKUP_FILE" | cut -f1))" >> "$LOG_FILE"
