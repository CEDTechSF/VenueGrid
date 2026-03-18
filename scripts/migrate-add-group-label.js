const sqlite3 = require('sqlite3');
const path = require('path');
const dbPath = process.env.DB_FILE || process.env.VENUEGRID_DB_FILE || process.env.KIENEN_DB_FILE || path.join(__dirname, '..', 'data', 'venuegrid.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  db.all("PRAGMA table_info(seats)", (err, cols) => {
    if (err) { console.error('Error reading schema', err); process.exit(1); }
    const names = cols.map(c => c.name);
    if (names.includes('group_label')) {
      console.log('Column group_label already exists');
      process.exit(0);
    }
    db.run('ALTER TABLE seats ADD COLUMN group_label TEXT', (err2) => {
      if (err2) { console.error('Failed to add column', err2); process.exit(1); }
      console.log('Added column group_label to seats');
      process.exit(0);
    });
  });
});
