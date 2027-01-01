import test from 'node:test';
import assert from 'node:assert/strict';
import { createZip, readZip, textFromBytes } from '../zip.js';

test('creates a project ZIP that preserves nested paths and contents', async () => {
  const zip = createZip([
    { path: 'Demo/src/Main.kt', text: 'fun main() { println("ok") }' },
    { path: 'Demo/README.md', text: '# Demo' }
  ]);
  const decoded = await readZip(zip);
  assert.equal(decoded.length, 2);
  assert.equal(decoded[0].path, 'Demo/src/Main.kt');
  assert.equal(textFromBytes(decoded[0].bytes), 'fun main() { println("ok") }');
  assert.equal(decoded[1].path, 'Demo/README.md');
});