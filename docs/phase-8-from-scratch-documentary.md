# Phase 8 From-Scratch Documentary

## Why this file exists

This file is the full build diary for Phase 8 only.

Phase 8 starts from a completed Phase 7 system.

That means all of this already works before Phase 8 begins:

- the classical DNSSEC hierarchy validates
- the PQ signing layer works
- the PQ trust chain works
- the hybrid verifier works
- the tamper demonstrations work
- the final JSON and Markdown reports are generated

Phase 8 does not add a new runtime verification feature.

Instead, it adds the final explanation, reproducibility, and viva material that makes the whole project presentable.

## What Phase 8 is supposed to achieve

By the end of Phase 8, the project must be:

- understandable to a reviewer
- reproducible by someone else
- explainable in a viva
- defensible in terms of architecture and limitations

So Phase 8 adds a final documentation pack:

- root README
- architecture overview
- threat model
- viva Q&A pack
- final runbook
- documentation validation script

## Important historical note

Phase 8 is different from earlier phases.

Most earlier phases added or changed runtime code.

Phase 8 mainly added documentation and validation around documentation.

That means the most important Phase 8 files are:

- [README.md](D:/dnssec-lab/README.md)
- [architecture-overview.md](D:/dnssec-lab/docs/architecture-overview.md)
- [threat-model.md](D:/dnssec-lab/docs/threat-model.md)
- [viva-qa-pack.md](D:/dnssec-lab/docs/viva-qa-pack.md)
- [final-runbook.md](D:/dnssec-lab/docs/final-runbook.md)
- [validate-phase-8.ps1](D:/dnssec-lab/tools/validate-phase-8.ps1)
- [phase-8-final-documentation-viva-pack.md](D:/dnssec-lab/docs/phase-8-final-documentation-viva-pack.md)

## Step 1: Confirm Phase 7 is already working

Before starting Phase 8, Phase 7 must already succeed.

Run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-7.ps1
```

If Phase 7 is correct, the script should end with:

```text
All Phase 7 final report checks passed.
```

Only then should you begin Phase 8.

## Step 2: Decide what the final documentation pack must include

At this point the technical system already existed.

So the remaining gap was not implementation.

The remaining gap was communication.

Phase 8 was therefore designed around five questions:

1. What is the project in one place?
2. What is the architecture visually and conceptually?
3. What is the threat model?
4. How do I answer likely professor questions?
5. What exact commands should I run in a demo?

Those questions directly became the file list for Phase 8.

## Step 3: Create the root `README.md`

Create [README.md](D:/dnssec-lab/README.md) with this Phase 8 content:

```md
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
```

## Step 4: Why `README.md` was written this way

The README was designed to be the single entry point for the repo.

It needed to give a reviewer:

- the project definition
- the end-state summary
- the service list
- the main validation commands
- the hybrid-architecture disclaimer

That is why the README is short, direct, and not overloaded with theory.

Its job is orientation.

## Step 5: Create `architecture-overview.md`

Create [architecture-overview.md](D:/dnssec-lab/docs/architecture-overview.md) with this content:

```md
# Architecture Overview

## High-Level Design

This project uses a hybrid architecture.

The classical DNSSEC path remains standards-compatible and is handled by BIND.

The post-quantum path is a sidecar verification layer that signs and verifies the DNSSEC-signed zone artifacts.

## Service Layout

```mermaid
flowchart TD
    Root["root-ns\nserves ."] --> TLD["tld-ns\nserves lab."]
    TLD --> Auth["auth-ns\nserves example.lab."]
    Resolver["resolver\nvalidating recursive resolver"] --> Root
    Resolver --> TLD
    Resolver --> Auth

    Root --> Shared["dnssec-data volume"]
    TLD --> Shared
    Auth --> Shared
    Shared --> PQ["pq-signer\nML-DSA-65 sidecar"]
    PQ --> Reports["PQ, hybrid, and tamper reports"]
```

## Classical DNSSEC Path

The classical path is:

```text
root -> lab. -> example.lab. -> www.example.lab.
```

The resolver starts from the root trust anchor, validates the DS and DNSKEY chain, and returns an authenticated answer.

The expected final answer is:

```text
www.example.lab. A 172.20.0.4
```

The key proof is the `ad` flag in the resolver response.

## Post-Quantum Path

The PQ path is:

```text
root PQ trust anchor -> lab. PQ key -> example.lab. PQ key -> signed zone artifact
```

The `pq-signer` service:

