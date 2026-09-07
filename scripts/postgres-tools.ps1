function Find-PriceLensPostgresBin {
    param(
        [string[]]$RequiredExecutables = @("psql.exe")
    )

    function Test-Candidate([string]$Path) {
        if (-not $Path) { return $false }
        foreach ($executable in $RequiredExecutables) {
            if (-not (Test-Path -LiteralPath (Join-Path $Path $executable))) {
                return $false
            }
        }
        return $true
    }

    if ($env:PRICELENS_PG_BIN) {
        $candidate = [System.IO.Path]::GetFullPath($env:PRICELENS_PG_BIN)
        if (Test-Candidate $candidate) { return $candidate }
        throw "PRICELENS_PG_BIN does not contain the required PostgreSQL tools."
    }

    $postgresRoot = Join-Path $env:ProgramFiles "PostgreSQL"
    $candidate = Get-ChildItem -LiteralPath $postgresRoot -Directory -ErrorAction SilentlyContinue |
        Sort-Object { [int]$_.Name } -Descending |
        ForEach-Object { Join-Path $_.FullName "bin" } |
        Where-Object { Test-Candidate $_ } |
        Select-Object -First 1

    if (-not $candidate) {
        throw "PostgreSQL tools were not found. Install PostgreSQL 16+ or set PRICELENS_PG_BIN."
    }
    return $candidate
}
