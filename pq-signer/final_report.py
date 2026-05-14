from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def read_json(path: Path, description: str) -> dict:
    if not path.exists():
        raise RuntimeError(f"Missing {description}: {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def pass_fail(value: bool) -> str:
    return "PASS" if value else "FAIL"


def build_phase_summary(phase4: dict, phase5: dict, phase6: dict) -> dict:
    classical = phase5["classical_dnssec"]
    pq = phase5["post_quantum"]
    tamper_tests = phase6["tests"]

    return {
        "phase": 7,
        "artifact_type": "hybrid-dnssec-final-report",
        "generated_at": utc_now(),
        "overall_status": "PASS"
        if phase5["hybrid_valid"] and phase6["all_tamper_tests_detected"]
        else "FAIL",
        "architecture": {
            "classical_dnssec_path": "root -> lab. -> example.lab. -> www.example.lab.",
            "post_quantum_path": "root PQ trust anchor -> lab. PQ key -> example.lab. PQ key -> signed zone artifact",
            "hybrid_rule": "hybrid_valid = classical_dnssec_valid AND post_quantum_valid",
        },
        "classical_dnssec": {
            "status": pass_fail(phase5["classical_dnssec_valid"]),
            "query_name": classical["query_name"],
            "query_type": classical["query_type"],
            "answer": classical["answer"],
            "resolver": classical["resolver"],
            "dns_response_status": classical["status"],
            "flags": classical["flags"],
            "checks": classical["checks"],
        },
        "post_quantum": {
            "status": pass_fail(phase5["post_quantum_valid"]),
            "trust_anchor": pq["trust_anchor"],
            "trust_chain": pq["trust_chain"],
            "verified_chain": pq["verified_chain"],
            "verified_zones": pq["verified_zones"],
            "phase4_summary": {
                "pq_trust_anchor_zone_id": phase4["pq_trust_anchor_zone_id"],
                "pq_trust_chain": phase4["pq_trust_chain"],
                "verified_chain_count": len(phase4["verified_chain"]),
                "verified_zone_count": len(phase4["verified_zones"]),
            },
        },
        "hybrid_validation": {
            "status": pass_fail(phase5["hybrid_valid"]),
            "classical_dnssec_valid": phase5["classical_dnssec_valid"],
            "post_quantum_valid": phase5["post_quantum_valid"],
            "hybrid_valid": phase5["hybrid_valid"],
        },
        "tamper_demonstrations": {
            "status": pass_fail(phase6["all_tamper_tests_detected"]),
            "baseline_valid": phase6["baseline_valid"],
            "all_tamper_tests_detected": phase6["all_tamper_tests_detected"],
            "test_count": len(tamper_tests),
            "tests": tamper_tests,
        },
    }


def render_markdown(report: dict) -> str:
    classical = report["classical_dnssec"]
    pq = report["post_quantum"]
    hybrid = report["hybrid_validation"]
    tamper = report["tamper_demonstrations"]

    tamper_rows = "\n".join(
        f"| {test['name']} | {pass_fail(test['detected'])} | `{test['failure_message']}` |"
        for test in tamper["tests"]
    )
    chain = " -> ".join(pq["trust_chain"])
    flags = ", ".join(classical["flags"])

    return f"""# Hybrid Post-Quantum DNSSEC Final Report

Generated at: `{report['generated_at']}`

Overall status: **{report['overall_status']}**

## Architecture

- Classical DNSSEC path: `{report['architecture']['classical_dnssec_path']}`
- Post-quantum path: `{report['architecture']['post_quantum_path']}`
- Hybrid rule: `{report['architecture']['hybrid_rule']}`

## Classical DNSSEC Result

Status: **{classical['status']}**

- Query: `{classical['query_name']} {classical['query_type']}`
- Resolver: `{classical['resolver']}`
- DNS status: `{classical['dns_response_status']}`
- Flags: `{flags}`
- Answer: `{classical['answer']}`

## Post-Quantum Result

Status: **{pq['status']}**

- Trust anchor: `{pq['trust_anchor']}`
- Trust chain: `{chain}`
- Verified chain entries: `{len(pq['verified_chain'])}`
- Verified zone bundles: `{len(pq['verified_zones'])}`

## Hybrid Verdict

Status: **{hybrid['status']}**

```json
{json.dumps(hybrid, indent=2)}
```

## Tamper Demonstrations

Status: **{tamper['status']}**

- Baseline valid before tampering: `{tamper['baseline_valid']}`
- Tamper tests detected: `{tamper['all_tamper_tests_detected']}`
- Test count: `{tamper['test_count']}`

| Test | Result | Detection Evidence |
| --- | --- | --- |
{tamper_rows}

## Viva Explanation

This project keeps standard DNSSEC interoperability while adding a parallel post-quantum integrity layer. The classical resolver proves the DNS answer through the normal DNSSEC chain and returns authenticated data. The PQ layer signs the DNSSEC-signed zone artifacts with ML-DSA-65 and verifies a separate root-to-authoritative PQ trust chain. The final hybrid verdict is valid only when both validation paths pass. Phase 6 then proves the negative path by showing that tampered manifests, zone artifacts, signatures, and delegations are rejected.
"""


def main() -> None:
    phase4 = read_json(PQ_ROOT / "phase4.verified.json", "Phase 4 PQ verification summary")
    phase5 = read_json(PQ_ROOT / "phase5.hybrid-report.json", "Phase 5 hybrid report")
    phase6 = read_json(PQ_ROOT / "phase6.tamper-report.json", "Phase 6 tamper report")

    report = build_phase_summary(phase4, phase5, phase6)
    if report["overall_status"] != "PASS":
        raise RuntimeError("Final report cannot pass because one or more validation phases failed.")

    report_path = PQ_ROOT / "phase7.final-report.json"
    markdown_path = PQ_ROOT / "phase7.final-report.md"
    marker_path = PQ_ROOT / "phase7.report-ready"

    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    markdown_path.write_text(render_markdown(report), encoding="utf-8")
    marker_path.write_text("ready\n", encoding="utf-8")

    print("[PASS] Final hybrid report generated.", flush=True)
    print(f"[PASS] Overall status: {report['overall_status']}", flush=True)
    print("Phase 7 report artifacts written to /dnssec/pq/phase7.final-report.*", flush=True)


if __name__ == "__main__":
    main()
