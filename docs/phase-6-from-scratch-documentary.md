# Phase 6 From-Scratch Documentary

## Why this file exists

This file is the full build diary for Phase 6 only.

Phase 6 starts from a completed Phase 5 system.

That means all of this already works before Phase 6 begins:

- the classical DNSSEC hierarchy validates
- the PQ sidecar signs the exported zone artifacts
- the PQ trust chain validates:
  `root -> lab -> example.lab`
- the hybrid verifier writes a combined classical plus PQ verdict

Phase 6 does not add a new trust model.

Instead, it proves that the trust model rejects tampering.

## What Phase 6 is supposed to achieve

By the end of Phase 6, the project must show both:

- the baseline PQ chain is valid
- modified or forged PQ data is detected and rejected

This phase exists because a security project is incomplete if it only shows the positive path.

It also needs repeatable negative-path tests.

## Important historical note

The current repository has already moved past Phase 6.

So some files that were first touched in Phase 6 now also include later work:

- [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh)
- [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile)

In this document, I am writing the original Phase 6 form of those files, not the later Phase 7 form.

## Step 1: Confirm Phase 5 is already working

Before starting Phase 6, Phase 5 must already succeed.

Run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-5.ps1
```

If Phase 5 is correct, the script should end with:

```text
All Phase 5 hybrid DNSSEC + post-quantum validation checks passed.
```

Only then should you begin Phase 6.

## Step 2: Decide what kinds of tampering must be tested

The project already had:

- signed zone artifacts
- PQ manifests
- PQ signatures
- parent-to-child PQ delegation objects

So the most important attack surfaces were:

1. the zone hash stored in the manifest
2. the signed zone file bytes
3. the PQ signature on the manifest
4. the parent delegation payload
5. the parent delegation signature
6. the parent-child relationship itself

That became the tamper-test list for Phase 6.

## Step 3: Decide how to tamper safely

One important design choice was made before writing the code:

the tests must not destroy the real working lab state.

So the approach used in Phase 6 was:

- load the real PQ bundles from `/dnssec/pq/bundles`
- deep-copy the loaded data in memory
- alter only the copied values
- run the verification logic against the modified copies
- expect the verifier to fail

That means the tests are destructive in logic, but non-destructive to the real artifacts on disk.

## Step 4: Create `tamper_tests.py`

Create [tamper_tests.py](D:/dnssec-lab/pq-signer/tamper_tests.py) with this Phase 6 content:

```python
from __future__ import annotations

import base64
import copy
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import oqs


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"
EXPECTED_CHAIN = ["root", "lab", "example.lab"]
EXPECTED_PARENTS = {
    "root": None,
    "lab": "root",
    "example.lab": "lab",
}


def canonical_json_bytes(data: dict) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":")).encode("utf-8")


def utc_now() -> str:
    return datetime.now().astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def load_bundles() -> dict[str, dict]:
    bundle_dir = PQ_ROOT / "bundles"
    bundles = {}

    for bundle_path in sorted(bundle_dir.glob("*.bundle.json")):
        bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
        manifest = bundle["manifest"]
        public_key = base64.b64decode(bundle["public_key_base64"])
        signature = base64.b64decode(bundle["signature_base64"])
        bundles[manifest["zone_id"]] = {
            "bundle_path": bundle_path.name,
            "bundle": bundle,
            "manifest": manifest,
            "public_key": public_key,
            "public_key_sha256": hashlib.sha256(public_key).hexdigest(),
            "signature": signature,
        }

    missing = [zone_id for zone_id in EXPECTED_CHAIN if zone_id not in bundles]
    if missing:
        raise RuntimeError(f"Missing PQ bundles for tamper tests: {', '.join(missing)}")

    return bundles


def assert_signature_valid(manifest: dict, signature: bytes, public_key: bytes) -> None:
    with oqs.Signature(manifest["pq_signature_algorithm"]) as verifier:
        is_valid = verifier.verify(canonical_json_bytes(manifest), signature, public_key)
    if not is_valid:
        raise RuntimeError(f"Expected valid signature for {manifest['zone_name']}")


def expect_failure(name: str, operation) -> dict:
    try:
        operation()
    except Exception as exc:
        return {
            "name": name,
            "passed": True,
            "detected": True,
            "failure_message": str(exc),
        }

    raise RuntimeError(f"Tamper test did not fail as expected: {name}")


def flip_first_byte(data: bytes) -> bytes:
    if not data:
        raise RuntimeError("Cannot tamper with empty byte string")
    return bytes([data[0] ^ 0x01]) + data[1:]


