# Phase 5 From-Scratch Documentary

## Why this file exists

This file is the full build diary for Phase 5 only.

Phase 5 starts from a completed Phase 4 system.

That means:

- the classical DNSSEC hierarchy already works
- the PQ sidecar already signs zone artifacts
- the PQ trust chain already exists:
  `root -> lab -> example.lab`
- Phase 4 verification already proves PQ bundle integrity and PQ parent-to-child trust

Phase 5 does not invent a new trust chain.

Instead, it combines the two validation worlds into one final answer:

- classical DNSSEC validation
- post-quantum trust-chain validation

## What Phase 5 is supposed to achieve

By the end of Phase 5, the project must produce one combined verdict that says:

```text
hybrid_valid = classical_dnssec_valid AND post_quantum_valid
```

That means the project should only accept the final result if:

- the resolver validates the classical DNSSEC answer
- the PQ sidecar validates the PQ trust-chain artifacts

## Important historical note

The current repository has already moved past Phase 5.

So some files that were first touched in Phase 5 now also include later work:

- [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh)
- [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile)
- [docker-compose.yml](D:/dnssec-lab/docker-compose.yml)

In this document, I am writing the original Phase 5 form of those files, not the later Phase 6-8 form.

## Step 1: Confirm Phase 4 is already working

Before starting Phase 5, Phase 4 must already succeed.

Run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-4.ps1
```

If Phase 4 is correct, the script should end with:

```text
All Phase 4 post-quantum trust-chain checks passed.
```

Only then should you begin Phase 5.

## Step 2: Decide what Phase 5 must prove

Phase 4 already proved the PQ side works.

But Phase 4 still left two separate proof paths:

- classical DNSSEC proof
- PQ proof

Phase 5 was created to merge those into one clear hybrid decision.

The design chosen was:

- query the resolver directly from inside the PQ container
- parse the DNSSEC answer
- rerun the PQ trust-chain verification
- write one final report containing both results

## Step 3: Create `hybrid_verifier.py`

Create [hybrid_verifier.py](D:/dnssec-lab/pq-signer/hybrid_verifier.py) with this Phase 5 content:

```python
from __future__ import annotations

import json
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"
RESOLVER_IP = "172.20.0.5"
QUERY_NAME = "www.example.lab."
QUERY_TYPE = "A"
EXPECTED_A = "172.20.0.4"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def run_command(command: list[str], retries: int = 1, delay_seconds: int = 1) -> str:
    last_error = ""
    for attempt in range(1, retries + 1):
        result = subprocess.run(command, check=False, capture_output=True, text=True)
        output = (result.stdout + result.stderr).strip()
        if result.returncode == 0:
            return output

        last_error = output
        if attempt < retries:
            print(f"Waiting for command to succeed: {' '.join(command)}", flush=True)
            time.sleep(delay_seconds)

    raise RuntimeError(f"Command failed after {retries} attempt(s): {' '.join(command)}\n{last_error}")


def validate_classical_dnssec() -> dict:
    dig_output = run_command(
        ["dig", f"@{RESOLVER_IP}", QUERY_NAME, QUERY_TYPE, "+dnssec"],
        retries=30,
        delay_seconds=2,
    )

    status_match = re.search(r"status:\s+([A-Z]+)", dig_output)
    flags_match = re.search(r"flags:\s+([^;]+);", dig_output)
    answer_match = re.search(
        rf"(?m)^{re.escape(QUERY_NAME)}\s+\d+\s+IN\s+{QUERY_TYPE}\s+(\S+)\s*$",
        dig_output,
    )
    rrsig_match = re.search(rf"(?m)^{re.escape(QUERY_NAME)}\s+\d+\s+IN\s+RRSIG\s+{QUERY_TYPE}\s+", dig_output)

    status = status_match.group(1) if status_match else None
    flags = flags_match.group(1).split() if flags_match else []
    answer_value = answer_match.group(1) if answer_match else None

    checks = {
        "status_noerror": status == "NOERROR",
        "ad_flag_present": "ad" in flags,
        "expected_answer_present": answer_value == EXPECTED_A,
        "rrsig_present": rrsig_match is not None,
    }
    classical_valid = all(checks.values())

    if not classical_valid:
        failed = [name for name, passed in checks.items() if not passed]
        raise RuntimeError(f"Classical DNSSEC validation failed: {', '.join(failed)}")

    return {
        "valid": True,
        "resolver": RESOLVER_IP,
        "query_name": QUERY_NAME,
        "query_type": QUERY_TYPE,
        "status": status,
        "flags": flags,
        "answer": answer_value,
        "checks": checks,
    }


