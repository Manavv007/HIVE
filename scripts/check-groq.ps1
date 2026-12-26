param([Parameter(Mandatory=$true)][uri]$Site)
$ErrorActionPreference = 'Stop'
if ($Site.Scheme -ne 'https' -or $Site.UserInfo -or $Site.Query -or $Site.Fragment) {
    throw 'Use a public HTTPS site URL without credentials, query or fragment.'
}
$checker = Join-Path $PSScriptRoot '../.cache/cognizant/conformance/check_site.mjs'
if (!(Test-Path $checker)) { throw 'Run npm run build first.' }
$manifest = Invoke-RestMethod -Uri ([uri]::new($Site, '/agent-manifest.json')) -MaximumRedirection 0
if ($manifest.llm_router.base_url -ne 'https://api.groq.com/openai/v1' -or
    $manifest.llm_router.byok_router -ne 'https://api.groq.com/openai/v1') {
    throw 'The live site is not yet configured for Groq. Check your deployment.'
}
$prior = $env:CONFORMANCE_GROQ_API_KEY
$key = Read-Host 'Groq API key for real model testing (hidden, uses quota)' -AsSecureString
try {
    if (!$key.Length) { throw 'A key is required for the live test.' }
    $env:CONFORMANCE_GROQ_API_KEY = [System.Net.NetworkCredential]::new('', $key).Password
    node $checker $Site.AbsoluteUri
    if ($LASTEXITCODE) { throw 'Conformance failed. Review the checker output.' }
    Write-Host 'Confirm P2 page.model says PASS. INFO means real inference was not verified.'
} finally {
    $env:CONFORMANCE_GROQ_API_KEY = $prior
    $key.Dispose()
}
