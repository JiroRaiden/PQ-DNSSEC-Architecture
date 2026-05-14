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

    $reportOutput = Invoke-DockerCompose -Arguments @("exec", "-e", "PYTHONWARNINGS=ignore", "pq-signer", "python", "/app/final_report.py") -FailureMessage "Phase 7 final report generation failed."
    if ($reportOutput -notmatch '\[PASS\] Final hybrid report generated') {
        throw "Final report generator did not report success.`n$reportOutput"
    }
    Write-Pass "Final report generator completed."

    $marker = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "from pathlib import Path; print(Path('/dnssec/pq/phase7.report-ready').read_text().strip())") -FailureMessage "Could not read the Phase 7 report marker."
    if ($marker -ne "ready") {
        throw "Unexpected Phase 7 marker contents: '$marker'"
    }
    Write-Pass "Phase 7 report marker was written." "Marker contents: $marker"

    $reportText = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "import json; from pathlib import Path; data=json.loads(Path('/dnssec/pq/phase7.final-report.json').read_text()); print(data['overall_status']); print(data['hybrid_validation']['hybrid_valid']); print(data['tamper_demonstrations']['all_tamper_tests_detected']); print(data['tamper_demonstrations']['test_count'])") -FailureMessage "Could not read the Phase 7 final report."
    $reportLines = @($reportText -split '\r?\n' | Where-Object { $_ -ne "" })
    if ($reportLines.Count -lt 4) {
        throw "Phase 7 report output was incomplete.`n$reportText"
    }
    if ($reportLines[0] -ne "PASS" -or $reportLines[1] -ne "True" -or $reportLines[2] -ne "True") {
        throw "Phase 7 report did not contain passing verdicts.`n$reportText"
    }
    if ([int]$reportLines[3] -lt 6) {
        throw "Expected at least 6 tamper tests in the final report, got $($reportLines[3])."
    }
    Write-Pass "Phase 7 JSON report is present." "Overall status: $($reportLines[0]); Tamper tests: $($reportLines[3])"

    $markdownCheck = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "from pathlib import Path; text=Path('/dnssec/pq/phase7.final-report.md').read_text(); print('Hybrid Post-Quantum DNSSEC Final Report' in text); print('Overall status: **PASS**' in text)") -FailureMessage "Could not read the Phase 7 Markdown report."
    $markdownLines = @($markdownCheck -split '\r?\n' | Where-Object { $_ -ne "" })
    if ($markdownLines.Count -lt 2 -or $markdownLines[0] -ne "True" -or $markdownLines[1] -ne "True") {
        throw "Phase 7 Markdown report did not contain expected content.`n$markdownCheck"
    }
    Write-Pass "Phase 7 Markdown report is present."

    Write-Host ""
    Write-Host "All Phase 7 final report checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
