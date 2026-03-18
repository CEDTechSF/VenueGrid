const assert = require('assert');
const { applyNameMapping } = require('../src/client/reconcile');

describe('Client-side name mapping reconciliation', function(){
  it('renames groupMeta keys and updates cells', function(){
    const editor = {
      groupMeta: {
        'Table_auto_1': { base: 'Table', num: 1, prefix: '', data: null },
        'existing': { base: 'X', num: 5 }
      },
      cells: [ { label: '1', group: { name: 'Table_auto_1' } }, { label: '2', group: { name: 'existing' } }, null ]
    };
    const mapping = { 'Table_auto_1': { name: 'uuid-abc-1', id: 42 } };
    applyNameMapping(editor, mapping);
    // groupMeta key moved
    assert(!editor.groupMeta['Table_auto_1']);
    assert(editor.groupMeta['uuid-abc-1']);
    assert(editor.groupMeta['uuid-abc-1'].id === 42);
    // cell updated
    assert(editor.cells[0].group && editor.cells[0].group.name === 'uuid-abc-1');
    assert(editor.cells[0].group.id === 42);
    // other group untouched
    assert(editor.cells[1].group && editor.cells[1].group.name === 'existing');
  });

  it('preserves mapping when orig === persisted (only set id)', function(){
    const editor = { groupMeta: { 'G1': { base: 'T' } }, cells: [ { label: '1', group: { name: 'G1' } } ] };
    const mapping = { 'G1': { name: 'G1', id: 7 } };
    applyNameMapping(editor, mapping);
    assert(editor.groupMeta['G1']);
    assert(editor.groupMeta['G1'].id === 7);
    assert(editor.cells[0].group.name === 'G1');
    assert(editor.cells[0].group.id === 7);
  });
});
