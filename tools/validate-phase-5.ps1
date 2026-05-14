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
    foreach ($service in @("resolver", "pq-signer")) {
        if ($containerList -notmatch "(^|\r?\n)$service(\r?\n|$)") {
            throw "The $service service is not running. Start the stack with 'docker compose up --build -d' first."
        }
    }
    Write-Pass "Hybrid validation services are running." "Services: resolver, pq-signer"

    $verificationOutput = Invoke-DockerCompose -Arguments @("exec", "-e", "PYTHONWARNINGS=ignore", "pq-signer", "python", "/app/hybrid_verifier.py") -FailureMessage "Hybrid DNSSEC + PQ validation failed."
    if ($verificationOutput -notmatch '\[PASS\] Classical DNSSEC validated') {
        throw "Hybrid verifier did not report classical DNSSEC success.`n$verificationOutput"
    }
    if ($verificationOutput -notmatch '\[PASS\] Post-quantum trust chain validated') {
        throw "Hybrid verifier did not report PQ trust-chain success.`n$verificationOutput"
    }
    if ($verificationOutput -notmatch '\[PASS\] Hybrid DNSSEC \+ PQ verdict is valid') {
        throw "Hybrid verifier did not report a valid hybrid verdict.`n$verificationOutput"
    }
    Write-Pass "Hybrid verifier accepted both validation paths."

    $marker = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "from pathlib import Path; print(Path('/dnssec/pq/phase5.hybrid-valid').read_text().strip())") -FailureMessage "Could not read the Phase 5 hybrid marker."
    if ($marker -ne "valid") {
        throw "Unexpected Phase 5 marker contents: '$marker'"
    }
    Write-Pass "Phase 5 hybrid marker was written." "Marker contents: $marker"

    $reportText = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "import json; from pathlib import Path; data=json.loads(Path('/dnssec/pq/phase5.hybrid-report.json').read_text()); print(data['classical_dnssec_valid']); print(data['post_quantum_valid']); print(data['hybrid_valid']); print(' -> '.join(data['post_quantum']['trust_chain']))") -FailureMessage "Could not read the Phase 5 hybrid report."
    $reportLines = @($reportText -split '\r?\n' | Where-Object { $_ -ne "" })
    if ($reportLines.Count -lt 4) {
        throw "Phase 5 report output was incomplete.`n$reportText"
    }
    if ($reportLines[0] -ne "True" -or $reportLines[1] -ne "True" -or $reportLines[2] -ne "True") {
        throw "Phase 5 report did not contain all true verdicts.`n$reportText"
    }
    Write-Pass "Phase 5 hybrid report is present." "PQ chain: $($reportLines[3])"

    Write-Host ""
    Write-Host "All Phase 5 hybrid DNSSEC + post-quantum validation checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
