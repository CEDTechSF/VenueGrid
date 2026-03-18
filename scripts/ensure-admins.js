const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const DB_FILE = process.env.DB_FILE || process.env.VENUEGRID_DB_FILE || process.env.KIENEN_DB_FILE || path.join(__dirname, '..', 'data', 'venuegrid.db');
const configPath = path.join(__dirname, '..', 'config', 'default-admins.json');
if (!fs.existsSync(configPath)) {
  console.error('default-admins.json not found. Create it with an array of emails.');
  process.exit(2);
}
const admins = JSON.parse(fs.readFileSync(configPath, 'utf8'));

if (!fs.existsSync(DB_FILE)) {
  console.error('Database file not found:', DB_FILE);
  process.exit(2);
}

const db = new sqlite3.Database(DB_FILE);

async function ensureAdmin(email) {
  return new Promise((resolve, reject) => {
    const e = String(email).trim().toLowerCase();
    if (!e) return resolve({ email, ok: false, reason: 'empty' });
    db.get('SELECT id, email FROM users WHERE email = ?', [e], (err, row) => {
      if (err) return reject(err);
      if (row) {
        db.run('UPDATE users SET is_admin = 1 WHERE id = ?', [row.id], function(err2) {
          if (err2) return reject(err2);
          resolve({ email: e, ok: true, created: false, id: row.id });
        });
      } else {
        const name = e.split('@')[0] || e;
        db.run('INSERT INTO users (name, email, is_admin) VALUES (?, ?, 1)', [name, e], function(err3) {
          if (err3) return reject(err3);
          resolve({ email: e, ok: true, created: true, id: this.lastID });
        });
      }
    });
  });
}

(async () => {
  try{
    for (const email of admins) {
      const res = await ensureAdmin(email);
      if (res.ok) console.log(`OK: ${res.email} (id ${res.id}) ${res.created? '[created]' : '[updated]'}`);
      else console.log(`SKIP: ${res.email} reason=${res.reason}`);
    }
    db.close();
    console.log('Done.');
  }catch(err){
    console.error('Error:', err.message || err);
    db.close();
    process.exit(1);
  }
})();