def validate_pq_chain() -> dict:
    verification_output = run_command(["python", "/app/verify_manifests.py"])
    summary_path = PQ_ROOT / "phase4.verified.json"
    if not summary_path.exists():
        raise RuntimeError("Phase 4 PQ verification summary was not written.")

    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    expected_chain = ["root", "lab", "example.lab"]
    checks = {
        "phase4_summary_present": True,
        "trust_anchor_is_root": summary.get("pq_trust_anchor_zone_id") == "root",
        "expected_chain_present": summary.get("pq_trust_chain") == expected_chain,
        "all_chain_entries_verified": len(summary.get("verified_chain", [])) == len(expected_chain),
        "all_zone_bundles_verified": len(summary.get("verified_zones", [])) >= len(expected_chain),
    }
    pq_valid = all(checks.values())

    if not pq_valid:
        failed = [name for name, passed in checks.items() if not passed]
        raise RuntimeError(f"PQ trust-chain validation failed: {', '.join(failed)}")

    return {
        "valid": True,
        "checks": checks,
        "trust_anchor": summary["pq_trust_anchor_zone_id"],
        "trust_chain": summary["pq_trust_chain"],
        "verified_chain": summary["verified_chain"],
        "verified_zones": summary["verified_zones"],
        "verification_output": verification_output,
    }


def main() -> None:
    classical = validate_classical_dnssec()
    print(f"[PASS] Classical DNSSEC validated for {QUERY_NAME}", flush=True)

    pq = validate_pq_chain()
    print("[PASS] Post-quantum trust chain validated.", flush=True)

    report = {
        "phase": 5,
        "artifact_type": "hybrid-validation-report",
        "validated_at": utc_now(),
        "classical_dnssec_valid": classical["valid"],
        "post_quantum_valid": pq["valid"],
        "hybrid_valid": classical["valid"] and pq["valid"],
        "classical_dnssec": classical,
        "post_quantum": pq,
    }

    PQ_ROOT.mkdir(parents=True, exist_ok=True)
    (PQ_ROOT / "phase5.hybrid-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase5.hybrid-valid").write_text("valid\n", encoding="utf-8")

    print("[PASS] Hybrid DNSSEC + PQ verdict is valid.", flush=True)
    print("Phase 5 hybrid validation report written to /dnssec/pq/phase5.hybrid-report.json", flush=True)


if __name__ == "__main__":
    main()