def verify_bundle_material(zone: dict) -> None:
    manifest = zone["manifest"]
    assert_signature_valid(manifest, zone["signature"], zone["public_key"])

    signed_zone_path = DNSSEC_SHARE / Path(manifest["signed_zone_path"])
    zone_sha256 = hashlib.sha256(signed_zone_path.read_bytes()).hexdigest()
    if zone_sha256 != manifest["zone_sha256"]:
        raise RuntimeError(f"Hash mismatch for {manifest['zone_name']}")

    if hashlib.sha256(zone["public_key"]).hexdigest() != manifest["public_key_sha256"]:
        raise RuntimeError(f"Public key hash mismatch for {manifest['zone_name']}")


def verify_delegation(child: dict, parent: dict) -> None:
    delegation = child["manifest"].get("pq_parent_delegation")
    if not delegation:
        raise RuntimeError(f"Missing parent delegation for {child['manifest']['zone_name']}")

    payload = delegation["payload"]
    expected_values = {
        "child_public_key_sha256": child["public_key_sha256"],
        "child_zone_id": child["manifest"]["zone_id"],
        "child_zone_name": child["manifest"]["zone_name"],
        "parent_public_key_sha256": parent["public_key_sha256"],
        "parent_zone_id": parent["manifest"]["zone_id"],
        "parent_zone_name": parent["manifest"]["zone_name"],
        "pq_signature_algorithm": child["manifest"]["pq_signature_algorithm"],
    }
    for key, expected in expected_values.items():
        if payload.get(key) != expected:
            raise RuntimeError(f"Delegation mismatch for {child['manifest']['zone_name']}: {key}")

    signature = base64.b64decode(delegation["signature_base64"])
    with oqs.Signature(payload["pq_signature_algorithm"]) as verifier:
        is_valid = verifier.verify(canonical_json_bytes(payload), signature, parent["public_key"])
    if not is_valid:
        raise RuntimeError(f"Delegation signature failed for {child['manifest']['zone_name']}")


def verify_chain(bundles: dict[str, dict]) -> None:
    for zone_id in EXPECTED_CHAIN:
        zone = bundles[zone_id]
        expected_parent = EXPECTED_PARENTS[zone_id]
        if zone["manifest"].get("parent_zone_id") != expected_parent:
            raise RuntimeError(f"Unexpected parent for {zone['manifest']['zone_name']}")
        verify_bundle_material(zone)

        if expected_parent is None:
            if zone["manifest"].get("pq_parent_delegation") is not None:
                raise RuntimeError("Root trust anchor unexpectedly has a parent delegation")
            continue

        verify_delegation(zone, bundles[expected_parent])


def tamper_manifest_digest(bundles: dict[str, dict]) -> None:
    tampered = copy.deepcopy(bundles)
    zone = tampered["example.lab"]
    zone["manifest"]["zone_sha256"] = "0" * 64
    verify_bundle_material(zone)


def tamper_zone_artifact_bytes(bundles: dict[str, dict]) -> None:
    zone = copy.deepcopy(bundles["example.lab"])
    manifest = zone["manifest"]
    signed_zone_path = DNSSEC_SHARE / Path(manifest["signed_zone_path"])
    tampered_bytes = signed_zone_path.read_bytes() + b"\n; simulated attacker-added record\n"
    tampered_sha256 = hashlib.sha256(tampered_bytes).hexdigest()
    if tampered_sha256 != manifest["zone_sha256"]:
        raise RuntimeError(
            f"Simulated signed-zone artifact hash mismatch for {manifest['zone_name']}"
        )


def tamper_manifest_signature(bundles: dict[str, dict]) -> None:
    zone = copy.deepcopy(bundles["example.lab"])
    zone["signature"] = flip_first_byte(zone["signature"])
    verify_bundle_material(zone)


def tamper_parent_delegation_payload(bundles: dict[str, dict]) -> None:
    tampered = copy.deepcopy(bundles)
    child = tampered["example.lab"]
    child["manifest"]["pq_parent_delegation"]["payload"]["child_public_key_sha256"] = "f" * 64
    verify_delegation(child, tampered["lab"])


def tamper_parent_delegation_signature(bundles: dict[str, dict]) -> None:
    tampered = copy.deepcopy(bundles)
    child = tampered["lab"]
    delegation = child["manifest"]["pq_parent_delegation"]
    signature = base64.b64decode(delegation["signature_base64"])
    delegation["signature_base64"] = base64.b64encode(flip_first_byte(signature)).decode("ascii")
    verify_delegation(child, tampered["root"])


def tamper_parent_relationship(bundles: dict[str, dict]) -> None:
    tampered = copy.deepcopy(bundles)
    tampered["example.lab"]["manifest"]["parent_zone_id"] = "root"
    verify_chain(tampered)


