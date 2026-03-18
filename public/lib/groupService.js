(function(){
  // groupService: manages group assignments and business rules
  function addSeatToGroup(idx, groupName){
    if (!groupName) return;
    const copy = window.cloneCells(window._editor.cells);
    const cols = window._editor.cols || 1;
    // compute next available numeric label for this group (smallest unused positive integer)
    const used = new Set();
    (window._editor.cells || []).forEach(c=>{ if (c && c.group && window.getGroupName(c.group) === groupName && c.label) { const n = parseInt(String(c.label),10); if (!isNaN(n) && n>0) used.add(n); } });
    let next = 1;
    while (used.has(next)) next++;
    const label = String(next);
    // ensure we don't accidentally create a duplicate on non-numeric labels
    const conflicts = (window._editor.cells || []).some((c,i)=> c && c.group && window.getGroupName(c.group) === groupName && c.label === label && i !== idx);
    if (conflicts) {
      let suffix = 1;
      let alt = label + '-' + suffix;
      while ((window._editor.cells || []).some((c,i)=> c && c.group && window.getGroupName(c.group) === groupName && c.label === alt && i !== idx)) { suffix++; alt = label + '-' + suffix; }
      copy[idx] = { label: alt, group: window.buildGroupObject(groupName) };
    } else {
      copy[idx] = { label: label, group: window.buildGroupObject(groupName) };
    }
    // ensure groupMeta records this group so helpers can discover it
    try{ window._editor.groupMeta = window._editor.groupMeta || {}; window._editor.groupMeta[groupName] = window._editor.groupMeta[groupName] || {}; }catch(e){}
    // do NOT infer numeric id from the groupName string anymore; numeric id
    // should be managed via the Group Editor and stored in window._editor.groupMeta
    // (this prevents accidental matches on unrelated names)
    // persist into editor original snapshot (so editor state remains authoritative)
    try{
      if (window._editor && Array.isArray(window._editor.original) && window._editor.original.length) {
        window._editor.original[idx] = copy[idx] ? { label: copy[idx].label || null, group: copy[idx].group || null } : null;
      }
    }catch(e){}
    window._editor.cells = copy; window.pushHistory(window._editor.cells); window.renderGridEditor();
    try{ window.showToast('Seat added to ' + groupName); }catch(e){}
  }

  function removeSeatFromGroup(idx){
    const copy = window.cloneCells(window._editor.cells);
    const orig = (window._editor.cells && window._editor.cells[idx]) ? window._editor.cells[idx] : null;
    const groupName = orig && orig.group ? window.getGroupName(orig.group) : null;
    copy[idx] = null;
    if (groupName) {
      const cols = window._editor.cols || 1;
      const remaining = [];
      copy.forEach((c,i)=>{ if (c && c.group && window.getGroupName(c.group) === groupName) remaining.push({i, label:c.label}); });
      if (remaining.length === 0) {
        window._editor.cells = copy; window.pushHistory(window._editor.cells); window.renderGridEditor();
        try { 
          if (groupName && window._editor.groupMeta) {
            // resolve the internal key before deleting groupMeta (groupName may be a display label)
            try{ const key = (window.resolveInternalGroupKey && typeof window.resolveInternalGroupKey === 'function') ? window.resolveInternalGroupKey(groupName) : groupName; if (key && window._editor.groupMeta[key]) delete window._editor.groupMeta[key]; }catch(e){}
          }
        } catch(e){}
        window.hideGroupEditor();
        try{ window.showToast('Group removed'); }catch(e){}
        return;
      }
      let prefix = '';
      const firstLabel = remaining[0].label || '';
      const m = firstLabel.match(/^(\D*)(\d+)$/);
      if (m) prefix = m[1];
      for (let k=0;k<remaining.length;k++){
        const entry = remaining[k];
        const newLabel = prefix + String(k+1);
        copy[entry.i] = { label: newLabel, group: window.buildGroupObject(groupName) };
      }
      window._editor.cells = copy; window.pushHistory(window._editor.cells); window.renderGridEditor();
      try{ window.showToast('Seat removed from ' + groupName); }catch(e){}
      let aR = Infinity, bR = -Infinity, aC = Infinity, bC = -Infinity;
      const memberIndices = [];
      remaining.forEach(e=>{ const r = Math.floor(e.i/cols), c = e.i % cols; aR = Math.min(aR,r); bR = Math.max(bR,r); aC = Math.min(aC,c); bC = Math.max(bC,c); memberIndices.push(e.i); });
      window._pendingSelection = { aR, bR, aC, bC, groupName, single: false, opts: { allowAutoName: false }, memberIndices };
      document.querySelectorAll('#gridCanvas .editor-cell').forEach(n=> n.style.boxShadow = '');
      const idxSet = new Set(memberIndices);
      const nodes = document.querySelectorAll('#gridCanvas .editor-cell');
      nodes.forEach(n=>{ const i = parseInt(n.dataset.idx,10); if (idxSet.has(i)) n.style.boxShadow = '0 0 0 3px rgba(21,101,192,0.35)'; });
      window.showGroupEditor(aR, bR, aC, bC, { allowAutoName: false });
      return;
    }
    window._editor.cells = copy; window.pushHistory(window._editor.cells); window.renderGridEditor();
  }

  function applyGroupEditor(){
    if (!window._pendingSelection) return;
    const { aR, bR, aC, bC } = window._pendingSelection;
    const gIn = document.getElementById('groupNameInput');
    const pIn = document.getElementById('labelPrefixInput');
    const sIn = document.getElementById('startNumberInput');
    let grp = (gIn && gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : (gIn ? gIn.value.trim() : '');
    const prefix = pIn ? pIn.value.trim() : '';
    const startNum = sIn ? parseInt(sIn.value,10) || 1 : 1;
    const numericId = (function(){ try{ const nIn = document.getElementById('groupNumberInput'); return nIn && nIn.value ? parseInt(nIn.value,10) : null; }catch(e){ return null; } })();
    if (!grp && window._pendingSelection.opts && window._pendingSelection.opts.allowAutoName){
      try{
        const cur = parseInt((window.venueCompat && typeof window.venueCompat.getItem === 'function' ? window.venueCompat.getItem('tableCounter') : (localStorage.getItem('venuegrid.tableCounter') || '0')) || '0',10) || 0;
        const nextNum = (typeof window.nextGroupNumber === 'function') ? window.nextGroupNumber() : (cur + 1);
        try{ if (nextNum > cur) { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('tableCounter', String(nextNum)); else localStorage.setItem('venuegrid.tableCounter', String(nextNum)); } }catch(e){}
        // create an internal unique group name (do NOT encode the numeric id into the name)
        const internalName = 'Table_auto_' + Date.now() + '_' + Math.floor(Math.random()*1000);
        grp = internalName;
        try{ window._editor.groupMeta = window._editor.groupMeta || {}; window._editor.groupMeta[grp] = window._editor.groupMeta[grp] || {}; window._editor.groupMeta[grp].base = 'Table'; window._editor.groupMeta[grp].num = nextNum; }catch(e){}
      }catch(e){}
    }
    const copy = window.cloneCells(window._editor.cells);
    let counter = startNum;
    let targetIndices = null;
      if (window._pendingSelection && Array.isArray(window._pendingSelection.memberIndices) && window._pendingSelection.memberIndices.length) {
      targetIndices = window._pendingSelection.memberIndices.slice().sort((a,b)=> a-b);
    } else {
      targetIndices = [];
      for (let r = aR; r <= bR; r++){
        for (let c = aC; c <= bC; c++){
          targetIndices.push(r * window._editor.cols + c);
        }
      }
    }
    const assigned = {};
    for (let ti = 0; ti < targetIndices.length; ti++){ const idx = targetIndices[ti]; const lab = (prefix && prefix.length>0) ? (prefix + (startNum + ti)) : String(startNum + ti); assigned[lab] = assigned[lab] || []; assigned[lab].push(idx); }
    if (grp && grp.length>0) {
      const conflicts = [];
      (window._editor.cells || []).forEach((c,i)=>{ if (!c || !c.group || window.getGroupName(c.group) !== grp) return; const rr = Math.floor(i/window._editor.cols), cc = i % window._editor.cols; if (rr >= aR && rr <= bR && cc >= aC && cc <= bC) return; if (c.label && assigned[c.label]) { conflicts.push({label:c.label, at:i}); } });
      if (conflicts.length) { try{ document.getElementById('groupEditorMsg').textContent = 'Duplicate label(s) would collide with existing group members'; }catch(e){}; try{ window.showToast('Duplicate label(s) for group — choose a different start/prefix'); }catch(e){}; return; }
    }
    for (let ti = 0; ti < targetIndices.length; ti++){ const idx = targetIndices[ti]; const lab = (prefix && prefix.length>0) ? (prefix + (startNum + ti)) : String(startNum + ti); copy[idx] = { label: lab, group: (grp && grp.length>0) ? window.buildGroupObject(grp) : null }; }
    window._editor.cells = copy; window.pushHistory(window._editor.cells); window.renderGridEditor(); window.hideGroupEditor();
    try{ document.getElementById('groupEditorMsg').textContent = 'Applied.'; }catch(e){}
    try{ window.showToast('Group applied'); }catch(e){}
    // persist numeric id into groupMeta when provided
    try{ if (grp && grp.length>0) { window._editor.groupMeta = window._editor.groupMeta || {}; window._editor.groupMeta[grp] = window._editor.groupMeta[grp] || {}; window._editor.groupMeta[grp].prefix = prefix || ''; if (numericId && !isNaN(numericId) && numericId>0) { window._editor.groupMeta[grp].num = numericId; window._editor.groupMeta[grp].base = window._editor.groupMeta[grp].base || 'Table'; try{ const cur = parseInt((window.venueCompat && typeof window.venueCompat.getItem === 'function' ? window.venueCompat.getItem('tableCounter') : (localStorage.getItem('venuegrid.tableCounter') || '0')) || '0',10)||0; if (numericId > cur) { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('tableCounter', String(numericId)); else localStorage.setItem('venuegrid.tableCounter', String(numericId)); } }catch(e){} } } }catch(e){}
    // no bounding-box preference persisted
    try{ window.clearPreview(); }catch(e){}
  }

  function applyGroupChangesImmediate(grp, prefix, startNum, num){
    if (!window._pendingSelection) return;
    const { aR, bR, aC, bC } = window._pendingSelection;
    let g = grp ? grp.trim() : '';
    const pref = prefix ? prefix : '';
    const startN = parseInt(startNum,10) || 1;
    const numericId = num ? parseInt(num,10) : null;
    if (!g && window._pendingSelection.opts && window._pendingSelection.opts.allowAutoName){
      try{
        const cur = parseInt((window.venueCompat && typeof window.venueCompat.getItem === 'function' ? window.venueCompat.getItem('tableCounter') : (localStorage.getItem('venuegrid.tableCounter') || '0')) || '0',10) || 0;
        const nextNum = (typeof window.nextGroupNumber === 'function') ? window.nextGroupNumber() : (cur + 1);
        try{ if (nextNum > cur) { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('tableCounter', String(nextNum)); else localStorage.setItem('venuegrid.tableCounter', String(nextNum)); } }catch(e){}
        const internalName = 'Table_auto_' + Date.now() + '_' + Math.floor(Math.random()*1000);
        g = internalName; window._pendingSelection.groupName = g;
        try{ window._editor.groupMeta = window._editor.groupMeta || {}; window._editor.groupMeta[g] = window._editor.groupMeta[g] || {}; window._editor.groupMeta[g].base = 'Table'; window._editor.groupMeta[g].num = nextNum; }catch(e){}
      }catch(e){}
    }
    const copy = window.cloneCells(window._editor.cells);
    // determine target indices: prefer explicit member indices
    let targetIndices = [];
    if (window._pendingSelection && Array.isArray(window._pendingSelection.memberIndices) && window._pendingSelection.memberIndices.length) {
      targetIndices = window._pendingSelection.memberIndices.slice().sort((a,b)=> a-b);
    } else if (window._pendingSelection && window._pendingSelection.groupName) {
      (window._editor.cells || []).forEach((c,i)=>{ if (c && c.group && window.getGroupName(c.group) === window._pendingSelection.groupName) targetIndices.push(i); });
      if (!targetIndices.length) {
        for (let r = aR; r <= bR; r++){ for (let c = aC; c <= bC; c++){ targetIndices.push(r * window._editor.cols + c); } }
      }
    } else {
      for (let r = aR; r <= bR; r++){ for (let c = aC; c <= bC; c++){ targetIndices.push(r * window._editor.cols + c); } }
    }
      if (g && g.length>0){
      const conflicts = [];
      const intended = new Set();
      for (let ti = 0; ti < targetIndices.length; ti++){ const lab = (pref && pref.length>0) ? (pref + (startN + ti)) : String(startN + ti); intended.add(lab); }
      (window._editor.cells || []).forEach((c,i)=>{ if (c && c.group && window.getGroupName(c.group) === g && intended.has(c.label) && targetIndices.indexOf(i) === -1) conflicts.push({label:c.label, at:i}); });
      if (conflicts.length){ try{ document.getElementById('groupEditorMsg').textContent = 'Duplicate label(s) would collide with existing group members'; }catch(e){}; return; }
    }
    for (let ti = 0; ti < targetIndices.length; ti++){ const idx = targetIndices[ti]; const lab = (pref && pref.length>0) ? (pref + (startN + ti)) : String(startN + ti); copy[idx] = { label: lab, group: (g && g.length>0) ? window.buildGroupObject(g) : null }; }
    window._editor.cells = copy; window.pushHistory(window._editor.cells); window.renderGridEditor();
    try{ if (g && g.length>0) window._editor.groupMeta[g] = window._editor.groupMeta[g] || {}; window._editor.groupMeta[g].prefix = pref || ''; if (g && numericId && !isNaN(numericId) && numericId>0) { window._editor.groupMeta[g].num = numericId; window._editor.groupMeta[g].base = window._editor.groupMeta[g].base || 'Table'; try{ const cur = parseInt((window.venueCompat && typeof window.venueCompat.getItem === 'function' ? window.venueCompat.getItem('tableCounter') : (localStorage.getItem('venuegrid.tableCounter') || '0')) || '0',10)||0; if (numericId > cur) { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('tableCounter', String(numericId)); else localStorage.setItem('venuegrid.tableCounter', String(numericId)); } }catch(e){} } }catch(e){}
    // no bounding-box preference persisted
    try{ window.clearPreview(); }catch(e){}
    try{ document.getElementById('groupEditorMsg').textContent = 'Applied.'; }catch(e){}
  }

  // expose
  window.groupService = {
    addSeatToGroup,
    removeSeatFromGroup,
    applyGroupEditor,
    applyGroupChangesImmediate
  };
})();
