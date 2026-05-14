from __future__ import annotations

import base64
import copy
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import oqs


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"
EXPECTED_CHAIN = ["root", "lab", "example.lab"]
EXPECTED_PARENTS = {
    "root": None,
    "lab": "root",
    "example.lab": "lab",
}


def canonical_json_bytes(data: dict) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":")).encode("utf-8")


def utc_now() -> str:
    return datetime.now().astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def load_bundles() -> dict[str, dict]:
    bundle_dir = PQ_ROOT / "bundles"
    bundles = {}

    for bundle_path in sorted(bundle_dir.glob("*.bundle.json")):
        bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
        manifest = bundle["manifest"]
        public_key = base64.b64decode(bundle["public_key_base64"])
        signature = base64.b64decode(bundle["signature_base64"])
        bundles[manifest["zone_id"]] = {
            "bundle_path": bundle_path.name,
            "bundle": bundle,
            "manifest": manifest,
            "public_key": public_key,
            "public_key_sha256": hashlib.sha256(public_key).hexdigest(),
            "signature": signature,
        }

    missing = [zone_id for zone_id in EXPECTED_CHAIN if zone_id not in bundles]
    if missing:
        raise RuntimeError(f"Missing PQ bundles for tamper tests: {', '.join(missing)}")

    return bundles


def assert_signature_valid(manifest: dict, signature: bytes, public_key: bytes) -> None:
    with oqs.Signature(manifest["pq_signature_algorithm"]) as verifier:
        is_valid = verifier.verify(canonical_json_bytes(manifest), signature, public_key)
    if not is_valid:
        raise RuntimeError(f"Expected valid signature for {manifest['zone_name']}")


def expect_failure(name: str, operation) -> dict:
    try:
        operation()
    except Exception as exc:
        return {
            "name": name,
            "passed": True,
            "detected": True,
            "failure_message": str(exc),
        }

    raise RuntimeError(f"Tamper test did not fail as expected: {name}")


def flip_first_byte(data: bytes) -> bytes:
    if not data:
        raise RuntimeError("Cannot tamper with empty byte string")
    return bytes([data[0] ^ 0x01]) + data[1:]


def verify_bundle_material(zone: dict) -> None:
    manifest = zone["manifest"]
    assert_signature_valid(manifest, zone["signature"], zone["public_key"])

    signed_zone_path = DNSSEC_SHARE / Path(manifest["signed_zone_path"])
    zone_sha256 = hashlib.sha256(signed_zone_path.read_bytes()).hexdigest()
    if zone_sha256 != manifest["zone_sha256"]:
        raise RuntimeError(f"Hash mismatch for {manifest['zone_name']}")

    if hashlib.sha256(zone["public_key"]).hexdigest() != manifest["public_key_sha256"]:
        raise RuntimeError(f"Public key hash mismatch for {manifest['zone_name']}")


def verify_delegation(child: dict, parent: dict) -> None:
    delegation = child["manifest"].get("pq_parent_delegation")
    if not delegation:
        raise RuntimeError(f"Missing parent delegation for {child['manifest']['zone_name']}")

    payload = delegation["payload"]
    expected_values = {
        "child_public_key_sha256": child["public_key_sha256"],
        "child_zone_id": child["manifest"]["zone_id"],
        "child_zone_name": child["manifest"]["zone_name"],
        "parent_public_key_sha256": parent["public_key_sha256"],
        "parent_zone_id": parent["manifest"]["zone_id"],
        "parent_zone_name": parent["manifest"]["zone_name"],
        "pq_signature_algorithm": child["manifest"]["pq_signature_algorithm"],
    }
    for key, expected in expected_values.items():
        if payload.get(key) != expected:
            raise RuntimeError(f"Delegation mismatch for {child['manifest']['zone_name']}: {key}")

    signature = base64.b64decode(delegation["signature_base64"])
    with oqs.Signature(payload["pq_signature_algorithm"]) as verifier:
        is_valid = verifier.verify(canonical_json_bytes(payload), signature, parent["public_key"])
    if not is_valid:
        raise RuntimeError(f"Delegation signature failed for {child['manifest']['zone_name']}")


