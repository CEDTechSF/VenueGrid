document.addEventListener('DOMContentLoaded', function(){
// Build a full group object from a group key or display name using local groupMeta
window.buildGroupObject = function(inputName){
  if (!inputName) return null;
  try{
    const key = (window.resolveInternalGroupKey && typeof window.resolveInternalGroupKey === 'function') ? window.resolveInternalGroupKey(inputName) : inputName;
      const meta = (window._editor && window._editor.groupMeta && window._editor.groupMeta[key]) ? window._editor.groupMeta[key] : null;
      return { name: key, id: meta && meta.id ? meta.id : null, base: meta && meta.base ? meta.base : null, num: meta && typeof meta.num === 'number' ? meta.num : (meta && meta.num ? Number(meta.num) : null), prefix: meta && meta.prefix ? meta.prefix : null, data: meta && meta.data ? meta.data : null };
  }catch(e){ return { name: inputName }; }
};

// Login/register toggle logic
document.getElementById('showLogin').onclick = function(){
  document.getElementById('registerForm').style.display = 'none';
  document.getElementById('loginForm').style.display = 'block';
};
document.getElementById('showRegister').onclick = function(){
  document.getElementById('loginForm').style.display = 'none';
  document.getElementById('registerForm').style.display = 'block';
};

// common buttons referenced by UI updates
const regBtn = document.getElementById('registerBtn');
const logoutBtn = document.getElementById('logoutBtn');

// application state (declare globals to avoid ReferenceError in strict environments)
let currentUser = null;
let currentLayout = null;
const selection = new Set();

document.getElementById('loginBtn').onclick = async ()=>{
  const email = document.getElementById('loginEmail').value.trim();
  if (!email) return alert('Email required');
  try{
    const user = await api('/login', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email }) });
    currentUser = user;
    updateUIForUser();
    document.getElementById('loginForm').style.display = 'none';
    document.getElementById('registerForm').style.display = 'none';
  }catch(e){ alert(e.error || JSON.stringify(e)); }
};

function updateUIForUser(){
  const userInfo = document.getElementById('userInfo');
    const headerUser = document.getElementById('headerUser'); 
  const mainTabs = document.getElementById('mainTabs');
  const tabBtns = document.querySelectorAll('.tabBtn');
  const tabAdmin = document.querySelector('.tabBtn[data-tab="admin"]');
  const tabAccount = document.querySelector('.tabBtn[data-tab="account"]');
  try{
    if (currentUser){
      if (regBtn) regBtn.style.display = 'none';
      if (logoutBtn) logoutBtn.style.display = 'inline-block';
      if (userInfo) userInfo.textContent = `Logged in: ${currentUser.name} (id ${currentUser.id})`;
      if (headerUser) headerUser.textContent = `${currentUser.name}${currentUser.is_admin ? ' (admin)' : ''}`;
      if (mainTabs) mainTabs.style.display = '';
      if (tabAccount) tabAccount.style.display = '';
      if (currentUser.is_admin){
        if (tabAdmin) tabAdmin.style.display = '';
        document.getElementById('adminClaim').style.display = 'none';
        document.getElementById('adminPanel').style.display = 'block';
        const createSection = document.getElementById('createLayoutSection'); if (createSection) createSection.style.display = 'block';
        loadAdminLayouts();
        loadAdminInvites();
        loadAdminBookings();
      } else {
        if (tabAdmin) tabAdmin.style.display = 'none';
        document.getElementById('adminClaim').style.display = 'block';
        document.getElementById('adminPanel').style.display = 'none';
        const createSection = document.getElementById('createLayoutSection'); if (createSection) createSection.style.display = 'none';
      }
    } else {
      if (mainTabs) mainTabs.style.display = 'none';
      if (regBtn) regBtn.style.display = 'inline-block';
      if (logoutBtn) logoutBtn.style.display = 'none';
      if (userInfo) userInfo.textContent = '';
      if (headerUser) headerUser.textContent = '';
      // hide admin controls for anonymous
      document.getElementById('adminClaim').style.display = 'none';
      document.getElementById('adminPanel').style.display = 'none';
      const createSection = document.getElementById('createLayoutSection'); if (createSection) createSection.style.display = 'none';
    }
  }catch(e){ console.warn('updateUIForUser error', e); }
}

async function api(path, opts={}){
  const res = await fetch('/api' + path, opts);
    if (!res.ok) { 
    const err = await res.json().catch(()=>({error:res.statusText}));
    throw err;
  }
  return res.json();
}

async function loadLayouts(){
  try {
    const layouts = await api('/layouts');
      const container = document.getElementById('layoutsList'); 
    if (!container) return;
    container.innerHTML = '';
    layouts.forEach(l => {
      const b = document.createElement('button');
      b.textContent = `${l.name} (${l.rows}×${l.cols})`;
      b.onclick = ()=> loadLayout(l.id);
      container.appendChild(b);
    });
  } catch (err) {
    console.warn('loadLayouts failed', err);
    const container = document.getElementById('layoutsList');
    if (container) container.textContent = 'Failed to load layouts';
  }
}

async function loadLayout(id){
  const data = await api(`/layouts/${id}`);
    currentLayout = data.layout; 
  renderLayoutGrid(data.layout, data.seats);
}

function renderLayoutGrid(layout, seats){
  try{
    window._lastLayoutSeats = seats || [];
    document.getElementById('layoutTitle').textContent = `${layout.name} — ${layout.rows}×${layout.cols}`;
    const grid = document.getElementById('seatsGrid');
    grid.innerHTML = '';
    // create grid rows
    for (let r=1; r<=layout.rows; r++){
      const rowDiv = document.createElement('div');
      for (let c=1; c<=layout.cols; c++){
        const seat = (seats || []).find(s => s.row===r && s.col===c) || null;
        const btn = document.createElement('div');
        const isBooked = !!(seat && seat.booked_by);
        const isMine = currentUser && seat && seat.booked_by === currentUser.id;
        const isSelected = seat && selection.has(seat.id);
        btn.className = 'seat ' + (isBooked ? (isMine ? 'mine' : 'booked') : (isSelected ? 'selected' : 'free'));
        btn.textContent = seat && seat.label ? seat.label : '';
        if (seat && !isBooked){
          btn.onclick = ()=> toggleSelect(seat.id);
        } else if (seat) {
          btn.title = seat.booked_name ? `Booked by ${seat.booked_name}` : 'Booked';
          if (isMine) btn.onclick = ()=> unbookSeat(seat.id);
        }
        rowDiv.appendChild(btn);
      }
      grid.appendChild(rowDiv);
    }
    updateBookButton();
  }catch(e){ console.warn('renderLayoutGrid failed', e); }
}

async function bookSeat(seatId){
  if (!currentUser) return alert('Register first');
  try{
    try{ if (typeof showSpinner === 'function') showSpinner('Booking...'); }catch(e){}
    const res = await api(`/layouts/${currentLayout.id}/book`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ userId: currentUser.id, seatId })
    });
    if (res && res.seat) {
      // update currentLayout.seats in-place
      const seats = window._lastLayoutSeats && window._lastLayoutSeats.length ? window._lastLayoutSeats : null;
      if (!seats) {
        // fallback: reload full layout
        await loadLayout(currentLayout.id);
        return;
      }
      const idx = seats.findIndex(s => s && s.id === res.seat.id);
      if (idx >= 0) seats[idx] = res.seat; else seats.push(res.seat);
      window._lastLayoutSeats = seats;
      renderLayoutGrid(currentLayout, seats);
    } else {
      await loadLayout(currentLayout.id);
    }
  }catch(e){
    try{ if (typeof hideSpinner === 'function') hideSpinner(); }catch(er){}
    try{ showToast('Failed to book seat: ' + (e && (e.error || e.message) ? (e.error || e.message) : 'unknown'), 3000); }catch(er){ console.warn(er); }
  }finally{
    try{ if (typeof hideSpinner === 'function') hideSpinner(); }catch(e){}
  }
}

function toggleSelect(seatId){
  if (selection.has(seatId)) selection.delete(seatId);
  else selection.add(seatId);
  // re-render current layout to update classes
  if (currentLayout) loadLayout(currentLayout.id);
}

