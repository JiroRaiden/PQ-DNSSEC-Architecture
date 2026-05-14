# Hybrid Post-Quantum DNSSEC Lab

This project is a local DNSSEC laboratory that demonstrates a hybrid classical and post-quantum DNSSEC architecture.

The classical DNSSEC path is served by BIND. The post-quantum path is implemented as a sidecar that signs DNSSEC-signed zone artifacts with `ML-DSA-65` and verifies a separate PQ trust chain.

## Current End State

The project now demonstrates:

- a classical DNSSEC hierarchy: `root -> lab. -> example.lab.`
- a validating resolver that returns authenticated data for `www.example.lab.`
- a PQ signing layer over signed zone artifacts
- a PQ trust chain: `root -> lab -> example.lab`
- a hybrid verdict: `hybrid_valid = classical_dnssec_valid AND post_quantum_valid`
- tamper demonstrations showing that invalid PQ artifacts are rejected
- final JSON and Markdown reports for presentation

## Architecture

Services:

- `root-ns` serves the signed root zone `.`
- `tld-ns` serves the signed `lab.` zone
- `auth-ns` serves the signed `example.lab.` zone
- `resolver` validates the classical DNSSEC chain
- `pq-signer` signs, verifies, tests, and reports on the PQ layer

The important query is:

```text
www.example.lab. A -> 172.20.0.4
```

## Quick Start

From the project root:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
```

Run the full validation sequence:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-2.ps1
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-3.ps1
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-4.ps1
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-5.ps1
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-6.ps1
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-7.ps1
```

Expected final result:

```text
All Phase 7 final report checks passed.
```

## Phase Summary

| Phase | Purpose | Main Result |
| --- | --- | --- |
| 1 | Classical DNSSEC base | BIND hierarchy validates with the `ad` flag |
| 2 | DNSSEC chain validation | Parent DS and child DNSKEY relationships are checked |
| 3 | PQ signing layer | Signed zone artifacts are signed with `ML-DSA-65` |
| 4 | PQ trust chain | PQ parent-to-child delegations are verified |
| 5 | Hybrid verdict | Classical DNSSEC and PQ validation combine into one verdict |
| 6 | Tamper demonstrations | PQ integrity and delegation attacks are detected |
| 7 | Final report | JSON and Markdown reports summarize all results |
| 8 | Documentation and viva pack | Final explanation, threat model, and runbook are added |

## Final Reports

After the stack runs successfully, `pq-signer` writes:

```text
/dnssec/pq/phase7.final-report.json
/dnssec/pq/phase7.final-report.md
/dnssec/pq/phase7.report-ready
```

To inspect them:

```powershell
docker compose exec pq-signer cat /dnssec/pq/phase7.final-report.md
```

## Key Documentation

- [Architecture Overview](docs/architecture-overview.md)
- [Threat Model](docs/threat-model.md)
- [Final Runbook](docs/final-runbook.md)
- [Viva Q&A Pack](docs/viva-qa-pack.md)
- [Phase 8 Documentation](docs/phase-8-final-documentation-viva-pack.md)

## Important Design Note

This project does not claim that BIND natively supports post-quantum DNSSEC algorithms on the DNS wire.

Instead, it uses a hybrid architecture:

- BIND continues to provide standards-compatible classical DNSSEC.
- The PQ sidecar signs exported DNSSEC-signed zone artifacts.
- The verifier accepts the final result only when both validation paths pass.

This keeps the system interoperable today while demonstrating how a post-quantum trust layer can be added around DNSSEC artifacts.
