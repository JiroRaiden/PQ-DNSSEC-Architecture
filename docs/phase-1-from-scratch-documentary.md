# Phase 1 From-Scratch Documentary

## Why this file exists

This file is a build diary for Phase 1 only.

The goal is not just to explain Phase 1 at a high level. The goal is to let you rebuild Phase 1 from scratch by following the steps in order, using the exact code and commands that were needed.

## Important note before you start

The current repository is now beyond Phase 1. It already contains later work such as `pq-signer`.

So in this document, I am writing the Phase 1 version of the files and the Phase 1 workflow only.

One important example of this: the current `root-ns`, `tld-ns`, and `auth-ns` scripts in the repo already contain signed-zone export logic using `/dnssec/zones/`. That export behavior was added in Phase 3. It does not hurt Phase 1 if it is present, but it was not part of the original Phase 1 requirement.

Phase 1 stops at these four services:

- `root-ns`
- `tld-ns`
- `auth-ns`
- `resolver`

There is no `pq-signer` yet in Phase 1.

## Phase 1 target

By the end of Phase 1, the lab must do all of this:

- start a DNS hierarchy with Docker
- sign the zones with classical DNSSEC
- create a full trust chain from root to TLD to authoritative zone
- start a validating resolver
- return `www.example.lab` with DNSSEC validation and the `ad` flag

## Step 1: Create the project folders

Start from an empty project directory and create these folders:

```powershell
mkdir root-ns
mkdir root-ns\etc
mkdir root-ns\zones

mkdir tld-ns
mkdir tld-ns\etc
mkdir tld-ns\zones

mkdir auth-ns
mkdir auth-ns\etc
mkdir auth-ns\zones

mkdir resolver
mkdir docs
```

At the end of this step, the important tree is:

```text
dnssec-lab/
  root-ns/
    etc/
    zones/
  tld-ns/
    etc/
    zones/
  auth-ns/
    etc/
    zones/
  resolver/
  docs/
```

## Step 2: Write the Phase 1 `docker-compose.yml`

Create [docker-compose.yml](D:/dnssec-lab/docker-compose.yml) with the Phase 1 version below:

```yaml
networks:
  dns-net:
    driver: bridge
    ipam:
      config:
        - subnet: 172.20.0.0/24

volumes:
  dnssec-data:

services:

  root-ns:
    build: ./root-ns
    container_name: root-ns
    hostname: root-ns
    networks:
      dns-net:
        ipv4_address: 172.20.0.2
    volumes:
      - dnssec-data:/dnssec
    cap_add:
      - NET_ADMIN
    depends_on:
      - tld-ns
    restart: unless-stopped

  tld-ns:
    build: ./tld-ns
    container_name: tld-ns
    hostname: tld-ns
    networks:
      dns-net:
        ipv4_address: 172.20.0.3
    volumes:
      - dnssec-data:/dnssec
    cap_add:
      - NET_ADMIN
    depends_on:
      - auth-ns
    restart: unless-stopped

  auth-ns:
    build: ./auth-ns
    container_name: auth-ns
    hostname: auth-ns
    networks:
      dns-net:
        ipv4_address: 172.20.0.4
    volumes:
      - dnssec-data:/dnssec
    cap_add:
      - NET_ADMIN
    restart: unless-stopped

  resolver:
    build: ./resolver
    container_name: resolver
    hostname: resolver
    networks:
      dns-net:
        ipv4_address: 172.20.0.5
    volumes:
      - dnssec-data:/dnssec
    cap_add:
      - NET_ADMIN
    depends_on:
      - root-ns
    restart: unless-stopped
```

### Why this file was written this way

- `dns-net` gives fixed IP addresses to all containers.
- `dnssec-data` is a shared volume used for keys, DS records, ready markers, and the root trust anchor.
- `depends_on` creates a rough startup order, but the real synchronization is still done inside the shell scripts.

## Step 3: Build `root-ns`

### 3.1 Create [root-ns/Dockerfile](D:/dnssec-lab/root-ns/Dockerfile)

```dockerfile
FROM ubuntu:22.04

RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    bind9 bind9-utils bind9-dnsutils dnsutils iputils-ping \
    net-tools vim curl && \
    rm -rf /var/lib/apt/lists/*

COPY etc/named.conf /etc/bind/named.conf
COPY zones/ /etc/bind/zones/
COPY start-authoritative.sh /usr/local/bin/start-authoritative.sh

RUN chmod +x /usr/local/bin/start-authoritative.sh

CMD ["/usr/local/bin/start-authoritative.sh"]
```

### 3.2 Create [root-ns/etc/named.conf](D:/dnssec-lab/root-ns/etc/named.conf)

