const assert = require('assert');
const path = require('path');
const fs = require('fs');
const child = require('child_process');
const sqlite3 = require('sqlite3').verbose();

describe('create-test-layout script', function(){
  this.timeout(10000);
  const tmpDb = path.join(__dirname, 'tmp_venuegrid.db');
  const tmpConfig = path.join(__dirname, 'tmp-test-layouts.json');
  before(() => {
    try { if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); } catch(e) {}
  });
  after(() => {
    try { if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); } catch(e) {}
    try { if (fs.existsSync(tmpConfig)) fs.unlinkSync(tmpConfig); } catch(e) {}
  });

  it('creates layout and seats from config', function(done){
    const cfg = [
      {
        name: 'Tmp Layout',
        rows: 3,
        cols: 4,
        labels: [
          'A1','A2','A3','A4',
          'B1','B2','B3','B4',
          'C1','C2','C3','C4'
        ],
        groups: [
          { name: 'G1', members: [1,2,3] },
          { name: 'G2', members: [4,5] }
        ]
      }
    ];
    fs.writeFileSync(tmpConfig, JSON.stringify(cfg, null, 2), 'utf8');
    const env = Object.assign({}, process.env, { VENUEGRID_DB_FILE: tmpDb, KIENEN_DB_FILE: tmpDb });
    // run script with custom config path by temporarily copying
    const origConfig = path.join(__dirname, '..', 'config', 'test-layouts.json');
    const backup = origConfig + '.bak';
    let restored = false;
    try {
      if (fs.existsSync(origConfig)) fs.copyFileSync(origConfig, backup);
      fs.copyFileSync(tmpConfig, origConfig);
    } catch(e) {}
    const proc = child.spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'create-test-layout.js')], { env });
    let out = '';
    proc.stdout.on('data', d => out += d.toString());
    proc.stderr.on('data', d => out += d.toString());
    proc.on('close', (code) => {
      // restore original config
      try { if (fs.existsSync(backup)) { fs.copyFileSync(backup, origConfig); fs.unlinkSync(backup); restored = true; } } catch(e) {}
      try {
        const db = new sqlite3.Database(tmpDb);
        db.serialize(() => {
          db.get('SELECT id, name, rows, cols FROM layouts WHERE name = ?', ['Tmp Layout'], (err, row) => {
            try{
              assert.ifError(err);
              assert(row, 'layout row exists');
              assert.strictEqual(row.rows, 3);
              assert.strictEqual(row.cols, 4);
              db.all('SELECT id, label, group_label, group_id FROM seats WHERE layout_id = ? ORDER BY row, col', [row.id], (err2, seats) => {
                try{
                  assert.ifError(err2);
                  assert.strictEqual(seats.length, 12);
                  // verify labels applied
                  const labels = seats.map(s => s.label);
                  assert.deepStrictEqual(labels, ['A1','A2','A3','A4','B1','B2','B3','B4','C1','C2','C3','C4']);
                  // verify group assignments
                  const g1Seats = seats.filter(s => s.group_label === 'G1');
                  const g2Seats = seats.filter(s => s.group_label === 'G2');
                  assert.strictEqual(g1Seats.length, 3);
                  assert.strictEqual(g2Seats.length, 2);
                  // verify groups table rows
                  db.all('SELECT id, name FROM groups WHERE layout_id = ?', [row.id], (err3, groups) => {
                    try{
                      assert.ifError(err3);
                      assert(groups.length >= 2, 'expected at least 2 groups');
                      const gNames = groups.map(g => g.name).sort();
                      assert.deepStrictEqual(gNames, ['G1','G2']);
                      db.close();
                      done();
                    }catch(e){ db.close(); done(e); }
                  });
                }catch(e){ db.close(); done(e); }
              });
            }catch(e){ db.close(); done(e); }
          });
        });
      }catch(e){ done(e); }
    });
  });
});