function updateBookButton(){
  const btn = document.getElementById('bookSelectedBtn');
  const count = selection.size;
  if (count === 0) {
    btn.style.display = 'none';
  } else {
    btn.style.display = 'inline-block';
    btn.textContent = `Book Selected (${count})`;
  }
}

document.getElementById('bookSelectedBtn').onclick = async ()=>{
  if (!currentUser) return alert('Register first');
  if (!currentLayout) return;
  const seatIds = Array.from(selection);
  try{
    try{ if (typeof showSpinner === 'function') showSpinner('Booking seats...'); }catch(e){}
    const res = await api(`/layouts/${currentLayout.id}/book-multiple`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ seatIds })
    });
    const failed = (res && res.results) ? res.results.filter(r => r.status !== 'booked') : [];
    if (failed.length) {
      try{ showToast(`Some seats could not be booked (${failed.length})`, 3000); }catch(e){}
      console.warn('Partial booking failures', failed);
    }
    // update any returned seat objects
    if (res && res.results) {
      const seats = window._lastLayoutSeats && window._lastLayoutSeats.length ? window._lastLayoutSeats : null;
      if (seats) {
        res.results.forEach(r => { if (r.seat) {
          const i = seats.findIndex(s => s && s.id === r.seat.id);
          if (i >= 0) seats[i] = r.seat; else seats.push(r.seat);
        }});
        window._lastLayoutSeats = seats;
        renderLayoutGrid(currentLayout, seats);
      } else {
        await loadLayout(currentLayout.id);
      }
    } else {
      await loadLayout(currentLayout.id);
    }
    selection.clear();
    try{ if (typeof hideSpinner === 'function') hideSpinner(); }catch(e){}
  }catch(e){
    try{ if (typeof hideSpinner === 'function') hideSpinner(); }catch(er){}
    try{ showToast('Booking failed: ' + (e && (e.error || e.message) ? (e.error || e.message) : 'unknown'), 3000); }catch(err){}
  }
};

async function unbookSeat(seatId){
  if (!currentUser) return alert('Register first');
  if (!currentLayout) return;
  if (!confirm('Release this seat?')) return;
  try{
    await api(`/layouts/${currentLayout.id}/unbook`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ seatId })
    });
    await loadLayout(currentLayout.id);
  }catch(e){
    alert(e.error || JSON.stringify(e));
  }
}

// register
document.getElementById('registerBtn').onclick = async ()=>{
  const name = document.getElementById('name').value.trim();
  const email = document.getElementById('email').value.trim();
  if (!name) return alert('Name required');
  if (!email) return alert('Email required');
  try{
    const user = await api('/register', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, email }) });
    currentUser = user;
    updateUIForUser();
    document.getElementById('loginForm').style.display = 'none';
    document.getElementById('registerForm').style.display = 'none';
  }catch(e){
    alert(e.error || JSON.stringify(e));
  }
};

// create layout (guarded: layout creation UI may be moved to admin panel)
const _createLayoutBtn = document.getElementById('createLayout');
if (_createLayoutBtn) _createLayoutBtn.onclick = async ()=>{
  const nameEl = document.getElementById('layoutName');
  const rowsEl = document.getElementById('rows');
  const colsEl = document.getElementById('cols');
  const maxPerUserEl = document.getElementById('maxPerUser');
  const createErrorEl = document.getElementById('createError');
  const name = nameEl ? nameEl.value.trim() : '';
  // If admin doesn't provide rows/cols, create a minimal 1x1 layout and open the grid editor for editing
  const rows = rowsEl && rowsEl.value ? parseInt(rowsEl.value,10) : 1;
  const cols = colsEl && colsEl.value ? parseInt(colsEl.value,10) : 1;
  const maxPerUser = maxPerUserEl ? (parseInt(maxPerUserEl.value,10) || null) : null;
  if (!name) return alert('Provide a name');
  if (createErrorEl) createErrorEl.textContent = '';
  try{
    const created = await api('/layouts', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, rows, cols, maxPerUser }) });
    if (nameEl) nameEl.value='';
    if (rowsEl) rowsEl.value='';
    if (colsEl) colsEl.value='';
    if (maxPerUserEl) maxPerUserEl.value='';
    if (labelsEl) labelsEl.value='';
    await loadLayouts();
    await loadAdminLayouts();
    let layoutId = created && (created.id || created.layout && created.layout.id) ? (created.id || created.layout.id) : null;
    if (!layoutId) {
      const sel = document.getElementById('adminLayoutSelect');
      layoutId = sel && sel.value ? sel.value : null;
    }
    if (layoutId) {
      const sel = document.getElementById('adminLayoutSelect'); if (sel) sel.value = layoutId;
      // set grid dimensions then open editor for visual design
      const gridRows = document.getElementById('gridRows'); if (gridRows) gridRows.value = rows;
      const gridCols = document.getElementById('gridCols'); if (gridCols) gridCols.value = cols;
      // ensure seats data cleared for fresh design
      window._admin_current_seats = null;
      await loadAdminLayout(layoutId);
      try{ openGridEditorForSelectedLayout(); }catch(e){ console.warn('openGridEditorForSelectedLayout failed', e); }
    }
  }catch(e){
    const msg = e && e.error ? e.error : JSON.stringify(e);
    if (createErrorEl) createErrorEl.textContent = msg;
  }
};

// Compatibility shim: ensure `window.groupEditor` exists early so callers
// that run before the module loads can queue calls safely.
try{ if (typeof window !== 'undefined') { window.groupEditor = window.groupEditor || { _queue: [] }; } }catch(e){}

// initial
// on load, fetch current session user then load layouts
async function init(){
  try{
    const r = await api('/me');
    if (r && r.user){
      currentUser = r.user;
      updateUIForUser();
    }
  }catch(e){
    console.warn('No active session');
  }
  // If not logged in, show the Account tab so register/login are visible
  if (!currentUser) showTab('account');
  try {
    await loadLayouts();
  } catch (e) {
    console.warn('loadLayouts error (caught in init):', e);
  }
}

// Tab handling
function showTab(name){
  document.querySelectorAll('.tabPane').forEach(p=> p.style.display = 'none');
  document.querySelectorAll('.tabBtn').forEach(b=> b.classList.remove('active'));
  const pane = document.getElementById('tab-' + name);
  if (pane) pane.style.display = 'block';
  const btn = document.querySelector(`.tabBtn[data-tab="${name}"]`);
  if (btn) btn.classList.add('active');
    // persist selected tab so it survives reloads
    if (pane && btn) {
      try { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('selectedTab', name); else { localStorage.setItem('venuegrid.selectedTab', name); } } catch(e){}
    }
}
document.querySelectorAll('.tabBtn').forEach(b=> b.onclick = ()=> showTab(b.dataset.tab));
// default tab
const _savedTab = (function(){ try{ if (window.venueCompat && typeof window.venueCompat.getItem === 'function') return window.venueCompat.getItem('selectedTab'); return localStorage.getItem('venuegrid.selectedTab'); }catch(e){ return null; } })() || 'layouts';
showTab(_savedTab);

document.getElementById('claimAdminBtn').onclick = async ()=>{
  const targetId = parseInt(document.getElementById('adminUserId').value,10);
  const secret = document.getElementById('adminSecret').value.trim();
  if (!targetId) return alert('Provide user id to promote');
  try{
    await api('/make-admin', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ userId: targetId, secret }) });
    alert('Promotion successful');
    // refresh current user in case they promoted themselves
    const r = await api('/me');
    if (r && r.user){ currentUser = r.user; updateUIForUser(); }
    if (currentUser && currentUser.is_admin) showAdminPanel();
  }catch(e){ alert(e.error || JSON.stringify(e)); }
};

// Claim invite button in Account tab
document.getElementById('claimTokenBtn').onclick = async ()=>{
  const token = document.getElementById('claimToken').value.trim();
  if (!token) return alert('Enter invite token');
  try{
    const res = await api('/claim-invite', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ token }) });
    if (res.promoted) {
      alert('Invite claimed — you are now an admin');
    } else {
      alert('Invite claimed — you can now book on the linked layout.');
    }
    const r = await api('/me'); if (r && r.user){ currentUser = r.user; updateUIForUser(); }
  }catch(e){ alert(e.error || JSON.stringify(e)); }
};

