# Phase 7 From-Scratch Documentary

## Why this file exists

This file is the full build diary for Phase 7 only.

Phase 7 starts from a completed Phase 6 system.

That means all of this already works before Phase 7 begins:

- the classical DNSSEC hierarchy validates
- the PQ signing layer produces signed manifest bundles
- the PQ trust chain verifies
- the hybrid verdict verifies
- the tamper demonstrations prove that invalid PQ data is rejected

Phase 7 does not add a new cryptographic layer.

Instead, it combines the evidence from the earlier phases into one final report that is easy to inspect, present, and defend.

## What Phase 7 is supposed to achieve

By the end of Phase 7, the project must generate final artifacts that summarize:

- the classical DNSSEC validation result
- the post-quantum trust-chain result
- the hybrid verdict
- the tamper demonstration result

The final top-level decision should be:

```text
overall_status = PASS
```

That status should only be true if:

```text
hybrid_valid = true
all_tamper_tests_detected = true
```

## Important historical note

The current repository has already moved past Phase 7.

Phase 8 later added the final documentation pack, but the Phase 7 runtime files are still the same core files used today:

- [final_report.py](D:/dnssec-lab/pq-signer/final_report.py)
- [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh)
- [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile)

In this document, I am writing the completed Phase 7 form of those files.

## Step 1: Confirm Phase 6 is already working

Before starting Phase 7, Phase 6 must already succeed.

