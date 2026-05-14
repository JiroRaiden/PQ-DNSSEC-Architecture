# Phase 3 From-Scratch Documentary

## Why this file exists

This file is the full build diary for Phase 3 only.

Phase 3 starts from a completed Phase 2 system.

That means:

- the classical DNSSEC hierarchy already works
- the resolver already validates `www.example.lab.`
- the Phase 2 validator already proves the classical trust chain

Phase 3 does not replace DNSSEC on the network.

Instead, it adds a new post-quantum signing sidecar that signs the DNSSEC-signed zone artifacts.

## What Phase 3 is supposed to achieve

By the end of Phase 3, the project must still keep the classical DNSSEC path working, but also add a second cryptographic layer that:

- waits for the signed root, TLD, and authoritative zone files
- hashes each signed zone with SHA-256
- creates a manifest per signed zone
- signs that manifest with `ML-DSA-65`
- writes the public key, signature, manifest, bundle, and verification markers into `/dnssec/pq/`

The final effect is:

- classical DNSSEC still works normally
- a separate PQ integrity layer now exists for the zone artifacts

## Important historical note

The current repository has already moved past Phase 3.

That means some files that were first changed in Phase 3 are now carrying later Phase 4-8 logic as well.

The biggest examples are:

- [pq_signer.py](D:/dnssec-lab/pq-signer/pq_signer.py)
- [verify_manifests.py](D:/dnssec-lab/pq-signer/verify_manifests.py)
- [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile)
- [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh)
- [docker-compose.yml](D:/dnssec-lab/docker-compose.yml)

So in this document, I am writing the Phase 3 form of those files, not the later extended form.

## Step 1: Start from a working Phase 2 base

Before doing Phase 3, Phase 2 must already work.

Run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-2.ps1
```

If Phase 2 is correct, the script should end with:

```text
All Phase 2 DNSSEC chain checks passed.
```

Only then should you begin Phase 3.

## Step 2: Decide how to add post-quantum cryptography

This was the main architecture decision of Phase 3.

The project did not try to force ML-DSA directly into BIND DNSSEC signing.

Instead, the design chosen was:

- keep BIND serving classical DNSSEC
- export the final DNSSEC-signed zone files
- let a separate PQ signer hash and sign those artifacts

That design was chosen because BIND's standard DNSSEC toolchain does not natively provide ML-DSA DNSSEC signing in the normal workflow used here.

So Phase 3 is a hybrid architecture phase, not a DNS wire-format replacement phase.

## Step 3: Modify the authoritative scripts to export signed zone files

Phase 1 and Phase 2 already signed the zones.

Phase 3 needed those signed zone files to become shared artifacts so the new PQ sidecar could read them.

That means the root, TLD, and authoritative scripts were changed to copy their signed zone files into:

```text
/dnssec/zones/
```

### 3.1 Change [auth-ns/start-authoritative.sh](D:/dnssec-lab/auth-ns/start-authoritative.sh)

The Phase 3 additions are:

```bash
SHARED_ZONE_DIR="$DNSSEC_SHARE/zones"

mkdir -p "$KEY_DIR" "$DNSSEC_SHARE" "$SHARED_ZONE_DIR"
```

and after signing:

```bash
cp "$SIGNED_ZONE" "$SHARED_ZONE_DIR/example.lab.zone.signed"
```

### Why this was added

Without this export, the PQ signer would have no stable shared copy of the final signed authoritative zone.

### 3.2 Change [tld-ns/start-authoritative.sh](D:/dnssec-lab/tld-ns/start-authoritative.sh)

The Phase 3 additions are:

```bash
SHARED_ZONE_DIR="$DNSSEC_SHARE/zones"

mkdir -p "$KEY_DIR" "$DNSSEC_SHARE" "$SHARED_ZONE_DIR"
```

and after signing:

```bash
cp "$SIGNED_ZONE" "$SHARED_ZONE_DIR/lab.zone.signed"
```

### Why this was added

This makes the signed `lab.` zone available as a PQ artifact.

### 3.3 Change [root-ns/start-authoritative.sh](D:/dnssec-lab/root-ns/start-authoritative.sh)

The Phase 3 additions are:

```bash
SHARED_ZONE_DIR="$DNSSEC_SHARE/zones"

