param (
    [string]$OutputDir = "backups"
)

# Cross-platform backup wrapper for Windows PowerShell.
# All logic lives in scripts/backup.js so archives are identical on every OS.
$ErrorActionPreference = "Stop"

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Error "Node.js not found in PATH. Please install Node.js 18+ and retry."
    exit 1
}

& node (Join-Path $PSScriptRoot "backup.js") --out $OutputDir
exit $LASTEXITCODE
