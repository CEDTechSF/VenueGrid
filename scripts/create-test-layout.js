const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const DB_FILE = process.env.DB_FILE || process.env.VENUEGRID_DB_FILE || process.env.KIENEN_DB_FILE || path.join(__dirname, '..', 'data', 'venuegrid.db');
const CONFIG_PATH = path.join(__dirname, '..', 'config', 'test-layouts.json');

const ROWS = Number(process.env.TEST_LAYOUT_ROWS || 6);
const COLS = Number(process.env.TEST_LAYOUT_COLS || 8);
const DRY_RUN = process.argv.includes('--dry-run') || process.env.DRY_RUN === '1';
// opt-in destructive sync: only enable overwrite of existing layouts when FORCE_LAYOUT_SYNC=1 or --force provided
const FORCE_LAYOUT_SYNC = process.argv.includes('--force') || process.env.FORCE_LAYOUT_SYNC === '1';

function ensureSchema(db) {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE,
        is_admin INTEGER DEFAULT 0
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS invites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token TEXT NOT NULL UNIQUE,
        created_by INTEGER,
        used_by INTEGER,
        layout_id INTEGER,
        used_at TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS layouts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        rows INTEGER NOT NULL,
        cols INTEGER NOT NULL,
        max_per_user INTEGER
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        layout_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        base TEXT,
        num INTEGER,
        prefix TEXT,
        data TEXT
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS seats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        layout_id INTEGER NOT NULL,
        row INTEGER NOT NULL,
        col INTEGER NOT NULL,
        label TEXT,
        booked_by INTEGER,
        group_id INTEGER,
        group_label TEXT
      )`, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  });
}

async function createLayout(){
  const layouts = [];
  if (!fs.existsSync(CONFIG_PATH)) {
    console.log('Config file not found: config/test-layouts.json; nothing to do.');
    return;
  }

  if (fs.existsSync(CONFIG_PATH)) {
    // strict parsing: if the config exists it must be valid JSON array
    let cfg;
    try {
      cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (e) {
      console.error('Failed to parse config/test-layouts.json:', e.message);
      process.exit(1);
    }
    if (!Array.isArray(cfg)) {
      console.error('Invalid config/test-layouts.json: expected an array of layouts');
      process.exit(1);
    }
    for (const it of cfg) {
      if (!it) continue;
      const name = it.name;
      const rows = Number(it.rows || ROWS);
      const cols = Number(it.cols || COLS);
      // allow optional labels array and groups
      const labels = Array.isArray(it.labels) ? it.labels : null;
      const groups = Array.isArray(it.groups) ? it.groups : null;
      layouts.push({ name, rows, cols, labels, groups });
    }
  }

  // validate each layout entry strictly before making DB changes
  const validationErrors = [];
  for (const lay of layouts) {
    if (!lay.name || typeof lay.name !== 'string') validationErrors.push(`Invalid layout name: ${JSON.stringify(lay.name)}`);
    if (!Number.isInteger(lay.rows) || lay.rows <= 0) validationErrors.push(`Invalid rows for layout ${lay.name}: ${lay.rows}`);
    if (!Number.isInteger(lay.cols) || lay.cols <= 0) validationErrors.push(`Invalid cols for layout ${lay.name}: ${lay.cols}`);
    const seatCount = lay.rows * lay.cols;
    if (lay.labels) {
      if (!Array.isArray(lay.labels) || lay.labels.length !== seatCount) validationErrors.push(`Labels length mismatch for ${lay.name}: expected ${seatCount}, got ${lay.labels ? lay.labels.length : 0}`);
    }
    if (lay.groups) {
      for (const g of lay.groups) {
        if (!g || !g.name) validationErrors.push(`Group with missing name in layout ${lay.name}`);
        if (g.members) {
          if (!Array.isArray(g.members)) { validationErrors.push(`Group.members must be an array for group ${g.name} in ${lay.name}`); continue; }
          for (const idx of g.members) {
            const n = Number(idx);
            if (!Number.isInteger(n) || n < 1 || n > seatCount) validationErrors.push(`Group member index out of range for group ${g.name} in ${lay.name}: ${idx}`);
          }
        }
      }
    }
  }
  if (validationErrors.length) {
    console.error('Configuration validation failed:');
    validationErrors.forEach(e => console.error('- ' + e));
    process.exit(1);
  }
  // if no config present, do nothing (no fallback to env vars)
  if (layouts.length === 0) {
    console.log('No test layouts defined in config/test-layouts.json; nothing to do.');
    return;
  }

  // dry-run: print planned actions and exit without mutating DB
  if (DRY_RUN) {
    console.log('Dry-run mode: the following layouts would be created:');
    for (const l of layouts) {
      console.log(`- ${l.name} (${l.rows}x${l.cols})`);
      if (Array.isArray(l.labels)) console.log(`  labels: ${l.labels.length}`);
      if (Array.isArray(l.groups)) console.log(`  groups: ${l.groups.length}`);
    }
    return;
  }

  const db = new sqlite3.Database(DB_FILE);
  try{
    await ensureSchema(db);
    const results = [];
    for (const layout of layouts) {
      const { name, rows, cols } = layout;
      let inTransaction = false;
      try {
        const existing = await new Promise((res, rej) => db.get('SELECT id, rows as existing_rows, cols as existing_cols FROM layouts WHERE name = ?', [name], (err, r) => err ? rej(err) : res(r)));
        if (existing && existing.id) {
          const layoutId = existing.id;
          if (!FORCE_LAYOUT_SYNC) {
            console.log(`Layout exists: id=${layoutId} name=${name} (skipping update; set FORCE_LAYOUT_SYNC=1 or pass --force to overwrite)`);
            results.push({ name, status: 'exists', id: layoutId, rows: existing.existing_rows, cols: existing.existing_cols });
            continue; // skip destructive update unless explicitly forced
          }
          // layout exists and force sync enabled: perform an update to ensure rows/cols reflect the config
          console.log(`Layout exists: id=${layoutId} name=${name} (will upsert/update)`);
          await new Promise((resU, rejU) => db.run('UPDATE layouts SET rows = ?, cols = ? WHERE id = ?', [rows, cols, layoutId], function(err){ if (err) return rejU(err); resU(); }));
          // determine whether seats need to be recreated to match new dimensions
          const desiredSeatCount = rows * cols;
          const currentSeatCountRow = await new Promise((resS, rejS) => db.get('SELECT COUNT(*) as c FROM seats WHERE layout_id = ?', [layoutId], (err, r) => err ? rejS(err) : resS(r)));
          const currentSeatCount = currentSeatCountRow && currentSeatCountRow.c ? currentSeatCountRow.c : 0;
          if (currentSeatCount !== desiredSeatCount) {
            // remove existing seats and groups to recreate cleanly according to new rows/cols
            await new Promise((resD, rejD) => db.run('DELETE FROM seats WHERE layout_id = ?', [layoutId], function(err){ if (err) return rejD(err); resD(); }));
            await new Promise((resG, rejG) => db.run('DELETE FROM groups WHERE layout_id = ?', [layoutId], function(err){ if (err) return rejG(err); resG(); }));
            const stmt = db.prepare('INSERT INTO seats (layout_id, row, col, label, group_label, group_id, booked_by) VALUES (?, ?, ?, ?, ?, NULL, NULL)');
            let seatNum = 1;
            for (let r = 1; r <= rows; r++){
              for (let c = 1; c <= cols; c++){
                const label = String(seatNum);
                stmt.run(layoutId, r, c, label, null);
                seatNum++;
              }
            }
            await new Promise((resF) => stmt.finalize(()=>{ resF(); }));
            console.log(`Recreated seats for ${name} to match ${rows}x${cols}`);
          }
          // if groups are present in config, recreate them after cleaning (below)
          // use layoutId as the inserted/updated id for later group assignment
          // proceed without continuing so groups/labels from config are applied
        }
        // start transaction for this layout
        await new Promise((res, rej) => db.run('BEGIN TRANSACTION', err => err ? rej(err) : res()));
        inTransaction = true;
        // If layout was just created above (not existing) insert and set layoutId, otherwise read it
        let layoutId = null;
        if (existing && existing.id) {
          layoutId = existing.id;
        } else {
          layoutId = await new Promise((res, rej) => db.run('INSERT INTO layouts (name, rows, cols) VALUES (?, ?, ?)', [name, rows, cols], function(err){ if (err) return rej(err); res(this.lastID); }));
          console.log(`Created layout ${name} (id=${layoutId}) with ${rows} rows x ${cols} cols`);
        }

        // If seats already exist (from existing flow above) we may have already created them. Check and insert only if missing.
        const seatCountRow = await new Promise((res, rej) => db.get('SELECT COUNT(*) as c FROM seats WHERE layout_id = ?', [layoutId], (err, r) => err ? rej(err) : res(r)));
        const seatCountNow = seatCountRow && seatCountRow.c ? seatCountRow.c : 0;
        if (seatCountNow === 0) {
          const stmt = db.prepare('INSERT INTO seats (layout_id, row, col, label, group_label, group_id, booked_by) VALUES (?, ?, ?, ?, ?, NULL, NULL)');
          let seatNum = 1;
          for (let r = 1; r <= rows; r++){
            for (let c = 1; c <= cols; c++){
              const label = String(seatNum);
              stmt.run(layoutId, r, c, label, null);
              seatNum++;
            }
          }
          await new Promise((res) => stmt.finalize(err=>{ if (err) console.error('Error inserting seats for', name, err); else console.log(`Inserted seats for ${name}`); res(); }));
        } else {
          console.log(`Seats already present for ${name} (count=${seatCountNow})`);
        }

        // optionally apply labels from config
        if (Array.isArray(layout.labels)) {
          try {
            // fetch seat ids ordered by row,col
            const seatRows = await new Promise((res, rej) => db.all('SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId], (err, rows) => err ? rej(err) : res(rows)));
            if (seatRows.length === layout.labels.length) {
              for (let i = 0; i < seatRows.length; i++) {
                const lbl = layout.labels[i] || null;
                await new Promise((resU, rejU) => db.run('UPDATE seats SET label = ? WHERE id = ?', [lbl, seatRows[i].id], function(err){ if (err) return rejU(err); resU(); }));
              }
              console.log(`Applied ${layout.labels.length} labels for ${name}`);
            } else {
              console.warn(`Labels length (${layout.labels.length}) does not match seats (${seatRows.length}) for layout ${name}; skipping labels`);
            }
          } catch(lblErr) {
            console.warn('Failed to apply labels for', name, lblErr && lblErr.message ? lblErr.message : lblErr);
          }
        }

        // optionally create groups and assign members
        if (Array.isArray(layout.groups) && layout.groups.length) {
          try {
            // load seat ids ordered by row,col into array for index-based assignment
            const seatRows = await new Promise((res, rej) => db.all('SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId], (err, rows) => err ? rej(err) : res(rows)));
            for (const g of layout.groups) {
              const gName = g.name || null;
              const gBase = g.base || null;
              const gNum = typeof g.num === 'number' ? g.num : (g.num ? Number(g.num) : null);
              const gPrefix = g.prefix || null;
              const gData = g.data ? JSON.stringify(g.data) : null;
              // create group row
              const gid = await new Promise((resG, rejG) => db.run('INSERT INTO groups (layout_id, name, base, num, prefix, data) VALUES (?, ?, ?, ?, ?, ?)', [layoutId, gName || null, gBase, gNum, gPrefix, gData], function(err){ if (err) return rejG(err); resG(this.lastID); }));
              // assign members (members are seat indices 1-based)
              if (Array.isArray(g.members) && g.members.length) {
                for (const memberIdx of g.members) {
                  const idx = Number(memberIdx) - 1;
                  if (idx >= 0 && idx < seatRows.length) {
                    const seatId = seatRows[idx].id;
                    await new Promise((resU, rejU) => db.run('UPDATE seats SET group_label = ?, group_id = ? WHERE id = ?', [gName || null, gid, seatId], function(err){ if (err) return rejU(err); resU(); }));
                  }
                }
              }
              console.log(`Created group ${gName || ''} (id=${gid}) for ${name}`);
            }
          } catch(grErr) {
            console.warn('Failed to create groups for', name, grErr && grErr.message ? grErr.message : grErr);
          }
        }
        // commit transaction for this layout
        if (inTransaction) {
          await new Promise((res, rej) => db.run('COMMIT', err => err ? rej(err) : res()));
          inTransaction = false;
        }
        results.push({ name, status: 'created', id: layoutId, rows, cols });
      } catch(innerErr) {
        console.error(`Error handling layout ${name}:`, innerErr);
        // rollback if we started a transaction
        if (inTransaction) {
          try { await new Promise((res, rej) => db.run('ROLLBACK', err => err ? rej(err) : res())); } catch (_) {}
        }
        results.push({ name, status: 'error', error: innerErr && innerErr.message ? innerErr.message : String(innerErr) });
      }
    }
    // close after all operations
    db.close();

    // summary
    const created = results.filter(r => r.status === 'created').length;
    const existed = results.filter(r => r.status === 'exists').length;
    const errored = results.filter(r => r.status === 'error');
    console.log(`\nSummary: created=${created} existed=${existed} errors=${errored.length}`);
    if (errored.length) {
      console.warn('Errors:', errored.map(e => `${e.name}: ${e.error}`).join('; '));
    }
    
  }catch(err){
    console.error('Failed to create layouts', err);
    try{ db.close(); }catch(e){}
    process.exit(1);
  }
}

if (require.main === module) createLayout();

module.exports = { createLayout };
