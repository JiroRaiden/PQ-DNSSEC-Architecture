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
