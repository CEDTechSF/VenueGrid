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

describe('Booking error paths', function(){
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

  it('fails when seat is already booked by another user', async () => {
    const a1 = await agent.post('/api/register').send({ name: 'A1', email: 'a1+book@test' });
    assert(a1.body && a1.body.id);
    const layout = await agent.post('/api/layouts').send({ name: 'E1', rows:1, cols:2 });
    const layoutId = layout.body.id;
    const seats = await dbAll(db, 'SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId]);
    const seatId = seats[0].id;

    // book seat as user A1
    const b1 = await agent.post(`/api/layouts/${layoutId}/book`).send({ seatId });
    assert(b1.body && b1.body.success && b1.body.seat && b1.body.seat.id === seatId);

    // create a new agent/session representing another user
    const app2 = request.agent(app);
    await app2.post('/api/register').send({ name: 'B2', email: 'b2+other@test' });
    const b2 = await app2.post(`/api/layouts/${layoutId}/book`).send({ seatId });
    // Expect failure: either success:false or an error status in body
    assert(!(b2.body && b2.body.success), 'expected booking attempt to fail for already-booked seat');
  });

  it('explicitly rejects when per-user limit reached on sequential attempts', async () => {
    const reg = await agent.post('/api/register').send({ name: 'LimitX', email: 'lx+limit@test' });
    assert(reg.body && reg.body.id);
    const layout = await agent.post('/api/layouts').send({ name: 'LimitSeq', rows:1, cols:3, maxPerUser: 1 });
    const layoutId = layout.body.id;
    const seats = await dbAll(db, 'SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId]);
    const [s1, s2] = seats.map(s => s.id);

    const r1 = await agent.post(`/api/layouts/${layoutId}/book`).send({ seatId: s1 });
    assert(r1.body && r1.body.success);

    const r2 = await agent.post(`/api/layouts/${layoutId}/book`).send({ seatId: s2 });
    assert(!(r2.body && r2.body.success), 'expected second booking to be rejected due to per-user limit');
  });

  it('returns partial failures for book-multiple when some seats unavailable', async () => {
    const reg = await agent.post('/api/register').send({ name: 'PM', email: 'pm+multi@test' });
    assert(reg.body && reg.body.id);
    const layout = await agent.post('/api/layouts').send({ name: 'Partial', rows:1, cols:4 });
    const layoutId = layout.body.id;
    const seats = await dbAll(db, 'SELECT id FROM seats WHERE layout_id = ? ORDER BY row, col', [layoutId]);
    const [a,b,c,d] = seats.map(s => s.id);

    // pre-book seat b by another user
    const other = request.agent(app);
    await other.post('/api/register').send({ name: 'Other', email: 'other+pm@test' });
    const ob = await other.post(`/api/layouts/${layoutId}/book`).send({ seatId: b });
    assert(ob.body && ob.body.success);

    // now attempt to book a,b,c together for our main agent
    const res = await agent.post(`/api/layouts/${layoutId}/book-multiple`).send({ seatIds: [a,b,c] });
    assert(res.body && Array.isArray(res.body.results), 'expected results array');
    const booked = res.body.results.filter(r => r.status === 'booked');
    const failed = res.body.results.filter(r => r.status !== 'booked');
    // expect at least one failure (for b) and at least one success (a or c)
    assert(failed.length >= 1, 'expected at least one failure in partial booking');
    assert(booked.length >= 1, 'expected at least one successful booking in partial booking');
    // ensure successful entries include seat objects when provided
    booked.forEach(bk => { if (bk.seat) assert(bk.seat.id, 'booked result includes seat object'); });
  });

});
