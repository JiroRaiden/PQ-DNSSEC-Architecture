# Hybrid Post-Quantum DNSSEC Architecture - Presentation Content

## Timing Guide

| Slide | Title | Target time |
| --- | --- | --- |
| 1 | Hybrid Post-Quantum DNSSEC Architecture | 0:00-0:50 |
| 2 | Problem and Motivation | 0:50-1:55 |
| 3 | Objective and Scope | 1:55-2:55 |
| 4 | Classical DNSSEC Foundation | 2:55-4:00 |
| 5 | System Architecture | 4:00-5:25 |
| 6 | Post-Quantum Signing Layer | 5:25-6:30 |
| 7 | PQ Trust Chain | 6:30-7:35 |
| 8 | Hybrid Validation Logic | 7:35-8:35 |
| 9 | Implementation Phases | 8:35-9:40 |
| 10 | Validation and Results | 9:40-10:50 |
| 11 | Tamper Attack Demonstrations | 10:50-12:05 |
| 12 | Limitations and Future Work | 12:05-13:10 |
| 13 | Conclusion | 13:10-14:15 |
| 14 | Thank You | 14:15-15:00 |

## Slide 1: Hybrid Post-Quantum DNSSEC Architecture

**On-slide text**

Title, academic subtitle, presenter details, and a three-step visual: Classical DNSSEC -> PQ Sidecar -> Hybrid Acceptance.

**Diagram or visual description**

Sparse cover in the sample style, with a right-side mini trust stack.

**Speaker notes**

Open by framing the project as a hybrid research prototype. Say clearly that the work keeps normal DNSSEC standards-compatible through BIND, then adds a separate post-quantum verification layer over the DNSSEC-signed artifacts. This sets up the main honesty point of the whole presentation.

## Slide 2: Problem and Motivation

**On-slide text**

DNSSEC authenticity, quantum-era concern, and hybrid migration value. Explicitly frames the project as a migration study.

**Diagram or visual description**

DNSSEC protects authenticity today, but cryptographic migration needs a path that does not break current DNS.

**Speaker notes**

Explain why DNSSEC matters first: it prevents forged DNS answers when validation succeeds. Then move to the quantum-era concern: large quantum computers threaten classical public-key assumptions. The key motivation is not to claim a finished standard, but to study a realistic migration path where existing DNSSEC keeps working while a PQ layer is evaluated beside it.

## Slide 3: Objective and Scope

**On-slide text**

Two-column scope: proves classical validation, PQ sidecar signing, PQ trust chain, and hybrid acceptance; does not claim native standardized PQ DNSSEC in BIND.

**Diagram or visual description**

The prototype proves a hybrid validation architecture, while staying honest about what is outside scope.

**Speaker notes**

This is the honesty slide. Say that the project is deliberately scoped: BIND provides normal DNSSEC; the PQ sidecar protects exported DNSSEC-signed artifacts. That distinction makes the work more defensible, because it does not claim standard support that is not present.

## Slide 4: Classical DNSSEC Foundation

**On-slide text**

Shows root-ns -> tld-ns -> auth-ns -> resolver, the demonstrated query, and the ad flag proof.

**Diagram or visual description**

The baseline is a working BIND DNSSEC hierarchy with resolver-side validation evidence.

**Speaker notes**

Walk through the classical chain. The local root delegates to lab., lab. delegates to example.lab., and the validating resolver checks the chain. The key demo answer is www.example.lab. A returning 172.20.0.4, with the ad flag proving authenticated data.

## Slide 5: System Architecture

**On-slide text**

Architecture diagram with resolver, root-ns, tld-ns, auth-ns, shared volume, and pq-signer sidecar. Caption clarifies wire path vs artifact path.

**Diagram or visual description**

BIND handles the DNSSEC wire path; the PQ sidecar consumes signed-zone exports through a shared artifact flow.

**Speaker notes**

Use this slide slowly. The resolver and BIND name servers are the classical DNSSEC path. Separately, each authoritative service exports signed artifacts into the shared volume. The pq-signer reads those artifacts and produces PQ signatures, trust-chain checks, tamper reports, and the final report. This makes the separation between classical DNSSEC and the PQ sidecar very clear.

## Slide 6: Post-Quantum Signing Layer

**On-slide text**

Flow diagram: signed zone artifact -> SHA-256 digest -> canonical JSON manifest -> ML-DSA-65 signature -> signed manifest bundle. Includes sidecar rationale.

**Diagram or visual description**

The sidecar signs what BIND actually serves: DNSSEC-signed zone artifacts.

**Speaker notes**

Explain that the sidecar does not replace DNSSEC signatures in BIND. It waits for BIND's signed zone artifacts, hashes them, creates canonical JSON manifests, and signs those manifests using ML-DSA-65. The reason for signing the signed zone is that it is the artifact BIND actually serves.