function showAdminPanel(){
  document.getElementById('adminClaim').style.display = 'none';
  document.getElementById('adminPanel').style.display = 'block';
  // load admin data
  loadAdminBookings();
  loadAdminLayouts();
  loadAdminInvites();
}

document.getElementById('refreshAdmin').onclick = loadAdminBookings;

async function loadAdminBookings(){
  try{
    const rows = await api('/admin/bookings');
    const container = document.getElementById('adminBookings');
    container.innerHTML = '';
    if (!rows.length) { container.textContent = 'No bookings'; return; }
    rows.forEach(r=>{
      const div = document.createElement('div');
      const groupInfo = r.group_label ? ` [${r.group_label}]` : '';
      div.textContent = `${r.layout_name} — seat ${r.label}${groupInfo} (row ${r.row} col ${r.col}) booked by ${r.booked_name} (uid ${r.booked_by})`;
      const b = document.createElement('button');
      b.textContent = 'Unbook';
      b.onclick = async ()=>{
        if (!confirm('Unbook this seat?')) return;
        await api('/admin/unbook', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ seatId: r.seat_id }) });
        loadAdminBookings();
        if (currentLayout) loadLayout(currentLayout.id);
      };
      div.appendChild(b);
      container.appendChild(div);
    });
  }catch(e){ console.warn(e); alert(e.error || JSON.stringify(e)); }
}

// Admin layout editor helpers
async function loadAdminLayouts(){
  try{
    const layouts = await api('/admin/layouts');
    const sel = document.getElementById('adminLayoutSelect');
    sel.innerHTML = '';
    layouts.forEach(l=>{
      const o = document.createElement('option');
      o.value = l.id;
      o.textContent = `${l.name} (${l.rows}×${l.cols})` + (l.max_per_user ? ` maxPerUser:${l.max_per_user}` : '');
      // store attributes for quick updates without reloading full list
      o.dataset.rows = l.rows;
      o.dataset.cols = l.cols;
      o.dataset.maxPerUser = l.max_per_user || '';
      sel.appendChild(o);
    });
    if (layouts.length) {
      sel.value = layouts[0].id;
      await loadAdminLayout(layouts[0].id);
      try{ openGridEditorForSelectedLayout(); }catch(e){ console.warn('openGridEditorForSelectedLayout failed', e); }
    }
    // update controls depending on whether layouts exist
    try { updateAdminLayoutControls(); } catch(e){}
  }catch(e){ console.warn(e); }
}

document.getElementById('adminLayoutSelect').onchange = async function(){
  const id = this.value;
  try { updateAdminLayoutControls(); } catch(e){}
  if (id) {
    await loadAdminLayout(id);
    // automatically open the grid editor for selected layout
    try{ openGridEditorForSelectedLayout(); }catch(e){ console.warn('openGridEditorForSelectedLayout failed', e); }
  }
};

// Auto-save layout name and max-per-user on change (debounced)
// non-blocking toast helper
function showToast(msg, timeout){
  try{
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const d = document.createElement('div');
    d.textContent = msg;
    d.style.cssText = 'pointer-events:auto;background:#222;color:#fff;padding:8px 12px;border-radius:6px;margin-top:8px;opacity:0;transition:opacity .18s ease';
    container.appendChild(d);
    // force reflow then show
    void d.offsetWidth;
    d.style.opacity = '1';
    const t = typeof timeout === 'number' ? timeout : 1400;
    setTimeout(()=>{
      d.style.opacity = '0';
      setTimeout(()=>{ try{ container.removeChild(d); }catch(e){} }, 220);
    }, t);
  }catch(e){ console.warn('showToast error', e); }
}