1. waits for signed zone exports
2. hashes each signed zone file with SHA-256
3. creates a canonical JSON manifest
4. signs the manifest with `ML-DSA-65`
5. creates parent-signed PQ delegations
6. verifies the PQ chain
7. runs tamper demonstrations
8. writes final reports

## Artifact Flow

```mermaid
sequenceDiagram
    participant Auth as auth-ns
    participant TLD as tld-ns
    participant Root as root-ns
    participant Volume as dnssec-data
    participant PQ as pq-signer
    participant Resolver as resolver

    Auth->>Volume: example.lab DS and signed zone
    TLD->>Volume: lab DS and signed zone
    Root->>Volume: root trust anchor and signed zone
    Resolver->>Root: DNSSEC validation path
    Resolver->>TLD: DNSSEC validation path
    Resolver->>Auth: DNSSEC validation path
    PQ->>Volume: read signed zone artifacts
    PQ->>Volume: write PQ manifests and signatures
    PQ->>Volume: write hybrid and final reports
```

## Hybrid Verdict

The final validation rule is:

```text
hybrid_valid = classical_dnssec_valid AND post_quantum_valid
```

This means the system accepts the final result only if:

- the resolver validates the DNSSEC response
- the PQ sidecar validates the zone artifact signatures
- the PQ parent-to-child trust chain is valid

## Why This Architecture Is Honest

BIND serves and validates normal DNSSEC.

The PQ layer does not pretend to be a native DNSSEC wire-format extension. It is an external integrity layer over DNSSEC-signed artifacts.

That distinction matters because it keeps the project technically accurate and interoperable.
```

## Step 6: Why the architecture document was written this way

The architecture file was designed to answer the first professor question quickly:

```text
What exactly did you build?
```

That is why it includes:

- the hybrid design statement
- the service layout
- the classical path
- the PQ path
- the artifact flow
- the final hybrid rule

It is not a protocol standards paper.

It is a clear architectural explanation.

## Step 7: Create `threat-model.md`

Create [threat-model.md](D:/dnssec-lab/docs/threat-model.md) with this content:

```md
# Threat Model

## Scope

This threat model covers the local hybrid DNSSEC lab.

It focuses on:

- DNS answer authenticity
- DNSSEC-signed zone artifact integrity
- PQ manifest and signature integrity
- parent-to-child PQ delegation integrity
- repeatable tamper detection

It does not claim to solve internet-scale DNS deployment, registrar workflows, or standardized PQ DNSSEC wire formats.

## Assets

Important assets:

- classical DNSSEC keys
- root trust anchor
- signed zone files
- DS records
- PQ public keys
- PQ private keys
- PQ manifests
- PQ signatures
- PQ parent delegation statements
- final validation reports

## Trust Anchors

Classical trust anchor:

```text
root DNSSEC KSK
```

Post-quantum trust anchor:

```text
root PQ public key
```

The hybrid system requires both validation paths to succeed.

## Attacker Model

The attacker may try to:

- alter a signed zone artifact
- alter a PQ manifest
- alter a PQ signature
- replace a child PQ public key
- forge a parent delegation
- change a parent-child relationship
- produce a misleading final report

The attacker is not assumed to have:

- the classical DNSSEC private keys
- the PQ private keys
- direct control of the trusted verifier code

## Security Goals

### Goal 1: Classical DNSSEC Authenticity

The resolver should only accept DNS answers that validate through the DNSSEC chain.

Evidence:

- resolver returns `status: NOERROR`
- resolver returns the `ad` flag
- response includes signed data

### Goal 2: PQ Artifact Integrity

The PQ layer should detect changes to signed zone artifacts.

Evidence:

- manifest stores SHA-256 of each signed zone file
- verifier recomputes the hash
- mismatches are rejected

### Goal 3: PQ Signature Authenticity

The PQ layer should detect altered manifests or signatures.

Evidence:

- manifests are signed with `ML-DSA-65`
- tampered manifest data fails signature verification
- tampered signatures fail verification

### Goal 4: PQ Delegation Integrity

The PQ layer should verify parent-to-child trust.

Evidence:

- root authorizes `lab.`
- `lab.` authorizes `example.lab.`
- parent delegation payloads bind parent key hash, child key hash, and zone identity

### Goal 5: Hybrid Acceptance

The final verdict should be valid only when both validation paths pass.

Evidence:

```text
hybrid_valid = classical_dnssec_valid AND post_quantum_valid
```

## Demonstrated Attack Detection

| Attack | Detection Mechanism |
| --- | --- |
| Manifest digest tamper | Manifest signature fails |
| Signed-zone artifact tamper | Recomputed SHA-256 differs |
| Manifest signature tamper | `ML-DSA-65` verification fails |
| Parent delegation payload tamper | Delegation fields no longer match |
| Parent delegation signature tamper | Parent signature verification fails |
| Parent relationship tamper | Expected chain check rejects it |

