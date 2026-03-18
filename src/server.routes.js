module.exports = function(app, db, logDebug){
  // helper to extract canonical group name from possible inputs
  function extractGroupName(g){
    if (!g) return null;
    if (typeof g === 'string') return g;
    if (typeof g === 'object'){
      if (g.name) return String(g.name);
      if (typeof g.id === 'number') return String(g.id);
      if (g.base) return String((g.base || '') + (typeof g.num === 'number' ? g.num : ''));
    }
    return null;
  }
  // --- Core routes from the original server.js ---
  // For brevity these are a direct, minimal extraction of the original handlers.

  app.post('/api/register', (req, res) => {
    let { name, email } = req.body || {};
    name = name ? String(name).trim() : '';
    email = email ? String(email).trim().toLowerCase() : null;
    if (!name) return res.status(400).json({ error: 'Name required' });
    if (!email) return res.status(400).json({ error: 'Email required' });
    db.get('SELECT id FROM users WHERE email = ?', [email], (err, existing) => {
      if (err) return res.status(500).json({ error: err.message });
      if (existing) return res.status(409).json({ error: 'Email already registered' });
      db.run('INSERT INTO users (name, email) VALUES (?, ?)', [name, email], function(err2) {
        if (err2) return res.status(500).json({ error: err2.message });
        req.session.userId = this.lastID;
        try { logDebug('user-registered', { userId: this.lastID, sessionId: req.sessionID }); } catch(e){}
        db.get('SELECT id, name, email, is_admin FROM users WHERE id = ?', [this.lastID], (err3, user) => {
          if (err3) return res.status(500).json({ error: err3.message });
          res.json(user);
        });
      });
    });
  });

  app.get('/api/me', (req, res) => {
    if (!req.session.userId) return res.json({ user: null });
    db.get('SELECT id, name, email, is_admin FROM users WHERE id = ?', [req.session.userId], (err, user) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!user) return res.json({ user: null });
      res.json({ user });
    });
  });

  app.post('/api/login', (req, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    db.get('SELECT id, name, email, is_admin FROM users WHERE email = ?', [email.trim().toLowerCase()], (err, user) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!user) return res.status(404).json({ error: 'User not found' });
      req.session.userId = user.id;
      try { logDebug('user-login', { userId: user.id, sessionId: req.sessionID }); } catch(e){}
      res.json(user);
    });
  });

  app.post('/api/logout', (req, res) => {
    req.session.destroy(err => {
      if (err) return res.status(500).json({ error: 'Failed to logout' });
      res.json({ success: true });
    });
  });

  // Minimal layouts listing and get (admin routes can be used as-is from original if needed)
  app.get('/api/layouts', (req, res) => {
    db.all('SELECT id, name, rows, cols FROM layouts', [], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });

  app.get('/api/layouts/:id', (req, res) => {
    const id = req.params.id;
    db.get('SELECT id, name, rows, cols FROM layouts WHERE id = ?', [id], (err, layout) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!layout) return res.status(404).json({ error: 'Layout not found' });
      db.all(`SELECT seats.id, seats.row, seats.col, seats.label, seats.group_label, seats.group_id, seats.booked_by,
                      users.name as booked_name,
                      groups.id as grp_id, groups.name as grp_name, groups.base as grp_base, groups.num as grp_num, groups.prefix as grp_prefix, groups.data as grp_data
              FROM seats
              LEFT JOIN users ON seats.booked_by = users.id
              LEFT JOIN groups ON seats.group_id = groups.id
              WHERE seats.layout_id = ?
              ORDER BY seats.row, seats.col`, [id], (err2, seats) => {
        if (err2) return res.status(500).json({ error: err2.message });
        const mapped = (seats || []).map(s => {
          const seat = { id: s.id, row: s.row, col: s.col, label: s.label, booked_by: s.booked_by, booked_name: s.booked_name };
          if (s.grp_id) {
            let data = null;
            try { data = s.grp_data ? JSON.parse(s.grp_data) : null; } catch(e){ data = null; }
            seat.group = { id: s.grp_id, name: s.grp_name, base: s.grp_base, num: typeof s.grp_num === 'number' ? s.grp_num : (s.grp_num ? Number(s.grp_num) : null), prefix: s.grp_prefix, data };
          } else {
            seat.group = null;
          }
          return seat;
        });
        res.json({ layout, seats: mapped });
      });
    });
  });

  // DEV: promote a user to admin by email (for setup/testing only)
  app.post('/api/dev/promote-admin', (req, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    db.run('UPDATE users SET is_admin = 1 WHERE email = ?', [email.trim().toLowerCase()], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'User not found' });
      res.json({ success: true, email });
    });
  });

  // Admin helper middleware
  function requireAdmin(req, res, next){
    if (!req.session.userId) return res.status(401).json({ error: 'Authentication required' });
    db.get('SELECT is_admin FROM users WHERE id = ?', [req.session.userId], (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!row || !row.is_admin) return res.status(403).json({ error: 'Admin required' });
      next();
    });
  }

  // Admin: create an invite token
  app.post('/api/admin/invites', requireAdmin, (req, res) => {
    const { expires, layoutId, kind } = req.body; // kind: 'booking' or 'admin'
    const crypto = require('crypto');
    const token = crypto.randomBytes(8).toString('hex');
    const createdBy = req.session.userId;
    db.run('INSERT INTO invites (token, created_by, layout_id, kind) VALUES (?, ?, ?, ?)', [token, createdBy, layoutId || null, kind || 'booking'], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, token });
    });
  });

  // Admin: list invites
  app.get('/api/admin/invites', requireAdmin, (req, res) => {
    db.all(`SELECT invites.id, invites.token, invites.created_by, invites.used_by, invites.used_at, invites.created_at, invites.layout_id, layouts.name as layout_name
            FROM invites
            LEFT JOIN layouts ON invites.layout_id = layouts.id
            ORDER BY invites.id DESC`, [], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });

  // Admin: revoke/delete invite
  app.delete('/api/admin/invites/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    db.run('DELETE FROM invites WHERE id = ?', [id], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    });
  });

  // Claim an invite (user must be logged in)
  app.post('/api/claim-invite', (req, res) => {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'token required' });
    if (!req.session.userId) return res.status(401).json({ error: 'Login required to claim invite' });
    const uid = req.session.userId;
    db.get('SELECT id, used_by, kind FROM invites WHERE token = ?', [token], (err, invite) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!invite) return res.status(404).json({ error: 'Invite not found' });
      if (invite.used_by) return res.status(409).json({ error: 'Invite already used' });
      db.serialize(() => {
        db.run('UPDATE invites SET used_by = ?, used_at = datetime(\'now\') WHERE id = ?', [uid, invite.id]);
        if (invite.kind === 'admin') {
          db.run('UPDATE users SET is_admin = 1 WHERE id = ?', [uid], function(err2) {
            if (err2) return res.status(500).json({ error: err2.message });
            res.json({ success: true, promoted: true });
          });
        } else {
          res.json({ success: true, promoted: false });
        }
      });
    });
  });

  // Admin: list all bookings (seats with booker info)
  app.get('/api/admin/bookings', requireAdmin, (req, res) => {
    db.all(`SELECT seats.id as seat_id, seats.layout_id, seats.row, seats.col, seats.label, seats.group_label, seats.booked_by, users.name as booked_name, layouts.name as layout_name
            FROM seats
            LEFT JOIN users ON seats.booked_by = users.id
            LEFT JOIN layouts ON seats.layout_id = layouts.id
            WHERE seats.booked_by IS NOT NULL
            ORDER BY layouts.id, seats.row, seats.col`, [], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });

  // Admin: unbook any seat
  app.post('/api/admin/unbook', requireAdmin, (req, res) => {
    const { seatId } = req.body;
    if (!seatId) return res.status(400).json({ error: 'seatId required' });
    db.run('UPDATE seats SET booked_by = NULL WHERE id = ?', [seatId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, seatId });
    });
  });

  // Admin: list layouts with metadata
  app.get('/api/admin/layouts', requireAdmin, (req, res) => {
    db.all('SELECT id, name, rows, cols, max_per_user FROM layouts ORDER BY id', [], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    });
  });

  // Admin: get layout with seats
  app.get('/api/admin/layouts/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    db.get('SELECT id, name, rows, cols, max_per_user FROM layouts WHERE id = ?', [id], (err, layout) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!layout) return res.status(404).json({ error: 'Layout not found' });
      db.all(`SELECT seats.id, seats.row, seats.col, seats.label, seats.group_label, seats.group_id, seats.booked_by,
                      groups.id as grp_id, groups.name as grp_name, groups.base as grp_base, groups.num as grp_num, groups.prefix as grp_prefix, groups.data as grp_data
              FROM seats
              LEFT JOIN groups ON seats.group_id = groups.id
              WHERE seats.layout_id = ?
              ORDER BY seats.row, seats.col`, [id], (err2, seats) => {
        if (err2) return res.status(500).json({ error: err2.message });
        db.all('SELECT id, name, base, num, prefix, data FROM groups WHERE layout_id = ? ORDER BY id', [id], (errG, groups) => {
          if (errG) return res.status(500).json({ error: errG.message });
          const mapped = (seats || []).map(s => {
            const seat = { id: s.id, row: s.row, col: s.col, label: s.label, booked_by: s.booked_by };
            if (s.grp_id) {
              let data = null;
              try { data = s.grp_data ? JSON.parse(s.grp_data) : null; } catch(e){ data = null; }
              seat.group = { id: s.grp_id, name: s.grp_name, base: s.grp_base, num: typeof s.grp_num === 'number' ? s.grp_num : (s.grp_num ? Number(s.grp_num) : null), prefix: s.grp_prefix, data };
            } else {
              seat.group = null;
            }
            return seat;
          });
          res.json({ layout, seats: mapped, groups });
        });
      });
    });
  });

  // Admin: update layout metadata
  app.put('/api/admin/layouts/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    const { name, maxPerUser } = req.body;
    if (!name && typeof maxPerUser === 'undefined') return res.status(400).json({ error: 'name or maxPerUser required' });
    db.run('UPDATE layouts SET name = COALESCE(?, name), max_per_user = ? WHERE id = ?', [name || null, typeof maxPerUser === 'number' ? maxPerUser : null, id], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, id });
    });
  });

  // Admin: relabel seats for a layout (labels array must match rows*cols)
  app.post('/api/admin/layouts/:id/relabel', requireAdmin, (req, res) => {
    const id = req.params.id;
    const { labels } = req.body;
    if (!Array.isArray(labels)) return res.status(400).json({ error: 'labels array required' });
    db.get('SELECT rows, cols FROM layouts WHERE id = ?', [id], (err, layout) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!layout) return res.status(404).json({ error: 'Layout not found' });
      const expected = layout.rows * layout.cols;
      if (labels.length !== expected) return res.status(400).json({ error: `labels length ${labels.length} does not match rows*cols (${expected})` });
      db.serialize(() => {
        const stmt = db.prepare('UPDATE seats SET label = ? WHERE id = ? AND layout_id = ?');
        db.all('SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [id], (err2, seats) => {
          if (err2) return res.status(500).json({ error: err2.message });
          if (seats.length !== expected) return res.status(500).json({ error: 'seat count mismatch' });
          for (let i = 0; i < seats.length; i++) {
            stmt.run(String(labels[i]), seats[i].id, id);
          }
          stmt.finalize(err3 => {
            if (err3) return res.status(500).json({ error: err3.message });
            res.json({ success: true });
          });
        });
      });
    });
  });

  // Admin: replace layout seats using a grid definition (cells array)
  app.post('/api/admin/layouts/:id/grid', requireAdmin, (req, res) => {
    const id = req.params.id;
    const { rows, cols, cells, groupMeta } = req.body;
    if (!Number.isInteger(rows) || !Number.isInteger(cols)) return res.status(400).json({ error: 'rows and cols must be integers' });
    if (!Array.isArray(cells)) return res.status(400).json({ error: 'cells array required' });
    if (cells.length !== rows * cols) return res.status(400).json({ error: `cells length ${cells.length} does not match rows*cols (${rows*cols})` });

    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      db.run('UPDATE layouts SET rows = ?, cols = ? WHERE id = ?', [rows, cols, id]);
      // sync groups: create or update groups for this layout based on provided groupMeta and cells
      // Accept seat.group as either a string name or an object { name, base, num, prefix, data }.
      const mergedGroupMeta = (groupMeta && typeof groupMeta === 'object') ? Object.assign({}, groupMeta) : {};
      const groupNames = new Set();
      Object.keys(mergedGroupMeta).forEach(k => { if (k) groupNames.add(String(k)); });
      cells.forEach(v => {
        if (v && typeof v === 'object' && v.group) {
          const g = v.group;
          if (g && typeof g === 'object') {
            let name = null;
            if (g.name) name = String(g.name);
            else if (typeof g.id === 'number') name = String(g.id);
            else if (g.base) name = String((g.base || '') + (typeof g.num === 'number' ? g.num : ''));
            if (name) {
              groupNames.add(name);
              if (!mergedGroupMeta[name]) {
                mergedGroupMeta[name] = { base: g.base || null, num: typeof g.num === 'number' ? g.num : null, prefix: g.prefix || null, data: g.data || null };
              }
            }
          } else {
            groupNames.add(String(g));
          }
        }
      });

      // load existing groups for layout into map
      const groupMap = {}; // persistedName -> id
      const nameMapping = {}; // originalName -> { name: persistedName, id }
      db.all('SELECT id, name FROM groups WHERE layout_id = ?', [id], (errG, existingGroups) => {
        if (errG) { db.run('ROLLBACK'); return res.status(500).json({ error: errG.message }); }
        (existingGroups || []).forEach(g => { groupMap[g.name] = g.id; });

        // insert any missing groups and update metadata
        const groupNamesArr = Array.from(groupNames);
        const crypto = require('crypto');
        const isTempName = (n, gm) => { if (!n) return false; if (String(n).startsWith('Table_auto_')) return true; if (gm && (gm.temp === true)) return true; return false; };

        const insertNextGroup = (i) => {
          if (i >= groupNamesArr.length) return insertSeats();
          const origName = groupNamesArr[i];
          // if this group already exists in DB by the same name, update metadata and record mapping
          if (groupMap[origName]) {
            const existingId = groupMap[origName];
            nameMapping[origName] = { name: origName, id: existingId };
            if (mergedGroupMeta && mergedGroupMeta[origName]) {
              const gm = mergedGroupMeta[origName];
              db.run('UPDATE groups SET base = ?, num = ?, prefix = ?, data = ? WHERE id = ?', [gm.base || null, typeof gm.num === 'number' ? gm.num : null, gm.prefix || null, gm.data ? JSON.stringify(gm.data) : null, existingId], () => insertNextGroup(i+1));
            } else insertNextGroup(i+1);
            return;
          }
          // determine persisted name: if client-provided name looks temporary, generate UUID; otherwise preserve
          const gm = (mergedGroupMeta && mergedGroupMeta[origName]) || {};
          let persistedName = origName;
          if (isTempName(origName, gm) || !origName) {
            try { persistedName = (crypto.randomUUID && typeof crypto.randomUUID === 'function') ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'); } catch(e) { persistedName = crypto.randomBytes(16).toString('hex'); }
          }
          // before inserting, try to find an existing group with the same layout_id + base + num to avoid UNIQUE constraint
          const toInsert = gm || {};
          const baseVal = toInsert.base || null;
          const numVal = (typeof toInsert.num === 'number') ? toInsert.num : null;
          if (baseVal !== null && numVal !== null) {
            db.get('SELECT id, name FROM groups WHERE layout_id = ? AND base IS ? AND num IS ?', [id, baseVal, numVal], (errFind, found) => {
              if (errFind) { db.run('ROLLBACK'); return res.status(500).json({ error: errFind.message }); }
              if (found && found.id) {
                // reuse existing group row
                groupMap[found.name] = found.id;
                nameMapping[origName] = { name: found.name, id: found.id };
                // also update metadata if provided
                if (mergedGroupMeta && mergedGroupMeta[origName]) {
                  const gm2 = mergedGroupMeta[origName];
                  db.run('UPDATE groups SET prefix = ?, data = ? WHERE id = ?', [gm2.prefix || null, gm2.data ? JSON.stringify(gm2.data) : null, found.id], () => insertNextGroup(i+1));
                } else insertNextGroup(i+1);
                return;
              }
              // not found, safe to insert
              db.run('INSERT INTO groups (layout_id, name, base, num, prefix, data) VALUES (?, ?, ?, ?, ?, ?)', [id, persistedName, baseVal, numVal, toInsert.prefix || null, toInsert.data ? JSON.stringify(toInsert.data) : null], function(errI) {
                if (errI) { db.run('ROLLBACK'); return res.status(500).json({ error: errI.message }); }
                const newId = this.lastID;
                groupMap[persistedName] = newId;
                nameMapping[origName] = { name: persistedName, id: newId };
                insertNextGroup(i+1);
              });
            });
          } else {
            // missing base/num to dedupe by numeric identity — try prefix+data heuristics before inserting
            const prefVal = toInsert.prefix || null;
            const dataVal = toInsert.data ? JSON.stringify(toInsert.data) : null;
            db.all('SELECT id, name, prefix, data FROM groups WHERE layout_id = ? AND prefix IS ?', [id, prefVal], (errFind2, candidates) => {
              if (errFind2) { db.run('ROLLBACK'); return res.status(500).json({ error: errFind2.message }); }
              let reused = null;
              if (candidates && candidates.length) {
                for (const cand of candidates) {
                  const candData = cand.data || null;
                  // exact JSON match preferred
                  if (dataVal !== null && candData !== null) {
                    if (candData === dataVal) { reused = cand; break; }
                  } else if (dataVal === null && candData === null) {
                    // both null -> assume match on prefix alone
                    reused = cand; break;
                  }
                }
              }
              if (reused) {
                groupMap[reused.name] = reused.id;
                nameMapping[origName] = { name: reused.name, id: reused.id };
                if (mergedGroupMeta && mergedGroupMeta[origName]) {
                  const gm2 = mergedGroupMeta[origName];
                  db.run('UPDATE groups SET base = ?, num = ?, prefix = ?, data = ? WHERE id = ?', [gm2.base || null, typeof gm2.num === 'number' ? gm2.num : null, gm2.prefix || null, gm2.data ? JSON.stringify(gm2.data) : null, reused.id], () => insertNextGroup(i+1));
                } else insertNextGroup(i+1);
                return;
              }
              // no candidate found — insert new group row
              db.run('INSERT INTO groups (layout_id, name, base, num, prefix, data) VALUES (?, ?, ?, ?, ?, ?)', [id, persistedName, toInsert.base || null, typeof toInsert.num === 'number' ? toInsert.num : null, toInsert.prefix || null, toInsert.data ? JSON.stringify(toInsert.data) : null], function(errI) {
                if (errI) { db.run('ROLLBACK'); return res.status(500).json({ error: errI.message }); }
                const newId = this.lastID;
                groupMap[persistedName] = newId;
                nameMapping[origName] = { name: persistedName, id: newId };
                insertNextGroup(i+1);
              });
            });
          }
        };

        insertNextGroup(0);

        function insertSeats(){
          db.run('DELETE FROM seats WHERE layout_id = ?', [id]);
          const stmt = db.prepare('INSERT INTO seats (layout_id, row, col, label, group_label, group_id) VALUES (?, ?, ?, ?, ?, ?)');
          let idx = 0;
          for (let r = 1; r <= rows; r++) {
            for (let c = 1; c <= cols; c++) {
              const val = cells[idx++];
              if (val !== null && typeof val !== 'undefined') {
                let label = null, group = null, gid = null;
                if (typeof val === 'object') {
                  label = val.label || null;
                  if (val.group && typeof val.group === 'object') {
                    const g = val.group;
                    if (g.name) group = String(g.name);
                    else if (typeof g.id === 'number') group = String(g.id);
                    else if (g.base) group = String((g.base || '') + (typeof g.num === 'number' ? g.num : ''));
                  } else {
                    group = val.group || val.group_label || null;
                  }
                } else { label = String(val); }
                if (group) {
                  const key = extractGroupName(group) || (typeof group === 'string' ? group : null);
                  // map original client name to persistedName if present
                  let persisted = key;
                  if (nameMapping && nameMapping[key]) persisted = nameMapping[key].name;
                  gid = persisted ? (groupMap[persisted] || null) : null;
                  group = persisted;
                }
                stmt.run(id, r, c, label, group, gid);
              }
            }
          }
          stmt.finalize(err => {
            if (err) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: err.message });
            }
            db.run('COMMIT');
            res.json({ success: true, nameMapping });
          });
        }
      });
    });
  });

  // Admin: delete layout and its seats
  app.delete('/api/admin/layouts/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    db.serialize(() => {
      db.run('DELETE FROM seats WHERE layout_id = ?', [id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        db.run('DELETE FROM layouts WHERE id = ?', [id], function(err2) {
          if (err2) return res.status(500).json({ error: err2.message });
          res.json({ success: true });
        });
      });
    });
  });

  // Admin: delete a group and its seats for a layout
  app.delete('/api/admin/layouts/:id/groups/:name', requireAdmin, (req, res) => {
    const id = req.params.id;
    const name = req.params.name;
    if (!name) return res.status(400).json({ error: 'group name required' });
    db.get('SELECT id FROM groups WHERE layout_id = ? AND name = ?', [id, name], (err, grp) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!grp) return res.status(404).json({ error: 'Group not found' });
      const gid = grp.id;
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        db.run('DELETE FROM seats WHERE layout_id = ? AND group_id = ?', [id, gid], function(err2){
          if (err2) { db.run('ROLLBACK'); return res.status(500).json({ error: err2.message }); }
          db.run('DELETE FROM groups WHERE id = ?', [gid], function(err3){
            if (err3) { db.run('ROLLBACK'); return res.status(500).json({ error: err3.message }); }
            db.run('COMMIT');
            res.json({ success: true });
          });
        });
      });
    });
  });

  // Create a layout (rows, cols)
  app.post('/api/layouts', (req, res) => {
    const { name, rows, cols, labels, maxPerUser } = req.body;
    if (!name || !rows || !cols) return res.status(400).json({ error: 'name, rows and cols required' });
    if (labels && Array.isArray(labels)) {
      const expected = Number(rows) * Number(cols);
      if (labels.length !== expected) return res.status(400).json({ error: `labels length ${labels.length} does not match rows*cols (${expected})` });
    }
    db.run('INSERT INTO layouts (name, rows, cols, max_per_user) VALUES (?, ?, ?, ?)', [name, rows, cols, maxPerUser || null], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const layoutId = this.lastID;
      const useLabels = Array.isArray(labels) ? labels : null;
      // collect groups mentioned in labels
      const groupNames = new Set();
      if (useLabels) {
        for (let i=0;i<useLabels.length;i++){
          const v = useLabels[i];
          if (v && typeof v === 'object' && v.group) {
            const gn = extractGroupName(v.group);
            if (gn) groupNames.add(gn);
          }
        }
      }
      // insert groups and build map
      const groupMap = {};
      const groupArr = Array.from(groupNames);
      const insertGroupNext = (i) => {
        if (i >= groupArr.length) return insertSeats();
        const name = groupArr[i];
        db.get('SELECT id FROM groups WHERE layout_id = ? AND name = ?', [layoutId, name], (errG, existing) => {
          if (errG) return res.status(500).json({ error: errG.message });
          if (existing && existing.id) { groupMap[name] = existing.id; insertGroupNext(i+1); }
          else {
            db.run('INSERT INTO groups (layout_id, name) VALUES (?, ?)', [layoutId, name], function(errI){ if (errI) return res.status(500).json({ error: errI.message }); groupMap[name] = this.lastID; insertGroupNext(i+1); });
          }
        });
      };
      insertGroupNext(0);

      function insertSeats(){
        const stmt = db.prepare('INSERT INTO seats (layout_id, row, col, label, group_label, group_id) VALUES (?, ?, ?, ?, ?, ?)');
        let seatNum = 1;
        for (let r = 1; r <= rows; r++) {
          for (let c = 1; c <= cols; c++) {
            const idx = (r-1)*cols + (c-1);
            let label = null, group = null, gid = null;
            if (useLabels && useLabels[idx]) {
              const v = useLabels[idx];
              if (typeof v === 'object') { label = v.label || String(seatNum); group = v.group || v.group_label || null; }
              else { label = String(v); }
            } else {
              label = String(seatNum);
            }
            if (group) {
              const key = extractGroupName(group) || (typeof group === 'string' ? group : null);
              gid = key ? (groupMap[key] || null) : null;
            }
            stmt.run(layoutId, r, c, label, group, gid);
            seatNum++;
          }
        }
        stmt.finalize(err2 => {
          if (err2) return res.status(500).json({ error: err2.message });
          res.json({ id: layoutId, name, rows, cols });
        });
      }
    });
  });

  // Book multiple seats in one request
  app.post('/api/layouts/:id/book-multiple', (req, res) => {
    const layoutId = req.params.id;
    const { seatIds } = req.body;
    const userId = req.session.userId;
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    if (!Array.isArray(seatIds) || seatIds.length === 0) return res.status(400).json({ error: 'seatIds array required' });

    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      const results = [];
      const bookedIds = [];
      let pending = seatIds.length;

      seatIds.forEach(seatId => {
        db.run('UPDATE seats SET booked_by = ? WHERE id = ? AND layout_id = ? AND booked_by IS NULL', [userId, seatId, layoutId], function(err) {
          if (err) {
            results.push({ seatId, status: 'error', error: err.message });
            if (--pending === 0) {
              db.run('COMMIT');
              res.json({ results });
            }
            return;
          }
          if (this.changes === 0) {
            db.get('SELECT booked_by FROM seats WHERE id = ? AND layout_id = ?', [seatId, layoutId], (err2, row) => {
              if (err2) results.push({ seatId, status: 'error', error: err2.message });
              else if (!row) results.push({ seatId, status: 'not_found' });
              else results.push({ seatId, status: 'already_booked', booked_by: row.booked_by });
              if (--pending === 0) {
                db.run('COMMIT');
                res.json({ results });
              }
            });
            } else {
            results.push({ seatId, status: 'booked' });
            bookedIds.push(seatId);
            if (--pending === 0) {
              // fetch updated seat objects for bookedIds and include them in response
              if (bookedIds.length) {
                const placeholders = bookedIds.map(()=>'?').join(',');
                db.all(`SELECT seats.id, seats.row, seats.col, seats.label, seats.group_label, seats.group_id, seats.booked_by,
                                users.name as booked_name,
                                groups.id as grp_id, groups.name as grp_name, groups.base as grp_base, groups.num as grp_num, groups.prefix as grp_prefix, groups.data as grp_data
                        FROM seats
                        LEFT JOIN users ON seats.booked_by = users.id
                        LEFT JOIN groups ON seats.group_id = groups.id
                        WHERE seats.id IN (${placeholders})`, bookedIds, (errS, rowsS) => {
                  db.run('COMMIT');
                  if (!errS && rowsS && rowsS.length) {
                    const seatMap = {};
                    rowsS.forEach(s => {
                      let data = null;
                      try { data = s.grp_data ? JSON.parse(s.grp_data) : null; } catch(e){ data = null; }
                      seatMap[s.id] = { id: s.id, row: s.row, col: s.col, label: s.label, booked_by: s.booked_by, booked_name: s.booked_name, group: s.grp_id ? { id: s.grp_id, name: s.grp_name, base: s.grp_base, num: typeof s.grp_num === 'number' ? s.grp_num : (s.grp_num ? Number(s.grp_num) : null), prefix: s.grp_prefix, data } : null };
                    });
                    const enriched = results.map(r => {
                      if (r.status === 'booked' && seatMap[r.seatId]) return Object.assign({}, r, { seat: seatMap[r.seatId] });
                      return r;
                    });
                    res.json({ results: enriched });
                  } else {
                    res.json({ results });
                  }
                });
              } else {
                db.run('COMMIT');
                res.json({ results });
              }
            }
          }
        });
      });
    });
  });

  // Book a seat
  app.post('/api/layouts/:id/book', (req, res) => {
    const layoutId = req.params.id;
    const { userId: bodyUserId, seatId } = req.body;
    const userId = req.session.userId || bodyUserId;
    if (!userId || !seatId) return res.status(400).json({ error: 'userId (or active session) and seatId required' });

    db.get('SELECT max_per_user FROM layouts WHERE id = ?', [layoutId], (err, layout) => {
      if (err) return res.status(500).json({ error: err.message });
      const limit = layout ? layout.max_per_user : null;
      if (limit) {
        db.get('SELECT COUNT(*) as cnt FROM seats WHERE layout_id = ? AND booked_by = ?', [layoutId, userId], (err2, row) => {
          if (err2) return res.status(500).json({ error: err2.message });
          if (row.cnt >= limit) return res.status(403).json({ error: 'Per-user seat limit reached' });
          doSingleBook();
        });
      } else doSingleBook();

      function doSingleBook(){
        // Make booking atomic: start an immediate transaction to prevent concurrent per-user limit races
        db.serialize(() => {
          db.run('BEGIN IMMEDIATE', (errBegin) => {
            if (errBegin) return res.status(500).json({ error: errBegin.message });
            // re-check per-user limit inside transaction
            const doChecks = () => {
              db.get('SELECT booked_by FROM seats WHERE id = ? AND layout_id = ?', [seatId, layoutId], (err3, seat) => {
                if (err3) { db.run('ROLLBACK'); return res.status(500).json({ error: err3.message }); }
                if (!seat) { db.run('ROLLBACK'); return res.status(404).json({ error: 'Seat not found' }); }
                if (seat.booked_by) { db.run('ROLLBACK'); return res.status(409).json({ error: 'Seat already booked' }); }

                db.run('UPDATE seats SET booked_by = ? WHERE id = ? AND layout_id = ?', [userId, seatId, layoutId], function(err4) {
                  if (err4) { db.run('ROLLBACK'); return res.status(500).json({ error: err4.message }); }
                  // fetch and return the updated seat object, then commit
                  db.get(`SELECT seats.id, seats.row, seats.col, seats.label, seats.group_label, seats.group_id, seats.booked_by,
                                 users.name as booked_name,
                                 groups.id as grp_id, groups.name as grp_name, groups.base as grp_base, groups.num as grp_num, groups.prefix as grp_prefix, groups.data as grp_data
                          FROM seats
                          LEFT JOIN users ON seats.booked_by = users.id
                          LEFT JOIN groups ON seats.group_id = groups.id
                          WHERE seats.id = ? AND seats.layout_id = ?`, [seatId, layoutId], (errS, s) => {
                    if (errS) { db.run('ROLLBACK'); return res.status(500).json({ error: errS.message }); }
                    if (!s) { db.run('ROLLBACK'); return res.status(404).json({ error: 'Seat not found after booking' }); }
                    let data = null;
                    try { data = s.grp_data ? JSON.parse(s.grp_data) : null; } catch(e){ data = null; }
                    const seatObj = { id: s.id, row: s.row, col: s.col, label: s.label, booked_by: s.booked_by, booked_name: s.booked_name, group: s.grp_id ? { id: s.grp_id, name: s.grp_name, base: s.grp_base, num: typeof s.grp_num === 'number' ? s.grp_num : (s.grp_num ? Number(s.grp_num) : null), prefix: s.grp_prefix, data } : null };
                    db.run('COMMIT', (errC) => {
                      if (errC) return res.status(500).json({ error: errC.message });
                      res.json({ success: true, seat: seatObj });
                    });
                  });
                });
              });
            };

            if (limit) {
              db.get('SELECT COUNT(*) as cnt FROM seats WHERE layout_id = ? AND booked_by = ?', [layoutId, userId], (err2, row) => {
                if (err2) { db.run('ROLLBACK'); return res.status(500).json({ error: err2.message }); }
                if (row.cnt >= limit) { db.run('ROLLBACK'); return res.status(403).json({ error: 'Per-user seat limit reached' }); }
                doChecks();
              });
            } else {
              doChecks();
            }
          });
        });
      }
    });
  });
};
