# Phase 6 Documentation: Tamper Demonstrations

## Goal of Phase 6

The goal of Phase 6 is to prove that the post-quantum trust system detects tampering.

Earlier phases showed the positive path:

- classical DNSSEC validates
- PQ signatures validate
- the PQ trust chain validates
- the hybrid verdict is valid

Phase 6 shows the negative path.

It intentionally simulates attacks against copied or in-memory data and confirms that verification fails.

This is important because a security project should not only show that valid data passes. It should also show that invalid data is rejected.

## Safety Design

The Phase 6 tamper tests do not permanently modify the real DNSSEC or PQ artifacts.

The test script loads the existing bundles, copies the data in memory, applies tampering to the copied data, and confirms that the verifier rejects it.

This means the lab remains usable after the tests finish.

## What Phase 6 Adds

### `pq-signer/tamper_tests.py`

This script performs the tamper demonstrations.

It first verifies that the baseline PQ chain is valid.

Then it runs controlled attack simulations and expects each one to fail.

### `tools/validate-phase-6.ps1`

This is the repeatable Phase 6 validation command.

It:

1. checks that `pq-signer` is running
2. runs `/app/tamper_tests.py`
3. confirms all tamper demonstrations were detected
4. checks the Phase 6 marker
5. checks the Phase 6 tamper report

### `pq-signer/Dockerfile`

Updated to copy `tamper_tests.py` into the container.

### `pq-signer/entrypoint.sh`

Updated to run the tamper suite after the Phase 5 hybrid verifier.

## Tamper Tests Included

Phase 6 currently demonstrates six attack classes.

### 1. Manifest Digest Tamper

The test changes the stored `zone_sha256` value in the manifest copy.

Expected result:

- the manifest signature no longer matches
- verification fails

### 2. Signed-Zone Artifact Tamper

The test simulates an attacker adding bytes to the signed zone artifact.

Expected result:

- the recomputed SHA-256 hash differs from the manifest hash
- verification fails

### 3. Manifest Signature Tamper

The test flips a bit in the zone manifest signature.

Expected result:

- the `ML-DSA-65` signature verification fails

### 4. Parent Delegation Payload Tamper

The test changes the child public-key hash inside a parent delegation payload.

Expected result:

- the delegation no longer matches the child PQ key
- verification fails

### 5. Parent Delegation Signature Tamper

The test flips a bit in the parent delegation signature.

Expected result:

- the parent authorization signature fails

### 6. Parent Relationship Tamper

The test changes the expected parent relationship for `example.lab.`.

Expected result:

- the verifier rejects the chain because `example.lab.` must be delegated by `lab.`, not directly by root

## Artifacts Produced by Phase 6

The tamper suite writes:

- `/dnssec/pq/phase6.tamper-report.json`
- `/dnssec/pq/phase6.tamper-detected`

The report contains:

- `baseline_valid`
- `all_tamper_tests_detected`
- each tamper test name
- the failure message that proved detection

## How to Run Phase 6

Start or rebuild the stack:

```powershell
docker compose up --build -d
```

Then run:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-6.ps1
```

## Expected Result

You should see passes for:

- baseline PQ chain validity
- manifest digest tamper detection
- signed-zone artifact tamper detection
- manifest signature tamper detection
- parent delegation payload tamper detection
- parent delegation signature tamper detection
- parent relationship tamper detection
- Phase 6 report and marker

The final line should say:

`All Phase 6 tamper demonstration checks passed.`

## What You Can Tell Your Professor

You can explain Phase 6 like this:

"In Phase 6, I added controlled tamper demonstrations. The test first proves the normal PQ chain is valid. Then it simulates attacks against the manifest digest, signed-zone artifact, zone signature, parent delegation payload, parent delegation signature, and parent-child relationship. Each attack is performed on copied data so the real lab artifacts are not damaged. The verifier rejects every tampered case and writes a tamper report. This proves the post-quantum trust layer is not only able to validate correct data, but also detects integrity and delegation attacks."

## End State of Phase 6

At the end of this phase:

- the positive validation path from Phase 5 still exists
- the project has repeatable negative security tests
- tampering against PQ manifests, signatures, artifacts, and delegations is detected
- the project is ready for Phase 7, where the validation and tamper outputs can be combined into a polished final report