## Limitations

This project does not implement a standardized PQ DNSSEC algorithm inside BIND.

This project does not publish PQ signatures as standardized DNSSEC records.

This project does not implement registrar or DS submission workflows.

This project is a lab architecture, not a production DNSSEC deployment.

## Why The Design Is Still Valuable

The design is valuable because it demonstrates a realistic migration idea:

- keep classical DNSSEC working today
- add PQ authenticity checks in parallel
- require both systems for a hybrid verdict
- show positive and negative validation evidence

That gives a strong research prototype without pretending that PQ DNSSEC has already been standardized in BIND.
```

## Step 8: Why the threat model was written this way

The threat model had to do two jobs:

- show academic seriousness
- stay honest about scope

That is why it clearly separates:

- what the lab protects
- what the attacker can try
- what the project does not claim to solve

This is especially important because professors often ask:

```text
What exactly is inside scope and outside scope?
```

## Step 9: Create `viva-qa-pack.md`

Create [viva-qa-pack.md](D:/dnssec-lab/docs/viva-qa-pack.md) with this content:

```md
# Viva Q&A Pack

## Short Project Explanation

This project builds a hybrid post-quantum DNSSEC architecture.

The normal DNSSEC system is implemented with BIND using a local root, TLD, authoritative server, and validating resolver. That proves the classical trust chain works.

On top of that, a `pq-signer` sidecar signs the DNSSEC-signed zone files using `ML-DSA-65`. It also creates a PQ trust chain from root to `lab.` to `example.lab.`. The final hybrid verifier accepts the result only if both the classical DNSSEC path and the PQ path validate.

## One-Minute Explanation

"I first built a working DNSSEC hierarchy using BIND. The root zone delegates to `lab.`, and `lab.` delegates to `example.lab.`. The resolver validates the answer for `www.example.lab.` and returns the `ad` flag. Then I added a post-quantum sidecar. Because BIND does not natively serve ML-DSA DNSSEC signatures, the sidecar signs the DNSSEC-signed zone artifacts using `ML-DSA-65`. I then chained the PQ keys so root authorizes `lab.`, and `lab.` authorizes `example.lab.`. Finally, I created a hybrid verifier: the answer is accepted only if classical DNSSEC and PQ validation both pass. I also added tamper tests to prove attacks are detected."

## Likely Questions

### What problem are you solving?

DNSSEC currently depends on classical public-key cryptography. Large quantum computers could threaten those algorithms. This project explores a hybrid migration architecture where classical DNSSEC continues to work, but a post-quantum trust layer is added in parallel.

### Why did you not replace DNSSEC signatures inside BIND?

Because BIND's standard DNSSEC tooling does not currently provide native ML-DSA DNSSEC signing for normal DNSSEC wire-format validation. Replacing DNSSEC directly would make the project less interoperable and less honest. The sidecar approach keeps BIND standards-compatible and adds PQ protection around signed artifacts.

### What does the classical DNSSEC part prove?

It proves that the DNS hierarchy works and that the resolver can validate the chain from root to TLD to authoritative zone. The key evidence is the `ad` flag in the resolver response.

### What does the PQ layer sign?

It signs a canonical JSON manifest that contains the SHA-256 hash of the DNSSEC-signed zone file, zone identity, algorithm name, and related metadata.

### Why sign the signed zone file instead of the raw zone file?

The signed zone file is the final DNSSEC artifact that BIND serves. Signing that artifact means the PQ layer protects the actual classical DNSSEC output, not just the unsigned source data.

### What is the PQ trust chain?

The root PQ key is treated as the PQ trust anchor. It signs a delegation for the `lab.` PQ key. Then the `lab.` PQ key signs a delegation for the `example.lab.` PQ key.

The chain is:

```text
root PQ trust anchor -> lab. PQ key -> example.lab. PQ key
```

### What does hybrid validation mean here?

Hybrid validation means both paths must pass:

```text
hybrid_valid = classical_dnssec_valid AND post_quantum_valid
```

If DNSSEC passes but PQ fails, the hybrid result fails. If PQ passes but DNSSEC fails, the hybrid result also fails.

### What attacks did you demonstrate?

The project demonstrates detection of:

- manifest digest tampering
- signed-zone artifact tampering
- manifest signature tampering
- parent delegation payload tampering
- parent delegation signature tampering
- parent-child relationship tampering

### Is this production-ready?

