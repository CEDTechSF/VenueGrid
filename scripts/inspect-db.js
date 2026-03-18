const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_FILE = process.env.DB_FILE || process.env.VENUEGRID_DB_FILE || process.env.KIENEN_DB_FILE || path.join(__dirname, '..', 'data', 'venuegrid.db');
const db = new sqlite3.Database(DB_FILE);
db.serialize(() => {
  console.log('Using DB:', DB_FILE);
  db.all('SELECT id, name, rows, cols FROM layouts ORDER BY id', [], (err, rows) => {
    if (err) { console.error('Failed to read layouts:', err); process.exit(1); }
    if (!rows || rows.length === 0) { console.log('No layouts found'); process.exit(0); }
    console.log('Layouts:');
    rows.forEach(r => console.log(`- id=${r.id} name="${r.name}" rows=${r.rows} cols=${r.cols}`));
    // print seats count per layout
    (async ()=>{
      for (const r of rows) {
        const cnt = await new Promise((res, rej) => db.get('SELECT COUNT(*) as c FROM seats WHERE layout_id = ?', [r.id], (e, row) => e ? rej(e) : res(row && row.c ? row.c : 0)));
        console.log(`  seats: ${cnt}`);
      }
      db.close();
    })();
  });
});
