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
