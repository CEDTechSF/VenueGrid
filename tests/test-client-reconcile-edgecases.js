const assert = require('assert');
const { applyNameMapping } = require('../src/client/reconcile');

describe('Client reconcile edge-cases', function(){
  it('preserves prefix and data when moving groupMeta to persisted name', function(){
    const editor = {
      groupMeta: {
        'Table_auto_2': { base: 'Table', num: 2, prefix: 'A-', data: { foo: 'bar' } }
      },
      cells: [ { label: '1', group: { name: 'Table_auto_2' } } ]
    };
    const mapping = { 'Table_auto_2': { name: 'uuid-2', id: 99 } };
    applyNameMapping(editor, mapping);
    assert(!editor.groupMeta['Table_auto_2']);
    assert(editor.groupMeta['uuid-2']);
    assert(editor.groupMeta['uuid-2'].prefix === 'A-');
    assert.deepStrictEqual(editor.groupMeta['uuid-2'].data, { foo: 'bar' });
    assert(editor.groupMeta['uuid-2'].id === 99);
  });

  it('preserves extra fields on cell.group objects when renaming', function(){
    const editor = {
      groupMeta: { 'Table_auto_2': { base: 'Table', num: 2 } },
      cells: [ { label: '1', group: { name: 'Table_auto_2', base: 'Table', num: 2, prefix: 'X', data: { v: 1 } } }, null ]
    };
    const mapping = { 'Table_auto_2': { name: 'uuid-2', id: 99 } };
    applyNameMapping(editor, mapping);
    const g = editor.cells[0].group;
    assert(g.name === 'uuid-2');
    assert(g.id === 99);
    assert(g.base === 'Table');
    assert(g.prefix === 'X');
    assert.deepStrictEqual(g.data, { v: 1 });
  });

  it('updates all non-contiguous member indices referencing the original name', function(){
    const editor = {
      groupMeta: { 'Tmp': { base: 'G' } },
      cells: [ { label: '1', group: { name: 'Tmp' } }, null, { label: '2', group: { name: 'Tmp' } }, null, null, { label: '3', group: { name: 'Tmp' } } ]
    };
    const mapping = { 'Tmp': { name: 'persisted', id: 7 } };
    applyNameMapping(editor, mapping);
    const names = editor.cells.map(c => c && c.group ? c.group.name : null);
    assert.deepStrictEqual(names, ['persisted', null, 'persisted', null, null, 'persisted']);
    // ensure ids present where expected
    assert(editor.cells[0].group.id === 7 && editor.cells[2].group.id === 7 && editor.cells[5].group.id === 7);
  });
});