## Slide 7: PQ Trust Chain

**On-slide text**

Trust-chain diagram: root PQ trust anchor -> lab PQ key -> example.lab PQ key -> signed zone artifact. Explains delegation binding.

**Diagram or visual description**

The PQ verifier checks parent-to-child authorization before accepting a signed zone artifact.

**Speaker notes**

Describe the chain: root PQ public key is the PQ trust anchor; it authorizes lab.'s PQ key; lab. authorizes example.lab.'s PQ key; then the example.lab key verifies the signed artifact manifest. This mirrors the parent-child idea of DNSSEC, but in the external PQ sidecar layer.

## Slide 8: Hybrid Validation Logic

**On-slide text**

Logic diagram with classical DNSSEC validation and PQ validation feeding an AND gate. Formula highlighted prominently.

**Diagram or visual description**

The final result is accepted only when classical DNSSEC and post-quantum validation both pass.

**Speaker notes**

This is the main decision rule. Say it exactly: hybrid_valid equals classical_dnssec_valid AND post_quantum_valid. The AND is important because the design does not accept data just because one path passed. A DNSSEC pass with a broken PQ artifact fails, and a PQ pass with broken DNSSEC also fails.

## Slide 9: Implementation Phases

**On-slide text**

Two-row roadmap of Phases 1-8 with a progression line from DNSSEC baseline to final documentation.

**Diagram or visual description**

The work was developed as a staged system, with each phase adding one validation layer or evidence artifact.

**Speaker notes**

Present this as an implementation roadmap, not a to-do list. Each phase adds a specific layer: first a working classical chain, then validation, then PQ signatures, then PQ trust, then the hybrid verdict, then negative tamper tests, and finally reports and viva documentation.

## Slide 10: Validation and Results

**On-slide text**

Validation evidence: authenticated DNSSEC, valid PQ chain, hybrid verdict success, final JSON/Markdown reports. Includes terminal-style screenshot slots.

**Diagram or visual description**

The project records both successful validation and report generation evidence.

**Speaker notes**

This slide is where you show evidence. The left side is the claim summary; the right side has terminal-style slots where screenshots can be inserted later. If you have only one screenshot, use the resolver dig output or the Phase 7 final report validation because those are the most convincing.

## Slide 11: Tamper Attack Demonstrations

**On-slide text**

Six tamper cases in a matrix: manifest digest, signed-zone artifact, manifest signature, delegation payload, delegation signature, and parent relationship. All are detected.

**Diagram or visual description**

The negative tests prove the verifier rejects modified artifacts, signatures, and delegations.

**Speaker notes**

Stress that this is not just a happy-path demo. The tamper suite modifies copied data and expects verification to fail. Walk through one artifact attack and one delegation attack, then summarize that all six categories are detected.

## Slide 12: Limitations and Future Work

**On-slide text**

Honest limitations and future work: no native PQ DNSSEC in BIND, not production, no registrar workflow, future DNS publication and standardized integration.

**Diagram or visual description**

A defensible prototype is clear about its boundaries and the path beyond the lab.

**Speaker notes**

This slide should sound mature, not apologetic. Say that the lab does not pretend to be a production standardized deployment. The value is that it demonstrates an architecture and validation evidence that could inform future standardization or publication experiments.

## Slide 13: Conclusion

**On-slide text**

Four contribution points: classical base, PQ artifact assurance, PQ trust chain, and evidence-driven hybrid verdict.

**Diagram or visual description**

The project demonstrates a practical hybrid migration path without overclaiming standard support.

**Speaker notes**

Close by summarizing the contribution in four points. The important phrase is practical hybrid migration path: current DNSSEC remains functional, and PQ assurance is added in parallel. End by saying the project is valuable because it includes both positive validation and negative tamper evidence.

## Slide 14: Thank You

**On-slide text**

Thank You, Questions and discussion, presenter and project metadata.

**Diagram or visual description**

Centered closing slide matching the sample PPT style.

**Speaker notes**

Use this slide to invite questions. If asked about the strongest defense of the project, point to the honest architecture split and the fact that both positive validation and negative tamper tests are shown.

## Screenshot Suggestions

- Slide 10 left terminal slot: insert the resolver `dig @127.0.0.1 www.example.lab A +dnssec` output showing `status: NOERROR`, the `ad` flag, and `172.20.0.4`.
- Slide 10 right terminal slot: insert `validate-phase-7.ps1` output showing `All Phase 7 final report checks passed.`.
- If you want one extra evidence screenshot during Q&A, use the Phase 6 tamper report output showing all tamper demonstrations detected.
