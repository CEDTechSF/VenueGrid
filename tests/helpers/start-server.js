const child = require('child_process');
const path = require('path');
const fs = require('fs');

// Start the VenueGrid server in a child process using a temporary DB file.
// Returns { proc, dbPath, stop() }
module.exports = async function startServer(opts){
  opts = opts || {};
  const tmpDb = opts.tmpDb || path.join(__dirname, '..', 'tmp_e2e_venuegrid.db');
  try{ if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); }catch(e){}
  const env = Object.assign({}, process.env, { VENUEGRID_DB_FILE: tmpDb });
  const proc = child.spawn(process.execPath, [path.join(__dirname, '..', '..', 'src', 'server.js')], { stdio: 'ignore', env });
  // wait for server to be responsive
  const http = require('http');
  const start = Date.now();
  const maxWait = opts.maxWait || 10000;
  while (Date.now() - start < maxWait) {
    try{
      await new Promise((res, rej) => {
        const req = http.get('http://localhost:3000/api/layouts', r => { res(); });
        req.on('error', rej);
        req.setTimeout(1500, () => { req.abort(); rej(new Error('timeout')); });
      });
      break;
    }catch(e){ await new Promise(res => setTimeout(res, 250)); }
  }
  return {
    proc,
    dbPath: tmpDb,
    stop: function(){ try{ proc.kill(); }catch(e){} try{ if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb); }catch(e){} }
  };
};
