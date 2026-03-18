# VenueGrid — Seat Booking & Grid Editor

VenueGrid is a minimal app to register users, create configurable seat layouts, and manage bookings with an admin visual grid editor. Uses Node/Express and SQLite.

Setup (PowerShell):

```powershell
cd C:\Users\wille\OneDrive\Documenten\VenueGrid
npm install
npm start
```

Open `http://localhost:3000` in your browser.

Notes:
- Database file `venuegrid.db` will be created next to `server.js`.
- Layout creation automatically creates seats numbered from 1 to rows*cols.
- Booking is optimistic: simultaneous booking attempts will cause HTTP 409 if already booked.

Sessions / login
- The app now uses cookie-based sessions persisted in `sessions.sqlite` using `connect-sqlite3`. Sessions survive server restarts.

Unbooking & limits
- Users may unbook seats they booked by clicking their booked seat and confirming release.
- Layouts can set an optional `max_per_user` (configured in the UI as "Max seats per user") which prevents users booking more than that many seats in the same layout.

Custom labels
- When creating a layout you may paste custom labels (comma- or newline-separated). If provided, labels are applied to seats in reading order (row-major) and should match `rows * cols` count.

Next improvements you might want:
- Export printable tickets or PDF.
- Add admin UI to unbook or set prize tiers (line/full house).

Admin setup
- To allow promoting a user to admin without an existing admin, set the `ADMIN_SECRET` environment variable before starting the server. Example (PowerShell):

```powershell
$env:ADMIN_SECRET = 'my-secret'
npm start
```

Then use the admin claim box in the UI (enter the secret and the user id) to make a user an admin. Once a user is admin they can open the Admin panel to view and unbook any bookings.

Admin layout editor
- Admins can now edit layout metadata (name and `max_per_user`), relabel seats, and delete layouts from the Admin panel in the UI. Use the Layout Editor to pick a layout, edit fields, paste new labels, and apply changes. Labels must match `rows * cols` when applying relabels.

Grid editor (irregular rooms)
- If your room isn't a perfect rectangle, the Admin Grid Editor lets you define holes in a rectangular grid. Open Admin -> Layout Editor -> Open Grid Editor, set rows and columns to match a coarse grid over your floorplan, then click cells to add/remove seats and set labels. Empty cells become gaps so layouts can represent irregular rooms while staying grid-aligned.

Recent changes (admin grid editor hardening)
- Server canonical group IDs: When saving a grid the server will persist groups and return a `nameMapping` that maps temporary client group keys to server canonical names and numeric ids. This prevents client-generated temporary keys from becoming permanent identifiers.
- Client reconciliation: The front-end applies the server `nameMapping` after save via `window.applyNameMapping(...)` to update `_editor.groupMeta` and `_editor.cells` consistently.
- Seats store group objects: Seats now store a full group object (`{ id?, name, base?, num?, prefix?, data? }`) rather than plain strings.
- Optimistic delete + rollback: Deleting a group removes it from the UI immediately and will call the server only for persisted groups; if the server delete fails the UI reverts.
- Tests: Unit and integration tests for reconcile, grid-save mapping, and delete flows were added. A Puppeteer E2E test was added to exercise the delete flow (may require extra test environment setup).

Invite-based admin promotion
- Admins can create single-use invite tokens from the Admin panel. A user (must be logged in) can paste the token into the "Invite token" field and claim it to become an admin. Admins can also revoke unused invites.
- To create invites, open Admin panel -> Invite tokens -> Create invite. Share the generated token securely with the intended user.
