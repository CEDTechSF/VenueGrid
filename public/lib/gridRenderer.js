(function(){
  function renderGridEditor(){
    const _editor = window._editor || { rows:0, cols:0, cells:[] };
    const rows = _editor.rows;
    const cols = _editor.cols;
    const container = document.getElementById('gridCanvas');
    if (!container) return;
    container.innerHTML = '';
    container.style.display = 'inline-block';
    container.style.boxSizing = 'border-box';
    container.style.width = (cols * 46) + 'px';
    container.style.padding = '4px';
    for (let r=0; r<rows; r++){
      const rowDiv = document.createElement('div');
      rowDiv.style.display = 'flex';
      rowDiv.style.flexWrap = 'nowrap';
      rowDiv.style.alignItems = 'center';
      rowDiv.style.marginBottom = '6px';
      for (let c=0; c<cols; c++){
        const idx = r*cols + c;
        const btn = document.createElement('div');
        btn.className = 'editor-cell';
        btn.style.display = 'inline-flex';
        btn.style.width = '40px';
        btn.style.height = '36px';
        btn.style.margin = '4px';
        btn.style.lineHeight = '20px';
        btn.style.textAlign = 'center';
        btn.style.border = '1px solid #999';
        btn.style.cursor = 'pointer';
        btn.style.justifyContent = 'center';
        btn.style.alignItems = 'center';
        const cell = (_editor.cells || [])[idx];
        const preview = (_editor._previewAssignments || {})[idx];
        btn.style.flexDirection = 'column';
        const labelDiv = document.createElement('div');
        labelDiv.style.fontSize = '14px';
        labelDiv.style.lineHeight = '16px';
        const groupDiv = document.createElement('div');
        groupDiv.style.fontSize = '10px';
        groupDiv.style.color = '#555';
        groupDiv.style.marginTop = '2px';
        const showCell = preview || cell;
        if (showCell && showCell.group && showCell.label) {
          btn.style.background = preview ? '#f1f8ff' : '#e0f7fa';
          labelDiv.textContent = showCell.label;
          if (preview) { labelDiv.style.opacity = '0.7'; groupDiv.style.opacity = '0.7'; }
        } else {
          btn.style.background = preview ? '#f9f9fd' : '#fff';
          labelDiv.textContent = '';
        }
        if (showCell && showCell.group) {
          const grpObj = showCell.group;
          const grpName = window.getGroupName ? window.getGroupName(grpObj) : (typeof grpObj === 'string' ? grpObj : (grpObj && grpObj.name ? grpObj.name : null));
          const explicitLabel = (grpObj && (grpObj.group_label || grpObj.label || grpObj.display)) ? (grpObj.group_label || grpObj.label || grpObj.display) : null;
          const gm = window.getGroup ? window.getGroup(grpObj) : ((_editor && _editor.groupMeta && _editor.groupMeta[grpName]) || null);
          const num = gm && typeof gm.num === 'number' ? gm.num : (gm && gm.num ? parseInt(gm.num,10) : null);
          const baseDisplay = (gm && gm.base) ? gm.base : grpName;
          groupDiv.textContent = explicitLabel ? explicitLabel : (baseDisplay + (num ? String(num) : ''));
          const color = (typeof window.groupColor === 'function') ? window.groupColor(grpName) : '#888';
          groupDiv.style.background = color;
          groupDiv.style.color = '#fff';
          groupDiv.style.padding = '1px 4px';
          groupDiv.style.borderRadius = '4px';
          btn.style.borderColor = color;
          groupDiv.style.cursor = 'pointer';
          groupDiv.onclick = (ev)=>{ ev.stopPropagation(); if (typeof window.selectGroupToggle === 'function') window.selectGroupToggle(grpName, idx); };
        } else {
          groupDiv.textContent = '';
          groupDiv.style.background = '';
          groupDiv.style.color = '#555';
          groupDiv.onclick = null;
        }
        btn.innerHTML = '';
        btn.appendChild(labelDiv);
        const grpWrap = document.createElement('div');
        grpWrap.style.display = 'flex';
        grpWrap.style.justifyContent = 'center';
        grpWrap.appendChild(groupDiv);
        btn.appendChild(grpWrap);
        btn.dataset.idx = idx;
        btn.onmousedown = (ev)=>{ ev.preventDefault(); if (typeof window.startDrag === 'function') window.startDrag(idx); };
        btn.onmouseenter = ()=>{ if (window._editor && window._editor.dragging && typeof window.updateDrag === 'function') window.updateDrag(idx); };
        btn.onclick = (ev)=>{
          const r = Math.floor(idx / (_editor.cols || 1));
          const c = idx % (_editor.cols || 1);
          if (window._pendingSelection && window._pendingSelection.aR !== undefined) {
            if (r >= window._pendingSelection.aR && r <= window._pendingSelection.bR && c >= window._pendingSelection.aC && c <= window._pendingSelection.bC) {
              window._pendingSelection = { aR: r, bR: r, aC: c, bC: c, groupName: window._pendingSelection.groupName || null, single: true, opts: { allowAutoName: false } };
              document.querySelectorAll('#gridCanvas .editor-cell').forEach(n=> n.style.boxShadow = '');
              const nodes = document.querySelectorAll('#gridCanvas .editor-cell');
              nodes.forEach(n=>{ const i = parseInt(n.dataset.idx,10); if (i===idx) n.style.boxShadow = '0 0 0 3px rgba(21,101,192,0.35)'; });
              if (typeof window.showGroupEditor === 'function') window.showGroupEditor(r, r, c, c, { allowAutoName: false });
              return;
            }
          }
          if (typeof window.showGroupEditor === 'function') window.showGroupEditor(r, r, c, c, { allowAutoName: true, single: true });
        };
        rowDiv.appendChild(btn);
      }
      container.appendChild(rowDiv);
    }
    window.addEventListener('mouseup', function(){ if (typeof window.endDrag === 'function') window.endDrag(); });
    try{
      if (typeof window.renderGroupList === 'function') window.renderGroupList();
      else setTimeout(()=>{ try{ if (typeof window.renderGroupList === 'function') window.renderGroupList(); }catch(e){} }, 50);
    }catch(e){}
  }

  function startDrag(idx){ if (!window._editor) return; window._editor.dragging = true; window._editor.dragStart = idx; window._editor.dragEnd = idx; highlightDrag(); }
  function updateDrag(idx){ if (!window._editor) return; window._editor.dragEnd = idx; highlightDrag(); }
  function highlightDrag(){
    if (!window._editor) return;
    const start = window._editor.dragStart;
    const end = window._editor.dragEnd;
    const cols = window._editor.cols || 1;
    const startR = Math.floor(start / cols);
    const startC = start % cols;
    const endR = Math.floor(end / cols);
    const endC = end % cols;
    const aR = Math.min(startR, endR);
    const bR = Math.max(startR, endR);
    const aC = Math.min(startC, endC);
    const bC = Math.max(startC, endC);
    const nodes = document.querySelectorAll('#gridCanvas .editor-cell');
    nodes.forEach(n => {
      const i = parseInt(n.dataset.idx,10);
      const r = Math.floor(i / cols);
      const c = i % cols;
      if (r >= aR && r <= bR && c >= aC && c <= bC) n.style.boxShadow = '0 0 0 3px rgba(21,101,192,0.35)'; else n.style.boxShadow = '';
    });
  }
  function endDrag(){
    if (!window._editor || !window._editor.dragging) return;
    window._editor.dragging = false;
    const cols = window._editor.cols || 1;
    const start = window._editor.dragStart;
    const end = window._editor.dragEnd;
    if (start === end) { document.querySelectorAll('#gridCanvas .editor-cell').forEach(n=> n.style.boxShadow = ''); return; }
    const startR = Math.floor(start / cols);
    const startC = start % cols;
    const endR = Math.floor(end / cols);
    const endC = end % cols;
    const aR = Math.min(startR, endR);
    const bR = Math.max(startR, endR);
    const aC = Math.min(startC, endC);
    const bC = Math.max(startC, endC);
    let allHave = true;
    for (let r = aR; r <= bR; r++){
      for (let c = aC; c <= bC; c++){
        const idx = r * cols + c;
        const cell = (window._editor.cells || [])[idx];
        if (!(cell && cell.label)) { allHave = false; break; }
      }
      if (!allHave) break;
    }
    if (allHave){
      const copy = (window.cloneCells ? window.cloneCells(window._editor.cells) : JSON.parse(JSON.stringify(window._editor.cells || [])));
      for (let r = aR; r <= bR; r++){
        for (let c = aC; c <= bC; c++){
          const idx = r * cols + c;
          copy[idx] = null;
        }
      }
      window._editor.cells = copy; if (typeof window.pushHistory === 'function') window.pushHistory(window._editor.cells); if (typeof window.renderGridEditor === 'function') window.renderGridEditor(); return;
    }
    const copy = (window.cloneCells ? window.cloneCells(window._editor.cells) : JSON.parse(JSON.stringify(window._editor.cells || [])));
      const cur = parseInt((window.venueCompat && typeof window.venueCompat.getItem === 'function' ? window.venueCompat.getItem('tableCounter') : (localStorage.getItem('venuegrid.tableCounter') || '0')) || '0',10) || 0;
      const nextNum = (typeof window.nextGroupNumber === 'function') ? window.nextGroupNumber() : (cur + 1);
      try{ if (nextNum > cur) { if (window.venueCompat && typeof window.venueCompat.setItem === 'function') window.venueCompat.setItem('tableCounter', String(nextNum)); else localStorage.setItem('venuegrid.tableCounter', String(nextNum)); } }catch(e){}
    const grp = 'Table_auto_' + Date.now() + '_' + Math.floor(Math.random()*1000);
    try{ window._editor.groupMeta = window._editor.groupMeta || {}; window._editor.groupMeta[grp] = window._editor.groupMeta[grp] || {}; window._editor.groupMeta[grp].base = 'Table'; window._editor.groupMeta[grp].num = nextNum; }catch(e){}
    let counter = 1;
    for (let r = aR; r <= bR; r++){
      for (let c = aC; c <= bC; c++){
        const idx = r * cols + c;
        const lab = String(counter);
        copy[idx] = { label: lab, group: window.buildGroupObject(grp) };
        counter++;
      }
    }
    window._editor.cells = copy; if (typeof window.pushHistory === 'function') window.pushHistory(window._editor.cells); if (typeof window.renderGridEditor === 'function') window.renderGridEditor(); if (typeof window.showGroupEditor === 'function') window.showGroupEditor(aR, bR, aC, bC, { allowAutoName: true });
  }

  // expose
  window.gridRenderer = { renderGridEditor, startDrag, updateDrag, highlightDrag, endDrag };
  window.renderGridEditor = renderGridEditor;
  window.startDrag = startDrag;
  window.updateDrag = updateDrag;
  window.highlightDrag = highlightDrag;
  window.endDrag = endDrag;
  // Ensure a placeholder `groupListPanel` exists early so E2E tests that wait for
  // the element don't race with module load order. The real `renderGroupList`
  // will populate/replace this panel when the editor is opened.
  document.addEventListener('DOMContentLoaded', function(){
    setTimeout(()=>{
      try{
        if (!document.getElementById('groupListPanel')){
          const canvas = document.getElementById('gridCanvas') || document.getElementById('layout');
          const parent = canvas ? (canvas.parentElement || document.body) : document.body;
          const panel = document.createElement('div'); panel.id = 'groupListPanel'; panel.style.display = 'none'; parent.appendChild(panel);
        }
      }catch(e){}
    }, 60);
  });
})();
