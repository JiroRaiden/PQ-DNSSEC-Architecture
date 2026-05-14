from __future__ import annotations

import base64
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import oqs


DNSSEC_SHARE = Path("/dnssec")
PQ_ROOT = DNSSEC_SHARE / "pq"
ALGORITHM = "ML-DSA-65"

ZONE_CONFIGS = [
    {
        "zone_id": "root",
        "zone_name": ".",
        "parent_zone_id": None,
        "ready_marker": DNSSEC_SHARE / "root.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "root.zone.signed",
    },
    {
        "zone_id": "lab",
        "zone_name": "lab.",
        "parent_zone_id": "root",
        "ready_marker": DNSSEC_SHARE / "lab.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "lab.zone.signed",
    },
    {
        "zone_id": "example.lab",
        "zone_name": "example.lab.",
        "parent_zone_id": "lab",
        "ready_marker": DNSSEC_SHARE / "example.lab.ready",
        "signed_zone": DNSSEC_SHARE / "zones" / "example.lab.zone.signed",
    },
]

ZONE_BY_ID = {zone["zone_id"]: zone for zone in ZONE_CONFIGS}


def wait_for_path(path: Path, description: str) -> None:
    while not path.exists():
        print(f"Waiting for {description} at {path}", flush=True)
        time.sleep(1)


def zone_relative_path(path: Path) -> str:
    return str(path.relative_to(DNSSEC_SHARE)).replace("\\", "/")


def ensure_keypair(zone_id: str) -> tuple[bytes, bytes]:
    key_dir = PQ_ROOT / "keys" / zone_id
    public_key_path = key_dir / "public.key"
    secret_key_path = key_dir / "secret.key"

    key_dir.mkdir(parents=True, exist_ok=True)

    if public_key_path.exists() and secret_key_path.exists():
        return public_key_path.read_bytes(), secret_key_path.read_bytes()

    with oqs.Signature(ALGORITHM) as signer:
        public_key = signer.generate_keypair()
        secret_key = signer.export_secret_key()

    public_key_path.write_bytes(public_key)
    secret_key_path.write_bytes(secret_key)
    return public_key, secret_key


def canonical_json_bytes(data: dict) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":")).encode("utf-8")


def get_library_versions() -> dict[str, str]:
    return {
        "liboqs_version": oqs.oqs_version() if hasattr(oqs, "oqs_version") else "unknown",
        "liboqs_python_version": oqs.oqs_python_version() if hasattr(oqs, "oqs_python_version") else "unknown",
    }


def build_parent_delegation(zone: dict, public_key: bytes) -> dict | None:
    parent_zone_id = zone["parent_zone_id"]
    if parent_zone_id is None:
        return None

    parent_zone = ZONE_BY_ID[parent_zone_id]
    parent_public_key, parent_secret_key = ensure_keypair(parent_zone_id)
    issued_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    payload = {
        "artifact_type": "pq-zone-delegation",
        "artifact_version": 1,
        "child_public_key_sha256": hashlib.sha256(public_key).hexdigest(),
        "child_zone_id": zone["zone_id"],
        "child_zone_name": zone["zone_name"],
        "issued_at": issued_at,
        "parent_public_key_sha256": hashlib.sha256(parent_public_key).hexdigest(),
        "parent_zone_id": parent_zone_id,
        "parent_zone_name": parent_zone["zone_name"],
        "pq_signature_algorithm": ALGORITHM,
    }

    with oqs.Signature(ALGORITHM, parent_secret_key) as signer:
        signature = signer.sign(canonical_json_bytes(payload))

    return {
        "payload": payload,
        "signature_base64": base64.b64encode(signature).decode("ascii"),
    }


