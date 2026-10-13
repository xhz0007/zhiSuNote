param (
    [string]$OutputDir = "backups"
)

$ErrorActionPreference = "Stop"
$timestamp = (Get-Date).ToString("yyyyMMdd_HHmmss")
$backupName = "antigravity_backup_$timestamp"
$tempDir = Join-Path $env:TEMP $backupName

Write-Host "=== Starting Antigravity Enterprise Knowledge Base Backup ==="
Write-Host "Timestamp: $timestamp"

if (-not (Test-Path $OutputDir)) {
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
}
if (Test-Path $tempDir) {
    Remove-Item -Recurse -Force $tempDir
}
New-Item -ItemType Directory -Path $tempDir | Out-Null

try {
    # 1. Dump PostgreSQL Database using custom format with compression
    Write-Host "[1/4] Dumping PostgreSQL database..."
    docker exec -i note_postgres pg_dump -U notes_admin -d antigravity_notes --format=custom -f /tmp/antigravity_db.dump
    docker cp note_postgres:/tmp/antigravity_db.dump "$tempDir/database.dump"
    docker exec -i note_postgres rm /tmp/antigravity_db.dump

    # 2. Copy Physical Storage / Attachments
    Write-Host "[2/4] Copying physical storage attachments..."
    New-Item -ItemType Directory -Path "$tempDir/storage" -Force | Out-Null
    docker cp note_app:/app/data/storage "$tempDir/"

    # 3. Create Backup Manifest
    Write-Host "[3/4] Generating backup metadata manifest..."
    $manifest = @{
        system = "Antigravity Knowledge Base"
        version = "0.1.0"
        timestamp = $timestamp
        backupDate = (Get-Date).ToString("o")
        database = "antigravity_notes"
        docker = @{
            postgresImage = "postgres:16.8-alpine"
            appImage = "node:22.14.0-alpine3.21"
        }
    }
    $manifest | ConvertTo-Json -Depth 5 | Set-Content -Path "$tempDir/manifest.json" -Encoding UTF8

    # 4. Package Archive and Generate Checksum
    $zipPath = Join-Path $OutputDir "$backupName.zip"
    Write-Host "[4/4] Creating backup archive at $zipPath..."
    Compress-Archive -Path "$tempDir\*" -DestinationPath $zipPath -Force

    $sha256 = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash
    Set-Content -Path (Join-Path $OutputDir "$backupName.sha256") -Value $sha256

    Write-Host "`n=== Backup Completed Successfully ==="
    Write-Host "Archive:  $zipPath"
    Write-Host "Size:     $((Get-Item $zipPath).Length) bytes"
    Write-Host "SHA-256:  $sha256"
} finally {
    if (Test-Path $tempDir) {
        Remove-Item -Recurse -Force $tempDir
    }
}
