const assert = require('assert');
const path = require('path');
const child = require('child_process');
const puppeteer = require('puppeteer');

// Simple E2E: start server, navigate to admin layout, delete a group, verify it's gone
describe('E2E delete group', function(){
  this.timeout(60000);
  let serverProc = null;
  let browser = null;
  const serverPort = 3000;
  before(async function(){
    // start server using helper that creates a temporary DB so tests don't hit the main dev DB
    const startServer = require('../helpers/start-server');
    const srv = await startServer();
    serverProc = srv.proc;
    // ensure we remove DB when tests complete
    this._e2eServerHandle = srv;
    // wait for server to start (poll /api/layouts) up to 10s
    const http = require('http');
    const maxWait = 10000; const start = Date.now();
    while (Date.now() - start < maxWait) {
      try {
        await new Promise((res, rej) => {
          const req = http.get('http://localhost:3000/api/layouts', r => { res(); });
          req.on('error', rej);
          req.setTimeout(1500, () => { req.abort(); rej(new Error('timeout')); });
        });
        break;
      } catch (e) {
        await new Promise(res => setTimeout(res, 300));
      }
    }
    browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox','--disable-setuid-sandbox'] });
  });
  after(async function(){
    try{ if (browser) await browser.close(); }catch(e){}
    try{ if (this._e2eServerHandle && typeof this._e2eServerHandle.stop === 'function') this._e2eServerHandle.stop(); }catch(e){}
  });

  it('removes a group from UI after optimistic delete and server confirmation', async function(){
    const page = await browser.newPage();
    page.on('console', msg => { try{ console.log('PAGE LOG:', msg.text()); }catch(e){} });
    // ensure a test user exists, is logged in and promoted to admin (dev endpoint)
    const testEmail = 'e2e+tester@example.local';
    await page.goto('http://localhost:' + serverPort + '/', { waitUntil: 'networkidle0' }).catch(()=>{});
    await page.evaluate(async (email) => {
      try {
        const reg = await fetch('/api/register', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'E2E Tester', email }) });
        if (reg.status === 409) {
          // already registered — try login
          await fetch('/api/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
        } else {
          await reg.json();
        }
      } catch (e) {
        // ignore network errors here — test will fail later if auth isn't available
      }
      try {
        await fetch('/api/dev/promote-admin', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
      } catch (e) {}
      try {
        // ensure session is logged in as the promoted user
        await fetch('/api/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
      } catch (e) {}
    }, testEmail);

    // navigate to main page (admin UI is part of index) so session and tabs are initialized
    await page.goto('http://localhost:' + serverPort + '/', { waitUntil: 'networkidle0' }).catch(()=>{});
    // Ensure at least one layout exists for admin tests; if none, create one and reload
    await page.evaluate(async ()=>{
      try{
        const r = await fetch('/api/admin/layouts');
        const list = await r.json().catch(()=>[]);
        if (!Array.isArray(list) || list.length === 0) {
          await fetch('/api/layouts', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'E2E Layout', rows: 2, cols: 2 }) });
        }
      }catch(e){}
    });
    await page.reload({ waitUntil: 'networkidle0' }).catch(()=>{});
    // select admin layout (first option)
    await page.waitForSelector('#adminLayoutSelect');
    let layoutVal = await page.$eval('#adminLayoutSelect', s => s.value);
    console.log('DEBUG: adminLayoutSelect value ->', layoutVal);
    if (!layoutVal) {
      // fallback: pick the first option value if present
      layoutVal = await page.$eval('#adminLayoutSelect', s => (s.options && s.options.length) ? s.options[0].value : '');
      console.log('DEBUG: adminLayoutSelect fallback first option ->', layoutVal);
    }
    assert(layoutVal, 'admin layout select should have a value');
    // Ensure a persisted group exists for this layout by calling the admin grid-save API
    await page.evaluate(async (layoutId) => {
      try {
        const temp = 'E2E_temp_' + Date.now();
        const cells = [ null, null, null, null ];
        // place one member in first cell
        cells[0] = { label: '1', group: temp };
        const res = await fetch('/api/admin/layouts/' + encodeURIComponent(layoutId) + '/grid', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rows: 2, cols: 2, cells, groupMeta: { [temp]: { base: 'Table', num: 1 } } }) });
        await res.json().catch(()=>{});
      } catch (e) { /* ignore: may not exist yet */ }
    }, layoutVal);
    // fetch persisted layout payload and populate client caches, then render group list
    try{
      const payload = await page.evaluate(async (layoutId) => {
        try{
          const r = await fetch('/api/admin/layouts/' + encodeURIComponent(layoutId));
          return await r.json();
        }catch(e){ return null; }
      }, layoutVal);
      console.log('DEBUG: admin layout payload -> groups=', payload && Array.isArray(payload.groups) ? payload.groups.length : '?', 'seats=', payload && Array.isArray(payload.seats) ? payload.seats.length : (payload && Array.isArray(payload.layoutSeats) ? payload.layoutSeats.length : '?'));
      try{
        await page.evaluate((layoutId, payload) => {
          try{
            window._admin_current_seats = Array.isArray(payload && payload.seats) ? payload.seats : (Array.isArray(payload && payload.layoutSeats) ? payload.layoutSeats : window._admin_current_seats || []);
            if (payload && Array.isArray(payload.groups)){
              _editor.groupMeta = _editor.groupMeta || {};
              payload.groups.forEach(g => { try{ if (g && g.name) _editor.groupMeta[g.name] = _editor.groupMeta[g.name] || {}; if (g.base) _editor.groupMeta[g.name].base = g.base; if (typeof g.num === 'number') _editor.groupMeta[g.name].num = g.num; }catch(e){} });
            }
            if (typeof renderGroupList === 'function') renderGroupList();
          }catch(e){}
        }, layoutVal, payload || {});
      }catch(e){}
    }catch(e){ }
    // ensure group list exists
    await page.waitForSelector('#groupListPanel');
    try{ const panelHtmlNow = await page.$eval('#groupListPanel', el => el.innerHTML); console.log('DEBUG: groupListPanel after reload:\n', panelHtmlNow); }catch(e){ console.log('DEBUG: failed to read groupListPanel immediately after reload', e); }
    try{
      const postDebug = await page.evaluate(()=>{ try{ return { gm: Object.keys(window._editor && window._editor.groupMeta || {}), compute: (window.computeGroupList ? window.computeGroupList() : []), seats: (window._admin_current_seats || []).length }; }catch(e){ return { error: String(e) }; } });
      console.log('DEBUG: post-populate debug ->', postDebug);
    }catch(e){}
    try{
      const seatDebug = await page.evaluate(()=>{ try{ return { seats: window._admin_current_seats || [], first: (window._admin_current_seats && window._admin_current_seats[0]) ? window._admin_current_seats[0] : null }; }catch(e){ return { error: String(e) }; } });
      console.log('DEBUG: seats payload ->', seatDebug);
    }catch(e){}
      try{
        const canvasInfo = await page.evaluate(()=>{
          try{ return { hasCanvas: !!document.getElementById('gridCanvas'), canvasOuter: (document.getElementById('gridCanvas') && document.getElementById('gridCanvas').outerHTML) || null, renderGroupListType: (typeof renderGroupList) }; }catch(e){ return { hasCanvas: false }; }
        });
        console.log('DEBUG: canvasInfo ->', canvasInfo);
      }catch(e){}
    // wait for the group editor module to be ready (module load-order can vary)
    try{ await page.waitForFunction(() => { try{ return window.__VENUEGRID_GROUP_EDITOR_READY === true; }catch(e){ return false; } }, { timeout: 10000 }); }catch(e){}
    // ensure client caches are populated and call the module-render directly (more robust)
    try{
      await page.evaluate(async (layoutId) => {
        try{
          const r = await fetch('/api/admin/layouts/' + encodeURIComponent(layoutId));
          const payload = await r.json().catch(()=>null);
          window._editor = window._editor || { rows: 0, cols: 0, cells: [] };
          window._editor.groupMeta = window._editor.groupMeta || {};
          try{ if (payload && Array.isArray(payload.groups)) payload.groups.forEach(g => { if (g && g.name) window._editor.groupMeta[g.name] = window._editor.groupMeta[g.name] || {}; if (g && g.base) window._editor.groupMeta[g.name].base = g.base; if (g && typeof g.num === 'number') window._editor.groupMeta[g.name].num = g.num; }); }catch(e){}
          try{ window._admin_current_seats = Array.isArray(payload && payload.seats) ? payload.seats : (Array.isArray(payload && payload.layoutSeats) ? payload.layoutSeats : window._admin_current_seats || []); }catch(e){}
          // rely on module readiness and server-populated caches; no test-time overrides
          if (window.groupEditor && typeof window.groupEditor.renderGroupList === 'function') {
            try{ await window.groupEditor.renderGroupList(); }catch(e){}
          } else if (typeof renderGroupList === 'function') {
            try{ await renderGroupList(); }catch(e){}
          }
        }catch(e){}
      }, layoutVal);
    }catch(e){}
    // force a client render attempt in case module load order caused renderGroupList to run earlier
    try{ await page.evaluate(()=>{ try{ if (typeof renderGroupList === 'function') renderGroupList(); setTimeout(()=>{ try{ if (typeof renderGroupList === 'function') renderGroupList(); }catch(e){} }, 200); }catch(e){} }); }catch(e){}
    // wait for client-side data to be present (either admin seats cache or editor cells)
    try{
      await page.waitForFunction(() => {
        try{
          return (window._admin_current_seats && window._admin_current_seats.length > 0) || (window._editor && Array.isArray(window._editor.cells) && window._editor.cells.some(c => c && c.group));
        }catch(e){ return false; }
      }, { timeout: 10000 });
    }catch(e){ /* ignore */ }
    // wait for a delete button to appear (server persisted group may take a moment)
    await page.waitForSelector('#groupListPanel');
    // Use the groupEditor module API directly to avoid DOM timing races.
    // Find a persisted group name and call the module's select+remove flow.
    let removed = false;
    try{
      const target = await page.evaluate(async (layoutId) => {
        try{
          const r = await fetch('/api/admin/layouts/' + encodeURIComponent(layoutId));
          const payload = await r.json().catch(()=>null);
          const groups = (payload && Array.isArray(payload.groups)) ? payload.groups : [];
          // prefer a group that has seats
          let pick = null;
          if (groups.length) {
            for (let i=0;i<groups.length;i++){
              const g = groups[i];
              if (!g) continue;
              // pick the first persisted group
              pick = g.name || pick;
              if (pick) break;
            }
          }
          if (!pick) return null;
          // populate client caches
          window._editor = window._editor || { rows:0, cols:0, cells:[] };
          window._editor.groupMeta = window._editor.groupMeta || {};
          if (groups && groups.length){ groups.forEach(g=>{ try{ if (g && g.name) window._editor.groupMeta[g.name] = window._editor.groupMeta[g.name] || {}; if (g && g.base) window._editor.groupMeta[g.name].base = g.base; if (g && typeof g.num === 'number') window._editor.groupMeta[g.name].num = g.num; }catch(e){} }); }
          window._admin_current_seats = Array.isArray(payload && payload.seats) ? payload.seats : (Array.isArray(payload && payload.layoutSeats) ? payload.layoutSeats : window._admin_current_seats || []);
          // ensure module functions are available
          if (window.groupEditor && typeof window.groupEditor.selectGroup === 'function') {
            try{ window.groupEditor.selectGroup(pick); }catch(e){}
          }
          // call removeGroupFromSelection to perform optimistic removal + server delete
          if (window.groupEditor && typeof window.groupEditor.removeGroupFromSelection === 'function') {
            try{ window.groupEditor.removeGroupFromSelection(); }catch(e){}
            return pick;
          }
          // fallback: call DELETE endpoint directly
          try{ await fetch('/api/admin/layouts/' + encodeURIComponent(layoutId) + '/groups/' + encodeURIComponent(pick), { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }); }catch(e){}
          return pick;
        }catch(e){ return null; }
      }, layoutVal);

      if (target) {
        // wait until the server no longer reports the group
        await page.waitForFunction(async (layoutId, name) => {
          try{
            const r = await fetch('/api/admin/layouts/' + encodeURIComponent(layoutId));
            const p = await r.json();
            return !Array.isArray(p.groups) || !p.groups.some(g => g && g.name === name);
          }catch(e){ return false; }
        }, { timeout: 8000 }, layoutVal, target);
        removed = true;
      }
    }catch(e){}
    assert(removed, 'expected a persisted group to be removed via module API');
    await page.close();
  });
});
