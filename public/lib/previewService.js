(function(){
  function clearPreview(){ window._editor._previewAssignments = {}; }
  function computeTargetIndicesForSelection(aR,bR,aC,bC, groupName, preferMembersOnly){
    const cols = window._editor.cols || 1;
    const indices = [];
    if (preferMembersOnly && window._pendingSelection && Array.isArray(window._pendingSelection.memberIndices) && window._pendingSelection.memberIndices.length) {
      return (window._pendingSelection.memberIndices || []).slice().sort((a,b)=>a-b);
    }
    if (preferMembersOnly && groupName) {
      (window._editor.cells || []).forEach((c,i)=>{ if (c && c.group && window.getGroupName(c.group) === window.getGroupName(groupName)) indices.push(i); });
      if (indices.length) return indices;
    }
    for (let r = aR; r <= bR; r++){
      for (let c = aC; c <= bC; c++){
        indices.push(r * cols + c);
      }
    }
    return indices;
  }
  function previewGroupChanges(grp, pref, startN){
    if (!window._pendingSelection) return;
    const { aR, bR, aC, bC } = window._pendingSelection;
    clearPreview();
    const targetIndices = computeTargetIndicesForSelection(aR,bR,aC,bC, grp, true);
    for (let ti=0; ti<targetIndices.length; ti++){
      const idx = targetIndices[ti];
      const lab = (pref && pref.length>0) ? (pref + (startN + ti)) : String(startN + ti);
      window._editor._previewAssignments[idx] = { label: lab, group: (grp && grp.length>0) ? window.buildGroupObject(grp) : null };
    }
    window.renderGridEditor();
    try{ document.getElementById('groupEditorMsg').textContent = `Previewing ${targetIndices.length} cells`; }catch(e){}
  }
  function commitApplyGroupChanges(grp, pref, startN, num){ clearPreview(); window.groupService.applyGroupChangesImmediate(grp,pref,startN,num); }

  // debounced apply — members-only immediate apply (now accepts numeric id)
  const debouncedApplyGroup = window.debounce(function(g,p,s,n){
    window.groupService.applyGroupChangesImmediate(g,p,s,n);
  }, 250);

  window.previewService = { clearPreview, computeTargetIndicesForSelection, previewGroupChanges, commitApplyGroupChanges, debouncedApplyGroup };
})();
