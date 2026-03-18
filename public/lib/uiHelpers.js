// Small UI helpers: global spinner and toasts (toasts already exist in app.js)
(function(){
  function ensureSpinner(){
    let s = document.getElementById('globalSpinner');
    if (!s) {
      s = document.createElement('div');
      s.id = 'globalSpinner';
      s.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.12);z-index:2000;pointer-events:none;opacity:0;transition:opacity .12s ease';
      const inner = document.createElement('div');
      inner.id = 'globalSpinnerInner';
      inner.style.cssText = 'background:rgba(0,0,0,0.85);color:#fff;padding:10px 14px;border-radius:8px;pointer-events:auto;display:flex;gap:8px;align-items:center;font-weight:600;box-shadow:0 4px 12px rgba(0,0,0,0.25)';
      const dot = document.createElement('div'); dot.style.cssText = 'width:10px;height:10px;border-radius:50%;background:#fff;animation:ui-spin 1s linear infinite';
      const txt = document.createElement('div'); txt.id = 'globalSpinnerText'; txt.textContent = 'Working...';
      inner.appendChild(dot); inner.appendChild(txt); s.appendChild(inner);
      document.body.appendChild(s);
      // simple keyframes
      const style = document.createElement('style'); style.textContent = '@keyframes ui-spin{0%{transform:scale(1)}50%{transform:scale(.6)}100%{transform:scale(1)}}'; document.head.appendChild(style);
    }
    return s;
  }

  window.showSpinner = function(message){
    try{
      const s = ensureSpinner();
      const inner = document.getElementById('globalSpinnerInner');
      if (inner && message) {
        const txt = document.getElementById('globalSpinnerText'); if (txt) txt.textContent = message;
      }
      s.style.pointerEvents = 'auto';
      s.style.opacity = '1';
    }catch(e){ console.warn('showSpinner failed', e); }
  };

  window.hideSpinner = function(){
    try{
      const s = document.getElementById('globalSpinner');
      if (!s) return;
      s.style.opacity = '0';
      s.style.pointerEvents = 'none';
    }catch(e){ console.warn('hideSpinner failed', e); }
  };
})();
