Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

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

function Assert-FileContains {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path,
        [Parameter(Mandatory = $true)]
        [string[]]$Patterns,
        [Parameter(Mandatory = $true)]
        [string]$Description
    )

    if (-not (Test-Path -LiteralPath $Path)) {
        throw "Missing $Description at $Path"
    }

    $content = Get-Content -Raw -LiteralPath $Path
    foreach ($pattern in $Patterns) {
        if ($content -notmatch [regex]::Escape($pattern)) {
            throw "$Description does not contain expected text: $pattern"
        }
    }

    Write-Pass "$Description is present." $Path
}

Push-Location $repoRoot
try {
    Assert-FileContains -Path (Join-Path $repoRoot "README.md") -Description "Root README" -Patterns @(
        "Hybrid Post-Quantum DNSSEC Lab",
        "hybrid_valid = classical_dnssec_valid AND post_quantum_valid",
        "validate-phase-7.ps1"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\architecture-overview.md") -Description "Architecture overview" -Patterns @(
        "Service Layout",
        "classical_dnssec_valid AND post_quantum_valid",
        "root PQ trust anchor -> lab. PQ key -> example.lab. PQ key"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\threat-model.md") -Description "Threat model" -Patterns @(
        "Attacker Model",
        "Security Goals",
        "Demonstrated Attack Detection"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\viva-qa-pack.md") -Description "Viva Q&A pack" -Patterns @(
        "One-Minute Explanation",
        "Likely Questions",
        "Closing Statement"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\final-runbook.md") -Description "Final runbook" -Patterns @(
        "Clean Start",
        "Validate Final Report",
        "Recommended Demo Order"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\phase-8-final-documentation-viva-pack.md") -Description "Phase 8 documentation" -Patterns @(
        "Goal of Phase 8",
        "Files Added in Phase 8",
        "End State of Phase 8"
    )

    Write-Host ""
    Write-Host "All Phase 8 documentation checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
