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

    $verificationOutput = Invoke-DockerCompose -Arguments @("exec", "-e", "PYTHONWARNINGS=ignore", "pq-signer", "python", "/app/verify_manifests.py") -FailureMessage "PQ manifest verification failed."
    $passCount = ([regex]::Matches($verificationOutput, '(?m)^\[PASS\]')).Count
    if ($passCount -lt 3) {
        throw "Expected verification passes for 3 zones, but found $passCount.`n$verificationOutput"
    }
    Write-Pass "PQ signer verified all generated zone bundles." "Zones verified: $passCount"

    $verifiedMarker = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "from pathlib import Path; print(Path('/dnssec/pq/phase3.verified').read_text().strip())") -FailureMessage "Could not read the Phase 3 verified marker."
    if ($verifiedMarker -ne "verified") {
        throw "Unexpected Phase 3 verified marker contents: '$verifiedMarker'"
    }
    Write-Pass "Phase 3 verification marker was written." "Marker contents: $verifiedMarker"

    $summaryText = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "import json; from pathlib import Path; data=json.loads(Path('/dnssec/pq/phase3.summary.json').read_text()); print(data['pq_signature_algorithm']); print(', '.join(zone['zone_id'] for zone in data['zones']))") -FailureMessage "Could not read the Phase 3 summary artifact."
    $summaryLines = @($summaryText -split '\r?\n' | Where-Object { $_ -ne "" })
    if ($summaryLines.Count -lt 2) {
        throw "Phase 3 summary output was incomplete.`n$summaryText"
    }
    Write-Pass "Phase 3 summary artifact is present." "Algorithm: $($summaryLines[0]); Zones: $($summaryLines[1])"

    Write-Host ""
    Write-Host "All Phase 3 post-quantum signing checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
