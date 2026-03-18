Project: VenueGrid (Seat booking app)

Purpose
- Web app to register users and book seats on configurable layouts (tables/grids). Includes an admin visual Grid Editor for arranging seats, grouping them (tables), and auto-numbering.

Quick run
- Install dependencies: `npm install`
- Apply DB migrations: `npm run migrate`
- Start dev server: `npm run dev` (server attempts port 3000, falls back to another free port)
- Open app: http://localhost:3000 (or fallback port shown in server logs)

Data & runtime
- SQLite DB file: `venuegrid.db`
- Sessions: `express-session` + `session-file-store` (session files stored in `sessions/`)
- Logging: Winston logger configured in `src/logger.js` (logs to `logs/server.log`)

Key files
- `src/server.js` — Express app entrypoint; initializes sessions, DB, and loads routes.
- `src/server.routes.js` — All API routes (public + admin). Exposes endpoints for layouts, bookings, admin operations, and grid persistence.
- `public/index.html` — Frontend UI skeleton (tabs, admin panel, Grid Editor mount points).
- `public/app.js` — Frontend logic: login/register, layout listing, booking flows, Admin Grid Editor (visual editor, rectangular selection, inline Group Editor, group coloring, add/remove rows/cols, save grid to server).
- `scripts/ensure-admins.js` — Promote/ensure default admin user in DB.
- `scripts/migrate-add-group-label.js` — Migration that adds `seats.group_label` column.

Important endpoints (examples)
- GET `/api/layouts` — list public layouts
- GET `/api/layouts/:id` — layout + seats (seats include `group_label`)
- POST `/api/layouts/:id/book` — book a seat (session-based auth)
- POST `/api/admin/layouts/:id/grid` — save grid (POSTs `{ rows, cols, cells }` where `cells` are objects `{label, group}`)
- Admin endpoints require admin session/privileges

Front-end editor notes
- Grid Editor now stores each cell as `{ label, group }`.
- Drag selection creates rectangular selections; an inline Group Editor panel lets you set Group name, label prefix, and start number.
- Groups are visually linked using a deterministic color hash (HSL) per group name.

Recent changes (admin Grid Editor hardening)
- Server-generated canonical group names/IDs: The grid-save endpoint (`POST /api/admin/layouts/:id/grid`) now persists groups and returns a `nameMapping` object mapping client temporary keys (e.g. `Table_auto_*`) to server canonical names and numeric `id`s.
- Client reconciliation: added `src/client/reconcile.js` (Node) and `public/lib/reconcile.js` (browser). The front-end calls `window.applyNameMapping(editor, mapping)` after a successful save to reconcile `_editor.groupMeta` and `_editor.cells` with the server mapping.
- Seats now store full group objects: seats include `{ id?, name, base?, num?, prefix?, data? }` instead of bare strings, simplifying client logic and avoiding raw `.group.name` access.
- Optimistic group delete flow: delete actions remove groups from the UI immediately, call the server only for persisted groups (those with a `groupMeta[id].id`), and rollback the UI on server failure.
- Group deletion safety: the client avoids calling DELETE for unsaved layouts and shows human-friendly group labels in confirmation dialogs.
- pushHistory exposure: `pushHistory` is defined in `public/app.js` and now also exposed on `window.pushHistory` to avoid TypeError from other modules that call it.
- Tests and E2E: multiple unit and integration tests were added and pass locally (reconcile + grid-save + group-delete). A Puppeteer-based E2E test was added (`tests/e2e/delete-group.e2e.js`) and the environment/setup was adjusted to auto-register and promote a test admin during the E2E run; the E2E initially timed out on UI readiness and was updated to log in/promote programmatically.

Notes for maintainers
- DB backfill: a migration plan to convert legacy group labels to canonical group rows (with numeric `id`) is still pending — see `TODO` in project tracker.
- Audit: search for any remaining raw `.group.name` usages and replace with `getGroupName()` / `getGroup()` helpers where appropriate.
- E2E flakiness: if headless runs time out, ensure the dev server starts reliably on port 3000 (or adjust the test to read the actual port), and that the test user registration/promote flow succeeds (network errors can leave the page unauthenticated).

Known issues / TODOs
- Run smoke tests: login (admin), create layout, open Grid Editor, save, verify booking round-trip.
- Replace prompt-based invite/other small prompts with inline UI (some prompts still present in `public/app.js`).
- Consider upgrading local dev port handling to make 3000 override optional or configurable.
- UX polish: move inline styles to CSS, improve group name conflict handling.

Notes for agents
- Use this file for quick context; `public/app.js` is the most active file for editor behavior.
- If you run the dev server and see port fallbacks, check terminal output to find the actual port.

If you want, I can also add a README with commands, or save this summary into `/memories/` for persistent agent memory.