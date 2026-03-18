// Browser-friendly reconcile utility: apply server name mapping to editor state
(function(){
  window.applyNameMapping = function(editor, mapping){
    if (!editor || !mapping) return;
    try{
      editor.groupMeta = editor.groupMeta || {};
      // helper prefers global/window helper when available, else fallback
      function getGroupNameLocal(g){
        try{ if (typeof window !== 'undefined' && window.getGroupName) return window.getGroupName(g); }catch(e){}
        if (typeof g === 'string') return g;
        if (g && typeof g === 'object') return g.name || null;
        return null;
      }
      Object.keys(mapping).forEach(function(orig){
        try{
          var mapped = mapping[orig] || {};
          var persisted = mapped.name || orig;
          var gid = mapped.id || null;
          if (orig === persisted){
            editor.groupMeta[orig] = editor.groupMeta[orig] || {};
            if (gid) editor.groupMeta[orig].id = gid;
          } else {
            editor.groupMeta[persisted] = editor.groupMeta[orig] || editor.groupMeta[persisted] || {};
            if (gid) editor.groupMeta[persisted].id = gid;
            try{ delete editor.groupMeta[orig]; }catch(e){}
          }
          // update any cells referencing the original name
          if (Array.isArray(editor.cells)){
            editor.cells = editor.cells.map(function(c){
              if (!c || !c.group) return c;
              var gname = null;
              try{ var gname = getGroupNameLocal(c.group); }catch(e){}
              if (gname === orig) return { label: c.label || null, group: window.buildGroupObject(persisted) };
              return c;
            });
          }
        }catch(e){}
      });
      try{ if (typeof window.pushHistory === 'function') window.pushHistory(editor.cells); }catch(e){}
      try{ if (typeof window.renderGridEditor === 'function') window.renderGridEditor(); }catch(e){}
    }catch(e){ console.warn('applyNameMapping failed', e); }
  };
})();
