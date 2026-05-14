# Phase 4 From-Scratch Documentary

## Why this file exists

This file is the full build diary for Phase 4 only.

Phase 4 starts from a completed Phase 3 system.

That means:

- the classical DNSSEC path already works
- the PQ sidecar already signs each zone artifact independently
- Phase 3 already produces:
  - PQ manifests
  - PQ signatures
  - PQ public keys
  - PQ bundles
  - Phase 3 summary and verification markers

Phase 4 does not add PQ signatures for the first time.

Instead, it upgrades the Phase 3 PQ layer from three independent PQ signatures into a real PQ hierarchy.

## What Phase 4 is supposed to achieve

By the end of Phase 4, the project must prove this trust path:

```text
root PQ trust anchor -> lab. PQ key -> example.lab. PQ key -> signed example.lab. zone artifact
```

That means:

- the root PQ key becomes the PQ trust anchor
- the root PQ key must authorize the `lab.` PQ key
- the `lab.` PQ key must authorize the `example.lab.` PQ key
- the verifier must check both the bundle integrity and the parent-to-child PQ delegations

## Important historical note

The current repository has already moved past Phase 4.

So some files now include later work from Phases 5-8:

- [pq_signer.py](D:/dnssec-lab/pq-signer/pq_signer.py)
- [verify_manifests.py](D:/dnssec-lab/pq-signer/verify_manifests.py)
- [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh)
- [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile)

In this document, I am writing the Phase 4 form of the logic, not the later extended form.

## Step 1: Confirm Phase 3 is already working

Before doing anything in Phase 4, Phase 3 must already be successful.

Run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-3.ps1
```

If Phase 3 is correct, the script should end with:

```text
All Phase 3 post-quantum signing checks passed.
```

Only then should you begin Phase 4.

## Step 2: Decide what the Phase 4 trust model should be

Phase 3 already had:

- one PQ keypair per zone
- one PQ signature per zone manifest

But Phase 3 had no relationship between those zone PQ keys.

So Phase 4 introduced a new design:

- each non-root zone receives a parent-signed delegation statement
- the child manifest stores that delegation object
- the verifier checks both:
  - the zone bundle itself
  - the parent authorization of the child key

This mirrors the classical DNSSEC idea:

- parent publishes DS
- child publishes DNSKEY
- resolver checks that the child is trusted by the parent

Phase 4 does the same idea with PQ artifacts and PQ key hashes.

## Step 3: Change `pq_signer.py` to model parent relationships

The first major Phase 4 change was in [pq_signer.py](D:/dnssec-lab/pq-signer/pq_signer.py).

### 3.1 Add parent relationships to the zone config

Phase 3 had independent zones:

```python
ZONE_CONFIGS = [
    {
        "zone_id": "root",
        "zone_name": ".",
        "ready_marker": DNSSEC_SHARE / "root.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "root.zone.signed",
    },
    {
        "zone_id": "lab",
        "zone_name": "lab.",
        "ready_marker": DNSSEC_SHARE / "lab.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "lab.zone.signed",
    },
    {
        "zone_id": "example.lab",
        "zone_name": "example.lab.",
        "ready_marker": DNSSEC_SHARE / "example.lab.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "example.lab.zone.signed",
    },
]
```

Phase 4 changed that into:

```python
ZONE_CONFIGS = [
    {
        "zone_id": "root",
        "zone_name": ".",
        "parent_zone_id": None,
        "ready_marker": DNSSEC_SHARE / "root.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "root.zone.signed",
    },
    {
        "zone_id": "lab",
        "zone_name": "lab.",
        "parent_zone_id": "root",
        "ready_marker": DNSSEC_SHARE / "lab.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "lab.zone.signed",
    },
    {
        "zone_id": "example.lab",
        "zone_name": "example.lab.",
        "parent_zone_id": "lab",
        "ready_marker": DNSSEC_SHARE / "example.lab.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "example.lab.zone.signed",
    },
]

