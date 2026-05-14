Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Invoke-DockerCompose {
    param(
        [Parameter(Mandatory = $true)]
        [string[]]$Arguments,
        [Parameter(Mandatory = $true)]
        [string]$FailureMessage
    )

    $output = & docker compose @Arguments 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "$FailureMessage`n$($output | Out-String)"
    }

    return ($output | Out-String).Trim()
}

function Write-Pass {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Message,
        [string]$Detail = ""
    )

    Write-Host "[PASS] $Message" -ForegroundColor Green
    if ($Detail) {
        Write-Host "       $Detail"
    }
}

Push-Location $repoRoot
try {
    $containerList = Invoke-DockerCompose -Arguments @("ps", "--services", "--status", "running") -FailureMessage "Could not query running services."
    if ($containerList -notmatch '(^|\r?\n)pq-signer(\r?\n|$)') {
        throw "The pq-signer service is not running. Start the stack with 'docker compose up --build -d' first."
    }
    Write-Pass "pq-signer service is running."

    $verificationOutput = Invoke-DockerCompose -Arguments @("exec", "-e", "PYTHONWARNINGS=ignore", "pq-signer", "python", "/app/verify_manifests.py") -FailureMessage "PQ trust-chain verification failed."
    $bundlePassCount = ([regex]::Matches($verificationOutput, '(?m)^\[PASS\].*bundle verified')).Count
    $delegationPassCount = ([regex]::Matches($verificationOutput, '(?m)^\[PASS\].*(trust anchor|delegation verified)')).Count

    if ($bundlePassCount -lt 3) {
        throw "Expected bundle verification passes for 3 zones, but found $bundlePassCount.`n$verificationOutput"
    }
    if ($delegationPassCount -lt 3) {
        throw "Expected PQ chain verification passes for 3 zones, but found $delegationPassCount.`n$verificationOutput"
    }
    Write-Pass "PQ signer verified all zone bundles." "Zones verified: $bundlePassCount"
    Write-Pass "PQ trust chain verified from root to authoritative zone." "Chain checks: $delegationPassCount"

    $verifiedMarker = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "from pathlib import Path; print(Path('/dnssec/pq/phase4.verified').read_text().strip())") -FailureMessage "Could not read the Phase 4 verified marker."
    if ($verifiedMarker -ne "verified") {
        throw "Unexpected Phase 4 verified marker contents: '$verifiedMarker'"
    }
    Write-Pass "Phase 4 verification marker was written." "Marker contents: $verifiedMarker"

    $summaryText = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "import json; from pathlib import Path; data=json.loads(Path('/dnssec/pq/phase4.verified.json').read_text()); print(data['pq_trust_anchor_zone_id']); print(' -> '.join(data['pq_trust_chain'])); print(len(data['verified_chain']))") -FailureMessage "Could not read the Phase 4 verification summary."
    $summaryLines = @($summaryText -split '\r?\n' | Where-Object { $_ -ne "" })
    if ($summaryLines.Count -lt 3) {
        throw "Phase 4 verification summary output was incomplete.`n$summaryText"
    }
    if ($summaryLines[0] -ne "root") {
        throw "Unexpected PQ trust anchor: $($summaryLines[0])"
    }
    if ($summaryLines[2] -ne "3") {
        throw "Expected 3 verified chain entries, got $($summaryLines[2])"
    }
    Write-Pass "Phase 4 verification summary is present." "Trust chain: $($summaryLines[1])"

    Write-Host ""
    Write-Host "All Phase 4 post-quantum trust-chain checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
