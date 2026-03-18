const assert = require('assert');
const path = require('path');
const fs = require('fs');
const child = require('child_process');

describe('create-test-layout dry-run and missing-config behavior', function(){
  this.timeout(10000);
  const tmpDb = path.join(__dirname, 'tmp_venuegrid_dry.db');
  const tmpConfig = path.join(__dirname, 'tmp-test-layouts-dry.json');
  const projectConfig = path.join(__dirname, '..', 'config', 'test-layouts.json');
  const backup = projectConfig + '.bak';

  before(() => {
    try { if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); } catch(e) {}
    try { if (fs.existsSync(tmpConfig)) fs.unlinkSync(tmpConfig); } catch(e) {}
  });
  after(() => {
    try { if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); } catch(e) {}
    try { if (fs.existsSync(tmpConfig)) fs.unlinkSync(tmpConfig); } catch(e) {}
    try { if (fs.existsSync(backup)) { fs.copyFileSync(backup, projectConfig); fs.unlinkSync(backup); } } catch(e) {}
  });

  it('prints planned layouts and does not mutate DB in --dry-run', function(done){
    const cfg = [ { name: 'Dry Layout', rows: 2, cols: 2 } ];
    fs.writeFileSync(tmpConfig, JSON.stringify(cfg, null, 2), 'utf8');
    // backup existing config if present
    try { if (fs.existsSync(projectConfig)) fs.copyFileSync(projectConfig, backup); } catch(e) {}
    fs.copyFileSync(tmpConfig, projectConfig);

    const env = Object.assign({}, process.env, { VENUEGRID_DB_FILE: tmpDb, KIENEN_DB_FILE: tmpDb });
    const proc = child.spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'create-test-layout.js'), '--dry-run'], { env });
    let out = '';
    proc.stdout.on('data', d => out += d.toString());
    proc.stderr.on('data', d => out += d.toString());
    proc.on('close', (code) => {
      try{
        assert.strictEqual(code, 0);
        assert(out.includes('Dry-run mode'));
        // DB file should not have been created/modified
        assert(!fs.existsSync(tmpDb));
        done();
      }catch(e){ done(e); }
    });
  });

  it('exits early when config missing', function(done){
    // backup and remove config
    try { if (fs.existsSync(projectConfig)) fs.copyFileSync(projectConfig, backup); fs.unlinkSync(projectConfig); } catch(e) {}
    const env = Object.assign({}, process.env, { KIENEN_DB_FILE: tmpDb });
    const proc = child.spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'create-test-layout.js')], { env });
    let out = '';
    proc.stdout.on('data', d => out += d.toString());
    proc.stderr.on('data', d => out += d.toString());
    proc.on('close', (code) => {
      try{
        assert.strictEqual(code, 0);
        assert(out.includes('Config file not found'));
        done();
      }catch(e){ done(e); }
    });
  });
});
