from __future__ import annotations

import base64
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


def verify_bundle(bundle_path: Path) -> dict:
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    manifest = bundle["manifest"]
    public_key = base64.b64decode(bundle["public_key_base64"])
    signature = base64.b64decode(bundle["signature_base64"])
    algorithm = manifest["pq_signature_algorithm"]

    manifest_bytes = canonical_json_bytes(manifest)
    with oqs.Signature(algorithm) as verifier:
        is_valid = verifier.verify(manifest_bytes, signature, public_key)
    if not is_valid:
        raise RuntimeError(f"Signature verification failed for {bundle_path.name}")

    signed_zone_path = DNSSEC_SHARE / Path(manifest["signed_zone_path"])
    zone_sha256 = hashlib.sha256(signed_zone_path.read_bytes()).hexdigest()
    if zone_sha256 != manifest["zone_sha256"]:
        raise RuntimeError(
            f"Hash mismatch for {manifest['zone_name']}: expected {manifest['zone_sha256']} got {zone_sha256}"
        )

    public_key_sha256 = hashlib.sha256(public_key).hexdigest()
    if manifest.get("public_key_sha256") != public_key_sha256:
        raise RuntimeError(f"Public key hash mismatch for {manifest['zone_name']}")

    return {
        "algorithm": algorithm,
        "bundle_path": bundle_path.name,
        "manifest": manifest,
        "public_key": public_key,
        "public_key_sha256": public_key_sha256,
    }


def verify_parent_delegation(child: dict, parent: dict) -> None:
    child_manifest = child["manifest"]
    parent_manifest = parent["manifest"]
    delegation = child_manifest.get("pq_parent_delegation")
    if not delegation:
        raise RuntimeError(f"{child_manifest['zone_name']} does not include a PQ parent delegation")

    payload = delegation["payload"]
    expected_values = {
        "child_public_key_sha256": child["public_key_sha256"],
        "child_zone_id": child_manifest["zone_id"],
        "child_zone_name": child_manifest["zone_name"],
        "parent_public_key_sha256": parent["public_key_sha256"],
        "parent_zone_id": parent_manifest["zone_id"],
        "parent_zone_name": parent_manifest["zone_name"],
        "pq_signature_algorithm": child_manifest["pq_signature_algorithm"],
    }
    for key, expected_value in expected_values.items():
        if payload.get(key) != expected_value:
            raise RuntimeError(
                f"Delegation mismatch for {child_manifest['zone_name']}: {key} expected {expected_value} got {payload.get(key)}"
            )

    signature = base64.b64decode(delegation["signature_base64"])
    with oqs.Signature(payload["pq_signature_algorithm"]) as verifier:
        is_valid = verifier.verify(canonical_json_bytes(payload), signature, parent["public_key"])
    if not is_valid:
        raise RuntimeError(f"Parent delegation signature failed for {child_manifest['zone_name']}")


def verify_pq_chain(verified_by_zone: dict[str, dict]) -> list[dict]:
    missing_zones = [zone_id for zone_id in EXPECTED_CHAIN if zone_id not in verified_by_zone]
    if missing_zones:
        raise RuntimeError(f"Missing PQ bundles for chain zones: {', '.join(missing_zones)}")

    chain_results = []
    for zone_id in EXPECTED_CHAIN:
        zone = verified_by_zone[zone_id]
        manifest = zone["manifest"]
        expected_parent = EXPECTED_PARENTS[zone_id]
        if manifest.get("parent_zone_id") != expected_parent:
            raise RuntimeError(
                f"Unexpected parent for {manifest['zone_name']}: expected {expected_parent} got {manifest.get('parent_zone_id')}"
            )

        if expected_parent is None:
            if manifest.get("pq_parent_delegation") is not None:
                raise RuntimeError("Root PQ trust anchor must not include a parent delegation")
            chain_results.append(
                {
                    "zone_id": zone_id,
                    "zone_name": manifest["zone_name"],
                    "parent_zone_id": None,
                    "chain_role": "trust-anchor",
                }
            )
            print(f"[PASS] {manifest['zone_name']} accepted as PQ trust anchor", flush=True)
            continue

        verify_parent_delegation(zone, verified_by_zone[expected_parent])
        chain_results.append(
            {
                "zone_id": zone_id,
                "zone_name": manifest["zone_name"],
                "parent_zone_id": expected_parent,
                "chain_role": "delegated-child",
            }
        )
        print(f"[PASS] {manifest['zone_name']} PQ delegation verified from {expected_parent}", flush=True)

    return chain_results


def main() -> None:
    ready_marker = PQ_ROOT / "phase3.ready"
    if not ready_marker.exists():
        raise RuntimeError("Phase 3 ready marker does not exist.")

    bundle_paths = sorted((PQ_ROOT / "bundles").glob("*.bundle.json"))
    if not bundle_paths:
        raise RuntimeError("No PQ bundles were found.")

    verified_zones = []
    verified_by_zone = {}
    for bundle_path in bundle_paths:
        verified_bundle = verify_bundle(bundle_path)
        manifest = verified_bundle["manifest"]
        zone_id = manifest["zone_id"]
        verified_by_zone[zone_id] = verified_bundle
        verified_zones.append(
            {
                "bundle_path": bundle_path.name,
                "parent_zone_id": manifest.get("parent_zone_id"),
                "zone_id": zone_id,
                "zone_name": manifest["zone_name"],
                "pq_signature_algorithm": verified_bundle["algorithm"],
            }
        )
        print(f"[PASS] {manifest['zone_name']} bundle verified with {verified_bundle['algorithm']}", flush=True)

    chain_results = verify_pq_chain(verified_by_zone)

    verification_summary = {
        "phase": 4,
        "artifact_type": "pq-phase-verification-summary",
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "pq_trust_anchor_zone_id": "root",
        "pq_trust_chain": EXPECTED_CHAIN,
        "verified_chain": chain_results,
        "verified_zones": verified_zones,
    }
    (PQ_ROOT / "phase4.verified.json").write_text(json.dumps(verification_summary, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase4.verified").write_text("verified\n", encoding="utf-8")
    (PQ_ROOT / "phase3.verified.json").write_text(json.dumps(verification_summary, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase3.verified").write_text("verified\n", encoding="utf-8")
    print("All Phase 4 PQ manifests and delegations verified.", flush=True)


if __name__ == "__main__":
    main()
