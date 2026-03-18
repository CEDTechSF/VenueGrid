const assert = require('assert');
const { applyNameMapping } = require('../src/client/reconcile');

describe('Client reconcile additional edge-cases', function(){
  it('merges metadata when persisted entry already exists (persisted wins)', function(){
    const editor = {
      groupMeta: {
        'Tmp': { base: 'TmpBase', num: 3, prefix: 'X' },
        'persisted': { base: 'Persist', num: 99, prefix: 'P' }
      },
      cells: [ { label: '1', group: { name: 'Tmp' } } ]
    };
    const mapping = { 'Tmp': { name: 'persisted', id: 10 } };
    applyNameMapping(editor, mapping);
    // persisted meta should remain (persisted wins), id should be set
    assert(editor.groupMeta['persisted']);
    assert(editor.groupMeta['persisted'].base === 'Persist');
    assert(editor.groupMeta['persisted'].prefix === 'P');
    assert(editor.groupMeta['persisted'].id === 10);
    // original key removed
    assert(!editor.groupMeta['Tmp']);
  });

  it('handles multiple temp names mapping to the same persisted name', function(){
    const editor = {
      groupMeta: {
        't1': { base: 'G', num: 1 },
        't2': { base: 'G', num: 2 }
      },
      cells: [ { label: 'a', group: { name: 't1' } }, { label: 'b', group: { name: 't2' } } ]
    };
    const mapping = { 't1': { name: 'same', id: 5 }, 't2': { name: 'same' } };
    applyNameMapping(editor, mapping);
    // both cells should reference 'same'
    assert(editor.cells[0].group.name === 'same');
    assert(editor.cells[1].group.name === 'same');
    // id should be set when provided (may come from first mapping)
    assert(editor.groupMeta['same']);
    assert(editor.groupMeta['same'].id === 5);
  });

  it('preserves deep nested data objects on cell.group when renaming', function(){
    const deep = { a: { b: { c: 3 } } };
    const editor = {
      groupMeta: { 'TmpDeep': { base: 'D' } },
      cells: [ { label: 'x', group: { name: 'TmpDeep', data: deep } } ]
    };
    const mapping = { 'TmpDeep': { name: 'deep-p', id: 77 } };
    applyNameMapping(editor, mapping);
    const g = editor.cells[0].group;
    assert(g.name === 'deep-p');
    assert(g.id === 77);
    // nested object preserved and identical reference
    assert.strictEqual(g.data, deep);
  });

  it('converts string group entries to object with name/id', function(){
    const editor = { groupMeta: { 'T': { base: 'G' } }, cells: [ { label: '1', group: 'T' } ] };
    const mapping = { 'T': { name: 'T', id: 2 } };
    applyNameMapping(editor, mapping);
    assert(editor.cells[0].group && typeof editor.cells[0].group === 'object');
    assert(editor.cells[0].group.name === 'T');
    assert(editor.cells[0].group.id === 2);
  });
});