ZONE_BY_ID = {zone["zone_id"]: zone for zone in ZONE_CONFIGS}
```

### Why this was added

Phase 4 needed explicit parent-child relationships so the PQ signer could issue parent delegations.

## Step 4: Add parent-signed delegation creation

The second major Phase 4 addition was a new helper inside `pq_signer.py`.

Create this function:

```python
def build_parent_delegation(zone: dict, public_key: bytes) -> dict | None:
    parent_zone_id = zone["parent_zone_id"]
    if parent_zone_id is None:
        return None

    parent_zone = ZONE_BY_ID[parent_zone_id]
    parent_public_key, parent_secret_key = ensure_keypair(parent_zone_id)
    issued_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    payload = {
        "artifact_type": "pq-zone-delegation",
        "artifact_version": 1,
        "child_public_key_sha256": hashlib.sha256(public_key).hexdigest(),
        "child_zone_id": zone["zone_id"],
        "child_zone_name": zone["zone_name"],
        "issued_at": issued_at,
        "parent_public_key_sha256": hashlib.sha256(parent_public_key).hexdigest(),
        "parent_zone_id": parent_zone_id,
        "parent_zone_name": parent_zone["zone_name"],
        "pq_signature_algorithm": ALGORITHM,
    }

    with oqs.Signature(ALGORITHM, parent_secret_key) as signer:
        signature = signer.sign(canonical_json_bytes(payload))

    return {
        "payload": payload,
        "signature_base64": base64.b64encode(signature).decode("ascii"),
    }
```

### What this function does

For every non-root zone, it:

1. finds the parent PQ keypair
2. hashes the child public key
3. hashes the parent public key
4. creates a delegation payload
5. signs that payload with the parent secret key

That signed delegation becomes the PQ equivalent of a parent trust statement.

## Step 5: Change the manifest format in `pq_signer.py`

Phase 4 updated the manifest itself so the child manifest carries both:

- the child public-key hash
- the parent delegation object

The original Phase 4 manifest block is:

```python
manifest = {
    "artifact_type": "pq-zone-manifest",
    "artifact_version": 1,
    "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    "hash_algorithm": "sha256",
    "parent_zone_id": zone["parent_zone_id"],
    "pq_parent_delegation": build_parent_delegation(zone, public_key),
    "pq_signature_algorithm": ALGORITHM,
    "public_key_sha256": hashlib.sha256(public_key).hexdigest(),
    "signed_zone_path": zone_relative_path(signed_zone),
    "zone_id": zone_id,
    "zone_name": zone["zone_name"],
    "zone_sha256": zone_sha256,
    **library_versions,
}
```

### Why these new fields were added

`parent_zone_id`:

- tells the verifier who the expected parent is

`pq_parent_delegation`:

- contains the parent-signed authorization

`public_key_sha256`:

- allows the verifier to confirm the manifest is really bound to the stored child public key

## Step 6: Extend the zone status and summary files

Phase 4 also changed the status and summary output.

### 6.1 Zone status

The Phase 4 status structure became:

```python
status = {
    "verified": True,
    "parent_zone_id": zone["parent_zone_id"],
    "pq_chain_role": "trust-anchor" if zone["parent_zone_id"] is None else "delegated-child",
    "zone_id": zone_id,
    "zone_name": zone["zone_name"],
    "pq_signature_algorithm": ALGORITHM,
    "bundle_path": zone_relative_path(bundle_path),
    "manifest_path": zone_relative_path(manifest_path),
    "public_key_path": zone_relative_path(public_key_path),
    "signature_path": zone_relative_path(signature_path),
    "signed_zone_path": zone_relative_path(signed_zone),
    "zone_sha256": zone_sha256,
}
```

### 6.2 Phase summary

The Phase 4 summary became:

```python
summary = {
    "phase": 4,
    "artifact_type": "pq-phase-summary",
    "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    "hybrid_architecture_stage": "pq-trust-chain",
    "pq_signature_algorithm": ALGORITHM,
    "pq_trust_anchor_zone_id": "root",
    "pq_trust_chain": ["root", "lab", "example.lab"],
    **library_versions,
    "zones": statuses,
}
```

And Phase 4 writes:

```python
(PQ_ROOT / "phase4.summary.json").write_text(...)
(PQ_ROOT / "phase4.ready").write_text("ready\n", encoding="utf-8")
```

It also keeps writing:

```python
(PQ_ROOT / "phase3.summary.json").write_text(...)
(PQ_ROOT / "phase3.ready").write_text("ready\n", encoding="utf-8")
```

### Why the Phase 3 markers were still written

This was added for compatibility so older Phase 3 validation still had the files it expected.

## Step 7: Update `verify_manifests.py` for trust-chain verification

Phase 3 verification only checked:

- signature validity
- signed-zone hash match

Phase 4 kept those checks, but added trust-chain logic.

### 7.1 Keep bundle verification, but also check public-key hash

The bundle verifier now also checks:

```python
public_key_sha256 = hashlib.sha256(public_key).hexdigest()
if manifest.get("public_key_sha256") != public_key_sha256:
    raise RuntimeError(f"Public key hash mismatch for {manifest['zone_name']}")