try{
  const nameEl = document.getElementById('editLayoutName');
  const maxEl = document.getElementById('editMaxPerUser');
  if (nameEl && maxEl) {
    const doAutoSave = window.debounce(async function(){
      const sel = document.getElementById('adminLayoutSelect');
      if (!sel || !sel.value) return;
      const id = sel.value;
      const name = nameEl.value.trim();
      const maxPerUserRaw = maxEl.value;
      const maxPerUser = maxPerUserRaw ? parseInt(maxPerUserRaw,10) : null;
      try{
        await api(`/admin/layouts/${id}`, { method: 'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, maxPerUser }) });
        // update option text in-place
        const opt = Array.from(sel.options).find(o=> String(o.value) === String(id));
        if (opt) {
          const rows = opt.dataset.rows || opt.getAttribute('data-rows') || '';
          const cols = opt.dataset.cols || opt.getAttribute('data-cols') || '';
          opt.dataset.maxPerUser = maxPerUser || '';
          opt.textContent = `${name}` + (rows && cols ? ` (${rows}×${cols})` : '') + (maxPerUser ? ` maxPerUser:${maxPerUser}` : '');
        }
        showToast('Layout saved.');
      }catch(e){ console.warn('Auto-save layout failed', e); const msgEl = document.getElementById('adminLayoutMsg'); if (msgEl) msgEl.textContent = e.error || (e && e.message) || JSON.stringify(e); }
    }, 700);
    nameEl.addEventListener('input', doAutoSave);
    maxEl.addEventListener('input', doAutoSave);
  }
}catch(e){ console.warn('Failed to wire auto-save for layout editor', e); }

// Enable/disable admin layout controls depending on selection
function updateAdminLayoutControls(){
  const sel = document.getElementById('adminLayoutSelect');
  const saveGridBtn = document.getElementById('saveGridBtn');
  const saveLayoutBtn = document.getElementById('saveLayoutBtn');
  const deleteLayoutBtn = document.getElementById('deleteLayoutBtn');
  const createInviteBtn = document.getElementById('createInviteBtn');
  const adminLayoutMsg = document.getElementById('adminLayoutMsg');
  const hasLayouts = sel && sel.options && sel.options.length > 0;
  const hasSelection = hasLayouts && sel.value;
  // openGridEditor is triggered automatically on selection
  if (saveGridBtn) saveGridBtn.disabled = !hasSelection;
  if (saveLayoutBtn) saveLayoutBtn.disabled = !hasSelection;
  if (deleteLayoutBtn) deleteLayoutBtn.disabled = !hasSelection;
  if (createInviteBtn) createInviteBtn.disabled = !hasLayouts;
  if (!hasLayouts) {
    if (adminLayoutMsg) adminLayoutMsg.textContent = 'No layouts available';
  } else {
    if (adminLayoutMsg) adminLayoutMsg.textContent = '';
  }
}

async function loadAdminLayout(id){
  document.getElementById('adminLayoutMsg').textContent = '';
  const r = await api(`/admin/layouts/${id}`);
  const layout = r.layout;
  document.getElementById('editLayoutName').value = layout.name;
  document.getElementById('editMaxPerUser').value = layout.max_per_user || '';
  // prepare Grid Editor defaults (visual editor is primary)
  // prepare grid editor defaults
  document.getElementById('gridRows').value = layout.rows;
  document.getElementById('gridCols').value = layout.cols;
  // store latest seats for editor
  window._admin_current_seats = r.seats;
  try{
    // populate editor groupMeta from server groups (if present)
    _editor.groupMeta = _editor.groupMeta || {};
    if (r.groups && Array.isArray(r.groups)) {
      r.groups.forEach(g => {
        try{
          const name = g.name;
          _editor.groupMeta[name] = _editor.groupMeta[name] || {};
          if (g.id) _editor.groupMeta[name].id = g.id;
          if (g.base) _editor.groupMeta[name].base = g.base;
          if (typeof g.num === 'number') _editor.groupMeta[name].num = g.num;
          if (g.prefix) _editor.groupMeta[name].prefix = g.prefix;
          if (g.data) {
            try{ _editor.groupMeta[name].data = JSON.parse(g.data); }catch(e){ _editor.groupMeta[name].data = g.data; }
          }
        }catch(e){}
      });
    }
  }catch(e){ console.warn('populate groupMeta failed', e); }
  // If a local editor draft exists with different dimensions, prompt to restore or discard
  try{
    const draft = getEditorDraft(layout.id);
    if (draft && (draft.rows !== layout.rows || draft.cols !== layout.cols)){
      const restore = confirm('A local draft exists for this layout with different dimensions. Restore draft? Click Cancel to discard.');
      if (restore) {
        try{ restoreEditorDraft(draft); }catch(e){ console.warn('restoreEditorDraft failed', e); }
      } else {
        try{ localStorage.removeItem(EDITOR_DRAFT_KEY + '.' + String(layout.id)); }catch(e){}
      }
    }
  }catch(e){}
}

// Save button removed: autosave handles layout name and max-per-user changes.

// Relabel textarea removed — use Grid Editor to edit and save layout cells.

document.getElementById('deleteLayoutBtn').onclick = async ()=>{
  if (!confirm('Delete this layout and all its seats?')) return;
  const sel = document.getElementById('adminLayoutSelect');
  if (!sel || !sel.value) { document.getElementById('adminLayoutMsg').textContent = 'Select a layout first'; return; }
  const id = sel.value;
  try{
    await api(`/admin/layouts/${id}`, { method:'DELETE' });
    document.getElementById('adminLayoutMsg').textContent = 'Deleted.';
    selection.clear();
    await loadLayouts();
    await loadAdminLayouts();
    if (currentLayout && currentLayout.id == id) {
      currentLayout = null;
      document.getElementById('layoutTitle').textContent = '';
      document.getElementById('seatsGrid').innerHTML = '';
    }
  }catch(e){ document.getElementById('adminLayoutMsg').textContent = e.error || JSON.stringify(e); }
};

// --- Grid editor with drag-to-draw, multi-select, undo/redo, preview, cancel ---
let _editor = {
  rows: 0, cols: 0,
  original: [], // original cells
  cells: [],     // working cells
  history: [],
  histIndex: -1,
  previewOn: true,
  groupMeta: {},
  _previewAssignments: {},
  dragging: false,
  dragStart: null,
  dragEnd: null
  , _suppressAutosave: false
};

// expose editor object to other scripts that expect `window._editor`
window._editor = _editor;
// pending selection stored while inline group editor is open
let _pendingSelection = null;

// robustly compute current group list for dropdowns: prefer editor cells/groupMeta, fall back to admin seats cache
function computeGroupList(){
  let list = (window.getExistingGroupNames ? window.getExistingGroupNames() : [] ) || [];
  if (!list || !list.length) {
    const s = new Set();
      try{
        // prefer editor cells
        const cells = (window._editor && (window._editor.cells && window._editor.cells.length ? window._editor.cells : window._editor.original)) || [];
        (cells || []).forEach(c=>{ if (c && c.group) { const gn = window.getGroupName ? window.getGroupName(c.group) : (typeof c.group === 'string' ? c.group : (c.group && c.group.name ? c.group.name : null)); if (gn) s.add(gn); } });
      // include any data from the editor original snapshot (preferred over external cache)
      // (we already prefer working `cells` or `original` above)
      // include groupMeta keys
      if (window._editor && window._editor.groupMeta) Object.keys(window._editor.groupMeta).forEach(k=>{ if (k) s.add(k); });
      // finally, try to read rendered DOM badges if present
      try{
        document.querySelectorAll && document.querySelectorAll('#gridCanvas .editor-cell div:nth-child(2)').forEach(d=>{ const txt = (d.textContent||'').trim(); if (txt) s.add(txt); });
      }catch(e){}
    }catch(e){}
    list = Array.from(s).sort();
  }
  return list;
}

// resolve a displayed group label or an internal key to the internal group key present in _editor.groupMeta
function resolveInternalGroupKey(name){
  if (!name) return name;
  try{
    // exact internal key present
    if (_editor && _editor.groupMeta && Object.prototype.hasOwnProperty.call(_editor.groupMeta, name)) return name;
    const normalize = s => String(s || '').replace(/\s+/g,'').toLowerCase();
    const target = normalize(name);
    // try to match by groupMeta base+num (allow optional space)
    if (_editor && _editor.groupMeta){
      const keys = Object.keys(_editor.groupMeta);
      for (let i=0;i<keys.length;i++){
        const k = keys[i];
        try{
          const gm = _editor.groupMeta[k] || {};
          const base = gm.base || k;
          const num = (typeof gm.num === 'number') ? gm.num : (gm.num ? parseInt(gm.num,10) : null);
          const cand1 = String(base) + (num ? String(num) : '');
          const cand2 = String(base) + ' ' + (num ? String(num) : '');
          if (normalize(cand1) === target || normalize(cand2) === target) return k;
        }catch(e){}
      }
    }
    // finally, try to find a seat whose group object carries a human-facing label that matches
    if (_editor && Array.isArray(_editor.cells)){
      for (let i=0;i<_editor.cells.length;i++){
        const c = _editor.cells[i];
        if (!c || !c.group) continue;
        try{
          const g = c.group;
          const cand = (g && (g.group_label || g.label || g.display)) ? (g.group_label || g.label || g.display) : (g && g.name ? g.name : null);
          if (cand && normalize(cand) === target) return (g && g.name) ? g.name : name;
        }catch(e){}
      }
    }
  }catch(e){}
  return name;
}

function isSeatInGroup(cell, key){
  if (!cell || !cell.group) return false;
  try{
    const gn = window.getGroupName ? window.getGroupName(cell.group) : (cell.group && cell.group.name ? cell.group.name : null);
    if (gn && String(gn) === String(key)) return true; 
    const gobj = window.getGroup ? window.getGroup(cell.group) : (cell.group && typeof cell.group === 'object' ? cell.group : null);
    if (gobj && gobj.name && String(gobj.name) === String(key)) return true;
    return false;
  }catch(e){ return false; }
}

// helper functions (extracted to public/lib/editorHelpers.js)

function pushHistory(newCells){
  // keep copies
  _editor.history = _editor.history.slice(0, _editor.histIndex+1);
  _editor.history.push(cloneCells(newCells));
  _editor.histIndex = _editor.history.length - 1;
  updateUndoRedoButtons();
  try{ if (!(_editor && _editor._suppressAutosave)) scheduleEditorAutosave(); }catch(e){}
}

// expose for other modules that access via window.pushHistory
try{ if (typeof window !== 'undefined' && typeof window.pushHistory !== 'function') window.pushHistory = pushHistory; }catch(e){}

// Autosave helpers: localStorage draft + optional server push
const EDITOR_DRAFT_KEY = (window.venueCompat && window.venueCompat.prefKey) ? window.venueCompat.prefKey('editor.draft') : 'venuegrid.editor.draft';
const LEGACY_EDITOR_DRAFT_KEY = (window.venueCompat && window.venueCompat.legacyKey) ? window.venueCompat.legacyKey(EDITOR_DRAFT_KEY) : 'venuegrid.editor.draft';
let _autosaveDirty = false;
let _autosaveServerEnabled = false; // best-practice: disable server pushes by default

function saveEditorDraftToLocal(){
  try{
    const sel = document.getElementById('adminLayoutSelect');
    const layoutId = sel && sel.value ? String(sel.value) : null;
    if (!layoutId) return;
    const payload = {
      layoutId,
      rows: _editor.rows,
      cols: _editor.cols,
      cells: (_editor.cells || []).map(x=> x ? x : null),
      groupMeta: _editor.groupMeta || {},
      ts: Date.now()
    };
    // don't save empty drafts (no cells at all)
    const hasContent = (payload.cells || []).some(c => c != null);
    if (!hasContent) {
      // remove any existing empty draft to avoid confusing the user
      try{ localStorage.removeItem(EDITOR_DRAFT_KEY + '.' + layoutId); }catch(e){}
      _autosaveDirty = false;
      try{ updateEditorUnsavedIndicator(); }catch(e){}
      return;
    }
    localStorage.setItem(EDITOR_DRAFT_KEY + '.' + layoutId, JSON.stringify(payload));
    _autosaveDirty = false;
  }catch(e){ console.warn('saveEditorDraftToLocal failed', e); }
}

async function pushEditorToServer(){
  try{
    if (!_autosaveServerEnabled) return;
    const sel = document.getElementById('adminLayoutSelect');
    const layoutId = sel && sel.value ? sel.value : null;
    if (!layoutId) return;
    const rows = _editor.rows;
    const cols = _editor.cols;
    const cells = (_editor.cells || []).map(x=> x ? x : null);
    // use the same endpoint as Save Grid button
    await api(`/admin/layouts/${layoutId}/grid`, { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ rows, cols, cells, groupMeta: _editor.groupMeta || {} }) });
    showToast('Draft pushed to server');
    // clear local draft after successful push
    try{ localStorage.removeItem(EDITOR_DRAFT_KEY + '.' + String(layoutId)); }catch(e){}
  }catch(e){ console.warn('pushEditorToServer failed', e); }
}

