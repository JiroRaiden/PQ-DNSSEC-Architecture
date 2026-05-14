# Final Runbook

## Purpose

This runbook gives the clean command sequence for demonstrating the complete project.

Use it before a review, demo, or viva.

## Prerequisites

Required:

- Docker Desktop running
- PowerShell
- internet access for the first PQ image build

The PQ image builds `liboqs` and installs `liboqs-python`, so the first build can take a few minutes.

## Clean Start

Use this when you want a completely fresh run:

```powershell
cd D:\dnssec-lab
docker compose down -v
docker compose up --build -d
```

Wait until containers are running:

```powershell
docker compose ps
```

Expected services:

```text
root-ns
tld-ns
auth-ns
resolver
pq-signer
```

## Validate Classical DNSSEC

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-2.ps1
```

Expected final line:

```text
All Phase 2 DNSSEC chain checks passed.
```

## Validate PQ Signing

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-3.ps1
```

Expected final line:

```text
All Phase 3 post-quantum signing checks passed.
```

## Validate PQ Trust Chain

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-4.ps1
```

Expected final line:

```text
All Phase 4 post-quantum trust-chain checks passed.
```

## Validate Hybrid Verdict

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-5.ps1
```

Expected final line:

```text
All Phase 5 hybrid DNSSEC + post-quantum validation checks passed.
```

## Validate Tamper Demonstrations

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-6.ps1
```

Expected final line:

```text
All Phase 6 tamper demonstration checks passed.
```

## Validate Final Report

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-7.ps1
```

Expected final line:

```text
All Phase 7 final report checks passed.
```

## Validate Documentation Pack

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-8.ps1
```

Expected final line:

```text
All Phase 8 documentation checks passed.
```

## Show Final Report

```powershell
docker compose exec pq-signer cat /dnssec/pq/phase7.final-report.md
```

## Quick DNSSEC Manual Check

```powershell
docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec
```

Look for:

- `status: NOERROR`
- `flags: ... ad ...`
- `www.example.lab. A 172.20.0.4`
- `RRSIG`

## Troubleshooting

### `pq-signer` waits for signed zone exports

Rebuild the authoritative containers so they include the scripts that export signed zones:

```powershell
docker compose up --build -d root-ns tld-ns auth-ns resolver pq-signer
```

### Docker Desktop storage errors

If Docker reports `metadata.db` or `blob` input/output errors, restart Docker Desktop and rerun the build.

### PQ image build takes too long

The image is configured to build only `ML-DSA-65` using `OQS_MINIMAL_BUILD`, but the first build still compiles native code.

## Recommended Demo Order

1. Show the architecture diagram.
2. Run `validate-phase-2.ps1`.
3. Run `validate-phase-5.ps1`.
4. Run `validate-phase-6.ps1`.
5. Run `validate-phase-7.ps1`.
6. Open the final Markdown report.

This tells the story clearly: classical validation, hybrid validation, attack detection, final report.