```

### Why this was added

The Phase 4 manifest is now explicitly bound to the child public key. That relationship must be verified too.

## Step 8: Add `verify_parent_delegation`

Create this new function in [verify_manifests.py](D:/dnssec-lab/pq-signer/verify_manifests.py):

```python
def verify_parent_delegation(child: dict, parent: dict) -> None:
    child_manifest = child["manifest"]
    parent_manifest = parent["manifest"]
    delegation = child_manifest.get("pq_parent_delegation")
    if not delegation:
        raise RuntimeError(f"{child_manifest['zone_name']} does not include a PQ parent delegation")

    payload = delegation["payload"]
    expected_values = {
        "child_public_key_sha256": child["public_key_sha256"],
        "child_zone_id": child_manifest["zone_id"],
        "child_zone_name": child_manifest["zone_name"],
        "parent_public_key_sha256": parent["public_key_sha256"],
        "parent_zone_id": parent_manifest["zone_id"],
        "parent_zone_name": parent_manifest["zone_name"],
        "pq_signature_algorithm": child_manifest["pq_signature_algorithm"],
    }
    for key, expected_value in expected_values.items():
        if payload.get(key) != expected_value:
            raise RuntimeError(
                f"Delegation mismatch for {child_manifest['zone_name']}: {key} expected {expected_value} got {payload.get(key)}"
            )

    signature = base64.b64decode(delegation["signature_base64"])
    with oqs.Signature(payload["pq_signature_algorithm"]) as verifier:
        is_valid = verifier.verify(canonical_json_bytes(payload), signature, parent["public_key"])
    if not is_valid:
        raise RuntimeError(f"Parent delegation signature failed for {child_manifest['zone_name']}")
```

### What this proves

It proves that the parent really authorized the child PQ key, not just that the child signed its own manifest.

## Step 9: Add `verify_pq_chain`

Create this second new helper:

```python
EXPECTED_CHAIN = ["root", "lab", "example.lab"]
EXPECTED_PARENTS = {
    "root": None,
    "lab": "root",
    "example.lab": "lab",
}


def verify_pq_chain(verified_by_zone: dict[str, dict]) -> list[dict]:
    missing_zones = [zone_id for zone_id in EXPECTED_CHAIN if zone_id not in verified_by_zone]
    if missing_zones:
        raise RuntimeError(f"Missing PQ bundles for chain zones: {', '.join(missing_zones)}")

    chain_results = []
    for zone_id in EXPECTED_CHAIN:
        zone = verified_by_zone[zone_id]
        manifest = zone["manifest"]
        expected_parent = EXPECTED_PARENTS[zone_id]
        if manifest.get("parent_zone_id") != expected_parent:
            raise RuntimeError(
                f"Unexpected parent for {manifest['zone_name']}: expected {expected_parent} got {manifest.get('parent_zone_id')}"
            )

        if expected_parent is None:
            if manifest.get("pq_parent_delegation") is not None:
                raise RuntimeError("Root PQ trust anchor must not include a parent delegation")
            chain_results.append(
                {
                    "zone_id": zone_id,
                    "zone_name": manifest["zone_name"],
                    "parent_zone_id": None,
                    "chain_role": "trust-anchor",
                }
            )
            print(f"[PASS] {manifest['zone_name']} accepted as PQ trust anchor", flush=True)
            continue

        verify_parent_delegation(zone, verified_by_zone[expected_parent])
        chain_results.append(
            {
                "zone_id": zone_id,
                "zone_name": manifest["zone_name"],
                "parent_zone_id": expected_parent,
                "chain_role": "delegated-child",
            }
        )
        print(f"[PASS] {manifest['zone_name']} PQ delegation verified from {expected_parent}", flush=True)

    return chain_results
```

### What this function does

It walks the full expected chain:

- root
- `lab.`
- `example.lab.`

and verifies:

- root has no parent
- `lab.` is delegated by root
- `example.lab.` is delegated by `lab.`

## Step 10: Change the verification output files

Phase 4 changes the verification summary from a Phase 3-only bundle summary into a trust-chain summary too.

The Phase 4 verification summary becomes:

```python
verification_summary = {
    "phase": 4,
    "artifact_type": "pq-phase-verification-summary",
    "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    "pq_trust_anchor_zone_id": "root",
    "pq_trust_chain": EXPECTED_CHAIN,
    "verified_chain": chain_results,
    "verified_zones": verified_zones,
}
```

and writes:

```python
(PQ_ROOT / "phase4.verified.json").write_text(...)
(PQ_ROOT / "phase4.verified").write_text("verified\n", encoding="utf-8")
```

It also keeps writing:

```python
(PQ_ROOT / "phase3.verified.json").write_text(...)
(PQ_ROOT / "phase3.verified").write_text("verified\n", encoding="utf-8")
```

for compatibility.

## Step 11: Create the Phase 4 validator script

Create [validate-phase-4.ps1](D:/dnssec-lab/tools/validate-phase-4.ps1) with this content:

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

    $verificationOutput = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "/app/verify_manifests.py") -FailureMessage "PQ trust-chain verification failed."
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
```