```conf
options {
    directory "/var/cache/bind";
    recursion no;
    allow-query { any; };
    listen-on { 172.20.0.2; };
    listen-on-v6 { none; };
    dnssec-validation no;
};

zone "." {
    type master;
    file "/var/cache/bind/root.zone.signed";
};
```

### 3.3 Create [root-ns/zones/root.zone](D:/dnssec-lab/root-ns/zones/root.zone)

```dns
$TTL 86400
. IN SOA root-ns. admin.root. (
    2024010101 ; serial
    3600       ; refresh
    900        ; retry
    604800     ; expire
    86400 )    ; minimum

. IN NS root-ns.
root-ns. IN A 172.20.0.2

; delegation to tld-ns for lab.
lab. IN NS tld-ns.lab.
tld-ns.lab. IN A 172.20.0.3
```

### 3.4 Create [root-ns/start-authoritative.sh](D:/dnssec-lab/root-ns/start-authoritative.sh)

```bash
#!/usr/bin/env bash
set -euo pipefail

ZONE="."
ZONE_FILE="/etc/bind/zones/root.zone"
WORK_ZONE="/var/cache/bind/root.zone"
SIGNED_ZONE="/var/cache/bind/root.zone.signed"
DNSSEC_SHARE="/dnssec"
KEY_DIR="$DNSSEC_SHARE/keys/root"
SHARED_ZONE_DIR="$DNSSEC_SHARE/zones"

mkdir -p "$KEY_DIR" "$DNSSEC_SHARE" "$SHARED_ZONE_DIR"
rm -f "$DNSSEC_SHARE/root.ready"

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

cp "$KSK.key" "$DNSSEC_SHARE/root.key"

wait_for_file "$DNSSEC_SHARE/lab.ready" "signed lab zone"

cp "$ZONE_FILE" "$WORK_ZONE"
printf '\n' >> "$WORK_ZONE"
cat "$DNSSEC_SHARE/lab.ds" >> "$WORK_ZONE"
dnssec-signzone -S -K "$KEY_DIR" -o "$ZONE" -N increment -f "$SIGNED_ZONE" "$WORK_ZONE"
cp "$SIGNED_ZONE" "$SHARED_ZONE_DIR/root.zone.signed"

touch "$DNSSEC_SHARE/root.ready"

exec named -g -c /etc/bind/named.conf
```

### What this root server script does

1. Creates a shared key directory.
2. Generates or reuses a root KSK and ZSK.
3. Publishes the root KSK to `/dnssec/root.key` for the resolver.
4. Waits for `lab.ready`.
5. Appends the child DS record into the root zone.
6. Signs the root zone.
7. Writes `/dnssec/root.ready`.
8. Starts BIND in the foreground.

## Step 4: Build `tld-ns`

### 4.1 Create [tld-ns/Dockerfile](D:/dnssec-lab/tld-ns/Dockerfile)

```dockerfile
FROM ubuntu:22.04

RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    bind9 bind9-utils bind9-dnsutils dnsutils iputils-ping \
    net-tools vim curl && \
    rm -rf /var/lib/apt/lists/*

COPY etc/named.conf /etc/bind/named.conf
COPY zones/ /etc/bind/zones/
COPY start-authoritative.sh /usr/local/bin/start-authoritative.sh

RUN chmod +x /usr/local/bin/start-authoritative.sh

CMD ["/usr/local/bin/start-authoritative.sh"]
```

### 4.2 Create [tld-ns/etc/named.conf](D:/dnssec-lab/tld-ns/etc/named.conf)

```conf
options {
    directory "/var/cache/bind";
    recursion no;
    allow-query { any; };
    listen-on { 172.20.0.3; };
    listen-on-v6 { none; };
    dnssec-validation no;
};

zone "lab." {
    type master;
    file "/var/cache/bind/lab.zone.signed";
};
```

### 4.3 Create [tld-ns/zones/lab.zone](D:/dnssec-lab/tld-ns/zones/lab.zone)

```dns
$TTL 86400
lab. IN SOA tld-ns.lab. admin.lab. (
    2024010101 ; serial
    3600       ; refresh
    900        ; retry
    604800     ; expire
    86400 )    ; minimum

lab.         IN NS  tld-ns.lab.
tld-ns.lab.  IN A   172.20.0.3

; delegation to auth-ns for example.lab.
example.lab. IN NS  auth-ns.example.lab.
auth-ns.example.lab. IN A 172.20.0.4
```

### 4.4 Create [tld-ns/start-authoritative.sh](D:/dnssec-lab/tld-ns/start-authoritative.sh)

```bash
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
```

### What this TLD script does

1. Generates or reuses the `lab.` KSK and ZSK.
2. Creates a DS record for the parent root zone.
3. Waits for the child `example.lab.` zone to finish.
4. Appends the child DS into the `lab.` zone.
5. Signs the `lab.` zone.
6. Writes `/dnssec/lab.ready`.

