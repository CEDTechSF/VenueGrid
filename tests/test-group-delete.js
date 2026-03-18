const assert = require('assert');
const request = require('supertest');
const express = require('express');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();

const serverRoutes = require('../src/server.routes');

function dbRun(db, sql, params=[]) {
  return new Promise((resolve, reject) => db.run(sql, params, function(err){ if (err) reject(err); else resolve(this); }));
}
function dbAll(db, sql, params=[]) {
  return new Promise((resolve, reject) => db.all(sql, params, (err, rows) => { if (err) reject(err); else resolve(rows); }));
}
function dbGet(db, sql, params=[]) {
  return new Promise((resolve, reject) => db.get(sql, params, (err, row) => { if (err) reject(err); else resolve(row); }));
}

describe('Group delete and multi-mapping integration', function(){
  this.timeout(5000);
  let app, agent, db;

  before(async () => {
    db = new sqlite3.Database(':memory:');
    const schema = `
      CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, is_admin INTEGER DEFAULT 0);
      CREATE TABLE layouts (id INTEGER PRIMARY KEY, name TEXT, rows INTEGER, cols INTEGER, max_per_user INTEGER);
      CREATE TABLE groups (id INTEGER PRIMARY KEY, layout_id INTEGER, name TEXT, base TEXT, num INTEGER, prefix TEXT, data TEXT);
      CREATE TABLE seats (id INTEGER PRIMARY KEY, layout_id INTEGER, row INTEGER, col INTEGER, label TEXT, group_label TEXT, group_id INTEGER, booked_by INTEGER);
      CREATE TABLE invites (id INTEGER PRIMARY KEY, token TEXT, created_by INTEGER, used_by INTEGER, used_at TEXT, created_at TEXT, layout_id INTEGER, kind TEXT);
    `;
    const stmts = schema.split(';').map(s=>s.trim()).filter(s=>s.length);
    for (const s of stmts) await dbRun(db, s + ';');

    app = express();
    app.use(express.json());
    app.use(session({ secret: 'test-secret', resave: false, saveUninitialized: true }));
    serverRoutes(app, db, ()=>{});
    agent = request.agent(app);
  });

  after(() => { try{ db.close(); }catch(e){} });

  it('maps multiple temp group names and persists them', async () => {
    const reg = await agent.post('/api/register').send({ name: 'A', email: 'a+multi@test' });
    assert(reg.body && reg.body.id, 'register ok');
    await dbRun(db, 'UPDATE users SET is_admin = 1 WHERE id = ?', [reg.body.id]);
    const layout = await agent.post('/api/layouts').send({ name: 'L1', rows: 2, cols: 2 });
    assert(layout.body && layout.body.id, 'layout created');
    const layoutId = layout.body.id;

    const t1 = 'Table_auto_x1';
    const t2 = 'Table_auto_x2';
    const cells = [ { label: '1', group: { name: t1, base: 'Table', num: 1 } }, { label: '2', group: { name: t2, base: 'Table', num: 2 } }, null, null ];
    const save = await agent.post(`/api/admin/layouts/${layoutId}/grid`).send({ rows:2, cols:2, cells, groupMeta: { [t1]: { base: 'Table', num:1 }, [t2]: { base: 'Table', num:2 } } });
    assert(save.body && save.body.success, 'save ok');
    const mapping = save.body.nameMapping;
    assert(mapping && mapping[t1] && mapping[t2], 'both mappings present');
    // verify seats reference group ids
    const seats = await dbAll(db, 'SELECT label, group_id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId]);
    const s1 = seats[0], s2 = seats[1];
    assert(s1.group_id === mapping[t1].id && s2.group_id === mapping[t2].id, 'seats reference correct group ids');
  });

  it('deletes persisted group and its seats', async () => {
    const reg = await agent.post('/api/register').send({ name: 'B', email: 'b+del@test' });
    assert(reg.body && reg.body.id);
    await dbRun(db, 'UPDATE users SET is_admin = 1 WHERE id = ?', [reg.body.id]);
    const layout = await agent.post('/api/layouts').send({ name: 'L2', rows: 1, cols: 2 });
    const layoutId = layout.body.id;
    const temp = 'Table_auto_del';
    const cells = [ { label: '1', group: { name: temp, base: 'Table', num: 1 } }, { label: '2', group: null } ];
    const save = await agent.post(`/api/admin/layouts/${layoutId}/grid`).send({ rows:1, cols:2, cells, groupMeta: { [temp]: { base: 'Table', num: 1 } } });
    const mapping = save.body.nameMapping;
    const persisted = mapping[temp];
    // delete via admin route using persisted name
    const delRes = await agent.delete(`/api/admin/layouts/${layoutId}/groups/${encodeURIComponent(persisted.name)}`);
    assert(delRes.body && delRes.body.success, 'delete returned success');
    // group row should be gone
    const g = await dbGet(db, 'SELECT id FROM groups WHERE id = ?', [persisted.id]);
    assert(!g, 'group removed');
    // seats referencing that group should be deleted (count 0 for that group_id)
    const seats = await dbGet(db, 'SELECT COUNT(*) as cnt FROM seats WHERE group_id = ?', [persisted.id]);
    assert(seats && seats.cnt === 0, 'seats for group removed');
  });

  it('returns 404 when deleting unknown group', async () => {
    const reg = await agent.post('/api/register').send({ name: 'C', email: 'c+404@test' });
    assert(reg.body && reg.body.id);
    await dbRun(db, 'UPDATE users SET is_admin = 1 WHERE id = ?', [reg.body.id]);
    const layout = await agent.post('/api/layouts').send({ name: 'L3', rows:1, cols:1 });
    const layoutId = layout.body.id;
    const res = await agent.delete(`/api/admin/layouts/${layoutId}/groups/no-such-group`);
    assert(res.status === 404, '404 for unknown group');
  });

});