```

## Step 4: Understand why `hybrid_verifier.py` was written this way

This file is the whole point of Phase 5.

### `validate_classical_dnssec`

This function queries the resolver directly:

```python
["dig", f"@{RESOLVER_IP}", QUERY_NAME, QUERY_TYPE, "+dnssec"]
```

It then checks:

- `status: NOERROR`
- `ad` flag is present
- expected `A` answer is present
- `RRSIG A` is present

That proves the resolver accepted the classical DNSSEC chain.

### `validate_pq_chain`

This function reuses the Phase 4 verifier rather than duplicating PQ logic.

It runs:

```python
run_command(["python", "/app/verify_manifests.py"])
```

and then reads:

```text
/dnssec/pq/phase4.verified.json
```

That means Phase 5 trusts the already-established Phase 4 PQ verification logic and adds a wrapper around it.

### Final report

The report writes these top-level booleans:

- `classical_dnssec_valid`
- `post_quantum_valid`
- `hybrid_valid`

This is the central Phase 5 output.

## Step 5: Update `pq-signer/Dockerfile`

Phase 5 needed the PQ container to query the resolver with `dig`.

So the original Phase 5 change to [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) was:

### Add `dnsutils`

```dockerfile
RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    build-essential cmake git ca-certificates dnsutils && \
    rm -rf /var/lib/apt/lists/*
```

### Copy the new script

```dockerfile
COPY hybrid_verifier.py /app/hybrid_verifier.py
```

### Why this was needed

Without `dnsutils`, the PQ container could not run `dig`.

Without copying the script, the Phase 5 verifier would not exist inside the container.

## Step 6: Update `pq-signer/entrypoint.sh`

The original Phase 5 version of [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) was:

```sh
#!/usr/bin/env sh
set -eu

python /app/pq_signer.py
python /app/verify_manifests.py
python /app/hybrid_verifier.py
exec tail -f /dev/null
```

### Why this was changed

Phase 4 ended after PQ trust-chain verification.

Phase 5 extended startup so the hybrid report is automatically produced after PQ artifacts and PQ verification succeed.

## Step 7: Update `docker-compose.yml`

Phase 5 required the PQ container to reach the resolver over the project network.

The original Phase 5 changes to [docker-compose.yml](D:/dnssec-lab/docker-compose.yml) were:

### Add the PQ service to the DNS network

```yaml
  pq-signer:
    build: ./pq-signer
    container_name: pq-signer
    hostname: pq-signer
    networks:
      - dns-net
```

### Add resolver dependency

```yaml
    depends_on:
      - resolver
      - root-ns
      - tld-ns
      - auth-ns
```

### Why these changes were needed

Phase 3 only needed the shared volume.

Phase 5 needed the PQ container to query:

```text
172.20.0.5
```

which is the resolver.

So the PQ container had to be on the same Docker network and wait for the resolver too.

## Step 8: Create the Phase 5 validator script

Create [validate-phase-5.ps1](D:/dnssec-lab/tools/validate-phase-5.ps1) with this content:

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
    foreach ($service in @("resolver", "pq-signer")) {
        if ($containerList -notmatch "(^|\r?\n)$service(\r?\n|$)") {
            throw "The $service service is not running. Start the stack with 'docker compose up --build -d' first."
        }
    }
    Write-Pass "Hybrid validation services are running." "Services: resolver, pq-signer"

    $verificationOutput = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "/app/hybrid_verifier.py") -FailureMessage "Hybrid DNSSEC + PQ validation failed."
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
```

## Step 9: Create the Phase 5 documentation file

Create [phase-5-hybrid-validation-verdict.md](D:/dnssec-lab/docs/phase-5-hybrid-validation-verdict.md).

That file explains:

- the goal of combining the two trust paths
- the new `hybrid_verifier.py`
- the new report files
- the meaning of the final hybrid rule

## Step 10: What did not need to change in Phase 5

Phase 5 did not require:

- changing the DNS zones
- changing the BIND configs
- changing the PQ trust-chain logic from Phase 4
- changing the authoritative startup scripts

The only real new logic was:

- querying the resolver from the PQ container
- combining the classical result with the PQ result
- writing a unified report

## Step 11: How to run Phase 5

Once the files above exist, run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-5.ps1
```

## Step 12: What success should look like

A correct Phase 5 run should show:

- `resolver` and `pq-signer` are running
- classical DNSSEC validation passed
- PQ trust-chain validation passed
- hybrid verdict is valid
- `phase5.hybrid-valid` exists
- `phase5.hybrid-report.json` exists

The final line should be:

```text
All Phase 5 hybrid DNSSEC + post-quantum validation checks passed.
```

## Step 13: How I checked that the Phase 5 code was correct

Phase 5 correctness had two layers.

### Layer 1: Classical DNSSEC verification from inside the PQ container

This proves:

- the PQ container can reach the resolver
- the resolver still returns a valid DNSSEC-authenticated answer
- the expected DNS answer is present

The key proof points are:

- `status: NOERROR`
- `ad` flag present
- `RRSIG A` present

### Layer 2: PQ trust-chain verification

This reuses the already-proven Phase 4 logic and confirms:

- PQ bundles still verify
- root is trust anchor
- the chain is `root -> lab -> example.lab`

### Final proof: combined verdict

The report must contain:

```text
classical_dnssec_valid = true
post_quantum_valid = true
hybrid_valid = true
```

That is the key result of Phase 5.

## Step 14: Later maintenance fixes that touched Phase 5 files

The current repo now includes several later changes that were not part of the original Phase 5 scope.

### Later change 1: `entrypoint.sh`

The current [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) also runs:

- `tamper_tests.py`
- `final_report.py`

Those belong to later phases. The original Phase 5 form stopped after:

- `pq_signer.py`
- `verify_manifests.py`
- `hybrid_verifier.py`

### Later change 2: `Dockerfile`

The current [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) includes:

- `libssl-dev`
- `OQS_MINIMAL_BUILD="SIG_ml_dsa_65"`
- pinned `liboqs-python` `0.12.0`
- extra copied scripts for later phases

Those were later compatibility and optimization changes, not the core Phase 5 design.

### Later change 3: report ecosystem

Phase 6 and Phase 7 later consume the Phase 5 report.

That means [hybrid_verifier.py](D:/dnssec-lab/pq-signer/hybrid_verifier.py) became part of a larger reporting pipeline, but in Phase 5 it was simply the hybrid verdict generator.

## Step 15: End state of Phase 5

At the end of Phase 5, the project had:

- a working classical DNSSEC validation path
- a working PQ trust-chain validation path
- a single combined hybrid verdict
- a machine-readable Phase 5 report
- a clear rule for acceptance:
  `hybrid_valid = classical_dnssec_valid AND post_quantum_valid`

This was the phase where the architecture became a true hybrid validator rather than just a PQ sidecar.

## Short rebuild checklist

If you want the shortest possible rebuild order for Phase 5, do this:

1. Finish Phase 4 first.
2. Create [hybrid_verifier.py](D:/dnssec-lab/pq-signer/hybrid_verifier.py).
3. Update [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) to include `dnsutils` and copy the new script.
4. Update [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) to run the hybrid verifier.
5. Update [docker-compose.yml](D:/dnssec-lab/docker-compose.yml) so `pq-signer` joins `dns-net` and depends on `resolver`.
6. Create [validate-phase-5.ps1](D:/dnssec-lab/tools/validate-phase-5.ps1).
7. Run:

```powershell
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-5.ps1
```

If the script ends with:

```text
All Phase 5 hybrid DNSSEC + post-quantum validation checks passed.
```

then Phase 5 is working correctly.