## Step 5: Build `auth-ns`

### 5.1 Create [auth-ns/Dockerfile](D:/dnssec-lab/auth-ns/Dockerfile)

```dockerfile
FROM ubuntu:22.04

RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    bind9 bind9-utils bind9-dnsutils dnsutils iputils-ping \
    net-tools vim curl && \
    rm -rf /var/lib/apt/lists/*

COPY etc/named.conf /etc/bind/named.conf
COPY zones/ /etc/bind/zones/
COPY start-authoritative.sh /usr/local/bin/start-authoritative.sh

RUN chmod +x /usr/local/bin/start-authoritative.sh

CMD ["/usr/local/bin/start-authoritative.sh"]
```

### 5.2 Create [auth-ns/etc/named.conf](D:/dnssec-lab/auth-ns/etc/named.conf)

```conf
options {
    directory "/var/cache/bind";
    recursion no;
    allow-query { any; };
    listen-on { 172.20.0.4; };
    listen-on-v6 { none; };
    dnssec-validation no;
};

zone "example.lab." {
    type master;
    file "/var/cache/bind/example.lab.zone.signed";
};
```

### 5.3 Create [auth-ns/zones/example.lab.zone](D:/dnssec-lab/auth-ns/zones/example.lab.zone)

```dns
$TTL 86400
example.lab. IN SOA auth-ns.example.lab. admin.example.lab. (
    2024010101 ; serial
    3600       ; refresh
    900        ; retry
    604800     ; expire
    86400 )    ; minimum

example.lab.          IN NS  auth-ns.example.lab.
auth-ns.example.lab.  IN A   172.20.0.4

; actual records
example.lab.          IN A   172.20.0.4
www.example.lab.      IN A   172.20.0.4
example.lab.          IN MX  10 mail.example.lab.
mail.example.lab.     IN A   172.20.0.4
```

### 5.4 Create [auth-ns/start-authoritative.sh](D:/dnssec-lab/auth-ns/start-authoritative.sh)

```bash
#!/usr/bin/env bash
set -euo pipefail

ZONE="example.lab."
ZONE_FILE="/etc/bind/zones/example.lab.zone"
WORK_ZONE="/var/cache/bind/example.lab.zone"
SIGNED_ZONE="/var/cache/bind/example.lab.zone.signed"
DNSSEC_SHARE="/dnssec"
KEY_DIR="$DNSSEC_SHARE/keys/example.lab"
SHARED_ZONE_DIR="$DNSSEC_SHARE/zones"

mkdir -p "$KEY_DIR" "$DNSSEC_SHARE" "$SHARED_ZONE_DIR"
rm -f "$DNSSEC_SHARE/example.lab.ready"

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

KSK="$(ensure_zone_key 257 ksk)"
ensure_zone_key 256 zsk >/dev/null

dnssec-dsfromkey -2 "$KSK.key" > "$DNSSEC_SHARE/example.lab.ds"

cp "$ZONE_FILE" "$WORK_ZONE"
dnssec-signzone -S -K "$KEY_DIR" -o "$ZONE" -N increment -f "$SIGNED_ZONE" "$WORK_ZONE"
cp "$SIGNED_ZONE" "$SHARED_ZONE_DIR/example.lab.zone.signed"

touch "$DNSSEC_SHARE/example.lab.ready"

exec named -g -c /etc/bind/named.conf
```

### What this authoritative script does

1. Generates or reuses KSK and ZSK for `example.lab.`.
2. Creates the DS record to be imported by `lab.`.
3. Signs the `example.lab.` zone.
4. Copies the signed zone into the shared volume.
5. Writes `/dnssec/example.lab.ready`.

## Step 6: Build the validating `resolver`

### 6.1 Create [resolver/Dockerfile](D:/dnssec-lab/resolver/Dockerfile)

```dockerfile
FROM ubuntu:22.04

RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    bind9 bind9-utils bind9-dnsutils dnsutils iputils-ping \
    net-tools vim curl && \
    rm -rf /var/lib/apt/lists/*

COPY root.hints /etc/bind/root.hints
COPY start-resolver.sh /usr/local/bin/start-resolver.sh

RUN chmod +x /usr/local/bin/start-resolver.sh

CMD ["/usr/local/bin/start-resolver.sh"]
```

### 6.2 Create [resolver/root.hints](D:/dnssec-lab/resolver/root.hints)

```dns
. 3600000 IN NS root-ns.
root-ns. 3600000 IN A 172.20.0.2
```

### 6.3 Create [resolver/start-resolver.sh](D:/dnssec-lab/resolver/start-resolver.sh)

```bash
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
```

### What this resolver script does

1. Waits for the root to publish `root.key` and `root.ready`.
2. Extracts the full base64 KSK from the root DNSKEY file.
3. Writes a runtime `named.conf`.
4. Installs the root KSK as a `static-key` trust anchor.
5. Starts BIND as a validating recursive resolver.