// Autosave only saves drafts locally. Server-side pushes are disabled by default
// and will only occur on explicit `Save Grid` to avoid premature persistence.
const scheduleEditorAutosave = (function(){
  const localSave = window.debounce(()=>{ try{ saveEditorDraftToLocal(); }catch(e){} }, 1200);
  return function(){
    _autosaveDirty = true;
    try{ localSave(); }catch(e){}
    try{ updateEditorUnsavedIndicator(); }catch(e){}
  };
})();

// attempt to restore a draft when opening a layout editor
// return parsed draft object (not applying) so caller may prompt user
function getEditorDraft(layoutId){
  try{
    if (!layoutId) return null;
    const key = EDITOR_DRAFT_KEY + '.' + String(layoutId);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (d && d.cells && d.ts && (Date.now() - d.ts) < 1000 * 60 * 60 * 24 * 7) return d;
  }catch(e){ console.warn('getEditorDraft failed', e); }
  return null;
}

function restoreEditorDraft(d){
  try{
    if (!d) return;
    _editor.rows = d.rows || _editor.rows;
    _editor.cols = d.cols || _editor.cols;
    try{ const gr = document.getElementById('gridRows'); if (gr) gr.value = _editor.rows; const gc = document.getElementById('gridCols'); if (gc) gc.value = _editor.cols; }catch(e){}
    try{ _editor.groupMeta = d.groupMeta || _editor.groupMeta || {}; }catch(e){}
    _editor.original = cloneCells(d.cells);
    _editor.cells = cloneCells(d.cells);
    _editor.history = [];
    _editor.histIndex = -1;
    // avoid scheduling autosave when restoring state programmatically
    _editor._suppressAutosave = true;
    try{ pushHistory(_editor.cells); }catch(e){}
    _editor._suppressAutosave = false;
    showToast('Restored editor draft');
    updateEditorUnsavedIndicator();
  }catch(e){ console.warn('restoreEditorDraft failed', e); }
}

function isEditorDirty(){
  try{
    const a = _editor.original || [];
    const b = _editor.cells || [];
    if (a.length !== b.length) return true;
    for (let i=0;i<a.length;i++){
      const ai = a[i]; const bi = b[i];
      if (!ai && !bi) continue;
      if (!ai || !bi) return true;
      const aGroupName = ai.group ? (window.getGroupName ? window.getGroupName(ai.group) : (typeof ai.group === 'string' ? ai.group : (ai.group && ai.group.name ? ai.group.name : ai.group))) : null;
      const bGroupName = bi.group ? (window.getGroupName ? window.getGroupName(bi.group) : (typeof bi.group === 'string' ? bi.group : (bi.group && bi.group.name ? bi.group.name : bi.group))) : null;
      if (ai.label !== bi.label || aGroupName !== bGroupName) return true;
    }
  }catch(e){ return true; }
  return false;
}

function updateEditorUnsavedIndicator(){
  try{
    const el = document.getElementById('editorUnsavedIndicator'); if (!el) return;
    const dirty = _autosaveDirty || isEditorDirty();
    el.style.display = dirty ? 'block' : 'none';
  }catch(e){ }
}

// Resize editor helper: preserve existing labels where possible
function resizeEditor(newRows, newCols){
  const oldRows = _editor.rows;
  const oldCols = _editor.cols;
  const oldCells = _editor.cells || [];
  const newTotal = newRows * newCols;
  const newCells = new Array(newTotal).fill(null);
  const copyRows = Math.min(oldRows, newRows);
  const copyCols = Math.min(oldCols, newCols);
  for (let r = 0; r < copyRows; r++){
    for (let c = 0; c < copyCols; c++){
      const oldIdx = r * oldCols + c;
      const newIdx = r * newCols + c;
      newCells[newIdx] = oldCells[oldIdx] || null;
    }
  }
  _editor.rows = newRows;
  _editor.cols = newCols;
  _editor.cells = cloneCells(newCells);
  _editor.original = cloneCells(newCells);
  // update inputs
  const gridRows = document.getElementById('gridRows'); if (gridRows) gridRows.value = newRows;
  const gridCols = document.getElementById('gridCols'); if (gridCols) gridCols.value = newCols;
  pushHistory(_editor.cells);
  renderGridEditor();
}

function updateUndoRedoButtons(){
  document.getElementById('undoBtn').disabled = _editor.histIndex <= 0;
  document.getElementById('redoBtn').disabled = _editor.histIndex >= _editor.history.length -1;
}

function renderGridEditor(){ if (window.gridRenderer && typeof window.gridRenderer.renderGridEditor === 'function') return window.gridRenderer.renderGridEditor(); }
function startDrag(idx){ if (window.gridRenderer && typeof window.gridRenderer.startDrag === 'function') return window.gridRenderer.startDrag(idx); }
function updateDrag(idx){ if (window.gridRenderer && typeof window.gridRenderer.updateDrag === 'function') return window.gridRenderer.updateDrag(idx); }
function highlightDrag(){ if (window.gridRenderer && typeof window.gridRenderer.highlightDrag === 'function') return window.gridRenderer.highlightDrag(); }
function endDrag(){ if (window.gridRenderer && typeof window.gridRenderer.endDrag === 'function') return window.gridRenderer.endDrag(); }

// render persistent group list next to the grid (delegates to module)
async function renderGroupList(retries){
  retries = typeof retries === 'number' ? retries : 0;
  if (window.groupEditor && typeof window.groupEditor.renderGroupList === 'function') return window.groupEditor.renderGroupList();
  // wait briefly for module to load (avoid race when scripts load out-of-order)
  if (retries >= 10) return; // give up after ~1s
  await new Promise(r => setTimeout(r, 100));
  return renderGroupList(retries + 1);
}

// nextGroupName/nextGroupNumber and groupColor are provided by public/lib/editorHelpers.js

// Expose renderGroupList globally for other modules/tests that may call it
try{ if (typeof window !== 'undefined' && typeof renderGroupList === 'function') window.renderGroupList = renderGroupList; }catch(e){}

function showGroupEditor(aR,bR,aC,bC,opts){ if (window.groupEditor && typeof window.groupEditor._showGroupEditor === 'function') return window.groupEditor._showGroupEditor(aR,bR,aC,bC,opts); }
function hideGroupEditor(){ if (window.groupEditor && typeof window.groupEditor._hideGroupEditor === 'function') return window.groupEditor._hideGroupEditor(); }
function removeGroupFromSelection(){ if (window.groupEditor && typeof window.groupEditor.removeGroupFromSelection === 'function') return window.groupEditor.removeGroupFromSelection(); }
function selectGroup(name){ if (window.groupEditor && typeof window.groupEditor.selectGroup === 'function') return window.groupEditor.selectGroup(name); }
function selectGroupToggle(name, idx){ if (window.groupEditor && typeof window.groupEditor.selectGroupToggle === 'function') return window.groupEditor.selectGroupToggle(name, idx); }
function isSeatInGroup(cell, key){ if (window.groupEditor && typeof window.groupEditor.isSeatInGroup === 'function') return window.groupEditor.isSeatInGroup(cell, key); return false; }

function addSeatToGroup(idx, groupName){
  return window.groupService.addSeatToGroup(idx, groupName);
}

function removeSeatFromGroup(idx){
  return window.groupService.removeSeatFromGroup(idx);
}

function applyCellEditor(idx){
  const labelIn = document.getElementById('cellLabelInput');
  const newLabel = labelIn ? labelIn.value.trim() : '';
  const copy = cloneCells(_editor.cells);
  const old = copy[idx] || { label: null, group: null };
  // enforce uniqueness of (group,label) within the same group
  if (old.group && newLabel) {
    const dup = copy.some((c,i)=> i !== idx && c && c.group && window.getGroupName(c.group) === window.getGroupName(old.group) && c.label === newLabel);
    if (dup) {
      try{ document.getElementById('cellEditorMsg').textContent = 'Label already used in this group'; }catch(e){}
      try{ showToast('Label already used in this group'); }catch(e){}
      return;
    }
  }
  copy[idx] = { label: newLabel || null, group: old.group || null };
  _editor.cells = copy; pushHistory(_editor.cells); renderGridEditor();
  // numeric group id is no longer edited per-seat; group metadata should be edited in the Group Editor
  try{ document.getElementById('cellEditorMsg').textContent = 'Updated.'; }catch(e){}
  try{ showToast('Seat updated'); }catch(e){}
}