Run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-6.ps1
```

If Phase 6 is correct, the script should end with:

```text
All Phase 6 tamper demonstration checks passed.
```

Only then should you begin Phase 7.

## Step 2: Decide what the final report must do

At the end of Phase 6, the project already had three important machine-readable results:

- Phase 4 PQ verification summary
- Phase 5 hybrid validation report
- Phase 6 tamper report

So Phase 7 was designed to do one thing:

read those existing artifacts and transform them into one final project-level summary.

That summary needed two outputs:

- JSON for machine-readable grading and validation
- Markdown for screenshots, report appendices, and viva demos

## Step 3: Decide what files Phase 7 should read and write

The chosen input files were:

- `/dnssec/pq/phase4.verified.json`
- `/dnssec/pq/phase5.hybrid-report.json`
- `/dnssec/pq/phase6.tamper-report.json`

The chosen output files were:

- `/dnssec/pq/phase7.final-report.json`
- `/dnssec/pq/phase7.final-report.md`
- `/dnssec/pq/phase7.report-ready`

The marker file exists so later validation scripts can confirm the phase completed.

## Step 4: Create `final_report.py`

Create [final_report.py](D:/dnssec-lab/pq-signer/final_report.py) with this Phase 7 content:

```python
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def read_json(path: Path, description: str) -> dict:
    if not path.exists():
        raise RuntimeError(f"Missing {description}: {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def pass_fail(value: bool) -> str:
    return "PASS" if value else "FAIL"


def build_phase_summary(phase4: dict, phase5: dict, phase6: dict) -> dict:
    classical = phase5["classical_dnssec"]
    pq = phase5["post_quantum"]
    tamper_tests = phase6["tests"]

    return {
        "phase": 7,
        "artifact_type": "hybrid-dnssec-final-report",
        "generated_at": utc_now(),
        "overall_status": "PASS"
        if phase5["hybrid_valid"] and phase6["all_tamper_tests_detected"]
        else "FAIL",
        "architecture": {
            "classical_dnssec_path": "root -> lab. -> example.lab. -> www.example.lab.",
            "post_quantum_path": "root PQ trust anchor -> lab. PQ key -> example.lab. PQ key -> signed zone artifact",
            "hybrid_rule": "hybrid_valid = classical_dnssec_valid AND post_quantum_valid",
        },
        "classical_dnssec": {
            "status": pass_fail(phase5["classical_dnssec_valid"]),
            "query_name": classical["query_name"],
            "query_type": classical["query_type"],
            "answer": classical["answer"],
            "resolver": classical["resolver"],
            "dns_response_status": classical["status"],
            "flags": classical["flags"],
            "checks": classical["checks"],
        },
        "post_quantum": {
            "status": pass_fail(phase5["post_quantum_valid"]),
            "trust_anchor": pq["trust_anchor"],
            "trust_chain": pq["trust_chain"],
            "verified_chain": pq["verified_chain"],
            "verified_zones": pq["verified_zones"],
            "phase4_summary": {
                "pq_trust_anchor_zone_id": phase4["pq_trust_anchor_zone_id"],
                "pq_trust_chain": phase4["pq_trust_chain"],
                "verified_chain_count": len(phase4["verified_chain"]),
                "verified_zone_count": len(phase4["verified_zones"]),
            },
        },
        "hybrid_validation": {
            "status": pass_fail(phase5["hybrid_valid"]),
            "classical_dnssec_valid": phase5["classical_dnssec_valid"],
            "post_quantum_valid": phase5["post_quantum_valid"],
            "hybrid_valid": phase5["hybrid_valid"],
        },
        "tamper_demonstrations": {
            "status": pass_fail(phase6["all_tamper_tests_detected"]),
            "baseline_valid": phase6["baseline_valid"],
            "all_tamper_tests_detected": phase6["all_tamper_tests_detected"],
            "test_count": len(tamper_tests),
            "tests": tamper_tests,
        },
    }


def render_markdown(report: dict) -> str:
    classical = report["classical_dnssec"]
    pq = report["post_quantum"]
    hybrid = report["hybrid_validation"]
    tamper = report["tamper_demonstrations"]

    tamper_rows = "\n".join(
        f"| {test['name']} | {pass_fail(test['detected'])} | `{test['failure_message']}` |"
        for test in tamper["tests"]
    )
    chain = " -> ".join(pq["trust_chain"])
    flags = ", ".join(classical["flags"])

    return f"""# Hybrid Post-Quantum DNSSEC Final Report

Generated at: `{report['generated_at']}`

Overall status: **{report['overall_status']}**

## Architecture

- Classical DNSSEC path: `{report['architecture']['classical_dnssec_path']}`
- Post-quantum path: `{report['architecture']['post_quantum_path']}`
- Hybrid rule: `{report['architecture']['hybrid_rule']}`

## Classical DNSSEC Result

Status: **{classical['status']}**

- Query: `{classical['query_name']} {classical['query_type']}`
- Resolver: `{classical['resolver']}`
- DNS status: `{classical['dns_response_status']}`
- Flags: `{flags}`
- Answer: `{classical['answer']}`

## Post-Quantum Result

Status: **{pq['status']}**

- Trust anchor: `{pq['trust_anchor']}`
- Trust chain: `{chain}`
- Verified chain entries: `{len(pq['verified_chain'])}`
- Verified zone bundles: `{len(pq['verified_zones'])}`

## Hybrid Verdict

Status: **{hybrid['status']}**

```json
{json.dumps(hybrid, indent=2)}
```

## Tamper Demonstrations

Status: **{tamper['status']}**

- Baseline valid before tampering: `{tamper['baseline_valid']}`
- Tamper tests detected: `{tamper['all_tamper_tests_detected']}`
- Test count: `{tamper['test_count']}`

| Test | Result | Detection Evidence |
| --- | --- | --- |
{tamper_rows}

## Viva Explanation

This project keeps standard DNSSEC interoperability while adding a parallel post-quantum integrity layer. The classical resolver proves the DNS answer through the normal DNSSEC chain and returns authenticated data. The PQ layer signs the DNSSEC-signed zone artifacts with ML-DSA-65 and verifies a separate root-to-authoritative PQ trust chain. The final hybrid verdict is valid only when both validation paths pass. Phase 6 then proves the negative path by showing that tampered manifests, zone artifacts, signatures, and delegations are rejected.
"""


def main() -> None:
    phase4 = read_json(PQ_ROOT / "phase4.verified.json", "Phase 4 PQ verification summary")
    phase5 = read_json(PQ_ROOT / "phase5.hybrid-report.json", "Phase 5 hybrid report")
    phase6 = read_json(PQ_ROOT / "phase6.tamper-report.json", "Phase 6 tamper report")

    report = build_phase_summary(phase4, phase5, phase6)
    if report["overall_status"] != "PASS":
        raise RuntimeError("Final report cannot pass because one or more validation phases failed.")

    report_path = PQ_ROOT / "phase7.final-report.json"
    markdown_path = PQ_ROOT / "phase7.final-report.md"
    marker_path = PQ_ROOT / "phase7.report-ready"

    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    markdown_path.write_text(render_markdown(report), encoding="utf-8")
    marker_path.write_text("ready\n", encoding="utf-8")

    print("[PASS] Final hybrid report generated.", flush=True)
    print(f"[PASS] Overall status: {report['overall_status']}", flush=True)
    print("Phase 7 report artifacts written to /dnssec/pq/phase7.final-report.*", flush=True)


if __name__ == "__main__":
    main()
```

## Step 5: Understand why `final_report.py` was written this way

This script was intentionally simple.

It does not re-run every earlier verification from scratch.

Instead, it trusts the already-generated Phase 4, 5, and 6 artifacts and turns them into one final summary.

That was the right design because:

- Phase 4 already proves PQ chain integrity
- Phase 5 already proves hybrid validation
- Phase 6 already proves attack detection
- Phase 7 should summarize, not duplicate all previous logic

The script therefore does three kinds of work:

1. load upstream phase artifacts
2. build one normalized final JSON structure
3. render a human-readable Markdown report from that JSON

## Step 6: Update `pq-signer/Dockerfile`

Phase 7 needed the PQ container to include the new final report script.

By the end of Phase 7, after the runtime compatibility fix was applied, the Dockerfile had this form:

```dockerfile
FROM python:3.12-slim

RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    build-essential cmake git ca-certificates dnsutils libssl-dev && \
    rm -rf /var/lib/apt/lists/*

RUN git clone --depth=1 https://github.com/open-quantum-safe/liboqs /tmp/liboqs && \
    cmake -S /tmp/liboqs -B /tmp/liboqs/build \
    -DBUILD_SHARED_LIBS=ON \
    -DOQS_MINIMAL_BUILD="SIG_ml_dsa_65" && \
    cmake --build /tmp/liboqs/build --parallel && \
    cmake --build /tmp/liboqs/build --target install && \
    rm -rf /tmp/liboqs

RUN git clone --depth=1 --branch 0.12.0 https://github.com/open-quantum-safe/liboqs-python /tmp/liboqs-python && \
    pip install --no-cache-dir /tmp/liboqs-python && \
    rm -rf /tmp/liboqs-python

ENV LD_LIBRARY_PATH=/usr/local/lib

WORKDIR /app

COPY entrypoint.sh /app/entrypoint.sh
COPY pq_signer.py /app/pq_signer.py
COPY verify_manifests.py /app/verify_manifests.py
COPY hybrid_verifier.py /app/hybrid_verifier.py
COPY tamper_tests.py /app/tamper_tests.py
COPY final_report.py /app/final_report.py

RUN chmod +x /app/entrypoint.sh

CMD ["/app/entrypoint.sh"]
```

## Step 7: Update `pq-signer/entrypoint.sh`

Phase 6 already ran:

1. `pq_signer.py`
2. `verify_manifests.py`
3. `hybrid_verifier.py`
4. `tamper_tests.py`

Phase 7 added the final fifth step:

5. `final_report.py`

Create or update [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) to this Phase 7 form:

```sh
#!/usr/bin/env sh
set -eu

python /app/pq_signer.py
python /app/verify_manifests.py
python /app/hybrid_verifier.py
python /app/tamper_tests.py
python /app/final_report.py
exec tail -f /dev/null
```

## Step 8: Create the Phase 7 validator script

Create [validate-phase-7.ps1](D:/dnssec-lab/tools/validate-phase-7.ps1) with this content:

```powershell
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

    $reportOutput = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "/app/final_report.py") -FailureMessage "Phase 7 final report generation failed."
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
```

## Step 9: Create the human-readable Phase 7 summary file

Create [phase-7-final-hybrid-report.md](D:/dnssec-lab/docs/phase-7-final-hybrid-report.md).

That file is the short user-facing summary for this phase.

It explains:

- the goal of the final report
- what `final_report.py` reads and writes
- why the phase matters
- how to run the validator
- how to explain the phase to a professor

This file is the short public summary.

This current document is the detailed rebuild diary.

## Step 10: What did not need to change in Phase 7

Phase 7 did not require changes to:

- the DNS zone files
- BIND configuration
- the Phase 4 PQ trust model
- the Phase 5 hybrid-verifier logic
- the Phase 6 tamper-test logic
- `docker-compose.yml`

That is important because Phase 7 was a reporting layer, not a redesign of the architecture.

## Step 11: How to run Phase 7

From the repo root:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-7.ps1
```

## Step 12: What success should look like

When Phase 7 is working, the validator should confirm:

- `pq-signer` is running
- the final report generator completes
- the report marker exists
- the JSON report says `overall_status = PASS`
- the Markdown report exists and contains the expected title and status

The final line should be:

```text
All Phase 7 final report checks passed.
```

## Step 13: How I checked that the Phase 7 code was correct

I checked Phase 7 in layers.

### Check 1: Python syntax

I checked the report generator compiled:

```powershell
python -m py_compile .\pq-signer\final_report.py
```

### Check 2: PowerShell syntax

I checked the validation script parsed:

```powershell
powershell -NoProfile -Command "& { . .\tools\validate-phase-7.ps1 }"
```

### Check 3: Compose configuration

I checked the Compose file still parsed correctly:

```powershell
docker compose config
```

### Check 4: Final end-to-end output

The final proof was:

- `phase7.final-report.json` exists
- `phase7.final-report.md` exists
- `phase7.report-ready` exists
- `overall_status` is `PASS`
- `hybrid_valid` is `True`
- tamper detection remains `True`

## Step 14: What happened during the original live Phase 7 run

This part matters because you asked for the real history, not just the final code.

When Phase 7 was first stabilized, I also had to fix a PQ container runtime compatibility problem.

That is why the current container setup includes:

- pinned `liboqs-python` release `0.12.0`
- defensive `hasattr(...)` checks around some `oqs` helper functions in [pq_signer.py](D:/dnssec-lab/pq-signer/pq_signer.py)

Those changes were necessary so the whole startup chain would run reliably.

Once that was fixed, the full startup path passed:

- Phase 4 PQ chain verification
- Phase 5 hybrid validation
- Phase 6 tamper demonstrations
- Phase 7 final report generation

There was one additional practical note during that live run:

the DNS containers that were already running on the machine were older images, so I manually copied the signed zone files into `/dnssec/zones` for that one verification run.

That was a live-run workaround, not a design requirement.

The checked-in startup/export scripts already contain the correct automatic export logic, so a fresh rebuild should handle it normally.

## Step 15: Later maintenance notes that touch Phase 7

After Phase 7, Phase 8 added the documentation pack, but it did not change the core Phase 7 reporting logic.

That means the current versions of these files are still the completed Phase 7 runtime versions:

- [final_report.py](D:/dnssec-lab/pq-signer/final_report.py)
- [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh)
- [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile)
- [validate-phase-7.ps1](D:/dnssec-lab/tools/validate-phase-7.ps1)

## Step 16: End state of Phase 7

At the end of Phase 7, the project had:

- a working classical DNSSEC path
- a working PQ trust-chain path
- a working hybrid verdict
- working tamper demonstrations
- a final machine-readable JSON report
- a final presentation-friendly Markdown report
- a completion marker for automation and validation

This was the phase where the project stopped being a set of separate checks and became one clean final story.

## Short rebuild checklist

If you want the shortest possible rebuild order for Phase 7, do this:

1. Finish Phase 6 first.
2. Create [final_report.py](D:/dnssec-lab/pq-signer/final_report.py).
3. Update [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) to copy the new script.
4. Update [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) to run `final_report.py`.
5. Create [validate-phase-7.ps1](D:/dnssec-lab/tools/validate-phase-7.ps1).
6. Create [phase-7-final-hybrid-report.md](D:/dnssec-lab/docs/phase-7-final-hybrid-report.md).
7. Run:

```powershell
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-7.ps1
```

If the script ends with:

```text
All Phase 7 final report checks passed.
```

then Phase 7 is working correctly.
