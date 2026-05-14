# Phase 2 From-Scratch Documentary

## Why this file exists

This file is the full build diary for Phase 2 only.

Phase 2 does not create the DNSSEC lab from zero. That was already done in Phase 1.

Phase 2 starts from a working Phase 1 system and adds a repeatable verification script plus documentation that proves the DNSSEC chain is internally correct from root to final answer.

## What Phase 2 is supposed to achieve

At the end of Phase 1, the resolver already returned a working validated answer for `www.example.lab.`.

That was good, but it was still only one end-result check.

Phase 2 was created to prove the internal trust chain step by step:

- root publishes DS for `lab.`
- `lab.` publishes DS for `example.lab.`
- child DNSKEY RRsets match the DS references from parents
- the authoritative answer is signed
- the resolver returns the final answer with the `ad` flag

## Important note before you start

Phase 2 assumes Phase 1 is already complete and working.

That means before building Phase 2, you must already have:

- `root-ns`
- `tld-ns`
- `auth-ns`
- `resolver`
- working DNSSEC zone signing
- working trust anchor extraction
- a valid answer for `www.example.lab.`

Phase 2 does not change the DNS hierarchy itself.

It adds:

- one PowerShell validator script
- one Phase 2 documentation file

## Step 1: Confirm the Phase 1 base is working

Before writing any Phase 2 code, the Phase 1 stack must already start and validate.

Run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
docker compose ps
docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec
```

The expected Phase 1 success signs are:

- all four core containers are `Up`
- `status: NOERROR`
- `ad` appears in the flags
- `www.example.lab. IN A 172.20.0.4` appears
- `RRSIG` appears

Only after that should you move into Phase 2.

## Step 2: Decide what Phase 2 must prove

The Phase 2 design decision was simple:

Do not just ask the resolver for one final answer again.

Instead, query each layer directly and verify the trust chain in the same order DNSSEC logically works.

That means the script must check:

1. root DNSKEY is signed
2. root publishes DS for `lab.`
3. `lab.` DNSKEY matches the DS key tag
4. `lab.` publishes DS for `example.lab.`
5. `example.lab.` DNSKEY matches the DS key tag
6. `www.example.lab.` is signed at the authoritative server
7. the resolver returns authenticated data with `ad`

## Step 3: Create the Phase 2 validator script

Create [validate-phase-2.ps1](D:/dnssec-lab/tools/validate-phase-2.ps1) with this exact content:

```powershell
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Invoke-DigText {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Server,
        [Parameter(Mandatory = $true)]
        [string]$Name,
        [Parameter(Mandatory = $true)]
        [string]$Type
    )

    $output = & docker compose exec resolver dig "@$Server" $Name $Type +dnssec 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "dig failed for $Name $Type against $Server`n$($output | Out-String)"
    }

    return ($output | Out-String).Trim()
}

function Get-SingleRegexValue {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Text,
        [Parameter(Mandatory = $true)]
        [string]$Pattern,
        [Parameter(Mandatory = $true)]
        [string]$Description
    )

    $match = [regex]::Match($Text, $Pattern)
    if (-not $match.Success) {
        throw "Could not find $Description."
    }

    return $match.Groups[1].Value
}

function Get-RrsigSignerKeyTags {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Text
    )

    $matches = [regex]::Matches(
        $Text,
        '(?m)^\S+\s+\d+\s+IN\s+RRSIG\s+DNSKEY\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+(\d+)\s+'
    )

    if ($matches.Count -eq 0) {
        throw "No DNSKEY RRSIG signer key tags were found."
    }

    return @(
        $matches |
            ForEach-Object { [int]$_.Groups[1].Value } |
            Select-Object -Unique
    )
}

function Assert-Contains {
    param(
        [Parameter(Mandatory = $true)]
        [int[]]$Tags,
        [Parameter(Mandatory = $true)]
        [int]$Expected,
        [Parameter(Mandatory = $true)]
        [string]$Description
    )

    if ($Tags -notcontains $Expected) {
        throw "$Description Expected key tag $Expected but found $($Tags -join ', ')."
    }
}

function Write-Pass {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Message,
        [string]$Detail = ""
    )

    Write-Host "[PASS] $Message" -ForegroundColor Green
    if ($Detail) {
        Write-Host "       $Detail"
    }
}

