/**
 * One-click flasher UI. Talks to the local Node server (/api/flash/*), which
 * installs arduino-cli + the selected board core + TFT_eSPI, generates
 * config.h, compiles and uploads over USB.
 */

const $ = (sel, root = document) => root.querySelector(sel);

const TOOL_LABELS = { cli: 'arduino-cli', core: 'ESP32 core', lib: 'TFT_eSPI', gfx: 'GFX Library for Arduino' };
const TOOL_URL_FALLBACK = {
  cli: 'https://github.com/arduino/arduino-cli/releases/latest',
  core: 'https://github.com/esp8266/Arduino/releases/latest',
  lib: 'https://github.com/Bodmer/TFT_eSPI/archive/refs/heads/master.zip',
  gfx: 'https://github.com/moononournation/Arduino_GFX/archive/refs/tags/v1.7.0.zip',
};

const STORAGE_KEYS = {
  module: 'cyberprism.flash.module',
  psram: 'cyberprism.flash.psram',
  memory: 'cyberprism.flash.memory',
  driver: 'cyberprism.flash.driver',
  resolution: 'cyberprism.flash.resolution',
  spi: 'cyberprism.flash.spi',
  scenes: 'cyberprism.flash.scenes',
  mirrorCn: 'cyberprism.flash.mirrorCn',
  serialDriver: 'cyberprism.flash.serialDriver',
  resolutions: 'cyberprism.flash.resolutions',
  coreVersion: 'cyberprism.flash.coreVersion',
  defaultsVersion: 'cyberprism.flash.defaultsVersion',
  wifiSsid: 'cyberprism.flash.wifiSsid',
  wifiPassword: 'cyberprism.flash.wifiPassword',
};

const FALLBACK_MODULE = {
  id: 'esp8266',
  label: 'ESP8266',
  chip: 'ESP8266',
  pins: { mosi: 13, sclk: 14, cs: 15, dc: 0, rst: 4 },
  pinRules: { max: 16, reserved: [[6, 11]], note: 'GPIO6–11（Flash 专用）' },
  pinsNote: 'SCLK D5 / MOSI D7 / CS D8 / DC D3 / RST D2',
  coreName: 'ESP8266 core',
  coreVersion: '3.1.2',
  minCore: '',
  note: '',
  psramOptions: [{ id: 'none', label: '该系列不支持 PSRAM', fqbn: '', disabled: true }],
  defaultPsram: 'none',
};
const FALLBACK_SERIAL_DRIVERS = [
  { id: 'ch340', name: 'CH340 / CH341（WCH）', page: 'https://www.wch-ic.com/downloads/ch341ser_zip.html', installable: true },
  { id: 'ch343', name: 'CH343 / CH9102（WCH）', page: 'https://www.wch-ic.com/downloads/CH343SER_ZIP.html', installable: false },
  { id: 'cp210x', name: 'CP210x（Silicon Labs）', page: 'https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers', installable: true },
  { id: 'ftdi', name: 'FT232 / FTDI', page: 'https://ftdichip.com/drivers/vcp-drivers/', installable: false },
  { id: 'pl2303', name: 'PL2303（Prolific）', page: 'https://www.prolific.com.tw/US/ShowProduct.aspx?p_id=225&pcid=41', installable: false },
];
const FALLBACK_DRIVERS = [
  { id: 'st7796', name: 'ST7796' },
  { id: 'ili9341', name: 'ILI9341' },
  { id: 'st7789', name: 'ST7789' },
  { id: 'st7735', name: 'ST7735' },
  { id: 'ili9488', name: 'ILI9488' },
  { id: 'gc9a01', name: 'GC9A01' },
];
const FALLBACK_RESOLUTIONS = [
  { id: '320x320', label: '320×320（1.54″ IPS）', width: 320, height: 320 },
  { id: '320x480', label: '320×480（3.5″ / 4.0″）', width: 320, height: 480 },
];

