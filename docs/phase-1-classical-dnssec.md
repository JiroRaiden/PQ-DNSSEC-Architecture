# Phase 1 Documentation: Classical DNSSEC Base

## Goal of Phase 1

The goal of Phase 1 was to make the base DNSSEC lab actually work end to end before adding any post-quantum logic.

At the end of Phase 1, the project does the following:

- starts a DNS hierarchy with Docker
- signs the zones using classical DNSSEC
- builds a trust chain from root to TLD to authoritative zone
- runs a validating resolver
- successfully answers `www.example.lab` with DNSSEC validation enabled

This phase is the classical DNSSEC foundation for the later hybrid post-quantum design.

## Folder Structure

The important project folders are:

- `root-ns/` - root nameserver
- `tld-ns/` - top-level domain nameserver for `lab.`
- `auth-ns/` - authoritative nameserver for `example.lab.`
- `resolver/` - recursive validating resolver
- `docs/` - documentation added for reference

## High-Level Architecture

The DNS hierarchy in this lab is:

1. `root-ns` serves the root zone `.`
2. `root-ns` delegates `lab.` to `tld-ns`
3. `tld-ns` serves the `lab.` zone
4. `tld-ns` delegates `example.lab.` to `auth-ns`
5. `auth-ns` serves the `example.lab.` zone
6. `resolver` starts with the root trust anchor and validates the chain

Container IP layout from `docker-compose.yml`:

- `root-ns` -> `172.20.0.2`
- `tld-ns` -> `172.20.0.3`
- `auth-ns` -> `172.20.0.4`
- `resolver` -> `172.20.0.5`

## What Each Folder Contains

### `root-ns/`

- `Dockerfile`
  - builds the root nameserver container
- `etc/named.conf`
  - BIND configuration for the root server
  - serves the signed root zone from `/var/cache/bind/root.zone.signed`
- `zones/root.zone`
  - base root zone file
  - delegates `lab.` to `tld-ns.lab.`
- `start-authoritative.sh`
  - generates root KSK and ZSK if needed
  - signs the root zone
  - publishes the root KSK into the shared volume for the resolver
  - waits for the child TLD to finish before signing

### `tld-ns/`

- `Dockerfile`
  - builds the TLD nameserver container
- `etc/named.conf`
  - BIND configuration for the `lab.` zone
  - serves `/var/cache/bind/lab.zone.signed`
- `zones/lab.zone`
  - base `lab.` zone file
  - delegates `example.lab.` to `auth-ns.example.lab.`
- `start-authoritative.sh`
  - generates TLD KSK and ZSK
  - creates the DS record for `lab.`
  - waits for the authoritative zone to finish signing
  - imports the child DS record for `example.lab.`
  - signs the `lab.` zone

### `auth-ns/`

- `Dockerfile`
  - builds the authoritative nameserver container
- `etc/named.conf`
  - BIND configuration for `example.lab.`
  - serves `/var/cache/bind/example.lab.zone.signed`
- `zones/example.lab.zone`
  - base zone file for `example.lab.`
  - contains:
    - `example.lab A`
    - `www.example.lab A`
    - `example.lab MX`
    - `mail.example.lab A`
- `start-authoritative.sh`
  - generates authoritative KSK and ZSK
  - creates the DS record for `example.lab.`
  - signs the `example.lab.` zone

### `resolver/`

- `Dockerfile`
  - builds the recursive resolver container
- `root.hints`
  - tells the resolver that the local root server is `root-ns`
- `start-resolver.sh`
  - waits for the root server to publish a trust anchor
  - extracts the root KSK from the generated key file
  - writes a runtime `named.conf`
  - enables `dnssec-validation yes`
  - installs the root `static-key` trust anchor

## Shared Docker Volume

In `docker-compose.yml`, all services share the Docker volume `dnssec-data`.

This volume is used to exchange:

- generated DNSSEC keys
- DS records
- ready markers
- root trust-anchor material

Without this shared volume, the parent and child zones could not coordinate signing and delegation.

## How the Signing Flow Works

The startup order is:

1. `auth-ns` signs `example.lab.`
2. `auth-ns` writes:
   - `example.lab.ds`
   - `example.lab.ready`
3. `tld-ns` waits for `example.lab.ready`
4. `tld-ns` appends `example.lab.ds` into the `lab.` zone
5. `tld-ns` signs `lab.`
6. `tld-ns` writes:
   - `lab.ds`
   - `lab.ready`
