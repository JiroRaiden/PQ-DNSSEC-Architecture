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

function Invoke-ChildPowerShellScript {
    param(
        [Parameter(Mandatory = $true)]
        [string]$ScriptPath,
        [Parameter(Mandatory = $true)]
        [string]$ExpectedSuccessLine,
        [Parameter(Mandatory = $true)]
        [string]$FailureMessage
    )

    $output = & powershell -NoProfile -ExecutionPolicy Bypass -File $ScriptPath 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "$FailureMessage`n$($output | Out-String)"
    }

    $text = ($output | Out-String).Trim()
    if ($text -notmatch [regex]::Escape($ExpectedSuccessLine)) {
        throw "$FailureMessage`nExpected success line: $ExpectedSuccessLine`n$text"
    }

    return $text
}

function Write-Section {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Title
    )

    Write-Host ""
    Write-Host "=== $Title ===" -ForegroundColor Cyan
}

function Write-Proof {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Label,
        [Parameter(Mandatory = $true)]
        [string]$Value
    )

    Write-Host "[OK] $Label" -ForegroundColor Green
    Write-Host "     $Value"
}

Push-Location $repoRoot
try {
    Write-Host "Hybrid Post-Quantum DNSSEC Demo" -ForegroundColor Yellow
    Write-Host "Repo: $repoRoot"

    $servicesOutput = Invoke-DockerCompose -Arguments @("ps", "--services", "--status", "running") -FailureMessage "Could not query running services."
    foreach ($service in @("root-ns", "tld-ns", "auth-ns", "resolver", "pq-signer")) {
        if ($servicesOutput -notmatch "(^|\r?\n)$service(\r?\n|$)") {
            throw "The $service service is not running. Start the stack with 'docker compose up --build -d' first."
        }
    }
    Write-Proof -Label "Containers are running" -Value "root-ns, tld-ns, auth-ns, resolver, pq-signer"

    Write-Section -Title "1. Classical DNSSEC Proof"
    $digOutput = Invoke-DockerCompose -Arguments @("exec", "resolver", "dig", "@127.0.0.1", "www.example.lab", "A", "+dnssec") -FailureMessage "Could not query the validating resolver."
    if ($digOutput -notmatch 'status:\s+NOERROR') {
        throw "Resolver response did not return NOERROR.`n$digOutput"
    }
    if ($digOutput -notmatch 'flags:\s+.*\bad\b') {
        throw "Resolver response did not contain the ad flag.`n$digOutput"
    }
    if ($digOutput -notmatch '(?m)^www\.example\.lab\.\s+\d+\s+IN\s+A\s+172\.20\.0\.4\s*$') {
        throw "Resolver response did not contain the expected A record.`n$digOutput"
    }
    if ($digOutput -notmatch '(?m)^www\.example\.lab\.\s+\d+\s+IN\s+RRSIG\s+A\s+') {
        throw "Resolver response did not contain an A-record RRSIG.`n$digOutput"
    }
    Write-Proof -Label "Resolver validated DNSSEC answer" -Value "status=NOERROR, flags include ad, answer=www.example.lab. A 172.20.0.4, RRSIG present"

    Write-Section -Title "2. Hybrid Validation Proof"
    $phase5Text = Invoke-ChildPowerShellScript `
        -ScriptPath (Join-Path $repoRoot "tools\validate-phase-5.ps1") `
        -ExpectedSuccessLine "All Phase 5 hybrid DNSSEC + post-quantum validation checks passed." `
        -FailureMessage "Phase 5 hybrid validation failed."
    $phase5JsonText = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "import json; from pathlib import Path; data=json.loads(Path('/dnssec/pq/phase5.hybrid-report.json').read_text()); print(data['classical_dnssec_valid']); print(data['post_quantum_valid']); print(data['hybrid_valid']); print(' -> '.join(data['post_quantum']['trust_chain']))") -FailureMessage "Could not read the Phase 5 report."
    $phase5Lines = @($phase5JsonText -split '\r?\n' | Where-Object { $_ -ne "" })
    Write-Proof -Label "Hybrid validator passed" -Value "classical_dnssec_valid=$($phase5Lines[0]); post_quantum_valid=$($phase5Lines[1]); hybrid_valid=$($phase5Lines[2]); trust_chain=$($phase5Lines[3])"

    Write-Section -Title "3. Tamper Detection Proof"
    $phase6Text = Invoke-ChildPowerShellScript `
        -ScriptPath (Join-Path $repoRoot "tools\validate-phase-6.ps1") `
        -ExpectedSuccessLine "All Phase 6 tamper demonstration checks passed." `
        -FailureMessage "Phase 6 tamper demonstration failed."
    $phase6JsonText = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "import json; from pathlib import Path; data=json.loads(Path('/dnssec/pq/phase6.tamper-report.json').read_text()); print(data['baseline_valid']); print(data['all_tamper_tests_detected']); print(len(data['tests']))") -FailureMessage "Could not read the Phase 6 report."
    $phase6Lines = @($phase6JsonText -split '\r?\n' | Where-Object { $_ -ne "" })
    Write-Proof -Label "Tamper tests were detected" -Value "baseline_valid=$($phase6Lines[0]); all_tamper_tests_detected=$($phase6Lines[1]); test_count=$($phase6Lines[2])"

    Write-Section -Title "4. Final Report Proof"
    $phase7Text = Invoke-ChildPowerShellScript `
        -ScriptPath (Join-Path $repoRoot "tools\validate-phase-7.ps1") `
        -ExpectedSuccessLine "All Phase 7 final report checks passed." `
        -FailureMessage "Phase 7 final report generation failed."
    $phase7JsonText = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "-c", "import json; from pathlib import Path; data=json.loads(Path('/dnssec/pq/phase7.final-report.json').read_text()); print(data['overall_status']); print(data['hybrid_validation']['hybrid_valid']); print(data['tamper_demonstrations']['all_tamper_tests_detected']); print(data['tamper_demonstrations']['test_count'])") -FailureMessage "Could not read the Phase 7 final report."
    $phase7Lines = @($phase7JsonText -split '\r?\n' | Where-Object { $_ -ne "" })
    Write-Proof -Label "Final report says project passed" -Value "overall_status=$($phase7Lines[0]); hybrid_valid=$($phase7Lines[1]); tamper_detected=$($phase7Lines[2]); tamper_test_count=$($phase7Lines[3])"

    Write-Section -Title "5. What To Show Your Teacher"
    Write-Host "Run these if they ask for more detail:" -ForegroundColor Yellow
    Write-Host "  docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec"
    Write-Host "  powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-5.ps1"
    Write-Host "  powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-6.ps1"
    Write-Host "  powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-7.ps1"
    Write-Host "  docker compose exec pq-signer cat /dnssec/pq/phase7.final-report.md"

    Write-Host ""
    Write-Host "Demo complete: classical DNSSEC works, hybrid PQ validation passes, tampering is detected, and the final report is PASS." -ForegroundColor Green
}
finally {
    Pop-Location
}
