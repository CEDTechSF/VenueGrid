# Backup and recreate the development DB (defaults to ./data/venuegrid.db)
# Usage (PowerShell):
#   ./scripts/reset-db.ps1

$cwd = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location $cwd

$envDb = $env:DB_FILE
if (-not $envDb) { $envDb = $env:VENUEGRID_DB_FILE }
if (-not $envDb) { $envDb = $env:KIENEN_DB_FILE }
if (-not $envDb) { $dbFile = Join-Path $cwd '..\data\venuegrid.db' -Resolve } else { $dbFile = Resolve-Path $envDb }

$backupDir = Join-Path $cwd '..\data\backups'
if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir | Out-Null }

$backup = Join-Path $backupDir "venuegrid.db.bak.$((Get-Date).ToString('yyyyMMddHHmmss'))"

Write-Host "Backing up existing DB if present: $dbFile -> $backup"
if (Test-Path $dbFile) {
    try {
        Copy-Item -Path $dbFile -Destination $backup -Force
    } catch {
        Write-Error "Failed to copy DB file. It may be locked by another process. Stop the server and try again."
        exit 1
    }
    try {
        Remove-Item -Path $dbFile -Force
    } catch {
        Write-Error "Cannot remove $dbFile because it is in use by another process. Stop the server and retry."
        exit 1
    }
} else {
    Write-Host "No existing DB found at $dbFile"
}

Write-Host "Running migrations: npm run migrate"
npm run migrate

Write-Host "Promote default admins (if available): node ./scripts/promote-default-admins.js"
if (Test-Path "./scripts/promote-default-admins.js") {
    node ./scripts/promote-default-admins.js
} else {
    Write-Host "No promote-default-admins.js script found; skip."
}

Write-Host "Seeding test layouts if config present: FORCE_LAYOUT_SYNC=1 node ./scripts/create-test-layout.js"
if (Test-Path "./config/test-layouts.json") {
    try {
        # enable forced sync during reset so layouts match config
        $env:FORCE_LAYOUT_SYNC = '1'
        node ./scripts/create-test-layout.js
        Remove-Item Env:\FORCE_LAYOUT_SYNC -ErrorAction SilentlyContinue
    } catch {
        Write-Error "create-test-layout.js failed; check output for details."
        exit 1
    }
} else {
    Write-Host "No config/test-layouts.json found; skipping test layout seed."
}

Write-Host "Done. Start the server with: npm start"
