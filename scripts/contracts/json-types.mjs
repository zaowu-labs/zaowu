import { ok as assert, strictEqual as equal } from 'node:assert/strict';

// Validate the public value without converting number tokens to JS numbers.
function checkType(type, text) {
  assert(typeof text === 'string', 'Missing JSON cell text.');
  switch (type) {
    case 'string':
      return;
    case 'missing':
      return equal(text, '', 'Absent properties carry no value.');
    case 'number':
      return assert(
        /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(text),
        'Invalid number token.'
      );
    case 'null':
      return equal(text, 'null');
    case 'boolean':
      return assert(text === 'true' || text === 'false', 'Invalid boolean.');
    case 'object':
    case 'array': {
      const parsed = JSON.parse(text);
      assert(
        parsed && typeof parsed === 'object' && Array.isArray(parsed) === (type === 'array'),
        'Invalid container.'
      );
      return;
    }
    default:
      throw new Error('Missing or invalid JSON cell type.');
  }
}

export function checkRowTypes(start, row) {
  const typed = start.jsonTypes === true;
  const names = [start.key].flat();
  const key = [row.key].flat();
  equal(typeof row.key, typeof start.key, 'Unexpected comparison key shape.');
  equal(key.length, names.length, 'Incorrect number of key components.');
  equal(row.keyTypes !== undefined, typed, 'Unexpected key type metadata.');
  if (typed) {
    equal(row.keyTypes.length, key.length, 'Incorrect number of key types.');
    for (const [i, type] of row.keyTypes.entries()) {
      assert(
        ['number', 'string', 'boolean'].includes(type) && key[i].trim(),
        'Invalid JSON key component.'
      );
      checkType(type, key[i]);
    }
  }
  if (row.type === 'changed') {
    for (const cell of row.cells) {
      equal(cell.beforeType !== undefined, typed, 'Unexpected previous cell type.');
      equal(cell.afterType !== undefined, typed, 'Unexpected updated cell type.');
      if (typed) {
        checkType(cell.beforeType, cell.before);
        checkType(cell.afterType, cell.after);
      }
    }
  } else {
    equal(row.valueTypes !== undefined, typed, 'Unexpected row value types.');
    if (typed) {
      equal(row.valueTypes.length, row.values.length, 'Incorrect number of cell types.');
      row.valueTypes.forEach((type, i) => checkType(type, row.values[i]));
      const revision = row.type === 'added';
      const headers = start.layout[revision ? 'revision' : 'baseline'].headers;
      for (const [i, name] of names.entries()) {
        const mapped = revision && start.columns.mapped?.find((pair) => pair.before === name);
        const col = headers.indexOf(mapped?.after ?? name);
        equal(row.keyTypes[i], row.valueTypes[col], 'Key type differs from source.');
        equal(key[i], row.values[col], 'Key differs from source.');
      }
    }
  }
  return JSON.stringify(typed ? [row.keyTypes, row.key] : row.key);
}
