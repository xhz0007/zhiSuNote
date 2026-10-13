$baseUrl = "http://localhost:3000"
$ErrorActionPreference = "Stop"

Write-Host "================================================================="
Write-Host " STAGE F1 & F2 AUTOMATED VERIFICATION"
Write-Host "================================================================="

# F1.1: Web Assets & HTML Shell
Write-Host "`n=== [F1] 1. Web Shell & Assets Delivery ==="
$indexHeader = curl.exe --noproxy "*" -s -I "$baseUrl/" | Select-String "HTTP/1.1 200"
if (-not $indexHeader) { throw "Root index.html did not return 200" }
Write-Host "[PASS] Root shell returned HTTP 200 OK"

$loginHeader = curl.exe --noproxy "*" -s -I "$baseUrl/login" | Select-String "HTTP/1.1 200"
if (-not $loginHeader) { throw "Login page did not return 200" }
Write-Host "[PASS] Login route returned HTTP 200 OK"

$htmlContent = curl.exe --noproxy "*" -s "$baseUrl/"
if (-not ($htmlContent -match "assets/index-.*\.js" -and $htmlContent -match "assets/index-.*\.css")) {
    throw "HTML did not contain bundled JS and CSS assets"
}
Write-Host "[PASS] Single Page Application entrypoint verified with bundled assets"

# F1.2: Authentication & Unauthenticated 401 Guard
Write-Host "`n=== [F1] 2. Authentication Flow & Guard ==="
try {
    $guardCheck = Invoke-RestMethod -Uri "$baseUrl/api/auth/me"
    throw "Unauthenticated /api/auth/me should have failed with 401"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -ne 401) { throw "Expected 401, got $code" }
    Write-Host "[PASS] Unauthenticated API access rejected with 401 Unauthorized"
}

$aliceLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"alice@enterprise.com","password":"AliceSecurePass123!"}'
$aliceToken = $aliceLogin.token

$bobLogin = Invoke-RestMethod -Uri "$baseUrl/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"bob@enterprise.com","password":"BobSecurePass123!"}'
$bobToken = $bobLogin.token
Write-Host "[PASS] Alice and Bob authenticated, JWT tokens acquired"

# F2.1: Notebook CRUD & Permissions
Write-Host "`n=== [F2] 3. Notebook Management (Create / Rename / Delete / RBAC) ==="
$aliceNbs = Invoke-RestMethod -Uri "$baseUrl/api/notebooks" -Headers @{ Authorization = "Bearer $aliceToken" }
$wsId = $aliceNbs[0].workspace_id

# Create Notebook
$createNbRes = Invoke-RestMethod -Uri "$baseUrl/api/notebooks" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body (@{
    workspaceId = $wsId
    name = "Product Design 2026"
    description = "Design specifications and component library"
} | ConvertTo-Json)
$nbId = $createNbRes.id
Write-Host "[PASS] Alice created notebook: $($createNbRes.name) (ID: $nbId)"

# Rename Notebook (PATCH)
$updateNbRes = Invoke-RestMethod -Uri "$baseUrl/api/notebooks/$nbId" -Method Patch -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body '{"name":"Product Design & Architecture 2026"}'
if ($updateNbRes.name -ne "Product Design & Architecture 2026") { throw "Notebook rename failed" }
Write-Host "[PASS] Alice renamed notebook: $($updateNbRes.name)"

# Bob attempts to rename Alice's notebook (Expected 403)
try {
    Invoke-RestMethod -Uri "$baseUrl/api/notebooks/$nbId" -Method Patch -ContentType "application/json" -Headers @{ Authorization = "Bearer $bobToken" } -Body '{"name":"Hacked Name"}'
    throw "Bob should have been forbidden"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -ne 403) { throw "Expected 403 for Bob, got $code" }
    Write-Host "[PASS] Bob prohibited from modifying Alice's notebook (403 Forbidden)"
}

# F2.2: Note Workflow (Create / Autosave / Read / Preview / Trash / RBAC)
Write-Host "`n=== [F2] 4. Core Note Workflow (Create -> Edit -> Autosave -> Trash) ==="
$createNoteRes = Invoke-RestMethod -Uri "$baseUrl/api/notes" -Method Post -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body (@{
    notebookId = $nbId
    title = "Design Token System Specification"
    content = "# Design Tokens`n`n- Primary: Blue/Indigo`n- Background: Zinc-50 / Zinc-950`n- Font: Inter`n`nAuto-save simulation content."
    contentFormat = "markdown"
} | ConvertTo-Json)
$noteId = $createNoteRes.id
Write-Host "[PASS] Alice created note: $($createNoteRes.title) (ID: $noteId)"

# Simulate Autosave (PATCH /api/notes/:id)
$patchRes = Invoke-RestMethod -Uri "$baseUrl/api/notes/$noteId" -Method Patch -ContentType "application/json" -Headers @{ Authorization = "Bearer $aliceToken" } -Body (@{
    title = "Design Token System Specification (v1.1)"
    content = "# Design Tokens v1.1`n`n- Primary: Blue/Indigo`n- Background: Zinc-50 / Zinc-950`n- Border radius: 8-12px`n`nAuto-saved at 800ms debounce."
} | ConvertTo-Json)
if ($patchRes.title -ne "Design Token System Specification (v1.1)") { throw "Note patch failed" }
Write-Host "[PASS] Alice updated note content and title (Auto-save verified)"

# Bob attempts to edit Alice's note (Expected 403)
try {
    Invoke-RestMethod -Uri "$baseUrl/api/notes/$noteId" -Method Patch -ContentType "application/json" -Headers @{ Authorization = "Bearer $bobToken" } -Body '{"title":"Bob Hacked Title"}'
    throw "Bob should have been forbidden"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -ne 403) { throw "Expected 403 for Bob on note patch, got $code" }
    Write-Host "[PASS] Bob prohibited from editing Alice's note (403 Forbidden)"
}

# Filter by notebook
$listByNb = Invoke-RestMethod -Uri "$baseUrl/api/notes?notebookId=$nbId" -Headers @{ Authorization = "Bearer $aliceToken" }
if ($listByNb.total -lt 1) { throw "Failed to list notes by notebookId" }
Write-Host "[PASS] Listed notes filtered by notebook: $($listByNb.total) note(s) found"

# Soft delete note
$trashRes = Invoke-RestMethod -Uri "$baseUrl/api/notes/$noteId" -Method Delete -Headers @{ Authorization = "Bearer $aliceToken" }
Write-Host "[PASS] Alice soft-deleted note to trash"

# Clean up notebook
$delNbRes = Invoke-RestMethod -Uri "$baseUrl/api/notebooks/$nbId" -Method Delete -Headers @{ Authorization = "Bearer $aliceToken" }
Write-Host "[PASS] Alice deleted test notebook"

# Bob attempts to delete Alice's primary notebook (Expected 403)
try {
    Invoke-RestMethod -Uri "$baseUrl/api/notebooks/$($aliceNbs[0].id)" -Method Delete -Headers @{ Authorization = "Bearer $bobToken" }
    throw "Bob should have been forbidden"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -ne 403) { throw "Expected 403 for Bob on notebook delete, got $code" }
    Write-Host "[PASS] Bob prohibited from deleting Alice's primary notebook (403 Forbidden)"
}

Write-Host "`n================================================================="
Write-Host " ALL STAGE F1 & F2 ACCEPTANCE TESTS PASSED!"
Write-Host "================================================================="
