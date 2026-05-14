# Phase 3 Documentation: Post-Quantum Signing Layer

## Goal of Phase 3

The goal of Phase 3 is to add a post-quantum signing layer on top of the working classical DNSSEC lab from Phases 1 and 2.

At the end of Phase 2, the project already had:

- a working DNS hierarchy
- a valid classical DNSSEC chain
- a validating resolver

Phase 3 adds a new component that produces post-quantum integrity artifacts for each signed zone.

This is an architecture phase, not a wire-format replacement of DNSSEC yet.

## Why a Separate PQ Signing Layer Was Added

As of May 10, 2026, the official BIND documentation for `dnssec-keygen` lists DNSSEC signing algorithms such as:

- `RSASHA256`
- `RSASHA512`
- `ECDSAP256SHA256`
- `ECDSAP384SHA384`
- `ED25519`
- `ED448`

It does not list ML-DSA or other post-quantum DNSSEC algorithms in the standard BIND DNSSEC toolchain.

Because of that limitation, this project uses a hybrid architecture:

- BIND continues to provide the real DNSSEC service
- a separate PQ signer produces post-quantum signatures over exported signed-zone artifacts

References:

- [BIND DNSSEC Guide](https://bind9.readthedocs.io/en/stable/dnssec-guide.html)
- [BIND `dnssec-keygen` manual](https://bind9.readthedocs.io/en/v9.21.12/manpages.html)
- [Open Quantum Safe `liboqs-python`](https://github.com/open-quantum-safe/liboqs-python)

## What Phase 3 Adds

Phase 3 introduces a new service called `pq-signer`.

Its job is:

1. wait until the classical DNSSEC-signed zones are ready
2. read the signed zone files exported by the BIND containers
3. compute a SHA-256 digest of each signed zone
4. build a JSON manifest describing the signed artifact
5. sign that manifest with the post-quantum signature algorithm `ML-DSA-65`
6. store the public key, signature, manifest, and verification summary in the shared project volume

This gives the project a real post-quantum cryptographic layer without breaking classical DNSSEC interoperability.

## Files Added or Changed in Phase 3

### `docker-compose.yml`

Added a new container service:

- `pq-signer`

This service shares the same Docker volume `dnssec-data` so it can read the signed zone exports created by the authoritative containers.

### `auth-ns/start-authoritative.sh`

This file now copies the final signed authoritative zone into the shared volume:

- `/dnssec/zones/example.lab.zone.signed`

That export is the artifact the PQ signer will later hash and sign.

### `tld-ns/start-authoritative.sh`

This file now copies the signed TLD zone into the shared volume:

- `/dnssec/zones/lab.zone.signed`

### `root-ns/start-authoritative.sh`

This file now copies the signed root zone into the shared volume:

- `/dnssec/zones/root.zone.signed`

### `pq-signer/Dockerfile`

This builds the post-quantum signing container.

It:

- starts from `python:3.12-slim`
- installs build tools
- builds and installs `liboqs`
- installs `liboqs-python`
- copies in the local signing and verification scripts

### `pq-signer/entrypoint.sh`

This is the startup entrypoint for the PQ signer container.

It now does two things in order:

1. run `pq_signer.py` to generate PQ artifacts
2. run `verify_manifests.py` to confirm those artifacts verify correctly from disk

If either step fails, the container stops instead of silently pretending success.

### `pq-signer/pq_signer.py`

This is the main Phase 3 implementation.

It:

- waits for `root.ready`, `lab.ready`, and `example.lab.ready`
- waits for the three exported signed zone files
- generates or reuses an `ML-DSA-65` keypair per zone
- computes the SHA-256 of each signed zone file
- creates a canonical JSON manifest
- signs the manifest with the zone's PQ private key
- verifies the signature immediately
- writes all artifacts to `/dnssec/pq/`

It also records:

- the `liboqs` version
- the `liboqs-python` version
- the signature algorithm used

### `pq-signer/verify_manifests.py`

This script verifies the artifacts written by `pq_signer.py`.

It:

- loads each bundle from `/dnssec/pq/bundles/`
- verifies the PQ signature using the stored public key
- recomputes the SHA-256 hash of the referenced signed zone file
- confirms the stored digest matches the real file
- writes verification markers:
  - `/dnssec/pq/phase3.verified`
  - `/dnssec/pq/phase3.verified.json`

### `tools/validate-phase-3.ps1`

This is the repeatable validation script for Phase 3.

It:

1. checks that `pq-signer` is running
2. executes `/app/verify_manifests.py` inside the container
3. checks that the verification marker exists
4. reads the Phase 3 summary to confirm the algorithm and zones

### `docs/phase-3-post-quantum-signing-layer.md`

This file explains the Phase 3 architecture and what changed.

## Artifact Layout Produced by Phase 3

All PQ artifacts are written under:

- `/dnssec/pq/`

The important subfolders are:

- `keys/` - PQ keypairs for each zone
- `manifests/` - JSON manifests describing the signed zone artifact
- `signatures/` - base64 PQ signatures
- `public/` - base64 public keys
- `bundles/` - combined manifest + public key + signature
- `state/` - per-zone status summaries

The key project-level markers are:

- `phase3.summary.json`
- `phase3.ready`
- `phase3.verified`
- `phase3.verified.json`

## What Exactly Is Being Signed

Phase 3 does not directly replace the BIND-generated DNSSEC `RRSIG` records.

Instead, the PQ layer signs the signed zone file as an external artifact.

So the trust model in this phase is:

- BIND signs the zone using classical DNSSEC
- the PQ sidecar hashes that signed zone
- the PQ sidecar signs the hash metadata using `ML-DSA-65`

This means the project now has:

- a standard DNSSEC validation path
- a parallel PQ authenticity path for the zone artifact

## How to Run Phase 3

Start the stack:

```powershell
docker compose up --build -d
```

Then run the validation script:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-3.ps1
```

## Expected Result

You should see:

- a pass confirming `pq-signer` is running
- a pass confirming all three zone bundles verify correctly
- a pass confirming the verification marker exists
- a pass confirming the summary artifact contains `ML-DSA-65` and the three zones

The final line should say:

`All Phase 3 post-quantum signing checks passed.`

## What You Can Tell Your Professor

You can explain Phase 3 like this:

"In Phase 3, I kept the normal DNSSEC chain working with BIND, but I added a separate post-quantum signer as a hybrid architecture layer. Each DNSSEC-signed zone file is exported into a shared volume. The PQ signer reads that signed zone file, hashes it with SHA-256, creates a manifest, and signs the manifest with ML-DSA-65 using liboqs. It then verifies the signature and stores the manifest, signature, and public key as proof artifacts. So Phase 3 adds real post-quantum cryptography to the project, even though BIND itself is still serving classical DNSSEC on the network."

## End State of Phase 3

At the end of this phase:

- the classical DNSSEC chain still works as before
- the project has a real PQ signing sidecar
- each zone has a PQ-signed manifest artifact
- there is a reusable validation script for the PQ layer
- the project is ready for the next phase, where the PQ trust relationship can be chained across the hierarchy
