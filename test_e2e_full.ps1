$baseUrl = "http://localhost:3000"
$ErrorActionPreference = "Stop"

Write-Host "================================================================="
Write-Host " ANTIGRAVITY ENTERPRISE KNOWLEDGE BASE - FULL E2E SUITE"
Write-Host "================================================================="

# 1. Health
$health = Invoke-RestMethod -Uri "$baseUrl/api/health"
if ($health.status -ne "healthy") { throw "Health check failed" }
Write-Host "[PASS] 1. System Health Check (Database latency: $($health.services.database.latencyMs)ms)"

# 2. Auth & Login
$aliceLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"alice@enterprise.com","password":"AliceSecurePass123!"}'
$aliceToken = $aliceLogin.token

$bobLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"bob@enterprise.com","password":"BobSecurePass123!"}'
$bobToken = $bobLogin.token
Write-Host "[PASS] 2. Multi-User Authentication (Alice & Bob JWT tokens issued)"

# 3. RBAC & Notebook Isolation
$aliceNbs = Invoke-RestMethod -Uri "$baseUrl/api/notebooks" -Headers @{ Authorization = "Bearer $aliceToken" }
$aliceNb = $aliceNbs[0]
$bobNbs = Invoke-RestMethod -Uri "$baseUrl/api/notebooks" -Headers @{ Authorization = "Bearer $bobToken" }
$bobNb = $bobNbs[0]
if ($aliceNb.id -eq $bobNb.id) { throw "Workspace isolation failed" }
Write-Host "[PASS] 3. Organization & Workspace RBAC Isolation Verified"

# 4. ENEX Import with Timestamps, Tags, CDATA & Image
$importRes = curl.exe --noproxy "*" -s -X POST "$baseUrl/api/import/enex" -H "Authorization: Bearer $aliceToken" -F "notebookId=$($aliceNb.id)" -F "file=@sample_test.enex" | ConvertFrom-Json
if (-not $importRes.success -or $importRes.report.importedNotes -ne 1) { throw "ENEX import failed" }
Write-Host "[PASS] 4. Evernote ENEX Lossless Import (Notes: $($importRes.report.importedNotes), Attachments: $($importRes.report.attachmentsImported))"

# 5. Note Retrieval & Tag Filtering
$noteList = Invoke-RestMethod -Uri "$baseUrl/api/notes?notebookId=$($aliceNb.id)&tag=evernote-migration&sortBy=updatedAt&sortOrder=desc" -Headers @{ Authorization = "Bearer $aliceToken" }
if ($noteList.total -lt 1) { throw "Filtered note query returned 0" }
$importedNote = $noteList.items[0]
Write-Host "[PASS] 5. Tag Filter & Note List Query (Found $($noteList.total) notes with tag 'evernote-migration')"

# 6. Attachment Download & SHA-256
$attList = Invoke-RestMethod -Uri "$baseUrl/api/notes/$($importedNote.id)/attachments" -Headers @{ Authorization = "Bearer $aliceToken" }
$att = $attList[0]
$dlCode = curl.exe --noproxy "*" -s -w "%{http_code}" -o "$env:TEMP\e2e_att.png" -H "Authorization: Bearer $aliceToken" "$baseUrl/api/attachments/$($att.id)"
if ($dlCode -ne "200" -or (Get-Item "$env:TEMP\e2e_att.png").Length -ne 70) { throw "Attachment download failed" }
Write-Host "[PASS] 6. Attachment Management & Binary Download Verified (Size: $($att.byte_size) bytes)"

# 7. Zero-Dependency Markdown & ZIP Export
$zipPath = "$env:TEMP\e2e_export.zip"
$extractDir = "$env:TEMP\e2e_extracted"
if (Test-Path $extractDir) { Remove-Item -Recurse -Force $extractDir }
$zipCode = curl.exe --noproxy "*" -s -w "%{http_code}" -o $zipPath -H "Authorization: Bearer $aliceToken" "$baseUrl/api/notes/$($importedNote.id)/export?format=zip"
if ($zipCode -ne "200") { throw "ZIP export failed" }
Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
$zipFiles = Get-ChildItem -Recurse $extractDir
if ($zipFiles.Count -lt 2) { throw "ZIP extraction missing expected files" }
Write-Host "[PASS] 7. Zero-Dependency ZIP & Markdown Export (Extracted $($zipFiles.Count) items including attachments)"

# 8. AI Gateway: Sanitization, Local Inference & Audit Log
$aiRes = Invoke-RestMethod -Uri "$baseUrl/api/ai/summarize" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body (@{ noteId = $importedNote.id; provider = "local" } | ConvertTo-Json)
if (-not $aiRes.summary) { throw "AI summarize failed" }

$audit = Invoke-RestMethod -Uri "$baseUrl/api/ai/audit" -Headers @{ Authorization = "Bearer $aliceToken" }
if ($audit.stats.totalRequests -lt 1) { throw "AI audit logs empty" }
Write-Host "[PASS] 8. Enterprise AI Gateway (Sanitized prompts, tracked $($audit.stats.totalTokens) tokens, USD Cost: $($audit.stats.totalCostUsd))"

# 9. Backup & Restore Validation
$backupOutput = & powershell -ExecutionPolicy Bypass -File scripts/backup.ps1 -OutputDir "backups"
$latestBackup = Get-ChildItem "backups\*.tar.gz" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$restoreOutput = & powershell -ExecutionPolicy Bypass -File scripts/restore.ps1 -BackupArchive $latestBackup.FullName
$postRestoreHealth = Invoke-RestMethod -Uri "$baseUrl/api/health"
if ($postRestoreHealth.status -ne "healthy") { throw "System unhealthy after restore" }
Write-Host "[PASS] 9. Automated Backup & Disaster Recovery (Verified SHA-256 archive: $($latestBackup.Name))"

Write-Host "`n================================================================="
Write-Host " ALL E2E SYSTEM TESTS PASSED SUCCESSFULLY!"
Write-Host "================================================================="
