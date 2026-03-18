// Group editor functions extracted from app.js
(function(){
  function getEditor(){ return window._editor || {}; }
  function getPending(){ return window._pendingSelection; }

  async function renderGroupList(){
    try{
      const _editor = window._editor || {};
      const canvas = document.getElementById('gridCanvas');
      if (!canvas) return;
      const parent = canvas.parentElement || document.body;
      let panel = document.getElementById('groupListPanel');
      if (!panel){
        panel = document.createElement('div'); panel.id = 'groupListPanel';
        panel.style.display = 'inline-block';
        panel.style.verticalAlign = 'top';
        panel.style.marginLeft = '12px';
        panel.style.minWidth = '180px';
        panel.style.maxWidth = '260px';
        panel.style.boxSizing = 'border-box';
        panel.style.padding = '6px';
        panel.style.border = '1px solid #ddd';
        panel.style.borderRadius = '4px';
        panel.style.background = '#fafafa';
        if (canvas.nextSibling) parent.insertBefore(panel, canvas.nextSibling); else parent.appendChild(panel);
      }
      panel.innerHTML = '';
      try{ panel.style.display = panel.style.display || 'inline-block'; }catch(e){}
      const title = document.createElement('div'); title.textContent = 'Groups'; title.style.fontWeight = '600'; title.style.marginBottom = '6px'; panel.appendChild(title);
      const list = document.createElement('div'); list.style.maxHeight = '320px'; list.style.overflowY = 'auto'; panel.appendChild(list);
      let groups = (window.computeGroupList ? window.computeGroupList() : []);
      // fallback: if computeGroupList returned empty but we have groupMeta, use those keys
      try{ if ((!groups || !groups.length) && window._editor && window._editor.groupMeta) { groups = Object.keys(window._editor.groupMeta).filter(Boolean); } }catch(e){}
      if ((!groups || !groups.length) && document.getElementById('adminLayoutSelect')){
        const sel = document.getElementById('adminLayoutSelect');
        const id = sel && sel.value ? sel.value : null;
        if (id) {
          try{
            const payload = await (window.api ? window.api('/admin/layouts/' + encodeURIComponent(id)) : null);
            if (payload && Array.isArray(payload.groups) && payload.groups.length) {
              groups = payload.groups.map(g => g && g.name ? g.name : null).filter(Boolean);
              payload.groups.forEach(g => { try{ if (g && g.name) window._editor = window._editor || {}; window._editor.groupMeta = window._editor.groupMeta || {}; window._editor.groupMeta[g.name] = window._editor.groupMeta[g.name] || {}; if (g.base) window._editor.groupMeta[g.name].base = g.base; if (typeof g.num === 'number') window._editor.groupMeta[g.name].num = g.num; if (g.prefix) window._editor.groupMeta[g.name].prefix = g.prefix; if (g.data) window._editor.groupMeta[g.name].data = g.data; }catch(e){} });
              try{ window._admin_current_seats = Array.isArray(payload.seats) ? payload.seats : (Array.isArray(payload.layoutSeats) ? payload.layoutSeats : window._admin_current_seats || []); }catch(e){}
            }
          }catch(e){ }
        }
      }
      if (!groups || !groups.length){ const empty = document.createElement('div'); empty.textContent = '(no groups)'; empty.style.color = '#666'; list.appendChild(empty); return; }
      groups.forEach(gName => {
        const _editor = window._editor || {};
        const row = document.createElement('div'); row.style.display = 'flex'; row.style.alignItems = 'center'; row.style.justifyContent = 'space-between'; row.style.marginBottom = '6px';
        const left = document.createElement('div'); left.style.display = 'flex'; left.style.alignItems = 'center';
        const gm = window.getGroup ? window.getGroup(gName) : ((_editor && _editor.groupMeta && _editor.groupMeta[gName]) || null);
        const num = gm && typeof gm.num === 'number' ? gm.num : (gm && gm.num ? parseInt(gm.num,10) : null);
        const base = gm && gm.base ? gm.base : gName;
        const label = document.createElement('div');
        const explicitLabel = (gm && (gm.group_label || gm.label || gm.display || (gm.data && gm.data.display))) ? (gm.group_label || gm.label || gm.display || (gm.data && gm.data.display)) : null;
        let labelText = explicitLabel || (base + (num ? String(num) : ''));
        if (!explicitLabel && labelText === gName) labelText = String(gName).replace(/_/g,' ').replace(/\s+/g,' ').trim();
        label.textContent = labelText;
        label.style.cursor = 'pointer'; label.style.marginRight = '8px'; label.onclick = ()=>{ if (window.groupEditor && window.groupEditor.selectGroup) window.groupEditor.selectGroup(gName); };
        let count = 0;
        if (window._editor && window._editor.cells && window._editor.cells.length) {
          count = (window._editor.cells || []).filter(c=> c && c.group && window.getGroupName(c.group) === gName).length;
        } else if (window._admin_current_seats && Array.isArray(window._admin_current_seats)) {
          count = window._admin_current_seats.filter(s => {
            try{
              if (!s) return false;
              if (s.group && ((s.group.name && s.group.name === gName) || (s.group === gName))) return true;
              if (s.group_name && s.group_name === gName) return true;
              if (s.group_label && s.group_label === gName) return true;
              return false;
            }catch(e){ return false; }
          }).length;
        }
        if (!count) return;
        const cnt = document.createElement('div'); cnt.textContent = String(count); cnt.style.fontSize = '12px'; cnt.style.color = '#666'; cnt.style.marginRight = '6px';
        left.appendChild(label); left.appendChild(cnt);
        row.appendChild(left);
        const right = document.createElement('div');
        const del = document.createElement('button'); del.type='button'; del.textContent='Delete'; del.style.marginLeft='6px'; del.disabled = false; del.onclick = function(){
          const displayLabel = (label && label.textContent) ? label.textContent : gName;
          if (!confirm('Delete group "' + displayLabel + '" from server and remove all seats?')) return;
          try{
            const selLayout = document.getElementById('adminLayoutSelect'); const layoutId = selLayout && selLayout.value ? selLayout.value : null;
            const numericLayoutId = layoutId ? parseInt(layoutId, 10) : null;
            const key = (typeof window.resolveInternalGroupKey === 'function') ? window.resolveInternalGroupKey(gName) : gName;
            const meta = (key && window._editor && window._editor.groupMeta) ? window._editor.groupMeta[key] : null;
            const hasPersistedId = meta && (typeof meta.id === 'number' || (meta.id && !isNaN(parseInt(meta.id,10))));
            const backup = { cells: window.cloneCells ? window.cloneCells(window._editor.cells) : (window._editor.cells || []).slice(), groupMeta: JSON.parse(JSON.stringify((window._editor && window._editor.groupMeta) || {})) };
            try{
              window._editor.cells = (window._editor.cells || []).map(c => {
                if (!c || !c.group) return c;
                try{ if (window.groupEditor && typeof window.groupEditor.isSeatInGroup === 'function' && window.groupEditor.isSeatInGroup(c, key)) return null; }catch(e){}
                if (window.getGroupName && window.getGroupName(c.group) === gName) return null;
                try{ const gobj = window.getGroup ? window.getGroup(c.group) : null; if (gobj && gobj.base) { const disp = String(gobj.base) + (gobj.num ? String(gobj.num) : ''); if (String(disp).replace(/\s+/g,'').toLowerCase() === String(gName).replace(/\s+/g,'').toLowerCase()) return null; } }catch(e){}
                return c;
              });
              if (window._editor.groupMeta) {
                Object.keys(window._editor.groupMeta).forEach(k=>{
                  try{
                    if (k === key) { delete window._editor.groupMeta[k]; return; }
                    const gm = window._editor.groupMeta[k] || {};
                    const base = gm.base || k;
                    const num = (typeof gm.num === 'number') ? gm.num : (gm.num ? parseInt(gm.num,10) : null);
                    const disp = String(base) + (num ? String(num) : '');
                    if (String(disp).replace(/\s+/g,'').toLowerCase() === String(gName).replace(/\s+/g,'').toLowerCase()) delete window._editor.groupMeta[k];
                  }catch(e){}
                });
              }
              if (window.pushHistory) window.pushHistory(window._editor.cells);
              if (window.renderGridEditor) window.renderGridEditor();
              if (window.showToast) window.showToast('Group removed locally');
            }catch(e){ console.warn(e); }
            if (!numericLayoutId || isNaN(numericLayoutId) || numericLayoutId <= 0 || !hasPersistedId) return;
            del.disabled = true;
            try{ if (window.showSpinner) window.showSpinner('Deleting group...'); }catch(e){}
            fetch('/api/admin/layouts/' + encodeURIComponent(numericLayoutId) + '/groups/' + encodeURIComponent(key), { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } })
              .then(r=>{ if (!r.ok) return r.json().then(j=>{ throw new Error(j && j.error ? j.error : 'Failed to delete group'); }); return r.json(); })
              .then(j=>{ try{
                  try{
                    if (numericLayoutId && window.loadAdminLayout) {
                      window.loadAdminLayout(numericLayoutId).then(()=>{ try{ if (window.renderGridEditor) window.renderGridEditor(); if (window.renderGroupList) window.renderGroupList(); if (window.pushHistory) window.pushHistory(window._editor.cells); }catch(e){} });
                    } else {
                      if (window.pushHistory) window.pushHistory(window._editor.cells); if (window.renderGridEditor) window.renderGridEditor();
                    }
                  }catch(e){ if (window.pushHistory) window.pushHistory(window._editor.cells); if (window.renderGridEditor) window.renderGridEditor(); }
                  try{ if (window.hideSpinner) window.hideSpinner(); }catch(e){}
                  if (window.showToast) window.showToast('Group deleted');
                }catch(e){ console.warn(e); } })
              .catch(err=>{ console.warn('Group delete failed', err); try{ window._editor.cells = backup.cells; window._editor.groupMeta = backup.groupMeta; if (window.pushHistory) window.pushHistory(window._editor.cells); if (window.renderGridEditor) window.renderGridEditor(); try{ if (window.hideSpinner) window.hideSpinner(); }catch(e){}; if (window.showToast) window.showToast('Failed to delete group on server — reverted'); }catch(e){} }).finally(()=>{ del.disabled = false; });
          }catch(e){ console.warn(e); }
        };
        right.appendChild(del);
        row.appendChild(right);
        list.appendChild(row);
      });
      const footer = document.createElement('div'); footer.style.marginTop = '8px'; const refresh = document.createElement('button'); refresh.type='button'; refresh.textContent='Refresh'; refresh.onclick = ()=>{ renderGroupList(); }; footer.appendChild(refresh); panel.appendChild(footer);
      try{ if (window.dispatchEvent) {
          window.dispatchEvent(new CustomEvent('venuegrid:groupListPopulated'));
          window.dispatchEvent(new CustomEvent('kienen:groupListPopulated'));
        } }catch(e){}
    }catch(e){ console.warn('renderGroupList failed', e); }
  }

  function showGroupEditor(aR,bR,aC,bC,opts){ if (window.groupEditor && window.groupEditor._showGroupEditor) return window.groupEditor._showGroupEditor(aR,bR,aC,bC,opts); }
  function hideGroupEditor(){ if (window.groupEditor && window.groupEditor._hideGroupEditor) return window.groupEditor._hideGroupEditor(); }

  // implement internal show/hide and selection functions
  function _showGroupEditor(aR,bR,aC,bC,opts){
    // merge with any existing pending selection
    const mergedOpts = opts || {};
    window._pendingSelection = Object.assign({}, window._pendingSelection || {}, { aR, bR, aC, bC, opts: mergedOpts });
    if (mergedOpts && mergedOpts.single) {
      if (mergedOpts.groupName === undefined) {
        window._pendingSelection.groupName = null;
      }
      if (window._pendingSelection.memberIndices) delete window._pendingSelection.memberIndices;
      window._pendingSelection.single = true;
    }
    if (window._pendingSelection && window._pendingSelection.single && mergedOpts.groupName === undefined) {
      window._pendingSelection.groupName = null;
      if (window._pendingSelection.memberIndices) delete window._pendingSelection.memberIndices;
    }
    const panel = document.getElementById('groupEditorPanel');
    if (!panel) return;
    const firstIdx = aR * (window._editor && window._editor.cols ? window._editor.cols : 0) + aC;
    const first = (window._editor && Array.isArray(window._editor.cells)) ? window._editor.cells[firstIdx] : null;
    const multi = document.getElementById('groupEditorMulti');
    const single = document.getElementById('groupEditorSingle');
    if (single && multi) {
      const isSingle = (window._pendingSelection && window._pendingSelection.single) || mergedOpts.single;
      if (isSingle) {
        // single-cell editor
        multi.style.display = 'none'; single.style.display = 'block';
        try{ document.getElementById('groupEditorTitle').innerHTML = '<strong>Seat Editor</strong>'; }catch(e){}
        try{ const labelIn = document.getElementById('cellLabelInput'); if (labelIn) labelIn.value = (first && first.label) ? first.label : ''; }catch(e){}
        try{
          const gName = document.getElementById('cellGroupName'); if (gName) {
            const dispGroup = (window._pendingSelection && window._pendingSelection.groupName) || (first && first.group) || null;
            const gNameStr = dispGroup ? (window.getGroupName ? window.getGroupName(dispGroup) : (typeof dispGroup === 'string' ? dispGroup : (dispGroup && dispGroup.name ? dispGroup.name : null))) : null;
            if (gNameStr) {
              const gm = window.getGroup ? window.getGroup(dispGroup) : ((window._editor && window._editor.groupMeta && window._editor.groupMeta[gNameStr]) || null);
              const explicitLabel = (dispGroup && dispGroup.group_label) ? dispGroup.group_label : null;
              const num = gm && typeof gm.num === 'number' ? gm.num : (gm && gm.num ? parseInt(gm.num,10) : null);
              const base = gm && gm.base ? gm.base : gNameStr;
              gName.textContent = explicitLabel ? explicitLabel : (base + (num ? String(num) : ''));
            } else {
              gName.textContent = '(none)';
            }
          }
        }catch(e){}
        try{ document.getElementById('cellEditorMsg').textContent = ''; }catch(e){}
        const applyCell = document.getElementById('applyCellBtn');
        const removeFrom = document.getElementById('removeFromGroupBtn');
        const clearSeat = document.getElementById('clearSeatBtn');
        const cancelCell = document.getElementById('cancelCellBtn');
        const hasGroup = (first && first.group);
        const cellGroupEl = document.getElementById('cellGroupName');
        if (!hasGroup) {
          if (cellGroupEl) {
            cellGroupEl.innerHTML = '';
            const sel = document.createElement('select'); sel.id = 'cellAddGroupSelect'; sel.style.minWidth = '140px';
            const optsList = window.computeGroupList ? window.computeGroupList() : [];
            const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = '-- select group --'; sel.appendChild(placeholder);
            optsList.forEach(g=>{ const o = document.createElement('option'); o.value = g; const gm = window.getGroup ? window.getGroup(g) : ((window._editor && window._editor.groupMeta && window._editor.groupMeta[g]) || null); const num = gm && typeof gm.num === 'number' ? gm.num : (gm && gm.num ? parseInt(gm.num,10) : null); const base = gm && gm.base ? gm.base : g; o.textContent = base + (num ? String(num) : ''); sel.appendChild(o); });
            sel.onchange = function(){ const chosen = sel.value || ''; if (!chosen) return; if (window.groupService && window.groupService.addSeatToGroup) window.groupService.addSeatToGroup(firstIdx, chosen);
              try{
                const cols = window._editor.cols || 1; const r = Math.floor(firstIdx / cols), c = firstIdx % cols;
                window._pendingSelection = { aR: r, bR: r, aC: c, bC: c, groupName: chosen, single: true, opts: { allowAutoName: false } };
                if (window.groupEditor && window.groupEditor._showGroupEditor) window.groupEditor._showGroupEditor(r, r, c, c, { allowAutoName: false, single: true, groupName: chosen });
                setTimeout(()=>{ const li = document.getElementById('cellLabelInput'); if (li){ li.focus(); li.select(); } }, 30);
              }catch(e){ console.warn('reopen editor after add failed', e); }
            };
            cellGroupEl.appendChild(sel);
          }
          if (applyCell) applyCell.style.display = 'none';
          if (removeFrom) {
            removeFrom.style.display = '';
            removeFrom.textContent = 'Create Group';
            removeFrom.onclick = function(){
              const cur = parseInt(localStorage.getItem('venuegrid.tableCounter') || localStorage.getItem('kienen.tableCounter') || '0',10) || 0;
              const nextNum = (typeof window.nextGroupNumber === 'function') ? window.nextGroupNumber() : (cur + 1);
              try{ if (nextNum > cur) { localStorage.setItem('venuegrid.tableCounter', String(nextNum)); localStorage.setItem('kienen.tableCounter', String(nextNum)); } }catch(e){}
              const g = 'Table_auto_' + Date.now() + '_' + Math.floor(Math.random()*1000);
              try{ window._editor.groupMeta = window._editor.groupMeta || {}; window._editor.groupMeta[g] = window._editor.groupMeta[g] || {}; window._editor.groupMeta[g].base = 'Table'; window._editor.groupMeta[g].num = nextNum; }catch(e){}
              if (window.groupService && window.groupService.addSeatToGroup) window.groupService.addSeatToGroup(firstIdx, g);
              try{
                const cols = window._editor.cols || 1; const r = Math.floor(firstIdx / cols), c = firstIdx % cols;
                window._pendingSelection = { aR: r, bR: r, aC: c, bC: c, groupName: g, single: true, opts: { allowAutoName: false } };
                if (window.groupEditor && window.groupEditor._showGroupEditor) window.groupEditor._showGroupEditor(r, r, c, c, { allowAutoName: false, single: true, groupName: g });
                setTimeout(()=>{ const li = document.getElementById('cellLabelInput'); if (li){ li.focus(); li.select(); } }, 30);
              }catch(e){ console.warn('reopen editor after create failed', e); }
            };
          }
          if (clearSeat) clearSeat.style.display = 'none';
          if (cancelCell) cancelCell.style.display = '';
        } else {
          if (cellGroupEl) {
            cellGroupEl.innerHTML = '';
            const sel = document.createElement('select'); sel.id = 'cellSwitchGroupSelect'; sel.style.minWidth = '140px';
            const groups = window.computeGroupList ? window.computeGroupList() : [];
            try{ groups.forEach(g=>{ const o = document.createElement('option'); o.value = g; const gm = window.getGroup ? window.getGroup(g) : ((window._editor && window._editor.groupMeta && window._editor.groupMeta[g]) || null); const num = gm && typeof gm.num === 'number' ? gm.num : (gm && gm.num ? parseInt(gm.num,10) : null); const base = gm && gm.base ? gm.base : g; o.textContent = base + (num ? String(num) : ''); const firstGroupName = first && first.group ? (window.getGroupName ? window.getGroupName(first.group) : (typeof first.group === 'string' ? first.group : (first.group && first.group.name ? first.group.name : null))) : null; if (firstGroupName && window.getGroupName && window.getGroupName(g) === firstGroupName) o.selected = true; sel.appendChild(o); }); }catch(e){}
            sel.onchange = function(){ const chosen = sel.value || ''; const current = (first && first.group) || null; if (!chosen || chosen === current) return; try{ const cols = window._editor.cols || 1; const copy = window.cloneCells ? window.cloneCells(window._editor.cells) : (window._editor.cells || []).slice(); const curLabel = (copy[firstIdx] && copy[firstIdx].label) ? copy[firstIdx].label : null; const conflict = copy.some((c,i)=> i !== firstIdx && c && c.group && window.getGroupName(c.group) === chosen && c.label === curLabel); if (conflict) { const used = new Set(); copy.forEach(c=>{ if (c && c.group && window.getGroupName(c.group)===chosen && c.label){ const n = parseInt(String(c.label),10); if (!isNaN(n) && n>0) used.add(n); } }); let next = 1; while (used.has(next)) next++; copy[firstIdx] = { label: String(next), group: window.buildGroupObject(chosen) }; } else { copy[firstIdx] = { label: curLabel, group: window.buildGroupObject(chosen) }; } window._editor.cells = copy; if (window.pushHistory) window.pushHistory(window._editor.cells); if (window.renderGridEditor) window.renderGridEditor(); const r = Math.floor(firstIdx / (window._editor.cols || 1)); const c = firstIdx % (window._editor.cols || 1); window._pendingSelection = { aR: r, bR: r, aC: c, bC: c, groupName: chosen, single: true, opts: { allowAutoName: false } }; if (window.groupEditor && window.groupEditor._showGroupEditor) window.groupEditor._showGroupEditor(r, r, c, c, { allowAutoName: false, single: true, groupName: chosen }); setTimeout(()=>{ const li = document.getElementById('cellLabelInput'); if (li){ li.focus(); li.select(); } }, 30); }catch(e){ console.warn('switch group failed', e); } };
            cellGroupEl.appendChild(sel);
          }
          if (applyCell) applyCell.style.display = 'none';
          if (removeFrom) removeFrom.style.display = 'none';
          if (clearSeat) { clearSeat.style.display = ''; clearSeat.onclick = function(){ if (window.removeOnlyGroupFromCell) return window.removeOnlyGroupFromCell(firstIdx); }; }
          if (cancelCell) { cancelCell.style.display = ''; cancelCell.onclick = _hideGroupEditor; }
          try { if (document.getElementById('cellLabelInput')) { const labelIn = document.getElementById('cellLabelInput'); const applyNow = function(){ if (window.applyCellEditor) return window.applyCellEditor(firstIdx); }; const deb = window.debounce ? window.debounce(applyNow, 300) : applyNow; labelIn.oninput = function(){ deb(); }; labelIn.onblur = function(){ applyNow(); }; } }catch(e){}
        }
      } else {
        // multi-cell editor
        multi.style.display = 'block'; single.style.display = 'none';
        try{ document.getElementById('groupEditorTitle').innerHTML = '<strong>Group Editor</strong>'; }catch(e){}
        const gIn = document.getElementById('groupNameInput');
        const pIn = document.getElementById('labelPrefixInput');
        const numIn = document.getElementById('groupNumberInput');
        const sIn = document.getElementById('startNumberInput');
        const inferredGroup = (window._pendingSelection && window._pendingSelection.groupName) || (first && first.group) || '';
        const inferredGroupName = inferredGroup ? (window.getGroupName ? window.getGroupName(inferredGroup) : (typeof inferredGroup === 'string' ? inferredGroup : (inferredGroup && inferredGroup.name ? inferredGroup.name : ''))) : '';
        if (gIn) {
          try{
            if (inferredGroupName) {
              const gm = window.getGroup ? window.getGroup(inferredGroup) : ((window._editor && window._editor.groupMeta && window._editor.groupMeta[inferredGroupName]) || {});
              const base = gm && gm.base ? gm.base : inferredGroupName;
              gIn.value = base;
              gIn.dataset.internalName = inferredGroupName;
              gIn.addEventListener('input', function onEdit(){ delete gIn.dataset.internalName; gIn.removeEventListener('input', onEdit); });
            } else {
              gIn.value = '';
              delete gIn.dataset.internalName;
            }
          }catch(e){ gIn.value = inferredGroupName; }
        }
        if (pIn) {
          if (inferredGroupName && window._editor && window._editor.groupMeta && window._editor.groupMeta[inferredGroupName]) {
            const gm = window._editor.groupMeta[inferredGroupName];
            pIn.value = (typeof gm === 'string') ? gm : (gm && gm.prefix ? gm.prefix : (pIn.value || ''));
          } else if (first && first.label) {
            const m = String(first.label).match(/^(\D*?)(\d+)$/);
            pIn.value = m ? m[1] : (pIn.value || '');
          } else {
            pIn.value = pIn.value || '';
          }
        }
        if (numIn) {
          try{
            if (inferredGroupName && window._editor && window._editor.groupMeta && window._editor.groupMeta[inferredGroupName] && typeof window._editor.groupMeta[inferredGroupName].num === 'number') {
              numIn.value = String(window._editor.groupMeta[inferredGroupName].num);
            } else {
              numIn.value = '';
            }
          }catch(e){ numIn.value = ''; }
        }
        if (sIn) {
          if (first && first.label) {
            const m2 = String(first.label).match(/^(\D*?)(\d+)$/);
            sIn.value = m2 ? String(parseInt(m2[2],10) || 1) : '1';
          } else {
            sIn.value = '1';
          }
        }
        try { if (document.getElementById('groupEditorMsg')) document.getElementById('groupEditorMsg').textContent = ''; }catch(e) {}
        const cancelBtn = document.getElementById('cancelGroupBtn'); if (cancelBtn) cancelBtn.onclick = _hideGroupEditor;
        const removeBtn = document.getElementById('removeGroupBtn'); if (removeBtn) removeBtn.onclick = window.removeGroupFromSelection || null;
        try{
          if (gIn) { gIn.oninput = function(){ try{ if (document.getElementById('groupEditorMsg')) document.getElementById('groupEditorMsg').textContent = 'Applying...'; }catch(e){}; const nameArg = (gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : gIn.value; if (window.debouncedApplyGroup) window.debouncedApplyGroup(nameArg, pIn ? pIn.value : '', sIn ? sIn.value : '1', numIn ? numIn.value : ''); }; gIn.onblur = function(){ const nameArg = (gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : gIn.value; if (window.applyGroupChangesImmediate) window.applyGroupChangesImmediate(nameArg, pIn ? pIn.value : '', sIn ? sIn.value : '1', numIn ? numIn.value : ''); }; }
          if (pIn) { pIn.oninput = function(){ try{ if (document.getElementById('groupEditorMsg')) document.getElementById('groupEditorMsg').textContent = 'Applying...'; }catch(e){}; const nameArg = (gIn && gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : (gIn ? gIn.value : ''); if (window.debouncedApplyGroup) window.debouncedApplyGroup(nameArg, pIn.value, sIn ? sIn.value : '1', numIn ? numIn.value : ''); }; pIn.onblur = function(){ const nameArg = (gIn && gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : (gIn ? gIn.value : ''); if (window.applyGroupChangesImmediate) window.applyGroupChangesImmediate(nameArg, pIn.value, sIn ? sIn.value : '1', numIn ? numIn.value : ''); }; }
          if (sIn) { sIn.oninput = function(){ try{ if (document.getElementById('groupEditorMsg')) document.getElementById('groupEditorMsg').textContent = 'Applying...'; }catch(e){}; const nameArg = (gIn && gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : (gIn ? gIn.value : ''); if (window.debouncedApplyGroup) window.debouncedApplyGroup(nameArg, pIn ? pIn.value : '', sIn.value, numIn ? numIn.value : ''); }; sIn.onblur = function(){ const nameArg = (gIn && gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : (gIn ? gIn.value : ''); if (window.applyGroupChangesImmediate) window.applyGroupChangesImmediate(nameArg, pIn ? pIn.value : '', sIn.value, numIn ? numIn.value : ''); }; }
          if (numIn) { numIn.oninput = function(){ try{ if (document.getElementById('groupEditorMsg')) document.getElementById('groupEditorMsg').textContent = 'Applying...'; }catch(e){}; const nameArg = (gIn && gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : (gIn ? gIn.value : ''); if (window.debouncedApplyGroup) window.debouncedApplyGroup(nameArg, pIn ? pIn.value : '', sIn ? sIn.value : '1', numIn.value); }; numIn.onblur = function(){ const nameArg = (gIn && gIn.dataset && gIn.dataset.internalName) ? gIn.dataset.internalName : (gIn ? gIn.value : ''); if (window.applyGroupChangesImmediate) window.applyGroupChangesImmediate(nameArg, pIn ? pIn.value : '', sIn ? sIn.value : '1', numIn.value); }; }
        }catch(e){}
      }
    }
    panel.style.display = 'block';
    try{
      const cols = (window._editor && window._editor.cols) || 1;
      if (mergedOpts && mergedOpts.groupName) window._pendingSelection.groupName = mergedOpts.groupName;
      if (mergedOpts && mergedOpts.single) window._pendingSelection.single = true;
      document.querySelectorAll && document.querySelectorAll('#gridCanvas .editor-cell').forEach(n=> n.style.boxShadow = '');
      let highlightSet = null;
      if (window._pendingSelection && Array.isArray(window._pendingSelection.memberIndices) && window._pendingSelection.memberIndices.length) {
        highlightSet = new Set(window._pendingSelection.memberIndices);
      } else if (window._pendingSelection && window._pendingSelection.groupName) {
        const members = [];
        (window._editor.cells || []).forEach((c,i)=>{ if (c && c.group && window.getGroupName(c.group) === window._pendingSelection.groupName) members.push(i); });
        if (members.length) highlightSet = new Set(members);
      }
      const nodes = document.querySelectorAll && document.querySelectorAll('#gridCanvas .editor-cell') || [];
      nodes.forEach(n=>{
        const i = parseInt(n.dataset.idx,10);
        if (highlightSet) {
          if (highlightSet.has(i)) n.style.boxShadow = '0 0 0 3px rgba(21,101,192,0.35)'; else n.style.boxShadow = '';
        } else {
          const r = Math.floor(i/cols), c = i % cols;
          if (r >= aR && r <= bR && c >= aC && c <= bC) n.style.boxShadow = '0 0 0 3px rgba(21,101,192,0.35)'; else n.style.boxShadow = '';
        }
      });
    }catch(e){ console.warn('highlight in _showGroupEditor failed', e); }
  }

  function _hideGroupEditor(){
    const panel = document.getElementById('groupEditorPanel'); if (panel) panel.style.display = 'none';
    window._pendingSelection = null;
    try{ if (window.clearPreview) window.clearPreview(); }catch(e){}
    try{ document.querySelectorAll && document.querySelectorAll('#gridCanvas .editor-cell').forEach(n=> n.style.boxShadow = ''); }catch(e){}
  }

  function removeGroupFromSelection(){
    if (!window._pendingSelection) return;
    const { aR, bR, aC, bC } = window._pendingSelection;
    const copy = window.cloneCells ? window.cloneCells(window._editor.cells) : (window._editor.cells || []).slice();
    for (let r = aR; r <= bR; r++){
      for (let c = aC; c <= bC; c++){ const idx = r * window._editor.cols + c; copy[idx] = null; }
    }
    window._editor.cells = copy; if (window.pushHistory) window.pushHistory(window._editor.cells); if (window.renderGridEditor) window.renderGridEditor();
    try{
      const gName = window._pendingSelection && window._pendingSelection.groupName ? window._pendingSelection.groupName : null;
      if (gName && window._editor.groupMeta) {
        const stillExists = (window._editor.cells || []).some(c => c && c.group && window.getGroupName(c.group) === gName);
        if (!stillExists) delete window._editor.groupMeta[gName];
      }
    }catch(e){}
    try{
      const sel = document.getElementById('adminLayoutSelect'); const layoutId = sel && sel.value ? sel.value : null; const gName = window._pendingSelection && window._pendingSelection.groupName ? window._pendingSelection.groupName : null; const numericLayoutId = layoutId ? parseInt(layoutId, 10) : null;
      if (numericLayoutId && !isNaN(numericLayoutId) && numericLayoutId > 0 && gName) {
        const key = (typeof window.resolveInternalGroupKey === 'function') ? window.resolveInternalGroupKey(gName) : gName;
        const meta = (key && window._editor.groupMeta) ? window._editor.groupMeta[key] : null;
        const hasPersistedId = meta && (typeof meta.id === 'number' || (meta.id && !isNaN(parseInt(meta.id,10))));
        if (!hasPersistedId) {
          // nothing
        } else {
          const backup = { cells: window.cloneCells ? window.cloneCells(window._editor.cells) : (window._editor.cells || []).slice(), groupMeta: JSON.parse(JSON.stringify(window._editor.groupMeta || {})) };
          try{ if (window.showSpinner) window.showSpinner('Removing group...'); }catch(e){}
          fetch('/api/admin/layouts/' + encodeURIComponent(numericLayoutId) + '/groups/' + encodeURIComponent(key), { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } })
            .then(r => { if (!r.ok) return r.json().then(j=>{ throw new Error(j && j.error ? j.error : 'Failed to delete group'); }); return r.json(); })
            .then(j => { try{ if (window.loadAdminLayout) window.loadAdminLayout(numericLayoutId).then(()=>{ try{ if (window.renderGridEditor) window.renderGridEditor(); if (window.renderGroupList) window.renderGroupList(); if (window.pushHistory) window.pushHistory(window._editor.cells); }catch(e){} }); if (window.hideSpinner) window.hideSpinner(); if (window.showToast) window.showToast('Group removed from server'); }catch(e){} })
            .catch(err => { try{ console.warn('Group delete failed', err); window._editor.cells = backup.cells; window._editor.groupMeta = backup.groupMeta; if (window.pushHistory) window.pushHistory(window._editor.cells); if (window.renderGridEditor) window.renderGridEditor(); try{ if (window.hideSpinner) window.hideSpinner(); }catch(e){}; if (window.showToast) window.showToast('Failed to delete group on server — reverted'); }catch(e){} });
        }
      } else if (gName) {
        try{ const key = (typeof window.resolveInternalGroupKey === 'function') ? window.resolveInternalGroupKey(gName) : gName; if (key && window._editor.groupMeta) delete window._editor.groupMeta[key]; window._editor.cells = (window._editor.cells || []).map(c => { if (key && window.groupEditor && window.groupEditor.isSeatInGroup && window.groupEditor.isSeatInGroup(c, key)) return null; if (c && c.group && window.getGroupName && window.getGroupName(c.group) === gName) return null; return c; }); if (window.pushHistory) window.pushHistory(window._editor.cells); if (window.renderGridEditor) window.renderGridEditor(); if (window.showToast) window.showToast('Group removed locally'); }catch(e){}
      }
    }catch(e){}
    try{ if (document.getElementById('groupEditorMsg')) document.getElementById('groupEditorMsg').textContent = 'Group removed.'; }catch(e){}
    try{ if (window.showToast) window.showToast('Group removed'); }catch(e){}
    _hideGroupEditor();
  }

  function selectGroup(groupName){
    if (!groupName) return;
    const cols = (window._editor && window._editor.cols) || 1;
    const indices = [];
    (window._editor.cells || []).forEach((c,i)=>{ if (c && c.group && window.getGroupName(c.group) === groupName) indices.push(i); });
    if (!indices.length) return;
    let aR = Infinity, bR = -Infinity, aC = Infinity, bC = -Infinity;
    indices.forEach(i=>{ const r = Math.floor(i/cols), c = i % cols; aR = Math.min(aR,r); bR = Math.max(bR,r); aC = Math.min(aC,c); bC = Math.max(bC,c); });
    window._pendingSelection = { aR, bR, aC, bC, groupName, single: false, opts: { allowAutoName: false }, memberIndices: indices };
    try{ document.querySelectorAll && document.querySelectorAll('#gridCanvas .editor-cell').forEach(n=> n.style.boxShadow = ''); }catch(e){}
    const idxSet = new Set(indices);
    try{ const nodes = document.querySelectorAll && document.querySelectorAll('#gridCanvas .editor-cell') || []; nodes.forEach(n=>{ const i = parseInt(n.dataset.idx,10); if (idxSet.has(i)) n.style.boxShadow = '0 0 0 3px rgba(21,101,192,0.35)'; }); }catch(e){}
    _showGroupEditor(aR, bR, aC, bC, { allowAutoName: false });
  }

  function selectGroupToggle(groupName, idx){
    if (window._pendingSelection && window._pendingSelection.groupName === groupName && !window._pendingSelection.single){
      const cols = (window._editor && window._editor.cols) || 1;
      const r = Math.floor(idx / cols); const c = idx % cols;
      window._pendingSelection = { aR: r, bR: r, aC: c, bC: c, groupName, single: true, opts: { allowAutoName: false } };
      try{ document.querySelectorAll && document.querySelectorAll('#gridCanvas .editor-cell').forEach(n=> n.style.boxShadow = ''); }catch(e){}
      try{ const nodes = document.querySelectorAll && document.querySelectorAll('#gridCanvas .editor-cell') || []; nodes.forEach(n=>{ const i = parseInt(n.dataset.idx,10); if (i===idx) n.style.boxShadow = '0 0 0 3px rgba(21,101,192,0.35)'; }); }catch(e){}
      _showGroupEditor(r, r, c, c, { allowAutoName: false });
      return;
    }
    selectGroup(groupName);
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

  window.groupEditor = window.groupEditor || {};
  window.groupEditor.renderGroupList = renderGroupList;
  window.groupEditor._showGroupEditor = _showGroupEditor;
  window.groupEditor._hideGroupEditor = _hideGroupEditor;
  window.groupEditor.removeGroupFromSelection = removeGroupFromSelection;
  window.groupEditor.selectGroup = selectGroup;
  window.groupEditor.selectGroupToggle = selectGroupToggle;
  window.groupEditor.isSeatInGroup = isSeatInGroup;
  try{ window.renderGroupList = window.renderGroupList || renderGroupList; }catch(e){}

  // expose legacy globals for compatibility with code still calling them
  try{ window.removeGroupFromSelection = window.removeGroupFromSelection || removeGroupFromSelection; }catch(e){}
  // drain any queued calls from a lightweight shim (if present) so callers
  // that invoked methods before this module loaded are executed now.
  try{
    if (Array.isArray(window.groupEditor && window.groupEditor._queue) && window.groupEditor._queue.length) {
      const q = (window.groupEditor._queue || []).slice();
      window.groupEditor._queue = [];
      q.forEach(item => {
        try{
          if (!item || !item.fn) return;
          const fn = window.groupEditor[item.fn];
          if (typeof fn === 'function') fn.apply(window.groupEditor, item.args || []);
        }catch(e){}
      });
    }
  }catch(e){}

  // signal readiness to tests/other scripts and allow listening for population
  try{ window.__KIEN_GROUP_EDITOR_READY = true; window.__VENUEGRID_GROUP_EDITOR_READY = true; }catch(e){}
  try{ if (window.dispatchEvent) {
      window.dispatchEvent(new CustomEvent('venuegrid:groupEditorReady'));
      window.dispatchEvent(new CustomEvent('kienen:groupEditorReady'));
    } }catch(e){}

})();
