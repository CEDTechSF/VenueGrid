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

describe('Booking responses and concurrency', function(){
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

  it('single book returns updated seat object', async () => {
    const reg = await agent.post('/api/register').send({ name: 'BK', email: 'bk+one@test' });
    assert(reg.body && reg.body.id);
    const layout = await agent.post('/api/layouts').send({ name: 'Book1', rows:1, cols:2 });
    const layoutId = layout.body.id;
    const seats = await dbAll(db, 'SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId]);
    assert(seats && seats.length >= 1);
    const seatId = seats[0].id;
    const res = await agent.post(`/api/layouts/${layoutId}/book`).send({ seatId });
    assert(res.body && res.body.success && res.body.seat, 'expected seat object');
    assert(res.body.seat.id === seatId, 'seat id matches');
  });

  it('book-multiple returns enriched seat objects for booked seats', async () => {
    const reg = await agent.post('/api/register').send({ name: 'BM', email: 'bm+multi@test' });
    assert(reg.body && reg.body.id);
    const layout = await agent.post('/api/layouts').send({ name: 'BookM', rows:1, cols:3 });
    const layoutId = layout.body.id;
    const seats = await dbAll(db, 'SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId]);
    const seatIds = seats.slice(0,2).map(s=>s.id);
    const res = await agent.post(`/api/layouts/${layoutId}/book-multiple`).send({ seatIds });
    assert(res.body && Array.isArray(res.body.results));
    const booked = res.body.results.filter(r => r.status === 'booked');
    assert(booked.length === seatIds.length, 'expected both seats booked');
    booked.forEach(b => { assert(b.seat && b.seat.id, 'each booked result has seat object'); });
  });

  it('enforces per-user max_per_user under concurrent attempts', async () => {
    const reg = await agent.post('/api/register').send({ name: 'LR', email: 'lr+limit@test' });
    assert(reg.body && reg.body.id);
    const layout = await agent.post('/api/layouts').send({ name: 'Limit', rows:1, cols:2, maxPerUser: 1 });
    const layoutId = layout.body.id;
    const seats = await dbAll(db, 'SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId]);
    const [s1, s2] = seats.map(s => s.id);

    // attempt to book two different seats concurrently for the same session/user
    const p1 = agent.post(`/api/layouts/${layoutId}/book`).send({ seatId: s1 });
    const p2 = agent.post(`/api/layouts/${layoutId}/book`).send({ seatId: s2 });
    const results = await Promise.all([p1, p2]);
    const successes = results.filter(r => r.body && r.body.success);
    const failures = results.filter(r => !(r.body && r.body.success));
    // At most one should succeed and DB should reflect limit
    assert(successes.length <= 1, 'no more than one success expected');
    const cnt = await dbGet(db, 'SELECT COUNT(*) as cnt FROM seats WHERE layout_id = ? AND booked_by = ?', [layoutId, reg.body.id]);
    assert(cnt.cnt <= 1, 'DB respects per-user limit');
  });

});
