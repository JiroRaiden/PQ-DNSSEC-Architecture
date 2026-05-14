#!/usr/bin/env bash
set -euo pipefail

DNSSEC_SHARE="/dnssec"
ROOT_KEY="$DNSSEC_SHARE/root.key"
ROOT_READY="$DNSSEC_SHARE/root.ready"
NAMED_CONF="/etc/bind/named.conf"

until [ -s "$ROOT_KEY" ] && [ -f "$ROOT_READY" ]; do
    printf 'Waiting for signed root zone and trust anchor\n'
    sleep 1
done

ROOT_DNSKEY="$(
    awk '
        $0 !~ /^;/ {
            for (i = 1; i <= NF; i++) {
                if ($i == "DNSKEY" && $(i + 1) == "257") {
                    for (j = i + 4; j <= NF; j++) {
                        if ($j ~ /^;/) {
                            break
                        }
                        printf "%s", $j
                    }
                    print ""
                    exit
                }
            }
        }
    ' "$ROOT_KEY"
)"

if [ -z "$ROOT_DNSKEY" ]; then
    printf 'Could not extract root KSK from %s\n' "$ROOT_KEY" >&2
    exit 1
fi

cat > "$NAMED_CONF" <<EOF
options {
    directory "/var/cache/bind";
    recursion yes;
    allow-recursion { any; };
    allow-query { any; };
    listen-on { 172.20.0.5; 127.0.0.1; };
    listen-on-v6 { none; };
    dnssec-validation yes;
};

trust-anchors {
    "." static-key 257 3 13 "$ROOT_DNSKEY";
};

zone "." {
    type hint;
    file "/etc/bind/root.hints";
};
EOF

exec named -g -c "$NAMED_CONF"
