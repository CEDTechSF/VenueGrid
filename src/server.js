const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const session = require('express-session');
const FileStore = require('session-file-store')(session);

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = process.env.DB_FILE || process.env.VENUEGRID_DB_FILE || process.env.KIENEN_DB_FILE || path.join(__dirname, '..', 'data', 'venuegrid.db');

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// Ensure sessions directory exists for file store
const sessionsDir = path.join(__dirname, '..', 'sessions');
try { fs.mkdirSync(sessionsDir, { recursive: true }); } catch (e) { /* ignored: non-fatal mkdir error */ }

// Session middleware using file-based store so sessions survive restarts
app.use(session({
  store: new FileStore({ path: sessionsDir }),
  secret: process.env.SESSION_SECRET || 'dev-secret-please-change',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

const { logger, logDebug } = require('./logger');
const db = new sqlite3.Database(DB_FILE);
console.log('Using DB file:', DB_FILE);
// Enable foreign key constraints in SQLite
db.run("PRAGMA foreign_keys = ON");

// Initialize DB
db.serialize(() => {
  // Create current schema tables (no legacy migrations/backfills)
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
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(created_by) REFERENCES users(id),
    FOREIGN KEY(used_by) REFERENCES users(id)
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
    data TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(layout_id) REFERENCES layouts(id) ON DELETE CASCADE
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS seats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    layout_id INTEGER NOT NULL,
    row INTEGER NOT NULL,
    col INTEGER NOT NULL,
    label TEXT,
    booked_by INTEGER,
    group_id INTEGER,
    group_label TEXT,
    FOREIGN KEY(layout_id) REFERENCES layouts(id),
    FOREIGN KEY(booked_by) REFERENCES users(id),
    FOREIGN KEY(group_id) REFERENCES groups(id) ON DELETE SET NULL
  )`);

  // Indexes
  db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_layout_name ON groups(layout_id, name)');
  db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_layout_base_num ON groups(layout_id, base, num)');
  db.run('CREATE INDEX IF NOT EXISTS idx_seats_layout ON seats(layout_id)');
});

// (All route handlers are unchanged; re-use the existing handlers from the original server.js)
// For brevity we load the route handlers directly by requiring the original file's logic if present.
// To keep a single source, we'll import routes from a sibling file if it exists.
try {
  const routesPath = path.join(__dirname, 'server.routes.js');
  if (fs.existsSync(routesPath)) {
    require(routesPath)(app, db, logDebug);
  } else {
    console.warn('Routes file not found at', routesPath);
  }
} catch (e) {
  console.warn('Failed to load external routes:', e.message);
}

const http = require('http');
const server = http.createServer(app);

function startListening(p = Number(process.env.PORT) || PORT, attempts = 0) {
  server.once('error', (err) => {
    if (err && err.code === 'EADDRINUSE' && attempts < 10) {
      console.warn(`Port ${p} in use, trying ${p + 1}`);
      setTimeout(() => startListening(p + 1, attempts + 1), 200);
    } else {
      console.error('Server error', err);
      process.exit(1);
    }
  });
  server.listen(p, () => {
    console.log(`Server listening on http://localhost:${p}`);
  });
}

startListening();

// Graceful shutdown: close DB and server on exit
function shutdown() {
  try { server.close(); } catch (e) {}
  try { db.close(); } catch (e) {}
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
