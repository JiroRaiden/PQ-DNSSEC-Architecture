#!/usr/bin/env sh
set -eu

python /app/pq_signer.py
python /app/verify_manifests.py
python /app/hybrid_verifier.py
python /app/tamper_tests.py
python /app/final_report.py
exec tail -f /dev/null
