DEV DB Reset

This repository includes a helper script to reset the development SQLite database used by the app.

Script: `scripts/reset-db.ps1`

What it does:
- Backs up any existing `venuegrid.db` to `venuegrid.db.bak.YYYYMMDDHHMMSS` in the repo root.
- Attempts to remove the existing `venuegrid.db`.
- Runs `npm run migrate` to recreate DB schema and apply migrations.
- Runs `node ./scripts/promote-default-admins.js` if present to seed admin users (optional).

Usage (PowerShell):

```powershell
cd C:\Users\wille\OneDrive\Documenten\VenueGrid
# stop any running server first
Stop-Process -Name node -ErrorAction SilentlyContinue
./scripts/reset-db.ps1
npm start
```

Notes:
- On Windows the script may fail to remove `venuegrid.db` if another process (e.g. a running server) has the file open. Stop the server before running the script.
- Always check the created backup file `venuegrid.db.bak.*` before discarding any data.
- This script is intended for development and test environments only; do not run on production databases.
 
Seeding test data
- To create seed layouts and seats (useful for development), use the `create-test-layout` script which reads `config/test-layouts.json` or environment overrides.

Usage (PowerShell):

```powershell
# create layouts defined in config/test-layouts.json
npm run create-test-layout

# or override DB path and create a single layout with env vars
$env:VENUEGRID_DB_FILE = "./venuegrid.db"
$env:TEST_LAYOUT_NAME = 'Test Layout'
$env:TEST_LAYOUT_ROWS = '6'
$env:TEST_LAYOUT_COLS = '8'
node .\scripts\create-test-layout.js
```

Notes:
- `config/test-layouts.json` supports per-layout `labels` (array of strings of length rows*cols) and `groups` (array of objects with `name` and `members` where `members` are 1-based seat indices). The script will create groups and assign seats accordingly.
- Example `config/test-layouts.json` entry:

Notes on config validation
- The `create-test-layout` script treats `config/test-layouts.json` as authoritative. If the config file exists but is malformed (invalid JSON) or not an array, the script will exit with a non-zero code. If the file is missing or empty, the script will log a message and do nothing.

Example `config/test-layouts.json` entry:

```json
[
	{
		"name": "Test Layout",
		"rows": 6,
		"cols": 8,
		"labels": ["1","2", ..., "48"],
		"groups": [{ "name": "G1", "members": [1,2,3] }]
	}
]
```