function removeOnlyGroupFromCell(idx){
  const copy = cloneCells(_editor.cells);
  if (copy[idx]) { copy[idx] = { label: copy[idx].label || null, group: null }; }
  _editor.cells = copy; pushHistory(_editor.cells); renderGridEditor();
  try{ document.getElementById('cellEditorMsg').textContent = 'Group removed.'; }catch(e){}
  try{ showToast('Group removed from seat'); }catch(e){}
  // if the inline editor was open for this cell, refresh it so it no longer shows the old group
  try{
    const cols = _editor.cols || 1;
    const r = Math.floor(idx / cols), c = idx % cols;
    if (_pendingSelection && _pendingSelection.aR === r && _pendingSelection.aC === c && _pendingSelection.bR === r && _pendingSelection.bC === c) {
      // update pendingSelection and re-open single-cell editor to refresh displayed group
      _pendingSelection = { aR: r, bR: r, aC: c, bC: c, groupName: null, single: true, opts: { allowAutoName: false } };
      showGroupEditor(r, r, c, c, { allowAutoName: false, single: true });
    }
  }catch(e){}
}

function clearCell(idx){
  const copy = cloneCells(_editor.cells);
  copy[idx] = null;
  _editor.cells = copy; pushHistory(_editor.cells); renderGridEditor(); hideGroupEditor();
  try{ showToast('Seat removed'); }catch(e){}
}