mkdir -p "$KEY_DIR" "$DNSSEC_SHARE" "$SHARED_ZONE_DIR"
```

and after signing:

```bash
cp "$SIGNED_ZONE" "$SHARED_ZONE_DIR/root.zone.signed"
```

### Why this was added

This makes the signed root zone available to the PQ signer too.

## Step 4: Create the new `pq-signer` folder

Create this new folder:

```powershell
mkdir D:\dnssec-lab\pq-signer
```

At the end of the original Phase 3 work, this folder should contain:

- `Dockerfile`
- `entrypoint.sh`
- `pq_signer.py`
- `verify_manifests.py`

## Step 5: Create the Phase 3 `pq-signer/Dockerfile`

Create [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) with the original Phase 3 form:

```dockerfile
FROM python:3.12-slim

RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    build-essential cmake git ca-certificates && \
    rm -rf /var/lib/apt/lists/*

RUN git clone --depth=1 https://github.com/open-quantum-safe/liboqs /tmp/liboqs && \
    cmake -S /tmp/liboqs -B /tmp/liboqs/build -DBUILD_SHARED_LIBS=ON && \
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

RUN chmod +x /app/entrypoint.sh

CMD ["/app/entrypoint.sh"]
```

### What this file does

1. Starts from a Python image.
2. Installs native build tools.
3. Builds and installs `liboqs`.
4. Installs `liboqs-python`.
5. Copies in the local Phase 3 scripts.

## Step 6: Create the Phase 3 `entrypoint.sh`

Create [entrypoint.sh](D:/dnssec-lab/pq-signer/entrypoint.sh) in the original Phase 3 form:

```sh
#!/usr/bin/env sh
set -eu

python /app/pq_signer.py
python /app/verify_manifests.py
exec tail -f /dev/null
```

### Why it was written this way

The Phase 3 startup order was:

1. generate PQ artifacts
2. verify those artifacts from disk
3. keep the container alive for inspection

If verification failed, the container would stop instead of pretending the phase succeeded.

## Step 7: Create the Phase 3 `pq_signer.py`

Create [pq_signer.py](D:/dnssec-lab/pq-signer/pq_signer.py) with the original Phase 3 form below:

```python
from __future__ import annotations

import base64
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import oqs


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"
ALGORITHM = "ML-DSA-65"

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


def wait_for_path(path: Path, description: str) -> None:
    while not path.exists():
        print(f"Waiting for {description} at {path}", flush=True)
        time.sleep(1)


def zone_relative_path(path: Path) -> str:
    return str(path.relative_to(DNSSEC_SHARE)).replace("\\", "/")


def ensure_keypair(zone_id: str) -> tuple[bytes, bytes]:
    key_dir = PQ_ROOT / "keys" / zone_id
    public_key_path = key_dir / "public.key"
    secret_key_path = key_dir / "secret.key"

    key_dir.mkdir(parents=True, exist_ok=True)

    if public_key_path.exists() and secret_key_path.exists():
        return public_key_path.read_bytes(), secret_key_path.read_bytes()

    with oqs.Signature(ALGORITHM) as signer:
        public_key = signer.generate_keypair()
        secret_key = signer.export_secret_key()

    public_key_path.write_bytes(public_key)
    secret_key_path.write_bytes(secret_key)
    return public_key, secret_key


def canonical_json_bytes(data: dict) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":")).encode("utf-8")


def get_library_versions() -> dict[str, str]:
    return {
        "liboqs_version": oqs.oqs_version(),
        "liboqs_python_version": oqs.oqs_python_version(),
    }


def sign_zone(zone: dict, library_versions: dict[str, str]) -> dict:
    zone_id = zone["zone_id"]
    signed_zone = zone["signed_zone"]
    public_key, secret_key = ensure_keypair(zone_id)

    zone_bytes = signed_zone.read_bytes()
    zone_sha256 = hashlib.sha256(zone_bytes).hexdigest()

    manifest = {
        "artifact_type": "pq-zone-manifest",
        "artifact_version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "hash_algorithm": "sha256",
        "pq_signature_algorithm": ALGORITHM,
        "signed_zone_path": zone_relative_path(signed_zone),
        "zone_id": zone_id,
        "zone_name": zone["zone_name"],
        "zone_sha256": zone_sha256,
        **library_versions,
    }
    manifest_bytes = canonical_json_bytes(manifest)

    with oqs.Signature(ALGORITHM, secret_key) as signer:
        signature = signer.sign(manifest_bytes)

    with oqs.Signature(ALGORITHM) as verifier:
        is_valid = verifier.verify(manifest_bytes, signature, public_key)
    if not is_valid:
        raise RuntimeError(f"PQ signature verification failed for zone {zone_id}")

    manifests_dir = PQ_ROOT / "manifests"
    bundles_dir = PQ_ROOT / "bundles"
    public_dir = PQ_ROOT / "public"
    signatures_dir = PQ_ROOT / "signatures"
    state_dir = PQ_ROOT / "state"

    for directory in (manifests_dir, bundles_dir, public_dir, signatures_dir, state_dir):
        directory.mkdir(parents=True, exist_ok=True)

    manifest_path = manifests_dir / f"{zone_id}.manifest.json"
    public_key_path = public_dir / f"{zone_id}.public.b64"
    signature_path = signatures_dir / f"{zone_id}.signature.b64"
    bundle_path = bundles_dir / f"{zone_id}.bundle.json"
    state_path = state_dir / f"{zone_id}.status.json"

    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    public_key_path.write_text(base64.b64encode(public_key).decode("ascii"), encoding="utf-8")
    signature_path.write_text(base64.b64encode(signature).decode("ascii"), encoding="utf-8")

    bundle = {
        "manifest": manifest,
        "public_key_base64": base64.b64encode(public_key).decode("ascii"),
        "signature_base64": base64.b64encode(signature).decode("ascii"),
    }
    bundle_path.write_text(json.dumps(bundle, indent=2), encoding="utf-8")

    status = {
        "verified": True,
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
    state_path.write_text(json.dumps(status, indent=2), encoding="utf-8")

    print(f"Generated PQ manifest for {zone['zone_name']} using {ALGORITHM}", flush=True)
    return status


def main() -> None:
    library_versions = get_library_versions()
    print(f"liboqs version: {library_versions['liboqs_version']}", flush=True)
    print(f"liboqs-python version: {library_versions['liboqs_python_version']}", flush=True)

    if ALGORITHM not in oqs.get_enabled_sig_mechanisms():
        raise RuntimeError(f"{ALGORITHM} is not enabled in liboqs")

    PQ_ROOT.mkdir(parents=True, exist_ok=True)

    statuses = []
    for zone in ZONE_CONFIGS:
        wait_for_path(zone["ready_marker"], f"ready marker for {zone['zone_name']}")
        wait_for_path(zone["signed_zone"], f"signed zone export for {zone['zone_name']}")
        statuses.append(sign_zone(zone, library_versions))

    summary = {
        "phase": 3,
        "artifact_type": "pq-phase-summary",
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "pq_signature_algorithm": ALGORITHM,
        **library_versions,
        "zones": statuses,
    }
    (PQ_ROOT / "phase3.summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase3.ready").write_text("ready\n", encoding="utf-8")
    print("Phase 3 PQ signing artifacts generated successfully.", flush=True)


if __name__ == "__main__":
    main()
```

## Step 8: Understand what `pq_signer.py` was written to do

This was the main code addition of Phase 3.

### `ZONE_CONFIGS`

This defines the three signed classical artifacts the PQ signer cares about:

- root signed zone
- `lab.` signed zone
- `example.lab.` signed zone

### `ensure_keypair`

This generates or reuses a PQ keypair per zone.

Phase 3 intentionally used separate PQ keypairs per zone instead of one global key.

### `manifest`

Each zone gets a manifest containing:

- artifact type
- generation timestamp
- hash algorithm
- PQ signature algorithm
- zone name and ID
- signed zone path
- SHA-256 of the signed zone
- library versions

This manifest is the real object being signed.

### Immediate verification after signing

After signing the manifest, the script verifies it immediately with the public key.

That check was added so the script does not write broken PQ output silently.

### Written artifacts

For each zone, Phase 3 writes:

- manifest JSON
- public key
- signature
- bundle JSON
- status JSON

Then it writes global markers:

- `phase3.summary.json`
- `phase3.ready`

## Step 9: Create the Phase 3 `verify_manifests.py`

Create [verify_manifests.py](D:/dnssec-lab/pq-signer/verify_manifests.py) with the original Phase 3 form below:

```python
from __future__ import annotations

import base64
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import oqs


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"


def canonical_json_bytes(data: dict) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":")).encode("utf-8")


def verify_bundle(bundle_path: Path) -> tuple[str, str]:
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    manifest = bundle["manifest"]
    public_key = base64.b64decode(bundle["public_key_base64"])
    signature = base64.b64decode(bundle["signature_base64"])
    algorithm = manifest["pq_signature_algorithm"]

    manifest_bytes = canonical_json_bytes(manifest)
    with oqs.Signature(algorithm) as verifier:
        is_valid = verifier.verify(manifest_bytes, signature, public_key)
    if not is_valid:
        raise RuntimeError(f"Signature verification failed for {bundle_path.name}")

    signed_zone_path = DNSSEC_SHARE / Path(manifest["signed_zone_path"])
    zone_sha256 = hashlib.sha256(signed_zone_path.read_bytes()).hexdigest()
    if zone_sha256 != manifest["zone_sha256"]:
        raise RuntimeError(
            f"Hash mismatch for {manifest['zone_name']}: expected {manifest['zone_sha256']} got {zone_sha256}"
        )

    return manifest["zone_name"], algorithm


def main() -> None:
    ready_marker = PQ_ROOT / "phase3.ready"
    if not ready_marker.exists():
        raise RuntimeError("Phase 3 ready marker does not exist.")

    bundle_paths = sorted((PQ_ROOT / "bundles").glob("*.bundle.json"))
    if not bundle_paths:
        raise RuntimeError("No PQ bundles were found.")

    verified_zones = []
    for bundle_path in bundle_paths:
        zone_name, algorithm = verify_bundle(bundle_path)
        verified_zones.append(
            {
                "bundle_path": bundle_path.name,
                "zone_name": zone_name,
                "pq_signature_algorithm": algorithm,
            }
        )
        print(f"[PASS] {zone_name} bundle verified with {algorithm}", flush=True)

    verification_summary = {
        "phase": 3,
        "artifact_type": "pq-phase-verification-summary",
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_zones": verified_zones,
    }
    (PQ_ROOT / "phase3.verified.json").write_text(json.dumps(verification_summary, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase3.verified").write_text("verified\n", encoding="utf-8")
    print("All Phase 3 PQ manifests verified.", flush=True)


if __name__ == "__main__":
    main()
```

## Step 10: Understand what `verify_manifests.py` was written to prove

This script proves two things for each zone bundle.

### Proof 1: The PQ signature is valid

It recomputes the canonical JSON bytes of the manifest and verifies the stored signature against the stored public key.

### Proof 2: The underlying signed zone artifact still matches the manifest

It reads the actual signed zone file again and recomputes SHA-256.

If the file changed after signing, verification fails.

That means Phase 3 was not just checking whether a signature exists. It was checking whether the bundle still matches the real zone artifact on disk.

## Step 11: Add the `pq-signer` service to `docker-compose.yml`

Phase 3 added a new service block to [docker-compose.yml](D:/dnssec-lab/docker-compose.yml).

The original Phase 3 service was:

```yaml
  pq-signer:
    build: ./pq-signer
    container_name: pq-signer
    hostname: pq-signer
    volumes:
      - dnssec-data:/dnssec
    depends_on:
      - root-ns
      - tld-ns
      - auth-ns
    restart: unless-stopped
```

### Why this was enough in Phase 3

In Phase 3, the PQ signer only needed:

- the shared volume
- the authoritative services to finish their classical signing

It did not yet need resolver network access. That came later in Phase 5.

## Step 12: Create the Phase 3 validator script

Create [validate-phase-3.ps1](D:/dnssec-lab/tools/validate-phase-3.ps1) with this content:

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

    $verificationOutput = Invoke-DockerCompose -Arguments @("exec", "pq-signer", "python", "/app/verify_manifests.py") -FailureMessage "PQ manifest verification failed."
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
```

## Step 13: Create the Phase 3 documentation file

Create [phase-3-post-quantum-signing-layer.md](D:/dnssec-lab/docs/phase-3-post-quantum-signing-layer.md).

That file explains:

- why Phase 3 uses a sidecar instead of native PQ DNSSEC inside BIND
- what artifacts are signed
- how the PQ signer works
- what validation proves

## Step 14: How to run Phase 3

Once the files above exist, run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-3.ps1
```

## Step 15: What success should look like

The validator should confirm:

- `pq-signer` is running
- all three zone bundles verify
- the verification marker exists
- the summary says `ML-DSA-65`
- the summary lists the three zones

The final line should be:

```text
All Phase 3 post-quantum signing checks passed.
```

## Step 16: How I checked that the Phase 3 code was correct

Phase 3 correctness had several layers.

### Check 1: The PQ signer container must build

This proves:

- `liboqs` compiles successfully
- `liboqs-python` installs successfully
- the local scripts are copied correctly

### Check 2: The PQ signer must wait for the classical artifacts

This proves:

- the sidecar is tied to the completed DNSSEC output
- it does not sign missing or partial zone data

### Check 3: Each zone must get a PQ bundle

Expected artifacts:

- root bundle
- `lab.` bundle
- `example.lab.` bundle

### Check 4: Each bundle must verify from disk

This proves:

- the PQ signature is valid
- the stored public key matches the signature
- the manifest hash matches the actual signed zone file

### Check 5: The summary and marker files must exist

This proves:

- the phase completed fully
- later automation can rely on those files

## Step 17: Later maintenance fixes that touched Phase 3 files

This is important because the current repo includes a few later fixes that were not part of the original Phase 3 design, but were needed later to keep the container working reliably.

### Later fix 1: `libssl-dev`

Modern `liboqs` builds needed OpenSSL headers during CMake configuration.

That is why the current [Dockerfile](D:/dnssec-lab/pq-signer/Dockerfile) now includes:

```dockerfile
libssl-dev
```

### Later fix 2: `OQS_MINIMAL_BUILD`

The current Dockerfile narrows the build to:

```dockerfile
-DOQS_MINIMAL_BUILD="SIG_ml_dsa_65"
```

This was added later to make the image smaller and more reliable, because this project only needs `ML-DSA-65`.

### Later fix 3: pinning `liboqs-python`

The current Dockerfile pins:

```dockerfile
--branch 0.12.0
```

This was a later compatibility fix after installing from the moving `main` branch caused a broken import surface in the container.

### Later fix 4: defensive version lookup

The current [pq_signer.py](D:/dnssec-lab/pq-signer/pq_signer.py) now uses defensive `hasattr(...)` checks around version helpers.

That was a later runtime compatibility fix, not part of the original Phase 3 design.

## Step 18: End state of Phase 3

At the end of Phase 3, the project had:

- a working classical DNSSEC chain from earlier phases
- exported signed classical zone artifacts
- a new `pq-signer` container
- PQ keypairs per zone
- PQ-signed manifests for each zone
- PQ verification from disk
- reusable validation markers and summary files

This was the first phase where the project became hybrid.

## Short rebuild checklist

If you want the shortest possible rebuild order for Phase 3, do this:

1. Finish Phase 2 first.
2. Add signed-zone exports to the root, TLD, and authoritative scripts.
3. Create the `pq-signer/` folder.
4. Create:
   - `Dockerfile`
   - `entrypoint.sh`
   - `pq_signer.py`
   - `verify_manifests.py`
5. Add the `pq-signer` service to `docker-compose.yml`.
6. Create [validate-phase-3.ps1](D:/dnssec-lab/tools/validate-phase-3.ps1).
7. Run:

```powershell
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-3.ps1
```

If the script ends with:

```text
All Phase 3 post-quantum signing checks passed.
```

then Phase 3 is working correctly.
