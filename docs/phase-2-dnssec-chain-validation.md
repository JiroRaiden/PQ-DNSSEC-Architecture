# Phase 2 Documentation: DNSSEC Chain Validation

## Goal of Phase 2

The goal of Phase 2 is to prove that the classical DNSSEC chain is not only running, but is internally consistent from root to final answer.

Phase 1 established that the lab could start and that the resolver could validate one answer.

Phase 2 goes further by verifying:

- the root zone publishes a DS record for `lab.`
- the `lab.` zone publishes a DS record for `example.lab.`
- the child DNSKEY RRsets match the DS references from the parent zones
- the authoritative server returns signed records
- the resolver returns authenticated data with the `ad` flag

## Files Added in Phase 2

### `tools/validate-phase-2.ps1`

This is the main validation script for Phase 2.

It performs live checks against the running containers and verifies the trust chain in this order:

1. query root for `.` `DNSKEY`
2. query root for `lab.` `DS`
3. query TLD for `lab.` `DNSKEY`
4. confirm the `lab.` DNSKEY RRset contains the KSK referenced by the root DS
5. query TLD for `example.lab.` `DS`
6. query authoritative server for `example.lab.` `DNSKEY`
7. confirm the `example.lab.` DNSKEY RRset contains the KSK referenced by the parent DS
8. query authoritative server for `www.example.lab.` `A`
9. confirm that the `A` record is signed
10. query the resolver for `www.example.lab.` `A`
11. confirm the resolver returns the `ad` flag

### `docs/phase-2-dnssec-chain-validation.md`

This file explains what Phase 2 does and how to present it.

## Why This Phase Matters

A working DNSSEC answer alone is not enough for a strong project explanation.

To explain DNSSEC clearly to a professor, you should show that:

- the parent zone trusts the child through a DS record
- the child publishes DNSKEY records
- the DS and child DNSKEY chain actually line up
- the final resource record is signed
- the resolver validates the entire chain

That is what this phase proves.

## Important DNSSEC Concepts Used in Phase 2

### DS Record

The parent zone stores a DS record for the child zone.

Examples in this project:

- root stores DS for `lab.`
- `lab.` stores DS for `example.lab.`

The DS record contains the key tag of the child KSK.

### DNSKEY RRset

Each signed zone publishes DNSKEY records.

In this project, each zone has:

- one KSK
- one ZSK

The DNSKEY RRset is signed and returned with `RRSIG DNSKEY`.

### RRSIG

RRSIG proves that a DNS RRset has been signed by a zone key.

In Phase 2, we specifically verify:

- `RRSIG DNSKEY` at the zone level
- `RRSIG A` for `www.example.lab.`

### AD Flag

The `ad` flag means "Authenticated Data".

If the resolver returns `ad`, it means the response was validated using the DNSSEC trust chain.

## How to Run Phase 2 Validation

First make sure the containers are running:

```powershell
docker compose up --build -d
```

Then run:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-2.ps1
```

## Expected Result

You should see a sequence of `[PASS]` checks similar to:

- root DNSKEY RRset is signed
- root publishes DS for `lab.`
- `lab.` DNSKEY matches the parent DS
- `lab.` publishes DS for `example.lab.`
- `example.lab.` DNSKEY matches the parent DS
- authoritative server returns signed `A` record
- resolver returns authenticated data with `ad`

The final line should say:

`All Phase 2 DNSSEC chain checks passed.`

## What You Can Tell Your Professor

You can explain Phase 2 like this:

"In Phase 2, I verified the internal DNSSEC trust chain step by step. I checked that the root zone publishes a DS record for the `lab.` zone, and that the `lab.` zone's DNSKEY set contains the matching key. Then I repeated the same process for `example.lab.`. After that, I confirmed that the actual `A` record for `www.example.lab.` is signed with an RRSIG, and finally I queried the resolver to confirm it returned the response with the `ad` flag, which means the resolver validated the full DNSSEC chain successfully."

## End State of Phase 2

At the end of this phase:

- the DNSSEC trust chain is validated level by level
- there is a repeatable validation script in the repo
- the project has a stronger verification story for review and viva
- the project is ready for the post-quantum integration phases