def sign_zone(zone: dict, library_versions: dict[str, str]) -> dict:
    zone_id = zone["zone_id"]
    signed_zone = zone["signed_zone"]
    public_key, secret_key = ensure_keypair(zone_id)

    zone_bytes = signed_zone.read_bytes()
    zone_sha256 = hashlib.sha256(zone_bytes).hexdigest()

    manifest = {
        "artifact_type": "pq-zone-manifest",
        "artifact_version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "hash_algorithm": "sha256",
        "parent_zone_id": zone["parent_zone_id"],
        "pq_parent_delegation": build_parent_delegation(zone, public_key),
        "pq_signature_algorithm": ALGORITHM,
        "public_key_sha256": hashlib.sha256(public_key).hexdigest(),
        "signed_zone_path": zone_relative_path(signed_zone),
        "zone_id": zone_id,
        "zone_name": zone["zone_name"],
        "zone_sha256": zone_sha256,
        **library_versions,
    }
    manifest_bytes = canonical_json_bytes(manifest)

    with oqs.Signature(ALGORITHM, secret_key) as signer:
        signature = signer.sign(manifest_bytes)

    with oqs.Signature(ALGORITHM) as verifier:
        is_valid = verifier.verify(manifest_bytes, signature, public_key)
    if not is_valid:
        raise RuntimeError(f"PQ signature verification failed for zone {zone_id}")

    manifests_dir = PQ_ROOT / "manifests"
    bundles_dir = PQ_ROOT / "bundles"
    public_dir = PQ_ROOT / "public"
    signatures_dir = PQ_ROOT / "signatures"
    state_dir = PQ_ROOT / "state"

    for directory in (manifests_dir, bundles_dir, public_dir, signatures_dir, state_dir):
        directory.mkdir(parents=True, exist_ok=True)

    manifest_path = manifests_dir / f"{zone_id}.manifest.json"
    public_key_path = public_dir / f"{zone_id}.public.b64"
    signature_path = signatures_dir / f"{zone_id}.signature.b64"
    bundle_path = bundles_dir / f"{zone_id}.bundle.json"
    state_path = state_dir / f"{zone_id}.status.json"

    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    public_key_path.write_text(base64.b64encode(public_key).decode("ascii"), encoding="utf-8")
    signature_path.write_text(base64.b64encode(signature).decode("ascii"), encoding="utf-8")

    bundle = {
        "manifest": manifest,
        "public_key_base64": base64.b64encode(public_key).decode("ascii"),
        "signature_base64": base64.b64encode(signature).decode("ascii"),
    }
    bundle_path.write_text(json.dumps(bundle, indent=2), encoding="utf-8")

    status = {
        "verified": True,
        "parent_zone_id": zone["parent_zone_id"],
        "pq_chain_role": "trust-anchor" if zone["parent_zone_id"] is None else "delegated-child",
        "zone_id": zone_id,
        "zone_name": zone["zone_name"],
        "pq_signature_algorithm": ALGORITHM,
        "bundle_path": zone_relative_path(bundle_path),
        "manifest_path": zone_relative_path(manifest_path),
        "public_key_path": zone_relative_path(public_key_path),
        "signature_path": zone_relative_path(signature_path),
        "signed_zone_path": zone_relative_path(signed_zone),
        "zone_sha256": zone_sha256,
    }
    state_path.write_text(json.dumps(status, indent=2), encoding="utf-8")

    print(f"Generated PQ manifest for {zone['zone_name']} using {ALGORITHM}", flush=True)
    return status


def main() -> None:
    library_versions = get_library_versions()
    print(f"liboqs version: {library_versions['liboqs_version']}", flush=True)
    print(f"liboqs-python version: {library_versions['liboqs_python_version']}", flush=True)

    if hasattr(oqs, "get_enabled_sig_mechanisms") and ALGORITHM not in oqs.get_enabled_sig_mechanisms():
        raise RuntimeError(f"{ALGORITHM} is not enabled in liboqs")

    PQ_ROOT.mkdir(parents=True, exist_ok=True)

    statuses = []
    for zone in ZONE_CONFIGS:
        wait_for_path(zone["ready_marker"], f"ready marker for {zone['zone_name']}")
        wait_for_path(zone["signed_zone"], f"signed zone export for {zone['zone_name']}")
        statuses.append(sign_zone(zone, library_versions))

    summary = {
        "phase": 4,
        "artifact_type": "pq-phase-summary",
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "hybrid_architecture_stage": "pq-trust-chain",
        "pq_signature_algorithm": ALGORITHM,
        "pq_trust_anchor_zone_id": "root",
        "pq_trust_chain": ["root", "lab", "example.lab"],
        **library_versions,
        "zones": statuses,
    }
    (PQ_ROOT / "phase4.summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase4.ready").write_text("ready\n", encoding="utf-8")
    (PQ_ROOT / "phase3.summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    (PQ_ROOT / "phase3.ready").write_text("ready\n", encoding="utf-8")
    print("Phase 4 PQ trust-chain artifacts generated successfully.", flush=True)


if __name__ == "__main__":
    main()