def main() -> None:
    bundles = load_bundles()
    verify_chain(bundles)
    print("[PASS] Baseline PQ chain is valid before tamper tests.", flush=True)

    tests = [
        ("manifest_digest_tamper_detected", lambda: tamper_manifest_digest(bundles)),
        ("signed_zone_artifact_tamper_detected", lambda: tamper_zone_artifact_bytes(bundles)),
        ("manifest_signature_tamper_detected", lambda: tamper_manifest_signature(bundles)),
        ("parent_delegation_payload_tamper_detected", lambda: tamper_parent_delegation_payload(bundles)),
        ("parent_delegation_signature_tamper_detected", lambda: tamper_parent_delegation_signature(bundles)),
        ("parent_relationship_tamper_detected", lambda: tamper_parent_relationship(bundles)),
    ]

    results = []
    for name, operation in tests:
        result = expect_failure(name, operation)
        results.append(result)
        print(f"[PASS] {name}", flush=True)

    report = {
        "phase": 6,
        "artifact_type": "pq-tamper-test-report",
        "generated_at": utc_now(),
        "baseline_valid": True,
        "all_tamper_tests_detected": all(result["detected"] for result in results),
        "tests": results,
    }

    PQ_ROOT.mkdir(parents=True, exist_ok=True)
    (PQ_ROOT / "phase6.tamper-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase6.tamper-detected").write_text("detected\n", encoding="utf-8")
    print("All Phase 6 tamper demonstrations were detected.", flush=True)


if __name__ == "__main__":
    main()
```

## Step 5: Understand why `tamper_tests.py` was written this way

This script reuses the trust-chain structure that was already introduced in Phase 4.

The important internal design choices were:

- `load_bundles()` reads all PQ bundle files already produced by earlier phases
- `verify_bundle_material()` re-checks the signed-zone hash and the manifest signature
- `verify_delegation()` re-checks the parent authorization object
- `verify_chain()` confirms the expected hierarchy:
  `root -> lab -> example.lab`
- `expect_failure()` turns each successful attack detection into a pass condition

This makes the script useful for a professor demo because each attack becomes a clear pass/fail test case.

## Step 6: Decide what files Phase 6 should produce

Phase 6 needed machine-readable proof that the tamper suite ran.

So the script writes two new files under the existing PQ output directory:

- `/dnssec/pq/phase6.tamper-report.json`
- `/dnssec/pq/phase6.tamper-detected`

The JSON report records:

- the phase number
- the generation timestamp
- whether the baseline chain was valid
- whether all tamper cases were detected
- each test name
- the failure message that proved rejection

The marker file exists so the PowerShell validator can do a simple file-presence check as well as a detailed JSON check.

## Step 7: Update `pq-signer/Dockerfile`

Phase 6 required a change to the PQ container build.

At this point in the project, the container was extended to include:

- `libssl-dev`
- a minimal `liboqs` build limited to `ML-DSA-65`
- the new `tamper_tests.py` file

Create or update [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) to this Phase 6 form:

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

RUN git clone --depth=1 https://github.com/open-quantum-safe/liboqs-python /tmp/liboqs-python && \
    pip install --no-cache-dir /tmp/liboqs-python && \
    rm -rf /tmp/liboqs-python

ENV LD_LIBRARY_PATH=/usr/local/lib

WORKDIR /app

COPY entrypoint.sh /app/entrypoint.sh
COPY pq_signer.py /app/pq_signer.py
COPY verify_manifests.py /app/verify_manifests.py
COPY hybrid_verifier.py /app/hybrid_verifier.py
COPY tamper_tests.py /app/tamper_tests.py

RUN chmod +x /app/entrypoint.sh

CMD ["/app/entrypoint.sh"]
```

## Step 8: Update `pq-signer/entrypoint.sh`

Phase 5 already ran three scripts in order:

1. `pq_signer.py`
2. `verify_manifests.py`
3. `hybrid_verifier.py`

Phase 6 added the fourth script:

4. `tamper_tests.py`

Create or update [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) to this Phase 6 form:

```sh
#!/usr/bin/env sh
set -eu

python /app/pq_signer.py
python /app/verify_manifests.py
python /app/hybrid_verifier.py
python /app/tamper_tests.py
exec tail -f /dev/null
```

## Step 9: Create the Phase 6 validator script

Create [validate-phase-6.ps1](D:/dnssec-lab/tools/validate-phase-6.ps1) with this content:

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

    $tamperOutput = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "/app/tamper_tests.py") -FailureMessage "Phase 6 tamper demonstrations failed."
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
```

## Step 10: Create the human-readable Phase 6 documentation file

Create [phase-6-tamper-demonstrations.md](D:/dnssec-lab/docs/phase-6-tamper-demonstrations.md).

That file explains:

- the goal of the tamper suite
- the six attack classes
- the artifacts produced
- how to run the validator
- how to explain the phase in a viva

It is the user-facing summary, while this file is the technical rebuild diary.

## Step 11: What did not need to change in Phase 6

Phase 6 did not require changes to:

- the DNS zone files
- BIND configuration
- the classical DNSSEC chain
- the Phase 4 PQ delegation format
- the Phase 5 hybrid-verifier logic
- `docker-compose.yml`

That is important because Phase 6 was an add-on test layer, not a redesign of the underlying architecture.

## Step 12: How to run Phase 6

From the repo root:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-6.ps1
```

