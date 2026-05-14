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

    $tamperOutput = Invoke-DockerCompose -Arguments @("exec", "-e", "PYTHONWARNINGS=ignore", "pq-signer", "python", "/app/tamper_tests.py") -FailureMessage "Phase 6 tamper demonstrations failed."
    $passCount = ([regex]::Matches($tamperOutput, '(?m)^\[PASS\]')).Count
    if ($passCount -lt 7) {
        throw "Expected at least 7 Phase 6 pass lines, but found $passCount.`n$tamperOutput"
    }
    Write-Pass "Tamper suite detected all simulated attacks." "Pass lines: $passCount"

    $marker = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "from pathlib import Path; print(Path('/dnssec/pq/phase6.tamper-detected').read_text().strip())") -FailureMessage "Could not read the Phase 6 tamper marker."
    if ($marker -ne "detected") {
        throw "Unexpected Phase 6 marker contents: '$marker'"
    }
    Write-Pass "Phase 6 tamper marker was written." "Marker contents: $marker"

    $reportText = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "import json; from pathlib import Path; data=json.loads(Path('/dnssec/pq/phase6.tamper-report.json').read_text()); print(data['baseline_valid']); print(data['all_tamper_tests_detected']); print(len(data['tests'])); print(', '.join(test['name'] for test in data['tests']))") -FailureMessage "Could not read the Phase 6 tamper report."
    $reportLines = @($reportText -split '\r?\n' | Where-Object { $_ -ne "" })
    if ($reportLines.Count -lt 4) {
        throw "Phase 6 report output was incomplete.`n$reportText"
    }
    if ($reportLines[0] -ne "True" -or $reportLines[1] -ne "True") {
        throw "Phase 6 report did not confirm baseline and tamper detection.`n$reportText"
    }
    if ([int]$reportLines[2] -lt 6) {
        throw "Expected at least 6 tamper tests, got $($reportLines[2])."
    }
    Write-Pass "Phase 6 tamper report is present." "Tests: $($reportLines[3])"

    Write-Host ""
    Write-Host "All Phase 6 tamper demonstration checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