## Step 12: Create the Phase 4 documentation file

Create [phase-4-post-quantum-trust-chain.md](D:/dnssec-lab/docs/phase-4-post-quantum-trust-chain.md).

That document explains:

- the Phase 4 goal
- the parent delegation design
- what files changed
- what verification proves
- how to present the phase

## Step 13: What did not need to change in Phase 4

This is worth saying clearly.

Phase 4 did not require:

- changing the DNS zones
- changing the BIND configs
- changing the resolver
- changing the main service layout

The Phase 4 work lived almost entirely inside the PQ logic and the PQ validation layer.

## Step 14: How to run Phase 4

Once the updated PQ scripts and validator exist, run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-4.ps1
```

## Step 15: What success should look like

A correct Phase 4 run should show:

- `pq-signer` is running
- all three PQ bundles verify
- root is accepted as PQ trust anchor
- `lab.` delegation verifies from root
- `example.lab.` delegation verifies from `lab.`
- Phase 4 verification marker exists
- Phase 4 verification summary exists

The final line should be:

```text
All Phase 4 post-quantum trust-chain checks passed.
```

## Step 16: How I checked that the Phase 4 code was correct

Phase 4 correctness had two major levels.

### Level 1: Per-zone bundle integrity

For each zone:

- manifest signature must verify
- signed-zone hash must match
- public-key hash must match

This proves the zone bundle itself is intact.

### Level 2: Parent-to-child PQ trust

For the chain:

- root must have no parent delegation
- root must authorize `lab.`
- `lab.` must authorize `example.lab.`

This proves Phase 4 has a hierarchy, not just three unrelated PQ signatures.

## Step 17: Later maintenance fixes that touched Phase 4 files

The current repo now includes a few later changes that were not part of the original Phase 4 design, but touched the same files.

### Later fix 1: defensive version helper checks

The current [pq_signer.py](D:/dnssec-lab/pq-signer/pq_signer.py) uses:

```python
oqs.oqs_version() if hasattr(oqs, "oqs_version") else "unknown"
```

and a defensive `hasattr(oqs, "get_enabled_sig_mechanisms")` check.

Those were added later to handle wrapper compatibility issues.

### Later fix 2: pinned `liboqs-python`

The current [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) pins:

```dockerfile
--branch 0.12.0
```

That was a later compatibility fix, not a Phase 4 design change.

### Later fix 3: extra container scripts

The current [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) runs:

- `hybrid_verifier.py`
- `tamper_tests.py`
- `final_report.py`

Those were added in later phases. Phase 4 itself only needed:

- `pq_signer.py`
- `verify_manifests.py`

## Step 18: End state of Phase 4

At the end of Phase 4, the project had:

- all the Phase 3 PQ bundle generation
- a root PQ trust anchor
- parent-signed delegation objects
- a full PQ trust chain:
  `root -> lab -> example.lab`
- a validator that proves both artifact integrity and hierarchical delegation

This was the phase where the PQ layer became a real trust hierarchy.

## Short rebuild checklist

If you want the shortest possible rebuild order for Phase 4, do this:

1. Finish Phase 3 first.
2. Update [pq_signer.py](D:/dnssec-lab/pq-signer/pq_signer.py) to add:
   - `parent_zone_id`
   - `public_key_sha256`
   - `pq_parent_delegation`
   - Phase 4 summary files
3. Update [verify_manifests.py](D:/dnssec-lab/pq-signer/verify_manifests.py) to add:
   - public-key hash checking
   - parent delegation verification
   - chain verification
   - Phase 4 verification files
4. Create [validate-phase-4.ps1](D:/dnssec-lab/tools/validate-phase-4.ps1).
5. Run:

```powershell
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-4.ps1
```

If the script ends with:

```text
All Phase 4 post-quantum trust-chain checks passed.
```

then Phase 4 is working correctly.
