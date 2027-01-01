param (
    [Parameter(Mandatory = $true, Position = 0)]
    [Alias("BackupZip")]
    [string]$BackupArchive,
    [switch]$SkipHealth
)

# Cross-platform restore wrapper for Windows PowerShell.
# All logic lives in scripts/restore.js so behavior is identical on every OS.
$ErrorActionPreference = "Stop"

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Error "Node.js not found in PATH. Please install Node.js 18+ and retry."
    exit 1
}

$argsList = @((Join-Path $PSScriptRoot "restore.js"), $BackupArchive)
if ($SkipHealth) { $argsList += "--skip-health" }

& node @argsList
exit $LASTEXITCODE
