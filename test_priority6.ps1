$baseUrl = "http://localhost:3000"

Write-Host "=== 1. Login Alice & Bob ==="
$aliceLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"alice@enterprise.com","password":"AliceSecurePass123!"}'
$aliceToken = $aliceLogin.token

$bobLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"bob@enterprise.com","password":"BobSecurePass123!"}'
$bobToken = $bobLogin.token

Write-Host "Alice Logged in, token acquired."
Write-Host "Bob Logged in, token acquired."

Write-Host "`n=== 2. Retrieve Alice's Note with Attachment ==="
$listRes = Invoke-RestMethod -Uri "$baseUrl/api/notes?tag=evernote-migration" -Headers @{ Authorization = "Bearer $aliceToken" }
$testNote = $listRes.items[0]
$noteId = $testNote.id
Write-Host "Target Note ID: $noteId, Title: $($testNote.title)"

Write-Host "`n=== 3. Test 401 Unauthorized (No Token) ==="
$res401 = curl.exe --noproxy "*" -s -w "\nHTTP_STATUS:%{http_code}" "$baseUrl/api/notes/$noteId/export?format=markdown"
Write-Host $res401

Write-Host "`n=== 4. Test 400 Bad Request (Invalid format parameter) ==="
$res400 = curl.exe --noproxy "*" -s -w "\nHTTP_STATUS:%{http_code}" -H "Authorization: Bearer $aliceToken" "$baseUrl/api/notes/$noteId/export?format=html"
Write-Host $res400

Write-Host "`n=== 5. Test 403 Forbidden (Bob exports Alice's private note) ==="
$resBobMd = curl.exe --noproxy "*" -s -w "\nHTTP_STATUS:%{http_code}" -H "Authorization: Bearer $bobToken" "$baseUrl/api/notes/$noteId/export?format=markdown"
Write-Host "Bob Markdown Export:"
Write-Host $resBobMd

$resBobZip = curl.exe --noproxy "*" -s -w "\nHTTP_STATUS:%{http_code}" -H "Authorization: Bearer $bobToken" "$baseUrl/api/notes/$noteId/export?format=zip"
Write-Host "Bob ZIP Export:"
Write-Host $resBobZip

Write-Host "`n=== 6. Test 200 Success - Markdown Export ==="
$mdFile = "$env:TEMP\exported_note.md"
$resMd = curl.exe --noproxy "*" -s -o $mdFile "$baseUrl/api/notes/$noteId/export?format=markdown" -H "Authorization: Bearer $aliceToken" -w "HTTP_STATUS:%{http_code}"
Write-Host $resMd
$mdContent = Get-Content -Raw $mdFile
Write-Host "`n--- Exported Markdown Preview ---"
Write-Host ($mdContent.Substring(0, [Math]::Min(300, $mdContent.Length)))

Write-Host "`n=== 7. Test 200 Success - ZIP Export ==="
$zipFile = "$env:TEMP\exported_note.zip"
$extractDir = "$env:TEMP\exported_note_extracted"
if (Test-Path $extractDir) { Remove-Item -Recurse -Force $extractDir }

$resZip = curl.exe --noproxy "*" -s -o $zipFile "$baseUrl/api/notes/$noteId/export?format=zip" -H "Authorization: Bearer $aliceToken" -w "HTTP_STATUS:%{http_code}"
Write-Host $resZip

Write-Host "`n=== 8. Validate ZIP Content and Extraction ==="
Expand-Archive -Path $zipFile -DestinationPath $extractDir -Force
$extractedFiles = Get-ChildItem -Recurse $extractDir
Write-Host "Extracted Files Count: $($extractedFiles.Count)"
foreach ($file in $extractedFiles) {
    Write-Host "File: $($file.FullName.Replace($extractDir, '')) | Length: $($file.Length) bytes"
}

$extractedMd = Get-ChildItem "$extractDir\*.md" | Select-Object -First 1
Write-Host "`nExtracted Markdown preview from ZIP:"
Write-Host ((Get-Content -Raw $extractedMd.FullName).Substring(0, [Math]::Min(250, (Get-Content -Raw $extractedMd.FullName).Length)))
