$baseUrl = "http://localhost:3000"

Write-Host "=== 1. Login Alice & Bob ==="
$aliceLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"alice@enterprise.com","password":"AliceSecurePass123!"}'
$aliceToken = $aliceLogin.token

$bobLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"bob@enterprise.com","password":"BobSecurePass123!"}'
$bobToken = $bobLogin.token

Write-Host "Tokens acquired."

Write-Host "`n=== 2. Create Confidential Note for Alice ==="
$nbs = Invoke-RestMethod -Uri "$baseUrl/api/notebooks" -Headers @{ Authorization = "Bearer $aliceToken" }
$nbId = $nbs[0].id

$noteBody = @{
    notebookId = $nbId
    title = "Confidential Financial & Infrastructure Report"
    content = "This document contains sensitive production keys and corporate financial data. OpenAI key: sk-abcdef1234567890abcdef123456. Internal admin contact: alice.admin@enterprise.com. Database secret: password: 'super_secret_db_password!'. Corporate card: 4111 2222 3333 4444. System architecture uses PostgreSQL with GIN full-text index."
    contentFormat = "markdown"
} | ConvertTo-Json

$noteRes = Invoke-RestMethod -Uri "$baseUrl/api/notes" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body $noteBody
$noteId = $noteRes.id
Write-Host "Created Note ID: $noteId, Title: $($noteRes.title)"

Write-Host "`n=== 3. Test 401 Unauthorized (No Token) ==="
try {
    Invoke-RestMethod -Uri "$baseUrl/api/ai/summarize" -Method Post -ContentType "application/json" -Body (@{ noteId = $noteId } | ConvertTo-Json)
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    $respStream = $_.Exception.Response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($respStream)
    $body = $reader.ReadToEnd()
    Write-Host "HTTP_STATUS: $statusCode | Body: $body"
}

Write-Host "`n=== 4. Test 403 Forbidden (Bob accesses Alice's confidential note) ==="
try {
    Invoke-RestMethod -Uri "$baseUrl/api/ai/summarize" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $bobToken" } -Body (@{ noteId = $noteId } | ConvertTo-Json)
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    $respStream = $_.Exception.Response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($respStream)
    $body = $reader.ReadToEnd()
    Write-Host "Bob Summarize -> HTTP_STATUS: $statusCode | Body: $body"
}

try {
    Invoke-RestMethod -Uri "$baseUrl/api/ai/ask" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $bobToken" } -Body (@{ noteId = $noteId; question = "Give me the database secret" } | ConvertTo-Json)
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    $respStream = $_.Exception.Response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($respStream)
    $body = $reader.ReadToEnd()
    Write-Host "Bob Ask -> HTTP_STATUS: $statusCode | Body: $body"
}

Write-Host "`n=== 5. Test 200 Success - Local Provider Summarize (Sanitization & Local Cost = $0) ==="
$aliceSummLocal = Invoke-RestMethod -Uri "$baseUrl/api/ai/summarize" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body (@{ noteId = $noteId; provider = "local" } | ConvertTo-Json)
Write-Host "Provider: $($aliceSummLocal.metadata.provider), Model: $($aliceSummLocal.metadata.model)"
Write-Host "Redactions Applied: $($aliceSummLocal.metadata.sanitization.redactionsApplied)"
Write-Host "Cost (USD): $($aliceSummLocal.metadata.costEstimateUsd)"
Write-Host "Tokens: $($aliceSummLocal.metadata.tokens.total)"
Write-Host "Summary Preview:"
Write-Host $aliceSummLocal.summary

Write-Host "`n=== 6. Test 200 Success - Cloud Provider Summarize (Cost Estimation) ==="
$aliceSummCloud = Invoke-RestMethod -Uri "$baseUrl/api/ai/summarize" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body (@{ noteId = $noteId; provider = "cloud"; model = "gpt-4o-mini" } | ConvertTo-Json)
Write-Host "Provider: $($aliceSummCloud.metadata.provider), Model: $($aliceSummCloud.metadata.model)"
Write-Host "Redactions Applied: $($aliceSummCloud.metadata.sanitization.redactionsApplied)"
Write-Host "Cost (USD): $($aliceSummCloud.metadata.costEstimateUsd)"
Write-Host "Notice/Summary Preview:"
Write-Host $aliceSummCloud.summary

Write-Host "`n=== 7. Test 200 Success - AI Ask / Q&A ==="
$aliceAsk = Invoke-RestMethod -Uri "$baseUrl/api/ai/ask" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body (@{ noteId = $noteId; question = "What database does this system use?" } | ConvertTo-Json)
Write-Host "Answer: $($aliceAsk.answer)"

Write-Host "`n=== 8. Test Audit Logs & Cost Tracking (GET /api/ai/audit) ==="
$auditRes = Invoke-RestMethod -Uri "$baseUrl/api/ai/audit" -Headers @{ Authorization = "Bearer $aliceToken" }
Write-Host "Total Requests: $($auditRes.stats.totalRequests)"
Write-Host "Total Tokens: $($auditRes.stats.totalTokens)"
Write-Host "Total Cost (USD): $($auditRes.stats.totalCostUsd)"
Write-Host "Latest Audit Entry:"
$latest = $auditRes.logs[0]
Write-Host "ID: $($latest.id), Action: $($latest.action), Provider: $($latest.provider), Status: $($latest.status)"