No. It is a research and lab prototype. It demonstrates architecture, validation, and tamper detection. A production version would require standardization, operational key management, registrar integration, and resolver ecosystem support.

### What is the strongest part of the project?

The strongest part is that it has both positive and negative evidence. It shows that valid data passes, and it also shows that tampered data fails.

### What is the main limitation?

The main limitation is that the PQ data is not yet published and validated as a standardized DNSSEC wire-format mechanism. It is an external sidecar trust layer.

### Why is that still meaningful?

Because hybrid deployment is a realistic migration strategy. It lets current DNSSEC keep working while a PQ layer is tested in parallel.

## Commands To Demonstrate

Start the stack:

```powershell
docker compose up --build -d
```

Show DNSSEC validation:

```powershell
docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec
```

Run final report validation:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-7.ps1
```

Show final report:

```powershell
docker compose exec pq-signer cat /dnssec/pq/phase7.final-report.md
```

## Closing Statement

"The project demonstrates a practical hybrid path for post-quantum DNSSEC. Classical DNSSEC remains interoperable, while a parallel ML-DSA-based trust chain protects the signed zone artifacts. The final verifier accepts only when both classical and PQ validation pass, and the tamper tests prove that integrity and delegation attacks are detected."
```

## Step 10: Why the viva pack was written this way

This file was written to reduce viva pressure.

Instead of leaving all explanations in memory, the likely questions were converted into a prepared answer sheet.

That makes the project easier to defend because the core explanations stay:

- technically correct
- consistent
- short enough to speak aloud

## Step 11: Create `final-runbook.md`

Create [final-runbook.md](D:/dnssec-lab/docs/final-runbook.md) with this content:

```md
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
```

## Step 12: Why the runbook was written this way

The runbook was designed as the answer to:

```text
What exact commands should I run during demo day?
```

That is why it gives:

- a clean start path
- the phase-by-phase validation order
- expected final success lines
- a manual DNSSEC check
- troubleshooting notes
- a recommended live demo order

## Step 13: Create the Phase 8 validator script

Create [validate-phase-8.ps1](D:/dnssec-lab/tools/validate-phase-8.ps1) with this content:

```powershell
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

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

function Assert-FileContains {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path,
        [Parameter(Mandatory = $true)]
        [string[]]$Patterns,
        [Parameter(Mandatory = $true)]
        [string]$Description
    )

    if (-not (Test-Path -LiteralPath $Path)) {
        throw "Missing $Description at $Path"
    }

    $content = Get-Content -Raw -LiteralPath $Path
    foreach ($pattern in $Patterns) {
        if ($content -notmatch [regex]::Escape($pattern)) {
            throw "$Description does not contain expected text: $pattern"
        }
    }

    Write-Pass "$Description is present." $Path
}

Push-Location $repoRoot
try {
    Assert-FileContains -Path (Join-Path $repoRoot "README.md") -Description "Root README" -Patterns @(
        "Hybrid Post-Quantum DNSSEC Lab",
        "hybrid_valid = classical_dnssec_valid AND post_quantum_valid",
        "validate-phase-7.ps1"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\architecture-overview.md") -Description "Architecture overview" -Patterns @(
        "Service Layout",
        "classical_dnssec_valid AND post_quantum_valid",
        "root PQ trust anchor -> lab. PQ key -> example.lab. PQ key"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\threat-model.md") -Description "Threat model" -Patterns @(
        "Attacker Model",
        "Security Goals",
        "Demonstrated Attack Detection"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\viva-qa-pack.md") -Description "Viva Q&A pack" -Patterns @(
        "One-Minute Explanation",
        "Likely Questions",
        "Closing Statement"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\final-runbook.md") -Description "Final runbook" -Patterns @(
        "Clean Start",
        "Validate Final Report",
        "Recommended Demo Order"
    )

    Assert-FileContains -Path (Join-Path $repoRoot "docs\phase-8-final-documentation-viva-pack.md") -Description "Phase 8 documentation" -Patterns @(
        "Goal of Phase 8",
        "Files Added in Phase 8",
        "End State of Phase 8"
    )

    Write-Host ""
    Write-Host "All Phase 8 documentation checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
```

## Step 14: Create the short Phase 8 summary file

Create [phase-8-final-documentation-viva-pack.md](D:/dnssec-lab/docs/phase-8-final-documentation-viva-pack.md) with this content:

