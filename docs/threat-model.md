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
