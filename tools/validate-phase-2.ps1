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
