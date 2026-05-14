from __future__ import annotations

import json
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"
RESOLVER_IP = "172.20.0.5"
QUERY_NAME = "www.example.lab."
QUERY_TYPE = "A"
EXPECTED_A = "172.20.0.4"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def run_command(command: list[str], retries: int = 1, delay_seconds: int = 1) -> str:
    last_error = ""
    for attempt in range(1, retries + 1):
        result = subprocess.run(command, check=False, capture_output=True, text=True)
        output = (result.stdout + result.stderr).strip()
        if result.returncode == 0:
            return output

        last_error = output
        if attempt < retries:
            print(f"Waiting for command to succeed: {' '.join(command)}", flush=True)
            time.sleep(delay_seconds)

    raise RuntimeError(f"Command failed after {retries} attempt(s): {' '.join(command)}\n{last_error}")


def validate_classical_dnssec() -> dict:
    dig_output = run_command(
        ["dig", f"@{RESOLVER_IP}", QUERY_NAME, QUERY_TYPE, "+dnssec"],
        retries=30,
        delay_seconds=2,
    )

    status_match = re.search(r"status:\s+([A-Z]+)", dig_output)
    flags_match = re.search(r"flags:\s+([^;]+);", dig_output)
    answer_match = re.search(
        rf"(?m)^{re.escape(QUERY_NAME)}\s+\d+\s+IN\s+{QUERY_TYPE}\s+(\S+)\s*$",
        dig_output,
    )
    rrsig_match = re.search(rf"(?m)^{re.escape(QUERY_NAME)}\s+\d+\s+IN\s+RRSIG\s+{QUERY_TYPE}\s+", dig_output)

    status = status_match.group(1) if status_match else None
    flags = flags_match.group(1).split() if flags_match else []
    answer_value = answer_match.group(1) if answer_match else None

    checks = {
        "status_noerror": status == "NOERROR",
        "ad_flag_present": "ad" in flags,
        "expected_answer_present": answer_value == EXPECTED_A,
        "rrsig_present": rrsig_match is not None,
    }
    classical_valid = all(checks.values())

    if not classical_valid:
        failed = [name for name, passed in checks.items() if not passed]
        raise RuntimeError(f"Classical DNSSEC validation failed: {', '.join(failed)}")

    return {
        "valid": True,
        "resolver": RESOLVER_IP,
        "query_name": QUERY_NAME,
        "query_type": QUERY_TYPE,
        "status": status,
        "flags": flags,
        "answer": answer_value,
        "checks": checks,
    }


def validate_pq_chain() -> dict:
    verification_output = run_command(["python", "/app/verify_manifests.py"])
    summary_path = PQ_ROOT / "phase4.verified.json"
    if not summary_path.exists():
        raise RuntimeError("Phase 4 PQ verification summary was not written.")

    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    expected_chain = ["root", "lab", "example.lab"]
    checks = {
        "phase4_summary_present": True,
        "trust_anchor_is_root": summary.get("pq_trust_anchor_zone_id") == "root",
        "expected_chain_present": summary.get("pq_trust_chain") == expected_chain,
        "all_chain_entries_verified": len(summary.get("verified_chain", [])) == len(expected_chain),
        "all_zone_bundles_verified": len(summary.get("verified_zones", [])) >= len(expected_chain),
    }
    pq_valid = all(checks.values())

    if not pq_valid:
        failed = [name for name, passed in checks.items() if not passed]
        raise RuntimeError(f"PQ trust-chain validation failed: {', '.join(failed)}")

    return {
        "valid": True,
        "checks": checks,
        "trust_anchor": summary["pq_trust_anchor_zone_id"],
        "trust_chain": summary["pq_trust_chain"],
        "verified_chain": summary["verified_chain"],
        "verified_zones": summary["verified_zones"],
        "verification_output": verification_output,
    }


def main() -> None:
    classical = validate_classical_dnssec()
    print(f"[PASS] Classical DNSSEC validated for {QUERY_NAME}", flush=True)

    pq = validate_pq_chain()
    print("[PASS] Post-quantum trust chain validated.", flush=True)

    report = {
        "phase": 5,
        "artifact_type": "hybrid-validation-report",
        "validated_at": utc_now(),
        "classical_dnssec_valid": classical["valid"],
        "post_quantum_valid": pq["valid"],
        "hybrid_valid": classical["valid"] and pq["valid"],
        "classical_dnssec": classical,
        "post_quantum": pq,
    }

    PQ_ROOT.mkdir(parents=True, exist_ok=True)
    (PQ_ROOT / "phase5.hybrid-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase5.hybrid-valid").write_text("valid\n", encoding="utf-8")

    print("[PASS] Hybrid DNSSEC + PQ verdict is valid.", flush=True)
    print("Phase 5 hybrid validation report written to /dnssec/pq/phase5.hybrid-report.json", flush=True)


if __name__ == "__main__":
    main()
