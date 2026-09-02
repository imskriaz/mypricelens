param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("init", "start", "status", "stop")]
    [string]$Action
)

$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "postgres-tools.ps1")

$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$dataDirectory = Join-Path $projectRoot ".tmp-postgres"
$logFile = Join-Path $dataDirectory "server.log"
$port = 55432
$database = "mypricelens_local"

$postgresBin = Find-PriceLensPostgresBin -RequiredExecutables @(
    "pg_ctl.exe",
    "initdb.exe",
    "psql.exe"
)
$pgCtl = Join-Path $postgresBin "pg_ctl.exe"
$initDb = Join-Path $postgresBin "initdb.exe"
$psql = Join-Path $postgresBin "psql.exe"

function Test-ClusterInitialized {
    return Test-Path -LiteralPath (Join-Path $dataDirectory "PG_VERSION")
}

function Test-ClusterRunning {
    if (-not (Test-ClusterInitialized)) { return $false }
    & $pgCtl -D $dataDirectory status *> $null
    return $LASTEXITCODE -eq 0
}

function Initialize-Cluster {
    if (Test-ClusterInitialized) {
        Write-Output "Local PostgreSQL cluster is already initialized."
        return
    }

    if ((Test-Path -LiteralPath $dataDirectory) -and
        (Get-ChildItem -LiteralPath $dataDirectory -Force | Select-Object -First 1)) {
        throw "$dataDirectory exists and is not an initialized PostgreSQL cluster."
    }

    New-Item -ItemType Directory -Path $dataDirectory -Force | Out-Null
    & $initDb -D $dataDirectory -U postgres --auth=trust --no-locale --encoding=UTF8
    if ($LASTEXITCODE -ne 0) { throw "initdb failed with exit code $LASTEXITCODE" }
    Write-Output "Initialized local-only disposable PostgreSQL cluster."
}

function Start-Cluster {
    if (-not (Test-ClusterInitialized)) {
        throw "Local PostgreSQL is not initialized. Run npm run db:local:init first."
    }
    if (-not (Test-ClusterRunning)) {
        & $pgCtl -D $dataDirectory -o "-p $port -h 127.0.0.1" -l $logFile start
        if ($LASTEXITCODE -ne 0) { throw "PostgreSQL failed to start." }
    }

    $exists = & $psql -h 127.0.0.1 -p $port -U postgres -d postgres -w -At `
        -c "SELECT 1 FROM pg_database WHERE datname = '$database'"
    if ($LASTEXITCODE -ne 0) { throw "Could not inspect the local PostgreSQL cluster." }
    if ($exists -ne "1") {
        & $psql -h 127.0.0.1 -p $port -U postgres -d postgres -w -c "CREATE DATABASE $database"
        if ($LASTEXITCODE -ne 0) { throw "Could not create $database." }
    }
    Write-Output "Local PostgreSQL is ready at 127.0.0.1:$port ($database)."
}

switch ($Action) {
    "init" {
        Initialize-Cluster
        Start-Cluster
    }
    "start" {
        Start-Cluster
    }
    "status" {
        if (Test-ClusterRunning) {
            Write-Output "Local PostgreSQL is running at 127.0.0.1:$port."
        } else {
            Write-Output "Local PostgreSQL is stopped."
            exit 1
        }
    }
    "stop" {
        if (Test-ClusterRunning) {
            & $pgCtl -D $dataDirectory stop -m fast
            if ($LASTEXITCODE -ne 0) { throw "PostgreSQL failed to stop." }
        }
        Write-Output "Local PostgreSQL is stopped."
    }
}
