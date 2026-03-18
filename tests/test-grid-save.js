const assert = require('assert');
const request = require('supertest');
const express = require('express');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();

const serverRoutes = require('../src/server.routes');

function dbRun(db, sql, params=[]) {
  return new Promise((resolve, reject) => db.run(sql, params, function(err){ if (err) reject(err); else resolve(this); }));
}
function dbGet(db, sql, params=[]) {
  return new Promise((resolve, reject) => db.get(sql, params, (err, row) => { if (err) reject(err); else resolve(row); }));
}

describe('Grid-save mapping integration', function(){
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
    // sqlite3 run doesn't accept multiple statements at once reliably; run each separately
    const stmts = schema.split(';').map(s=>s.trim()).filter(s=>s.length);
    for (const s of stmts) {
      await dbRun(db, s + ';');
    }

    app = express();
    app.use(express.json());
    app.use(session({ secret: 'test-secret', resave: false, saveUninitialized: true }));
    // mount routes
    serverRoutes(app, db, ()=>{});
    agent = request.agent(app);
  });

  after(() => {
    try{ db.close(); }catch(e){}
  });

  it('creates mapping for temporary client group names and persists groups/seats', async () => {
    // register a user (will set session userId)
    const email = 'tester@example.test';
    const regRes = await agent.post('/api/register').send({ name: 'Tester', email });
    assert(regRes.body && regRes.body.id, 'registered user returned id');
    const uid = regRes.body.id;
    // promote to admin in DB so admin routes are available
    await dbRun(db, 'UPDATE users SET is_admin = 1 WHERE id = ?', [uid]);

    // create a public layout
    const layoutRes = await agent.post('/api/layouts').send({ name: 'Tst', rows: 2, cols: 2 });
    if (!(layoutRes.body && layoutRes.body.id)) {
      console.error('layoutRes status', layoutRes.status, 'body:', layoutRes.body);
    }
    assert(layoutRes.body && layoutRes.body.id, 'layout created');
    const layoutId = layoutRes.body.id;

    // craft a cells array with a temporary client group key
    const tempKey = 'Table_auto_999';
    const cells = [ { label: '1', group: { name: tempKey, base: 'Table', num: 1 } }, null, null, null ];

    const saveRes = await agent.post(`/api/admin/layouts/${layoutId}/grid`).send({ rows: 2, cols: 2, cells, groupMeta: { [tempKey]: { base: 'Table', num: 1 } } });
    assert(saveRes.body && saveRes.body.success === true, 'save returned success');
    const mapping = saveRes.body.nameMapping;
    assert(mapping && mapping[tempKey], 'mapping for tempKey present');
    assert(mapping[tempKey].id, 'mapping contains id');

    // verify groups row exists in DB
    const gRow = await dbGet(db, 'SELECT id, name, layout_id FROM groups WHERE id = ?', [mapping[tempKey].id]);
    assert(gRow && String(gRow.name) === String(mapping[tempKey].name) && gRow.layout_id === layoutId, 'persisted group exists');

    // verify seat references group_id
    const seatRow = await dbGet(db, 'SELECT label, group_label, group_id FROM seats WHERE layout_id = ? AND row = 1 AND col = 1', [layoutId]);
    assert(seatRow && seatRow.group_id === mapping[tempKey].id, 'seat persisted with correct group_id');
  });

});