function applyGroupEditor(){
  if (!_pendingSelection) return;
  const { aR, bR, aC, bC } = _pendingSelection;
  const gIn = document.getElementById('groupNameInput');
  const pIn = document.getElementById('labelPrefixInput');
  const sIn = document.getElementById('startNumberInput');
  let grp = (gIn && gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : (gIn ? gIn.value.trim() : '');
  const prefix = pIn ? pIn.value.trim() : '';
  const startNum = sIn ? parseInt(sIn.value,10) || 1 : 1;
  if (!grp && _pendingSelection.opts && _pendingSelection.opts.allowAutoName){
    try{
      const cur = parseInt((window.venueCompat && typeof window.venueCompat.getItem === 'function' ? window.venueCompat.getItem('tableCounter') : (localStorage.getItem('venuegrid.tableCounter') || '0')) || '0',10) || 0;
      const nextNum = (typeof window.nextTableNumber === 'function') ? window.nextTableNumber() : (cur + 1);
      grp = 'Table' + nextNum;
      try{ if (nextNum > cur) { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('tableCounter', String(nextNum)); else localStorage.setItem('venuegrid.tableCounter', String(nextNum)); } }catch(e){}
      try{ _editor.groupMeta = _editor.groupMeta || {}; _editor.groupMeta[grp] = _editor.groupMeta[grp] || {}; _editor.groupMeta[grp].base = 'Table'; _editor.groupMeta[grp].num = nextNum; }catch(e){}
    }catch(e){}
  }
  const copy = cloneCells(_editor.cells);
  let counter = startNum;
  // determine target indices (respect memberIndices for non-rectangular selections)
  let targetIndices = null;
  if (_pendingSelection && Array.isArray(_pendingSelection.memberIndices) && _pendingSelection.memberIndices.length) {
    // sort indices in row-major order for deterministic numbering
    targetIndices = _pendingSelection.memberIndices.slice().sort((a,b)=> a-b);
  } else {
    targetIndices = [];
    for (let r = aR; r <= bR; r++){
      for (let c = aC; c <= bC; c++){
        targetIndices.push(r * _editor.cols + c);
      }
    }
  }
  // collect intended assignments and check for conflicts in the target group
  const assigned = {}; // label -> [idx,...]
  for (let ti = 0; ti < targetIndices.length; ti++){
    const idx = targetIndices[ti];
    const lab = (prefix && prefix.length>0) ? (prefix + (startNum + ti)) : String(startNum + ti);
    assigned[lab] = assigned[lab] || [];
    assigned[lab].push(idx);
  }
  if (grp && grp.length>0) {
    // check existing cells in same group outside selection for label collisions
    const conflicts = [];
    (_editor.cells || []).forEach((c,i)=>{
      if (!c || !c.group || window.getGroupName(c.group) !== grp) return;
      // if i is inside our selected range, skip (it will be overwritten)
      const rr = Math.floor(i/_editor.cols), cc = i % _editor.cols;
      if (rr >= aR && rr <= bR && cc >= aC && cc <= bC) return;
      if (c.label && assigned[c.label]) {
        conflicts.push({label:c.label, at:i});
      }
    });
    if (conflicts.length) {
      try{ document.getElementById('groupEditorMsg').textContent = 'Duplicate label(s) would collide with existing group members'; }catch(e){}
      try{ showToast('Duplicate label(s) for group — choose a different start/prefix'); }catch(e){}
      return;
    }
  }
    // apply assignments to targetIndices in order
    for (let ti = 0; ti < targetIndices.length; ti++){
      const idx = targetIndices[ti];
      const lab = (prefix && prefix.length>0) ? (prefix + (startNum + ti)) : String(startNum + ti);
      copy[idx] = { label: lab, group: (grp && grp.length>0) ? window.buildGroupObject(grp) : null };
    }
  _editor.cells = copy; pushHistory(_editor.cells); renderGridEditor(); hideGroupEditor();
  // user feedback
  try{ document.getElementById('groupEditorMsg').textContent = 'Applied.'; }catch(e){}
  try{ showToast('Group applied'); }catch(e){}
  // no bounding-box preference to persist (members-only live-apply)
  // clear any preview state now that we've applied changes
  clearPreview();
}

// Apply group changes immediately (used for live updates). Uses same semantics as applyGroupEditor
function applyGroupChangesImmediate(grp, prefix, startNum, num){
  if (!_pendingSelection) return;
  const { aR, bR, aC, bC } = _pendingSelection;
  let g = grp ? grp.trim() : '';
  const pref = prefix ? prefix : '';
  const startN = parseInt(startNum,10) || 1;
  const numericId = num ? parseInt(num,10) : null;
  // members-only live-apply: prefer explicit memberIndices, then group-derived members, else rectangle
  // auto-name if allowed and no group provided
  if (!g && _pendingSelection.opts && _pendingSelection.opts.allowAutoName){
    try{
      const cur = parseInt((window.venueCompat && typeof window.venueCompat.getItem === 'function' ? window.venueCompat.getItem('tableCounter') : (localStorage.getItem('venuegrid.tableCounter') || '0')) || '0',10) || 0;
      const nextNum = (typeof window.nextGroupNumber === 'function') ? window.nextGroupNumber() : (cur + 1);
      g = 'Table' + nextNum;
      try{ if (nextNum > cur) { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('tableCounter', String(nextNum)); else localStorage.setItem('venuegrid.tableCounter', String(nextNum)); } }catch(e){}; _pendingSelection.groupName = g;
      try{ _editor.groupMeta = _editor.groupMeta || {}; _editor.groupMeta[g] = _editor.groupMeta[g] || {}; _editor.groupMeta[g].base = 'Table'; _editor.groupMeta[g].num = nextNum; }catch(e){}
    }catch(e){}
  }
  const copy = cloneCells(_editor.cells);
  // determine target indices: prefer explicit member indices
  let targetIndices = [];
  if (_pendingSelection && Array.isArray(_pendingSelection.memberIndices) && _pendingSelection.memberIndices.length) {
    targetIndices = _pendingSelection.memberIndices.slice().sort((a,b)=> a-b);
  } else if (_pendingSelection && _pendingSelection.groupName) {
    (_editor.cells || []).forEach((c,i)=>{ if (c && c.group && window.getGroupName(c.group) === _pendingSelection.groupName) targetIndices.push(i); });
    if (!targetIndices.length) {
      for (let r = aR; r <= bR; r++){
        for (let c = aC; c <= bC; c++){
          targetIndices.push(r * _editor.cols + c);
        }
      }
    }
  } else {
    for (let r = aR; r <= bR; r++){
      for (let c = aC; c <= bC; c++){
        targetIndices.push(r * _editor.cols + c);
      }
    }
  }
  // detect conflicts with existing cells in same group outside selection
  if (g && g.length>0){
    const conflicts = [];
    (_editor.cells || []).forEach((c,i)=>{
      if (!c || c.group !== g) return;
      if (targetIndices.indexOf(i) !== -1) return; // will be overwritten
      // if existing label equals any of the intended labels, conflict
      // compute intended labels set
    });
    // build set of intended labels
    const intended = new Set();
    for (let ti = 0; ti < targetIndices.length; ti++){
      const lab = (pref && pref.length>0) ? (pref + (startN + ti)) : String(startN + ti);
      intended.add(lab);
    }
    (_editor.cells || []).forEach((c,i)=>{ if (c && c.group && window.getGroupName(c.group) === g && intended.has(c.label) && targetIndices.indexOf(i) === -1) conflicts.push({label:c.label, at:i}); });
    if (conflicts.length){ try{ document.getElementById('groupEditorMsg').textContent = 'Duplicate label(s) would collide with existing group members'; }catch(e){}; return; }
  }
  // apply assignments to targetIndices in order
    for (let ti = 0; ti < targetIndices.length; ti++){
      const idx = targetIndices[ti];
      const lab = (pref && pref.length>0) ? (pref + (startN + ti)) : String(startN + ti);
      copy[idx] = { label: lab, group: (g && g.length>0) ? window.buildGroupObject(g) : null };
    }
  _editor.cells = copy; pushHistory(_editor.cells); renderGridEditor();
  try{ if (g && g.length>0) _editor.groupMeta[g] = _editor.groupMeta[g] || {}; _editor.groupMeta[g].prefix = pref || ''; if (g && numericId && !isNaN(numericId) && numericId>0) { _editor.groupMeta[g].num = numericId; _editor.groupMeta[g].base = _editor.groupMeta[g].base || 'Table'; try{ const cur = parseInt((window.venueCompat && typeof window.venueCompat.getItem === 'function' ? window.venueCompat.getItem('tableCounter') : (localStorage.getItem('venuegrid.tableCounter') || '0')) || '0',10)||0; if (numericId > cur) { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('tableCounter', String(numericId)); else localStorage.setItem('venuegrid.tableCounter', String(numericId)); } }catch(e){} } }catch(e){}
    // no bounding-box preference persisted
  
  // clear any preview state used for bounding-box preview
  try{ clearPreview(); }catch(e){}
  try{ document.getElementById('groupEditorMsg').textContent = 'Applied.'; }catch(e){}
}

function clearPreview(){ return window.previewService.clearPreview(); }

function computeTargetIndicesForSelection(aR,bR,aC,bC, groupName, preferMembersOnly){ return window.previewService.computeTargetIndicesForSelection(aR,bR,aC,bC, groupName, preferMembersOnly); }

function previewGroupChanges(grp, pref, startN){ return window.previewService.previewGroupChanges(grp, pref, startN); }

function commitApplyGroupChanges(grp, pref, startN, num){ return window.previewService.commitApplyGroupChanges(grp, pref, startN, num); }

const debouncedApplyGroup = debounce(function(g,p,s,n){ applyGroupChangesImmediate(g,p,s,n); }, 250);

// wire inline editor buttons
const removeBtn = document.getElementById('removeGroupBtn'); if (removeBtn) removeBtn.onclick = removeGroupFromSelection;
const cancelBtn = document.getElementById('cancelGroupBtn'); if (cancelBtn) cancelBtn.onclick = hideGroupEditor;

// bounding-box/apply-to-rectangle option removed; editor always applies to actual members

function openGridEditorForSelectedLayout(){
  const sel = document.getElementById('adminLayoutSelect');
  const id = sel && sel.value;
  if (!id) return alert('Select a layout first');
  // initialize editor: prefer existing _editor.original/_editor.cells (if populated), else use server seats
  const rows = parseInt(document.getElementById('gridRows').value,10);
  const cols = parseInt(document.getElementById('gridCols').value,10);
  _editor.rows = rows; _editor.cols = cols;
  const total = rows * cols;
  let cells = null;
  try{
    // prefer already-populated editor snapshot (e.g., restored draft or prior load)
    if (_editor && Array.isArray(_editor.original) && _editor.original.length === total) {
      cells = _editor.original.map(x => x ? { label: x.label || null, group: x.group || null } : null);
    } else if (_editor && Array.isArray(_editor.cells) && _editor.cells.length === total) {
      cells = _editor.cells.map(x => x ? { label: x.label || null, group: x.group || null } : null);
    } else {
      const map = {};
      (window._admin_current_seats || []).forEach(s => {
        let label = s.label || null;
        const rawGroup = s.group || s.group_label || s.group_name || null;
        if (!rawGroup && label === '1') label = null;
        let groupObj = null;
        if (rawGroup) {
          if (typeof rawGroup === 'string') groupObj = window.buildGroupObject(rawGroup);
          else if (typeof rawGroup === 'object') {
            // if server supplied a full group object, prefer it; normalize to include name
            if (rawGroup.name) {
              // ensure we include known meta when available locally
              groupObj = window.buildGroupObject(rawGroup.name);
              try{ if (rawGroup.base) groupObj.base = rawGroup.base; }catch(e){}
              try{ if (rawGroup.num) groupObj.num = rawGroup.num; }catch(e){}
              try{ if (rawGroup.prefix) groupObj.prefix = rawGroup.prefix; }catch(e){}
              try{ if (rawGroup.data) groupObj.data = rawGroup.data; }catch(e){}
            } else {
              groupObj = rawGroup;
            }
          }
        }
        map[(s.row-1)*cols + (s.col-1)] = { label: label, group: groupObj };
      });
      cells = new Array(total).fill(null).map((_,i)=> map[i] || null);
    }
  }catch(e){ cells = new Array(total).fill(null).map(()=> null); }
  // check for a local draft; if present, prefer to auto-restore non-empty drafts,
  // otherwise fall back to offering restore/ignore via non-blocking banner
  const draft = getEditorDraft(id);
  if (draft) {
    try{
      const hasContent = Array.isArray(draft.cells) && draft.cells.some(c => c != null);
      if (hasContent) {
        try{ localStorage.removeItem(EDITOR_DRAFT_KEY + '.' + String(id)); }catch(e){}
        restoreEditorDraft(draft);
        renderGridEditor();
      } else {
        const banner = document.getElementById('editorDraftBanner');
        const restoreBtn = document.getElementById('restoreDraftBtn');
        const ignoreBtn = document.getElementById('ignoreDraftBtn');
        const msg = document.getElementById('editorDraftMsg');
        if (banner && restoreBtn && ignoreBtn && msg){
          msg.textContent = `A local draft from ${new Date(draft.ts).toLocaleString()} was found.`;
          banner.style.display = 'block';
          restoreBtn.onclick = ()=>{ banner.style.display = 'none'; try{ localStorage.removeItem(EDITOR_DRAFT_KEY + '.' + String(id)); }catch(e){} restoreEditorDraft(draft); renderGridEditor(); };
          ignoreBtn.onclick = ()=>{ banner.style.display = 'none'; try{ localStorage.removeItem(EDITOR_DRAFT_KEY + '.' + String(id)); }catch(e){} _editor.original = cloneCells(cells); _editor.cells = cloneCells(cells); _editor._suppressAutosave = true; try{ pushHistory(_editor.cells); }catch(e){} _editor._suppressAutosave = false; renderGridEditor(); };
        } else {
          _editor.original = cloneCells(cells); _editor.cells = cloneCells(cells);
        }
      }
    }catch(e){ _editor.original = cloneCells(cells); _editor.cells = cloneCells(cells); }
  } else {
    _editor.original = cloneCells(cells); _editor.cells = cloneCells(cells);
  }
  _editor.history = [];
  _editor.histIndex = -1;
  _editor._suppressAutosave = true;
  try{ pushHistory(_editor.cells); }catch(e){}
  _editor._suppressAutosave = false;
  try{ updateEditorUnsavedIndicator(); }catch(e){}
  try{ console.log('openGridEditorForSelectedLayout -> groups:', getExistingGroupNames(), 'groupMeta:', _editor.groupMeta, 'cells snapshot:', _editor.cells && _editor.cells.slice(0,12)); }catch(e){}
  _editor.previewOn = true;
  const pt = document.getElementById('previewToggle'); if (pt) { pt.textContent = 'Preview Edits: ON'; pt.title = 'Toggle between viewing your working edits (ON) and the saved layout (OFF)'; }
  const ge = document.getElementById('gridEditor'); if (ge) ge.style.display = 'block';
  try{ setKeyboardHint(_defaultKeyboardHint); }catch(e){}
  renderGridEditor();
}

document.getElementById('undoBtn').onclick = function(){ if (_editor.histIndex>0){ _editor.histIndex--; _editor.cells = cloneCells(_editor.history[_editor.histIndex]); renderGridEditor(); updateUndoRedoButtons(); } };
document.getElementById('redoBtn').onclick = function(){ if (_editor.histIndex < _editor.history.length-1){ _editor.histIndex++; _editor.cells = cloneCells(_editor.history[_editor.histIndex]); renderGridEditor(); updateUndoRedoButtons(); } };
document.getElementById('previewToggle').onclick = function(){
  _editor.previewOn = !_editor.previewOn;
  const pt = document.getElementById('previewToggle'); if (pt) { pt.textContent = 'Preview Edits: ' + (_editor.previewOn ? 'ON' : 'OFF'); pt.title = _editor.previewOn ? 'Showing your working edits and previews' : 'Showing the saved layout (working edits hidden)'; }
  // re-render to show original vs working
  if (!_editor.previewOn){ // show original
    const save = _editor.cells; _editor.cells = cloneCells(_editor.original); renderGridEditor(); _editor.cells = save; // keep working copy but show original
  } else { renderGridEditor(); }
};
document.getElementById('cancelChangesBtn').onclick = function(){ if (!confirm('Discard all unsaved changes?')) return; _editor.cells = cloneCells(_editor.original); _editor.history = []; _editor.histIndex = -1; pushHistory(_editor.cells); renderGridEditor(); };

// when rows/cols change, just update the inputs and re-init view; user must reopen editor to re-init state
document.getElementById('gridRows').onchange = function(){
  const v = parseInt(this.value,10) || 0;
  const editorVisible = document.getElementById('gridEditor') && document.getElementById('gridEditor').style.display !== 'none';
  if (editorVisible) {
    const cols = _editor.cols || (parseInt(document.getElementById('gridCols').value,10) || 1);
    resizeEditor(v || 1, cols);
  } else {
    const c = document.getElementById('gridCanvas'); if (c) c.innerHTML = '';
  }
};
document.getElementById('gridCols').onchange = function(){
  const v = parseInt(this.value,10) || 0;
  const editorVisible = document.getElementById('gridEditor') && document.getElementById('gridEditor').style.display !== 'none';
  if (editorVisible) {
    const rows = _editor.rows || (parseInt(document.getElementById('gridRows').value,10) || 1);
    resizeEditor(rows, v || 1);
  } else {
    const c = document.getElementById('gridCanvas'); if (c) c.innerHTML = '';
  }
};

// dynamic row/col controls
const addRowBtn = document.getElementById('addRowBtn');
if (addRowBtn) addRowBtn.onclick = function(){ resizeEditor((_editor.rows || 0) + 1, _editor.cols || 1); };
const removeRowBtn = document.getElementById('removeRowBtn');
if (removeRowBtn) removeRowBtn.onclick = function(){ if ((_editor.rows || 0) <= 1) return; if (!confirm('Remove last row? This will discard labels in that row.')) return; resizeEditor((_editor.rows || 0) - 1, _editor.cols || 1); };
const addColBtn = document.getElementById('addColBtn');
if (addColBtn) addColBtn.onclick = function(){ resizeEditor(_editor.rows || 1, (_editor.cols || 0) + 1); };
const removeColBtn = document.getElementById('removeColBtn');
if (removeColBtn) removeColBtn.onclick = function(){ if ((_editor.cols || 0) <= 1) return; if (!confirm('Remove last column? This will discard labels in that column.')) return; resizeEditor(_editor.rows || 1, (_editor.cols || 0) - 1); };

document.getElementById('saveGridBtn').onclick = async ()=>{
  const sel = document.getElementById('adminLayoutSelect');
  const layoutId = sel.value;
  const rows = _editor.rows;
  const cols = _editor.cols;
  if (!layoutId) return alert('Select layout');
  // use working cells from history current index
  const cells = (_editor.histIndex>=0 ? _editor.history[_editor.histIndex] : _editor.cells) .map(x=> x ? x : null);
  try{
    document.getElementById('gridMsg').textContent = '';
    const resp = await api(`/admin/layouts/${layoutId}/grid`, { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ rows, cols, cells, groupMeta: _editor.groupMeta || {} }) });
    // If server returned a mapping of client temp names -> persisted names/ids, reconcile local state
    try{
      if (resp && resp.nameMapping && typeof window.applyNameMapping === 'function') {
        try{ window.applyNameMapping(_editor, resp.nameMapping); }catch(e){ console.warn('applyNameMapping failed', e); }
      }
    }catch(e){ console.warn('Failed to handle nameMapping', e); }
    await loadLayouts();
    await loadAdminLayouts();
    if (currentLayout && currentLayout.id == layoutId) await loadLayout(layoutId);
    window._admin_current_seats = null;
    // reset editor state
    _editor.original = cloneCells(cells);
    _editor.cells = cloneCells(cells);
    _editor.history = [];
    _editor.histIndex = -1;
    pushHistory(_editor.cells);
    try{ localStorage.removeItem(EDITOR_DRAFT_KEY + '.' + String(layoutId)); }catch(e){}
    try{ _autosaveDirty = false; updateEditorUnsavedIndicator(); }catch(e){}
    document.getElementById('gridMsg').textContent = 'Grid saved.';
  }catch(e){
    console.error('Error saving grid:', e);
    let msg = 'Error saving grid';
    try{ if (e && e.error) msg = e.error; else if (e && e.message) msg = e.message; else if (typeof e === 'string') msg = e; }
    catch(err){}
    document.getElementById('gridMsg').textContent = msg;
  }
};

