// Small compatibility helpers to centralize localStorage key mapping
(function(){
  function prefKey(key){
    // canonicalize to venuegrid.* keys; allow callers to pass short suffixes like 'selectedTab'
    if (!key) return key;
    if (key.indexOf('venuegrid.') === 0) return key;
    return 'venuegrid.' + key;
  }

  function getItem(key){
    try{
      const pk = prefKey(key);
      return localStorage.getItem(pk);
    }catch(e){ return null; }
  }

  function setItem(key, value){
    try{
      const pk = prefKey(key);
      localStorage.setItem(pk, value);
    }catch(e){}
  }

  // expose
  try{ window.venueCompat = window.venueCompat || { getItem, setItem, prefKey, legacyKey }; }catch(e){}
})();