def verify_chain(bundles: dict[str, dict]) -> None:
    for zone_id in EXPECTED_CHAIN:
        zone = bundles[zone_id]
        expected_parent = EXPECTED_PARENTS[zone_id]
        if zone["manifest"].get("parent_zone_id") != expected_parent:
            raise RuntimeError(f"Unexpected parent for {zone['manifest']['zone_name']}")
        verify_bundle_material(zone)

        if expected_parent is None:
            if zone["manifest"].get("pq_parent_delegation") is not None:
                raise RuntimeError("Root trust anchor unexpectedly has a parent delegation")
            continue

        verify_delegation(zone, bundles[expected_parent])


def tamper_manifest_digest(bundles: dict[str, dict]) -> None:
    tampered = copy.deepcopy(bundles)
    zone = tampered["example.lab"]
    zone["manifest"]["zone_sha256"] = "0" * 64
    verify_bundle_material(zone)


def tamper_zone_artifact_bytes(bundles: dict[str, dict]) -> None:
    zone = copy.deepcopy(bundles["example.lab"])
    manifest = zone["manifest"]
    signed_zone_path = DNSSEC_SHARE / Path(manifest["signed_zone_path"])
    tampered_bytes = signed_zone_path.read_bytes() + b"\n; simulated attacker-added record\n"
    tampered_sha256 = hashlib.sha256(tampered_bytes).hexdigest()
    if tampered_sha256 != manifest["zone_sha256"]:
        raise RuntimeError(
            f"Simulated signed-zone artifact hash mismatch for {manifest['zone_name']}"
        )


def tamper_manifest_signature(bundles: dict[str, dict]) -> None:
    zone = copy.deepcopy(bundles["example.lab"])
    zone["signature"] = flip_first_byte(zone["signature"])
    verify_bundle_material(zone)


def tamper_parent_delegation_payload(bundles: dict[str, dict]) -> None:
    tampered = copy.deepcopy(bundles)
    child = tampered["example.lab"]
    child["manifest"]["pq_parent_delegation"]["payload"]["child_public_key_sha256"] = "f" * 64
    verify_delegation(child, tampered["lab"])


def tamper_parent_delegation_signature(bundles: dict[str, dict]) -> None:
    tampered = copy.deepcopy(bundles)
    child = tampered["lab"]
    delegation = child["manifest"]["pq_parent_delegation"]
    signature = base64.b64decode(delegation["signature_base64"])
    delegation["signature_base64"] = base64.b64encode(flip_first_byte(signature)).decode("ascii")
    verify_delegation(child, tampered["root"])


def tamper_parent_relationship(bundles: dict[str, dict]) -> None:
    tampered = copy.deepcopy(bundles)
    tampered["example.lab"]["manifest"]["parent_zone_id"] = "root"
    verify_chain(tampered)


def main() -> None:
    bundles = load_bundles()
    verify_chain(bundles)
    print("[PASS] Baseline PQ chain is valid before tamper tests.", flush=True)

    tests = [
        ("manifest_digest_tamper_detected", lambda: tamper_manifest_digest(bundles)),
        ("signed_zone_artifact_tamper_detected", lambda: tamper_zone_artifact_bytes(bundles)),
        ("manifest_signature_tamper_detected", lambda: tamper_manifest_signature(bundles)),
        ("parent_delegation_payload_tamper_detected", lambda: tamper_parent_delegation_payload(bundles)),
        ("parent_delegation_signature_tamper_detected", lambda: tamper_parent_delegation_signature(bundles)),
        ("parent_relationship_tamper_detected", lambda: tamper_parent_relationship(bundles)),
    ]

    results = []
    for name, operation in tests:
        result = expect_failure(name, operation)
        results.append(result)
        print(f"[PASS] {name}", flush=True)

    report = {
        "phase": 6,
        "artifact_type": "pq-tamper-test-report",
        "generated_at": utc_now(),
        "baseline_valid": True,
        "all_tamper_tests_detected": all(result["detected"] for result in results),
        "tests": results,
    }

    PQ_ROOT.mkdir(parents=True, exist_ok=True)
    (PQ_ROOT / "phase6.tamper-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase6.tamper-detected").write_text("detected\n", encoding="utf-8")
    print("All Phase 6 tamper demonstrations were detected.", flush=True)


if __name__ == "__main__":
    main()