function readStore(key, fallback = '') {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function readResolutions() {
  try {
    return JSON.parse(readStore(STORAGE_KEYS.resolutions, '{}') || '{}');
  } catch {
    return {};
  }
}

/** 旧版开发板 / 模组 id → 新的模组系列 id */
function legacySeriesId(id) {
  const key = String(id || '').trim().toLowerCase();
  if (!key) return '';
  if (key.startsWith('nodemcu') || key.startsWith('esp8266')) return 'esp8266';
  if (key.startsWith('esp32s31')) return 'esp32s31';
  if (key.startsWith('esp32s3')) return 'esp32s3';
  if (key.startsWith('esp32s2')) return 'esp32s2';
  if (key.startsWith('esp32c6')) return 'esp32c6';
  if (key.startsWith('esp32c61')) return 'esp32c61';
  if (key.startsWith('esp32c5')) return 'esp32c5';
  if (key.startsWith('esp32c3') || key.startsWith('esp8685')) return 'esp32c3';
  if (key.startsWith('esp32c2') || key.startsWith('esp8684')) return 'esp32c2';
  if (key.startsWith('esp32e')) return 'esp32e22';
  if (key.startsWith('esp32h4')) return 'esp32h4';
  if (key.startsWith('esp32h21')) return 'esp32h21';
  if (key.startsWith('esp32h2')) return 'esp32h2';
  if (key.startsWith('esp32')) return 'esp32';
  return '';
}

/** 旧版模组 id → 内存配置提示 */
function legacyPsramHint(id) {
  const key = String(id || '').toLowerCase();
  if (!key) return '';
  if (/n32r8|n16r8|wroom-2|opi/.test(key)) return 'opi';
  if (/n8r2|qspi/.test(key)) return 'qspi';
  if (/wrover|psram|enabled/.test(key)) return 'enabled';
  if (/n4|n8|n16|plain|default/.test(key)) return 'none';
  return '';
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function versionCompare(a, b) {
  const clean = (value) => String(value || '')
    .replace(/-cn$/i, '')
    .replace(/-.*$/, '')
    .split('.')
    .map((x) => parseInt(x, 10) || 0);
  const A = clean(a);
  const B = clean(b);
  for (let i = 0; i < Math.max(A.length, B.length); i++) {
    const d = (A[i] || 0) - (B[i] || 0);
    if (d) return d;
  }
  return 0;
}

function allModules() {
  return (state.meta?.modules || []).flatMap((group) => group.items || []);
}

function moduleInfo(id) {
  const key = id || currentModule();
  return allModules().find((m) => m.id === key) || allModules()[0] || FALLBACK_MODULE;
}

function currentModule() {
  return $('#flashModule')?.value
    || state.meta?.defaults?.module
    || allModules()[0]?.id
    || FALLBACK_MODULE.id;
}

/* 旧命名兼容 */
function currentBoard() {
  return currentModule();
}

function boardLabel(id) {
  return moduleInfo(id).label || moduleInfo(id).id;
}

function modulePins() {
  return moduleInfo().pins || FALLBACK_MODULE.pins;
}

function boardPins() {
  return modulePins();
}

function pinRules() {
  return moduleInfo().pinRules || FALLBACK_MODULE.pinRules;
}

function pinReserved(pin) {
  return (moduleInfo().pinRules?.reserved || []).some(([lo, hi]) => pin >= lo && pin <= hi);
}

function isEsp32() {
  return moduleInfo().chip !== 'ESP8266';
}

function currentMirrorCn() {
  return Boolean($('#flashMirrorCn')?.checked);
}

function syncAmoledUi() {
  const isAmoled = currentDriver() === 'co5300';
  const isWaveshare = currentModule() === 'waveshare_amoled216';
  const note = $('#flashAmoledNote');
  if (note) {
    // Waveshare 板卡不再显示长文案；H0216 仍保留接线提示。
    note.hidden = !isAmoled || isWaveshare;
    if (isAmoled && !isWaveshare) {
      note.textContent = 'CO5300 2.16″ AMOLED 固定 480×480 QSPI，需要 ESP32-S3 + PSRAM。默认 H0216 接线：SCLK 12 / D0 11 / D1 13 / D2 14 / D3 21 / CS 10 / RST 9。';
    }
  }
  const resolution = $('#flashResolution');
  if (resolution) {
    resolution.disabled = Boolean(state.busy) || isAmoled;
    if (isAmoled) resolution.value = '480x480';
  }
  const pinPreset = $('#flashPinPreset');
  if (pinPreset) pinPreset.disabled = Boolean(state.busy) || isAmoled;
  ['#flashPinMosi', '#flashPinSclk', '#flashPinCs', '#flashPinDc', '#flashPinRst', '#flashNoRst'].forEach((selector) => {
    const field = $(selector);
    if (field) field.disabled = Boolean(state.busy) || isAmoled;
  });
}

function currentCoreVersion() {
  if (!isEsp32()) return '';
  return $('#flashCoreVersion')?.value || moduleInfo().coreVersion || '2.0.17';
}

function updateCoreVersionVisibility() {
  const field = $('#flashCoreVersionField');
  if (field) field.hidden = !isEsp32();
  const mirrorRow = $('#flashMirrorRow');
  if (mirrorRow) mirrorRow.hidden = !isEsp32();
}

function currentDriver() {
  return $('#flashDriver')?.value || state.meta?.drivers?.[0]?.id || FALLBACK_DRIVERS[0].id;
}

function driverInfo(id) {
  const key = id || currentDriver();
  const drivers = state.meta?.drivers || FALLBACK_DRIVERS;
  return drivers.find((d) => d.id === key) || drivers[0] || FALLBACK_DRIVERS[0];
}

function resolutionList() {
  return state.meta?.resolutions || FALLBACK_RESOLUTIONS;
}

function currentResolution() {
  return $('#flashResolution')?.value || state.meta?.defaults?.resolution || resolutionList()[0].id;
}

function resolutionInfo() {
  const list = resolutionList();
  return list.find((r) => r.id === currentResolution()) || list[0];
}

function psramSupported() {
  return (moduleInfo().psramOptions || []).some((option) => !option.disabled && option.id !== 'none');
}

function psramOnOption() {
  const list = (moduleInfo().psramOptions || []).filter((option) => !option.disabled && option.id !== 'none');
  return list.find((option) => option.id === 'opi')
    || list.find((option) => option.id === 'enabled')
    || list[0]
    || null;
}

function currentPsram() {
  const box = $('#flashPsram');
  if (!box || box.disabled || !box.checked) return 'none';
  return psramOnOption()?.id || 'none';
}

function sceneCatalog() {
  return state.meta?.scenes || [];
}

function readSceneSelection() {
  try {
    const value = JSON.parse(readStore(STORAGE_KEYS.scenes, '[]') || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function selectedScenes() {
  return Array.from(document.querySelectorAll('#flashSceneList input:checked')).map((input) => input.value);
}

function updateSceneSummary() {
  const el = $('#flashSceneSummary');
  if (!el) return;
  const total = sceneCatalog().length;
  if (!total) {
    el.textContent = '暂无场景';
    return;
  }
  const chosen = selectedScenes().length;
  const base = chosen === total ? `全部 ${total} 个` : `已选 ${chosen} / ${total}`;
  const query = String($('#flashSceneSearch')?.value || '').trim();
  if (!query) {
    el.textContent = base;
    return;
  }
  const matched = document.querySelectorAll('#flashSceneList .flash-scene-item:not([hidden])').length;
  el.textContent = `${base} · 匹配 ${matched}`;
}

function filterSceneList() {
  const query = String($('#flashSceneSearch')?.value || '').trim().toLowerCase();
  let matched = 0;
  document.querySelectorAll('#flashSceneList .flash-scene-item').forEach((item) => {
    const hit = !query || String(item.dataset.search || '').includes(query);
    item.hidden = !hit;
    if (hit) matched++;
  });
  const empty = $('#flashSceneEmpty');
  if (empty) empty.hidden = matched !== 0;
  updateSceneSummary();
}

function persistScenes() {
  writeStore(STORAGE_KEYS.scenes, JSON.stringify(selectedScenes()));
}

function populateSceneList(stored) {
  const list = $('#flashSceneList');
  if (!list) return;
  const scenes = sceneCatalog();
  list.innerHTML = '';
  const all = scenes.map((scene) => scene.id);
  const wanted = new Set(Array.isArray(stored) ? stored : readSceneSelection());
  const chosen = all.filter((id) => wanted.has(id));
  const keep = chosen.length ? chosen : all;
  for (const scene of scenes) {
    const label = document.createElement('label');
    label.className = 'flash-scene-item';
    label.dataset.search = `${scene.label} ${scene.sceneId || ''} ${scene.category || ''} ${(scene.tags || []).join(' ')}`.toLowerCase();
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = scene.id;
    input.checked = keep.includes(scene.id);
    const name = document.createElement('span');
    name.textContent = scene.label;
    label.append(input, name);
    list.appendChild(label);
  }
  filterSceneList();
}

function setAllScenes(checked) {
  // 有搜索词时，「全选匹配」只选当前搜索结果；「清空」始终清空全部
  document.querySelectorAll('#flashSceneList .flash-scene-item').forEach((item) => {
    const input = item.querySelector('input');
    if (!input) return;
    input.checked = checked ? !item.hidden : false;
  });
  persistScenes();
  updateSceneSummary();
}

function fillSelect(select, groups) {
  if (!select) return;
  select.innerHTML = '';
  for (const group of groups) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = group.label;
    for (const item of group.items) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      if (item.disabled) option.disabled = true;
      optgroup.appendChild(option);
    }
    select.appendChild(optgroup);
  }
}

function populateModuleSelect(selected) {
  const groups = (state.meta?.modules || []).map((group) => ({
    label: group.label,
    items: group.items.map((m) => ({ value: m.id, label: m.label })),
  }));
  fillSelect($('#flashModule'), groups);
  if (!groups.length) return;
  const select = $('#flashModule');
  const exists = allModules().some((m) => m.id === selected);
  select.value = exists ? selected : groups[0].items[0].value;
}

function populateDriverSelect(selected) {
  const drivers = state.meta?.drivers || FALLBACK_DRIVERS;
  fillSelect($('#flashDriver'), [{ label: '显示驱动', items: drivers.map((d) => ({ value: d.id, label: d.name })) }]);
  const select = $('#flashDriver');
  const exists = drivers.some((d) => d.id === selected);
  select.value = exists ? selected : drivers[0].id;
}

function populateResolutionSelect(selected) {
  const list = resolutionList();
  fillSelect($('#flashResolution'), [
    { label: '分辨率', items: list.map((r) => ({ value: r.id, label: r.label })) },
  ]);
  const select = $('#flashResolution');
  if (!select) return;
  const exists = list.some((r) => r.id === selected);
  select.value = exists ? selected : list[0].id;
}

function syncPsramSwitch(value) {
  const box = $('#flashPsram');
  if (!box) return;
  const wantsOn = value === true
    || (typeof value === 'string' && value !== '' && value !== 'none' && value !== 'off' && value !== '0');
  box.checked = wantsOn && psramSupported();
  refreshPsramState();
}

function refreshPsramState() {
  const box = $('#flashPsram');
  const label = $('#flashPsramLabel');
  if (!box) return;
  const supported = psramSupported();
  if (!supported) {
    box.checked = false;
    box.disabled = true;
  } else {
    box.disabled = Boolean(state.busy);
  }
  if (label) label.textContent = supported ? 'PSRAM（S3 帧缓冲加速）' : 'PSRAM（该系列不支持）';
}

function moduleHintText() {
  const meta = moduleInfo();
  const parts = [];
  if (meta.note) parts.push(meta.note);
  if (meta.minCore) parts.push(`需要 ${meta.coreName || 'ESP32 core'} ≥ ${meta.minCore}`);
  if (meta.pinsNote) parts.push(`默认接线：${meta.pinsNote}`);
  return parts.join(' · ');
}

function refreshModuleHint() {
  const el = $('#flashModuleHint');
  if (!el) return;
  const text = moduleHintText();
  el.textContent = text;
  el.hidden = !text;
}

/* 切换模组时立即更新工具链里“核心”一行的文案，不等状态接口返回 */
function applyCoreRowLabel() {
  const meta = moduleInfo();
  TOOL_LABELS.core = meta.coreName || '开发板核心';
  const row = document.querySelector('.tool-row[data-tool="core"]');
  if (!row) return;
  const title = row.querySelector('.tool-copy b');
  const subtitle = row.querySelector('.tool-subtitle');
  const version = row.querySelector('em');
  if (title) title.textContent = TOOL_LABELS.core;
  if (subtitle) subtitle.textContent = `${meta.chip || 'ESP32'} 模组支持${currentMirrorCn() ? ' · 国内镜像' : ''}`;
  if (version) version.textContent = '…';
}

function ensureCoreVersionForModule() {
  if (!isEsp32()) return;
  const field = $('#flashCoreVersion');
  if (!field) return;
  const required = moduleInfo().minCore;
  if (!required) return;
  const values = Array.from(field.options).map((option) => option.value);
  if (!values.includes(required)) return;
  if (!field.value || versionCompare(field.value, required) < 0) {
    const recommended = moduleInfo().coreVersion;
    field.value = values.includes(recommended) ? recommended : required;
  }
}

function updateGfxRow() {
  const row = document.querySelector('.tool-row[data-tool="gfx"]');
  if (!row) return;
  row.hidden = currentModule() !== 'waveshare_amoled216';
}

function syncModuleUi({ applyPins = true, applyPsram = false } = {}) {
  if (applyPsram) syncPsramSwitch(readStore(STORAGE_KEYS.psram) || moduleInfo().defaultPsram || '');
  updateCoreVersionVisibility();
  ensureCoreVersionForModule();
  updateGfxRow();
  applyCoreRowLabel();
  refreshModuleHint();
  if (applyPins) applyPinPreset('board', boardPins());
}

async function loadMeta() {
  if (state.meta) return state.meta;
  if (!state.metaPromise) {
    state.metaPromise = api('/api/flash/meta')
      .then((meta) => {
        state.meta = meta;
        // 模组 / 驱动列表先渲染出来，不等耗时的工具链探测
        if (!state.defaultsFilled) {
          fillDefaults(meta.defaults);
          state.defaultsFilled = true;
        }
        return meta;
      })
      .catch((err) => {
        state.metaPromise = null;
        throw err;
      });
  }
  return state.metaPromise;
}

async function refreshMeta() {
  const meta = await api('/api/flash/meta');
  state.meta = meta;
  state.metaPromise = Promise.resolve(meta);
  populateSerialDriverSelect($('#driverTypeSelect')?.value || readStore(STORAGE_KEYS.serialDriver));
  if (!state.defaultsFilled) {
    fillDefaults(meta.defaults);
    state.defaultsFilled = true;
  } else {
    // 场景库可能在页面打开期间新增/改名，重新拉取后刷新列表
    populateSceneList(readSceneSelection());
  }
  return meta;
}

const state = {
  toast: () => {},
  status: null,
  meta: null,
  metaPromise: null,
  drivers: null,
  ports: [],
  jobId: null,
  timer: null,
  busy: false,
  defaultsFilled: false,
  logText: '',
  pollFails: 0,
};

async function api(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = { ok: false, error: `HTTP ${res.status}` };
  }
  if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function setLog(text) {
  const pre = $('#flashLog');
  if (!pre) return;
  pre.textContent = text;
  pre.scrollTop = pre.scrollHeight;
  state.logText = text;
}

function renderJobLog(lines) {
  const text = lines && lines.length ? lines.join('\n') : '等待输出…';
  if (text === state.logText) return;
  setLog(text);
}

function setJobStatus(text, tone = '') {
  const el = $('#flashJobStatus');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('is-online', tone === 'done');
}

function setProgress(mode) {
  const bar = $('#flashProgress')?.parentElement;
  if (!bar) return;
  bar.classList.toggle('is-running', mode === 'running');
  bar.classList.toggle('is-done', mode === 'done');
  bar.classList.toggle('is-error', mode === 'error');
}

function updateButtons() {
  const ready = Boolean(state.status?.toolsReady);
  const start = $('#flashStart');
  const compile = $('#flashCompileOnly');
  const install = $('#flashInstall');
  const close = $('#flashClose');
  if (start) {
    start.disabled = state.busy || !ready;
    start.textContent = state.busy ? '任务进行中…' : '一键编译并烧录';
  }
  if (compile) compile.disabled = state.busy || !ready;
  if (install) install.disabled = state.busy;
  if (close) close.disabled = state.busy;

  const cancel = $('#flashCancel');
  if (cancel) cancel.hidden = !state.busy || !state.jobId;

  ['#flashModule', '#flashMirrorCn', '#flashDriver', '#flashResolution', '#flashCoreVersion', '#flashMirrorMode', '#flashPinPreset', '#flashNoRst', '#flashCacheDir', '#flashCachePick', '#flashCacheScan'].forEach((selector) => {
    const el = $(selector);
    if (el) el.disabled = state.busy;
  });
  const customPins = $('#flashPinPreset')?.value === 'custom';
  const noRst = Boolean($('#flashNoRst')?.checked);
  ['#flashPinMosi', '#flashPinSclk', '#flashPinCs', '#flashPinDc', '#flashPinRst'].forEach((selector) => {
    const el = $(selector);
    if (el) el.disabled = state.busy || !customPins || (selector === '#flashPinRst' && noRst);
  });
  document.querySelectorAll('#flashSceneList input, #flashSceneSearch, #flashScenesAll, #flashScenesNone').forEach((el) => {
    el.disabled = state.busy;
  });
  syncAmoledUi();

  const driverSelect = $('#driverTypeSelect');
  if (driverSelect) driverSelect.disabled = state.busy;
  const detect = $('#driverDetect');
  if (detect) detect.disabled = state.busy;
  updateSerialDriverActions();

  refreshPsramState();
  updateToolButtons();
}

function updateToolButtons() {
  const status = state.status;
  const cliInstalled = Boolean(status?.cli?.installed);
  const coreReady = Boolean(status?.core?.installed)
    && (!status?.core?.required || versionCompare(status.core.version, status.core.required) >= 0);
  const gfxRequired = status?.gfxLibrary?.required || '1.7.0';
  const gfxReady = Boolean(status?.gfxLibrary?.installed)
    && versionCompare(status.gfxLibrary.version, gfxRequired) >= 0;
  document.querySelectorAll('.tool-row').forEach((row) => {
    const key = row.dataset.tool;
    const label = TOOL_LABELS[key] || key;
    const installed = key === 'cli'
      ? status?.cli?.installed
      : key === 'core'
        ? coreReady
        : key === 'gfx'
          ? gfxReady
          : status?.library?.installed;
    const blocked = key !== 'cli' && !cliInstalled;
    const install = row.querySelector('[data-action="install"]');
    const local = row.querySelector('[data-action="local"]');
    if (install) {
      install.textContent = installed ? '修复' : '安装';
      install.disabled = state.busy || blocked;
      install.title = blocked
        ? '请先安装 arduino-cli'
        : `${installed ? '修复' : '安装'} ${key === 'core' && !installed && status?.core?.required ? `ESP32 core ${status.core.required}` : label}`;
    }
    if (local) {
      local.disabled = state.busy || blocked;
      local.title = blocked ? '请先安装 arduino-cli' : `从本地文件安装 ${label}`;
    }
  });
}

function setFill(input) {
  if (!input) return;
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const pct = ((Number(input.value) - min) / (max - min)) * 100;
  input.style.setProperty('--fill', `${pct}%`);
}

function fillDefaults(defaults) {
  if (!defaults) return;
  const legacyDisplayMap = {
    st7796: ['st7796', '320x320'],
    st7796_480: ['st7796', '320x480'],
    ili9341: ['ili9341', '240x320'],
    st7789_240: ['st7789', '240x240'],
    st7789_320: ['st7789', '240x320'],
    st7735: ['st7735', '128x160'],
    ili9488: ['ili9488', '320x480'],
    gc9a01: ['gc9a01', '240x240'],
  };
  const legacyBoardId = readStore('cyberprism.flash.board');
  const DEFAULTS_VERSION = '4';
  const resetDefaults = readStore(STORAGE_KEYS.defaultsVersion) !== DEFAULTS_VERSION;
  const rawStoredModule = resetDefaults ? '' : (readStore(STORAGE_KEYS.module) || legacyBoardId || '');
  const storedSeries = legacySeriesId(rawStoredModule) || rawStoredModule;
  const hasStoredModule = allModules().some((m) => m.id === storedSeries);
  populateModuleSelect(hasStoredModule ? storedSeries : 'esp32s3');

  const storedPsram = resetDefaults ? '' : (readStore(STORAGE_KEYS.psram) || readStore(STORAGE_KEYS.memory) || legacyPsramHint(rawStoredModule));
  syncPsramSwitch(storedPsram || moduleInfo().defaultPsram || '');

  const legacyDisplay = legacyDisplayMap[readStore('cyberprism.flash.display')];
  const storedDriver = readStore(STORAGE_KEYS.driver) || (legacyDisplay ? legacyDisplay[0] : '') || defaults.driver || 'st7796';
  populateDriverSelect(storedDriver);

  let storedResolution = readStore(STORAGE_KEYS.resolution) || (legacyDisplay ? legacyDisplay[1] : '');
  if (!storedResolution) {
    // 迁移上一版「每个驱动记住一个分辨率」的旧数据
    const map = readResolutions();
    storedResolution = map[storedDriver] || '';
  }
  populateResolutionSelect(storedResolution || defaults.resolution || '');
  populateSceneList(readSceneSelection());
  syncModuleUi(false);

  const storedCoreVersion = readStore(STORAGE_KEYS.coreVersion);
  if ($('#flashMirrorCn')) $('#flashMirrorCn').checked = readStore(STORAGE_KEYS.mirrorCn) === '1';
  if (storedCoreVersion) {
    const versionExists = Array.from($('#flashCoreVersion')?.options || []).some((option) => option.value === storedCoreVersion);
    if (versionExists) $('#flashCoreVersion').value = storedCoreVersion;
  }
  ensureCoreVersionForModule();
  updateCoreVersionVisibility();

  const storedWifiSsid = readStore(STORAGE_KEYS.wifiSsid, null);
  const storedWifiPassword = readStore(STORAGE_KEYS.wifiPassword, null);
  $('#flashSsid').value = storedWifiSsid !== null ? storedWifiSsid : (defaults.ssid || '');
  $('#flashPass').value = storedWifiPassword !== null ? storedWifiPassword : '';
  $('#flashRotation').value = String(defaults.rotation ?? 0);
  $('#flashYOffset').value = String(defaults.yOffset ?? 0);
  $('#flashMirrorMode').value = currentModule() === 'waveshare_amoled216' ? 'y' : 'x';
  $('#flashNoRst').checked = Boolean(defaults.noRst);
  $('#flashColorOrder').value = defaults.colorOrder || 'bgr';
  $('#flashInversion').checked = Boolean(defaults.inversion);
  const spiFallback = currentModule() === 'waveshare_amoled216' ? '80000000' : '40000000';
  const storedSpi = resetDefaults ? spiFallback : (readStore(STORAGE_KEYS.spi) || spiFallback);
  const spiExists = Array.from($('#flashSpi')?.options || []).some((option) => option.value === storedSpi);
  $('#flashSpi').value = spiExists ? storedSpi : spiFallback;
  const defaultSpiMode = Number(defaults.spiMode);
  $('#flashSpiMode').value = [0, 1, 2, 3].includes(defaultSpiMode) ? String(defaultSpiMode) : '0';
  $('#flashFps').value = defaults.fps ?? 30;
  $('#flashBrightness').value = defaults.brightness ?? 100;
  $('#flashFpsValue').textContent = `${$('#flashFps').value} fps`;
  $('#flashBrightnessValue').textContent = `${$('#flashBrightness').value}%`;
  setFill($('#flashFps'));
  setFill($('#flashBrightness'));

  applyPinPreset('board', boardPins());
  writeStore(STORAGE_KEYS.defaultsVersion, DEFAULTS_VERSION);
}

function pinsMatch(pins, target) {
  if (!pins || !target) return false;
  return ['mosi', 'sclk', 'cs', 'dc', 'rst'].every((key) => Number(pins[key]) === Number(target[key]));
}

function applyPinPreset(preset, pins) {
  const select = $('#flashPinPreset');
  if (select) select.value = preset;
  const noRst = Boolean($('#flashNoRst')?.checked);
  const values = pins || boardPins();
  const maxPin = pinRules().max;
  const fields = {
    mosi: $('#flashPinMosi'),
    sclk: $('#flashPinSclk'),
    cs: $('#flashPinCs'),
    dc: $('#flashPinDc'),
    rst: $('#flashPinRst'),
  };
  for (const [key, input] of Object.entries(fields)) {
    if (!input) continue;
    input.max = String(maxPin);
    input.value = values[key] ?? boardPins()[key];
    input.disabled = preset !== 'custom' || (key === 'rst' && noRst);
  }
}

function renderTools(status) {
  const map = { cli: status.cli, core: status.core, lib: status.library, gfx: status.gfxLibrary };
  updateGfxRow();
  TOOL_LABELS.core = status.core?.name || '开发板核心';
  const coreRow = document.querySelector('.tool-row[data-tool="core"]');
  if (coreRow) {
    const title = coreRow.querySelector('.tool-copy b');
    const subtitle = coreRow.querySelector('.tool-subtitle');
    if (title) title.textContent = TOOL_LABELS.core;
    if (subtitle) subtitle.textContent = status.board?.chip ? `${status.board.chip} 模组支持${currentMirrorCn() ? ' · 国内镜像' : ''}` : '模组支持';
  }
  document.querySelectorAll('.tool-row').forEach((row) => {
    const info = map[row.dataset.tool] || {};
    let on = Boolean(info.installed);
    if (['core', 'gfx'].includes(row.dataset.tool) && on && info.required && versionCompare(info.version, info.required) < 0) {
      on = false;
    }
    row.classList.toggle('is-on', on);
    const em = $('em', row);
    if (em) {
      const shownVersion = info.displayVersion || info.version;
      if (!on && ['core', 'gfx'].includes(row.dataset.tool) && info.installed && info.required) {
        em.textContent = `${shownVersion} → 需 ${info.required}`;
      } else {
        em.textContent = on ? (shownVersion || '已安装') : '未安装';
      }
    }
  });

  const ready = Boolean(status.toolsReady);
  const badge = $('#flashToolsBadge');
  if (badge) {
    badge.textContent = ready ? 'READY' : 'NEEDS SETUP';
    badge.classList.toggle('is-online', ready);
  }
  updateButtons();
}

async function refreshStatus() {
  try {
    await loadMeta();
  } catch (err) {
    setJobStatus('API ERROR', 'error');
    const badge = $('#flashToolsBadge');
    if (badge) badge.textContent = 'UNAVAILABLE';
    state.toast(`烧录服务不可用：${err.message}`, 'error');
    return;
  }
  const requestedModule = currentModule();
  try {
    const version = currentCoreVersion();
    const psram = currentPsram();
    const mirror = currentMirrorCn() ? 1 : 0;
    const status = await api(`/api/flash/status?module=${encodeURIComponent(requestedModule)}&version=${encodeURIComponent(version)}&psram=${encodeURIComponent(psram)}&mirror=${mirror}`);
    if (currentModule() !== requestedModule) return;
    state.status = status;
    renderTools(status);
    if (!state.defaultsFilled) {
      fillDefaults(status.defaults);
      state.defaultsFilled = true;
      if (currentModule() !== requestedModule) {
        refreshStatus();
        return;
      }
    }
    if (!status.toolsReady && !state.jobId) {
      const untouched = !state.logText || state.logText === '准备就绪。' || state.logText.startsWith('工具链尚未就绪');
      if (untouched) {
        setLog(
          '工具链尚未就绪。\n' +
          `点击“安装 / 修复全部工具”，程序会下载 arduino-cli、${status.core?.name || '开发板核心'}` +
          `${currentModule() === 'waveshare_amoled216' ? '、TFT_eSPI 和 GFX Library 1.7.0' : ' 和 TFT_eSPI'}。\n` +
          '首次约 200–500MB，只需安装一次；也可以单独安装或使用本地文件。'
        );
      }
    }
  } catch (err) {
    setJobStatus('API ERROR', 'error');
    const badge = $('#flashToolsBadge');
    if (badge) badge.textContent = 'UNAVAILABLE';
    state.toast(`烧录服务不可用：${err.message}`, 'error');
  }
}

async function restoreActiveJob() {
  if (state.busy && state.jobId) return true;
  try {
    const res = await api('/api/flash/active');
    const job = res.job;
    if (!job || !['running', 'cancelling'].includes(job.status)) return false;
    state.jobId = job.id;
    state.busy = true;
    $('#flashStage').textContent = job.stage || '任务运行中';
    setJobStatus(job.status === 'cancelling' ? 'STOPPING' : 'RUNNING');
    setProgress(job.status === 'cancelling' ? 'error' : 'running');
    renderJobLog(job.lines);
    updateButtons();
    watchJob(job.id);
    state.toast('已恢复正在运行的任务，可查看日志或停止', 'info');
    return true;
  } catch {
    return false;
  }
}

async function stopCurrentJob() {
  if (!state.jobId) return;
  const id = state.jobId;
  const cancel = $('#flashCancel');
  if (cancel) cancel.disabled = true;
  $('#flashStage').textContent = '正在停止任务…';
  setJobStatus('STOPPING');
  state.toast('正在停止任务…');
  try {
    await api(`/api/flash/job/${id}/cancel`, { method: 'POST' });
  } catch (err) {
    state.toast(`停止失败：${err.message}`, 'error');
  } finally {
    if (cancel) cancel.disabled = false;
  }
}

async function handleBusyError(err) {
  if (!/已有.*任务/.test(err.message || '')) return false;
  const restored = await restoreActiveJob();
  if (restored) state.toast('检测到正在运行的任务，已恢复并显示日志', 'info');
  else state.toast('已有任务正在运行，请稍后再试', 'error');
  return true;
}

async function refreshPorts(showToast = false) {
  try {
    const res = await api('/api/flash/ports');
    state.ports = res.ports || [];
    const list = $('#flashPortOptions');
    if (list) {
      list.innerHTML = '';
      for (const port of state.ports) {
        const option = document.createElement('option');
        option.value = port.address;
        option.label = [port.board, port.label].filter(Boolean).join(' · ') || port.protocol || '串口';
        list.appendChild(option);
      }
    }
    const input = $('#flashPort');
    if (input && !input.value && state.ports[0]) input.value = state.ports[0].address;

    const statusEl = $('#flashPortStatus');
    if (statusEl) statusEl.textContent = state.ports.length ? `${state.ports.length} PORT${state.ports.length > 1 ? 'S' : ''}` : 'USB';

    const hint = $('#flashPortHint');
    if (hint) {
      if (state.ports.length) {
        hint.textContent = `检测到 ${state.ports.length} 个串口：${state.ports.map((p) => p.address).join(' / ')}。`;
      } else {
        hint.textContent = '尚未检测到串口：请检查 USB 线是否支持数据传输、开发板是否供电，并查看下方驱动状态；也可以手动输入 COM3。';
      }
    }
    if (showToast) {
      state.toast(state.ports.length ? `检测到 ${state.ports.length} 个串口` : '未检测到串口');
    }
  } catch (err) {
    if (showToast) state.toast(`端口检测失败：${err.message}`, 'error');
  }
}

/* ------------------------------ USB serial drivers ------------------------------ */

function chipLabel(chip) {
  if (chip === 'ch340') return 'CH340';
  if (chip === 'cp210x') return 'CP210x';
  return 'USB 串口';
}

function serialTypeFromName(name) {
  const value = String(name || '').toUpperCase();
  if (value.includes('CH343') || value.includes('CH9102')) return 'ch343';
  if (value.includes('CH340') || value.includes('CH341')) return 'ch340';
  if (value.includes('CP210')) return 'cp210x';
  if (value.includes('FT232') || value.includes('FTDI')) return 'ftdi';
  if (value.includes('PL2303')) return 'pl2303';
  return '';
}

function setDriverBadge(text, tone = '') {
  const badge = $('#driverBadge');
  if (!badge) return;
  badge.innerHTML = `<span class="dot"></span><span>${text}</span>`;
  badge.classList.toggle('is-online', tone === 'ok');
  badge.classList.toggle('is-warn', tone === 'warn');
  badge.classList.toggle('is-error', tone === 'error');
}

function serialDriverTypes() {
  const types = state.meta?.serialDrivers;
  return Array.isArray(types) && types.length ? types : FALLBACK_SERIAL_DRIVERS;
}

function currentSerialDriver() {
  const select = $('#driverTypeSelect');
  const id = select?.value || readStore(STORAGE_KEYS.serialDriver) || 'ch340';
  const types = serialDriverTypes();
  return types.find((type) => type.id === id) || types[0];
}

/** 当前选择的驱动是否已安装 / 已被系统识别 */
function serialDriverInstalled(driver) {
  if (!driver) return false;
  const info = state.drivers;
  if (!info) return false;
  if (info.supported === false) return true;
  const adapters = Array.isArray(info.adapters) ? info.adapters : [];
  const working = adapters.some((adapter) => adapter.working && (
    serialTypeFromName(adapter.name) === driver.id
    || adapter.chip === driver.id
  ));
  if (working) return true;
  if (driver.id === 'ch340') return Boolean(info.drivers?.ch340);
  if (driver.id === 'cp210x') return Boolean(info.drivers?.cp210x);
  return false;
}

function populateSerialDriverSelect(selected) {
  const select = $('#driverTypeSelect');
  if (!select) return;
  const types = serialDriverTypes();
  fillSelect(select, [{
    label: '常用串口驱动',
    items: types.map((type) => ({ value: type.id, label: type.name })),
  }]);
  const saved = selected || readStore(STORAGE_KEYS.serialDriver);
  const exists = types.some((type) => type.id === saved);
  select.value = exists ? saved : types[0].id;
  updateSerialDriverActions();
}

function updateSerialDriverActions() {
  const driver = currentSerialDriver();
  const supported = state.drivers?.supported !== false;
  const installed = serialDriverInstalled(driver);
  const install = $('#driverInstallBtn');
  const link = $('#driverSiteLink');
  const note = $('#driverTypeNote');
  if (link) link.href = driver?.page || '#';
  if (install) {
    install.hidden = installed;
    install.disabled = state.busy || !supported || installed;
    install.textContent = driver?.installable ? '安装驱动' : '官网安装';
    install.title = driver?.installable
      ? `安装 ${driver.name} 驱动`
      : `打开 ${driver.name} 官方下载页安装`;
  }
  if (note) {
    if (installed) {
      note.textContent = `${driver.name} 已安装，无需再安装；可点「驱动官网」查看官方说明。`;
    } else if (!supported) {
      note.textContent = state.drivers?.note || '当前系统通常已内置驱动，无需安装；可点「驱动官网」查看官方说明。';
    } else if (driver?.installable) {
      note.textContent = `${driver.name} 支持一键安装（Windows，需要 UAC 确认）。`;
    } else {
      note.textContent = `${driver.name} 不支持网页静默安装，点「官网安装」会打开官方下载页。`;
    }
  }
}

function recommendSerialDriver(type) {
  if (type) {
    const select = $('#driverTypeSelect');
    if (select && Array.from(select.options).some((option) => option.value === type)) {
      select.value = type;
    }
  }
  updateSerialDriverActions();
}

function renderDrivers(info) {
  state.drivers = info;
  const text = $('#driverStatusText');
  if (!text) return;
  text.classList.remove('is-ok', 'is-missing', 'is-warn');

  if (!info.supported) {
    setDriverBadge('BUILT-IN', 'ok');
    text.textContent = info.note || '当前系统通常已内置驱动，无需安装。';
    text.classList.add('is-ok');
    recommendSerialDriver(null);
    updateButtons();
    return;
  }

  if (info.error) {
    setDriverBadge('ERROR', 'error');
    text.textContent = `检测失败：${info.error}。可选择驱动类型后点击「驱动官网」手动安装。`;
    text.classList.add('is-missing');
    recommendSerialDriver('ch340');
    updateButtons();
    return;
  }

  const adapters = info.adapters || [];
  const working = adapters.filter((a) => a.working);
  const missing = adapters.filter((a) => !a.working);
  const installed = [];
  if (info.drivers?.ch340) installed.push('CH340');
  if (info.drivers?.cp210x) installed.push('CP210x');

  if (missing.length) {
    const first = missing[0];
    setDriverBadge('MISSING', 'error');
    text.textContent = `检测到 ${first.name || chipLabel(first.chip)} 设备，但驱动未就绪（错误代码 ${first.error}）。选择对应驱动后点击「安装驱动」即可。`;
    text.classList.add('is-missing');
    recommendSerialDriver(serialTypeFromName(first.name) || first.chip);
  } else if (working.length) {
    setDriverBadge('OK', 'ok');
    text.textContent = `已识别 ${working[0].name}，驱动正常。`;
    text.classList.add('is-ok');
    recommendSerialDriver(serialTypeFromName(working[0].name));
  } else if (installed.length) {
    setDriverBadge('READY', 'ok');
    text.textContent = `已安装 ${installed.join(' / ')} 驱动；连接开发板后点“重新检测”即可。`;
    text.classList.add('is-ok');
    recommendSerialDriver('ch340');
  } else {
    setDriverBadge('NO DEVICE', 'warn');
    text.textContent = '未检测到常见串口设备（CH340 / CH343 / CP210x / FTDI / PL2303）。连接开发板后点“重新检测”，也可以选择对应驱动后点击「安装驱动」。';
    text.classList.add('is-warn');
    recommendSerialDriver('ch340');
  }
  updateButtons();
}

async function refreshDrivers(showToast = false) {
  const text = $('#driverStatusText');
  if (text) {
    text.textContent = '正在检测常用串口驱动…（首次约 2–4 秒）';
    text.classList.remove('is-ok', 'is-missing', 'is-warn');
  }
  setDriverBadge('CHECK');
  try {
    const info = await api('/api/flash/drivers');
    renderDrivers(info);
    if (showToast) {
      if (!info.supported) state.toast(info.note || '系统通常已内置驱动');
      else if (info.error) state.toast(`驱动检测失败：${info.error}`, 'error');
      else if ((info.adapters || []).some((a) => a.working)) state.toast('已识别 USB 串口驱动', 'success');
      else if ((info.missing || []).length) state.toast('检测到缺少驱动的设备', 'error');
      else if (info.drivers?.ch340 || info.drivers?.cp210x) state.toast('驱动已安装，等待设备连接');
      else state.toast('未检测到串口设备');
    }
  } catch (err) {
    setDriverBadge('ERROR', 'error');
    if (text) {
      text.textContent = `检测失败：${err.message}`;
      text.classList.add('is-missing');
    }
    if (showToast) state.toast(`驱动检测失败：${err.message}`, 'error');
  }
}

function renderCache(info) {
  const input = $('#flashCacheDir');
  const hint = $('#flashCacheHint');
  if (input && info.dir !== undefined) input.value = info.dir || '';
  if (!hint) return;
  if (info.error) {
    hint.textContent = `扫描失败：${info.error}`;
    return;
  }
  if (!info.dir) {
    hint.textContent = '未选择缓存目录。把 arduino-cli、开发板核心、工具链 zip 放在同一目录，然后点“选择目录”或输入路径。';
    return;
  }
  const files = info.files || [];
  if (!files.length) {
    hint.textContent = `目录 ${info.dir} 中没有找到 zip / tar / exe 文件。`;
    return;
  }
  const shown = files.slice(0, 6).join('、');
  const more = files.length > 6 ? ` 等 ${files.length} 个` : '';
  hint.textContent = `已找到 ${files.length} 个文件：${shown}${more}。安装时优先使用，缺失项再从网络下载。`;
}

async function refreshCache(showToast = false) {
  try {
    const info = await api('/api/flash/cache-dir');
    renderCache(info);
    if (showToast) state.toast(info.dir ? '已扫描缓存目录' : '未设置缓存目录');
  } catch (err) {
    if (showToast) state.toast(`缓存目录读取失败：${err.message}`, 'error');
  }
}

async function setCacheDir(dirPath, showToast = false) {
  try {
    const info = await api('/api/flash/cache-dir', {
      method: 'POST',
      body: JSON.stringify({ path: dirPath }),
    });
    renderCache(info);
    if (showToast) state.toast(`已设置缓存目录（${(info.files || []).length} 个文件）`, 'success');
  } catch (err) {
    state.toast(`设置缓存目录失败：${err.message}`, 'error');
  }
}

async function pickCacheDir() {
  if (state.busy) return;
  const btn = $('#flashCachePick');
  if (!btn) return;
  const oldText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '选择中…';
  state.toast('请在弹出的系统窗口中选择工具缓存目录');
  try {
    const info = await api('/api/flash/cache-dir/pick', { method: 'POST', body: '{}' });
    if (info.cancelled) {
      state.toast('未选择目录');
    } else {
      renderCache(info);
      state.toast(`已设置缓存目录（${(info.files || []).length} 个文件）`, 'success');
    }
  } catch (err) {
    state.toast(`选择目录失败：${err.message}。可以直接输入路径。`, 'error');
  } finally {
    btn.textContent = oldText;
    btn.disabled = state.busy;
  }
}

/* ------------------------------- Wi-Fi picker ------------------------------ */

const wifiState = { networks: [], supported: true, note: '', loading: false, loaded: false };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function renderWifiList(filter = '') {
  const pop = $('#flashWifiPop');
  if (!pop) return;
  if (wifiState.loading) {
    pop.innerHTML = '<div class="flash-wifi-empty">正在扫描附近的 Wi-Fi…</div>';
    return;
  }
  if (!wifiState.loaded) {
    pop.innerHTML = '<div class="flash-wifi-empty">点右侧扫描按钮获取附近的 Wi-Fi，也可以直接输入名称。</div>';
    return;
  }
  if (!wifiState.supported) {
    pop.innerHTML = `<div class="flash-wifi-empty">${escapeHtml(wifiState.note || '当前系统不支持自动扫描，请直接输入')}</div>`;
    return;
  }
  const query = String(filter || '').trim().toLowerCase();
  const list = wifiState.networks.filter((n) => !query || n.ssid.toLowerCase().includes(query));
  if (!list.length) {
    pop.innerHTML = `<div class="flash-wifi-empty">${wifiState.networks.length ? '没有匹配的网络' : escapeHtml(wifiState.note || '没有扫描到网络')}</div>`;
    return;
  }
  pop.innerHTML = list.map((n) => {
    const band = n.unknownBand ? '频段未知' : n.band24 ? '2.4 GHz' : '<span class="is-warn">5 GHz · ESP 不支持</span>';
    return `<button class="flash-wifi-item" type="button" data-ssid="${escapeHtml(n.ssid)}">
      <span class="flash-wifi-name">${escapeHtml(n.ssid)}</span>
      <span class="flash-wifi-meta">
        <span>${n.signal ? `信号 ${n.signal}%` : '信号 —'}</span>
        <span>${escapeHtml(n.security || '开放')}</span>
        <span>${band}</span>
      </span>
    </button>`;
  }).join('');
}

function openWifiPop() {
  const pop = $('#flashWifiPop');
  if (!pop) return;
  pop.hidden = false;
  renderWifiList($('#flashSsid')?.value || '');
}

function closeWifiPop() {
  const pop = $('#flashWifiPop');
  if (pop) pop.hidden = true;
}

async function loadWifi({ force = false, showPop = true, showToast = true } = {}) {
  if (wifiState.loading) return;
  wifiState.loading = true;
  const btn = $('#flashWifiScan');
  btn?.classList.add('is-spinning');
  if (showPop) openWifiPop();
  else if (!$('#flashWifiPop')?.hidden) renderWifiList($('#flashSsid')?.value || '');
  try {
    const info = await api(`/api/flash/wifi${force ? '?refresh=1' : ''}`);
    wifiState.networks = Array.isArray(info.networks) ? info.networks : [];
    wifiState.supported = info.supported !== false;
    wifiState.note = info.note || '';
    wifiState.loaded = true;
    if (!$('#flashWifiPop')?.hidden) renderWifiList($('#flashSsid')?.value || '');
    if (showToast) {
      if (!wifiState.supported) state.toast(wifiState.note || '无法扫描 Wi-Fi，请手工输入', 'error');
      else if (!wifiState.networks.length) state.toast(wifiState.note || '没有扫描到 Wi-Fi', 'error');
      else {
        const count24 = wifiState.networks.filter((n) => n.band24 && !n.unknownBand).length;
        state.toast(`找到 ${wifiState.networks.length} 个 Wi-Fi（2.4GHz ${count24} 个）`, 'success');
      }
    }
  } catch (err) {
    wifiState.loaded = true;
    wifiState.supported = false;
    wifiState.note = `扫描失败：${err.message}`;
    if (!$('#flashWifiPop')?.hidden) renderWifiList();
    if (showToast) state.toast(`扫描 Wi-Fi 失败：${err.message}`, 'error');
  } finally {
    wifiState.loading = false;
    btn?.classList.remove('is-spinning');
    if (!$('#flashWifiPop')?.hidden) renderWifiList($('#flashSsid')?.value || '');
  }
}

async function installDriver(type) {
  if (state.busy) return;
  if (state.drivers && state.drivers.supported === false) {
    state.toast('当前系统通常已内置驱动，不需要安装');
    return;
  }
  const selected = serialDriverTypes().find((driver) => driver.id === type);
  const label = selected?.name || chipLabel(type);
  state.busy = true;
  updateButtons();
  setProgress('running');
  setJobStatus('STARTING');
  $('#flashStage').textContent = `安装 ${label} 驱动`;
  setLog(
    `开始安装 ${label} 驱动…\n` +
    '如果弹出 Windows 管理员确认（UAC），请点击“是”。\n' +
    '安装完成后请拔插一次 USB，再点“重新检测”。'
  );
  try {
    const res = await api('/api/flash/driver/install', {
      method: 'POST',
      body: JSON.stringify({ type }),
    });
    watchJob(res.jobId);
  } catch (err) {
    if (await handleBusyError(err)) return;
    state.busy = false;
    updateButtons();
    setProgress('error');
    setJobStatus('ERROR', 'error');
    state.toast(err.message, 'error');
  }
}

function startDriverInstall() {
  const driver = currentSerialDriver();
  if (!driver) return;
  if (state.drivers?.supported === false) {
    state.toast('当前系统通常已内置驱动，不需要安装');
    return;
  }
  if (!driver.installable) {
    state.toast(`${driver.name} 暂不支持一键安装，已打开驱动官网`, 'info');
    window.open(driver.page, '_blank', 'noopener');
    return;
  }
  installDriver(driver.id);
}

/* -------------------------------- tool actions -------------------------------- */

function toolUrl(type) {
  return state.status?.urls?.[type] || TOOL_URL_FALLBACK[type] || '';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyToolLink(type) {
  const url = toolUrl(type);
  if (!url) {
    state.toast('没有可复制的下载链接', 'error');
    return;
  }
  const ok = await copyText(url);
  if (ok) state.toast(`已复制 ${TOOL_LABELS[type]} 下载链接`, 'success');
  else state.toast(`复制失败，请手动复制：${url}`, 'error');
}

function toolCommand(type) {
  const command = state.status?.commands?.[type];
  if (command) return command;
  const meta = moduleInfo();
  const espressif32 = meta.chip !== 'ESP8266';
  const index = espressif32
    ? 'https://espressif.github.io/arduino-esp32/package_esp32_index.json'
    : 'https://arduino.esp8266.com/stable/package_esp8266com_index.json';
  const coreId = espressif32 ? 'esp32:esp32' : 'esp8266:esp8266';
  const version = currentCoreVersion();
  const coreRef = version ? `${coreId}@${version}` : coreId;
  if (type === 'core') {
    return `# 需要先把 arduino-cli 加入 PATH\narduino-cli core update-index --additional-urls ${index}\narduino-cli core install ${coreRef} --additional-urls ${index}`;
  }
  if (type === 'lib') return '# 需要先把 arduino-cli 加入 PATH\narduino-cli lib install TFT_eSPI';
  if (type === 'gfx') return '# 需要先把 arduino-cli 加入 PATH\narduino-cli lib install "GFX Library for Arduino@1.7.0"';
  return '# 从 https://github.com/arduino/arduino-cli/releases/latest 下载对应平台压缩包并解压\narduino-cli version';
}

async function copyToolCommand(type) {
  const command = toolCommand(type);
  const ok = await copyText(command);
  if (ok) state.toast(`已复制 ${TOOL_LABELS[type]} 安装命令`, 'success');
  else {
    setLog(command);
    state.toast('复制失败，安装命令已显示在日志中', 'error');
  }
}

async function installTool(type) {
  if (state.busy) return;
  const status = state.status;
  if (type !== 'cli' && !status?.cli?.installed) {
    state.toast(`请先安装 arduino-cli，再安装 ${status?.core?.name || '开发板核心'} 或 TFT_eSPI`, 'error');
    return;
  }
  const installed = type === 'cli'
    ? status?.cli?.installed
    : type === 'core'
      ? (status?.core?.installed && (!status.core.required || versionCompare(status.core.version, status.core.required) >= 0))
      : type === 'gfx'
        ? (status?.gfxLibrary?.installed && versionCompare(status.gfxLibrary.version, status.gfxLibrary.required || '1.7.0') >= 0)
        : status?.library?.installed;
  const label = TOOL_LABELS[type] || type;

  state.busy = true;
  updateButtons();
  setProgress('running');
  setJobStatus('STARTING');
  $('#flashStage').textContent = `${installed ? '修复' : '安装'} ${label}`;
  setLog(
    `开始${installed ? '修复' : '安装'} ${label}…\n` +
    '日志会显示下载链接、执行命令和结果。'
  );

  try {
    const res = await api('/api/flash/tool/install', {
      method: 'POST',
      body: JSON.stringify({ type, module: currentModule(), version: currentCoreVersion(), mirror: currentMirrorCn() }),
    });
    watchJob(res.jobId);
  } catch (err) {
    if (await handleBusyError(err)) return;
    state.busy = false;
    updateButtons();
    setProgress('error');
    setJobStatus('ERROR', 'error');
    state.toast(err.message, 'error');
  }
}

function pickLocalTool(type) {
  if (state.busy) return;
  if (type !== 'cli' && !state.status?.cli?.installed) {
    state.toast('请先安装 arduino-cli，再本地安装 ESP8266 core 或 TFT_eSPI', 'error');
    return;
  }
  const ids = { cli: 'toolFileCli', core: 'toolFileCore', lib: 'toolFileLib', gfx: 'toolFileGfx' };
  const input = document.getElementById(ids[type]);
  if (!input) return;
  input.value = '';
  input.click();
}

function resetToolUploadError(message) {
  state.busy = false;
  updateButtons();
  setProgress('error');
  setJobStatus('ERROR', 'error');
  setLog(`本地安装失败：${message}`);
  state.toast(`本地安装失败：${message}`, 'error');
}

function uploadLocalTool(type, file) {
  if (state.busy) return;
  if (type !== 'cli' && !state.status?.cli?.installed) {
    state.toast('请先安装 arduino-cli，再本地安装 ESP8266 core 或 TFT_eSPI', 'error');
    return;
  }
  const label = TOOL_LABELS[type] || type;
  state.busy = true;
  updateButtons();
  setProgress('running');
  setJobStatus('UPLOADING');
  $('#flashStage').textContent = `上传 ${label} 本地文件`;
  setLog(
    `上传本地文件：${file.name}\n` +
    `大小：${(file.size / 1048576).toFixed(2)} MB\n` +
    '上传完成后，日志会显示服务器上的本地路径和执行命令。'
  );

  const xhr = new XMLHttpRequest();
  xhr.open(
    'POST',
    `/api/flash/tool/local?type=${encodeURIComponent(type)}&filename=${encodeURIComponent(file.name)}&module=${encodeURIComponent(currentModule())}&mirror=${currentMirrorCn() ? 1 : 0}`
  );
  xhr.upload.addEventListener('progress', (event) => {
    if (!event.lengthComputable) return;
    const pct = Math.round((event.loaded / event.total) * 100);
    $('#flashStage').textContent = `上传 ${label} 本地文件 ${pct}%`;
  });
  xhr.addEventListener('load', () => {
    let data = {};
    try {
      data = JSON.parse(xhr.responseText);
    } catch {
      data = {};
    }
    if (xhr.status >= 200 && xhr.status < 300 && data.ok) {
      watchJob(data.jobId);
    } else if (/已有.*任务/.test(data.error || '')) {
      state.busy = false;
      updateButtons();
      restoreActiveJob();
    } else {
      resetToolUploadError(data.error || xhr.statusText || `HTTP ${xhr.status}`);
    }
  });
  xhr.addEventListener('error', () => resetToolUploadError('网络错误，请确认本地服务仍在运行'));
  xhr.send(file);
}

function readPins() {
  return {
    mosi: Number($('#flashPinMosi').value),
    sclk: Number($('#flashPinSclk').value),
    cs: Number($('#flashPinCs').value),
    dc: Number($('#flashPinDc').value),
    rst: Number($('#flashPinRst').value),
  };
}

function collectConfig(upload, sceneOverride) {
  const moduleId = currentModule();
  const driver = currentDriver();
  const resolution = currentResolution();
  const preset = $('#flashPinPreset').value;
  const noRst = Boolean($('#flashNoRst')?.checked);
  const pins = preset === 'custom' ? readPins() : { ...modulePins() };
  if (noRst) pins.rst = -1;
  const sceneIds = sceneOverride !== undefined
    ? sceneOverride
    : (sceneCatalog().length ? selectedScenes() : null);
  if (sceneIds && !sceneIds.length) {
    state.toast('请至少选择一个编译场景', 'error');
    return null;
  }
  // 上下镜像用「左右镜像 + 180° 旋转」等价实现，避免每个显示后端再维护一套 Y 翻转。
  const mirrorMode = $('#flashMirrorMode')?.value || 'none';
  const mirrorX = mirrorMode === 'x' || mirrorMode === 'xy';
  const mirrorY = mirrorMode === 'y' || mirrorMode === 'xy';
  const requestedRotation = Number($('#flashRotation').value) || 0;
  const rotation = (requestedRotation + (mirrorY ? 2 : 0)) & 3;
  const mirror = mirrorX !== mirrorY;
  const config = {
    ssid: $('#flashSsid').value.trim(),
    password: $('#flashPass').value,
    port: $('#flashPort').value.trim(),
    module: moduleId,
    psram: currentPsram(),
    scenes: sceneIds || undefined,
    driver,
    resolution,
    rotation,
    yOffset: Number($('#flashYOffset').value) || 0,
    mirror,
    noRst,
    fps: Number($('#flashFps').value),
    brightness: Number($('#flashBrightness').value),
    colorOrder: $('#flashColorOrder').value,
    inversion: $('#flashInversion').checked,
    spi: Number($('#flashSpi').value),
    spiMode: Number($('#flashSpiMode').value),
    pins,
  };

  if (!config.ssid) {
    state.toast('请填写 Wi-Fi 名称', 'error');
    $('#flashSsid').focus();
    return null;
  }
  if (config.password && config.password.length < 8) {
    state.toast('Wi-Fi 密码至少 8 位；开放网络请留空', 'error');
    $('#flashPass').focus();
    return null;
  }
  if (upload && !config.port) {
    state.toast('请选择或输入开发板串口', 'error');
    $('#flashPort').focus();
    return null;
  }
  const rule = pinRules();
  for (const [name, pin] of Object.entries(config.pins)) {
    if (config.noRst && name === 'rst') continue;
    if (!Number.isInteger(pin) || pin < 0 || pin > rule.max || pinReserved(pin)) {
      state.toast(`${name.toUpperCase()} 引脚无效（${boardLabel(moduleId)} 不能用 ${rule.note}；可用范围 0–${rule.max}）`, 'error');
      return null;
    }
  }
  const activePins = Object.values(config.pins).filter((pin) => pin >= 0);
  // CO5300 QSPI 使用 SCLK / D0-D3 / CS / RST，DC 字段只是沿用预设，
  // 允许它与 RST 相同；服务端同样会跳过 CO5300 的重复引脚检查。
  if (config.driver !== 'co5300' && new Set(activePins).size !== activePins.length) {
    state.toast('引脚不能重复', 'error');
    return null;
  }
  return config;
}

function stopPolling() {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
}

function finishJob(job) {
  stopPolling();
  state.jobId = null;
  state.busy = false;
  state.pollFails = 0;
  updateButtons();
  const cancelled = job.status === 'cancelled';
  setJobStatus(cancelled ? 'CANCELLED' : job.status === 'done' ? 'DONE' : 'ERROR', job.status === 'done' ? 'done' : '');
  setProgress(job.status === 'done' ? 'done' : 'error');
  renderJobLog(job.lines);

  const download = $('#flashDownload');
  if (download) download.hidden = !job.result?.bin;

  refreshStatus().catch(() => {});
  refreshPorts(false).catch(() => {});

  if (job.status === 'done') {
    if (job.kind === 'tool-local') {
      state.toast(`${TOOL_LABELS[job.result?.tool] || '工具'} 本地安装完成`, 'success');
    } else if (job.kind.startsWith('tool-')) {
      const type = job.kind.slice(5);
      state.toast(`${TOOL_LABELS[type] || type} 安装 / 修复完成`, 'success');
    } else if (job.kind === 'setup') {
      state.toast('工具链安装完成，可以开始烧录', 'success');
    } else if (job.kind === 'driver') {
      if (job.result?.working) {
        state.toast('驱动已就绪，可以重新选择串口', 'success');
      } else if (job.result?.installed) {
        state.toast('驱动已安装，请拔插 USB 后点“重新检测”', 'success');
      } else {
        state.toast('安装命令已执行，但设备仍未识别，请查看日志或手动安装', 'error');
      }
      refreshDrivers(false).catch(() => {});
    } else if (job.result?.uploaded) {
      state.toast('烧录完成，开发板正在重启', 'success');
    } else {
      state.toast('编译完成，可下载 .bin', 'success');
    }
  } else if (cancelled) {
    state.toast('任务已停止');
  } else {
    state.toast(`任务失败：${job.error || '未知错误'}`, 'error');
  }
}

function watchJob(id) {
  state.jobId = id;
  state.busy = true;
  state.pollFails = 0;
  updateButtons();
  setJobStatus('RUNNING');
  setProgress('running');
  stopPolling();

  const poll = async () => {
    try {
      const res = await api(`/api/flash/job/${id}`);
      const job = res.job;
      state.pollFails = 0;
      if (job.stage) $('#flashStage').textContent = job.stage;
      setJobStatus(job.status.toUpperCase(), job.status === 'done' ? 'done' : '');
      renderJobLog(job.lines);
      if (['done', 'error', 'cancelled'].includes(job.status)) finishJob(job);
    } catch (err) {
      state.pollFails += 1;
      if (state.pollFails >= 5) {
        stopPolling();
        state.busy = false;
        updateButtons();
        setJobStatus('LOST', 'error');
        setProgress('error');
        state.toast(`无法获取任务状态：${err.message}`, 'error');
      }
    }
  };

  poll();
  state.timer = setInterval(poll, 1000);
}

async function startSetup() {
  if (state.busy) return;
  state.busy = true;
  updateButtons();
  setProgress('running');
  setJobStatus('STARTING');
  $('#flashStage').textContent = '启动工具链安装';
  const deps = currentModule() === 'waveshare_amoled216'
    ? 'arduino-cli、ESP32 核心 3.3.12、TFT_eSPI 和 GFX Library 1.7.0'
    : `arduino-cli、${TOOL_LABELS.core} 和 TFT_eSPI`;
  setLog(`开始安装工具链…\n首次需要下载 ${deps}，请保持网络畅通。`);
  try {
    const res = await api('/api/flash/setup', {
      method: 'POST',
      body: JSON.stringify({ module: currentModule(), version: currentCoreVersion(), mirror: currentMirrorCn() }),
    });
    watchJob(res.jobId);
  } catch (err) {
    if (await handleBusyError(err)) return;
    state.busy = false;
    updateButtons();
    setProgress('error');
    setJobStatus('ERROR', 'error');
    state.toast(err.message, 'error');
  }
}

async function startFlash(upload) {
  if (state.busy) return;
  const config = collectConfig(upload);
  if (!config) return;

  state.busy = true;
  updateButtons();
  setProgress('running');
  setJobStatus('STARTING');
  $('#flashStage').textContent = upload ? '准备编译并烧录' : '准备编译';
  setLog(upload ? '正在生成配置、编译并上传…' : '正在生成配置并编译…');

  try {
    const res = await api('/api/flash/flash', {
      method: 'POST',
      body: JSON.stringify({ upload, config }),
    });
    watchJob(res.jobId);
  } catch (err) {
    if (await handleBusyError(err)) return;
    state.busy = false;
    updateButtons();
    setProgress('error');
    setJobStatus('ERROR', 'error');
    state.toast(err.message, 'error');
  }
}

async function previewConfig() {
  const config = collectConfig(false);
  if (!config) return;
  try {
    const res = await api('/api/flash/preview', {
      method: 'POST',
      body: JSON.stringify(config),
    });
    setLog(res.config);
    const pre = $('#flashLog');
    if (pre) pre.scrollTop = 0;
    $('#flashStage').textContent = 'config.h 预览（Wi-Fi 密码已隐藏）';
    state.toast('已生成配置预览');
  } catch (err) {
    state.toast(`配置预览失败：${err.message}`, 'error');
  }
}

/** 静默编译并烧录指定场景，不打开烧录弹窗，供 DIY 发布流程调用。 */
async function flashScene(sceneUid, { onProgress } = {}) {
  if (!sceneUid) throw new Error('缺少场景 UID');
  await loadMeta();
  await refreshStatus();
  if (!state.status?.toolsReady) {
    throw new Error('烧录工具链未就绪，请先打开“烧录固件”完成工具安装');
  }
  await refreshPorts(false);
  const active = await api('/api/flash/active').catch(() => null);
  if (active?.job && ['running', 'starting'].includes(active.job.status)) {
    throw new Error('已有烧录任务正在运行，请等待完成');
  }
  const selected = selectedScenes();
  const sceneOverride = selected.length
    ? Array.from(new Set([...selected, sceneUid]))
    : null;
  const config = collectConfig(true, sceneOverride);
  if (!config) {
    throw new Error('烧录配置不完整，请先打开“烧录固件”配置 Wi-Fi 和串口');
  }
  onProgress?.({ stage: '准备编译并烧录…', lines: [] });
  const res = await api('/api/flash/flash', {
    method: 'POST',
    body: JSON.stringify({ upload: true, config }),
  });
  const jobId = res.jobId;
  let lastStage = '';
  for (;;) {
    let detail;
    try {
      detail = await api(`/api/flash/job/${jobId}`);
    } catch (err) {
      throw new Error(`无法获取烧录进度：${err.message}`);
    }
    const job = detail.job || {};
    if (job.stage && job.stage !== lastStage) {
      lastStage = job.stage;
      onProgress?.({ stage: job.stage, lines: job.lines || [], status: job.status });
    }
    if (job.status === 'done') {
      onProgress?.({ stage: '完成', lines: job.lines || [], status: 'done' });
      return job.result || {};
    }
    if (job.status === 'error' || job.status === 'cancelled') {
      throw new Error(job.error || (job.status === 'cancelled' ? '烧录任务已取消' : '烧录失败'));
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

function openOverlay() {
  const overlay = $('#flashOverlay');
  if (!overlay) return;
  overlay.hidden = false;
  const popover = $('#flashPsramPopover');
  if (popover) popover.hidden = true;
  $('#flashPsramInfo')?.setAttribute('aria-expanded', 'false');
  document.body.classList.add('is-locked');
  updateButtons();
  refreshMeta()
    .catch(() => {})
    .finally(() => refreshStatus().finally(() => refreshPorts()));
  refreshDrivers();
  refreshCache();
  restoreActiveJob();
  if (!wifiState.loaded) loadWifi({ showPop: false, showToast: false });
  setTimeout(() => $('#flashClose')?.focus(), 80);
}

function closeOverlay() {
  if (state.busy) {
    state.toast('任务进行中，请等待完成后再关闭', 'error');
    return;
  }
  const overlay = $('#flashOverlay');
  if (!overlay) return;
  overlay.hidden = true;
  const popover = $('#flashPsramPopover');
  if (popover) popover.hidden = true;
  $('#flashPsramInfo')?.setAttribute('aria-expanded', 'false');
  closeWifiPop();
  document.body.classList.remove('is-locked');
}

export function initFlasher({ toast }) {
  state.toast = typeof toast === 'function' ? toast : state.toast;

  $('#flashTrigger')?.addEventListener('click', openOverlay);
  $('#flashClose')?.addEventListener('click', closeOverlay);
  $('#flashOverlay')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) closeOverlay();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('#flashOverlay')?.hidden) closeOverlay();
  });

  $('#flashInstall')?.addEventListener('click', startSetup);
  $('#flashRefreshPorts')?.addEventListener('click', () => refreshPorts(true));
  $('#flashStart')?.addEventListener('click', () => startFlash(true));
  $('#flashCompileOnly')?.addEventListener('click', () => startFlash(false));
  $('#flashPreview')?.addEventListener('click', previewConfig);
  $('#flashClearLog')?.addEventListener('click', () => setLog('准备就绪。'));
  $('#flashCopyLog')?.addEventListener('click', async () => {
    const text = ($('#flashLog')?.textContent || '').trim();
    if (!text) {
      state.toast('日志为空', 'info');
      return;
    }
    if (await copyText(text)) state.toast('已复制烧录日志', 'success');
    else state.toast('复制失败，请手动选择日志', 'error');
  });
  $('#driverDetect')?.addEventListener('click', () => refreshDrivers(true));
  $('#driverTypeSelect')?.addEventListener('change', () => {
    writeStore(STORAGE_KEYS.serialDriver, currentSerialDriver().id);
    updateSerialDriverActions();
    updateButtons();
  });
  $('#driverInstallBtn')?.addEventListener('click', startDriverInstall);
  populateSerialDriverSelect($('#driverTypeSelect')?.value || readStore(STORAGE_KEYS.serialDriver));
  $('#flashCancel')?.addEventListener('click', stopCurrentJob);
  $('#flashCachePick')?.addEventListener('click', pickCacheDir);
  $('#flashCacheScan')?.addEventListener('click', () => setCacheDir($('#flashCacheDir').value, true));
  $('#flashCacheDir')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      setCacheDir($('#flashCacheDir').value, true);
    }
  });

  const ssidInput = $('#flashSsid');
  ssidInput?.addEventListener('focus', () => {
    openWifiPop();
    if (!wifiState.loaded && !wifiState.loading) loadWifi({ showToast: false });
  });
  const passInput = $('#flashPass');
  const saveWifiCredentials = () => {
    writeStore(STORAGE_KEYS.wifiSsid, ssidInput?.value ?? '');
    writeStore(STORAGE_KEYS.wifiPassword, passInput?.value ?? '');
  };
  ssidInput?.addEventListener('input', () => {
    openWifiPop();
    renderWifiList(ssidInput.value);
    saveWifiCredentials();
  });
  ssidInput?.addEventListener('change', saveWifiCredentials);
  passInput?.addEventListener('input', saveWifiCredentials);
  passInput?.addEventListener('change', saveWifiCredentials);
  $('#flashWifiScan')?.addEventListener('click', (event) => {
    event.preventDefault();
    loadWifi({ force: true });
  });
  $('#flashWifiPop')?.addEventListener('click', (event) => {
    const item = event.target.closest('.flash-wifi-item');
    if (!item || !ssidInput) return;
    ssidInput.value = item.dataset.ssid || '';
    ssidInput.dispatchEvent(new Event('input', { bubbles: true }));
    closeWifiPop();
    state.toast(`已选择 ${ssidInput.value}`);
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.flash-wifi')) closeWifiPop();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('#flashWifiPop')?.hidden) {
      closeWifiPop();
      event.stopPropagation();
    }
  }, true);

  document.querySelector('.tool-list')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const type = button.dataset.tool;
    const action = button.dataset.action;
    if (action === 'copy') copyToolLink(type);
    else if (action === 'command') copyToolCommand(type);
    else if (action === 'install') installTool(type);
    else if (action === 'local') pickLocalTool(type);
  });

  const fileInputs = {
    cli: $('#toolFileCli'),
    core: $('#toolFileCore'),
    lib: $('#toolFileLib'),
    gfx: $('#toolFileGfx'),
  };
  for (const [type, input] of Object.entries(fileInputs)) {
    input?.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (file) uploadLocalTool(type, file);
    });
  }

  $('#flashPinPreset')?.addEventListener('change', (event) => {
    if (event.target.value === 'board') applyPinPreset('board', boardPins());
    else applyPinPreset('custom', readPins());
    updateButtons();
  });
  $('#flashNoRst')?.addEventListener('change', () => {
    applyPinPreset($('#flashPinPreset').value, readPins());
    updateButtons();
  });
  $('#flashModule')?.addEventListener('change', () => {
    writeStore(STORAGE_KEYS.module, currentModule());
    const storedPsram = readStore(STORAGE_KEYS.psram);
    syncPsramSwitch(storedPsram || moduleInfo().defaultPsram || '');
    writeStore(STORAGE_KEYS.psram, currentPsram() === 'none' ? 'off' : 'on');
    if (currentModule() === 'waveshare_amoled216') {
      const driver = $('#flashDriver');
      if (driver) driver.value = 'co5300';
      writeStore(STORAGE_KEYS.driver, 'co5300');
      const resolution = $('#flashResolution');
      if (resolution) resolution.value = '480x480';
      writeStore(STORAGE_KEYS.resolution, '480x480');
      const colorOrder = $('#flashColorOrder');
      if (colorOrder) colorOrder.value = 'rgb';
      writeStore(STORAGE_KEYS.colorOrder, 'rgb');
    }
    // Waveshare AMOLED 默认上下镜像；其他模组默认左右镜像。
    const mirrorMode = $('#flashMirrorMode');
    if (mirrorMode) mirrorMode.value = currentModule() === 'waveshare_amoled216' ? 'y' : 'x';
    syncModuleUi({ applyPins: true, applyPsram: false });
    state.status = null;
    updateButtons();
    refreshStatus();
  });
  $('#flashPsramInfo')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const popover = $('#flashPsramPopover');
    const button = $('#flashPsramInfo');
    if (!popover || !button) return;
    const open = popover.hidden;
    popover.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (event) => {
    const popover = $('#flashPsramPopover');
    const button = $('#flashPsramInfo');
    if (!popover || popover.hidden) return;
    if (popover.contains(event.target) || button?.contains(event.target)) return;
    popover.hidden = true;
    button?.setAttribute('aria-expanded', 'false');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const popover = $('#flashPsramPopover');
    if (!popover || popover.hidden) return;
    popover.hidden = true;
    $('#flashPsramInfo')?.setAttribute('aria-expanded', 'false');
    event.stopPropagation();
  }, true);
  $('#flashPsram')?.addEventListener('change', () => {
    writeStore(STORAGE_KEYS.psram, currentPsram() === 'none' ? 'off' : 'on');
    refreshPsramState();
    updateButtons();
  });
  $('#flashCoreVersion')?.addEventListener('change', () => {
    writeStore(STORAGE_KEYS.coreVersion, $('#flashCoreVersion').value);
    state.status = null;
    refreshStatus();
  });
  $('#flashMirrorCn')?.addEventListener('change', () => {
    writeStore(STORAGE_KEYS.mirrorCn, currentMirrorCn() ? '1' : '0');
    state.status = null;
    updateButtons();
    refreshStatus();
  });
  $('#flashDriver')?.addEventListener('change', () => {
    writeStore(STORAGE_KEYS.driver, currentDriver());
    if (currentDriver() === 'co5300') {
      const resolution = $('#flashResolution');
      if (resolution) resolution.value = '480x480';
      writeStore(STORAGE_KEYS.resolution, '480x480');
      const colorOrder = $('#flashColorOrder');
      if (colorOrder) {
        colorOrder.value = 'rgb';
        writeStore(STORAGE_KEYS.colorOrder, 'rgb');
      }
    }
    updateButtons();
  });
  $('#flashResolution')?.addEventListener('change', () => {
    writeStore(STORAGE_KEYS.resolution, currentResolution());
  });
  $('#flashSceneList')?.addEventListener('change', () => {
    persistScenes();
    updateSceneSummary();
    updateButtons();
  });
  $('#flashSceneSearch')?.addEventListener('input', filterSceneList);
  $('#flashScenesAll')?.addEventListener('click', () => setAllScenes(true));
  $('#flashScenesNone')?.addEventListener('click', () => setAllScenes(false));
  $('#flashSpi')?.addEventListener('change', () => {
    writeStore(STORAGE_KEYS.spi, $('#flashSpi').value);
  });
  $('#flashFps')?.addEventListener('input', (event) => {
    $('#flashFpsValue').textContent = `${event.target.value} fps`;
    setFill(event.target);
  });
  $('#flashBrightness')?.addEventListener('input', (event) => {
    $('#flashBrightnessValue').textContent = `${event.target.value}%`;
    setFill(event.target);
  });

  setFill($('#flashFps'));
  setFill($('#flashBrightness'));
  applyPinPreset('board', boardPins());
  return { flashScene };
}
