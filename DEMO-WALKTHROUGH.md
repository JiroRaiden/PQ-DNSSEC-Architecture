# Hybrid Post-Quantum DNSSEC Demonstration Runbook

This runbook provides a raw-output demonstration sequence for the Hybrid Post-Quantum DNSSEC Lab. It is designed to show the system behavior directly from Docker, DNS query output, JSON artifacts, signatures, verification scripts, and tamper-detection reports.

## Demonstration Objectives

The demonstration verifies the following claims:

1. A local DNSSEC hierarchy is running in Docker.
2. A validating resolver successfully authenticates a DNSSEC-signed answer.
3. DNSSEC-signed zone artifacts are post-quantum signed with `ML-DSA-65`.
4. A post-quantum trust chain is established from `root` to `lab` to `example.lab`.
5. Hybrid validation passes only when both classical DNSSEC and post-quantum validation pass.
6. Tampered artifacts are detected and rejected.

## Project Layout

Core services:

| Service | Role |
| --- | --- |
| `root-ns` | Serves the signed root zone `.` |
| `tld-ns` | Serves the signed `lab.` zone |
| `auth-ns` | Serves the signed `example.lab.` zone |
| `resolver` | Validates the classical DNSSEC chain |
| `pq-signer` | Generates and verifies the post-quantum signing layer |

DNS hierarchy:

```text
root -> lab. -> example.lab.
```

Primary test record:

```text
www.example.lab. A 172.20.0.4
```

Post-quantum hierarchy:

```text
root -> lab -> example.lab
```

## Prerequisites

Run all commands from the project root:

```powershell
cd D:\dnssec-lab
```

Docker Desktop must be running.

## 1. Start The Lab

Command:

```powershell
docker compose up --build -d
```

Purpose:

Builds and starts the DNSSEC and post-quantum validation containers.

## 2. Verify Running Services

Command:

```powershell
docker compose ps
```

Expected evidence:

```text
root-ns
tld-ns
auth-ns
resolver
pq-signer
```

Interpretation:

All infrastructure components required for the lab are active. The DNS hierarchy, validating resolver, and post-quantum sidecar are available.

## 3. Raw Classical DNSSEC Validation

Command:

```powershell
docker compose exec resolver dig '@127.0.0.1' www.example.lab A +dnssec
```

Expected evidence:

```text
status: NOERROR
```

```text
flags: qr rd ra ad
```

```text
www.example.lab. ... IN A 172.20.0.4
```

```text
RRSIG
```

Interpretation:

`NOERROR` confirms the DNS query succeeded.

The `ad` flag means Authenticated Data. It is set only when the validating resolver has authenticated the DNSSEC chain.

The `RRSIG` record confirms that DNSSEC signatures are present in the response.

This proves that the classical DNSSEC validation path is functioning.

## 4. Inspect Post-Quantum Artifact Files

Command:

```powershell
docker compose exec pq-signer ls -lh /dnssec/pq/signatures /dnssec/pq/public /dnssec/pq/manifests
```

Expected evidence:

```text
example.lab.signature.b64
example.lab.public.b64
example.lab.manifest.json
lab.signature.b64
lab.public.b64
lab.manifest.json
root.signature.b64
root.public.b64
root.manifest.json
```

Interpretation:

Each zone has a post-quantum signature, a corresponding public key, and a manifest describing the signed artifact.

## 5. Inspect A Post-Quantum Manifest

Command:

```powershell
docker compose exec pq-signer python -m json.tool /dnssec/pq/manifests/example.lab.manifest.json
```

Expected evidence:

```json
"pq_signature_algorithm": "ML-DSA-65"
```

```json
"zone_sha256": "..."
```

```json
"public_key_sha256": "..."
```

Interpretation:

`pq_signature_algorithm` identifies the post-quantum signature algorithm.

`zone_sha256` identifies the DNSSEC-signed zone artifact that was signed.

`public_key_sha256` identifies the public key used for verification.

This shows that the DNSSEC-signed zone artifact is bound to a post-quantum signature workflow.

## 6. Display The Raw Post-Quantum Signature

Command:

```powershell
docker compose exec pq-signer cat /dnssec/pq/signatures/example.lab.signature.b64
```

Expected evidence:

```text
Long Base64-encoded signature output
```

Interpretation:

This is the raw `ML-DSA-65` signature for the `example.lab` signed zone artifact.

## 7. Display The Raw Post-Quantum Public Key

Command:

```powershell
docker compose exec pq-signer cat /dnssec/pq/public/example.lab.public.b64
```

Expected evidence:

```text
Long Base64-encoded public key output
```

Interpretation:

This public key is used to verify the post-quantum signature for the `example.lab` signed zone artifact.

## 8. Verify Post-Quantum Signatures

Command:

```powershell
docker compose exec -e PYTHONWARNINGS=ignore pq-signer python /app/verify_manifests.py
```

Expected evidence:

```text
[PASS] root bundle verified
[PASS] lab bundle verified
[PASS] example.lab bundle verified
```

Expected evidence also includes trust-anchor or delegation verification messages.

Interpretation:

The verifier successfully checks the post-quantum signatures and confirms that the signed artifacts match their manifests, signatures, and public keys.

## 9. Inspect The Post-Quantum Trust Chain

Command:

```powershell
docker compose exec pq-signer python -m json.tool /dnssec/pq/phase4.summary.json
```

Expected evidence:

```json
"pq_signature_algorithm": "ML-DSA-65"
```

```json
"pq_trust_anchor_zone_id": "root"
```

```json
"pq_trust_chain": [
    "root",
    "lab",
    "example.lab"
]
```

```json
"verified": true
```

Interpretation:

The post-quantum layer uses `root` as the trust anchor and verifies delegation through `lab` to `example.lab`.

## 10. Run Hybrid Validation

Command:

```powershell
docker compose exec -e PYTHONWARNINGS=ignore pq-signer python /app/hybrid_verifier.py
```

Expected evidence:

```text
[PASS] Classical DNSSEC validated
[PASS] Post-quantum trust chain validated
[PASS] Hybrid DNSSEC + PQ verdict is valid
```

Interpretation:

The hybrid validation policy is:

```text
hybrid_valid = classical_dnssec_valid AND post_quantum_valid
```

The final result is valid only when both the classical DNSSEC path and the post-quantum validation path succeed.

## 11. Run Tamper Detection

Command:

```powershell
docker compose exec -e PYTHONWARNINGS=ignore pq-signer python /app/tamper_tests.py
```

Expected evidence:

```text
[PASS]
```

The output should indicate that tamper cases are detected.

Interpretation:

The tamper test modifies copies of signed artifacts and verifies that the post-quantum validation layer rejects them. This demonstrates integrity protection for the signed artifacts, signatures, keys, and delegation data.

## 12. Inspect The Tamper Report

Command:

```powershell
docker compose exec pq-signer python -m json.tool /dnssec/pq/phase6.tamper-report.json
```

Expected evidence:

```json
"baseline_valid": true
```

```json
"all_tamper_tests_detected": true
```

```json
"tests": [
```

Interpretation:

`baseline_valid: true` confirms the original system is valid before tampering.

`all_tamper_tests_detected: true` confirms every simulated tamper case was rejected.

## 13. Display The Final Report

Command:

```powershell
docker compose exec pq-signer cat /dnssec/pq/phase7.final-report.md
```

Expected evidence:

```text
Overall status: PASS
```

Interpretation:

The final generated report summarizes classical DNSSEC validation, post-quantum validation, hybrid validation, and tamper detection.

## 14. Optional Summary Script

Command:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\demo-day.ps1
```

Expected evidence:

```text
Demo complete: PASS
```

Interpretation:

This script gives a concise end-to-end status summary. The raw commands above provide the detailed evidence.

## Complete Command Sequence

```powershell
cd D:\dnssec-lab
docker compose up --build -d
docker compose ps
docker compose exec resolver dig '@127.0.0.1' www.example.lab A +dnssec
docker compose exec pq-signer ls -lh /dnssec/pq/signatures /dnssec/pq/public /dnssec/pq/manifests
docker compose exec pq-signer python -m json.tool /dnssec/pq/manifests/example.lab.manifest.json
docker compose exec pq-signer cat /dnssec/pq/signatures/example.lab.signature.b64
docker compose exec pq-signer cat /dnssec/pq/public/example.lab.public.b64
docker compose exec -e PYTHONWARNINGS=ignore pq-signer python /app/verify_manifests.py
docker compose exec pq-signer python -m json.tool /dnssec/pq/phase4.summary.json
docker compose exec -e PYTHONWARNINGS=ignore pq-signer python /app/hybrid_verifier.py
docker compose exec -e PYTHONWARNINGS=ignore pq-signer python /app/tamper_tests.py
docker compose exec pq-signer python -m json.tool /dnssec/pq/phase6.tamper-report.json
docker compose exec pq-signer cat /dnssec/pq/phase7.final-report.md
```

## Technical Summary

The lab runs a local DNSSEC chain using Docker containers for root, TLD, authoritative DNS, and a validating resolver. The resolver confirms classical DNSSEC validity by returning the `ad` flag for `www.example.lab`.

The post-quantum sidecar signs DNSSEC-signed zone artifacts with `ML-DSA-65`. The generated artifacts include manifests, raw signatures, public keys, verification summaries, and final reports.

The post-quantum trust chain mirrors the DNS hierarchy:

```text
root -> lab -> example.lab
```

The hybrid verifier accepts the result only when both validation paths pass:

```text
hybrid_valid = classical_dnssec_valid AND post_quantum_valid
```

Tamper demonstrations confirm that modified artifacts are detected and rejected.

## Troubleshooting

### PowerShell `@127.0.0.1` Parsing

Use quotes around `@127.0.0.1`:

```powershell
docker compose exec resolver dig '@127.0.0.1' www.example.lab A +dnssec
```

### Containers Are Not Running

Start and inspect the stack:

```powershell
docker compose up --build -d
docker compose ps
```

### Python Warning Output

Suppress Python library version warnings during verifier execution:

```powershell
docker compose exec -e PYTHONWARNINGS=ignore pq-signer python /app/verify_manifests.py
```
