const ENGINE_CACHE = 'code-translator-engine-packs-v1';
const META_DB = 'code-translator-local-data';
const META_STORE = 'installed-engines';
function absoluteURL(path) { return new URL(path, document.baseURI).href; }
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(META_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB could not be opened.'));
  });
}
async function writeMeta(meta) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readwrite');
    tx.objectStore(META_STORE).put(meta);
    tx.oncomplete = () => { db.close(); resolve(meta); };
    tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
  });
}
async function readMeta(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readonly');
    const req = tx.objectStore(META_STORE).get(id);
    req.onsuccess = () => { const value = req.result || null; db.close(); resolve(value); };
    req.onerror = () => { const error = req.error; db.close(); reject(error); };
  });
}
export async function loadEngineManifest() {
  const response = await fetch(absoluteURL('./engines/manifest.json'), { cache: 'no-cache' });
  if (!response.ok) throw new Error('فهرست موتورهای زبان دریافت نشد (' + response.status + ').');
  const manifest = await response.json();
  if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.engines) || !manifest.languages) throw new Error('ساختار فهرست موتورهای زبان معتبر نیست.');
  return manifest;
}
export async function getPackState(pack) {
  const cache = await caches.open(ENGINE_CACHE);
  const cached = await cache.match(absoluteURL(pack.file));
  const meta = await readMeta(pack.id).catch(() => null);
  if (!cached) return { installed: false, updateAvailable: false, version: null, installedAt: null };
  const version = meta?.version || 'unknown';
  return { installed: true, updateAvailable: version !== pack.version, version, installedAt: meta?.installedAt || null };
}
export async function getAllPackStates(manifest) {
  const entries = await Promise.all(manifest.engines.map(async pack => [pack.id, await getPackState(pack)]));
  return Object.fromEntries(entries);
}
async function sha256Hex(buffer) {
  if (!globalThis.crypto?.subtle) throw new Error('مرورگر امکان بررسی SHA-256 را فراهم نمی‌کند.');
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function installEnginePack(pack, onProgress = () => {}) {
  if (!navigator.onLine) throw new Error('برای دریافت موتور جدید باید اینترنت وصل باشد.');
  const url = absoluteURL(pack.file);
  if (new URL(url).origin !== location.origin) throw new Error('بسته باید از دامنهٔ همین سایت دریافت شود.');
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error('دریافت بسته ناموفق بود (' + response.status + ').');
  const total = Number(response.headers.get('content-length')) || pack.size || 0;
  let buffer;
  if (response.body?.getReader) {
    const reader = response.body.getReader(), chunks = [];
    let received = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      chunks.push(part.value); received += part.value.byteLength;
      onProgress({ received, total, percent: total ? Math.min(100, Math.round(received / total * 100)) : null });
      if (received > 20 * 1024 * 1024) { await reader.cancel(); throw new Error('حجم بسته از حد مجاز ۲۰ مگابایت بیشتر است.'); }
    }
    buffer = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength; }
  } else {
    buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > 20 * 1024 * 1024) throw new Error('حجم بسته از حد مجاز بیشتر است.');
    onProgress({ received: buffer.byteLength, total: total || buffer.byteLength, percent: 100 });
  }
  const actualHash = await sha256Hex(buffer);
  if (pack.sha256 && actualHash !== pack.sha256.toLowerCase()) throw new Error('بررسی صحت بسته ناموفق بود؛ فایل با فهرست رسمی مطابقت ندارد.');
  if (pack.size && buffer.byteLength !== pack.size) throw new Error('اندازهٔ فایل با فهرست بسته مطابقت ندارد.');
  const cache = await caches.open(ENGINE_CACHE);
  await cache.put(url, new Response(buffer, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'X-Engine-Version': pack.version } }));
  await writeMeta({ id: pack.id, version: pack.version, sha256: actualHash, installedAt: new Date().toISOString(), file: pack.file });
  try { await navigator.storage?.persist?.(); } catch { /* best effort */ }
  return { version: pack.version, sha256: actualHash, bytes: buffer.byteLength };
}
export async function loadInstalledEngine(pack) {
  const cache = await caches.open(ENGINE_CACHE);
  const cached = await cache.match(absoluteURL(pack.file));
  if (!cached) throw new Error('این موتور هنوز نصب نشده است. ابتدا بسته را دریافت کن.');
  const source = await cached.text();
  const blobUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    const module = await import(blobUrl);
    const engine = module.default || module;
    if (!engine?.metadata?.id || typeof engine.translate !== 'function') throw new Error('ساختار افزونهٔ موتور معتبر نیست.');
    if (engine.metadata.id !== pack.id) throw new Error('شناسهٔ موتور با فهرست بسته‌ها هم‌خوانی ندارد.');
    return engine;
  } finally { URL.revokeObjectURL(blobUrl); }
}
export async function removeEnginePack(pack) {
  const cache = await caches.open(ENGINE_CACHE);
  await cache.delete(absoluteURL(pack.file));
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readwrite');
    tx.objectStore(META_STORE).delete(pack.id);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
  });
}