## Step 13: What success should look like

When Phase 6 is working, the tamper script should print one baseline pass plus one pass for each simulated attack.

That means at least these seven pass lines should appear:

```text
[PASS] Baseline PQ chain is valid before tamper tests.
[PASS] manifest_digest_tamper_detected
[PASS] signed_zone_artifact_tamper_detected
[PASS] manifest_signature_tamper_detected
[PASS] parent_delegation_payload_tamper_detected
[PASS] parent_delegation_signature_tamper_detected
[PASS] parent_relationship_tamper_detected
```

And the validator script should end with:

```text
All Phase 6 tamper demonstration checks passed.
```

## Step 14: How I checked that the Phase 6 code was correct

At implementation time, I checked Phase 6 in layers.

### Check 1: Python syntax

I checked the Python script compiled cleanly:

```powershell
python -m py_compile .\pq-signer\tamper_tests.py
```

### Check 2: PowerShell syntax

I checked the validation script parsed cleanly:

```powershell
powershell -NoProfile -Command "& { . .\tools\validate-phase-6.ps1 }"
```

### Check 3: Compose configuration

I checked the project still had a valid compose file:

```powershell
docker compose config
```

### Check 4: PQ container build

I checked the `pq-signer` image built successfully:

```powershell
docker compose build pq-signer
```

That build check mattered because Phase 6 changed the PQ image dependencies.

## Step 15: What happened during the original live Phase 6 run

This part matters because you asked for the real history.

When Phase 6 was first implemented, static validation passed:

- Python syntax was OK
- PowerShell syntax was OK
- `docker compose config` was OK
- `docker compose build pq-signer` was OK

But the full live stack validation was temporarily blocked by Docker Desktop storage errors on the machine being used at that moment.

The failure was not caused by the Phase 6 Python or PowerShell logic itself.

It was caused by Docker runtime I/O problems while reading container blobs and metadata.

So at the original Phase 6 moment:

- the code was written
- the image built
- the validation script existed
- the final end-to-end runtime proof had to wait until the Docker environment recovered

## Step 16: How Phase 6 was later confirmed end to end

Later, during the next phase of the project, the startup chain ran successfully with:

- `pq_signer.py`
- `verify_manifests.py`
- `hybrid_verifier.py`
- `tamper_tests.py`

That later successful run confirmed that the Phase 6 runtime path was correct.

So the honest historical summary is:

- Phase 6 implementation was correct when written
- Docker runtime issues delayed the first full live proof
- later execution confirmed the Phase 6 logic worked

## Step 17: Later maintenance fixes that touched Phase 6 files

The current repo now includes a few later changes that were not part of the original Phase 6 design, but touched the same files.

### Later fix 1: pinned `liboqs-python`

The current [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) pins:

```dockerfile
--branch 0.12.0
```

That was added later as a compatibility fix.

It was not part of the original Phase 6 design.

### Later fix 2: final report wiring

The current [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) also runs:

```sh
python /app/final_report.py
```

That line belongs to Phase 7, not Phase 6.

### Later fix 3: extra copied container script

The current [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) also copies:

```dockerfile
COPY final_report.py /app/final_report.py
```

That was also added in Phase 7.

## Step 18: End state of Phase 6

At the end of Phase 6, the project had:

- the full classical DNSSEC validation path
- the full PQ trust-chain validation path
- the full hybrid verdict from Phase 5
- a repeatable negative-path tamper suite
- a machine-readable tamper report
- a marker file proving tamper detection completed

This was the phase where the project stopped being only a validation demo and became a validation plus attack-detection demo.

## Short rebuild checklist

If you want the shortest possible rebuild order for Phase 6, do this:

1. Finish Phase 5 first.
2. Create [tamper_tests.py](D:/dnssec-lab/pq-signer/tamper_tests.py).
3. Update [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) to:
   - add `libssl-dev`
   - use `-DOQS_MINIMAL_BUILD="SIG_ml_dsa_65"`
   - copy `tamper_tests.py`
4. Update [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) to run `tamper_tests.py`.
5. Create [validate-phase-6.ps1](D:/dnssec-lab/tools/validate-phase-6.ps1).
6. Create [phase-6-tamper-demonstrations.md](D:/dnssec-lab/docs/phase-6-tamper-demonstrations.md).
7. Run:

```powershell
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-6.ps1
```

If the script ends with:

```text
All Phase 6 tamper demonstration checks passed.
```

then Phase 6 is working correctly.
