# Phase 5 Documentation: Hybrid Validation Verdict

## Goal of Phase 5

The goal of Phase 5 is to combine the two validation paths into one hybrid verdict.

By the end of Phase 4, the project had:

- a working classical DNSSEC chain
- a post-quantum signing layer
- a post-quantum trust chain from root to authoritative zone

Phase 5 adds a hybrid verifier that checks both paths together:

- classical DNSSEC validation through the recursive resolver
- post-quantum validation through the PQ trust-chain artifacts

The final result is a single report that says whether the answer is valid under both systems.

## What Phase 5 Adds

Phase 5 adds a new script inside the `pq-signer` container:

- `/app/hybrid_verifier.py`

This script:

1. queries the validating resolver for `www.example.lab. A +dnssec`
2. confirms the response has `status: NOERROR`
3. confirms the resolver returned the `ad` flag
4. confirms the expected answer is present
5. confirms an `RRSIG A` is present
6. runs the PQ trust-chain verifier from Phase 4
7. confirms the PQ chain is `root -> lab -> example.lab`
8. writes one combined hybrid report

## Files Added or Changed in Phase 5

### `pq-signer/hybrid_verifier.py`

This is the main Phase 5 implementation.

It produces:

- `/dnssec/pq/phase5.hybrid-report.json`
- `/dnssec/pq/phase5.hybrid-valid`

The report contains three top-level verdicts:

- `classical_dnssec_valid`
- `post_quantum_valid`
- `hybrid_valid`

### `pq-signer/Dockerfile`

Updated so the PQ container has:

- `dnsutils`, for the `dig` command
- the new `hybrid_verifier.py` script

### `pq-signer/entrypoint.sh`

Updated so the container now runs:

1. `pq_signer.py`
2. `verify_manifests.py`
3. `hybrid_verifier.py`

This means the hybrid report is generated automatically when the stack starts successfully.

### `docker-compose.yml`

Updated so `pq-signer`:

- joins the DNS lab network
- depends on the resolver

This allows the hybrid verifier to query the resolver from inside the PQ container.

### `tools/validate-phase-5.ps1`

Added a repeatable Phase 5 validation script.

It:

1. checks that `resolver` and `pq-signer` are running
2. runs `/app/hybrid_verifier.py`
3. confirms classical DNSSEC validation passed
4. confirms PQ trust-chain validation passed
5. confirms the final hybrid verdict passed
6. checks the Phase 5 marker and report

## Hybrid Validation Logic

Phase 5 treats the answer as valid only if both sides pass.

In simple logic:

```text
hybrid_valid = classical_dnssec_valid AND post_quantum_valid
```

The classical DNSSEC side proves:

- the resolver accepts the DNSSEC trust chain
- the returned DNS answer is authenticated
- the `ad` flag is present

The post-quantum side proves:

- the signed zone artifacts have not changed
- each zone manifest has a valid `ML-DSA-65` signature
- the PQ trust chain links root to TLD to authoritative zone

## How to Run Phase 5

Start or rebuild the stack:

```powershell
docker compose up --build -d
```

Then run:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-5.ps1
```

## Expected Result

You should see passes for:

- resolver and PQ signer running
- classical DNSSEC validated
- post-quantum trust chain validated
- hybrid DNSSEC + PQ verdict valid
- Phase 5 marker written
- Phase 5 report present

The final line should say:

`All Phase 5 hybrid DNSSEC + post-quantum validation checks passed.`

## What You Can Tell Your Professor

You can explain Phase 5 like this:

"In Phase 5, I added a hybrid verifier. It does not only check DNSSEC and it does not only check post-quantum signatures. It checks both. First, it queries the validating resolver and confirms that the DNS answer has the DNSSEC `ad` flag. Then it verifies the post-quantum trust chain from root to `lab.` to `example.lab.`. Only if both paths are valid does it write `hybrid_valid: true`. This demonstrates a hybrid DNSSEC architecture where today's DNSSEC remains interoperable, while a parallel post-quantum trust system protects the signed zone artifacts."

## End State of Phase 5

At the end of this phase:

- classical DNSSEC validation still works
- PQ trust-chain validation still works
- both are combined into one final verdict
- the project produces a machine-readable hybrid validation report
- the project is ready for Phase 6, where tamper tests can show the hybrid verifier failing when DNSSEC or PQ artifacts are attacked
