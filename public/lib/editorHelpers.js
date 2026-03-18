// Editor helper utilities exposed as globals for backward compatibility
(function(){
  function cloneCells(arr){ return arr ? arr.slice() : []; }
  function debounce(fn, wait){ let t = null; return function(){ const args = arguments; const ctx = this; clearTimeout(t); t = setTimeout(()=> fn.apply(ctx, args), wait); }; }
  function getExistingGroupNames(){
    const s = new Set();
    // prefer working cells, fall back to original snapshot
    const cells = (window._editor && (window._editor.cells && window._editor.cells.length ? window._editor.cells : window._editor.original)) || [];
    try{
      for (let i = 0; i < cells.length; i++){
        const c = cells[i];
        if (c && c.group) {
          const gname = (typeof getGroupName === 'function') ? getGroupName(c.group) : ((typeof c.group === 'string') ? c.group : (c.group && c.group.name ? c.group.name : null));
          if (gname) s.add(String(gname).trim().replace(/\s+/g,' '));
        }
      }
      if (window._editor && window._editor.groupMeta) {
        Object.keys(window._editor.groupMeta).forEach(k=>{ if (k) s.add(String(k).trim().replace(/\s+/g,' ')); });
      }
    }catch(e){ /* ignore */ }
    const arr = Array.from(s).sort();
    try{ console.log('getExistingGroupNames ->', arr, 'cells.length=', cells.length); }catch(e){}
    return arr;
  }
  function nextGroupName(){
    try{
      if (window._editor && window._editor.groupMeta) {
        const bases = Object.keys(window._editor.groupMeta).map(k=>{ try{ const gm = window._editor.groupMeta[k] || {}; return gm && gm.base ? String(gm.base) : null; }catch(e){ return null; } }).filter(Boolean);
        if (bases.length) {
          const foundTable = bases.find(b => String(b).toLowerCase() === 'table');
          if (foundTable) return foundTable;
          const counts = {};
          bases.forEach(b=>{ counts[b] = (counts[b]||0)+1; });
          let winner = null, best = 0;
          Object.keys(counts).forEach(k=>{ if (counts[k] > best) { winner = k; best = counts[k]; } });
          if (winner) return winner;
        }
      }
    }catch(e){}
    return 'Table';
  }
  function nextGroupNumber(base){
    base = base || 'Table';
    const used = new Set();
    try{
      if (window._editor && window._editor.groupMeta) {
        Object.keys(window._editor.groupMeta).forEach(k=>{
          try{
            const gm = window._editor.groupMeta[k] || {};
            const num = parseInt(gm && gm.num, 10);
            const gmBase = gm && gm.base ? String(gm.base) : k;
            if (!isNaN(num) && num > 0 && String(gmBase).toLowerCase() === String(base).toLowerCase()) used.add(num);
          }catch(e){}
        });
      }
    }catch(e){}
    // also examine any explicit group names that follow the BaseN pattern
    try{
      const names = getExistingGroupNames();
      names.forEach(nm=>{
        const s = String(nm || '');
        const re = new RegExp('^' + String(base).replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + '\\s*0*(\\d+)$','i');
        const m = s.match(re);
        if (m){ const v = parseInt(m[1],10); if (!isNaN(v) && v > 0) used.add(v); }
      });
    }catch(e){}
    let i = 1; while (used.has(i)) i++; return i;
  }
  function groupColor(name){ if (!name) return '#999'; let h = 0; for (let i=0;i<name.length;i++){ h = (h * 31 + name.charCodeAt(i)) % 360; } return `hsl(${h},60%,40%)`; }
  function getGroup(input){
    if (!input) return null;
    try{
      // accept either a name string or a seat.group object
      let name = null;
      let srcObj = null;
      if (typeof input === 'string') name = input;
      else if (typeof input === 'object') { if (input.name) { name = String(input.name); srcObj = input; } }
      if (!name) return null;
      const gm = (window._editor && window._editor.groupMeta && window._editor.groupMeta[name]) || {};
      const num = (typeof gm.num === 'number') ? gm.num : (gm.num ? parseInt(gm.num,10) : null);
      // prefer explicit properties from srcObj if provided, falling back to stored groupMeta
      const base = (srcObj && srcObj.base) ? srcObj.base : (gm.base || name);
      const prefix = (srcObj && typeof srcObj.prefix !== 'undefined') ? srcObj.prefix : (gm.prefix || '');
      const data = (srcObj && typeof srcObj.data !== 'undefined') ? srcObj.data : (gm.data || null);
      const outNum = (srcObj && typeof srcObj.num === 'number') ? srcObj.num : num;
      return { name: String(name), base: base, num: outNum, prefix: prefix, data: data };
    }catch(e){ return { name: String(input && input.name ? input.name : input), base: String(input && input.name ? input.name : input), num: null, prefix: '', data: null }; }
  }

  function getGroupName(input){
    if (!input) return null;
    if (typeof input === 'string') return input;
    if (typeof input === 'object' && input.name) return String(input.name);
    return null;
  }

  // attach to global scope
  window.cloneCells = cloneCells;
  window.debounce = debounce;
  window.getExistingGroupNames = getExistingGroupNames;
  window.nextGroupName = nextGroupName;
  window.nextGroupNumber = nextGroupNumber;
  // backwards-compat aliases
  window.nextTableName = nextGroupName;
  window.nextTableNumber = nextGroupNumber;
  window.groupColor = groupColor;
  window.getGroup = getGroup;
  window.getGroupName = getGroupName;
})();
