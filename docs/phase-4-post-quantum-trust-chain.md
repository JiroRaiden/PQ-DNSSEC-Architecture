# Phase 4 Documentation: Post-Quantum Trust Chain

## Goal of Phase 4

The goal of Phase 4 is to turn the Phase 3 post-quantum signing layer into a hierarchical post-quantum trust chain.

Phase 3 proved that each signed DNSSEC zone artifact could be independently signed with `ML-DSA-65`.

Phase 4 adds parent-to-child trust:

- the root PQ key acts as the PQ trust anchor
- the root PQ key delegates trust to the `lab.` PQ key
- the `lab.` PQ key delegates trust to the `example.lab.` PQ key
- the verifier checks the full chain from root to final authoritative zone

This mirrors the classical DNSSEC idea where a parent zone uses DS records to authenticate a child zone's DNSKEY.

## What Phase 4 Adds

Phase 4 extends the existing `pq-signer` service.

For every non-root zone, the signer now creates a parent-signed PQ delegation statement.

That delegation binds:

- parent zone ID
- parent zone name
- parent PQ public-key hash
- child zone ID
- child zone name
- child PQ public-key hash
- PQ signature algorithm

The parent signs this delegation with `ML-DSA-65`.

The child manifest carries the delegation object, so the verifier can prove that the child PQ key was authorized by its parent.

## Files Added or Changed in Phase 4

### `pq-signer/pq_signer.py`

Updated to:

- add parent relationships to the zone configuration
- compute each zone's PQ public-key SHA-256 hash
- create parent-signed delegation statements for child zones
- embed the delegation in the child manifest
- write Phase 4 summary and ready markers

The expected PQ chain is:

`root -> lab -> example.lab`

### `pq-signer/verify_manifests.py`

Updated to:

- continue verifying every Phase 3-style PQ bundle
- verify that each manifest's public-key hash matches the stored public key
- accept the root PQ key as the trust anchor
- verify that `lab.` has a valid delegation signed by the root PQ key
- verify that `example.lab.` has a valid delegation signed by the `lab.` PQ key
- write Phase 4 verification artifacts

### `tools/validate-phase-4.ps1`

Added a repeatable validation script for Phase 4.

It:

1. checks that `pq-signer` is running
2. runs the PQ verifier inside the container
3. confirms all three zone bundles verify
4. confirms the PQ trust chain verifies
5. checks the Phase 4 verification marker
6. checks the Phase 4 verification summary

### `docs/phase-4-post-quantum-trust-chain.md`

This file explains the Phase 4 architecture and how to present it.

## Artifact Layout Produced by Phase 4

Phase 4 continues to use:

- `/dnssec/pq/bundles/`
- `/dnssec/pq/manifests/`
- `/dnssec/pq/public/`
- `/dnssec/pq/signatures/`
- `/dnssec/pq/state/`

It also writes:

- `/dnssec/pq/phase4.summary.json`
- `/dnssec/pq/phase4.ready`
- `/dnssec/pq/phase4.verified.json`
- `/dnssec/pq/phase4.verified`

Phase 3 marker files are still written for compatibility with the older validation script.

## What Exactly Is Being Verified

Phase 4 verification has two layers.

First, each zone bundle is verified:

- the manifest signature verifies with the zone PQ public key
- the signed-zone file hash matches the manifest hash
- the stored public-key hash matches the real public key

Second, the PQ chain is verified:

- root is accepted as the PQ trust anchor
- root signs the delegation for `lab.`
- `lab.` signs the delegation for `example.lab.`

So the final PQ trust path is:

`root PQ trust anchor -> lab. PQ key -> example.lab. PQ key -> signed example.lab. zone artifact`

## How to Run Phase 4

Start or rebuild the stack:

```powershell
docker compose up --build -d
```

Then run:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-4.ps1
```

## Expected Result

You should see passes for:

- `pq-signer` service running
- all three PQ bundles verified
- root accepted as PQ trust anchor
- `lab.` PQ delegation verified from root
- `example.lab.` PQ delegation verified from `lab.`
- Phase 4 verification marker written
- Phase 4 verification summary present

The final line should say:

`All Phase 4 post-quantum trust-chain checks passed.`

## What You Can Tell Your Professor

You can explain Phase 4 like this:

"In Phase 3, each DNSSEC-signed zone artifact had its own post-quantum signature. In Phase 4, I connected those signatures into a hierarchy. The root PQ key is treated as a post-quantum trust anchor. It signs a delegation authorizing the `lab.` PQ public key, and the `lab.` PQ key signs a delegation authorizing the `example.lab.` PQ public key. The verifier checks the zone artifact signatures and then walks the PQ trust chain from root to authoritative zone. This gives the project a real hybrid trust model: classical DNSSEC validation plus a parallel post-quantum trust chain."

## End State of Phase 4

At the end of this phase:

- Phase 3's PQ artifact signing still works
- each child PQ key is authorized by its parent PQ key
- the project has a PQ trust anchor and a PQ delegation chain
- there is a repeatable Phase 4 validation script
- the project is ready for Phase 5, where a hybrid resolver/verifier can combine DNSSEC validation and PQ validation into one final verdict
