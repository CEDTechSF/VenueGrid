const assert = require('assert');

// Minimal DOM/window shims so the module can initialize in Node
global.window = global.window || {};
global.document = global.document || {};
// minimal getElementById / querySelectorAll used by the module; return null/[]
global.document.getElementById = function(){ return null; };
global.document.querySelectorAll = function(){ return []; };

describe('groupEditor module (unit)', function(){
  before(function(){
    // provide minimal helpers the module expects when running in Node test env
    window.getGroupName = function(input){ if (!input) return null; if (typeof input === 'string') return input; if (input && input.name) return input.name; return null; };
    window.getGroup = function(input){ if (!input) return null; if (typeof input === 'string') return { name: input }; return (input && input.name) ? input : { name: input }; };
    window.cloneCells = function(arr){ return arr ? arr.slice() : []; };
    window.pushHistory = function(){};
    window.renderGridEditor = function(){};
    window.showToast = function(){};
    window.resolveInternalGroupKey = function(k){ return k; };
    // load the module (it attaches to window.groupEditor)
    require('../../public/lib/groupEditor.js');
  });

  it('exposes API methods', function(){
    assert(window.groupEditor, 'groupEditor should be defined');
    assert.strictEqual(typeof window.groupEditor.isSeatInGroup, 'function');
    assert.strictEqual(typeof window.groupEditor.selectGroup, 'function');
    assert.strictEqual(typeof window.groupEditor.removeGroupFromSelection, 'function');
  });

  it('isSeatInGroup returns true for matching cell.group name', function(){
    const cell = { group: { name: 'G1' } };
    assert.strictEqual(window.groupEditor.isSeatInGroup(cell, 'G1'), true);
    assert.strictEqual(window.groupEditor.isSeatInGroup(cell, 'G2'), false);
  });

  it('selectGroup computes pending selection for group members', function(){
    // set up editor cells with two members in group A
    window._editor = { cols: 3, rows: 2, cells: new Array(6).fill(null), groupMeta: {} };
    // place group A at indices 1 and 4 (r0c1 and r1c1)
    window._editor.cells[1] = { label: '1', group: 'A' };
    window._editor.cells[4] = { label: '1', group: 'A' };
    window.groupEditor.selectGroup('A');
    assert(window._pendingSelection, 'pendingSelection should be set');
    assert.strictEqual(window._pendingSelection.groupName, 'A');
    assert(Array.isArray(window._pendingSelection.memberIndices));
    assert(window._pendingSelection.memberIndices.includes(1));
    assert(window._pendingSelection.memberIndices.includes(4));
  });

  it('removeGroupFromSelection modifies cells and clears pending selection', function(){
    // ensure pendingSelection exists from previous test
    const beforeCount = (window._editor.cells || []).filter(Boolean).length;
    window.groupEditor.removeGroupFromSelection();
    const afterCount = (window._editor.cells || []).filter(Boolean).length;
    assert(afterCount <= beforeCount, 'cells count should decrease or stay same');
    assert(!window._pendingSelection || window._pendingSelection === null, 'pendingSelection should be cleared or null');
  });
});
