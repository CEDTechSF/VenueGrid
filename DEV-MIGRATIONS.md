# Development Migration Notes

This file records migration and backfill notes for schema changes that require careful handling in production.

## Unique index: groups(layout_id, base, num)

The application enforces a uniqueness constraint on the logical group identity composed of `(layout_id, base, num)`.
This is implemented in `src/server.js` as an index:

```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_layout_base_num ON groups(layout_id, base, num);
```

### Why this exists

- `base` and `num` represent the canonical numeric identity for groups (e.g. base="Table", num=1).
- Enforcing uniqueness prevents multiple persisted group rows that represent the same logical group.

### Backfill / migration plan (production)

If you have legacy rows where `seats.group_label` refers to arbitrary labels rather than canonical group rows, follow a careful plan:

1. Create a safe, reversible backup of the production DB before doing anything.

2. Add a staging table to map legacy labels to new canonical groups:

```sql
CREATE TABLE IF NOT EXISTS staging_group_map (
  legacy_label TEXT PRIMARY KEY,
  layout_id INTEGER,
  base TEXT,
  num INTEGER,
  new_group_id INTEGER
);
```

3. Populate `staging_group_map` by inspecting `seats.group_label` and any available metadata (application logs, exports, or `groups` table if any exist). This step is application-specific and will likely require ad-hoc queries and verification.

4. Create canonical `groups` rows for any unresolved legacy labels, but deduplicate by `(layout_id, base, num)` — if a row already exists with the same `base`+`num` for that layout, reuse it and update mapping.

5. Update `seats.group_id` and `seats.group_label` to point to the canonical group row:

```sql
UPDATE seats
SET group_id = (SELECT new_group_id FROM staging_group_map WHERE staging_group_map.legacy_label = seats.group_label)
WHERE EXISTS (SELECT 1 FROM staging_group_map WHERE staging_group_map.legacy_label = seats.group_label);
```

6. Validate: ensure no seats point to non-existent groups and that no duplicate `(layout_id, base, num)` groups exist.

7. When satisfied, apply the unique index (if not already applied) and then remove staging data.

### Notes and cautions

- Migration must be tested on a snapshot of production data first.
- If `base`/`num` cannot be derived reliably for some legacy labels, consider preserving those as groups with `base=NULL,num=NULL` and convert them manually later.
- The application server includes logic to prefer reusing existing group rows when `base`+`num` match; this reduces risk when clients submit metadata.

## References

- Index creation: [src/server.js](src/server.js)
- Grid-save logic and dedupe: [src/server.routes.js](src/server.routes.js)
