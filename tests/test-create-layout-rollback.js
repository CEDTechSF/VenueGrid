const assert = require('assert');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

describe('create-test-layout transaction rollback', function(){
  this.timeout(10000);
  const tmpDb = path.join(__dirname, 'tmp_venuegrid_tx.db');
  const tmpConfig = path.join(__dirname, 'tmp-test-layouts-tx.json');
  const projectConfig = path.join(__dirname, '..', 'config', 'test-layouts.json');
  const backup = projectConfig + '.bak';

  before(() => {
    try { if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); } catch(e) {}
    try { if (fs.existsSync(tmpConfig)) fs.unlinkSync(tmpConfig); } catch(e) {}
  });
  after(() => {
    // restore config
    try { if (fs.existsSync(backup)) { fs.copyFileSync(backup, projectConfig); fs.unlinkSync(backup); } } catch(e) {}
    try { if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); } catch(e) {}
    try { if (fs.existsSync(tmpConfig)) fs.unlinkSync(tmpConfig); } catch(e) {}
  });

  it('rolls back layout creation when the INSERT fails', async function(){
    // prepare config with one layout
    const cfg = [ { name: 'Tx Layout', rows: 2, cols: 2 } ];
    fs.writeFileSync(tmpConfig, JSON.stringify(cfg, null, 2), 'utf8');
    // backup project config and replace
    try { if (fs.existsSync(projectConfig)) fs.copyFileSync(projectConfig, backup); } catch(e) {}
    fs.copyFileSync(tmpConfig, projectConfig);

    // monkeypatch sqlite3 run to simulate failure on INSERT INTO layouts
    const sqlite = require('sqlite3').verbose();
    const origRun = sqlite.Database.prototype.run;
    sqlite.Database.prototype.run = function(sql, ...rest) {
      if (typeof sql === 'string' && sql.includes('INSERT INTO layouts')) {
        const cb = rest.find(a => typeof a === 'function');
        if (cb) {
          process.nextTick(() => cb(new Error('simulated failure')));
          return this;
        }
      }
      return origRun.apply(this, [sql, ...rest]);
    };

    // require the script and run
    const createModule = require('../scripts/create-test-layout');
    try {
      process.env.VENUEGRID_DB_FILE = tmpDb; process.env.KIENEN_DB_FILE = tmpDb;
      await createModule.createLayout();
    } finally {
      // restore prototype
      sqlite.Database.prototype.run = origRun;
    }

    // verify no layout row was created; if the schema wasn't created at all treat as success
    const db = new sqlite3.Database(tmpDb);
    const tables = await new Promise((res, rej) => db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='layouts'", (err, row) => err ? rej(err) : res(row)));
    if (!tables) {
      db.close();
      return;
    }
    await new Promise((res, rej) => db.get('SELECT id FROM layouts WHERE name = ?', ['Tx Layout'], (err, row) => err ? rej(err) : res(row))).then((row) => {
      assert.strictEqual(row, undefined);
      db.close();
    });
  });
});