```md
# Phase 8 Documentation: Final Documentation and Viva Pack

## Goal of Phase 8

The goal of Phase 8 is to make the project presentable and defensible.

The earlier phases built the technical system.

Phase 8 adds the final explanation layer:

- root README
- architecture overview
- threat model
- viva Q&A pack
- final runbook
- documentation validation script

## Files Added in Phase 8

### `README.md`

The main project entry point.

It explains:

- what the project is
- how the services fit together
- how to run the stack
- how to run the validators
- where the final reports are

### `docs/architecture-overview.md`

Explains the complete hybrid architecture.

It includes:

- service layout
- classical DNSSEC path
- post-quantum path
- artifact flow
- hybrid validation rule

### `docs/threat-model.md`

Explains:

- assets
- trust anchors
- attacker model
- security goals
- demonstrated attack detection
- limitations

### `docs/viva-qa-pack.md`

Contains professor-facing answers.

It includes:

- short project explanation
- one-minute explanation
- likely viva questions
- demo commands
- closing statement

### `docs/final-runbook.md`

The final command checklist for demo and review.

It explains:

- clean rebuild
- phase validation sequence
- final report inspection
- troubleshooting
- recommended demo order

### `tools/validate-phase-8.ps1`

Checks that the final documentation pack exists and contains key expected content.

## What You Can Tell Your Professor

You can explain Phase 8 like this:

"In Phase 8, I prepared the final documentation and viva material. The technical phases already built the DNSSEC hierarchy, PQ signing layer, PQ trust chain, hybrid verifier, tamper demonstrations, and final report. Phase 8 makes the project presentable by adding an architecture overview, threat model, final runbook, and viva Q&A pack. This means the project is not only implemented, but also explainable and reproducible."

## End State of Phase 8

At the end of this phase:

- the project has a root README
- the architecture is documented with diagrams
- the threat model is explicit
- viva answers are prepared
- the final runbook gives reproducible commands
- the documentation pack has a validation script

The project is now ready for final review or optional Phase 9 DNS publication experiments.
```

## Step 15: What did not need to change in Phase 8

Phase 8 did not require changes to:

- the DNS servers
- the DNS zone files
- the classical DNSSEC logic
- the PQ signing logic
- the PQ trust-chain logic
- the hybrid verifier
- the tamper-test suite
- the final-report generator
- `docker-compose.yml`

That is important because Phase 8 is the documentation layer over a completed implementation.

## Step 16: How to run Phase 8

From the repo root:

```powershell
cd D:\dnssec-lab
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-8.ps1
```

## Step 17: What success should look like

When Phase 8 is working, the validator should confirm:

- the root README exists
- the architecture overview exists
- the threat model exists
- the viva pack exists
- the final runbook exists
- the short Phase 8 summary exists

The final line should be:

```text
All Phase 8 documentation checks passed.
```

## Step 18: How I checked that the Phase 8 code was correct

Phase 8 checking was different from the earlier runtime phases.

This phase is mostly documentation, so the checks focused on:

- file presence
- expected content
- references to the right validation rules and commands

The main checks were:

### Check 1: Each required file exists

That proves the documentation pack is complete.

### Check 2: Each file contains key expected phrases

That proves the file is not empty or unrelated.

Examples:

- README must mention the hybrid rule
- architecture overview must mention the PQ trust chain
- threat model must include attacker model and security goals
- viva pack must contain a one-minute explanation
- runbook must contain the demo order

### Check 3: The Phase 8 validator script itself runs

Run:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-8.ps1
```

If that passes, the documentation pack is structurally complete.

## Step 19: End state of Phase 8

At the end of Phase 8, the project had:

- a root README for orientation
- an architecture guide
- a threat model
- a viva Q&A pack
- a final runbook
- a documentation validator
- a short Phase 8 summary file

This was the phase where the implementation became fully presentation-ready and submission-ready.

## Short rebuild checklist

If you want the shortest possible rebuild order for Phase 8, do this:

1. Finish Phase 7 first.
2. Create [README.md](D:/dnssec-lab/README.md).
3. Create [architecture-overview.md](D:/dnssec-lab/docs/architecture-overview.md).
4. Create [threat-model.md](D:/dnssec-lab/docs/threat-model.md).
5. Create [viva-qa-pack.md](D:/dnssec-lab/docs/viva-qa-pack.md).
6. Create [final-runbook.md](D:/dnssec-lab/docs/final-runbook.md).
7. Create [validate-phase-8.ps1](D:/dnssec-lab/tools/validate-phase-8.ps1).
8. Create [phase-8-final-documentation-viva-pack.md](D:/dnssec-lab/docs/phase-8-final-documentation-viva-pack.md).
9. Run:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-8.ps1
```

If the script ends with:

```text
All Phase 8 documentation checks passed.
```

then Phase 8 is working correctly.