7. `root-ns` waits for `lab.ready`
8. `root-ns` appends `lab.ds` into the root zone
9. `root-ns` signs the root zone
10. `root-ns` publishes:
    - `root.key`
    - `root.ready`
11. `resolver` waits for the root trust anchor
12. `resolver` starts BIND with DNSSEC validation enabled

This creates a complete trust chain:

`root` -> `lab.` -> `example.lab.` -> `www.example.lab`

## Files Changed in Phase 1

These files are part of the working classical DNSSEC base:

- `docker-compose.yml`
- `root-ns/Dockerfile`
- `root-ns/etc/named.conf`
- `root-ns/start-authoritative.sh`
- `root-ns/zones/root.zone`
- `tld-ns/Dockerfile`
- `tld-ns/etc/named.conf`
- `tld-ns/start-authoritative.sh`
- `tld-ns/zones/lab.zone`
- `auth-ns/Dockerfile`
- `auth-ns/etc/named.conf`
- `auth-ns/start-authoritative.sh`
- `auth-ns/zones/example.lab.zone`
- `resolver/Dockerfile`
- `resolver/root.hints`
- `resolver/start-resolver.sh`
- `.gitignore`

## Bugs Found and Fixed in Phase 1

### Bug 1: Startup Deadlock

Problem:

- `tld-ns` and `root-ns` waited using `-s`
- `auth-ns` and `tld-ns` created ready marker files using `touch`
- `touch` creates empty files
- `-s` means "file exists and is non-empty"
- this caused an infinite wait

Fix:

- changed the ready-file check from `-s` to `-f` in:
  - `tld-ns/start-authoritative.sh`
  - `root-ns/start-authoritative.sh`

Meaning:

- now the parent only checks whether the ready file exists
- the chain continues correctly

### Bug 2: Broken Root Trust Anchor

Problem:

- `resolver/start-resolver.sh` extracted only the first chunk of the root DNSKEY base64 data
- the root key file wraps the public key across whitespace
- the resolver therefore received an incomplete `static-key`
- validation failed with a broken trust chain

Fix:

- updated the parser in `resolver/start-resolver.sh`
- it now concatenates the full DNSKEY public key data after `257 3 13`

Meaning:

- the resolver now gets the complete root trust anchor
- DNSSEC validation succeeds

## Validation Performed

### Start the project

```powershell
docker compose up --build -d
```

### Check containers

```powershell
docker compose ps
```

Expected result:

- all four containers should be `Up`

### Test DNSSEC validation

```powershell
docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec
```

Expected result:

- `status: NOERROR`
- `ad` flag in the header
- `A` record for `www.example.lab`
- `RRSIG` in the answer

Observed working result in Phase 1:

- `status: NOERROR`
- `flags: qr rd ra ad`
- `www.example.lab. IN A 172.20.0.4`
- corresponding `RRSIG` record returned

## Important Technical Points You Can Explain to a Professor

### 1. Why Phase 1 matters

Post-quantum DNSSEC cannot be added on top of a broken classical DNSSEC base.

Phase 1 proves:

- the lab architecture is valid
- delegation is correct
- signing is correct
- trust-anchor validation works

### 2. Why BIND is still classical here

This phase uses classical DNSSEC algorithms supported by BIND.

In this project:

- zone signing uses `ECDSAP256SHA256`
- trust is validated by standard BIND DNSSEC validation

This is intentional because the post-quantum layer will be added in later phases as a hybrid architecture.

### 3. What the `ad` flag means

The `ad` flag means "Authenticated Data".

That means the resolver did not just return an answer. It validated the DNSSEC chain and accepted the answer as authentic.

### 4. Why the shared Docker volume is important

The shared volume makes this lab self-contained.

It allows the containers to exchange:

- child DS records
- parent trust data
- generated keys
- readiness signals

That is how the signing chain is coordinated automatically at startup.

## Simple Viva Explanation

You can explain Phase 1 like this:

"In Phase 1, I built the classical DNSSEC base of the project. The system has four containers: root, TLD, authoritative server, and resolver. Each authoritative level signs its zone using DNSSEC keys. The child zone publishes a DS record, the parent imports that DS and signs its own zone, and the resolver validates the full chain starting from the root trust anchor. I fixed two important issues: a startup deadlock caused by the ready-file check, and an invalid root trust anchor caused by incomplete key parsing. After the fix, the resolver returns a validated DNSSEC answer with the `ad` flag."

## End State of Phase 1

At the end of this phase:

- the classical DNSSEC lab is working
- the trust chain is valid
- the resolver successfully validates `www.example.lab`
- the project is ready for Phase 2 and later hybrid post-quantum integration