Push-Location $repoRoot
try {
    $rootDnskey = Invoke-DigText -Server "172.20.0.2" -Name "." -Type "DNSKEY"
    if ($rootDnskey -notmatch 'status: NOERROR') {
        throw "Root DNSKEY query did not return NOERROR."
    }
    $rootSignerTags = Get-RrsigSignerKeyTags -Text $rootDnskey
    Write-Pass "Root DNSKEY RRset is signed." "Signer key tags: $($rootSignerTags -join ', ')"

    $labDs = Invoke-DigText -Server "172.20.0.2" -Name "lab." -Type "DS"
    $labDsKeyTag = [int](Get-SingleRegexValue -Text $labDs -Pattern '(?m)^lab\.\s+\d+\s+IN\s+DS\s+(\d+)\s+' -Description "lab. DS key tag")
    Write-Pass "Root publishes a DS record for lab." "Child KSK key tag from DS: $labDsKeyTag"

    $labDnskey = Invoke-DigText -Server "172.20.0.3" -Name "lab." -Type "DNSKEY"
    $labSignerTags = Get-RrsigSignerKeyTags -Text $labDnskey
    Assert-Contains -Tags $labSignerTags -Expected $labDsKeyTag -Description "lab. DNSKEY RRset does not match parent DS."
    Write-Pass "lab. DNSKEY RRset matches the key tag referenced by the parent DS." "DNSKEY signer key tags: $($labSignerTags -join ', ')"

    $exampleDs = Invoke-DigText -Server "172.20.0.3" -Name "example.lab." -Type "DS"
    $exampleDsKeyTag = [int](Get-SingleRegexValue -Text $exampleDs -Pattern '(?m)^example\.lab\.\s+\d+\s+IN\s+DS\s+(\d+)\s+' -Description "example.lab. DS key tag")
    Write-Pass "lab. publishes a DS record for example.lab." "Child KSK key tag from DS: $exampleDsKeyTag"

    $exampleDnskey = Invoke-DigText -Server "172.20.0.4" -Name "example.lab." -Type "DNSKEY"
    $exampleSignerTags = Get-RrsigSignerKeyTags -Text $exampleDnskey
    Assert-Contains -Tags $exampleSignerTags -Expected $exampleDsKeyTag -Description "example.lab. DNSKEY RRset does not match parent DS."
    Write-Pass "example.lab. DNSKEY RRset matches the key tag referenced by the parent DS." "DNSKEY signer key tags: $($exampleSignerTags -join ', ')"

    $signedRecord = Invoke-DigText -Server "172.20.0.4" -Name "www.example.lab." -Type "A"
    if ($signedRecord -notmatch '(?m)^\S+\s+\d+\s+IN\s+RRSIG\s+A\s+') {
        throw "www.example.lab. A record does not include an RRSIG."
    }
    Write-Pass "Authoritative server returns a signed A record for www.example.lab."

    $resolverAnswer = Invoke-DigText -Server "127.0.0.1" -Name "www.example.lab." -Type "A"
    if ($resolverAnswer -notmatch 'status: NOERROR') {
        throw "Resolver query did not return NOERROR."
    }
    if ($resolverAnswer -notmatch 'flags:\s+.*\bad\b') {
        throw "Resolver answer does not contain the ad flag."
    }
    Write-Pass "Resolver returns authenticated data for www.example.lab." "Flags include: ad"

    Write-Host ""
    Write-Host "All Phase 2 DNSSEC chain checks passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
```

## Step 4: Understand why each function was written

Phase 2 is mostly one script, so to rebuild it properly you need to understand why each function exists.

### `Invoke-DigText`

This function runs `dig` inside the `resolver` container, but points the query at whichever server IP we want.

That was an intentional design choice.

Instead of needing `dig` on the host machine, all DNS checks are run from the already-built lab environment.

This also avoids host DNS differences.

### `Get-SingleRegexValue`

This function extracts one field from command output using regex.

It was needed because DS key tags must be parsed from the text answer, for example:

```text
lab. IN DS 35846 ...
```

The important number is the first DS field after `DS`.

### `Get-RrsigSignerKeyTags`

This function parses the signer key tags from `RRSIG DNSKEY` lines.

That was the key logic for Phase 2.

The script does not compare full DNSKEY material to DS digests. Instead, it proves the child KSK relationship by checking that the DNSKEY RRset is signed by the same key tag referenced by the parent DS.

That is why the regex specifically targets:

```text
RRSIG DNSKEY ... <keytag>
```

### `Assert-Contains`

This function checks whether the expected DS key tag is present among the DNSKEY RRset signer key tags.

If it is missing, the chain is broken.

### `Write-Pass`

This was added to make the script readable in demo or viva use.

Instead of printing raw command output, it prints clean pass messages and optional details.

## Step 5: What each Phase 2 check means

This is the heart of Phase 2.

### Check 1: Root DNSKEY RRset is signed

Code:

```powershell
$rootDnskey = Invoke-DigText -Server "172.20.0.2" -Name "." -Type "DNSKEY"
```

Why:

- proves the root publishes a signed DNSKEY RRset
- proves the DNS query itself works directly against the root nameserver

### Check 2: Root publishes DS for `lab.`

Code:

```powershell
$labDs = Invoke-DigText -Server "172.20.0.2" -Name "lab." -Type "DS"
```

Why:

- proves the parent root zone delegates trust to `lab.`

### Check 3: `lab.` DNSKEY matches the parent DS

Code:

```powershell
$labDnskey = Invoke-DigText -Server "172.20.0.3" -Name "lab." -Type "DNSKEY"
Assert-Contains -Tags $labSignerTags -Expected $labDsKeyTag
```

Why:

- proves the child KSK relationship lines up with the DS published by the parent

### Check 4: `lab.` publishes DS for `example.lab.`

Code:

```powershell
$exampleDs = Invoke-DigText -Server "172.20.0.3" -Name "example.lab." -Type "DS"
```

Why:

- proves the TLD delegates trust to the authoritative zone

### Check 5: `example.lab.` DNSKEY matches the parent DS

Code:

```powershell
$exampleDnskey = Invoke-DigText -Server "172.20.0.4" -Name "example.lab." -Type "DNSKEY"
Assert-Contains -Tags $exampleSignerTags -Expected $exampleDsKeyTag
```

Why:

- proves the second parent-child DNSSEC link is correct

### Check 6: `www.example.lab.` is signed at the authoritative server

Code:

```powershell
$signedRecord = Invoke-DigText -Server "172.20.0.4" -Name "www.example.lab." -Type "A"
if ($signedRecord -notmatch '(?m)^\S+\s+\d+\s+IN\s+RRSIG\s+A\s+') {
    throw "www.example.lab. A record does not include an RRSIG."
}
```

Why:

- proves the final RRset is actually signed

### Check 7: Resolver returns authenticated data

Code:

```powershell
$resolverAnswer = Invoke-DigText -Server "127.0.0.1" -Name "www.example.lab." -Type "A"
if ($resolverAnswer -notmatch 'flags:\s+.*\bad\b') {
    throw "Resolver answer does not contain the ad flag."
}
```

Why:

- proves the resolver accepted the entire DNSSEC chain

## Step 6: Create the Phase 2 documentation file

Create [phase-2-dnssec-chain-validation.md](D:/dnssec-lab/docs/phase-2-dnssec-chain-validation.md).

The exact current file in the repo is:

```markdown
# Phase 2 Documentation: DNSSEC Chain Validation

## Goal of Phase 2

The goal of Phase 2 is to prove that the classical DNSSEC chain is not only running, but is internally consistent from root to final answer.

Phase 1 established that the lab could start and that the resolver could validate one answer.

Phase 2 goes further by verifying:

- the root zone publishes a DS record for `lab.`
- the `lab.` zone publishes a DS record for `example.lab.`
- the child DNSKEY RRsets match the DS references from the parent zones
- the authoritative server returns signed records
- the resolver returns authenticated data with the `ad` flag

## Files Added in Phase 2

### `tools/validate-phase-2.ps1`

This is the main validation script for Phase 2.

It performs live checks against the running containers and verifies the trust chain in this order:

1. query root for `.` `DNSKEY`
2. query root for `lab.` `DS`
3. query TLD for `lab.` `DNSKEY`
4. confirm the `lab.` DNSKEY RRset contains the KSK referenced by the root DS
5. query TLD for `example.lab.` `DS`
6. query authoritative server for `example.lab.` `DNSKEY`
7. confirm the `example.lab.` DNSKEY RRset contains the KSK referenced by the parent DS
8. query authoritative server for `www.example.lab.` `A`
9. confirm that the `A` record is signed
10. query the resolver for `www.example.lab.` `A`
11. confirm the resolver returns the `ad` flag

### `docs/phase-2-dnssec-chain-validation.md`

This file explains what Phase 2 does and how to present it.

## Why This Phase Matters

A working DNSSEC answer alone is not enough for a strong project explanation.

To explain DNSSEC clearly to a professor, you should show that:

- the parent zone trusts the child through a DS record
- the child publishes DNSKEY records
- the DS and child DNSKEY chain actually line up
- the final resource record is signed
- the resolver validates the entire chain

That is what this phase proves.

## Important DNSSEC Concepts Used in Phase 2

### DS Record

The parent zone stores a DS record for the child zone.

Examples in this project:

- root stores DS for `lab.`
- `lab.` stores DS for `example.lab.`

The DS record contains the key tag of the child KSK.

### DNSKEY RRset

Each signed zone publishes DNSKEY records.

In this project, each zone has:

- one KSK
- one ZSK

The DNSKEY RRset is signed and returned with `RRSIG DNSKEY`.

### RRSIG

RRSIG proves that a DNS RRset has been signed by a zone key.

In Phase 2, we specifically verify:

- `RRSIG DNSKEY` at the zone level
- `RRSIG A` for `www.example.lab.`

### AD Flag

The `ad` flag means "Authenticated Data".

If the resolver returns `ad`, it means the response was validated using the DNSSEC trust chain.

## How to Run Phase 2 Validation

First make sure the containers are running:

```powershell
docker compose up --build -d
```

Then run:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-2.ps1
```

## Expected Result

You should see a sequence of `[PASS]` checks similar to:

- root DNSKEY RRset is signed
- root publishes DS for `lab.`
- `lab.` DNSKEY matches the parent DS
- `lab.` publishes DS for `example.lab.`
- `example.lab.` DNSKEY matches the parent DS
- authoritative server returns signed `A` record
- resolver returns authenticated data with `ad`

The final line should say:

`All Phase 2 DNSSEC chain checks passed.`

## What You Can Tell Your Professor

You can explain Phase 2 like this:

"In Phase 2, I verified the internal DNSSEC trust chain step by step. I checked that the root zone publishes a DS record for the `lab.` zone, and that the `lab.` zone's DNSKEY set contains the matching key. Then I repeated the same process for `example.lab.`. After that, I confirmed that the actual `A` record for `www.example.lab.` is signed with an RRSIG, and finally I queried the resolver to confirm it returned the response with the `ad` flag, which means the resolver validated the full DNSSEC chain successfully."

## End State of Phase 2

At the end of this phase:

- the DNSSEC trust chain is validated level by level
- there is a repeatable validation script in the repo
- the project has a stronger verification story for review and viva
- the project is ready for the post-quantum integration phases
```

## Step 7: How to run Phase 2

Once the script and doc file are created, run:

```powershell
cd D:\dnssec-lab
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-2.ps1
```

## Step 8: What output you should expect

A successful run should print pass messages similar to:

```text
[PASS] Root DNSKEY RRset is signed.
[PASS] Root publishes a DS record for lab.
[PASS] lab. DNSKEY RRset matches the key tag referenced by the parent DS.
[PASS] lab. publishes a DS record for example.lab.
[PASS] example.lab. DNSKEY RRset matches the key tag referenced by the parent DS.
[PASS] Authoritative server returns a signed A record for www.example.lab.
[PASS] Resolver returns authenticated data for www.example.lab.

All Phase 2 DNSSEC chain checks passed.
```

## Step 9: How I checked that the Phase 2 code was correct

The verification method in Phase 2 had two layers.

### Layer 1: The script must run without parsing failures

This means:

- `dig` calls return successfully
- regex parsing succeeds
- DS key tags are extracted correctly
- RRSIG key tags are extracted correctly

If any of that failed, the script would throw.

### Layer 2: The DNSSEC chain must logically hold

The proof points were:

- root DNSKEY is signed
- root has DS for `lab.`
- `lab.` DNSKEY matches the DS key tag
- `lab.` has DS for `example.lab.`
- `example.lab.` DNSKEY matches the DS key tag
- `www.example.lab.` is signed
- resolver returns `ad`

That is much stronger than only checking the final resolver answer.

## Step 10: Why this phase mattered technically

Phase 1 proved:

- the system works

Phase 2 proved:

- the system is internally consistent

That distinction is important.

A professor or reviewer can now see not only that DNSSEC validation succeeds, but also why it succeeds.

## Step 11: Files that changed in Phase 2

Phase 2 added these files:

- [validate-phase-2.ps1](D:/dnssec-lab/tools/validate-phase-2.ps1)
- [phase-2-dnssec-chain-validation.md](D:/dnssec-lab/docs/phase-2-dnssec-chain-validation.md)

It did not require changing the Phase 1 DNS container files.

## Step 12: End state of Phase 2

At the end of Phase 2, the project had:

- a working Phase 1 DNSSEC lab
- a repeatable script to validate the chain level by level
- a cleaner explanation of DS, DNSKEY, RRSIG, and `ad`
- a stronger review and viva story
- a stable base for the post-quantum phases

## Short rebuild checklist

If you want the shortest possible rebuild order for Phase 2, do this:

1. Finish Phase 1 first.
2. Create [validate-phase-2.ps1](D:/dnssec-lab/tools/validate-phase-2.ps1).
3. Create [phase-2-dnssec-chain-validation.md](D:/dnssec-lab/docs/phase-2-dnssec-chain-validation.md).
4. Run:

```powershell
docker compose up --build -d
powershell -ExecutionPolicy Bypass -File .\tools\validate-phase-2.ps1
```

If the script ends with:

```text
All Phase 2 DNSSEC chain checks passed.
```

then Phase 2 is working correctly.
