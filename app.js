import { loadEngineManifest, getAllPackStates, installEnginePack, loadInstalledEngine } from './engine-manager.js';
import { readZip, createZip, bytesFromText, textFromBytes } from './zip.js';
const $ = id => document.getElementById(id);
const el = {
  source: $('sourceLanguage'), target: $('targetLanguage'), input: $('sourceCode'), output: $('outputCode'),
  translate: $('translateButton'), install: $('installButton'), file: $('fileInput'), folder: $('folderInput'),
  status: $('statusMessage'), packStatus: $('packStatus'), packVersion: $('packVersion'),
  diagnostics: $('diagnostics'), diagnosticsList: $('diagnosticsList'), inputMeta: $('inputMeta'), outputMeta: $('outputMeta'),
  inputCount: $('inputCount'), outputCount: $('outputCount'), projectName: $('projectName'), projectFiles: $('projectFiles'),
  online: $('onlineStatus'), clear: $('clearButton'), sample: $('sampleButton'), copy: $('copyButton'), download: $('downloadButton'),
  swap: $('swapButton'), browse: $('browseButton'), browseFolder: $('browseFolderButton'), progress: $('packProgress'),
  progressBar: $('packProgressBar'), progressText: $('packProgressText'), engines: $('engineCard'),
  sourceBadge: $('sourceBadge'), targetBadge: $('targetBadge')
};
let manifest, states = {}, loadedEngine = null, loadedPackId = '', project = null, projectResult = null;
function say(message, kind) { el.status.textContent = message; el.status.dataset.kind = kind || 'info'; }
function bytesLabel(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB'; }
function label(id) { return manifest.languages[id]?.name || id.toUpperCase(); }
function updateCount() {
  el.inputCount.textContent = el.input.value.length.toLocaleString('fa-IR') + ' نویسه';
  el.outputCount.textContent = el.output.value.length.toLocaleString('fa-IR') + ' نویسه';
}
function online() {
  el.online.textContent = navigator.onLine ? 'آنلاین' : 'آفلاین';
  el.online.dataset.state = navigator.onLine ? 'online' : 'offline';
}
function detect(text) {
  if (/\bfun\s+\w+|\b(val|var)\s+\w+\s*[:=]|\bdata\s+class\b|\bobject\s+\w+/.test(text)) return 'kotlin';
  if (/\bpublic\s+class\b|\bSystem\.out\.(print|println)\s*\(|\bpublic\s+static\s+void\s+main\s*\(/.test(text)) return 'java';
  return 'unknown';
}
function findPack(from, to) {
  return manifest.engines.find(p => p.languages.includes(from) && p.languages.includes(to));
}
function updateBadges() {
  el.sourceBadge.textContent = el.source.value === 'auto' ? 'تشخیص خودکار' : label(el.source.value);
  el.targetBadge.textContent = label(el.target.value);
}
function renderPacks() {
  el.engines.replaceChildren();
  manifest.engines.forEach(pack => {
    const row = document.createElement('div'); row.className = 'pack-row';
    const main = document.createElement('div'); main.className = 'pack-main';
    const name = document.createElement('strong'); name.textContent = pack.name;
    const meta = document.createElement('span'); meta.textContent = 'نسخه ' + pack.version + ' · ' + bytesLabel(pack.size) + ' · ' + pack.languages.map(label).join(' ↔ ');
    main.append(name, meta);
    const tag = document.createElement('span'); tag.className = 'pack-badge ' + (states[pack.id]?.installed ? 'installed' : 'not-installed');
    tag.textContent = states[pack.id]?.installed ? (states[pack.id].updateAvailable ? 'به‌روزرسانی موجود' : 'نصب‌شده') : 'دریافت‌نشده';
    row.append(main, tag); el.engines.append(row);
  });
  const from = el.source.value === 'auto' ? 'java' : el.source.value;
  const pack = findPack(from, el.target.value), state = pack ? states[pack.id] : null;
  el.packStatus.textContent = !pack ? 'موتور این جفت‌زبان تعریف نشده است.' : state?.installed && !state.updateAvailable ? 'موتور نصب و برای استفادهٔ آفلاین آماده است.' : 'برای این جفت‌زبان موتور را دریافت کن.';
  el.packVersion.textContent = pack ? 'نسخه ' + pack.version : '—';
  el.install.disabled = !pack || (!navigator.onLine && !state?.installed) || (state?.installed && !state.updateAvailable);
  el.install.textContent = state?.installed ? (state.updateAvailable ? 'دریافت به‌روزرسانی' : 'نصب‌شده ✓') : 'دریافت موتور';
}
async function refreshPacks() { states = await getAllPackStates(manifest).catch(() => ({})); renderPacks(); }
async function getEngine(from, to) {
  const pack = findPack(from, to);
  if (!pack) throw new Error('برای این جفت‌زبان هنوز موتور تعریف نشده است.');
  const state = (await getAllPackStates({ engines: [pack] }))[pack.id];
  if (!state.installed || state.updateAvailable) {
    if (!navigator.onLine) throw new Error('این موتور نصب نیست. برای دریافت اولیه به اینترنت وصل شو.');
    say('در حال دریافت بستهٔ موتور…');
    await installEnginePack(pack, p => { if (p.percent !== null) say('دریافت موتور: ' + p.percent + '٪'); });
    await refreshPacks();
  }
  if (!loadedEngine || loadedPackId !== pack.id) {
    loadedEngine = await loadInstalledEngine(pack); loadedPackId = pack.id;
  }
  return loadedEngine;
}
function diagnostics(items) {
  el.diagnostics.hidden = !items.length; el.diagnosticsList.replaceChildren();
  items.slice(0, 80).forEach(item => {
    const li = document.createElement('li'); li.className = 'diagnostic ' + (item.severity || 'warning');
    const code = document.createElement('strong'); code.textContent = item.code || 'NOTE';
    const text = document.createElement('span'); text.textContent = (item.line ? 'خط ' + item.line + ': ' : '') + item.message;
    li.append(code, text); el.diagnosticsList.append(li);
  });
}
function extFor(lang) { return lang === 'java' ? '.java' : '.kt'; }
function updateProjectList() {
  el.projectFiles.replaceChildren(); el.projectFiles.hidden = !project;
  if (!project) { el.projectName.textContent = 'بدون پروژه'; return; }
  el.projectName.textContent = project.length + ' فایل انتخاب‌شده';
  project.slice(0, 25).forEach(file => { const li = document.createElement('li'); li.textContent = file.path; el.projectFiles.append(li); });
  if (project.length > 25) { const li = document.createElement('li'); li.textContent = 'و ' + (project.length - 25) + ' فایل دیگر…'; el.projectFiles.append(li); }
}
async function importFiles(list) {
  const files = Array.from(list || []); if (!files.length) return;
  try {
    if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) project = await readZip(files[0]);
    else if (files.length > 1 || files.some(f => f.webkitRelativePath)) {
      let total = 0; project = [];
      for (const file of files) {
        total += file.size;
        if (file.size > 8 * 1048576 || total > 24 * 1048576) throw new Error('حجم پروژه از محدودیت ۲۴ مگابایت بیشتر است.');
        project.push({ path: file.webkitRelativePath || file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
      }
    } else {
      const f = files[0]; if (f.size > 8 * 1048576) throw new Error('حداکثر اندازهٔ فایل ۸ مگابایت است.');
      el.input.value = await f.text(); project = null; el.inputMeta.textContent = f.name;
      if (f.name.endsWith('.java')) el.source.value = 'java';
      if (/\.kts?$/.test(f.name)) el.source.value = 'kotlin';
    }
    projectResult = null; el.output.value = ''; updateProjectList(); updateBadges(); updateCount();
    say('فایل‌ها آماده‌اند. زبان مقصد را انتخاب کن و تبدیل را اجرا کن.', 'success');
  } catch (err) { project = null; updateProjectList(); say(err.message || 'خواندن فایل ناموفق بود.', 'error'); }
}
async function translateOne(source, from, to, filename) {
  const engine = await getEngine(from, to);
  const result = engine.translate({ source, from, to, filename: filename || '' });
  if (result.diagnostics.some(x => x.severity === 'error')) throw new Error(result.diagnostics.map(x => x.message).join(' '));
  return result;
}
async function runSingle() {
  const source = el.input.value;
  if (!source.trim()) throw new Error('ابتدا کد را وارد کن یا یک فایل انتخاب کن.');
  const from = el.source.value === 'auto' ? detect(source) : el.source.value;
  if (from === 'unknown') throw new Error('زبان ورودی تشخیص داده نشد؛ زبان مبدأ را دستی انتخاب کن.');
  const result = await translateOne(source, from, el.target.value);
  el.output.value = result.code; el.outputMeta.textContent = label(from) + ' → ' + label(el.target.value) + ' · موتور ' + result.engineVersion;
  diagnostics(result.diagnostics); projectResult = null;
  say('تبدیل انجام شد؛ خروجی را با کامپایلر زبان مقصد بررسی کن.', 'success');
}
async function runProject() {
  const out = [], notes = []; let converted = 0, first = '';
  for (const file of project) {
    const path = file.path, ext = path.toLowerCase().split('.').pop();
    const from = ext === 'java' ? 'java' : (ext === 'kt' || ext === 'kts') ? 'kotlin' : null;
    if (!from) { out.push(file); continue; }
    if (el.source.value !== 'auto' && el.source.value !== from) {
      notes.push({ code: 'SOURCE_MISMATCH', message: path + ': با زبان مبدأ انتخابی هم‌خوان نیست؛ بدون تغییر حفظ شد.', severity: 'warning' }); out.push(file); continue;
    }
    const result = await translateOne(textFromBytes(file.bytes), from, el.target.value, path);
    result.diagnostics.forEach(d => notes.push({ ...d, message: path + ' — ' + d.message }));
    if (result.diagnostics.some(d => d.severity === 'error')) { out.push(file); continue; }
    const newPath = path.replace(/\.(java|kt|kts)$/i, extFor(el.target.value));
    out.push({ path: newPath, bytes: bytesFromText(result.code) }); converted++;
    if (!first) first = result.code;
  }
  projectResult = out; el.output.value = first; el.outputMeta.textContent = converted + ' فایل تبدیل‌شده · ' + out.length + ' فایل در ZIP';
  diagnostics(notes); say('پردازش پروژه تمام شد. فایل‌های غیرکدی و ساختار مسیرها حفظ شدند.', 'success');
}
async function run() {
  el.translate.disabled = true;
  try { if (project) await runProject(); else await runSingle(); }
  catch (err) { say(err.message || 'خطا در تبدیل.', 'error'); }
  finally { el.translate.disabled = false; updateCount(); }
}
async function install() {
  const from = el.source.value === 'auto' ? 'java' : el.source.value, pack = findPack(from, el.target.value);
  if (!pack) return say('موتور این جفت‌زبان تعریف نشده است.', 'error');
  el.install.disabled = true; el.progress.hidden = false;
  try {
    await installEnginePack(pack, p => {
      if (p.percent !== null) { el.progressBar.style.width = p.percent + '%'; el.progressText.textContent = p.percent + '٪ · ' + bytesLabel(p.received); }
    });
    loadedEngine = await loadInstalledEngine(pack); loadedPackId = pack.id;
    await refreshPacks(); say('موتور دریافت و با موفقیت در حافظهٔ محلی ذخیره شد؛ برای استفادهٔ بعدی اینترنت لازم نیست.', 'success');
  } catch (err) { say(err.message || 'دریافت موتور ناموفق بود.', 'error'); }
  finally { el.install.disabled = false; setTimeout(() => { el.progress.hidden = true; el.progressBar.style.width = '0%'; }, 900); renderPacks(); }
}
function download(blob, filename) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}
function downloadResult() {
  if (projectResult) return download(createZip(projectResult), 'translated-project.zip');
  if (!el.output.value.trim()) return say('خروجی‌ای برای دانلود وجود ندارد.', 'error');
  download(new Blob([el.output.value], { type: 'text/plain;charset=utf-8' }), 'translated' + extFor(el.target.value));
}
function clear() {
  el.input.value = ''; el.output.value = ''; project = null; projectResult = null;
  el.inputMeta.textContent = 'ورودی خالی'; el.outputMeta.textContent = 'منتظر تبدیل';
  diagnostics([]); updateProjectList(); updateCount(); say('فضای کاری پاک شد.');
}
function sample() {
  el.source.value = 'java'; el.target.value = 'kotlin';
  el.input.value = 'public class Hello {\n    public static void main(String[] args) {\n        String message = "Hello, world!";\n        System.out.println(message);\n    }\n}';
  project = null; projectResult = null; el.inputMeta.textContent = 'نمونهٔ Java';
  updateProjectList(); updateCount(); updateBadges(); renderPacks(); say('نمونهٔ Java آماده شد. برای تبدیل ابتدا موتور را دریافت کن.');
}
function bind() {
  el.translate.addEventListener('click', run); el.install.addEventListener('click', install);
  el.browse.addEventListener('click', () => el.file.click()); el.browseFolder.addEventListener('click', () => el.folder.click());
  el.file.addEventListener('change', e => { importFiles(e.target.files); e.target.value = ''; });
  el.folder.addEventListener('change', e => { importFiles(e.target.files); e.target.value = ''; });
  el.clear.addEventListener('click', clear); el.sample.addEventListener('click', sample); el.download.addEventListener('click', downloadResult);
  el.copy.addEventListener('click', async () => { if (!el.output.value) return say('خروجی‌ای برای کپی وجود ندارد.', 'error'); try { await navigator.clipboard.writeText(el.output.value); say('خروجی کپی شد.', 'success'); } catch { el.output.select(); document.execCommand('copy'); say('خروجی کپی شد.', 'success'); } });
  el.input.addEventListener('input', updateCount);
  [el.source, el.target].forEach(s => s.addEventListener('change', () => { updateBadges(); renderPacks(); }));
  el.swap.addEventListener('click', () => { const from = el.source.value === 'auto' ? 'java' : el.source.value; el.source.value = el.target.value; el.target.value = from; updateBadges(); renderPacks(); });
  addEventListener('online', online); addEventListener('offline', online);
}
async function boot() {
  bind(); online(); updateCount();
  try {
    manifest = await loadEngineManifest();
    el.source.replaceChildren(); el.target.replaceChildren();
    Object.entries(manifest.languages).forEach(([id, info]) => {
      const a = document.createElement('option'); a.value = id; a.textContent = info.name; el.source.append(a);
      const b = document.createElement('option'); b.value = id; b.textContent = info.name; el.target.append(b);
    });
    el.source.value = 'auto'; el.target.value = 'kotlin'; updateBadges(); await refreshPacks();
    say(navigator.onLine ? 'آماده. برای استفادهٔ آفلاین، موتور زبان را یک‌بار دریافت کن.' : 'آفلاین هستی؛ موتورهای نصب‌شده قابل استفاده‌اند.');
  } catch (err) { say(err.message || 'بارگذاری فهرست موتورهای زبان ناموفق بود.', 'error'); }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => say('ذخیرهٔ پوستهٔ سایت آفلاین فعال نشد.', 'warning'));
}
boot();