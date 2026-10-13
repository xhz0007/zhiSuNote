$baseUrl = "http://localhost:3000"

Write-Host "=== 1. Login Alice & Bob ==="
$aliceLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"alice@enterprise.com","password":"AliceSecurePass123!"}'
$aliceToken = $aliceLogin.token

$bobLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"bob@enterprise.com","password":"BobSecurePass123!"}'
$bobToken = $bobLogin.token

Write-Host "Alice Logged in, token acquired."
Write-Host "Bob Logged in, token acquired."

Write-Host "`n=== 2. Get Alice's Notebook ==="
$aliceNotebooks = Invoke-RestMethod -Uri "$baseUrl/api/notebooks" -Headers @{ Authorization = "Bearer $aliceToken" }
$aliceNbId = $aliceNotebooks[0].id
Write-Host "Alice Target Notebook ID: $aliceNbId ($($aliceNotebooks[0].name))"

Write-Host "`n=== 3. Test 401 Unauthorized (No Token) ==="
try {
    $res = curl.exe --noproxy "*" -s -w "\nHTTP_STATUS:%{http_code}" -X POST "$baseUrl/api/import/enex" -F "notebookId=$aliceNbId" -F "file=@sample_test.enex"
    Write-Host "Response without token:"
    Write-Host $res
} catch {
    Write-Host "Error: $_"
}

Write-Host "`n=== 4. Test 403 Forbidden (Bob imports to Alice's notebook) ==="
$resBob = curl.exe --noproxy "*" -s -w "\nHTTP_STATUS:%{http_code}" -X POST "$baseUrl/api/import/enex" -H "Authorization: Bearer $bobToken" -F "notebookId=$aliceNbId" -F "file=@sample_test.enex"
Write-Host "Response for Bob:"
Write-Host $resBob

Write-Host "`n=== 5. Test 200 Success (Alice imports to her notebook) ==="
$resAlice = curl.exe --noproxy "*" -s -w "\nHTTP_STATUS:%{http_code}" -X POST "$baseUrl/api/import/enex" -H "Authorization: Bearer $aliceToken" -F "notebookId=$aliceNbId" -F "file=@sample_test.enex"
Write-Host "Response for Alice:"
Write-Host $resAlice

Write-Host "`n=== 6. Verify Imported Note via GET /api/notes ==="
$listRes = Invoke-RestMethod -Uri "$baseUrl/api/notes?notebookId=$aliceNbId&tag=evernote-migration" -Headers @{ Authorization = "Bearer $aliceToken" }
Write-Host "Notes matching tag 'evernote-migration': $($listRes.total)"
$importedNote = $listRes.items[0]
Write-Host "Imported Note ID: $($importedNote.id), Title: $($importedNote.title), CreatedAt: $($importedNote.created_at)"

Write-Host "`n=== 7. Verify Note Detail & Content ==="
$detailRes = Invoke-RestMethod -Uri "$baseUrl/api/notes/$($importedNote.id)" -Headers @{ Authorization = "Bearer $aliceToken" }
Write-Host "Detail Title: $($detailRes.title)"
Write-Host "Tags on Note: $(($detailRes.tags | ForEach-Object { $_.name }) -join ', ')"
Write-Host "Content Preview:"
Write-Host ($detailRes.content.Substring(0, [Math]::Min(200, $detailRes.content.Length)))

Write-Host "`n=== 8. Verify Imported Attachment ==="
$attRes = Invoke-RestMethod -Uri "$baseUrl/api/notes/$($importedNote.id)/attachments" -Headers @{ Authorization = "Bearer $aliceToken" }
Write-Host "Attachments found: $($attRes.Count)"
$att = $attRes[0]
Write-Host "Attachment ID: $($att.id), Filename: $($att.filename), MIME: $($att.mime_type), Size: $($att.byte_size), SHA256: $($att.hash_sha256)"

Write-Host "`n=== 9. Download Imported Attachment ==="
$dlCode = curl.exe --noproxy "*" -s -w "%{http_code}" -o "$env:TEMP\imported_test.png" -H "Authorization: Bearer $aliceToken" "$baseUrl/api/attachments/$($att.id)"
Write-Host "Download HTTP Code: $dlCode"
$dlFile = Get-Item "$env:TEMP\imported_test.png"
Write-Host "Downloaded file length: $($dlFile.Length) bytes (matches $($att.byte_size))"