// Invite tokens: create, list, delete (admin)
document.getElementById('createInviteBtn').onclick = async ()=>{
  try{
    const sel = document.getElementById('adminLayoutSelect');
    const layoutId = sel && sel.value ? parseInt(sel.value,10) : null;
    // Prompt for invite type
    const kind = prompt('Invite type: "booking" (default) or "admin"?', 'booking').trim().toLowerCase() || 'booking';
    const r = await api('/admin/invites', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ layoutId, kind }) });
    await loadAdminInvites();
    alert('Invite created: ' + r.token + (layoutId ? (' for layout ' + layoutId) : '') + ' type: ' + kind);
  }catch(e){ alert(e.error || JSON.stringify(e)); }
};

async function loadAdminInvites(){
  try{
    const invites = await api('/admin/invites');
    const container = document.getElementById('inviteList');
    container.innerHTML = '';
    invites.forEach(inv => {
      const div = document.createElement('div');
      div.textContent = `id:${inv.id} token:${inv.token} created_at:${inv.created_at}` + (inv.used_by ? ` USED by ${inv.used_by} at ${inv.used_at}` : '');
      if (inv.layout_id) div.textContent += ` for layout:${inv.layout_id}` + (inv.layout_name ? ` (${inv.layout_name})` : '');
      if (!inv.used_by) {
        const b = document.createElement('button');
        b.textContent = 'Revoke';
        b.onclick = async ()=>{ if (!confirm('Revoke invite?')) return; await api('/admin/invites/' + inv.id, { method: 'DELETE' }); loadAdminInvites(); };
        div.appendChild(b);
      }
      container.appendChild(div);
    });
  }catch(e){ console.warn(e); }
}

// (Removed duplicate claim invite UI and redundant showAdminPanel wrappers)

document.getElementById('logoutBtn').onclick = async ()=>{
  try{
    await api('/logout', { method: 'POST' });
  }catch(e){
    console.warn('logout error', e);
  }
  currentUser = null;
  selection.clear();
  updateUIForUser();
  await loadLayouts();
};

init();
});
