param (
    [Parameter(Mandatory = $true)]
    [string]$BackupZip
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupZip)) {
    Write-Error "Backup file not found: $BackupZip"
    exit 1
}

Write-Host "=== Starting Antigravity Enterprise Knowledge Base Restoration ==="
Write-Host "Target Archive: $BackupZip"

# 1. Integrity Verification (if .sha256 companion exists)
$shaFile = [System.IO.Path]::ChangeExtension($BackupZip, ".sha256")
if (Test-Path $shaFile) {
    Write-Host "[1/5] Verifying SHA-256 checksum..."
    $expectedHash = (Get-Content $shaFile).Trim().ToUpper()
    $actualHash = (Get-FileHash -Path $BackupZip -Algorithm SHA256).Hash.ToUpper()
    if ($expectedHash -ne $actualHash) {
        Write-Error "Checksum mismatch! Expected: $expectedHash, Actual: $actualHash"
        exit 1
    }
    Write-Host "Checksum verified OK: $actualHash"
} else {
    Write-Host "[1/5] No companion .sha256 found, skipping checksum check."
}

$tempDir = Join-Path $env:TEMP ("antigravity_restore_" + (Get-Date).ToString("yyyyMMdd_HHmmss"))
New-Item -ItemType Directory -Path $tempDir | Out-Null

try {
    # 2. Extract Archive
    Write-Host "[2/5] Extracting archive..."
    Expand-Archive -Path $BackupZip -DestinationPath $tempDir -Force

    if (Test-Path "$tempDir/manifest.json") {
        $manifest = Get-Content "$tempDir/manifest.json" | ConvertFrom-Json
        Write-Host "Restoring backup generated on $($manifest.backupDate) (Version: $($manifest.version))"
    }

    # 3. Restore PostgreSQL Database
    Write-Host "[3/5] Restoring PostgreSQL database..."
    docker cp "$tempDir/database.dump" note_postgres:/tmp/restore.dump

    # Terminate active client connections
    docker exec -i note_postgres psql -U notes_admin -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'antigravity_notes' AND pid <> pg_backend_pid();" | Out-Null

    # Restore with --clean --if-exists
    docker exec -i note_postgres pg_restore -U notes_admin -d antigravity_notes --clean --if-exists /tmp/restore.dump
    docker exec -i note_postgres rm /tmp/restore.dump

    # 4. Restore Storage Attachments
    Write-Host "[4/5] Restoring storage files..."
    docker exec -u 0 -i note_app sh -c "rm -rf /app/data/storage/*"
    docker cp "$tempDir/storage/." note_app:/app/data/storage/
    docker exec -u 0 -i note_app chown -R node:node /app/data/storage

    # 5. Verify Health Check
    Write-Host "[5/5] Verifying API health check..."
    Start-Sleep -Seconds 2
    $health = Invoke-RestMethod -Uri "http://localhost:3000/api/health"
    if ($health.status -ne "healthy") {
        throw "System reported unhealthy status after restoration: $($health.status)"
    }

    Write-Host "`n=== Restoration Completed Successfully ==="
    Write-Host "Database status: $($health.services.database.status)"
    Write-Host "API Uptime:      $($health.uptime)s"
} finally {
    if (Test-Path $tempDir) {
        Remove-Item -Recurse -Force $tempDir
    }
}
