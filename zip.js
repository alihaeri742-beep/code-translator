const MAX_FILES = 250;
const MAX_UNCOMPRESSED = 24 * 1024 * 1024;
const MAX_FILE = 8 * 1024 * 1024;
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function safePath(path) {
  const normalized = String(path).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.split('/').some(part => part === '..' || part === '.')) throw new Error('مسیر نامعتبر داخل ZIP شناسایی شد.');
  return normalized;
}
function findEndRecord(view) {
  const min = Math.max(0, view.byteLength - 65557);
  for (let i = view.byteLength - 22; i >= min; i--) if (view.getUint32(i, true) === 0x06054B50) return i;
  throw new Error('ساختار ZIP معتبر نیست یا فایل ناقص است.');
}
export async function readZip(file) {
  if (file.size > MAX_UNCOMPRESSED) throw new Error('حجم فایل ZIP از حد مجاز بیشتر است.');
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const end = findEndRecord(view);
  const disk = view.getUint16(end + 4, true);
  const centralDisk = view.getUint16(end + 6, true);
  const count = view.getUint16(end + 10, true);
  const centralSize = view.getUint32(end + 12, true);
  const centralOffset = view.getUint32(end + 16, true);
  if (disk !== 0 || centralDisk !== 0 || count === 0xFFFF || centralOffset === 0xFFFFFFFF || centralSize === 0xFFFFFFFF) throw new Error('ZIP چنددیسکی یا ZIP64 پشتیبانی نمی‌شود.');
  if (count > MAX_FILES) throw new Error('حداکثر ' + MAX_FILES + ' فایل در هر پروژه پشتیبانی می‌شود.');
  if (centralOffset + centralSize > end) throw new Error('فهرست مرکزی ZIP خارج از محدوده است.');
  const decoder = new TextDecoder('utf-8', { fatal: false }), entries = [];
  let cursor = centralOffset, total = 0;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(cursor, true) !== 0x02014B50) throw new Error('فهرست مرکزی ZIP خراب است.');
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = safePath(decoder.decode(new Uint8Array(buffer, cursor + 46, nameLength)));
    cursor += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith('/')) continue;
    if (flags & 1) throw new Error('فایل رمزگذاری‌شدهٔ ' + name + ' قابل بازکردن نیست.');
    if (![0, 8].includes(method)) throw new Error('روش فشرده‌سازی فایل ' + name + ' پشتیبانی نمی‌شود.');
    if (uncompressedSize > MAX_FILE) throw new Error('فایل ' + name + ' از حد مجاز بزرگ‌تر است.');
    total += uncompressedSize;
    if (total > MAX_UNCOMPRESSED) throw new Error('حجم بازشدهٔ پروژه از حد مجاز بیشتر است.');
    if (localOffset + 30 > buffer.byteLength || view.getUint32(localOffset, true) !== 0x04034B50) throw new Error('سرآیند فایل ' + name + ' معتبر نیست.');
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    if (dataOffset + compressedSize > buffer.byteLength) throw new Error('دادهٔ فایل ' + name + ' ناقص است.');
    const compressed = new Uint8Array(buffer, dataOffset, compressedSize);
    let bytes;
    if (method === 0) bytes = compressed.slice();
    else {
      if (typeof DecompressionStream === 'undefined') throw new Error('این مرورگر بازکردن ZIP فشرده را پشتیبانی نمی‌کند.');
      try {
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      } catch { throw new Error('بازکردن فایل فشردهٔ ' + name + ' ناموفق بود.'); }
    }
    if (bytes.byteLength !== uncompressedSize || crc32(bytes) !== expectedCrc) throw new Error('بررسی سلامت فایل ' + name + ' در ZIP ناموفق بود.');
    entries.push({ path: name, bytes, size: bytes.byteLength });
  }
  return entries;
}
export function createZip(files) {
  if (files.length > MAX_FILES) throw new Error('تعداد فایل‌های پروژه بیش از حد مجاز است.');
  const encoder = new TextEncoder(), localParts = [], centralParts = [];
  let offset = 0, total = 0;
  for (const file of files) {
    const name = safePath(file.path);
    const nameBytes = encoder.encode(name);
    const data = file.bytes instanceof Uint8Array ? file.bytes : encoder.encode(String(file.text ?? ''));
    total += data.byteLength;
    if (data.byteLength > MAX_FILE || total > MAX_UNCOMPRESSED) throw new Error('اندازهٔ خروجی پروژه از حد مجاز بیشتر است.');
    const checksum = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034B50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); lv.setUint32(14, checksum, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true); local.set(nameBytes, 30); local.set(data, 30 + nameBytes.length);
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014B50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true); cv.setUint32(16, checksum, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true); central.set(nameBytes, 46);
    localParts.push(local); centralParts.push(central); offset += local.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054B50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
  return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' });
}
export function bytesFromText(text) { return new TextEncoder().encode(String(text)); }
export function textFromBytes(bytes) { return new TextDecoder('utf-8').decode(bytes); }