// applyNameMapping(editor, mapping)
// - editor: object with `groupMeta` (map) and `cells` (array of cell objects)
// - mapping: { origName: { name: persistedName, id: numericId } }
// This function mutates editor.groupMeta and editor.cells to replace temporary
// client keys with persisted names and attach persisted ids.
function applyNameMapping(editor, mapping){
  if (!editor) return;
  editor.groupMeta = editor.groupMeta || {};
  editor.cells = editor.cells || [];

  // local helper: prefer global/window helper when available, else sensible fallback
  function getGroupNameLocal(g){
    try{ if (typeof global !== 'undefined' && global.getGroupName) return global.getGroupName(g); }catch(e){}
    try{ if (typeof window !== 'undefined' && window.getGroupName) return window.getGroupName(g); }catch(e){}
    if (typeof g === 'string') return g;
    if (g && typeof g === 'object') return g.name || null;
    return null;
  }

  Object.keys(mapping || {}).forEach(orig => {
    try{
      const mapped = mapping[orig] || {};
      const persisted = mapped.name || orig;
      const gid = mapped.id || null;

      if (orig === persisted) {
        // same key persisted — ensure id present
        editor.groupMeta[orig] = editor.groupMeta[orig] || {};
        if (gid) editor.groupMeta[orig].id = gid;
      } else {
        // move meta from orig -> persisted (prefer existing persisted entry)
        editor.groupMeta[persisted] = editor.groupMeta[persisted] || editor.groupMeta[orig] || {};
        if (gid) editor.groupMeta[persisted].id = gid;
        try{ delete editor.groupMeta[orig]; }catch(e){}
      }

      // update cells referencing orig
      for (let i = 0; i < editor.cells.length; i++){
        const c = editor.cells[i];
        if (!c || !c.group) continue;
        const gname = getGroupNameLocal(c.group);
        if (!gname) continue;
        if (String(gname) === String(orig)){
                  // preserve any existing group object fields (base, num, prefix, data, etc.)
                  if (typeof c.group === 'object'){
                    const merged = Object.assign({}, c.group, { name: persisted });
                    if (gid) merged.id = gid;
                    editor.cells[i] = Object.assign({}, c, { group: merged });
                  } else {
                    editor.cells[i] = Object.assign({}, c, { group: (gid ? { name: persisted, id: gid } : { name: persisted }) });
                  }
        }
      }
    }catch(e){ /* ignore per-key errors */ }
  });
}

module.exports = { applyNameMapping };
