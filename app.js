import { loadEngineManifest, getAllPackStates, installEnginePack, loadInstalledEngine, removeEnginePack } from './engine-manager.js';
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
  sourceBadge: $('sourceBadge'), targetBadge: $('targetBadge'),
  openStore: $('openLanguageStoreButton'), downloadSelected: $('downloadSelectedPackButton'), store: $('languageStoreDialog'), closeStore: $('closeLanguageStoreButton'),
  storeSearch: $('storeSearch'), storeSummary: $('storeSummary'), storeList: $('storeEngineList'), storeNotice: $('storeNotice')
};

let manifest = null;
let states = {};
let loadedEngine = null;
let loadedPackId = '';
let project = null;
let projectResult = null;
const installing = new Set();

function say(message, kind = 'info') {
  el.status.textContent = message;
  el.status.dataset.kind = kind;
}
function bytesLabel(n) {
  if (!Number.isFinite(n)) return 'حجم نامشخص';
  return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
}
function label(id) {
  return manifest?.languages?.[id]?.name || String(id || '').toUpperCase();
}
function updateCount() {
  el.inputCount.textContent = el.input.value.length.toLocaleString('fa-IR') + ' نویسه';
  el.outputCount.textContent = el.output.value.length.toLocaleString('fa-IR') + ' نویسه';
}
function online() {
  el.online.textContent = navigator.onLine ? 'آنلاین' : 'آفلاین';
  el.online.dataset.state = navigator.onLine ? 'online' : 'offline';
  if (manifest) {
    renderPacks();
    if (!el.store.hidden) renderStorePacks();
  }
}
function detect(text) {
  const source = String(text || '');
  const kotlin = /\bfun\s+\w+|\b(val|var)\s+\w+\s*[:=]|\bdata\s+class\b|\bobject\s+\w+|\bwhen\s*\(/.test(source);
  const java = /\bpublic\s+class\b|\bSystem\.out\.(print|println)\s*\(|\bpublic\s+static\s+void\s+main\s*\(|\bnew\s+[A-Z]\w*\s*\(/.test(source);
  if (kotlin && !java) return 'kotlin';
  if (java && !kotlin) return 'java';
  return 'unknown';
}
async function detectLanguage(source) {
  const basic = detect(source);
  if (basic !== 'unknown') return basic;
  const installed = await getAllPackStates(manifest).catch(() => ({}));
  const candidates = new Set();
  for (const pack of manifest.engines) {
    if (!installed[pack.id]?.installed) continue;
    try {
      const engine = await loadInstalledEngine(pack);
      const detected = typeof engine.detect === 'function' ? engine.detect(source) : 'unknown';
      if (pack.languages.includes(detected)) candidates.add(detected);
    } catch {
      // A broken optional pack must not crash language detection for the whole app.
    }
  }
  return candidates.size === 1 ? [...candidates][0] : 'unknown';
}
function findPack(from, to) {
  if (!from || !to || from === to || !manifest) return null;
  return manifest.engines.find(pack => pack.languages.includes(from) && pack.languages.includes(to)) || null;
}
function updateBadges() {
  el.sourceBadge.textContent = el.source.value === 'auto' ? 'تشخیص خودکار' : label(el.source.value);
  el.targetBadge.textContent = label(el.target.value);
}
function currentPairText(pack) {
  return pack.languages.map(label).join(' ↔ ');
}
function renderPacks() {
  if (!manifest) return;
  if (el.engines) el.engines.replaceChildren();
  manifest.engines.forEach(pack => {
    const state = states[pack.id] || {};
    const row = document.createElement('div');
    row.className = 'pack-row';
    const main = document.createElement('div');
    main.className = 'pack-main';
    const name = document.createElement('strong');
    name.textContent = pack.name;
    const meta = document.createElement('span');
    meta.textContent = 'نسخه ' + pack.version + ' · ' + bytesLabel(pack.size) + ' · ' + currentPairText(pack);
    main.append(name, meta);
    const tag = document.createElement('span');
    tag.className = 'pack-badge ' + (state.installed ? 'installed' : 'not-installed');
    tag.textContent = state.installed ? (state.updateAvailable ? 'به‌روزرسانی موجود' : 'نصب‌شده') : 'دریافت‌نشده';
    row.append(main, tag);
    el.engines?.append(row);
  });

  if (el.source.value === 'auto') {
    el.packStatus.textContent = 'مبدأ پس از بررسی کد تشخیص داده می‌شود؛ بستهٔ درست از فهرست زبان‌ها انتخاب خواهد شد.';
    el.packVersion.textContent = 'برای دریافت، مدیریت زبان‌ها را باز کن.';
    if (el.install) el.install.textContent = 'بازکردن مدیریت زبان‌ها';
    return;
  }
  const pack = findPack(el.source.value, el.target.value);
  const state = pack ? states[pack.id] : null;
  if (!pack) {
    el.packStatus.textContent = el.source.value === el.target.value
      ? 'زبان مبدأ و مقصد یکسان‌اند؛ نیازی به موتور تبدیل نیست.'
      : 'برای این جفت‌زبان، موتور قابل دریافت در فهرست فعلی وجود ندارد.';
    el.packVersion.textContent = 'زبان‌های پشتیبانی‌شده را در مدیریت زبان‌ها ببین.';
  } else {
    el.packStatus.textContent = state?.installed
      ? (state.updateAvailable ? 'نسخهٔ نصب‌شده قدیمی است؛ می‌توانی آن را به‌روزرسانی کنی.' : 'موتور نصب است و برای استفادهٔ آفلاین آماده است.')
      : 'برای تبدیل این جفت‌زبان، ابتدا بسته را دریافت کن.';
    el.packVersion.textContent = 'نسخه ' + pack.version + ' · ' + bytesLabel(pack.size);
  }
  el.install.textContent = 'بازکردن مدیریت زبان‌ها';
}
async function refreshPacks() {
  states = await getAllPackStates(manifest).catch(() => ({}));
  renderPacks();
  if (!el.store.hidden) renderStorePacks();
}
function renderStorePacks() {
  if (!manifest || !el.storeList) return;
  const query = (el.storeSearch.value || '').trim().toLocaleLowerCase();
  const filtered = manifest.engines.filter(pack => {
    const text = [pack.name, pack.description, pack.languages.map(label).join(' '), pack.id].join(' ').toLocaleLowerCase();
    return !query || text.includes(query);
  });
  el.storeList.replaceChildren();
  el.storeSummary.textContent = manifest.engines.length.toLocaleString('fa-IR') + ' بستهٔ واقعی در فهرست · ' +
    filtered.length.toLocaleString('fa-IR') + ' مورد نمایش';
  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'store-empty';
    empty.textContent = 'بسته‌ای با این عبارت پیدا نشد. زبان‌های پشتیبانی‌شده فقط وقتی نمایش داده می‌شوند که موتور واقعی آن‌ها به فهرست پروژه اضافه شده باشد.';
    el.storeList.append(empty);
    return;
  }
  filtered.forEach(pack => {
    const state = states[pack.id] || {};
    const card = document.createElement('article');
    card.className = 'store-engine-card';
    const top = document.createElement('div');
    top.className = 'store-card-top';
    const info = document.createElement('div');
    info.className = 'store-card-info';
    const title = document.createElement('h3');
    title.textContent = pack.name;
    const pair = document.createElement('div');
    pair.className = 'store-language-pair';
    pair.textContent = currentPairText(pack);
    const description = document.createElement('p');
    description.textContent = pack.description || 'بستهٔ موتور زبان قابل دریافت.';
    info.append(title, pair, description);
    const tag = document.createElement('span');
    tag.className = 'pack-badge ' + (state.installed ? 'installed' : 'not-installed');
    tag.textContent = state.installed ? (state.updateAvailable ? 'به‌روزرسانی موجود' : 'نصب‌شده') : 'دریافت‌نشده';
    top.append(info, tag);

    const meta = document.createElement('div');
    meta.className = 'store-card-meta';
    const version = document.createElement('span');
    version.textContent = 'نسخه ' + pack.version;
    const size = document.createElement('span');
    size.textContent = bytesLabel(pack.size);
    meta.append(version, size);

    const progress = document.createElement('div');
    progress.className = 'store-card-progress';
    progress.hidden = !installing.has(pack.id);
    const progressTrack = document.createElement('div');
    progressTrack.className = 'progress-track';
    const progressBar = document.createElement('span');
    progressTrack.append(progressBar);
    const progressText = document.createElement('small');
    progressText.textContent = 'آماده‌سازی دریافت…';
    progress.append(progressTrack, progressText);

    const actions = document.createElement('div');
    actions.className = 'store-card-actions';
    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'store-download-button';
    primary.disabled = installing.has(pack.id) || (!navigator.onLine && (!state.installed || state.updateAvailable));
    primary.textContent = installing.has(pack.id) ? 'در حال دریافت…' :
      (state.installed ? (state.updateAvailable ? 'دریافت به‌روزرسانی' : 'دریافت‌شده ✓') : 'دانلود بسته');
    if (!state.installed || state.updateAvailable) {
      primary.addEventListener('click', () => installPack(pack, progress, progressBar, progressText));
    } else {
      primary.disabled = true;
    }
    actions.append(primary);

    if (state.installed) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'store-remove-button';
      remove.textContent = 'حذف از دستگاه';
      remove.disabled = installing.has(pack.id);
      remove.addEventListener('click', () => uninstallPack(pack));
      actions.append(remove);
    }
    card.append(top, meta, progress, actions);
    el.storeList.append(card);
  });
}
async function openStore() {
  el.store.hidden = !el.store.hidden;
  if (!el.store.hidden) { renderStorePacks(); el.storeSearch.focus(); }
}
async function installPack(pack, progress, progressBar, progressText) {
  if (installing.has(pack.id)) return;
  if (!navigator.onLine) {
    say('برای دریافت اولیه یا به‌روزرسانی موتور باید اینترنت وصل باشد.', 'error');
    return;
  }
  installing.add(pack.id);
  if (progress) progress.hidden = false;
  if (progressText) progressText.textContent = 'شروع دریافت…';
  try {
    await installEnginePack(pack, p => {
      if (p.percent !== null) {
        const percent = Math.max(0, Math.min(100, p.percent));
        if (progressBar?.isConnected) progressBar.style.width = percent + '%';
        if (progressText?.isConnected) progressText.textContent =
          percent.toLocaleString('fa-IR') + '٪ · ' + bytesLabel(p.received) + ' از ' + bytesLabel(p.total);
    }});
    loadedEngine = null;
    loadedPackId = '';
    await refreshPacks();
    say('بستهٔ ' + pack.name + ' دریافت شد و در حافظهٔ همین مرورگر ذخیره شد. دفعات بعد آفلاین هم قابل استفاده است.', 'success');
  } catch (error) {
    say(error?.message || 'دریافت بسته ناموفق بود.', 'error');
  } finally {
    installing.delete(pack.id);
    await refreshPacks();
  }
}
async function uninstallPack(pack) {
  if (installing.has(pack.id)) return;
  try {
    await removeEnginePack(pack);
    if (loadedPackId === pack.id) { loadedEngine = null; loadedPackId = ''; }
    await refreshPacks();
    say('بسته از حافظهٔ این مرورگر حذف شد.', 'success');
  } catch (error) {
    say(error?.message || 'حذف بسته ناموفق بود.', 'error');
  }
}
async function getEngine(from, to) {
  const pack = findPack(from, to);
  if (!pack) throw new Error('برای تبدیل ' + label(from) + ' به ' + label(to) + ' هنوز موتور قابل دریافت منتشر نشده است.');
  const packState = (await getAllPackStates({ engines: [pack] }).catch(() => ({})))[pack.id];
  if (!packState?.installed) {
    throw new Error('موتور ' + currentPairText(pack) + ' هنوز دانلود نشده است. دکمهٔ «مدیریت زبان‌ها» را بزن و بسته را دریافت کن.');
  }
  if (!loadedEngine || loadedPackId !== pack.id) {
    loadedEngine = await loadInstalledEngine(pack);
    loadedPackId = pack.id;
  }
  return { engine: loadedEngine, pack, updateAvailable: !!packState.updateAvailable };
}
function diagnostics(items) {
  el.diagnostics.hidden = !items.length;
  el.diagnosticsList.replaceChildren();
  items.slice(0, 100).forEach(item => {
    const li = document.createElement('li');
    li.className = 'diagnostic ' + (item.severity || 'warning');
    const code = document.createElement('strong');
    code.textContent = item.code || 'NOTE';
    const text = document.createElement('span');
    text.textContent = (item.line ? 'خط ' + item.line + ': ' : '') + (item.message || 'موردی برای بازبینی وجود دارد.');
    li.append(code, text);
    el.diagnosticsList.append(li);
  });
}
function extFor(lang) {
  return manifest.languages[lang]?.extension || '.txt';
}
function languageForExtension(extension) {
  const wanted = (String(extension || '').startsWith('.') ? String(extension) : '.' + String(extension || '')).toLowerCase();
  for (const [id, info] of Object.entries(manifest.languages)) {
    const supported = [info.extension, ...(Array.isArray(info.extensions) ? info.extensions : [])]
      .filter(Boolean).map(item => item.toLowerCase());
    if (supported.includes(wanted)) return id;
  }
  return null;
}
function updateProjectList() {
  el.projectFiles.replaceChildren();
  el.projectFiles.hidden = !project;
  if (!project) {
    el.projectName.textContent = 'بدون پروژه';
    return;
  }
  el.projectName.textContent = project.length.toLocaleString('fa-IR') + ' فایل انتخاب‌شده';
  project.slice(0, 25).forEach(file => {
    const li = document.createElement('li');
    li.textContent = file.path;
    el.projectFiles.append(li);
  });
  if (project.length > 25) {
    const li = document.createElement('li');
    li.textContent = 'و ' + (project.length - 25).toLocaleString('fa-IR') + ' فایل دیگر…';
    el.projectFiles.append(li);
  }
}
async function importFiles(list) {
  const files = Array.from(list || []);
  if (!files.length) return;
  try {
    if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
      project = await readZip(files[0]);
    } else if (files.length > 1 || files.some(file => file.webkitRelativePath)) {
      if (files.length > 250) throw new Error('حداکثر ۲۵۰ فایل برای هر پروژه مجاز است.');
      let total = 0;
      const nextProject = [];
      for (const file of files) {
        total += file.size;
        if (file.size > 8 * 1048576 || total > 24 * 1048576) {
          throw new Error('حداکثر اندازهٔ هر فایل ۸ مگابایت و مجموع پروژه ۲۴ مگابایت است.');
        }
        nextProject.push({
          path: file.webkitRelativePath || file.name,
          bytes: new Uint8Array(await file.arrayBuffer())
        });
      }
      project = nextProject;
    } else {
      const file = files[0];
      if (file.size > 8 * 1048576) throw new Error('حداکثر اندازهٔ فایل ۸ مگابایت است.');
      const extension = file.name.toLowerCase().split('.').pop();
      const language = languageForExtension(extension);
      if (language || extension === 'txt') {
        el.input.value = await file.text();
        project = null;
        projectResult = null;
        el.inputMeta.textContent = file.name;
        el.source.value = language || 'auto';
      } else {
        project = [{ path: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }];
      }
    }
    projectResult = null;
    el.output.value = '';
    updateProjectList();
    updateBadges();
    updateCount();
    say('فایل‌ها آماده‌اند. زبان مقصد را انتخاب کن و تبدیل را اجرا کن.', 'success');
  } catch (error) {
    project = null;
    projectResult = null;
    updateProjectList();
    say(error?.message || 'خواندن فایل ناموفق بود.', 'error');
  }
}
async function translateOne(source, from, to, filename) {
  if (from === to) {
    return {
      code: source,
      diagnostics: [{ code: 'SAME_LANGUAGE', message: 'زبان مبدأ و مقصد یکسان است؛ محتوا بدون تغییر نگه داشته شد.', severity: 'info' }],
      engineVersion: '—'
    };
  }
  const { engine, pack, updateAvailable } = await getEngine(from, to);
  const result = engine.translate({ source, from, to, filename: filename || '' });
  if (!result || typeof result.code !== 'string' || !Array.isArray(result.diagnostics)) {
    throw new Error('پاسخ موتور با ساختار استاندارد سازگار نیست؛ هیچ خروجی‌ای پذیرفته نشد.');
  }
  if (result.diagnostics.some(item => item.severity === 'error')) {
    throw new Error(result.diagnostics.filter(item => item.severity === 'error').map(item => item.message).join(' '));
  }
  return { ...result, engineVersion: result.engineVersion || pack.version, updateAvailable };
}
function showTranslationResult(result, from, to) {
  el.output.value = result.code;
  el.outputMeta.textContent = label(from) + ' → ' + label(to) + ' · موتور ' + (result.engineVersion || '—');
  diagnostics(result.diagnostics || []);
  const hasWarnings = (result.diagnostics || []).some(item => item.severity === 'warning' || item.code === 'PARTIAL_TRANSLATION');
  if (hasWarnings) say('تبدیل اولیه انجام شد؛ موارد گزارش‌شده را بررسی و خروجی را با ابزار رسمی زبان مقصد کامپایل/آزمایش کن.', 'warning');
  else say('تبدیل انجام شد. برای اطمینان، خروجی را با ابزار رسمی زبان مقصد بررسی کن.', 'success');
  if (result.updateAvailable) say('تبدیل با نسخهٔ نصب‌شده انجام شد؛ به‌روزرسانی جدید موتور در مدیریت زبان‌ها موجود است.', 'warning');
}
async function runSingle() {
  const source = el.input.value;
  if (!source.trim()) throw new Error('ابتدا کد را وارد کن یا یک فایل انتخاب کن.');
  const from = el.source.value === 'auto' ? await detectLanguage(source) : el.source.value;
  if (from === 'unknown') throw new Error('تشخیص خودکار فقط Java و Kotlin را می‌شناسد. زبان مبدأ را دستی انتخاب کن یا بستهٔ موتور آن زبان را به پروژه اضافه کن.');
  if (!manifest.languages[from] || !manifest.languages[el.target.value]) throw new Error('زبان انتخاب‌شده در فهرست معتبر نیست.');
  const result = await translateOne(source, from, el.target.value);
  showTranslationResult(result, from, el.target.value);
  projectResult = null;
}
async function runProject() {
  const outputFiles = [];
  const notes = [];
  let converted = 0;
  let firstOutput = '';
  for (const file of project) {
    const path = file.path;
    const extension = path.toLowerCase().split('.').pop();
    const from = languageForExtension(extension);
    if (!from) {
      outputFiles.push(file);
      continue;
    }
    if (el.source.value !== 'auto' && el.source.value !== from) {
      notes.push({ code: 'SOURCE_MISMATCH', message: path + ': با زبان مبدأ انتخابی هم‌خوان نیست؛ فایل بدون تغییر حفظ شد.', severity: 'warning' });
      outputFiles.push(file);
      continue;
    }
    if (from === el.target.value) {
      outputFiles.push(file);
      continue;
    }
    try {
      const result = await translateOne(textFromBytes(file.bytes), from, el.target.value, path);
      result.diagnostics.forEach(item => notes.push({ ...item, message: path + ' — ' + item.message }));
      if (result.diagnostics.some(item => item.severity === 'error')) {
        outputFiles.push(file);
        notes.push({ code: 'FILE_KEPT_ORIGINAL', message: path + ': به‌دلیل خطای موتور، نسخهٔ اصلی حفظ شد.', severity: 'error' });
        continue;
      }
      const nextPath = path.replace(/\.(java|kt|kts)$/i, extFor(el.target.value));
      outputFiles.push({ path: nextPath, bytes: bytesFromText(result.code) });
      converted++;
      if (!firstOutput) firstOutput = result.code;
    } catch (error) {
      outputFiles.push(file);
      notes.push({ code: 'FILE_CONVERSION_FAILED', message: path + ': ' + (error?.message || 'تبدیل ناموفق بود.') + ' فایل اصلی حفظ شد.', severity: 'error' });
    }
  }
  projectResult = outputFiles;
  el.output.value = firstOutput;
  el.outputMeta.textContent = converted.toLocaleString('fa-IR') + ' فایل تبدیل‌شده · ' + outputFiles.length.toLocaleString('fa-IR') + ' فایل در ZIP';
  diagnostics(notes);
  if (converted > 0) say('پردازش پروژه تمام شد. فایل‌های غیرکدی و فایل‌های ناموفق بدون حذف حفظ شدند؛ گزارش را بررسی کن.', notes.some(item => item.severity === 'error' || item.severity === 'warning' || item.code === 'PARTIAL_TRANSLATION') ? 'warning' : 'success');
  else if (notes.length) say('هیچ فایل کدی تبدیل نشد؛ فایل‌های انتخابی در ZIP حفظ شدند. گزارش را بررسی کن.', 'warning');
  else say('پروژه آماده است؛ فایل‌های غیرکدی بدون تغییر در خروجی حفظ شدند.', 'success');
}
async function run() {
  if (el.translate.disabled) return;
  el.translate.disabled = true;
  try {
    if (project) await runProject();
    else await runSingle();
  } catch (error) {
    say(error?.message || 'خطا در تبدیل. ورودی و وضعیت موتور را بررسی کن.', 'error');
  } finally {
    el.translate.disabled = false;
    updateCount();
  }
}
async function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function downloadResult() {
  if (projectResult) return download(createZip(projectResult), 'translated-project.zip');
  if (!el.output.value.trim()) return say('خروجی‌ای برای دانلود وجود ندارد.', 'error');
  download(new Blob([el.output.value], { type: 'text/plain;charset=utf-8' }), 'translated' + extFor(el.target.value));
}
function clear() {
  el.input.value = '';
  el.output.value = '';
  project = null;
  projectResult = null;
  el.inputMeta.textContent = 'ورودی خالی';
  el.outputMeta.textContent = 'منتظر تبدیل';
  diagnostics([]);
  updateProjectList();
  updateCount();
  say('فضای کاری پاک شد.');
}
function sample() {
  el.source.value = 'java';
  el.target.value = 'kotlin';
  el.input.value = 'public class Hello {\n    public static void main(String[] args) {\n        String message = "Hello, world!";\n        System.out.println(message);\n    }\n}';
  project = null;
  projectResult = null;
  el.inputMeta.textContent = 'نمونهٔ Java';
  updateProjectList();
  updateCount();
  updateBadges();
  renderPacks();
  say('نمونهٔ Java آماده شد. ابتدا موتور Java ↔ Kotlin را از مدیریت زبان‌ها دریافت کن.');
}
function bind() {
  el.translate.addEventListener('click', run);
  el.install?.addEventListener('click', openStore);
  el.openStore.addEventListener('click', openStore);
  el.closeStore.addEventListener('click', () => { el.store.hidden = true; });
  el.downloadSelected.addEventListener('click', () => {
    const from = el.source.value === 'auto' ? detect(el.input.value) : el.source.value;
    const pack = findPack(from, el.target.value);
    if (!pack) { say('برای این جفت‌زبان هنوز بستهٔ موتور منتشر نشده است. فهرست بسته‌ها را باز کن.', 'warning'); el.store.hidden = false; renderStorePacks(); return; }
    const state = states[pack.id] || {};
    if (state.installed && !state.updateAvailable) { say('این بسته از قبل نصب است و آمادهٔ استفادهٔ آفلاین است.', 'success'); return; }
    installPack(pack, null, null, null);
  });
  el.storeSearch.addEventListener('input', renderStorePacks);
  el.browse.addEventListener('click', () => el.file.click());
  el.browseFolder.addEventListener('click', () => el.folder.click());
  el.file.addEventListener('change', event => { importFiles(event.target.files); event.target.value = ''; });
  el.folder.addEventListener('change', event => { importFiles(event.target.files); event.target.value = ''; });
  el.clear.addEventListener('click', clear);
  el.sample.addEventListener('click', sample);
  el.download.addEventListener('click', downloadResult);
  el.copy.addEventListener('click', async () => {
    if (!el.output.value) return say('خروجی‌ای برای کپی وجود ندارد.', 'error');
    try {
      await navigator.clipboard.writeText(el.output.value);
      say('خروجی کپی شد.', 'success');
    } catch {
      el.output.select();
      const copied = document.execCommand('copy');
      say(copied ? 'خروجی کپی شد.' : 'کپی خودکار در این مرورگر پشتیبانی نمی‌شود؛ متن را دستی انتخاب کن.', copied ? 'success' : 'warning');
    }
  });
  el.input.addEventListener('input', () => {
    if (project) {
      project = null;
      projectResult = null;
      updateProjectList();
    }
    updateCount();
  });
  [el.source, el.target].forEach(select => select.addEventListener('change', () => {
    updateBadges();
    renderPacks();
  }));
  el.swap.addEventListener('click', () => {
    const from = el.source.value === 'auto' ? detect(el.input.value) : el.source.value;
    if (from === 'unknown') return say('برای جابجایی زبان‌ها ابتدا زبان مبدأ را مشخص کن.', 'warning');
    el.source.value = el.target.value;
    el.target.value = from;
    updateBadges();
    renderPacks();
  });
  addEventListener('online', online);
  addEventListener('offline', online);
}
async function boot() {
  bind();
  online();
  updateCount();
  try {
    manifest = await loadEngineManifest();
    if (!manifest.languages || !Array.isArray(manifest.engines)) throw new Error('فهرست موتورهای زبان کامل نیست.');
    el.source.replaceChildren();
    el.target.replaceChildren();
    const autoOption = document.createElement('option');
    autoOption.value = 'auto';
    autoOption.textContent = 'تشخیص خودکار';
    el.source.append(autoOption);
    Object.entries(manifest.languages).forEach(([id, info]) => {
      const sourceOption = document.createElement('option');
      sourceOption.value = id;
      sourceOption.textContent = info.name || id;
      el.source.append(sourceOption);
      const targetOption = document.createElement('option');
      targetOption.value = id;
      targetOption.textContent = info.name || id;
      el.target.append(targetOption);
    });
    el.source.value = 'auto';
    el.target.value = 'kotlin';
    updateBadges();
    await refreshPacks();
    say(navigator.onLine
      ? 'آماده. برای استفادهٔ آفلاین، بستهٔ زبان را از مدیریت زبان‌ها دریافت کن.'
      : 'آفلاین هستی؛ بسته‌هایی که قبلاً دریافت کرده‌ای قابل استفاده‌اند.');
  } catch (error) {
    say(error?.message || 'بارگذاری فهرست موتورهای زبان ناموفق بود.', 'error');
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() =>
      say('ذخیرهٔ پوستهٔ سایت برای استفادهٔ آفلاین فعال نشد.', 'warning'));
  }
}
boot();
