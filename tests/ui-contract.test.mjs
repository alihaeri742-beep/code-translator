import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

test('language pack manager has all expected controls', () => {
  for (const id of [
    'openLanguageStoreButton',
    'languageStoreDialog',
    'closeLanguageStoreButton',
    'storeSearch',
    'storeSummary',
    'storeEngineList'
  ]) {
    assert.match(html, new RegExp('id="' + id + '"'));
    assert.match(app, new RegExp("\\$\\('" + id + "'\\)"));
  }
});

test('source selector restores auto-detect after being rebuilt', () => {
  assert.match(app, /el\.source\.replaceChildren\(\)/);
  assert.match(app, /autoOption\.value = 'auto'/);
});

test('translator never downloads a pack silently when Translate is pressed', () => {
  assert.match(app, /if \(!packState\?\.installed\)/);
  assert.match(app, /ابتدا بسته را دریافت کن/);
  assert.doesNotMatch(app, /await installEnginePack\(pack\);\s*if \(!loadedEngine/);
});

test('unsupported language pairs are reported instead of silently treated as supported', () => {
  assert.match(app, /هنوز موتور قابل دریافت منتشر نشده است/);
});

test('project file extensions come from the engine manifest', () => {
  assert.match(app, /function languageForExtension\(extension\)/);
  assert.match(app, /const from = languageForExtension\(extension\)/);
});

test('file picker does not block unsupported project file types', () => {
  assert.match(html, /id="fileInput" type="file" multiple hidden/);
  assert.doesNotMatch(html, /id="fileInput"[^>]*accept=/);
});
