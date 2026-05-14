#!/usr/bin/env bash
set -euo pipefail

ZONE="lab."
ZONE_FILE="/etc/bind/zones/lab.zone"
WORK_ZONE="/var/cache/bind/lab.zone"
SIGNED_ZONE="/var/cache/bind/lab.zone.signed"
DNSSEC_SHARE="/dnssec"
KEY_DIR="$DNSSEC_SHARE/keys/lab"
SHARED_ZONE_DIR="$DNSSEC_SHARE/zones"

mkdir -p "$KEY_DIR" "$DNSSEC_SHARE" "$SHARED_ZONE_DIR"
rm -f "$DNSSEC_SHARE/lab.ready"

find_zone_key() {
    local flags="$1"

    for key_file in "$KEY_DIR"/K*.key; do
        [ -e "$key_file" ] || continue

        if awk -v flags="$flags" '
            $0 !~ /^;/ {
                for (i = 1; i <= NF; i++) {
                    if ($i == "DNSKEY" && $(i + 1) == flags) {
                        found = 1
                    }
                }
            }
            END { exit found ? 0 : 1 }
        ' "$key_file"; then
            printf '%s\n' "${key_file%.key}"
            return 0
        fi
    done

    return 1
}

ensure_zone_key() {
    local flags="$1"
    local role="$2"
    local key

    key="$(find_zone_key "$flags" || true)"
    if [ -n "$key" ]; then
        printf '%s\n' "$key"
        return 0
    fi

    if [ "$role" = "ksk" ]; then
        key="$(cd "$KEY_DIR" && dnssec-keygen -a ECDSAP256SHA256 -f KSK -n ZONE "$ZONE")"
    else
        key="$(cd "$KEY_DIR" && dnssec-keygen -a ECDSAP256SHA256 -n ZONE "$ZONE")"
    fi

    printf '%s\n' "$KEY_DIR/$key"
}

wait_for_file() {
    local file="$1"
    local description="$2"

    until [ -f "$file" ]; do
        printf 'Waiting for %s at %s\n' "$description" "$file"
        sleep 1
    done
}

KSK="$(ensure_zone_key 257 ksk)"
ensure_zone_key 256 zsk >/dev/null

dnssec-dsfromkey -2 "$KSK.key" > "$DNSSEC_SHARE/lab.ds"

wait_for_file "$DNSSEC_SHARE/example.lab.ready" "signed example.lab zone"

cp "$ZONE_FILE" "$WORK_ZONE"
printf '\n' >> "$WORK_ZONE"
cat "$DNSSEC_SHARE/example.lab.ds" >> "$WORK_ZONE"
dnssec-signzone -S -K "$KEY_DIR" -o "$ZONE" -N increment -f "$SIGNED_ZONE" "$WORK_ZONE"
cp "$SIGNED_ZONE" "$SHARED_ZONE_DIR/lab.zone.signed"

touch "$DNSSEC_SHARE/lab.ready"

exec named -g -c /etc/bind/named.conf