## Step 7: Create `.gitignore`

Create [.gitignore](D:/dnssec-lab/.gitignore):

```gitignore
# DNSSEC keys
*.private
*.key

# BIND runtime files
*.jnl
*.signed
*.jbk
dsset-*

# Docker
*.log

# OS junk
.DS_Store
```

## Step 8: Start the Phase 1 stack

Use this command:

```powershell
docker compose up --build -d
```

### What this command should do

1. Build `root-ns`, `tld-ns`, `auth-ns`, and `resolver`.
2. Start the authoritative servers.
3. Generate DNSSEC keys.
4. Create DS records.
5. Sign zones in order:
   `example.lab.` -> `lab.` -> `.`
6. Publish the root trust anchor.
7. Start the resolver with DNSSEC validation enabled.

## Step 9: Check whether all containers are up

Run:

```powershell
docker compose ps
```

The expected result in Phase 1 is:

- `root-ns` is `Up`
- `tld-ns` is `Up`
- `auth-ns` is `Up`
- `resolver` is `Up`

## Step 10: Test DNSSEC validation

Run:

```powershell
docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec
```

The answer is considered correct if all of these are true:

- `status: NOERROR`
- `ad` is present in the flags
- `www.example.lab. IN A 172.20.0.4` is present
- an `RRSIG` record is present

The working observed result in Phase 1 was:

```text
status: NOERROR
flags: qr rd ra ad
www.example.lab. IN A 172.20.0.4
```

## Step 11: What went wrong during Phase 1 and how it was fixed

Phase 1 did not become correct on the first try. Two important bugs had to be fixed.

### Bug 1: Startup deadlock

#### What caused it

The parent scripts originally waited for child ready markers using a non-empty file test:

```bash
until [ -s "$file" ]; do
```

But the ready files were created with:

```bash
touch "$DNSSEC_SHARE/example.lab.ready"
touch "$DNSSEC_SHARE/lab.ready"
```

`touch` creates an empty file. So:

- the file existed
- but it was still zero bytes
- `-s` kept failing forever
- the parent containers never advanced

#### What I changed

The correct final version uses:

```bash
until [ -f "$file" ]; do
```

This is why [root-ns/start-authoritative.sh](D:/dnssec-lab/root-ns/start-authoritative.sh) and [tld-ns/start-authoritative.sh](D:/dnssec-lab/tld-ns/start-authoritative.sh) now wait using `-f`.

### Bug 2: Broken root trust anchor parsing

#### What caused it

The root KSK file is a DNSKEY record, and its public key may span multiple whitespace-separated chunks.

If you only take the first chunk, the resolver gets an incomplete trust anchor and validation fails.

#### What I changed

The final resolver parser loops through every token after `257 3 13` until the comment starts:

```awk
for (j = i + 4; j <= NF; j++) {
    if ($j ~ /^;/) {
        break
    }
    printf "%s", $j
}
```

That exact fix is in [resolver/start-resolver.sh](D:/dnssec-lab/resolver/start-resolver.sh).

## Step 12: How I checked that the Phase 1 code was correct

The checks were practical, not theoretical.

### Check 1: Does the stack build and start?

Command:

```powershell
docker compose up --build -d
docker compose ps
```

Success condition:

- all four Phase 1 containers remain up

### Check 2: Does the resolver answer from the local lab?

Command:

```powershell
docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec
```

Success condition:

- response contains the expected `A` record

### Check 3: Is DNSSEC validation actually happening?

Success condition:

- `ad` flag appears
- `RRSIG` appears

That proves the resolver did not just forward an answer. It validated it.

### Check 4: Does the trust chain exist end to end?

This was confirmed indirectly in Phase 1 by the successful validated answer:

```text
root -> lab. -> example.lab. -> www.example.lab
```

If any DS, DNSKEY, or trust anchor step was broken, the resolver would not have returned `ad`.

## Step 13: End state of Phase 1

At the end of this phase, the project had:

- a working root server
- a working TLD server for `lab.`
- a working authoritative server for `example.lab.`
- a working validating resolver
- automatic zone signing
- automatic DS handoff through the shared Docker volume
- a validated DNSSEC answer for `www.example.lab`

## Short rebuild checklist

If you want the shortest possible rebuild order for Phase 1, follow this:

1. Create the folders.
2. Create `docker-compose.yml`.
3. Create all `Dockerfile` files.
4. Create all `named.conf` files.
5. Create all zone files.
6. Create all start scripts.
7. Create `.gitignore`.
8. Run:

```powershell
docker compose up --build -d
docker compose ps
docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec
```

If the response includes `NOERROR`, `ad`, `A 172.20.0.4`, and `RRSIG`, then Phase 1 is working.
