# Antigravity Notes - E2E System & Frontend API Integration Verification
# Executes the comprehensive 26-check test suite with full color output and database audit

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Executing Antigravity Notes End-to-End Verification     " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

& node "$ScriptDir\verify_e2e_full.js"
if ($LASTEXITCODE -ne 0) {
    Write-Host "`nTest suite encountered failures. Exit code: $LASTEXITCODE" -ForegroundColor Red
    exit $LASTEXITCODE
}
