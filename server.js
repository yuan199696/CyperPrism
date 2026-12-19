/**
 * CyberPrism — static manager + local one-click flasher.
 *
 *   npm start          → http://localhost:3000
 *   HOST=0.0.0.0 npm start
 *
 * The flasher runs on this machine (it needs USB + a toolchain). The browser
 * only talks to these local /api/flash endpoints; the app manager itself still
 * talks to the ESP8266 directly.
 */
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');

const ROOT = path.join(__dirname, 'web');
const PROJECT = __dirname;
const APPS_DIR = path.join(PROJECT, 'apps');
const FIRMWARE_DIR = path.join(PROJECT, 'firmware', 'CyberPrism');
const SCENES_DIR = path.join(FIRMWARE_DIR, 'src', 'scenes');
const ELEMENTS_JS_ROOT = path.join(APPS_DIR, 'elements');
const ELEMENTS_CPP_ROOT = path.join(SCENES_DIR, 'elements');
const { collectSources, importSources } = require('./element-package-server.js');
const { refreshMetadata, importRemoteElement, readImportedRecords, recordImported, checkImportedUpdates } = require('./remote-elements.js');
const { refreshSceneMetadata, importRemoteScene, readSceneImportedRecords, recordSceneImported, removeImportedScene, checkSceneImportedUpdates } = require('./remote-scenes.js');
const { ENCLOSURES_DIR, createDesign, listDesigns, listLibrary } = require('./enclosure-generator.js');
const { listWaveshareLibrary } = require('./waveshare-216-enclosure.js');
const { handleAiApi } = require('./ai-creative-server.js');
const SCENE_REGISTRY = path.join(SCENES_DIR, 'registry.cpp');
const TOOLS_DIR = path.join(PROJECT, '.tools');
const CLI_DIR = path.join(TOOLS_DIR, 'arduino-cli');
const BUILD_ROOT = path.join(PROJECT, '.build');
const BUILD_DIR = path.join(BUILD_ROOT, 'CyberPrism');
const OUT_DIR = path.join(BUILD_ROOT, 'out');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const CORE_INDEX = 'https://arduino.esp8266.com/stable/package_esp8266com_index.json';
const CLI_FALLBACK_VERSION = '1.6.0';
const MAX_UPLOAD = 512 * 1024 * 1024;
const CACHE_CONFIG = path.join(TOOLS_DIR, 'cache-dir.json');
let cacheDir = '';

const DRIVER_SOURCES = {
  ch340: {
    name: 'CH340 / CH341',
    file: 'CH341SER.ZIP',
    url: 'https://www.wch-ic.com/download/file?id=5',
    page: 'https://www.wch-ic.com/downloads/ch341ser_zip.html',
    infNames: ['ch341ser.inf'],
  },
  cp210x: {
    name: 'CP210x',
    file: 'CP210x_Universal_Windows_Driver.zip',
    url: 'https://www.silabs.com/documents/public/software/CP210x_Universal_Windows_Driver.zip',
    page: 'https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers',
    infNames: ['silabser.inf', 'cp210x.inf'],
  },
};

/** 常用 USB 串口驱动；installable 表示支持网页一键安装（Windows） */
const SERIAL_DRIVER_TYPES = [
  { id: 'ch340', name: 'CH340 / CH341（WCH）', page: DRIVER_SOURCES.ch340.page, installable: true },
  { id: 'ch343', name: 'CH343 / CH9102（WCH）', page: 'https://www.wch-ic.com/downloads/CH343SER_ZIP.html', installable: false },
  { id: 'cp210x', name: 'CP210x（Silicon Labs）', page: DRIVER_SOURCES.cp210x.page, installable: true },
  { id: 'ftdi', name: 'FT232 / FTDI', page: 'https://ftdichip.com/drivers/vcp-drivers/', installable: false },
  { id: 'pl2303', name: 'PL2303（Prolific）', page: 'https://www.prolific.com.tw/US/ShowProduct.aspx?p_id=225&pcid=41', installable: false },
];

const ESP32_INDEX = 'https://espressif.github.io/arduino-esp32/package_esp32_index.json';
const ESP32_CN_INDEX = 'https://git.espressif.com.cn/espressif/arduino-esp32/raw/branch/gh-pages/package_esp32_index_cn.json';

const ESP8266_INDEX = 'https://arduino.esp8266.com/stable/package_esp8266com_index.json';

/** 国内镜像只覆盖 ESP32 核心与工具链；ESP8266 / TFT_eSPI 仍走官方源 */
function coreIndexFor(board, mirror = false) {
  return mirror && board.core.id === 'esp32:esp32' ? ESP32_CN_INDEX : board.core.index;
}

function coreVersionFor(board, version = '', mirror = false) {
  const base = String(version || board.core.version || '').trim();
  if (mirror && board.core.id === 'esp32:esp32' && base && !/-cn$/i.test(base)) {
    return `${base}-cn`;
  }
  return base;
}

function normalizeCoreVersion(version) {
  return String(version || '').replace(/-cn$/i, '');
}

const CORE_ESP8266 = {
  id: 'esp8266:esp8266',
  name: 'ESP8266 core',
  index: ESP8266_INDEX,
};

const CORE_ESP32 = {
  id: 'esp32:esp32',
  name: 'ESP32 core',
  index: ESP32_INDEX,
};

/**
 * 芯片家族：决定 FQBN、核心、默认接线与引脚限制。
 * 模组只是同一家族的不同封装 / 天线 / 存储配置。
 */
const CHIP_FAMILIES = {
  esp8266: {
    id: 'esp8266',
    chip: 'ESP8266',
    group: 'ESP8266 模组',
    coreId: CORE_ESP8266.id,
    coreName: CORE_ESP8266.name,
    coreIndex: CORE_ESP8266.index,
    coreVersion: '3.1.2',
    minCore: '',
    fqbn: 'esp8266:esp8266:nodemcuv2',
    pins: { mosi: 13, sclk: 14, cs: 15, dc: 0, rst: 4 },
    pinsNote: 'SCLK D5 / MOSI D7 / CS D8 / DC D3 / RST D2',
    pinRules: { max: 16, reserved: [[6, 11]], note: 'GPIO6–11（Flash 专用）' },
  },
  esp32: {
    id: 'esp32',
    chip: 'ESP32',
    group: 'ESP32 模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '2.0.17',
    minCore: '',
    fqbn: 'esp32:esp32:esp32',
    pins: { mosi: 23, sclk: 18, cs: 15, dc: 2, rst: 4 },
    pinsNote: 'SCLK 18 / MOSI 23 / CS 15 / DC 2 / RST 4',
    pinRules: { max: 39, reserved: [[6, 11], [34, 39]], note: 'GPIO6–11（Flash 专用）、GPIO34–39（仅输入）' },
  },
  esp32s2: {
    id: 'esp32s2',
    chip: 'ESP32-S2',
    group: 'ESP32-S2 模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '2.0.17',
    minCore: '',
    fqbn: 'esp32:esp32:esp32s2',
    pins: { mosi: 35, sclk: 36, cs: 34, dc: 33, rst: 38 },
    pinsNote: 'SCLK 36 / MOSI 35 / CS 34 / DC 33 / RST 38',
    pinRules: { max: 45, reserved: [[26, 32], [19, 20]], note: 'GPIO26–32（Flash）、GPIO19–20（原生 USB）' },
  },
  esp32s3: {
    id: 'esp32s3',
    chip: 'ESP32-S3',
    group: 'ESP32-S3 模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '2.0.17',
    minCore: '',
    fqbn: 'esp32:esp32:esp32s3',
    pins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8 },
    pinsNote: 'SCLK 12 / MOSI 11 / CS 10 / DC 9 / RST 8',
    pinRules: { max: 48, reserved: [[19, 20], [26, 37]], note: 'GPIO19–20（USB）、GPIO26–37（Flash / PSRAM）' },
  },
  esp32c3: {
    id: 'esp32c3',
    chip: 'ESP32-C3',
    group: 'ESP32-C3 模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '2.0.17',
    minCore: '',
    fqbn: 'esp32:esp32:esp32c3',
    pins: { mosi: 6, sclk: 4, cs: 7, dc: 10, rst: 5 },
    pinsNote: 'SCLK 4 / MOSI 6 / CS 7 / DC 10 / RST 5',
    pinRules: { max: 21, reserved: [[12, 17], [18, 19]], note: 'GPIO12–17（Flash）、GPIO18–19（原生 USB）' },
  },
  esp32c2: {
    id: 'esp32c2',
    chip: 'ESP32-C2 / ESP8684',
    group: 'ESP32-C2（ESP8684）模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '3.3.13',
    minCore: '3.0.7',
    fqbn: 'esp32:esp32:esp32c2',
    pins: { mosi: 5, sclk: 4, cs: 6, dc: 7, rst: 10 },
    pinsNote: 'SCLK 4 / MOSI 5 / CS 6 / DC 7 / RST 10',
    pinRules: { max: 20, reserved: [[11, 17]], note: 'GPIO11–17（Flash）' },
  },
  esp32c6: {
    id: 'esp32c6',
    chip: 'ESP32-C6',
    group: 'ESP32-C6 模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '3.3.13',
    minCore: '3.0.7',
    fqbn: 'esp32:esp32:esp32c6',
    pins: { mosi: 7, sclk: 6, cs: 10, dc: 11, rst: 15 },
    pinsNote: 'SCLK 6 / MOSI 7 / CS 10 / DC 11 / RST 15',
    pinRules: { max: 30, reserved: [[12, 13], [24, 30]], note: 'GPIO12–13（USB）、GPIO24–30（Flash）' },
  },
  esp32h2: {
    id: 'esp32h2',
    chip: 'ESP32-H2',
    group: 'ESP32-H2 模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '3.3.13',
    minCore: '3.0.7',
    fqbn: 'esp32:esp32:esp32h2',
    pins: { mosi: 5, sclk: 4, cs: 7, dc: 8, rst: 10 },
    pinsNote: 'SCLK 4 / MOSI 5 / CS 7 / DC 8 / RST 10',
    pinRules: { max: 27, reserved: [[26, 27]], note: 'GPIO26–27（原生 USB）' },
  },
  esp32c5: {
    id: 'esp32c5',
    chip: 'ESP32-C5',
    group: 'ESP32-C5 模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '4.0.0',
    minCore: '4.0.0',
    fqbn: 'esp32:esp32:esp32c5',
    pins: { mosi: 5, sclk: 4, cs: 6, dc: 7, rst: 8 },
    pinsNote: 'SCLK 4 / MOSI 5 / CS 6 / DC 7 / RST 8',
    pinRules: { max: 28, reserved: [[12, 17]], note: 'GPIO12–17（Flash）' },
  },
  esp32c61: {
    id: 'esp32c61',
    chip: 'ESP32-C61',
    group: 'ESP32-C61 模组',
    coreId: CORE_ESP32.id,
    coreName: CORE_ESP32.name,
    coreIndex: CORE_ESP32.index,
    coreVersion: '4.0.0',
    minCore: '4.0.0',
    fqbn: 'esp32:esp32:esp32c61',
    pins: { mosi: 5, sclk: 4, cs: 6, dc: 7, rst: 8 },
    pinsNote: 'SCLK 4 / MOSI 5 / CS 6 / DC 7 / RST 8',
    pinRules: { max: 30, reserved: [[12, 17], [24, 30]], note: 'GPIO12–17（Flash）、GPIO24–30（Flash / PSRAM）' },
  },
};

function coreRelease(family, version) {
  if (family.id === 'esp8266') return 'https://github.com/esp8266/Arduino/releases/latest';
  return `https://github.com/espressif/arduino-esp32/releases/tag/${version}`;
}

/* 新一代系列在对应核心支持前先作为占位项列出 */
CHIP_FAMILIES.esp32s31 = {
  ...CHIP_FAMILIES.esp32s3,
  id: 'esp32s31',
  chip: 'ESP32-S31',
  group: 'ESP32-S',
  fqbn: 'esp32:esp32:esp32s31',
  coreVersion: '4.0.0',
  minCore: '4.0.0',
};
CHIP_FAMILIES.esp32e22 = {
  ...CHIP_FAMILIES.esp32,
  id: 'esp32e22',
  chip: 'ESP32-E22',
  group: 'ESP32-E',
  fqbn: 'esp32:esp32:esp32e22',
  coreVersion: '4.0.0',
  minCore: '4.0.0',
};
CHIP_FAMILIES.esp32h4 = {
  ...CHIP_FAMILIES.esp32h2,
  id: 'esp32h4',
  chip: 'ESP32-H4',
  group: 'ESP32-H',
  fqbn: 'esp32:esp32:esp32h4',
  coreVersion: '4.0.0',
  minCore: '4.0.0',
};
CHIP_FAMILIES.esp32h21 = {
  ...CHIP_FAMILIES.esp32h2,
  id: 'esp32h21',
  chip: 'ESP32-H21',
  group: 'ESP32-H',
  fqbn: 'esp32:esp32:esp32h21',
  coreVersion: '4.0.0',
  minCore: '4.0.0',
};

/**
 * 生成一个「模组系列」条目。
 * extra.psramOptions：该系列可选的 PSRAM 配置（FQBN 选项片段）。
 */
function seriesEntry(id, label, familyId, extra = {}) {
  const fam = CHIP_FAMILIES[familyId];
  const version = extra.coreVersion || fam.coreVersion;
  const psramOptions = extra.psramOptions || [
    { id: 'none', label: '该系列不支持 PSRAM', fqbn: '', fb: false, disabled: true },
  ];
  return {
    id,
    label,
    group: extra.group || fam.group,
    family: familyId,
    chip: fam.chip,
    fqbn: extra.fqbn || fam.fqbn,
    core: {
      id: fam.coreId,
      name: fam.coreName,
      index: fam.coreIndex,
      version,
      release: coreRelease(fam, version),
    },
    pins: extra.pins || fam.pins,
    pinRules: extra.pinRules || fam.pinRules,
    pinsNote: extra.pinsNote || fam.pinsNote,
    minCore: extra.minCore || fam.minCore || '',
    note: extra.note || '',
    psramOptions,
    defaultPsram: extra.defaultPsram || psramOptions[0].id,
  };
}

function psramOption(id, label, fqbn, fb = false, disabled = false) {
  return { id, label, fqbn, fb: Boolean(fb), disabled: Boolean(disabled) };
}

const NO_PSRAM_OPTION = psramOption('none', '该系列不支持 PSRAM', '', false, true);

const FLASH_SERIES_GROUPS = [
  {
    key: 'esp32s',
    label: 'ESP32-S',
    items: [
      seriesEntry('esp32s31', 'ESP32-S31', 'esp32s31', {
        group: 'ESP32-S',
        note: '需要 ESP32 核心 4.0.0（如官方核心已支持）',
        psramOptions: [
          NO_PSRAM_OPTION,
          psramOption('opi', '8MB PSRAM（OPI）', 'FlashSize=16M,PSRAM=opi'),
        ],
      }),
      seriesEntry('esp32s3', 'ESP32-S3', 'esp32s3', {
        group: 'ESP32-S',
        psramOptions: [
          psramOption('none', '无 PSRAM（4MB Flash）', 'FlashSize=4M'),
          psramOption('qspi', '2MB PSRAM（QSPI，N8R2，3MB APP）', 'FlashSize=8M,PSRAM=enabled,PartitionScheme=default_8MB', true),
          psramOption('opi', '8MB PSRAM（OPI，N16R8，3MB APP）', 'FlashSize=16M,PSRAM=opi,PartitionScheme=huge_app', true),
        ],
        defaultPsram: 'opi',
      }),
      seriesEntry('waveshare_amoled216', 'Waveshare AMOLED 2.16 (CO5300)', 'esp32s3', {
        group: 'ESP32-S',
        psramOptions: [
          psramOption('opi', '8MB PSRAM (OPI, 16MB Flash)', 'FlashSize=16M,PSRAM=opi,PartitionScheme=huge_app,CDCOnBoot=cdc', true),
        ],
        defaultPsram: 'opi',
        coreVersion: '3.3.12',
        minCore: '3.3.12',
        pins: { mosi: 4, sclk: 38, cs: 12, dc: 39, rst: 39 },
        pinsNote: 'CO5300 QSPI: SCLK 38 / D0 4 / D1 5 / D2 6 / D3 7 / CS 12 / RST 39',
        note: '2.16 inch 480x480 AMOLED; scenes render 320x320 centered; CO5300 driver selected automatically.',
      }),
      seriesEntry('esp32s2', 'ESP32-S2', 'esp32s2', {
        group: 'ESP32-S',
        psramOptions: [
          psramOption('none', '无 PSRAM（4MB Flash）', 'FlashSize=4M'),
          psramOption('enabled', '有 PSRAM（WROVER，2MB）', 'FlashSize=4M,PSRAM=enabled'),
        ],
        defaultPsram: 'none',
      }),
    ],
  },
  {
    key: 'esp32c',
    label: 'ESP32-C',
    items: [
      seriesEntry('esp32c6', 'ESP32-C6', 'esp32c6', { group: 'ESP32-C', psramOptions: [NO_PSRAM_OPTION] }),
      seriesEntry('esp32c61', 'ESP32-C61', 'esp32c61', {
        group: 'ESP32-C',
        note: '需要 ESP32 核心 4.0.0（实验性）',
        psramOptions: [NO_PSRAM_OPTION],
      }),
      seriesEntry('esp32c5', 'ESP32-C5', 'esp32c5', {
        group: 'ESP32-C',
        note: '需要 ESP32 核心 4.0.0（实验性）',
        psramOptions: [NO_PSRAM_OPTION],
      }),
      seriesEntry('esp32c3', 'ESP32-C3', 'esp32c3', { group: 'ESP32-C', psramOptions: [NO_PSRAM_OPTION] }),
      seriesEntry('esp32c2', 'ESP32-C2', 'esp32c2', { group: 'ESP32-C', psramOptions: [NO_PSRAM_OPTION] }),
    ],
  },
  {
    key: 'esp32e',
    label: 'ESP32-E',
    items: [
      seriesEntry('esp32e22', 'ESP32-E22', 'esp32e22', {
        group: 'ESP32-E',
        note: '需要 ESP32 核心 4.0.0（如官方核心已支持）',
        psramOptions: [NO_PSRAM_OPTION],
      }),
    ],
  },
  {
    key: 'esp32h',
    label: 'ESP32-H',
    items: [
      seriesEntry('esp32h4', 'ESP32-H4', 'esp32h4', {
        group: 'ESP32-H',
        note: '需要 ESP32 核心 4.0.0（如官方核心已支持）',
        psramOptions: [NO_PSRAM_OPTION],
      }),
      seriesEntry('esp32h21', 'ESP32-H21', 'esp32h21', {
        group: 'ESP32-H',
        note: '需要 ESP32 核心 4.0.0（如官方核心已支持）',
        psramOptions: [NO_PSRAM_OPTION],
      }),
      seriesEntry('esp32h2', 'ESP32-H2', 'esp32h2', { group: 'ESP32-H', psramOptions: [NO_PSRAM_OPTION] }),
    ],
  },
  {
    key: 'esp32',
    label: 'ESP32',
    items: [
      seriesEntry('esp32', 'ESP32', 'esp32', {
        group: 'ESP32',
        psramOptions: [
          psramOption('none', '无 PSRAM（4MB Flash）', 'FlashSize=4M'),
          psramOption('enabled', '有 PSRAM（WROVER，8MB）', 'FlashSize=4M,PSRAM=enabled'),
        ],
        defaultPsram: 'none',
      }),
    ],
  },
  {
    key: 'esp8266',
    label: 'ESP8266',
    items: [
      seriesEntry('esp8266', 'ESP8266', 'esp8266', { group: 'ESP8266', psramOptions: [NO_PSRAM_OPTION] }),
    ],
  },
];

const FLASH_MODULES = {};
const FLASH_SERIES_LIST = [];
for (const group of FLASH_SERIES_GROUPS) {
  for (const item of group.items) {
    FLASH_MODULES[item.id] = item;
    FLASH_SERIES_LIST.push(item);
  }
}

/** 旧版开发板 / 模组 id → 新系列 id */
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
  if (key.startsWith('esp32solo') || key.startsWith('esp32wrover') || key.startsWith('pico32')) return 'esp32';
  if (key.startsWith('esp32')) return 'esp32';
  return '';
}

/** 旧版模组 id / 存储配置 → PSRAM 选项提示 */
function legacyPsramHint(id) {
  const key = String(id || '').toLowerCase();
  if (!key) return '';
  if (/n32r8|n16r8|wroom-2|opi/.test(key)) return 'opi';
  if (/n8r2|qspi/.test(key)) return 'qspi';
  if (/wrover|psram|enabled/.test(key)) return 'enabled';
  if (/n4|n8|n16|plain|default/.test(key)) return 'none';
  return '';
}

/** 返回 { series, psram } */
function resolveModuleSelection(id, psramId = '') {
  const key = String(id || '').trim();
  const series = FLASH_MODULES[key] || FLASH_MODULES[legacySeriesId(key)] || FLASH_MODULES.esp32s3;
  const ids = series.psramOptions.map((option) => option.id);
  let choice = String(psramId || '').trim();
  if (!ids.includes(choice)) choice = legacyPsramHint(key);
  if (!ids.includes(choice)) choice = series.defaultPsram;
  const option = series.psramOptions.find((item) => item.id === choice) || series.psramOptions[0];
  return { series, psram: option };
}

/** 兼容旧调用：只要系列对象 */
function resolveModule(id) {
  return resolveModuleSelection(id).series;
}

function moduleDefaults(id = 'esp32s3', psramId = '') {
  const { series, psram } = resolveModuleSelection(id, psramId);
  return {
    module: series.id,
    label: series.label,
    chip: series.chip,
    group: series.group,
    psram: psram.id,
    psramLabel: psram.label,
    psramOptions: series.psramOptions,
    fqbn: psram.fqbn ? `${series.fqbn}:${psram.fqbn}` : series.fqbn,
    pins: { ...series.pins },
    pinRules: { ...series.pinRules },
    pinsNote: series.pinsNote,
    framebuffer: Boolean(psram.fb),
    minCore: series.minCore,
    coreName: series.core.name,
    coreVersion: series.core.version,
    note: series.note,
  };
}

/* ------------------------------- 显示驱动 ------------------------------- */

/** 分辨率与驱动解耦：任何驱动都可以选任意分辨率 */
const FLASH_RESOLUTIONS = [
  { id: '320x320', label: '320×320（1.54″ IPS）', width: 320, height: 320 },
  { id: '480x480', label: '480×480（2.16″ AMOLED）', width: 480, height: 480 },
  { id: '320x480', label: '320×480（3.5″ / 4.0″）', width: 320, height: 480 },
  { id: '480x320', label: '480×320（3.5″ 横屏）', width: 480, height: 320 },
  { id: '240x320', label: '240×320（2.4″ / 2.8″）', width: 240, height: 320 },
  { id: '240x240', label: '240×240（1.3″ IPS / 圆形 1.28″）', width: 240, height: 240 },
  { id: '170x320', label: '170×320（1.9″ IPS）', width: 170, height: 320 },
  { id: '128x160', label: '128×160（1.8″）', width: 128, height: 160 },
  { id: '80x160', label: '80×160（0.96″ IPS）', width: 80, height: 160 },
];

const DISPLAY_DRIVER_PRESETS = [
  { id: 'co5300', name: 'CO5300 AMOLED（QSPI）', macro: 'CO5300_DRIVER' },
  { id: 'st7796', name: 'ST7796', macro: 'ST7796_DRIVER' },
  { id: 'ili9341', name: 'ILI9341', macro: 'ILI9341_DRIVER' },
  { id: 'st7789', name: 'ST7789', macro: 'ST7789_DRIVER' },
  { id: 'st7735', name: 'ST7735', macro: 'ST7735_DRIVER' },
  { id: 'ili9488', name: 'ILI9488', macro: 'ILI9488_DRIVER' },
  { id: 'gc9a01', name: 'GC9A01', macro: 'GC9A01_DRIVER' },
];

const DISPLAY_DRIVERS = DISPLAY_DRIVER_PRESETS.map((driver) => driver.macro.replace(/_DRIVER$/, ''));

/** 旧版「显示驱动 / 分辨率」字段兼容 */
const LEGACY_DISPLAY_IDS = {
  co5300: ['co5300', '480x480'],
  st7796: ['st7796', '320x320'],
  st7796_480: ['st7796', '320x480'],
  ili9341: ['ili9341', '240x320'],
  st7789_240: ['st7789', '240x240'],
  st7789_320: ['st7789', '240x320'],
  st7735: ['st7735', '128x160'],
  ili9488: ['ili9488', '320x480'],
  gc9a01: ['gc9a01', '240x240'],
};

function resolveDisplay(driverId, resolutionId, legacyId) {
  let driver = DISPLAY_DRIVER_PRESETS.find((item) => item.id === driverId);
  let resolution = FLASH_RESOLUTIONS.find((item) => item.id === resolutionId);
  if (!driver && legacyId && LEGACY_DISPLAY_IDS[legacyId]) {
    const [legacyDriver, legacyResolution] = LEGACY_DISPLAY_IDS[legacyId];
    driver = DISPLAY_DRIVER_PRESETS.find((item) => item.id === legacyDriver);
    if (!resolution) resolution = FLASH_RESOLUTIONS.find((item) => item.id === legacyResolution);
  }
  if (!driver) driver = DISPLAY_DRIVER_PRESETS.find((item) => item.id === 'st7796') || DISPLAY_DRIVER_PRESETS[0];
  if (!resolution) resolution = FLASH_RESOLUTIONS.find((item) => item.id === '320x320') || FLASH_RESOLUTIONS[0];
  // CO5300 是固定的 480x480 AMOLED 面板，避免选错分辨率导致只画一角。
  if (driver.id === 'co5300') {
    resolution = FLASH_RESOLUTIONS.find((item) => item.id === '480x480') || resolution;
  }
  return {
    driver: driver.id,
    driverName: driver.name,
    driverMacro: driver.macro,
    resolution: resolution.id,
    resolutionLabel: resolution.label,
    width: resolution.width,
    height: resolution.height,
    displayId: `${driver.id}_${resolution.id}`,
    displayName: `${driver.name} ${resolution.label}`,
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.stl': 'model/stl',
  '.3mf': 'model/3mf',
  '.md': 'text/markdown; charset=utf-8',
};

/* ------------------------------- small utils ------------------------------- */

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendJSON(res, status, obj) {
  send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8');
}

function readJSON(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 256 * 1024) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function readJSONLarge(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 64 * 1024 * 1024) {
        reject(new Error('元素包请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function findOnPath(name) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      try {
        if (fs.existsSync(candidate)) return candidate;
      } catch {
        /* ignore */
      }
    }
  }
  return null;
}

function findCli() {
  const custom = process.env.ARDUINO_CLI_PATH;
  if (custom && fs.existsSync(custom)) return custom;
  const local = path.join(CLI_DIR, process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli');
  if (fs.existsSync(local)) return local;
  return findOnPath('arduino-cli');
}

function runCapture(cmd, args, timeout = 25000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 6 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ ok: !error, stdout: stdout || '', stderr: stderr || '', error });
    });
  });
}

function safeJSON(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function findFileRecursive(dir, name, depth = 2) {
  if (depth < 0) return null;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === name) return full;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = findFileRecursive(path.join(dir, entry.name), name, depth - 1);
    if (found) return found;
  }
  return null;
}

function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/* -------------------------------- app catalog ------------------------------ */

const APP_TRASH_FILE = path.join(APPS_DIR, '.deleted.json');

function loadDeletedApps() {
  try {
    const data = JSON.parse(fs.readFileSync(APP_TRASH_FILE, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function saveDeletedApps(map) {
  fs.mkdirSync(APPS_DIR, { recursive: true });
  fs.writeFileSync(APP_TRASH_FILE, JSON.stringify(map, null, 2), 'utf8');
}

function appSourceFile(dir) {
  try {
    const files = fs.readdirSync(dir);
    const sceneFile = files.find((file) => /^SCENE[A-Za-z0-9]{16}\.js$/.test(file));
    if (sceneFile) return sceneFile;
    if (files.includes('app.js')) return 'app.js';
  } catch {
    /* ignore */
  }
  return '';
}

function listDeletedApps() {
  const map = loadDeletedApps();
  return Object.entries(map)
    .map(([id, meta]) => ({
      id,
      url: `/apps/${id}/${(meta && meta.file) || 'app.js'}`,
      deletedAt: Number(meta && meta.deletedAt) || 0,
    }))
    .sort((a, b) => b.deletedAt - a.deletedAt);
}

function listApps() {
  let entries = [];
  try {
    entries = fs.readdirSync(APPS_DIR, { withFileTypes: true });
  } catch {
    return [];
  }
  const deleted = loadDeletedApps();
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.startsWith('_'))
    .filter((entry) => !deleted[entry.name])
    .map((entry) => {
      const file = appSourceFile(path.join(APPS_DIR, entry.name));
      return file ? { id: entry.name, url: `/apps/${entry.name}/${file}` } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));
}

async function handleAppPublish(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSON(req);
    const id = String(body.id || '').trim().toLowerCase();
    const code = String(body.code || '');
    const overwrite = body.overwrite === true;
    const sceneUid = String(body.sceneUid || '').trim();

    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id)) {
      throw Object.assign(new Error('应用 id 只能包含小写字母、数字、- 和 _，1–32 位'), { status: 400 });
    }
    if (sceneUid && !/^SCENE[A-Za-z0-9]{16}$/.test(sceneUid)) {
      throw Object.assign(new Error('场景 UID 格式错误'), { status: 400 });
    }
    if (!code.trim()) throw Object.assign(new Error('代码不能为空'), { status: 400 });
    if (Buffer.byteLength(code) > 200 * 1024) {
      throw Object.assign(new Error('代码超过 200KB，请精简后再发布'), { status: 400 });
    }
    if (code.includes('\u0000')) throw Object.assign(new Error('代码包含非法字符'), { status: 400 });

    const dir = path.join(APPS_DIR, id);
    const existingFile = appSourceFile(dir);
    const fileName = sceneUid ? `${sceneUid}.js` : (existingFile || 'app.js');
    const file = path.join(dir, fileName);
    if (existingFile && !overwrite) {
      throw Object.assign(new Error(`应用 ${id} 已存在，请勾选覆盖或换一个 id`), { status: 409 });
    }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, code, 'utf8');
    for (const old of ['app.js']) {
      if (old !== fileName) {
        try { fs.rmSync(path.join(dir, old), { force: true }); } catch { /* ignore */ }
      }
    }
    if (sceneUid) {
      for (const name of fs.readdirSync(dir)) {
        if (name !== fileName && /^SCENE[A-Za-z0-9]{16}\.js$/.test(name)) {
          try { fs.rmSync(path.join(dir, name), { force: true }); } catch { /* ignore */ }
        }
      }
    }

    const deleted = loadDeletedApps();
    if (deleted[id]) {
      delete deleted[id];
      saveDeletedApps(deleted);
    }

    return sendJSON(res, 200, {
      ok: true,
      id,
      path: `apps/${id}/${fileName}`,
      url: `/apps/${id}/${fileName}`,
      overwrite,
    });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '发布失败' });
  }
}

async function handleAppDelete(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSON(req);
    const id = String(body.id || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id)) {
      throw Object.assign(new Error('应用 id 不合法'), { status: 400 });
    }
    const file = appSourceFile(path.join(APPS_DIR, id));
    if (!file) {
      throw Object.assign(new Error(`找不到应用 ${id}`), { status: 404 });
    }
    const map = loadDeletedApps();
    map[id] = { deletedAt: Date.now(), file };
    saveDeletedApps(map);
    return sendJSON(res, 200, { ok: true, id });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '删除应用失败' });
  }
}

async function handleAppRestore(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSON(req);
    const id = String(body.id || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id)) {
      throw Object.assign(new Error('应用 id 不合法'), { status: 400 });
    }
    const map = loadDeletedApps();
    if (!map[id]) {
      throw Object.assign(new Error('回收站里没有这个应用'), { status: 404 });
    }
    const file = appSourceFile(path.join(APPS_DIR, id));
    if (!file) {
      throw Object.assign(new Error(`应用 ${id} 的文件已不存在`), { status: 404 });
    }
    delete map[id];
    saveDeletedApps(map);
    return sendJSON(res, 200, { ok: true, id, url: `/apps/${id}/${file}` });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '恢复应用失败' });
  }
}

/* -------------------------------- firmware scenes -------------------------------- */

const SCENE_UID_BY_ID = {
  aquarium: 'SCENEEeMxo8uE5y2P4hBG',
  rain: 'SCENEdegiidFCIYCfbiAC',
  starfield: 'SCENEjTm4iEQPVMTQ57AL',
  rings: 'SCENEScLpaeMPzXljojqD',
  clock: 'SCENEGeFKdm82VvdUw6mv',
  bitmap: 'SCENE6C51xGadLFrGw9uM',
  lissajous: 'SCENEVAKL0sWuPHNaMN3V',
  snow: 'SCENErv3MPfBj2phg18gn',
  linefish: 'SCENEl24HEbzIIXvDOKob',
  butterfly: 'SCENEBflyHoloFull2026',
  'my-scene': 'SCENEZuBXsTdE83rRVGuX',
  'prism-core': 'SCENEPrismCore3D2026X',
};
const SCENE_ID_BY_UID = Object.fromEntries(Object.entries(SCENE_UID_BY_ID).map(([id, uid]) => [uid, id]));

const SCENE_META = {
  [SCENE_UID_BY_ID.aquarium]: { sceneId: 'aquarium', name: '深海鱼缸', category: '动态', tags: ['鱼', '水族', '深海'] },
  [SCENE_UID_BY_ID.rain]: { sceneId: 'rain', name: '数据雨', category: '动态', tags: ['雨', '代码', '黑客'] },
  [SCENE_UID_BY_ID.starfield]: { sceneId: 'starfield', name: '曲速星场', category: '动态', tags: ['星空', '太空', '科幻'] },
  [SCENE_UID_BY_ID.rings]: { sceneId: 'rings', name: '脉冲环', category: '几何', tags: ['几何', '脉冲'] },
  [SCENE_UID_BY_ID.clock]: { sceneId: 'clock', name: '轨道时钟', category: '时间', tags: ['时钟', '时间'] },
  [SCENE_UID_BY_ID.bitmap]: { sceneId: 'bitmap', name: '全息文字（位图）', category: '文字', tags: ['文字', '字幕'] },
  [SCENE_UID_BY_ID.lissajous]: { sceneId: 'lissajous', name: '光绘利萨茹', category: '几何', tags: ['几何', '光绘'] },
  [SCENE_UID_BY_ID.snow]: { sceneId: 'snow', name: '冬雪', category: '动态', tags: ['雪', '冬'] },
  [SCENE_UID_BY_ID.linefish]: { sceneId: 'linefish', name: '线条鱼', category: '动态', tags: ['鱼', '线条', '霓虹'] },
  [SCENE_UID_BY_ID.butterfly]: { sceneId: 'butterfly', name: '呼吸蝴蝶', category: '动态', tags: ['蝴蝶', '全息', 'IMU', '粒子'] },
  [SCENE_UID_BY_ID['prism-core']]: { sceneId: 'prism-core', name: '棱镜核心', category: '3D', tags: ['3D', '棱镜', '晶体', '科幻'] },
};

/** 同时兼容旧场景 ID 和新的场景 UID；内部统一转换为 UID。 */
function sceneUidFor(ref) {
  const value = String(ref || '').trim();
  if (/^SCENE[A-Za-z0-9]{16}$/.test(value)) return value;
  return SCENE_UID_BY_ID[value] || '';
}

function sceneDisplayId(uid, fallback = '') {
  return SCENE_ID_BY_UID[uid] || fallback || uid;
}

/** 场景源文件名：固定使用 <sceneUid>.cpp。 */

/**
 * 场景源文件名：固定使用 <sceneUid>.cpp。
 */
function sceneSourceFileName(uid) {
  return `${uid}.cpp`;
}

/** 按 UID 查找场景源文件；兼容旧的 <uid>.cpp。 */
function findSceneSourcePath(uid) {
  if (!uid) return '';
  try {
    const files = fs.readdirSync(SCENES_DIR).filter((file) => file.endsWith('.cpp'));
    const exact = files.find((file) => file === `${uid}.cpp`);
    if (exact) return path.join(SCENES_DIR, exact);
    const suffix = `_${uid}.cpp`;
    const match = files.find((file) => file.endsWith(suffix));
    return match ? path.join(SCENES_DIR, match) : '';
  } catch {
    return '';
  }
}

const SCENE_TRASH_DIR = path.join(FIRMWARE_DIR, '.scene-trash');
const SCENE_STATE_FILE = path.join(FIRMWARE_DIR, '.scene-state.json');
const SCENE_CATEGORY_FILE = path.join(FIRMWARE_DIR, '.scene-categories.json');
const DEFAULT_SCENE_CATEGORIES = ['3D', '动态', '几何', '时间', '文字', '自定义', '实验'];
const SCENE_MAX_TAGS = 8;
const SCENE_TAG_MAX_LEN = 16;
const SCENE_MAX_CATEGORIES = 3;
const SCENE_CATEGORY_MAX_LEN = 16;

/* 乐鑫官方模组芯片系列（场景的“适配模组”） */
const MODULE_GROUPS = [
  {
    id: 'esp32-s',
    label: 'ESP32-S 系列',
    modules: [
      { id: 'esp32-s31', label: 'ESP32-S31' },
      { id: 'esp32-s3', label: 'ESP32-S3' },
      { id: 'esp32-s2', label: 'ESP32-S2' },
    ],
  },
  {
    id: 'esp32-c',
    label: 'ESP32-C 系列',
    modules: [
      { id: 'esp32-c6', label: 'ESP32-C6' },
      { id: 'esp32-c61', label: 'ESP32-C61' },
      { id: 'esp32-c5', label: 'ESP32-C5' },
      { id: 'esp32-c3', label: 'ESP32-C3' },
      { id: 'esp32-c2', label: 'ESP32-C2' },
    ],
  },
  {
    id: 'esp32-e',
    label: 'ESP32-E 系列',
    modules: [{ id: 'esp32-e22', label: 'ESP32-E22' }],
  },
  {
    id: 'esp32-h',
    label: 'ESP32-H 系列',
    modules: [
      { id: 'esp32-h4', label: 'ESP32-H4' },
      { id: 'esp32-h21', label: 'ESP32-H21' },
      { id: 'esp32-h2', label: 'ESP32-H2' },
    ],
  },
  {
    id: 'esp32-p',
    label: 'ESP32-P 系列',
    modules: [{ id: 'esp32-p4', label: 'ESP32-P4' }],
  },
  {
    id: 'esp32',
    label: 'ESP32 系列',
    modules: [{ id: 'esp32', label: 'ESP32' }],
  },
  {
    id: 'esp8266',
    label: 'ESP8266 系列',
    modules: [{ id: 'esp8266', label: 'ESP8266' }],
  },
];

const MODULE_LABELS = new Map();
for (const group of MODULE_GROUPS) {
  for (const mod of group.modules) MODULE_LABELS.set(mod.id, mod.label);
}

/* 固件当前支持的核心：默认适配模组 */
const DEFAULT_SCENE_MODULES = ['esp32-s3', 'esp32', 'esp8266'];
const MAX_SCENE_MODULES = 20;

function moduleDefs(ids) {
  const out = [];
  const seen = new Set();
  for (const id of Array.isArray(ids) ? ids : []) {
    const key = String(id || '').trim();
    if (!key || seen.has(key) || !MODULE_LABELS.has(key)) continue;
    seen.add(key);
    out.push({ id: key, label: MODULE_LABELS.get(key) });
  }
  return out;
}

function sanitizeSceneModules(input) {
  const raw = Array.isArray(input) ? input : [];
  const ids = [];
  const seen = new Set();
  for (const item of raw) {
    const id = String(item || '').trim().toLowerCase();
    if (!id || seen.has(id) || !MODULE_LABELS.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_SCENE_MODULES) break;
  }
  if (raw.length && !ids.length) {
    throw Object.assign(new Error('没有有效的适配模组'), { status: 400 });
  }
  return ids;
}

function sceneModulesOf(state, id) {
  const entry = state[id];
  const ids = entry && Array.isArray(entry.modules) ? entry.modules : DEFAULT_SCENE_MODULES;
  return moduleDefs(ids);
}

function migrateSceneStateKeys(state) {
  let changed = false;
  const next = {};
  for (const [key, entry] of Object.entries(state)) {
    const uid = sceneUidFor(key);
    if (uid) {
      if (uid !== key) changed = true;
      next[uid] = entry;
    } else if (/^SCENE[A-Za-z0-9]{16}$/.test(key)) {
      next[key] = entry;
    }
  }
  return { state: next, changed };
}

function loadSceneState() {
  try {
    const data = JSON.parse(fs.readFileSync(SCENE_STATE_FILE, 'utf8'));
    if (!data || typeof data !== 'object') return {};
    const migrated = migrateSceneStateKeys(data);
    if (migrated.changed) {
      try {
        fs.writeFileSync(SCENE_STATE_FILE, JSON.stringify(migrated.state, null, 2), 'utf8');
      } catch {
        /* ignore */
      }
    }
    return migrated.state;
  } catch {
    return {};
  }
}

function saveSceneState(state) {
  try {
    fs.mkdirSync(FIRMWARE_DIR, { recursive: true });
    fs.writeFileSync(SCENE_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[scenes] 保存场景状态失败', err);
  }
}

function loadSceneCategoryState() {
  try {
    const raw = JSON.parse(fs.readFileSync(SCENE_CATEGORY_FILE, 'utf8'));
    const hidden = Array.isArray(raw?.hidden)
      ? raw.hidden
        .map((item) => String(item || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, SCENE_CATEGORY_MAX_LEN))
        .filter(Boolean)
      : [];
    return { hidden: [...new Set(hidden)] };
  } catch {
    return { hidden: [] };
  }
}

function saveSceneCategoryState(state) {
  try {
    fs.mkdirSync(FIRMWARE_DIR, { recursive: true });
    fs.writeFileSync(SCENE_CATEGORY_FILE, JSON.stringify({ hidden: state.hidden }, null, 2), 'utf8');
  } catch (err) {
    console.error('[scenes] 保存场景分类失败', err);
  }
}

/** 场景分类管理器数据：分类名 + 正在使用该分类的可见场景数量。 */
function listSceneCategoriesManager() {
  const categoryState = loadSceneCategoryState();
  const hidden = new Set(categoryState.hidden);
  const counts = new Map();
  for (const name of DEFAULT_SCENE_CATEGORIES) counts.set(name, 0);
  for (const scene of listScenes()) {
    if (scene.hidden) continue;
    const names = new Set(
      (Array.isArray(scene.categories) && scene.categories.length ? scene.categories : [scene.category])
        .map((item) => String(item || '').replace(/[\r\n\t]/g, ' ').trim())
        .filter(Boolean),
    );
    for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
  }
  const order = new Map(DEFAULT_SCENE_CATEGORIES.map((name, index) => [name, index]));
  const categories = [...counts.entries()]
    .filter(([name]) => !hidden.has(name))
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      const ai = order.has(a.name) ? order.get(a.name) : 999;
      const bi = order.has(b.name) ? order.get(b.name) : 999;
      return ai - bi || a.name.localeCompare(b.name, 'zh-CN');
    });
  return { categories, hidden: [...hidden], allCount: counts.size };
}

/** 把任意输入整理成最多 8 个、每个 ≤16 字的标签；去重、保持顺序。 */
function sanitizeSceneTags(input) {
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[,，、;；\s]+/)
      : [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const tag = String(item || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, SCENE_TAG_MAX_LEN);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= SCENE_MAX_TAGS) break;
  }
  return out;
}

function sanitizeSceneCategories(input, fallback = []) {
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[,，、;；]/)
      : [];
  const out = [];
  for (const item of raw) {
    const category = String(item || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, SCENE_CATEGORY_MAX_LEN);
    if (!category || out.includes(category)) continue;
    out.push(category);
    if (out.length >= SCENE_MAX_CATEGORIES) break;
  }
  if (!out.length) {
    const fallbackRaw = Array.isArray(fallback) ? fallback : [fallback];
    for (const item of fallbackRaw) {
      const category = String(item || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, SCENE_CATEGORY_MAX_LEN);
      if (!category || out.includes(category)) continue;
      out.push(category);
      if (out.length >= SCENE_MAX_CATEGORIES) break;
    }
  }
  return out.length ? out : ['自定义'];
}

function sceneCategoriesOf(state, id, fallback) {
  const entry = state[id];
  if (entry && Array.isArray(entry.categories)) return sanitizeSceneCategories(entry.categories, fallback);
  if (entry && entry.category) return sanitizeSceneCategories([entry.category], fallback);
  return sanitizeSceneCategories(fallback);
}

function sceneTagsOf(state, id, fallback) {
  const entry = state[id];
  if (entry && Array.isArray(entry.tags)) return entry.tags;
  return Array.isArray(fallback) ? fallback : [];
}

function readSceneFileMeta(filePath, fallback) {
  const meta = { sceneId: fallback.sceneId || '', name: fallback.name, category: fallback.category, categories: [], spec: '', elementIds: [], sceneUid: '' };
  try {
    const src = fs.readFileSync(filePath, 'utf8').slice(0, 6000);
    const sceneId = src.match(/@scene-id:\s*([^\n*]+)/);
    const name = src.match(/@scene-name:\s*(.+)/);
    const category = src.match(/@scene-category:\s*([^\n*]+)/);
    const spec = src.match(/@scene-spec:\s*(.+)/);
    const elementIds = src.match(/@element-ids:\s*(.+)/);
    const sceneUid = src.match(/@scene-uid:\s*(SCENE[A-Za-z0-9]{16})/);
    if (sceneId) meta.sceneId = sceneId[1].trim();
    if (name) meta.name = name[1].trim();
    if (category) {
      meta.categories = String(category[1]).split(/[,，、;；]/)
        .map((value) => value.replace(/[\r\n\t]/g, ' ').trim().slice(0, SCENE_CATEGORY_MAX_LEN))
        .filter(Boolean)
        .filter((value, index, list) => list.indexOf(value) === index)
        .slice(0, SCENE_MAX_CATEGORIES);
      if (meta.categories.length) meta.category = meta.categories[0];
    }
    if (spec) meta.spec = spec[1].trim();
    if (sceneUid) meta.sceneUid = sceneUid[1];
    if (elementIds) {
      meta.elementIds = elementIds[1]
        .trim()
        .split('|')
        .map((value) => value.trim())
        .filter(Boolean);
    }
  } catch {
    /* ignore */
  }
  return meta;
}

/** 场景展示 ID 以 state 为准，同时同步 C++ 场景头注释，保持导出/源码信息一致。 */
function writeSceneSourceDisplayId(uid, sceneId) {
  const filePath = findSceneSourcePath(uid);
  if (!filePath) return;
  const source = fs.readFileSync(filePath, 'utf8');
  const pattern = /^(\s*(?:\*\s*)?@scene-id:\s*)[^\r\n]*/m;
  if (!pattern.test(source)) return;
  const updated = source.replace(pattern, `$1${sceneId}`);
  if (updated !== source) fs.writeFileSync(filePath, updated, 'utf8');
}

function sceneUidBase(uid) {
  return `Scene${uid}`;
}

/* 场景默认排序（升序，数字越小越靠前）；用于初始顺序和首页应用排序。 */
const SCENE_DEFAULT_ORDER = {
  aquarium: 10,
  'prism-core': 15,
  rain: 20,
  starfield: 30,
  rings: 40,
  bitmap: 50,
  clock: 60,
  lissajous: 70,
  snow: 80,
  linefish: 90,
  butterfly: 95,
  custom: 100,
};

function defaultSceneOrder(id, index) {
  if (Object.prototype.hasOwnProperty.call(SCENE_DEFAULT_ORDER, id)) return SCENE_DEFAULT_ORDER[id];
  return 500 + index * 10;
}

function listScenes() {
  let text = '';
  try {
    text = fs.readFileSync(SCENE_REGISTRY, 'utf8');
  } catch {
    return [];
  }
  const ids = [];
  for (const match of text.matchAll(/\{\s*"([A-Za-z0-9_-]+)"\s*,\s*[A-Za-z0-9_]+\s*,\s*[A-Za-z0-9_]+\s*\}/g)) {
    if (!ids.includes(match[1])) ids.push(match[1]);
  }
  const state = loadSceneState();
  // 未单独设置排序的场景默认接在现有最大排序之后，避免出现 500+ 的大编号。
  let maxKnownOrder = 0;
  ids.forEach((uid, index) => {
    const stored = Number(state[uid]?.order);
    if (Number.isFinite(stored)) {
      maxKnownOrder = Math.max(maxKnownOrder, stored);
      return;
    }
    const defaults = SCENE_META[uid];
    if (defaults) {
      maxKnownOrder = Math.max(maxKnownOrder, defaultSceneOrder(defaults.sceneId, index));
    }
  });
  let nextImplicitOrder = maxKnownOrder + 1;
  const list = ids.map((uid, index) => {
    const defaults = SCENE_META[uid] || null;
    const fallback = defaults || { name: sceneDisplayId(uid), category: '自定义', tags: [], sceneId: sceneDisplayId(uid) };
    const sourcePath = findSceneSourcePath(uid);
    const meta = readSceneFileMeta(sourcePath || path.join(SCENES_DIR, `${uid}.cpp`), fallback);
    const entry = state[uid] || {};
    const hidden = Boolean(entry.deletedAt);
    const storedSceneId = String(entry.sceneId || '').trim().toLowerCase();
    const sceneId = /^[a-z0-9][a-z0-9_-]{0,31}$/.test(storedSceneId)
      ? storedSceneId
      : (meta.sceneId || defaults?.sceneId || sceneDisplayId(uid));
    const name = entry.name ? String(entry.name) : meta.name;
    const categories = sceneCategoriesOf(state, uid, meta.categories?.length ? meta.categories : (meta.category || fallback.category));
    const category = categories[0] || '自定义';
    const tags = sceneTagsOf(state, uid, defaults ? defaults.tags : meta.tags);
    const modules = sceneModulesOf(state, uid);
    const orderValue = Number(entry.order);
    const order = Number.isFinite(orderValue)
      ? orderValue
      : (defaults ? defaultSceneOrder(defaults.sceneId, index) : nextImplicitOrder++);
    const builtin = defaults
      ? (entry.builtin === undefined ? true : Boolean(entry.builtin))
      : false;
    return {
      id: uid,
      sceneUid: uid,
      sceneId,
      name,
      category,
      categories,
      tags,
      modules,
      order,
      spec: meta.spec,
      elementIds: meta.elementIds || [],
      file: sourcePath ? path.basename(sourcePath) : '',
      builtin,
      native: Boolean(defaults),
      imported: Boolean(entry.imported),
      hidden,
      modified: Boolean(
        entry.name || entry.category || entry.categories || entry.tags !== undefined || entry.modules !== undefined || entry.order !== undefined || entry.builtin !== undefined || entry.sceneId !== undefined || hidden
      ),
      deletedAt: Number(entry.deletedAt) || 0,
      defaultName: defaults ? defaults.name : '',
    };
  });
  return list.sort((a, b) => a.order - b.order || a.sceneId.localeCompare(b.sceneId));
}

/** 编译场景目录：直接读取场景库（listScenes），保证名称 / 标签 / 新增场景都是最新数据 */
function flashSceneCatalog() {
  const scenes = listScenes();
  const catalog = [];
  for (const scene of scenes) {
    if (scene.hidden || !scene.file) continue;
    const filePath = path.join(SCENES_DIR, scene.file);
    if (!fs.existsSync(filePath)) continue;
    const src = fs.readFileSync(filePath, 'utf8');
    const enterMatch = /void\s+(enter[A-Za-z0-9_]+)\s*\(\s*\)/.exec(src);
    const renderMatch = /void\s+(render[A-Za-z0-9_]+)\s*\(([^)]*)\)/.exec(src);
    if (!enterMatch || !renderMatch) continue;
    const params = renderMatch[2].trim();
    const native = SCENE_META[scene.id] || null;
    const label = scene.name && scene.name !== scene.sceneId
      ? scene.name
      : (native?.name || scene.name || scene.sceneId || scene.id);
    catalog.push({
      id: scene.id,
      sceneId: scene.sceneId || scene.id,
      label,
      category: scene.category || '',
      tags: Array.isArray(scene.tags) ? scene.tags : [],
      builtin: Boolean(scene.builtin),
      file: scene.file,
      enterFn: enterMatch[1],
      renderFn: renderMatch[1],
      params,
      hasDt: /\bdt\b/.test(params),
    });
  }
  return catalog;
}

/** 只把选中的场景写进 registry.cpp；未选中的 .cpp 会在准备构建时移除 */
function generateSceneRegistry(sceneIds) {
  const catalog = flashSceneCatalog();
  const chosen = catalog.filter((scene) => sceneIds.includes(scene.id));
  if (!chosen.length) throw new Error('请至少选择一个场景');
  const declarations = [];
  const rows = [];
  for (const scene of chosen) {
    const tickName = `tick_${scene.id}`;
    declarations.push(`void ${scene.enterFn}();`);
    declarations.push(`void ${scene.renderFn}(${scene.params});`);
    declarations.push(
      scene.hasDt
        ? `static void ${tickName}(uint32_t now, uint32_t dt) { ${scene.renderFn}(now, dt); }`
        : `static void ${tickName}(uint32_t now, uint32_t dt) { (void)dt; ${scene.renderFn}(now); }`
    );
    rows.push(`  { "${scene.id}", ${scene.enterFn}, ${tickName} },`);
  }
  let text = fs.readFileSync(SCENE_REGISTRY, 'utf8');
  const replaceBlock = (startMarker, endMarker, body) => {
    const start = text.indexOf(startMarker);
    const end = text.indexOf(endMarker);
    if (start < 0 || end < 0 || end <= start) throw new Error('场景注册表缺少构建标记');
    text = text.slice(0, start + startMarker.length) + '\n' + body + '\n' + text.slice(end);
  };
  replaceBlock('// @build-scenes-decl-start', '// @build-scenes-decl-end', declarations.join('\n'));
  replaceBlock('// @build-scenes-table-start', '// @build-scenes-table-end', rows.join('\n'));
  // 构建副本里清空 DIY 自动登记区，未选中的 DIY 场景就不会被注册；源 registry.cpp 不动
  replaceBlock('// @auto-scenes-decl-start', '// @auto-scenes-decl-end', '');
  replaceBlock('// @auto-scenes-table-start', '// @auto-scenes-table-end', '');
  return text;
}

function updateSceneRegistry(id, base, remove = false) {
  let text = fs.readFileSync(SCENE_REGISTRY, 'utf8');
  const tableRe = /(\/\/ @auto-scenes-table-start\s*\n)([\s\S]*?)(\/\/ @auto-scenes-table-end)/;
  const declRe = /(\/\/ @auto-scenes-decl-start\s*\n)([\s\S]*?)(\/\/ @auto-scenes-decl-end)/;
  const tableMatch = text.match(tableRe);
  const declMatch = text.match(declRe);
  if (!tableMatch || !declMatch) throw new Error('registry.cpp 缺少自动登记标记');

  const entries = new Map();
  for (const match of tableMatch[2].matchAll(/\{\s*"([A-Za-z0-9_-]+)"\s*,\s*([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)\s*\}/g)) {
    entries.set(match[1], { enter: match[2], render: match[3] });
  }
  if (remove) entries.delete(id);
  else entries.set(id, { enter: `enter${base}`, render: `render${base}` });

  const sorted = [...entries.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const decls = sorted.map(([, entry]) => `void ${entry.enter}();\nvoid ${entry.render}(uint32_t now, uint32_t dt);\n`).join('');
  const rows = sorted.map(([sceneId, entry]) => `  { "${sceneId}", ${entry.enter}, ${entry.render} },\n`).join('');

  text = text.replace(tableRe, `$1${rows}  $3`);
  text = text.replace(declRe, `$1${decls}$3`);
  fs.writeFileSync(SCENE_REGISTRY, text, 'utf8');
}

function parseSceneCppIdentity(source) {
  const text = String(source || '');
  return {
    sceneId: (text.match(/@scene-id:\s*([^\n*]+)/) || [])[1]?.trim() || '',
    sceneUid: (text.match(/@scene-uid:\s*(SCENE[A-Za-z0-9]{16})/) || [])[1] || '',
  };
}

function parseSceneJsIdentity(source) {
  const text = String(source || '');
  const pick = (regex) => (text.match(regex) || [])[1]?.trim() || '';
  return {
    sceneId: pick(/sceneId\s*:\s*['"]([^'"]+)['"]/),
    sceneUid: pick(/sceneUid\s*:\s*['"]([^'"]+)['"]/) || pick(/\btype\s*:\s*['"](SCENE[A-Za-z0-9]{16})['"]/),
    appId: pick(/^\s*id\s*:\s*['"]([^'"]+)['"]/m),
  };
}

function findSceneApp(sceneUid) {
  try {
    const entries = fs.readdirSync(APPS_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
      const file = appSourceFile(path.join(APPS_DIR, entry.name));
      if (!file) continue;
      const source = fs.readFileSync(path.join(APPS_DIR, entry.name, file), 'utf8');
      const identity = parseSceneJsIdentity(source);
      if (identity.sceneUid === sceneUid || file === `${sceneUid}.js`) {
        return { appId: entry.name, file, source };
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function exportScenePackage(ids) {
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (!wanted.length) throw Object.assign(new Error('请至少选择一个场景'), { status: 400 });
  if (wanted.length > 60) throw Object.assign(new Error('一次最多导出 60 个场景'), { status: 400 });
  const allScenes = listScenes();
  const scenes = [];
  const missing = [];
  for (const id of wanted) {
    const scene = allScenes.find((item) => item.id === id);
    if (!scene || scene.hidden) {
      missing.push({ id, reason: '场景不存在或已隐藏' });
      continue;
    }
    const sourcePath = findSceneSourcePath(id);
    if (!sourcePath) {
      missing.push({ id, name: scene.name, reason: '找不到 C++ 源文件' });
      continue;
    }
    const cpp = fs.readFileSync(sourcePath, 'utf8');
    const app = findSceneApp(id);
    if (!app) {
      missing.push({ id, name: scene.name, reason: '找不到对应的 JS 场景卡片' });
      continue;
    }
    scenes.push({
      sceneUid: id,
      sceneId: scene.sceneId,
      name: scene.name,
      categories: Array.isArray(scene.categories) && scene.categories.length ? scene.categories : [scene.category || '自定义'],
      tags: Array.isArray(scene.tags) ? scene.tags : [],
      order: Number(scene.order) || 0,
      builtin: Boolean(scene.builtin),
      native: Boolean(scene.native),
      appId: app.appId,
      jsFile: app.file,
      js: app.source,
      cppFile: path.basename(sourcePath),
      cpp,
    });
  }
  if (!scenes.length) {
    throw Object.assign(new Error(missing[0]?.reason || '没有可导出的场景'), { status: 400, details: missing });
  }
  return { scenes, missing };
}

function sanitizeImportAppId(value, sceneUid) {
  const fromInput = String(value || '').trim().toLowerCase();
  const fallback = `diy-${sceneUid.toLowerCase()}`;
  const candidate = fromInput || fallback;
  return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(candidate) ? candidate : fallback.slice(0, 32);
}

function patchScenePackageAppIdentity(source, appId, category) {
  let code = String(source || '');
  code = code.replace(/^(\s*)id\s*:\s*(['"])[^'"]*\2/m, `$1id: ${JSON.stringify(appId)}`);
  code = code.replace(/^(\s*)category\s*:\s*(['"])[^'"]*\2/m, `$1category: ${JSON.stringify(category)}`);
  return code;
}

function patchScenePackageCppCategories(source, categories) {
  const text = String(source || '');
  const next = categories.join(', ');
  if (/@scene-category:\s*[^\n*]*/.test(text)) {
    return text.replace(/(@scene-category:\s*)[^\n*]*/, `$1${next}`);
  }
  return text;
}

/** 生成一个当前场景库中不存在的 SCENE UID（SCENE + 16 位字母数字）。 */
function generateUniqueSceneUid(existingByUid, reservedUids) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let attempt = 0; attempt < 10000; attempt += 1) {
    let suffix = '';
    for (let i = 0; i < 16; i += 1) {
      suffix += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    const uid = `SCENE${suffix}`;
    if (SCENE_META[uid] || existingByUid.has(uid) || reservedUids.has(uid)) continue;
    reservedUids.add(uid);
    return uid;
  }
  throw Object.assign(new Error('无法生成唯一的场景 UID'), { status: 500 });
}

/** 把场景源码中的源 UID（含 URL 编码与函数名）统一改写为目标 UID。 */
function replaceScenePackageUid(source, fromUid, toUid) {
  if (!fromUid || fromUid === toUid) return String(source || '');
  let text = String(source || '').split(fromUid).join(toUid);
  const encodedFrom = encodeURIComponent(fromUid);
  if (encodedFrom !== fromUid) {
    text = text.split(encodedFrom).join(encodeURIComponent(toUid));
  }
  return text;
}

async function handleSceneExport(req, res) {
  try {
    const body = await readJSON(req);
    const result = exportScenePackage(body.ids);
    return sendJSON(res, 200, { ok: true, ...result });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '导出场景失败', details: err.details || [] });
  }
}

async function handleSceneImport(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSONLarge(req);
    const sourceScenes = Array.isArray(body.scenes) ? body.scenes : [];
    const overwriteSceneUids = new Set(
      (Array.isArray(body.overwriteSceneUids) ? body.overwriteSceneUids : [])
        .map((uid) => String(uid || '').trim())
        .filter((uid) => /^SCENE[A-Za-z0-9]{16}$/.test(uid)),
    );
    if (!sourceScenes.length) throw Object.assign(new Error('场景包中没有可选场景'), { status: 400 });
    if (sourceScenes.length > 60) throw Object.assign(new Error('一次最多导入 60 个场景'), { status: 400 });

    const existingScenes = listScenes();
    const existingByUid = new Map(existingScenes.map((scene) => [scene.id, scene]));
    const seenUids = new Set();
    const seenSceneIds = new Set();
    const errors = [];
    const validated = [];

    for (const raw of sourceScenes) {
      const label = String(raw?.name || raw?.sceneUid || '未命名场景');
      const sceneUid = String(raw?.sceneUid || '').trim();
      const sceneId = String(raw?.sceneId || '').trim().toLowerCase();
      const js = String(raw?.js || '');
      const cpp = String(raw?.cpp || '');
      if (!/^SCENE[A-Za-z0-9]{16}$/.test(sceneUid)) {
        errors.push(`${label}：场景 UID 格式错误`);
        continue;
      }
      if (seenUids.has(sceneUid)) {
        errors.push(`${label}：场景 UID 在场景包中重复`);
        continue;
      }
      seenUids.add(sceneUid);
      if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(sceneId)) {
        errors.push(`${label}：场景展示 ID 格式错误`);
        continue;
      }
      if (seenSceneIds.has(sceneId)) {
        errors.push(`${label}：场景展示 ID 在场景包中重复`);
        continue;
      }
      seenSceneIds.add(sceneId);
      if (!js.trim() || !cpp.trim()) {
        errors.push(`${label}：JS 或 C++ 文件为空`);
        continue;
      }
      if (Buffer.byteLength(js) > 200 * 1024) errors.push(`${label}：JS 文件超过 200KB`);
      if (Buffer.byteLength(cpp) > 120 * 1024) errors.push(`${label}：C++ 文件超过 120KB`);
      if (js.includes('\u0000') || cpp.includes('\u0000')) errors.push(`${label}：源码包含非法字符`);
      const cppIdentity = parseSceneCppIdentity(cpp);
      const jsIdentity = parseSceneJsIdentity(js);
      if (!cppIdentity.sceneId) errors.push(`${label}：C++ 缺少 @scene-id`);
      if (!jsIdentity.sceneId) errors.push(`${label}：JS 缺少 sceneId`);
      if (cppIdentity.sceneId && jsIdentity.sceneId && cppIdentity.sceneId !== jsIdentity.sceneId) {
        errors.push(`${label}：JS sceneId「${jsIdentity.sceneId}」与 C++ scene-id「${cppIdentity.sceneId}」不一致`);
      }
      if (cppIdentity.sceneUid && jsIdentity.sceneUid && cppIdentity.sceneUid !== jsIdentity.sceneUid) {
        errors.push(`${label}：JS sceneUid「${jsIdentity.sceneUid}」与 C++ scene-uid「${cppIdentity.sceneUid}」不一致`);
      }
      if (cppIdentity.sceneUid && cppIdentity.sceneUid !== sceneUid) errors.push(`${label}：C++ 场景 UID 与包内场景 UID 不一致`);
      if (jsIdentity.sceneUid && jsIdentity.sceneUid !== sceneUid) errors.push(`${label}：JS 场景 UID 与包内场景 UID 不一致`);
      if (jsIdentity.sceneId && sceneId && jsIdentity.sceneId !== sceneId) errors.push(`${label}：JS sceneId 与包内场景展示 ID 不一致`);
      const base = sceneUidBase(sceneUid);
      if (!new RegExp(`void\\s+enter${base}\\s*\\(`).test(cpp) || !new RegExp(`void\\s+render${base}\\s*\\(`).test(cpp)) {
        errors.push(`${label}：C++ 必须实现 enter${base}() 与 render${base}()`);
      }
      const categories = sanitizeSceneCategories(raw?.categories || raw?.category, ['自定义']);
      const name = String(raw?.name || sceneId).replace(/[\r\n\t]/g, ' ').trim().slice(0, 40) || sceneId;
      const targetSceneUid = String(raw?.targetSceneUid || '').trim();
      if (targetSceneUid && !/^SCENE[A-Za-z0-9]{16}$/.test(targetSceneUid)) {
        errors.push(`${label}：目标场景 UID 格式错误`);
      }
      validated.push({
        raw,
        label,
        sceneUid,
        targetSceneUid,
        sceneId,
        name,
        js,
        cpp,
        categories,
        tags: sanitizeSceneTags(raw?.tags),
        order: Number(raw?.order),
        appId: sanitizeImportAppId(raw?.appId || jsIdentity.appId, sceneUid),
      });
    }

    if (errors.length) {
      throw Object.assign(new Error(errors.join('；')), { status: 400, details: errors });
    }

    const state = loadSceneState();
    const deletedApps = loadDeletedApps();
    const existingCategories = new Set();
    for (const scene of existingScenes) {
      for (const category of (Array.isArray(scene.categories) && scene.categories.length ? scene.categories : [scene.category])) {
        if (category) existingCategories.add(String(category));
      }
    }
    const categoriesCreated = new Set();
    const imported = [];
    const updated = [];
    const skipped = [];
    const usedAppIds = new Set();
    const reservedUids = new Set();
    // 新导入场景追加到当前场景库末尾：以当前最大排序号为基准逐个 +1。
    let nextOrder = existingScenes.reduce((max, scene) => Math.max(max, Number(scene.order) || 0), 0) + 1;

    for (const item of validated) {
      let targetUid = '';
      let isUpdate = false;
      if (item.targetSceneUid && overwriteSceneUids.has(item.targetSceneUid)) {
        targetUid = item.targetSceneUid;
        if (SCENE_META[targetUid]) {
          skipped.push({ sceneUid: targetUid, sourceSceneUid: item.sceneUid, sceneId: item.sceneId, name: item.name, reason: '内置场景不能覆盖' });
          continue;
        }
        const existing = existingByUid.get(targetUid) || null;
        if (existing && existing.builtin) {
          skipped.push({ sceneUid: targetUid, sourceSceneUid: item.sceneUid, sceneId: item.sceneId, name: item.name, reason: '内置场景不能覆盖' });
          continue;
        }
        isUpdate = Boolean(existing);
      } else {
        targetUid = generateUniqueSceneUid(existingByUid, reservedUids);
      }

      const existingApp = isUpdate ? findSceneApp(targetUid) : null;
      let appId = existingApp?.appId || item.appId;
      if (!existingApp && (fs.existsSync(path.join(APPS_DIR, appId)) || usedAppIds.has(appId))) {
        const suffix = targetUid.slice(-6).toLowerCase();
        appId = `${appId.slice(0, Math.max(1, 32 - suffix.length - 1))}-${suffix}`;
        if (fs.existsSync(path.join(APPS_DIR, appId)) || usedAppIds.has(appId)) {
          skipped.push({ sceneUid: targetUid, sourceSceneUid: item.sceneUid, sceneId: item.sceneId, name: item.name, reason: '应用 ID 冲突' });
          continue;
        }
      }
      usedAppIds.add(appId);
      try {
        let cpp = replaceScenePackageUid(item.cpp, item.sceneUid, targetUid);
        cpp = patchScenePackageCppCategories(cpp, item.categories);
        const fileName = sceneSourceFileName(targetUid);
        fs.mkdirSync(SCENES_DIR, { recursive: true });
        fs.writeFileSync(path.join(SCENES_DIR, fileName), cpp, 'utf8');
        updateSceneRegistry(targetUid, sceneUidBase(targetUid));

        const dir = path.join(APPS_DIR, appId);
        const jsFile = `${targetUid}.js`;
        fs.mkdirSync(dir, { recursive: true });
        let js = replaceScenePackageUid(item.js, item.sceneUid, targetUid);
        js = patchScenePackageAppIdentity(js, appId, item.categories[0]);
        fs.writeFileSync(path.join(dir, jsFile), js, 'utf8');
        if (deletedApps[appId]) {
          delete deletedApps[appId];
          saveDeletedApps(deletedApps);
        }

        const existingState = state[targetUid] || {};
        const storedOrder = Number(existingState.order);
        const order = isUpdate && Number.isFinite(storedOrder) ? storedOrder : nextOrder;
        if (!isUpdate) nextOrder += 1;
        state[targetUid] = {
          ...existingState,
          name: item.name,
          category: item.categories[0],
          categories: item.categories,
          tags: item.tags,
          order,
          builtin: false,
          imported: true,
        };
        delete state[targetUid].deletedAt;
        for (const category of item.categories) {
          if (!existingCategories.has(category)) categoriesCreated.add(category);
        }
        existingByUid.set(targetUid, { id: targetUid, builtin: false });
        const resultRow = {
          sceneUid: targetUid,
          sourceSceneUid: item.sceneUid,
          sceneId: item.sceneId,
          name: item.name,
          categories: item.categories,
          order,
          appId,
          jsFile: `apps/${appId}/${jsFile}`,
          cppFile: `firmware/CyberPrism/src/scenes/${fileName}`,
        };
        if (isUpdate) updated.push(resultRow);
        else imported.push(resultRow);
      } catch (err) {
        skipped.push({ sceneUid: targetUid, sourceSceneUid: item.sceneUid, sceneId: item.sceneId, name: item.name, reason: err.message || '写入失败' });
      }
    }

    saveSceneState(state);
    return sendJSON(res, 200, {
      ok: true,
      imported,
      updated,
      skipped,
      categoriesCreated: [...categoriesCreated],
    });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '导入场景失败', details: err.details || [] });
  }
}

async function handleScenePublish(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSON(req);
    const sceneUid = String(body.sceneUid || body.uid || '').trim();
    const previousUid = String(body.previousUid || body.previousSceneUid || '').trim();
    const sceneId = String(body.sceneId || body.id || '').trim().toLowerCase();
    const name = String(body.name || sceneId || sceneUid).trim().slice(0, 40) || sceneId || sceneUid;
    const code = String(body.code || '');

    if (!/^SCENE[A-Za-z0-9]{16}$/.test(sceneUid)) {
      throw Object.assign(new Error('场景 UID 格式必须是 SCENE + 16 位数字/大小写字母'), { status: 400 });
    }
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(sceneId)) {
      throw Object.assign(new Error('场景展示 ID 只能包含小写字母、数字、- 和 _，1–32 位'), { status: 400 });
    }
    if (SCENE_META[sceneUid]) {
      throw Object.assign(new Error(`"${sceneUid}" 是内置场景，不能覆盖`), { status: 409 });
    }
    if (previousUid && previousUid !== sceneUid) {
      throw Object.assign(new Error('编辑已有场景时不能修改场景 UID'), { status: 409 });
    }
    const allScenes = listScenes();
    const existingScene = allScenes.find((scene) => scene.id === sceneUid);
    if (existingScene && !(previousUid && previousUid === sceneUid && !existingScene.native)) {
      throw Object.assign(new Error(`场景 UID "${sceneUid}" 已存在`), { status: 409 });
    }
    if (!code.trim()) throw Object.assign(new Error('代码不能为空'), { status: 400 });
    if (Buffer.byteLength(code) > 120 * 1024) {
      throw Object.assign(new Error('代码超过 120KB，请精简后再发布'), { status: 400 });
    }
    if (code.includes('\u0000')) throw Object.assign(new Error('代码包含非法字符'), { status: 400 });

    const base = sceneUidBase(sceneUid);
    if (!new RegExp(`void\\s+enter${base}\\s*\\(`).test(code) || !new RegExp(`void\\s+render${base}\\s*\\(`).test(code)) {
      throw Object.assign(new Error(`代码必须实现 enter${base}() 与 render${base}()`), { status: 400 });
    }

    fs.mkdirSync(SCENES_DIR, { recursive: true });
    const fileName = sceneSourceFileName(sceneUid);
    const dest = path.join(SCENES_DIR, fileName);
    const oldSource = findSceneSourcePath(sceneUid);
    if (oldSource && oldSource !== dest) {
      fs.renameSync(oldSource, dest);
    }
    fs.writeFileSync(dest, code, 'utf8');
    updateSceneRegistry(sceneUid, base);

    return sendJSON(res, 200, {
      ok: true,
      id: sceneUid,
      sceneUid,
      sceneId,
      name,
      path: `firmware/CyberPrism/src/scenes/${fileName}`,
      file: fileName,
      registered: true,
    });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '发布场景失败' });
  }
}

function listTrashScenes() {
  const state = loadSceneState();
  const hiddenBuiltin = Object.entries(state)
    .filter(([uid, entry]) => entry && entry.deletedAt && SCENE_META[uid])
    .map(([uid, entry]) => {
      const defaults = SCENE_META[uid];
      const meta = readSceneFileMeta(findSceneSourcePath(uid) || path.join(SCENES_DIR, `${uid}.cpp`), defaults);
      return {
        id: uid,
        sceneUid: uid,
        sceneId: meta.sceneId || defaults.sceneId,
        name: entry.name || meta.name,
        category: entry.category || meta.category,
        tags: Array.isArray(entry.tags) ? entry.tags : defaults.tags || [],
        deletedAt: Number(entry.deletedAt) || 0,
        builtin: true,
        native: true,
      };
    });

  let files = [];
  try {
    files = fs.readdirSync(SCENE_TRASH_DIR).filter((file) => file.endsWith('.cpp'));
  } catch {
    files = [];
  }
  const newest = new Map();
  for (const file of files) {
    const sceneUid = file.split('.')[0];
    if (!/^SCENE[A-Za-z0-9]{16}$/.test(sceneUid)) continue;
    const filePath = path.join(SCENE_TRASH_DIR, file);
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      continue;
    }
    const prev = newest.get(sceneUid);
    if (prev && prev.deletedAt >= stat.mtimeMs) continue;
    const fallback = SCENE_META[sceneUid] || { name: sceneDisplayId(sceneUid), category: '自定义', sceneId: sceneDisplayId(sceneUid) };
    const meta = readSceneFileMeta(filePath, fallback);
    newest.set(sceneUid, {
      id: sceneUid,
      sceneUid,
      sceneId: meta.sceneId || fallback.sceneId,
      name: state[sceneUid]?.name || meta.name,
      category: state[sceneUid]?.category || meta.category,
      tags: sceneTagsOf(state, sceneUid, meta.tags),
      deletedAt: stat.mtimeMs,
      builtin: Boolean(SCENE_META[sceneUid]) && Boolean(state[sceneUid]?.builtin),
      native: false,
      file,
    });
  }
  return [...hiddenBuiltin, ...newest.values()].sort((a, b) => b.deletedAt - a.deletedAt);
}

function sceneTrashFiles(id) {
  try {
    return fs.readdirSync(SCENE_TRASH_DIR)
      .filter((file) => file.startsWith(`${id}.`) && file.endsWith('.cpp'))
      .map((file) => {
        const filePath = path.join(SCENE_TRASH_DIR, file);
        return { file, filePath, mtimeMs: fs.statSync(filePath).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

async function handleSceneTrashDelete(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSON(req);
    const id = String(body.id || body.sceneUid || '').trim();
    if (!/^SCENE[A-Za-z0-9]{16}$/.test(id)) {
      throw Object.assign(new Error('场景 UID 不合法'), { status: 400 });
    }
    const entry = listTrashScenes().find((item) => item.id === id);
    if (!entry) {
      throw Object.assign(new Error('回收站里没有这个场景'), { status: 404 });
    }
    if (entry.builtin) {
      throw Object.assign(new Error('内置场景不能删除'), { status: 409 });
    }
    const files = sceneTrashFiles(id);
    files.forEach((item) => {
      try { fs.rmSync(item.filePath, { force: true }); } catch { /* ignore */ }
    });
    const metaPath = nativeRegistryMetaPath(id);
    if (metaPath) {
      try { fs.rmSync(metaPath, { force: true }); } catch { /* ignore */ }
    }
    const state = loadSceneState();
    delete state[id];
    saveSceneState(state);
    removeImportedScene(id);
    return sendJSON(res, 200, { ok: true, id, removed: files.length });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '删除失败' });
  }
}

async function handleSceneTrashClear(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const trash = listTrashScenes();
    const state = loadSceneState();
    let removed = 0;
    let skipped = 0;
    for (const entry of trash) {
      if (entry.builtin) {
        skipped += 1;
        continue;
      }
      const files = sceneTrashFiles(entry.id);
      if (!files.length) continue;
      files.forEach((item) => {
        try { fs.rmSync(item.filePath, { force: true }); } catch { /* ignore */ }
      });
      const metaPath = nativeRegistryMetaPath(entry.id);
      if (metaPath) {
        try { fs.rmSync(metaPath, { force: true }); } catch { /* ignore */ }
      }
      delete state[entry.id];
      removeImportedScene(entry.id);
      removed += 1;
    }
    saveSceneState(state);
    return sendJSON(res, 200, { ok: true, removed, skipped });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '清空回收站失败' });
  }
}

function readSceneRegistryText() {
  return fs.readFileSync(SCENE_REGISTRY, 'utf8');
}

/** 从 registry.cpp 的 build 区块里取出并移除一个原生场景的声明与注册行。 */
function detachNativeSceneRegistry(id) {
  const text = readSceneRegistryText();
  const tableRe = /(\/\/ @build-scenes-table-start\s*\n)([\s\S]*?)(\/\/ @build-scenes-table-end)/;
  const declRe = /(\/\/ @build-scenes-decl-start\s*\n)([\s\S]*?)(\/\/ @build-scenes-decl-end)/;
  const tableMatch = text.match(tableRe);
  const declMatch = text.match(declRe);
  if (!tableMatch || !declMatch) throw new Error('registry.cpp 缺少 build 区块标记');
  const rowRe = new RegExp(`^[ \\t]*\\{ "${id}"[^\\n]*\\n?`, 'm');
  const rowMatch = tableMatch[2].match(rowRe);
  if (!rowMatch) return null;
  const parsed = rowMatch[0].match(/\{\s*"([^"]+)"\s*,\s*([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)\s*\}/);
  if (!parsed) return null;
  const names = [parsed[2], parsed[3]];
  const declLines = declMatch[2]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && names.some((name) => line.includes(name)));
  const nextTable = tableMatch[2].replace(rowRe, '');
  const nextDecl = declMatch[2]
    .split('\n')
    .filter((line) => !names.some((name) => line.includes(name)))
    .join('\n');
  let next = text.replace(tableRe, (m, start, body, end) => `${start}${nextTable}${end}`);
  next = next.replace(declRe, (m, start, body, end) => `${start}${nextDecl}${end}`);
  fs.writeFileSync(SCENE_REGISTRY, next, 'utf8');
  return { rowLine: rowMatch[0].trim(), declLines };
}

/** 恢复原生场景的 registry 声明与注册行。 */
function attachNativeSceneRegistry(id, parts) {
  if (!parts || !parts.rowLine || !Array.isArray(parts.declLines)) return;
  const text = readSceneRegistryText();
  const tableRe = /(\/\/ @build-scenes-table-start\s*\n)([\s\S]*?)(\/\/ @build-scenes-table-end)/;
  const declRe = /(\/\/ @build-scenes-decl-start\s*\n)([\s\S]*?)(\/\/ @build-scenes-decl-end)/;
  if (!text.match(tableRe) || !text.match(declRe)) throw new Error('registry.cpp 缺少 build 区块标记');
  const hasRow = new RegExp(`^[ \\t]*\\{ "${id}"`, 'm').test(text);
  let next = text;
  if (!hasRow) {
    next = next.replace(tableRe, (m, start, body, end) => {
      const needNewline = body && !body.endsWith('\n');
      return `${start}${body}${needNewline ? '\n' : ''}${parts.rowLine}\n  ${end}`;
    });
  }
  const missingDecls = parts.declLines.filter((line) => !next.includes(line));
  if (missingDecls.length) {
    next = next.replace(declRe, (m, start, body, end) => {
      const needNewline = body && !body.endsWith('\n');
      return `${start}${body}${needNewline ? '\n' : ''}${missingDecls.join('\n')}\n${end}`;
    });
  }
  fs.writeFileSync(SCENE_REGISTRY, next, 'utf8');
}

function nativeRegistryMetaPath(id) {
  const files = fs.existsSync(SCENE_TRASH_DIR) ? fs.readdirSync(SCENE_TRASH_DIR) : [];
  const match = files
    .filter((file) => file.startsWith(`${id}.`) && file.endsWith('.registry.json'))
    .map((file) => ({ file, mtime: fs.statSync(path.join(SCENE_TRASH_DIR, file)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)[0];
  return match ? path.join(SCENE_TRASH_DIR, match.file) : '';
}

async function handleSceneDelete(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSON(req);
    const id = String(body.id || body.sceneUid || '').trim();
    if (!/^SCENE[A-Za-z0-9]{16}$/.test(id)) {
      throw Object.assign(new Error('场景 UID 不合法'), { status: 400 });
    }
    const sceneMeta = listScenes().find((item) => item.id === id);
    if (sceneMeta?.builtin) {
      throw Object.assign(new Error('内置场景不能删除'), { status: 409 });
    }
    const src = findSceneSourcePath(id);
    if (!src) {
      throw Object.assign(new Error(`找不到场景源文件（UID：${id}）`), { status: 404 });
    }

    fs.mkdirSync(SCENE_TRASH_DIR, { recursive: true });
    const stamp = Date.now();
    const trashFile = path.join(SCENE_TRASH_DIR, `${id}.${stamp}.cpp`);
    if (SCENE_META[id]) {
      const parts = detachNativeSceneRegistry(id);
      fs.renameSync(src, trashFile);
      if (parts) {
        fs.writeFileSync(path.join(SCENE_TRASH_DIR, `${id}.${stamp}.registry.json`), JSON.stringify(parts, null, 2), 'utf8');
      }
    } else {
      fs.renameSync(src, trashFile);
      updateSceneRegistry(id, sceneUidBase(id), true);
    }
    removeImportedScene(id);

    return sendJSON(res, 200, { ok: true, id, trashed: true, builtin: false });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '删除场景失败' });
  }
}

async function handleSceneRestore(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSON(req);
    const id = String(body.id || body.sceneUid || '').trim();
    if (!/^SCENE[A-Za-z0-9]{16}$/.test(id)) {
      throw Object.assign(new Error('场景 UID 不合法'), { status: 400 });
    }
    if (SCENE_META[id]) {
      const state = loadSceneState();
      if (state[id] && state[id].deletedAt) {
        const entry = { ...state[id] };
        delete entry.deletedAt;
        if (Object.keys(entry).length) state[id] = entry;
        else delete state[id];
        saveSceneState(state);
        return sendJSON(res, 200, { ok: true, id, builtin: true });
      }
      // 内置场景被取消内置后也可能以文件形式进入回收站，继续走下面的文件恢复逻辑。
    }
    const candidates = sceneTrashFiles(id);
    if (!candidates.length) {
      throw Object.assign(new Error('回收站里没有这个场景'), { status: 404 });
    }
    const trashMeta = readSceneFileMeta(candidates[0].filePath, {
      sceneId: sceneDisplayId(id),
      name: sceneDisplayId(id),
      category: '自定义',
    });
    const destName = sceneSourceFileName(id);
    const dest = path.join(SCENES_DIR, destName);
    if (fs.existsSync(dest)) {
      throw Object.assign(new Error(`"${id}" 已存在，无需恢复`), { status: 409 });
    }

    fs.mkdirSync(SCENES_DIR, { recursive: true });
    fs.renameSync(candidates[0].filePath, dest);
    if (SCENE_META[id]) {
      const metaPath = nativeRegistryMetaPath(id);
      if (metaPath) {
        try {
          const parts = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          attachNativeSceneRegistry(id, parts);
        } catch { /* ignore */ }
        try { fs.rmSync(metaPath, { force: true }); } catch { /* ignore */ }
      }
    } else {
      updateSceneRegistry(id, sceneUidBase(id));
    }

    return sendJSON(res, 200, { ok: true, id, path: `firmware/CyberPrism/src/scenes/${destName}`, file: destName });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '恢复场景失败' });
  }
}

async function handleSceneMeta(req, res) {
  if (!requireLocal(req, res)) return;
  try {
    const body = await readJSON(req);
    const id = String(body.id || body.sceneUid || '').trim();
    if (!/^SCENE[A-Za-z0-9]{16}$/.test(id)) {
      throw Object.assign(new Error('场景 UID 不合法'), { status: 400 });
    }
    const scene = listScenes().find((item) => item.id === id);
    if (!scene) {
      throw Object.assign(new Error(`找不到场景 ${id}`), { status: 404 });
    }
    const name = String(body.name ?? scene.name).replace(/[\r\n\t]/g, ' ').trim().slice(0, 40);
    if (!name) throw Object.assign(new Error('场景名称不能为空'), { status: 400 });
    let sceneId = scene.sceneId;
    if (body.sceneId !== undefined) {
      sceneId = String(body.sceneId || '').trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(sceneId)) {
        throw Object.assign(new Error('场景展示 ID 只能使用小写字母、数字、- 和 _，最多 32 位'), { status: 400 });
      }
    }
    let categories;
    if (body.categories !== undefined) {
      categories = sanitizeSceneCategories(body.categories);
      if (!Array.isArray(body.categories) || categories.length === 0) {
        throw Object.assign(new Error('至少保留一个场景分类'), { status: 400 });
      }
    } else if (body.category !== undefined) {
      categories = sanitizeSceneCategories([body.category]);
    } else {
      categories = scene.categories?.length ? scene.categories : [scene.category || '自定义'];
    }
    if (!categories.length) categories = [scene.category || '自定义'];
    const category = categories[0];
    const tags = body.tags === undefined ? scene.tags : sanitizeSceneTags(body.tags);
    const modules = body.modules === undefined
      ? scene.modules.map((mod) => mod.id)
      : sanitizeSceneModules(body.modules);
    let order = scene.order;
    if (body.order !== undefined) {
      const nextOrder = Number(body.order);
      if (!Number.isFinite(nextOrder)) {
        throw Object.assign(new Error('排序必须是数字'), { status: 400 });
      }
      order = Math.max(0, Math.min(9999, Math.round(nextOrder)));
    }

    const state = loadSceneState();
    const entry = { ...(state[id] || {}), name, category, categories, tags, modules, order };
    if (body.sceneId !== undefined) {
      if (sceneId !== scene.sceneId) {
        try {
          writeSceneSourceDisplayId(id, sceneId);
        } catch (err) {
          throw Object.assign(new Error(`更新场景展示 ID 失败：${err.message}`), { status: 500 });
        }
      }
      entry.sceneId = sceneId;
    }
    if (body.builtin !== undefined) {
      if (!scene.native) {
        if (Boolean(body.builtin)) {
          throw Object.assign(new Error('DIY 场景属于自定义场景，不能设为内置场景'), { status: 409 });
        }
        delete entry.builtin;
      } else {
        entry.builtin = Boolean(body.builtin);
      }
    }
    state[id] = entry;
    saveSceneState(state);

    const updated = listScenes().find((item) => item.id === id);
    return sendJSON(res, 200, { ok: true, id, scene: updated });
  } catch (err) {
    return sendJSON(res, err.status || 400, { ok: false, error: err.message || '保存场景信息失败' });
  }
}

/* --------------------------- local tool cache directory --------------------------- */

function loadCacheDir() {
  if (cacheDir) return cacheDir;
  try {
    const cfg = JSON.parse(fs.readFileSync(CACHE_CONFIG, 'utf8'));
    const dir = String(cfg.dir || '');
    if (dir && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) cacheDir = dir;
  } catch {
    /* ignore */
  }
  return cacheDir;
}

function saveCacheDir(input) {
  const dir = String(input || '').trim();
  if (!dir) {
    cacheDir = '';
    try {
      fs.rmSync(CACHE_CONFIG, { force: true });
    } catch {
      /* ignore */
    }
    return { dir: '', files: [] };
  }
  const resolved = path.resolve(dir);
  let stat = null;
  try {
    stat = fs.statSync(resolved);
  } catch {
    stat = null;
  }
  if (!stat || !stat.isDirectory()) throw new Error(`目录不存在或不是文件夹：${resolved}`);
  cacheDir = resolved;
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  fs.writeFileSync(CACHE_CONFIG, JSON.stringify({ dir: resolved }, null, 2), 'utf8');
  return scanCacheDir();
}

function scanCacheDir() {
  const dir = loadCacheDir();
  if (!dir) return { dir: '', files: [] };
  try {
    const files = fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .filter((name) => /\.(zip|tar\.gz|tgz|tar\.bz2|exe|json)$/i.test(name))
      .sort((a, b) => a.localeCompare(b));
    return { dir, files };
  } catch (err) {
    return { dir, files: [], error: err.message };
  }
}

function findCacheFile(regex, exactName = '') {
  const { dir, files } = scanCacheDir();
  if (!dir || !files.length) return '';
  if (exactName) {
    const exact = files.find((name) => name.toLowerCase() === exactName.toLowerCase());
    if (exact) return path.join(dir, exact);
  }
  const match = files.find((name) => regex.test(name));
  return match ? path.join(dir, match) : '';
}

function pickDirectoryNative() {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      const script = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = '选择包含 arduino-cli / 开发板核心 / 工具链 zip 的目录'
$d.ShowNewFolderButton = $false
if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }`;
      const encoded = Buffer.from(script, 'utf16le').toString('base64');
      execFile(
        'powershell.exe',
        ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { timeout: 120000, windowsHide: false, maxBuffer: 1024 * 1024 },
        (err, stdout, stderr) => {
          if (err) return reject(new Error((stderr || err.message || '无法打开目录选择窗口').trim()));
          resolve(String(stdout || '').trim());
        }
      );
      return;
    }
    if (process.platform === 'darwin') {
      execFile('osascript', ['-e', 'POSIX path of (choose folder with prompt "选择工具缓存目录")'], { timeout: 120000 }, (err, stdout) => {
        if (err) return resolve('');
        resolve(String(stdout || '').trim());
      });
      return;
    }
    execFile('zenity', ['--file-selection', '--directory', '--title=选择工具缓存目录'], { timeout: 120000 }, (err, stdout) => {
      if (err) return resolve('');
      resolve(String(stdout || '').trim());
    });
  });
}

/* ------------------------------- tool status ------------------------------- */

function parseDefaults() {
  let content = '';
  try {
    content = fs.readFileSync(path.join(FIRMWARE_DIR, 'config.h'), 'utf8');
  } catch {
    /* ignore */
  }
  const str = (name, fallback = '') => {
    const m = content.match(new RegExp(`^\\s*#define\\s+${name}\\s+"([^"]*)"`, 'm'));
    return m ? m[1] : fallback;
  };
  const num = (name, fallback) => {
    const m = content.match(new RegExp(`^\\s*#define\\s+${name}\\s+([0-9]+)`, 'm'));
    return m ? Number(m[1]) : fallback;
  };
  const has = (name) => new RegExp(`^\\s*#define\\s+${name}\\b`, 'm').test(content);
  const rgb = content.match(/^\s*#define\s+TFT_RGB_ORDER\s+1\s*$/m);
  const pins = {
    mosi: num('TFT_MOSI', 13),
    sclk: num('TFT_SCLK', 14),
    cs: num('TFT_CS', 15),
    dc: num('TFT_DC', 0),
    rst: num('TFT_RST', 4),
  };
  const width = num('SCR_W', 320);
  const height = num('SCR_H', 320);
  const driverName = DISPLAY_DRIVERS.find((name) => has(`${name}_DRIVER`)) || 'ST7796';
  const driverInfo = DISPLAY_DRIVER_PRESETS.find((d) => d.macro === `${driverName}_DRIVER`)
    || DISPLAY_DRIVER_PRESETS.find((d) => d.id === 'st7796')
    || DISPLAY_DRIVER_PRESETS[0];
  const resolutionInfo = FLASH_RESOLUTIONS.find((r) => r.width === width && r.height === height)
    || FLASH_RESOLUTIONS.find((r) => r.id === '320x320')
    || FLASH_RESOLUTIONS[0];
  let moduleId = 'esp32s3';
  for (const preset of FLASH_SERIES_LIST) {
    // S31 与 S3 默认引脚相同，检测时优先落到出货量更大的 S3
    if (preset.id === 'esp32s31') continue;
    if (
      preset.pins.mosi === pins.mosi &&
      preset.pins.sclk === pins.sclk &&
      preset.pins.cs === pins.cs &&
      preset.pins.dc === pins.dc &&
      preset.pins.rst === pins.rst
    ) {
      moduleId = preset.id;
      break;
    }
  }
  const moduleDefault = moduleDefaults(moduleId);
  return {
    ssid: str('WIFI_SSID') === 'YOUR_WIFI' ? '' : str('WIFI_SSID'),
    module: moduleId,
    psram: moduleDefault.psram,
    psramLabel: moduleDefault.psramLabel,
    driver: driverInfo.id,
    resolution: resolutionInfo.id,
    display: `${driverInfo.id}_${resolutionInfo.id}`,
    displayName: `${driverInfo.name} ${resolutionInfo.label}`,
    driverName: driverInfo.name,
    driverMacro: driverInfo.macro,
    width,
    height,
    rotation: num('SCREEN_ROTATION', 0),
    mirror: num('MIRROR_X', 1) === 1,
    fps: num('DEFAULT_FPS', 30),
    brightness: num('DEFAULT_BRIGHTNESS', 100),
    colorOrder: rgb ? 'rgb' : 'bgr',
    inversion: has('TFT_INVERSION_ON') && !has('TFT_INVERSION_OFF'),
    spi: num('SPI_FREQUENCY', 27000000),
    pins,
  };
}

let toolProbeCache = { ts: 0, version: null, core: null, lib: null };
const TOOL_PROBE_TTL = 20000;

function invalidateToolProbe() {
  toolProbeCache = { ts: 0, version: null, core: null, lib: null };
}

async function getStatus(moduleId = 'esp32s3', coreVersion = '', psramId = '', mirror = false) {
  const selection = resolveModuleSelection(moduleId, psramId);
  const selected = selection.series;
  const psram = selection.psram;
  const cli = findCli();
  const result = {
    platform: process.platform,
    arch: process.arch,
    host: HOST,
    module: moduleDefaults(selected.id, psram.id),
    // 兼容旧字段名 board
    board: {
      id: selected.id,
      name: selected.label,
      label: selected.label,
      chip: selected.chip,
      family: selected.family,
      fqbn: psram.fqbn ? `${selected.fqbn}:${psram.fqbn}` : selected.fqbn,
      pins: { ...selected.pins },
      pinRules: { ...selected.pinRules },
      pinsNote: selected.pinsNote,
      framebuffer: Boolean(psram.fb),
      psram: psram.id,
      psramLabel: psram.label,
      minCore: selected.minCore,
      note: selected.note,
      core: { ...selected.core },
    },
    cli: { installed: Boolean(cli), path: cli || '', version: '' },
    core: {
      installed: false,
      version: '',
      displayVersion: '',
      mirror: Boolean(mirror && selected.core.id === 'esp32:esp32'),
      id: selected.core.id,
      name: selected.core.name,
      required: selected.minCore,
    },
    library: { installed: false, version: '' },
    gfxLibrary: { installed: false, version: '', required: '1.7.0' },
    toolsReady: false,
    defaults: parseDefaults(),
    urls: getToolUrls(selected, mirror),
    commands: getToolCommands(selected, coreVersion, mirror),
  };

  if (!cli) return result;

  // 三项探测并行执行，并缓存 20 秒，避免每次切换模组都等 20~35 秒
  const now = Date.now();
  const cached = toolProbeCache;
  if (!(cached.ts && now - cached.ts < TOOL_PROBE_TTL && cached.version && cached.core && cached.lib)) {
    const [v, c, l] = await Promise.all([
      runCapture(cli, ['version', '--format', 'json'], 12000),
      runCapture(cli, ['core', 'list', '--format', 'json'], 25000),
      runCapture(cli, ['lib', 'list', '--format', 'json'], 25000),
    ]);
    toolProbeCache = { ts: Date.now(), version: v, core: c, lib: l };
  }
  const version = toolProbeCache.version;
  if (version.ok) {
    const parsed = safeJSON(version.stdout, null);
    result.cli.version = parsed?.VersionString || parsed?.version || version.stdout.trim().split('\n')[0] || '';
  } else {
    const plain = await runCapture(cli, ['version'], 12000);
    result.cli.version = (plain.stdout || plain.stderr).trim().split('\n')[0] || '';
  }

  const core = toolProbeCache.core;
  if (core.ok) {
    const parsed = safeJSON(core.stdout, null);
    const platforms = Array.isArray(parsed) ? parsed : parsed?.platforms || [];
    const found = platforms.find((x) => String(x.id || x.ID || '').toLowerCase() === String(selected.core.id).toLowerCase());
    if (found) {
      result.core.installed = true;
      const installedRelease = Object.values(found.releases || {}).find((release) => release?.installed);
      result.core.version = found.installed || found.installed_version || found.Installed || installedRelease?.version || '';
      result.core.displayVersion = normalizeCoreVersion(result.core.version);
    }
  }

  const lib = toolProbeCache.lib;
  if (lib.ok) {
    const parsed = safeJSON(lib.stdout, null);
    const libraries = Array.isArray(parsed) ? parsed : parsed?.installed_libraries || [];
    const found = libraries.find((entry) => {
      const name = String(entry?.library?.name || entry?.name || '').toLowerCase();
      return name === 'tft_espi';
    });
    if (found) {
      result.library.installed = true;
      result.library.version = found.library?.version || found.version || '';
    }
    const gfx = libraries.find((entry) => {
      const name = String(entry?.library?.name || entry?.name || '').toLowerCase();
      return name === 'gfx library for arduino';
    });
    if (gfx) {
      result.gfxLibrary.installed = true;
      result.gfxLibrary.version = gfx.library?.version || gfx.version || '';
    }
  }

  const coreReady = result.core.installed
    && (!selected.minCore || compareVersions(normalizeCoreVersion(result.core.version), selected.minCore) >= 0);
  const gfxReady = !result.gfxLibrary.installed
    ? false
    : compareVersions(normalizeCoreVersion(result.gfxLibrary.version), '1.7.0') >= 0;
  result.gfxLibrary.required = '1.7.0';
  result.gfxLibrary.ready = gfxReady;
  result.toolsReady = result.cli.installed && coreReady && result.library.installed
    && (selected.id !== 'waveshare_amoled216' || gfxReady);
  return result;
}

/* --------------------------- serial / driver detection --------------------------- */

function asArray(value) {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

function runPowerShell(script, timeout = 30000) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve({ ok: false, stdout: '', stderr: 'PowerShell 仅支持 Windows', error: new Error('not windows') });
      return;
    }
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout, windowsHide: true, maxBuffer: 6 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ok: !error, stdout: stdout || '', stderr: stderr || '', error })
    );
  });
}

function buildSerialDetectionScript(includeSigned) {
  const signedBlock = includeSigned
    ? `$pnpDrivers = @(pnputil /enum-drivers)
$signed = @()
if ($pnpDrivers -match 'ch341ser\\.inf|wch\\.cn') {
  $signed += [pscustomobject]@{ name = 'CH341SER'; provider = 'WCH'; version = '' }
}
if ($pnpDrivers -match 'silabser\\.inf|cp210x|Silicon Laboratories') {
  $signed += [pscustomobject]@{ name = 'CP210x'; provider = 'Silicon Labs'; version = '' }
}`
    : '$signed = @()';

  return `
$ErrorActionPreference = 'SilentlyContinue'
$all = @(Get-CimInstance Win32_PnPEntity)
$ports = @($all | Where-Object { [string]$_.Name -match '\\(COM\\d+\\)' } | ForEach-Object {
  $m = [regex]::Match([string]$_.Name, '\\((COM\\d+)\\)')
  [pscustomobject]@{
    address = $(if ($m.Success) { $m.Groups[1].Value } else { '' })
    label = [string]$_.Name
    pnp = [string]$_.PNPDeviceID
    status = [string]$_.Status
    error = $(if ($_.ConfigManagerErrorCode -ne $null) { [int]$_.ConfigManagerErrorCode } else { 0 })
  }
})
$adapters = @($all | Where-Object { ([string]$_.PNPDeviceID -match 'VID_1A86|VID_10C4') -or ([string]$_.Name -match 'CH340|CH341|CP210') } | ForEach-Object {
  [pscustomobject]@{
    name = [string]$_.Name
    pnp = [string]$_.PNPDeviceID
    status = [string]$_.Status
    error = $(if ($_.ConfigManagerErrorCode -ne $null) { [int]$_.ConfigManagerErrorCode } else { 0 })
  }
})
${signedBlock}
[pscustomobject]@{ ports = $ports; adapters = $adapters; signed = $signed } | ConvertTo-Json -Depth 5 -Compress
`;
}

async function detectWindowsSerial(includeSigned = false) {
  if (process.platform !== 'win32') throw new Error('仅 Windows 支持 USB 串口驱动检测');
  const result = await runPowerShell(buildSerialDetectionScript(includeSigned), 30000);
  if (!result.ok) {
    const message = (result.stderr || result.stdout || result.error?.message || 'PowerShell 执行失败').trim();
    throw new Error(message.slice(0, 300));
  }
  const text = String(result.stdout || '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  const parsed = start >= 0 && end > start ? safeJSON(text.slice(start, end + 1), null) : null;
  if (!parsed) throw new Error('驱动检测返回格式错误');
  return parsed;
}

function classifySerial(data) {
  const ports = asArray(data.ports)
    .map((p) => ({
      address: String(p.address || ''),
      label: String(p.label || ''),
      protocol: 'serial',
      board: '',
    }))
    .filter((p) => p.address);

  const adapters = asArray(data.adapters)
    .map((a) => {
      const pnp = String(a.pnp || '');
      const upper = pnp.toUpperCase();
      const chip = upper.includes('VID_1A86') ? 'ch340' : upper.includes('VID_10C4') ? 'cp210x' : '';
      const status = String(a.status || '');
      const error = Number(a.error || 0);
      const name = String(a.name || '');
      const portMatch = name.match(/\((COM\d+)\)/i);
      return {
        chip,
        name,
        pnp,
        status,
        error,
        port: portMatch ? portMatch[1] : '',
        working: status.toUpperCase() === 'OK' && error === 0,
      };
    })
    .filter((a) => a.chip);

  const signed = asArray(data.signed).map((s) => ({
    name: String(s.name || ''),
    provider: String(s.provider || ''),
    version: String(s.version || ''),
  }));

  const hasSigned = (re) => signed.some((s) => re.test(`${s.name} ${s.provider}`));
  const drivers = {
    ch340: adapters.some((a) => a.chip === 'ch340' && a.working) || hasSigned(/CH34[01]|WCH/i),
    cp210x: adapters.some((a) => a.chip === 'cp210x' && a.working) || hasSigned(/CP210|Silicon\s*Labs/i),
  };
  const missing = [...new Set(adapters.filter((a) => !a.working).map((a) => a.chip))];

  return {
    ports,
    adapters,
    signed,
    drivers,
    missing,
    recommendation: missing.includes('ch340') ? 'ch340' : missing.includes('cp210x') ? 'cp210x' : null,
  };
}

async function getDriverStatus() {
  const sources = {
    ch340: { name: 'CH340 / CH341', page: DRIVER_SOURCES.ch340.page },
    cp210x: { name: 'CP210x', page: DRIVER_SOURCES.cp210x.page },
  };
  if (process.platform !== 'win32') {
    return {
      supported: false,
      platform: process.platform,
      sources,
      note: 'Linux / macOS 通常已内置 CH340 / CP210x 驱动，连接开发板后即可在串口列表看到设备，无需额外安装。',
      adapters: [],
      drivers: {},
      missing: [],
      ports: [],
    };
  }
  try {
    const data = await detectWindowsSerial(true);
    return {
      supported: true,
      platform: 'win32',
      needsAdmin: true,
      sources,
      ...classifySerial(data),
    };
  } catch (err) {
    return {
      supported: true,
      platform: 'win32',
      needsAdmin: true,
      error: err.message,
      sources,
      adapters: [],
      drivers: {},
      missing: [],
      ports: [],
    };
  }
}

function findDriverInf(dir, names) {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  let fallback = null;
  const walk = (folder, depth) => {
    if (depth < 0) return null;
    let entries = [];
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      return null;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.inf')) continue;
      const full = path.join(folder, entry.name);
      if (wanted.has(entry.name.toLowerCase())) return full;
      if (!fallback) fallback = full;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const found = walk(path.join(folder, entry.name), depth - 1);
      if (found) return found;
    }
    return null;
  };
  return walk(dir, 4) || fallback;
}

async function installDriverJob(job, type) {
  const source = DRIVER_SOURCES[type];
  if (!source) throw new Error('未知驱动类型');
  if (process.platform !== 'win32') {
    throw new Error('网页一键安装驱动仅支持 Windows；Linux / macOS 通常已内置驱动');
  }

  const dir = path.join(TOOLS_DIR, 'drivers', type);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  job.stage = `下载 ${source.name} 驱动`;
  logJob(job, `[驱动] 官方下载：${source.url}`);
  const archive = path.join(dir, source.file);
  try {
    await downloadFile(source.url, archive, job);
  } catch (err) {
    if (type === 'cp210x') {
      throw new Error(`CP210x 官方下载被网络或区域限制（${err.message}）。请点击“CP210x 官方驱动”在浏览器中手动下载安装。`);
    }
    throw err;
  }

  const stat = fs.statSync(archive);
  if (stat.size < 50 * 1024) throw new Error('下载的驱动包异常（文件过小），请稍后重试或手动下载');

  job.stage = '解压驱动';
  try {
    await runStep(job, 'tar', ['-xf', archive, '-C', dir]);
  } catch {
    await runStep(job, 'powershell', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${archive.replace(/'/g, "''")}' -DestinationPath '${dir.replace(/'/g, "''")}' -Force`,
    ]);
  }

  const inf = findDriverInf(dir, source.infNames);
  if (!inf) throw new Error('驱动包中找不到 .inf 文件');
  logJob(job, `[驱动] INF: ${inf}`);

  job.stage = '安装驱动（请允许 Windows 管理员确认）';
  logJob(job, '[驱动] 即将弹出 UAC 管理员确认窗口，请点击“是”。');

  const payloadPath = path.join(dir, 'install-elevated.ps1');
  const logPath = path.join(dir, 'install.log');
  const infEsc = inf.replace(/'/g, "''");
  const logEsc = logPath.replace(/'/g, "''");
  const payload = `\ufeff$ErrorActionPreference = 'Continue'
$inf = '${infEsc}'
$log = '${logEsc}'
"install $inf" | Out-File -FilePath $log -Encoding utf8
$p = Start-Process -FilePath 'pnputil.exe' -ArgumentList @('/add-driver', $inf, '/install') -Wait -PassThru -NoNewWindow
"add-driver exit=$($p.ExitCode)" | Out-File -FilePath $log -Append -Encoding utf8
$s = Start-Process -FilePath 'pnputil.exe' -ArgumentList @('/scan-devices') -Wait -PassThru -NoNewWindow
"scan exit=$($s.ExitCode)" | Out-File -FilePath $log -Append -Encoding utf8
Start-Sleep -Seconds 1
`;
  fs.writeFileSync(payloadPath, payload, 'utf8');
  const payloadEsc = payloadPath.replace(/'/g, "''");
  const psCommand = `Start-Process -Verb RunAs -Wait -FilePath 'powershell.exe' -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','${payloadEsc}'`;

  try {
    await runStep(job, 'powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      psCommand,
    ]);
  } catch {
    throw new Error('驱动安装未完成：可能取消了 UAC 管理员确认，或当前账户没有管理员权限');
  }

  try {
    logJob(job, fs.readFileSync(logPath, 'utf8'));
  } catch {
    /* ignore */
  }

  job.stage = '检查驱动状态';
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const detection = await getDriverStatus();
  const working = (detection.adapters || []).some((a) => a.chip === type && a.working);
  const installed = Boolean(detection.drivers?.[type]) || working;

  if (working) {
    logJob(job, `[驱动] ${source.name} 已识别并正常工作。`);
  } else if (installed) {
    logJob(job, '[驱动] 驱动已安装，但当前没有可用设备。请拔下 USB 后重新插入，再点“重新检测”。');
  } else {
    logJob(job, '[驱动] 安装命令已执行，但系统还没有识别到驱动。请拔插 USB 或重启后再试。');
  }
  job.result = { driver: type, working, installed };
}

/* -------------------------------- Wi-Fi scan ------------------------------- */

let wifiCache = { at: 0, data: null };

function finishWifi(items) {
  return items
    .map((n) => {
      const bands = [...n.bands];
      const band24 = bands.some((b) => /2\.4/.test(b));
      const unknown = !bands.length;
      return {
        ssid: n.ssid,
        signal: Math.round(n.signal || 0),
        security: n.security || '',
        bands: bands.join(' / '),
        band24: band24 || unknown,
        unknownBand: unknown,
      };
    })
    .filter((n) => n.ssid)
    .sort((a, b) => {
      const rank = (n) => (n.unknownBand ? 1 : n.band24 ? 0 : 2);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return b.signal - a.signal;
    });
}

function parseNetshWifi(text) {
  const list = new Map();
  let current = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    const ssidMatch = line.match(/^SSID\s+\d+\s*:\s*(.*)$/);
    if (ssidMatch) {
      const ssid = ssidMatch[1].trim();
      current = null;
      if (!ssid) continue;
      current = list.get(ssid) || { ssid, signal: 0, bands: new Set(), security: '' };
      list.set(ssid, current);
      continue;
    }
    if (!current) continue;
    let m = line.match(/^\s*Signal\s*:\s*(\d+)%/);
    if (m) {
      current.signal = Math.max(current.signal, Number(m[1]));
      continue;
    }
    m = line.match(/^\s*Band\s*:\s*(.+?)\s*$/);
    if (m) {
      current.bands.add(m[1]);
      continue;
    }
    m = line.match(/^\s*Authentication\s*:\s*(.+?)\s*$/);
    if (m && !current.security) current.security = m[1];
  }
  return finishWifi([...list.values()]);
}

function parseNmcliWifi(text) {
  const items = new Map();
  for (const row of String(text || '').split(/\r?\n/)) {
    if (!row.trim()) continue;
    const parts = [];
    let cur = '';
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '\\' && row[i + 1] === ':') {
        cur += ':';
        i += 1;
      } else if (ch === ':') {
        parts.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    parts.push(cur);
    const [ssid, signal, security, freq] = parts;
    if (!ssid) continue;
    const mhz = Number(freq);
    const bands = new Set();
    if (Number.isFinite(mhz) && mhz > 0) bands.add(mhz < 2500 ? '2.4 GHz' : '5 GHz');
    const existing = items.get(ssid);
    const next = { ssid, signal: Number(signal) || 0, bands, security: security || '' };
    if (!existing) items.set(ssid, next);
    else {
      existing.signal = Math.max(existing.signal, next.signal);
      next.bands.forEach((b) => existing.bands.add(b));
      if (!existing.security) existing.security = next.security;
    }
  }
  return finishWifi([...items.values()]);
}

async function getWifiNetworks(force = false) {
  if (!force && wifiCache.data && Date.now() - wifiCache.at < 15000) return wifiCache.data;

  let result;
  if (process.platform === 'win32') {
    const r = await runCapture('cmd.exe', ['/c', 'chcp 65001>nul && netsh wlan show networks mode=bssid'], 25000);
    const text = `${r.stdout}\n${r.stderr}`;
    const hasSsids = /SSID\s+\d+\s*:/.test(text);
    if (!hasSsids && /no wireless interface|没有无线接口|无线网络连接/i.test(text)) {
      result = { supported: false, networks: [], note: '未检测到无线网卡，请直接手工输入 Wi-Fi 名称' };
    } else if (!hasSsids && !r.ok) {
      result = { supported: false, networks: [], note: '无法读取 Wi-Fi 列表，请确认 WLAN AutoConfig 服务已启动，或手工输入' };
    } else {
      result = { supported: true, networks: parseNetshWifi(text) };
      if (!result.networks.length) result.note = '没有扫描到可见网络，点“扫描”重试或直接输入';
    }
  } else if (process.platform === 'darwin') {
    const airport = '/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport';
    const r = await runCapture(airport, ['-s'], 15000);
    const items = new Map();
    for (const row of String(r.stdout || '').split(/\r?\n/).slice(1)) {
      const m = row.match(/^(.*?)\s+([0-9a-f]{2}(?::[0-9a-f]{2}){5})\s+(-\d+)\s+(\d+)(?:,\w+)?\s+\S+\s+.*?\s{2,}(.*)$/i);
      if (!m) continue;
      const ssid = m[1].trim();
      if (!ssid) continue;
      const channel = Number(m[4]);
      const bands = new Set([channel <= 14 ? '2.4 GHz' : '5 GHz']);
      const item = items.get(ssid) || { ssid, signal: 0, bands, security: m[5].trim() };
      item.signal = Math.max(item.signal, Math.max(0, 100 + Number(m[3])));
      bands.forEach((b) => item.bands.add(b));
      items.set(ssid, item);
    }
    result = r.ok
      ? { supported: true, networks: finishWifi([...items.values()]) }
      : { supported: false, networks: [], note: '无法调用系统 Wi-Fi 扫描，请手工输入 SSID' };
  } else {
    const r = await runCapture('nmcli', ['-t', '-f', 'SSID,SIGNAL,SECURITY,FREQ', 'device', 'wifi', 'list', '--rescan', 'yes'], 25000);
    result = r.ok
      ? { supported: true, networks: parseNmcliWifi(r.stdout) }
      : { supported: false, networks: [], note: '无法调用 nmcli，请安装 NetworkManager 或手工输入 SSID' };
  }

  wifiCache = { at: Date.now(), data: result };
  return result;
}

async function getPorts() {
  const merged = new Map();
  const add = (port) => {
    if (!port.address) return;
    const existing = merged.get(port.address);
    if (existing) {
      if (!existing.board && port.board) existing.board = port.board;
      if (!existing.label && port.label) existing.label = port.label;
      return;
    }
    merged.set(port.address, {
      address: port.address,
      label: port.label || '',
      protocol: port.protocol || 'serial',
      board: port.board || '',
    });
  };

  const cli = findCli();
  if (cli) {
    const r = await runCapture(cli, ['board', 'list', '--format', 'json'], 25000);
    if (r.ok) {
      const raw = safeJSON(r.stdout, []);
      const list = Array.isArray(raw) ? raw : raw.detected_ports || raw.ports || [];
      for (const item of Array.isArray(list) ? list : []) {
        const port = item.port || item;
        add({
          address: port.address || item.address || '',
          label: port.label || item.label || '',
          protocol: port.protocol || item.protocol || '',
          board: item.matching_boards?.[0]?.name || item.boards?.[0]?.name || '',
        });
      }
    }
  }

  if (process.platform === 'win32') {
    try {
      const data = await detectWindowsSerial(false);
      const classified = classifySerial(data);
      for (const port of classified.ports) add(port);
      for (const adapter of classified.adapters) {
        if (adapter.port) add({ address: adapter.port, label: adapter.name, protocol: 'serial', board: '' });
      }
    } catch {
      /* ignore fallback errors */
    }
  } else {
    try {
      const names = fs.readdirSync('/dev');
      const re = process.platform === 'darwin'
        ? /^(cu\.(usbserial|SLAB_USBtoUART|wchusbserial)|tty\.(usbserial|SLAB_USBtoUART|wchusbserial))/
        : /^tty(USB|ACM|CH340|CH341)/;
      for (const name of names) {
        if (re.test(name)) add({ address: `/dev/${name}`, label: name, protocol: 'serial', board: '' });
      }
    } catch {
      /* ignore */
    }
  }

  return [...merged.values()].sort((a, b) => a.address.localeCompare(b.address));
}

/* -------------------------------- job runner ------------------------------- */

const jobs = new Map();
let activeJob = null;
const MAX_LOG_LINES = 900;

function createJob(kind) {
  if (activeJob) {
    const err = new Error('已有烧录/安装任务正在运行，请等待完成');
    err.status = 409;
    throw err;
  }
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const job = {
    id,
    kind,
    status: 'running',
    stage: '准备中',
    lines: [],
    startedAt: Date.now(),
    finishedAt: null,
    error: null,
    result: null,
    cancelled: false,
    children: new Set(),
    requests: new Set(),
  };
  jobs.set(id, job);
  activeJob = job;
  while (jobs.size > 12) {
    const oldest = jobs.keys().next().value;
    if (oldest === id) break;
    jobs.delete(oldest);
  }
  return job;
}

function logJob(job, text) {
  const clean = String(text).replace(/\x1b\[[0-9;]*m/g, '');
  for (const line of clean.split(/\r?\n/)) {
    const trimmed = line.trimEnd();
    if (trimmed) job.lines.push(trimmed);
  }
  if (job.lines.length > MAX_LOG_LINES) job.lines.splice(0, job.lines.length - MAX_LOG_LINES);
}

function runStep(job, cmd, args, options = {}) {
  if (job.cancelled) return Promise.reject(new Error('任务已停止'));
  logJob(job, `$ ${path.basename(cmd)} ${args.join(' ')}`);
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd || PROJECT,
      windowsHide: true,
      env: { ...process.env, ...(options.env || {}) },
    });
    job.children.add(child);
    const removeChild = () => job.children.delete(child);
    child.stdout.on('data', (d) => logJob(job, d.toString()));
    child.stderr.on('data', (d) => logJob(job, d.toString()));
    child.on('error', (err) => {
      removeChild();
      reject(err);
    });
    child.on('close', (code) => {
      removeChild();
      if (job.cancelled) reject(new Error('任务已停止'));
      else if (code === 0) resolve();
      else reject(new Error(`${path.basename(cmd)} 退出码 ${code}`));
    });
  });
}

function cancelJob(job) {
  if (!job) return false;
  if (job.status === 'cancelled') return true;
  if (job.status === 'done' || job.status === 'error') return false;
  if (job.status === 'cancelling') return true;

  job.cancelled = true;
  job.status = 'cancelling';
  job.stage = '正在停止…';
  logJob(job, '[停止] 收到停止请求，正在终止任务和子进程…');

  for (const child of [...job.children]) {
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      /* ignore */
    }
  }
  for (const req of [...job.requests]) {
    try {
      req.destroy(new Error('任务已停止'));
    } catch {
      /* ignore */
    }
  }

  // 兜底：即使某个 Promise 卡住，也不能永久占用 activeJob
  setTimeout(() => {
    if (job.status === 'cancelling') {
      job.status = 'cancelled';
      job.stage = '已停止';
      job.finishedAt = Date.now();
      logJob(job, '[停止] 任务已停止');
      if (activeJob === job) activeJob = null;
    }
  }, 3000);

  return true;
}

function jobSnapshot(job) {
  if (!job) return null;
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    stage: job.stage,
    lines: job.lines.slice(-320),
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    error: job.error,
    result: job.result,
  };
}

function runJob(job, fn) {
  (async () => {
    try {
      await fn(job);
      if (job.cancelled) {
        job.status = 'cancelled';
        job.stage = '已停止';
        job.error = null;
        logJob(job, '[停止] 任务已停止');
      } else {
        job.status = 'done';
        job.stage = '完成';
        logJob(job, '[完成]');
      }
    } catch (err) {
      if (job.cancelled) {
        job.status = 'cancelled';
        job.stage = '已停止';
        job.error = null;
        logJob(job, '[停止] 任务已停止');
      } else {
        job.status = 'error';
        job.stage = '失败';
        job.error = err.message || String(err);
        logJob(job, `[错误] ${job.error}`);
      }
    } finally {
      job.finishedAt = job.finishedAt || Date.now();
      if (activeJob === job) activeJob = null;
    }
  })();
}

/* ------------------------------- CLI install ------------------------------- */

function cliAssetName(version) {
  const arch = process.arch === 'arm64' ? 'ARM64' : '64bit';
  if (process.platform === 'win32') return `arduino-cli_${version}_Windows_64bit.zip`;
  if (process.platform === 'darwin') return `arduino-cli_${version}_macOS_${arch}.tar.gz`;
  return `arduino-cli_${version}_Linux_${arch}.tar.gz`;
}

async function resolveCliAsset() {
  try {
    const res = await fetch('https://api.github.com/repos/arduino/arduino-cli/releases/latest', {
      headers: { 'User-Agent': 'CyberPrism' },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const rel = await res.json();
      const version = String(rel.tag_name || '').replace(/^v/, '');
      const name = cliAssetName(version);
      const asset = (rel.assets || []).find((a) => a.name === name);
      if (asset) return { version, url: asset.browser_download_url, name };
    }
  } catch {
    /* fall through */
  }
  const version = CLI_FALLBACK_VERSION;
  const name = cliAssetName(version);
  return {
    version,
    name,
    url: `https://github.com/arduino/arduino-cli/releases/download/v${version}/${name}`,
  };
}

let cliAssetCache = null;
async function getCliAssetCached() {
  if (cliAssetCache && Date.now() - cliAssetCache.at < 3600000) return cliAssetCache.value;
  const value = await resolveCliAsset();
  cliAssetCache = { at: Date.now(), value };
  return value;
}

function getToolUrls(board = resolveModule('esp32s3'), mirror = false) {
  const version = CLI_FALLBACK_VERSION;
  const file = cliAssetName(version);
  return {
    cli: `https://github.com/arduino/arduino-cli/releases/download/v${version}/${file}`,
    cliPage: 'https://github.com/arduino/arduino-cli/releases/latest',
    core: board.core.release,
    coreIndex: coreIndexFor(board, mirror),
    coreName: board.core.name,
    lib: 'https://github.com/Bodmer/TFT_eSPI/archive/refs/heads/master.zip',
    gfx: "https://github.com/moononournation/Arduino_GFX/archive/refs/tags/v1.7.0.zip",
  };
}

function getToolCommands(board = resolveModule('esp32s3'), version = '', mirror = false) {
  const urls = getToolUrls(board, mirror);
  let cli;
  if (process.platform === 'win32') {
    cli = `# PowerShell（执行后把 .\\arduino-cli 加入 PATH，或直接使用 .\\arduino-cli\\arduino-cli.exe）\n[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12\nInvoke-WebRequest "${urls.cli}" -OutFile "arduino-cli.zip"\nExpand-Archive "arduino-cli.zip" -DestinationPath "arduino-cli" -Force\n.\\arduino-cli\\arduino-cli.exe version`;
  } else {
    cli = `# macOS / Linux\ncurl -L "${urls.cli}" -o arduino-cli.tar.gz\ntar -xzf arduino-cli.tar.gz\nsudo mv arduino-cli /usr/local/bin/\narduino-cli version`;
  }
  const coreVersion = coreVersionFor(board, version, mirror);
  const coreRef = coreVersion ? `${board.core.id}@${coreVersion}` : board.core.id;
  let core = `# 需要先把 arduino-cli 加入 PATH\narduino-cli core update-index --additional-urls ${urls.coreIndex}\narduino-cli core install ${coreRef} --additional-urls ${urls.coreIndex}`;
  if (mirror && board.core.id === 'esp32:esp32') {
    const officialVersion = String(version || board.core.version || '').replace(/-cn$/i, '');
    core += `\n# 国内源失败时手动回退官方源：\narduino-cli core install ${board.core.id}@${officialVersion} --additional-urls ${ESP32_INDEX}`;
  }
  const lib = '# 需要先把 arduino-cli 加入 PATH\narduino-cli lib install TFT_eSPI';
  const gfx = '# 需要先把 arduino-cli 加入 PATH\narduino-cli lib install "GFX Library for Arduino@1.7.0"'
  return { cli, core, lib, gfx };
}

function downloadFile(url, dest, job, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (job.cancelled) return reject(new Error('任务已停止'));
    if (redirects > 6) return reject(new Error('重定向次数过多'));
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'CyberPrism' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
        res.resume();
        return downloadFile(res.headers.location, dest, job, redirects + 1).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`下载失败 HTTP ${res.statusCode}`));
      }
      const total = Number(res.headers['content-length'] || 0);
      let got = 0;
      let lastPct = -10;
      const out = fs.createWriteStream(dest);
      res.on('data', (chunk) => {
        got += chunk.length;
        if (total) {
          const pct = Math.floor((got / total) * 100);
          if (pct >= lastPct + 10) {
            lastPct = pct;
            logJob(job, `  下载 ${pct}% · ${(got / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`);
          }
        }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve()));
      out.on('error', reject);
    });
    job.requests.add(req);
    const cleanup = () => job.requests.delete(req);
    req.on('close', cleanup);
    req.on('error', (err) => {
      cleanup();
      reject(err);
    });
    req.setTimeout(90000, () => req.destroy(new Error('下载超时')));
  });
}

async function downloadCli(job, assetOverride = null) {
  job.stage = '下载 Arduino CLI';
  const asset = assetOverride || await getCliAssetCached().catch(() => resolveCliAsset());
  logJob(job, `[下载] arduino-cli: ${asset.url}`);
  logJob(job, `[下载] 文件: ${asset.name}`);
  fs.mkdirSync(CLI_DIR, { recursive: true });
  const archive = path.join(CLI_DIR, asset.name);
  await downloadFile(asset.url, archive, job);

  job.stage = '解压 Arduino CLI';
  const isZip = asset.name.toLowerCase().endsWith('.zip');
  if (process.platform === 'win32') {
    if (isZip) {
      try {
        await runStep(job, 'tar', ['-xf', archive, '-C', CLI_DIR]);
      } catch {
        await runStep(job, 'powershell', [
          '-NoProfile',
          '-Command',
          `Expand-Archive -LiteralPath '${archive.replace(/'/g, "''")}' -DestinationPath '${CLI_DIR.replace(/'/g, "''")}' -Force`,
        ]);
      }
    } else {
      await runStep(job, 'tar', ['-xf', archive, '-C', CLI_DIR]);
    }
  } else {
    await runStep(job, 'tar', ['-xzf', archive, '-C', CLI_DIR]);
  }

  const exeName = process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli';
  const target = path.join(CLI_DIR, exeName);
  let found = findFileRecursive(CLI_DIR, exeName, 2);
  if (!found) throw new Error('解压后找不到 arduino-cli 可执行文件');
  if (found !== target) {
    logJob(job, `$ copy "${found}" "${target}"`);
    fs.copyFileSync(found, target);
  }
  if (process.platform !== 'win32') fs.chmodSync(target, 0o755);
  try {
    fs.unlinkSync(archive);
  } catch {
    /* ignore */
  }
  const version = await runCapture(target, ['version'], 15000);
  if (!version.ok) throw new Error('arduino-cli 无法运行');
  logJob(job, `[工具链] ${(version.stdout || version.stderr).trim().split('\n')[0]}`);
  return target;
}

async function installCliStep(job, force = false) {
  let cli = findCli();
  const asset = await getCliAssetCached().catch(() => resolveCliAsset());

  if (cli && !force) {
    const check = await runCapture(cli, ['version'], 10000);
    if (check.ok) {
      logJob(job, `[工具链] 已安装 arduino-cli：${cli}`);
      logJob(job, `[下载] 最新版下载地址：${asset.url}`);
      return cli;
    }
    logJob(job, '[工具链] 现有 arduino-cli 无法运行，自动修复');
    force = true;
  }
  if (cli && force) logJob(job, '[工具链] 开始修复 / 重新安装 arduino-cli');

  const cacheCli = findCacheFile(/^arduino-cli.*\.(zip|tar\.gz|tgz)$/i) ||
    findCacheFile(/^arduino-cli(\.exe)?$/i);
  if (cacheCli) {
    logJob(job, `[本地缓存] arduino-cli: ${cacheCli}`);
    try {
      await localCliJob(job, cacheCli);
      cli = findCli();
      if (cli) return cli;
    } catch (err) {
      logJob(job, `[本地缓存] arduino-cli 安装失败：${err.message}，改用网络下载`);
    }
  }

  await downloadCli(job, asset);
  cli = findCli();
  if (!cli) throw new Error('arduino-cli 安装失败');
  return cli;
}

async function installCoreStep(job, boardId = 'nodemcu', version = '', mirror = false) {
  const board = resolveModule(boardId);
  if (mirror && board.core.id === 'esp32:esp32') {
    try {
      return await installCoreAttempt(job, boardId, version, true);
    } catch (err) {
      if (job.cancelled || /任务已停止|已取消/.test(String(err.message || ''))) throw err;
      logJob(job, `[镜像] 国内源失败：${err.message}`);
      logJob(job, '[镜像] 自动回退官方源重试…');
      job.stage = '国内镜像失败，回退官方源';
      try {
        const result = await installCoreAttempt(job, boardId, version, false);
        logJob(job, '[镜像] 官方源回退成功');
        return result;
      } catch (fallbackErr) {
        if (job.cancelled || /任务已停止|已取消/.test(String(fallbackErr.message || ''))) throw fallbackErr;
        throw new Error(`国内镜像和官方源均安装失败：${fallbackErr.message}`);
      }
    }
  }
  return installCoreAttempt(job, boardId, version, mirror);
}

async function installCoreAttempt(job, boardId = 'nodemcu', version = '', mirror = false) {
  const board = resolveModule(boardId);
  const core = board.core;
  const cli = findCli();
  if (!cli) throw new Error('尚未安装 arduino-cli，请先安装 arduino-cli');

  const targetVersion = coreVersionFor(board, version, mirror);
  const indexUrl = coreIndexFor(board, mirror);
  if (mirror && core.id === 'esp32:esp32') {
    logJob(job, `[镜像] 使用国内镜像安装 ${core.name} ${targetVersion || ''}`.trim());
  }

  // ESP32：优先用本地压缩包直接解压（不依赖 arduino-cli 的下载器）
  if (board.chip.startsWith('ESP32')) {
    try {
      const extracted = await installCoreByExtract(job, boardId, targetVersion, mirror);
      if (extracted) return extracted;
    } catch (err) {
      logJob(job, `[离线安装] 失败：${err.message}，改用其他方式…`);
    }
  }

  try {
    const local = await installCoreFromCache(job, boardId, targetVersion, mirror);
    if (local) return local;
  } catch (err) {
    logJob(job, `[本地缓存] 安装失败：${err.message}，尝试网络安装…`);
  }

  logJob(job, `[下载] ${core.name} 索引: ${indexUrl}`);
  logJob(job, `[下载] ${core.name} 发布页: ${core.release}`);

  job.stage = `更新 ${board.chip} 开发板索引`;
  await runStep(job, cli, ['core', 'update-index', '--additional-urls', indexUrl]);

  job.stage = `安装 / 修复 ${core.name}（首次约 200–500MB）`;
  const coreRef = targetVersion ? `${core.id}@${targetVersion}` : core.id;
  await runStep(job, cli, ['core', 'install', coreRef, '--additional-urls', indexUrl]);

  invalidateToolProbe();
  const status = await getStatus(boardId, '', '', mirror);
  if (!status.core.installed) throw new Error(`${core.name} 安装后仍未检测到，请查看日志`);
  logJob(job, `[工具链] ${core.name} ${status.core.version}`);
  return status.core;
}

async function installGfxLibStep(job) {
  const cli = findCli();
  if (!cli) throw new Error('尚未安装 arduino-cli，请先安装 arduino-cli');
  logJob(job, '[下载] GFX Library for Arduino 1.7.0（Waveshare AMOLED 必需）');
  job.stage = '安装 GFX Library for Arduino';
  await runStep(job, cli, ['lib', 'install', 'GFX Library for Arduino@1.7.0']);
  invalidateToolProbe();
}

async function installLibStep(job, boardId = 'nodemcu') {
  const cli = findCli();
  if (!cli) throw new Error('尚未安装 arduino-cli，请先安装 arduino-cli');

  const localZip = findCacheFile(/tft_espi.*\.zip$/i);
  if (localZip) {
    logJob(job, `[本地缓存] TFT_eSPI: ${localZip}`);
    try {
      const lib = await localLibJob(job, localZip, boardId);
      if (boardId === 'waveshare_amoled216') await installGfxLibStep(job);
      return lib;
    } catch (err) {
      logJob(job, `[本地缓存] TFT_eSPI 安装失败：${err.message}，改用网络下载`);
    }
  }

  logJob(job, '[下载] TFT_eSPI: https://github.com/Bodmer/TFT_eSPI/archive/refs/heads/master.zip');
  job.stage = '安装 / 修复 TFT_eSPI';
  await runStep(job, cli, ['lib', 'install', 'TFT_eSPI']);

  invalidateToolProbe();
  const status = await getStatus(boardId);
  if (!status.library.installed) throw new Error('TFT_eSPI 安装后仍未检测到，请查看日志');
  logJob(job, `[工具链] TFT_eSPI ${status.library.version}`);
  if (boardId === 'waveshare_amoled216') await installGfxLibStep(job);
  return status.library;
}

async function installToolchain(job, boardId = 'nodemcu', version = '', mirror = false) {
  const board = resolveModule(boardId);
  await installCliStep(job, false);
  await installCoreStep(job, board.id, version, mirror);
  await installLibStep(job, board.id);

  const status = await getStatus(board.id, '', '', mirror);
  job.result = {
    board: board.id,
    core: status.core.version,
    library: status.library.version,
  };
  logJob(job, `[工具链] ${board.label} 全部完成`);
}

/* ------------------------------- local installs ------------------------------- */

const localAssets = new Map();

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function getCoreIndex(indexUrl = CORE_INDEX) {
  const cacheDir = path.join(TOOLS_DIR, 'cache');
  const isEsp32 = indexUrl.includes('esp32');
  const cacheName = isEsp32
    ? (indexUrl.includes('_cn') ? 'package_esp32_index_cn.json' : 'package_esp32_index.json')
    : 'package_esp8266com_index.json';
  const cacheFile = path.join(cacheDir, cacheName);
  if (fs.existsSync(cacheFile)) {
    try {
      return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    } catch {
      /* re-fetch */
    }
  }

  const home = os.homedir();
  const localCache = loadCacheDir();
  const candidates = [
    localCache ? path.join(localCache, cacheName) : '',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Arduino15', cacheName) : '',
    path.join(home, '.arduino15', cacheName),
    path.join(home, 'Library', 'Arduino15', cacheName),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const text = fs.readFileSync(candidate, 'utf8');
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cacheFile, text, 'utf8');
      return JSON.parse(text);
    } catch {
      /* try next */
    }
  }

  fs.mkdirSync(cacheDir, { recursive: true });
  const res = await fetch(indexUrl, {
    headers: { 'User-Agent': 'CyberPrism' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`无法获取开发板核心索引：HTTP ${res.status}`);
  const text = await res.text();
  fs.writeFileSync(cacheFile, text, 'utf8');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('开发板核心索引格式错误');
  }
}

function copyCliIntoPlace(job, found, target) {
  if (found !== target) {
    logJob(job, `$ copy "${found}" "${target}"`);
    fs.copyFileSync(found, target);
  }
  if (process.platform !== 'win32') fs.chmodSync(target, 0o755);
}

async function localCliJob(job, filePath) {
  const base = path.basename(filePath);
  const lower = base.toLowerCase();
  const stat = fs.statSync(filePath);
  logJob(job, `[本地] arduino-cli 文件：${filePath}（${(stat.size / 1048576).toFixed(2)} MB）`);

  fs.mkdirSync(CLI_DIR, { recursive: true });
  const exeName = process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli';
  const target = path.join(CLI_DIR, exeName);

  if (lower.endsWith('.exe') || lower.endsWith('.bin') || lower === 'arduino-cli') {
    logJob(job, `$ copy "${filePath}" "${target}"`);
    fs.copyFileSync(filePath, target);
    if (process.platform !== 'win32') fs.chmodSync(target, 0o755);
  } else if (lower.endsWith('.zip')) {
    if (process.platform === 'win32') {
      try {
        await runStep(job, 'tar', ['-xf', filePath, '-C', CLI_DIR]);
      } catch {
        await runStep(job, 'powershell', [
          '-NoProfile',
          '-Command',
          `Expand-Archive -LiteralPath '${filePath.replace(/'/g, "''")}' -DestinationPath '${CLI_DIR.replace(/'/g, "''")}' -Force`,
        ]);
      }
    } else {
      try {
        await runStep(job, 'unzip', ['-o', filePath, '-d', CLI_DIR]);
      } catch {
        await runStep(job, 'tar', ['-xf', filePath, '-C', CLI_DIR]);
      }
    }
    const found = findFileRecursive(CLI_DIR, exeName, 2);
    if (!found) throw new Error('本地压缩包里找不到 arduino-cli 可执行文件');
    copyCliIntoPlace(job, found, target);
  } else if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz') || lower.endsWith('.tar')) {
    await runStep(job, 'tar', ['-xzf', filePath, '-C', CLI_DIR]);
    const found = findFileRecursive(CLI_DIR, exeName, 2);
    if (!found) throw new Error('本地压缩包里找不到 arduino-cli 可执行文件');
    copyCliIntoPlace(job, found, target);
  } else {
    throw new Error('不支持的 arduino-cli 文件类型，请选择官方 .zip / .tar.gz 或 arduino-cli 可执行文件');
  }

  const version = await runCapture(target, ['version'], 15000);
  if (!version.ok) throw new Error('本地 arduino-cli 无法运行');
  logJob(job, `[工具链] ${(version.stdout || version.stderr).trim().split('\n')[0]}`);
  return target;
}

async function localLibJob(job, filePath, boardId = 'nodemcu') {
  const cli = findCli();
  if (!cli) throw new Error('请先安装 arduino-cli，再进行 TFT_eSPI 本地安装');
  const lower = path.basename(filePath).toLowerCase();
  if (!lower.endsWith('.zip')) throw new Error('TFT_eSPI 本地安装请选择库的 .zip 文件（GitHub Download ZIP）');
  const stat = fs.statSync(filePath);
  logJob(job, `[本地] TFT_eSPI 文件：${filePath}（${(stat.size / 1048576).toFixed(2)} MB）`);
  job.stage = '安装本地 TFT_eSPI';
  logJob(job, '[本地] arduino-cli 1.x 默认禁用 --zip-path，已在本次安装启用');
  await runStep(job, cli, ['lib', 'install', '--zip-path', filePath], {
    env: { ARDUINO_LIBRARY_ENABLE_UNSAFE_INSTALL: 'true' },
  });

  invalidateToolProbe();
  const status = await getStatus(boardId);
  if (!status.library.installed) throw new Error('本地 TFT_eSPI 安装后仍未检测到');
  logJob(job, `[工具链] TFT_eSPI ${status.library.version}`);
  return status.library;
}

async function localGfxLibJob(job, filePath, boardId = 'waveshare_amoled216') {
  const cli = findCli();
  if (!cli) throw new Error('请先安装 arduino-cli，再进行 GFX Library 本地安装');
  if (!path.basename(filePath).toLowerCase().endsWith('.zip')) {
    throw new Error('GFX Library 本地安装请选择库的 .zip 文件');
  }
  const stat = fs.statSync(filePath);
  logJob(job, `[本地] GFX Library 文件：${filePath}（${(stat.size / 1048576).toFixed(2)} MB）`);
  job.stage = '安装本地 GFX Library';
  await runStep(job, cli, ['lib', 'install', '--zip-path', filePath], {
    env: { ARDUINO_LIBRARY_ENABLE_UNSAFE_INSTALL: 'true' },
  });
  invalidateToolProbe();
  const status = await getStatus(boardId);
  if (!status.gfxLibrary.installed) throw new Error('本地 GFX Library 安装后仍未检测到');
  logJob(job, `[工具链] GFX Library ${status.gfxLibrary.version}`);
  return status.gfxLibrary;
}

async function localCoreJob(job, filePath, boardId = 'nodemcu', mirror = false) {
  const board = resolveModule(boardId);
  const core = board.core;
  const pkgName = core.id.split(':')[0];
  const cli = findCli();
  if (!cli) throw new Error(`请先安装 arduino-cli，再进行 ${core.name} 本地安装`);

  const base = path.basename(filePath);
  const lower = base.toLowerCase();
  if (!(lower.endsWith('.tar.bz2') || lower.endsWith('.tar.gz') || lower.endsWith('.tgz') || lower.endsWith('.zip'))) {
    throw new Error(`${core.name} 本地安装请选择官方 .tar.bz2 / .tar.gz / .zip 文件`);
  }
  const stat = fs.statSync(filePath);
  logJob(job, `[本地] ${core.name} 文件：${filePath}（${(stat.size / 1048576).toFixed(2)} MB）`);

  const index = await getCoreIndex(coreIndexFor(board, mirror));
  const pkg = (index.packages || []).find((p) => p.name === pkgName);
  if (!pkg) throw new Error(`核心索引中没有 ${pkgName} 包`);

  let platform = (pkg.platforms || []).find(
    (p) => String(p.archiveFileName || '').toLowerCase() === lower
  );
  let version = platform?.version;
  if (!platform) {
    const match = base.match(new RegExp(`${pkgName}[-_](\\d+\\.\\d+(?:\\.\\d+)?)\\.(?:tar\\.bz2|tar\\.gz|tgz|zip)$`, 'i'));
    if (match) {
      version = match[1];
      platform = (pkg.platforms || []).find((p) => p.version === version);
    }
  }
  if (!platform || !version) {
    throw new Error(`无法从文件名识别 ${core.name} 版本，请使用官方 ${pkgName}-<version>.tar.bz2 / .zip`);
  }

  const hash = await sha256File(filePath);
  const token = crypto.randomBytes(8).toString('hex');
  const localIndex = JSON.parse(JSON.stringify(index));
  const localPkg = localIndex.packages.find((p) => p.name === pkgName);
  const localPlatform = localPkg.platforms.find((p) => p.version === version);
  const archiveUrl = `http://127.0.0.1:${PORT}/api/flash/local-core/${token}/${encodeURIComponent(base)}`;
  const indexUrl = `http://127.0.0.1:${PORT}/api/flash/local-index/${token}.json`;
  localPlatform.url = archiveUrl;
  localPlatform.archiveFileName = base;
  localPlatform.checksum = `SHA-256:${hash}`;
  localPlatform.size = String(stat.size);
  localAssets.set(token, {
    index: localIndex,
    filePath,
    filename: base,
    files: new Map([[base, filePath]]),
  });

  logJob(job, `[本地] ${core.name} 版本：${version}`);
  logJob(job, `[本地] SHA-256：${hash}`);
  logJob(job, `[本地] 本地索引：${indexUrl}`);
  logJob(job, `[本地] 本地包地址：${archiveUrl}`);
  logJob(job, '[本地] 注意：本地包只包含核心本体；编译工具链（xtensa / esptool 等）如未安装，arduino-cli 仍会联网下载。');

  job.stage = `安装本地 ${core.name}`;
  await runStep(job, cli, ['core', 'install', `${core.id}@${version}`, '--additional-urls', indexUrl]);

  invalidateToolProbe();
  const status = await getStatus(board.id);
  if (!status.core.installed) throw new Error('本地核心安装后仍未检测到，请查看日志');
  logJob(job, `[工具链] ${core.name} ${status.core.version}`);
  return status.core;
}

async function localToolJob(job, type, filePath, boardId = 'nodemcu', mirror = false) {
  const stat = fs.statSync(filePath);
  logJob(job, `[本地] 上传文件：${filePath}（${(stat.size / 1048576).toFixed(2)} MB）`);
  if (type === 'cli') await localCliJob(job, filePath);
  else if (type === 'core') await localCoreJob(job, filePath, boardId, mirror);
  else if (type === 'lib') await localLibJob(job, filePath, boardId);
  else if (type === 'gfx') await localGfxLibJob(job, filePath, boardId);
  else throw new Error('未知工具类型');
  job.result = { tool: type, installed: true, board: boardId };
}

function compareVersions(a, b) {
  const pa = String(a).split(/[.-]/).map((v) => parseInt(v, 10) || 0);
  const pb = String(b).split(/[.-]/).map((v) => parseInt(v, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/* arduino-cli 使用的 host 标识，用来挑对应平台的工具包 */
function arduinoHostId() {
  const { platform, arch } = process;
  if (platform === 'win32') {
    if (arch === 'x64') return 'x86_64-mingw32';
    if (arch === 'arm64') return 'aarch64-mingw32';
    return 'i686-mingw32';
  }
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'arm64-apple-darwin' : 'x86_64-apple-darwin';
  }
  if (arch === 'arm64') return 'aarch64-linux-gnu';
  if (arch === 'arm') return 'arm-linux-gnueabihf';
  if (arch === 'ia32') return 'i686-pc-linux-gnu';
  return 'x86_64-pc-linux-gnu';
}

/**
 * 优先用用户选择的缓存目录里的核心/工具 zip。
 * 本地找不到的工具会从依赖里剔除（这些工具只用于文件系统/调试，不影响编译与烧录），
 * 避免 arduino-cli 去 GitHub 下载而卡住。
 */
async function installCoreFromCache(job, boardId = 'nodemcu', coreVersion = '', mirror = false) {
  const dir = loadCacheDir();
  if (!dir) return null;
  const { files } = scanCacheDir();
  if (!files.length) return null;

  const board = resolveModule(boardId);
  const core = board.core;
  const pkgName = core.id.split(':')[0];
  const cli = findCli();
  if (!cli) throw new Error('请先安装 arduino-cli');

  const index = await getCoreIndex(coreIndexFor(board, mirror));
  const pkg = (index.packages || []).find((p) => p.name === pkgName);
  if (!pkg || !Array.isArray(pkg.platforms) || !pkg.platforms.length) return null;

  const platforms = pkg.platforms;
  const lowerNames = new Map(files.map((name) => [name.toLowerCase(), name]));
  const archives = files.filter((name) => /\.(zip|tar\.bz2|tar\.gz|tgz)$/i.test(name));
  const targetVersion = String(coreVersion || '').trim();

  let platform = null;
  let coreLocal = '';
  if (targetVersion) {
    // 指定版本：优先按该版本匹配 platform 和核心压缩包
    const target = platforms.find((item) => item.version === targetVersion);
    if (target) {
      platform = target;
      coreLocal = lowerNames.get(String(target.archiveFileName || '').toLowerCase())
        || archives.find((name) => new RegExp(
            `^${pkgName}[-_]${targetVersion.replace(/\./g, '\\.')}\\.(?:zip|tar\\.bz2|tar\\.gz|tgz)$`, 'i'
          ).test(name)) || '';
    }
    // 缓存目录里没有该版本的核心包，回退网络安装
    if (!coreLocal) return null;
  } else {
    for (const item of platforms) {
      const hit = lowerNames.get(String(item.archiveFileName || '').toLowerCase());
      if (hit) {
        platform = item;
        coreLocal = hit;
        break;
      }
    }
    if (!platform) {
      const re = new RegExp(`^${pkgName}[-_](\\d+\\.\\d+(?:\\.\\d+)?)\\.(?:zip|tar\\.bz2|tar\\.gz|tgz)$`, 'i');
      for (const name of archives) {
        const match = name.match(re);
        if (!match) continue;
        const found = platforms.find((item) => item.version === match[1]);
        if (found) {
          platform = found;
          coreLocal = name;
          break;
        }
      }
    }
  }
  if (!platform) {
    platform = [...platforms].sort((a, b) => compareVersions(a.version, b.version)).pop();
  }
  if (!platform) return null;

  const version = platform.version;
  const localIndex = JSON.parse(JSON.stringify(index));
  const localPkg = (localIndex.packages || []).find((p) => p.name === pkgName);
  const localPlatform = (localPkg.platforms || []).find((p) => p.version === version);
  if (!localPlatform) return null;

  const token = crypto.randomBytes(8).toString('hex');
  const matched = new Map();
  const usedNames = [];
  const metaCache = new Map();

  const prepare = async (name) => {
    if (metaCache.has(name)) return metaCache.get(name);
    const filePath = path.join(dir, name);
    const stat = fs.statSync(filePath);
    const hash = await sha256File(filePath);
    const meta = { size: stat.size, hash };
    metaCache.set(name, meta);
    return meta;
  };

  const addLocal = async (name, target) => {
    const filePath = path.join(dir, name);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
    const meta = await prepare(name);
    target.url = `http://127.0.0.1:${PORT}/api/flash/local-core/${token}/${encodeURIComponent(name)}`;
    target.archiveFileName = name;
    target.checksum = `SHA-256:${meta.hash}`;
    target.size = String(meta.size);
    matched.set(name, filePath);
    if (!usedNames.includes(name)) usedNames.push(name);
    return true;
  };

  if (coreLocal) await addLocal(coreLocal, localPlatform);

  const toolUsed = [];
  const keptDeps = [];
  const missing = [];
  const hostId = arduinoHostId();
  for (const dep of localPlatform.toolsDependencies || []) {
    const tool = (localPkg.tools || []).find((t) => t.name === dep.name && t.version === dep.version);
    if (!tool) {
      keptDeps.push(dep);
      continue;
    }
    const systems = Array.isArray(tool.systems) ? tool.systems : [];
    // arduino-cli 会按当前系统的 host 挑工具包，优先把该 host 指向本地文件
    const hostSystem = systems.find((s) => s.host === hostId)
      || systems.find((s) => /mingw32$/.test(String(s.host)))
      || systems[0];

    let localName = '';
    if (hostSystem) {
      localName = lowerNames.get(String(hostSystem.archiveFileName || '').toLowerCase()) || '';
      if (!localName) {
        for (const s of systems) {
          const hit = lowerNames.get(String(s.archiveFileName || '').toLowerCase());
          if (hit) { localName = hit; break; }
        }
      }
      if (!localName) {
        const tokens = [String(dep.name).toLowerCase(), String(dep.version).toLowerCase()];
        localName = archives.find((name) => {
          const lower = name.toLowerCase();
          return tokens.every((token) => lower.includes(token));
        }) || '';
      }
    }

    if (!localName || !hostSystem || !(await addLocal(localName, hostSystem))) {
      // 本地没有：保留官方 URL，由 arduino-cli 联网下载
      keptDeps.push(dep);
      missing.push(`${dep.name} ${dep.version}`);
      continue;
    }
    keptDeps.push(dep);
    if (!toolUsed.includes(localName)) toolUsed.push(localName);
  }
  localPlatform.toolsDependencies = keptDeps;
  if (missing.length) {
    logJob(job, `[本地缓存] 本地缺失，将从官方地址下载：${missing.join('、')}`);
  }

  if (!matched.size) return null;

  localAssets.set(token, { index: localIndex, files: matched });
  const indexUrl = `http://127.0.0.1:${PORT}/api/flash/local-index/${token}.json`;
  logJob(job, `[本地缓存] 目录：${dir}`);
  if (coreLocal) logJob(job, `[本地缓存] 核心：${coreLocal}`);
  else logJob(job, '[本地缓存] 未找到核心包，核心将从官方地址下载');
  if (toolUsed.length) logJob(job, `[本地缓存] 工具：${toolUsed.join(', ')}`);
  logJob(job, `[本地缓存] 本地索引：${indexUrl}`);

  job.stage = `使用本地缓存安装 ${core.name}`;
  await runStep(job, cli, ['core', 'install', `${core.id}@${version}`, '--additional-urls', indexUrl]);

  invalidateToolProbe();
  const status = await getStatus(board.id);
  if (!status.core.installed) throw new Error('本地缓存安装后仍未检测到核心');
  logJob(job, `[工具链] ${core.name} ${status.core.version}`);
  return status.core;
}

/* arduino-cli 的数据目录（核心与工具都装在这里） */
function arduinoDataDir() {
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'Arduino15');
  }
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Arduino15');
  return path.join(os.homedir(), '.arduino15');
}

/**
 * 直接用本地 zip 解压安装核心与工具（绕过 arduino-cli 的下载器）。
 * 仅 Windows：使用系统自带的 bsdtar（支持 zip + --strip-components）。
 * 关键工具（编译器 / esptool）缺失时返回 null，交给其他安装方式。
 */
async function installCoreByExtract(job, boardId = 'nodemcu', coreVersion = '', mirror = false) {
  if (process.platform !== 'win32') return null;
  const dir = loadCacheDir();
  if (!dir) return null;
  const { files } = scanCacheDir();
  if (!files.length) return null;

  const board = resolveModule(boardId);
  const core = board.core;
  const pkgName = core.id.split(':')[0];
  const arch = core.id.split(':')[1] || pkgName;
  if (!findCli()) return null;

  const index = await getCoreIndex(coreIndexFor(board, mirror));
  const pkg = (index.packages || []).find((p) => p.name === pkgName);
  if (!pkg || !Array.isArray(pkg.platforms)) return null;

  const targetVersion = String(coreVersion || core.version || '').trim();
  const platform = pkg.platforms.find(
    (p) => (!targetVersion || p.version === targetVersion) && p.archiveFileName && files.includes(p.archiveFileName)
  );
  if (!platform) return null;

  const lowerFiles = new Map(files.map((name) => [name.toLowerCase(), name]));
  const findZip = (name) => {
    const hit = lowerFiles.get(String(name || '').toLowerCase());
    return hit ? path.join(dir, hit) : '';
  };

  let compilerTool = 'riscv32-esp-elf-gcc';
  if (board.chip === 'ESP32') compilerTool = 'xtensa-esp32-elf-gcc';
  else if (board.chip === 'ESP32-S2') compilerTool = 'xtensa-esp32s2-elf-gcc';
  else if (board.chip === 'ESP32-S3') compilerTool = 'xtensa-esp32s3-elf-gcc';
  const required = new Set([compilerTool, 'esptool_py']);

  const plan = [];
  const skipped = [];
  const downloadFailed = [];
  const hostId = arduinoHostId();
  for (const dep of platform.toolsDependencies || []) {
    const tool = (pkg.tools || []).find((t) => t.name === dep.name && t.version === dep.version);
    if (!tool) continue;
    let zip = '';
    for (const system of tool.systems || []) {
      zip = findZip(system.archiveFileName);
      if (zip) break;
    }
    if (!zip) {
      if (required.has(dep.name)) return null;
      // 本地没有：记录官方下载地址，稍后联网补齐
      const system = (tool.systems || []).find((s) => s.host === hostId && s.url)
        || (tool.systems || []).find((s) => s.url);
      if (!system) {
        skipped.push(`${dep.name} ${dep.version}`);
        continue;
      }
      plan.push({ dep, zip: '', url: system.url, archiveFileName: system.archiveFileName || dep.name });
      continue;
    }
    plan.push({ dep, zip });
  }

  const base = path.join(arduinoDataDir(), 'packages', pkgName);
  const platformDest = path.join(base, 'hardware', arch, platform.version);
  logJob(job, `[离线安装] 用本地压缩包解压安装 ${core.name} ${platform.version}`);
  logJob(job, `[离线安装] 目录：${dir}`);

  job.stage = `离线解压 ${core.name}`;
  fs.mkdirSync(platformDest, { recursive: true });
  await runStep(job, 'tar', ['-xf', path.join(dir, platform.archiveFileName), '-C', platformDest, '--strip-components=1']);

  for (const item of plan) {
    const { dep } = item;
    const dest = path.join(base, 'tools', dep.name, dep.version);
    let zipPath = item.zip;
    let tempZip = '';
    if (!zipPath) {
      tempZip = path.join(os.tmpdir(), `cyberprism-${dep.name}-${Date.now()}.zip`);
      logJob(job, `[离线安装] ${dep.name}@${dep.version} 本地缺失，从官方地址下载：${item.url}`);
      try {
        await downloadFile(item.url, tempZip, job);
        zipPath = tempZip;
      } catch (err) {
        logJob(job, `[离线安装] ${dep.name} 下载失败：${err.message}（已跳过，不影响编译与烧录）`);
        downloadFailed.push(`${dep.name} ${dep.version}`);
        if (tempZip) fs.rmSync(tempZip, { force: true });
        continue;
      }
    }
    fs.mkdirSync(dest, { recursive: true });
    logJob(job, `[离线安装] ${dep.name}@${dep.version} ← ${path.basename(zipPath)}`);
    try {
      await runStep(job, 'tar', ['-xf', zipPath, '-C', dest, '--strip-components=1']);
    } catch (err) {
      logJob(job, `[离线安装] ${dep.name} 解压失败：${err.message}`);
    }
    if (tempZip) fs.rmSync(tempZip, { force: true });
  }
  if (skipped.length) {
    logJob(job, `[离线安装] 无法获取（不影响编译与烧录）：${skipped.join('、')}`);
  }
  if (downloadFailed.length) {
    logJob(job, `[离线安装] 以下工具联网下载失败，已跳过（不影响编译与烧录）：${downloadFailed.join('、')}`);
  }

  invalidateToolProbe();
  const status = await getStatus(board.id);
  if (!status.core.installed) return null;
  logJob(job, `[工具链] ${core.name} ${status.core.version}（离线解压完成）`);
  return status.core;
}

/* ----------------------------- config generation ---------------------------- */

function cString(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function setDefine(content, name, value, enabled = true) {
  const re = new RegExp(`^(\\s*)(//\\s*)?#define\\s+${name}\\b[^\\r\\n]*`, 'm');
  const line = `${enabled ? '' : '// '}#define ${name}${value === '' ? '' : ` ${value}`}`;
  if (re.test(content)) return content.replace(re, (m, indent) => indent + line);
  return content + (content.endsWith('\n') ? '' : '\n') + line + '\n';
}

function sanitizeConfig(input = {}, requirePort = false) {
  const ssid = String(input.ssid ?? '').trim();
  const password = String(input.password ?? '');
  if (!ssid) throw new Error('请填写 Wi-Fi 名称');
  if (Buffer.byteLength(ssid) > 32) throw new Error('Wi-Fi 名称过长（最多 32 字节）');
  if (Buffer.byteLength(password) > 64) throw new Error('Wi-Fi 密码过长（最多 64 字节）');
  if (password && password.length < 8) throw new Error('Wi-Fi 密码至少 8 位；开放网络请留空');

  const port = String(input.port ?? '').trim();
  if (requirePort) {
    if (!port) throw new Error('请选择开发板串口');
    if (!/^(COM\d{1,3}|\/dev\/[A-Za-z0-9._\/-]+|tty[A-Za-z0-9._-]+)$/i.test(port)) {
      throw new Error('串口格式不正确');
    }
  }

  const { series: board, psram } = resolveModuleSelection(input.module || input.board, input.psram || input.memory);
  const isWaveshareAmoled = board.id === 'waveshare_amoled216';
  let display = resolveDisplay(input.driver, input.resolution, input.display);
  if (isWaveshareAmoled) display = resolveDisplay('co5300', '480x480');
  if (display.driver === 'co5300') {
    if (board.chip !== 'ESP32-S3') throw new Error('CO5300 AMOLED 仅支持 ESP32-S3');
    if (psram.id === 'none') throw new Error('CO5300 AMOLED 需要 ESP32-S3 + PSRAM（480×480 帧缓冲约 460KB）');
  }
  const sceneCatalog = flashSceneCatalog();
  if (!sceneCatalog.length) throw new Error('未找到可编译的场景');
  const allSceneIds = sceneCatalog.map((scene) => scene.id);
  let scenes;
  if (input.scenes === undefined) {
    scenes = allSceneIds;
  } else {
    if (!Array.isArray(input.scenes)) throw new Error('场景选择格式不正确');
    const wanted = new Set(input.scenes.map((value) => sceneUidFor(value) || String(value)));
    scenes = allSceneIds.filter((id) => wanted.has(id));
    if (!scenes.length) throw new Error('请至少选择一个场景');
  }
  const fqbn = psram.fqbn ? `${board.fqbn}:${psram.fqbn}` : board.fqbn;
  const rule = board.pinRules;
  const maxPin = rule.max;
  const pinDefault = board.pins;
  const noRst = input.noRst === true;
  const pins = {
    mosi: clampInt(input.pins?.mosi, 0, maxPin, pinDefault.mosi),
    sclk: clampInt(input.pins?.sclk, 0, maxPin, pinDefault.sclk),
    cs: clampInt(input.pins?.cs, 0, maxPin, pinDefault.cs),
    dc: clampInt(input.pins?.dc, 0, maxPin, pinDefault.dc),
    rst: noRst ? -1 : clampInt(input.pins?.rst, 0, maxPin, pinDefault.rst),
  };
  const isReserved = (pin) => rule.reserved.some(([lo, hi]) => pin >= lo && pin <= hi);
  if (display.driver !== 'co5300') {
    for (const [name, pin] of Object.entries(pins)) {
      if (pin === -1) continue;
      if (isReserved(pin)) {
        throw new Error(`GPIO${pin} 不能用于 ${name.toUpperCase()}（${board.label} 的保留引脚：${rule.note}）`);
      }
    }
    const activePins = Object.values(pins).filter((pin) => pin >= 0);
    if (new Set(activePins).size !== activePins.length) throw new Error('引脚不能重复');
  }

  const spi = [10000000, 20000000, 27000000, 40000000, 80000000].includes(Number(input.spi))
    ? Number(input.spi)
    : (board.id === 'waveshare_amoled216' ? 80000000
       : (display.driver === 'co5300' ? 40000000 : 27000000));

  return {
    ssid,    password,
    port,
    module: board.id,
    moduleLabel: board.label,
    chip: board.chip,
    psram: psram.id,
    psramLabel: psram.label,
    fqbn,
    coreId: board.core.id,
    coreIndex: board.core.index,
    minCore: board.minCore,
    framebuffer: Boolean(psram.fb),
    scenes,
    driver: display.driver,
    driverMacro: display.driverMacro,
    resolution: display.resolution,
    resolutionLabel: display.resolutionLabel,
    display: display.displayId,
    displayName: display.displayName,
    width: display.width,
    height: display.height,
    rotation: (clampInt(input.rotation, 0, 3, 0) + ((board.id === 'waveshare_amoled216' && input.mirror === undefined) ? 2 : 0)) & 3,
    yOffset: clampInt(input.yOffset, 0, 480, 0),
    mirror: (board.id === 'waveshare_amoled216' && input.mirror === undefined)
      ? 1
      : (input.mirror === false ? 0 : 1),
    noRst,
    fps: clampInt(input.fps, 1, 30, 12),
    brightness: clampInt(input.brightness, 10, 100, 100),
    colorOrder: input.colorOrder === 'rgb' ? 'rgb' : 'bgr',
    inversion: Boolean(input.inversion),
    spi,
    spiMode: [0, 1, 2, 3].includes(Number(input.spiMode)) ? Number(input.spiMode) : 0,
    pins,
  };
}

function generateConfig(cfg) {
  let content = fs.readFileSync(path.join(FIRMWARE_DIR, 'config.h'), 'utf8');
  content = setDefine(content, 'WIFI_SSID', cString(cfg.ssid));
  content = setDefine(content, 'WIFI_PASS', cString(cfg.password));
  const isCo5300 = cfg.driverMacro === 'CO5300_DRIVER';
  // CO5300 面板是 480x480，但现有场景按 320x320 绘制；保持逻辑分辨率 320 并居中。
  content = setDefine(content, 'SCR_W', isCo5300 ? 320 : cfg.width);
  content = setDefine(content, 'SCR_H', isCo5300 ? 320 : cfg.height);
  if (isCo5300) {
    content = setDefine(content, 'AMOLED_PANEL_W', cfg.width);
    content = setDefine(content, 'AMOLED_PANEL_H', cfg.height);
    content = setDefine(content, 'AMOLED_OFFSET_X', Math.max(0, Math.floor((cfg.width - 320) / 2)));
    content = setDefine(content, 'AMOLED_OFFSET_Y', Math.max(0, Math.floor((cfg.height - 320) / 2)));
  }
  content = setDefine(content, 'SCREEN_ROTATION', cfg.rotation);
  content = setDefine(content, 'MIRROR_X', cfg.mirror);
  content = setDefine(content, 'DEFAULT_FPS', cfg.fps);
  content = setDefine(content, 'DEFAULT_BRIGHTNESS', cfg.brightness);
  content = setDefine(content, 'TFT_MOSI', cfg.pins.mosi);
  content = setDefine(content, 'TFT_SCLK', cfg.pins.sclk);
  content = setDefine(content, 'TFT_CS', cfg.pins.cs);
  content = setDefine(content, 'TFT_DC', cfg.pins.dc);
  content = setDefine(content, 'TFT_RST', cfg.pins.rst);
  for (const driver of DISPLAY_DRIVERS) {
    content = setDefine(content, `${driver}_DRIVER`, '', cfg.driverMacro === `${driver}_DRIVER`);
  }
  if (cfg.driverMacro === 'CO5300_DRIVER') {
    const isWaveshare = cfg.module === 'waveshare_amoled216';
    // TFT_eSPI 仍参与编译（场景 API 依赖它），用 ST7796 作为编译兜底。
    content = setDefine(content, 'ST7796_DRIVER', '', true);
    content = setDefine(content, 'CO5300_WAVESHARE', '', isWaveshare);
    content = setDefine(content, 'CO5300_PIN_SCLK', isWaveshare ? 38 : 12);
    content = setDefine(content, 'CO5300_PIN_D0', isWaveshare ? 4 : 11);
    content = setDefine(content, 'CO5300_PIN_D1', isWaveshare ? 5 : 13);
    content = setDefine(content, 'CO5300_PIN_D2', isWaveshare ? 6 : 14);
    content = setDefine(content, 'CO5300_PIN_D3', isWaveshare ? 7 : 21);
    content = setDefine(content, 'CO5300_PIN_CS', isWaveshare ? 12 : 10);
    content = setDefine(content, 'CO5300_PIN_RST', isWaveshare ? 39 : 9);
  }
  content = setDefine(content, 'TFT_RGB_ORDER', '1', isCo5300 || cfg.colorOrder === 'rgb');
  content = setDefine(content, 'TFT_INVERSION_ON', '', cfg.inversion);
  content = setDefine(content, 'TFT_INVERSION_OFF', '', !cfg.inversion);
  content = setDefine(content, 'SPI_FREQUENCY', cfg.spi);
  content = setDefine(content, 'LCD_DATA_FREQ', cfg.spi);
  content = setDefine(content, 'TFT_SPI_MODE', ['SPI_MODE0', 'SPI_MODE1', 'SPI_MODE2', 'SPI_MODE3'][cfg.spiMode] || 'SPI_MODE0');
  content = setDefine(content, 'TFT_Y_OFFSET', cfg.yOffset || 0);
  // TK015F4000 定制初始化已从烧录参数中移除，一键烧录始终关闭。
  content = setDefine(content, 'PANEL_VENDOR_INIT', 0);
  return content;
}

function redactConfig(text) {
  return text.replace(/(#define\s+WIFI_PASS\s+)"(?:[^"\\]|\\.)*"/, '$1"********"');
}

/* -------------------------------- flashing -------------------------------- */

async function prepareBuild(cfg, job) {
  job.stage = '生成固件配置';
  fs.rmSync(BUILD_ROOT, { recursive: true, force: true });
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const file of ['CyberPrism.ino', 'scenes.h']) {
    fs.copyFileSync(path.join(FIRMWARE_DIR, file), path.join(BUILD_DIR, file));
  }
  const srcDir = path.join(FIRMWARE_DIR, 'src');
  if (fs.existsSync(srcDir)) {
    fs.cpSync(srcDir, path.join(BUILD_DIR, 'src'), { recursive: true });
  }
  const sceneCatalog = flashSceneCatalog();
  const selectedScenes = new Set(cfg.scenes || sceneCatalog.map((scene) => scene.id));
  // 全息文字依赖 bitmap 位图场景；即使烧录时未勾选，也自动带上，避免文字推送后黑屏。
  if (sceneCatalog.some((scene) => scene.id === SCENE_UID_BY_ID.bitmap)) {
    selectedScenes.add(SCENE_UID_BY_ID.bitmap);
  }
  const buildScenesDir = path.join(BUILD_DIR, 'src', 'scenes');
  for (const scene of sceneCatalog) {
    if (!selectedScenes.has(scene.id) && scene.id !== 'custom') {
      fs.rmSync(path.join(buildScenesDir, scene.file || `${scene.id}.cpp`), { force: true });
    }
  }
  fs.writeFileSync(path.join(buildScenesDir, 'registry.cpp'), generateSceneRegistry([...selectedScenes]), 'utf8');
  fs.writeFileSync(path.join(BUILD_DIR, 'config.h'), generateConfig(cfg), 'utf8');
  const board = resolveModule(cfg.module);
  const psramLabel = cfg.psramLabel && cfg.psram !== 'none' ? `（${cfg.psramLabel}）` : '';
  const sceneNames = sceneCatalog.filter((scene) => selectedScenes.has(scene.id)).map((scene) => scene.label);
  const sceneText = sceneNames.length === sceneCatalog.length
    ? `全部 ${sceneCatalog.length} 个场景`
    : `${sceneNames.join('、')}（${sceneNames.length}/${sceneCatalog.length}）`;
  logJob(job, `[场景] ${sceneText}`);
  logJob(job, `[配置] ${board.label}${psramLabel} · ${cfg.displayName} · 旋转 ${cfg.rotation} · 镜像 ${cfg.mirror ? '开' : '关'} · ${cfg.colorOrder.toUpperCase()} · SPI ${(cfg.spi / 1000000).toFixed(0)}MHz · 模式 ${cfg.spiMode}${cfg.yOffset ? ` · Y偏移 ${cfg.yOffset}` : ''}${cfg.noRst ? ' · RST 不使用' : ''}`);
  logJob(job, `[接线] MOSI ${cfg.pins.mosi} · SCLK ${cfg.pins.sclk} · CS ${cfg.pins.cs} · DC ${cfg.pins.dc} · RST ${cfg.noRst ? '不使用' : cfg.pins.rst}`);
  if (cfg.framebuffer) {
    logJob(job, '[显示] ESP32-S3 帧缓冲模式：PSRAM 帧缓存 + 变化区域 DMA 推屏（TFT_eSPI 只做面板初始化）');
  }
}

async function flashJob(job, cfg, upload) {
  const cli = findCli();
  const board = resolveModule(cfg.module);
  if (!cli) throw new Error('尚未安装工具链，请先点击“安装工具链”');
  const status = await getStatus(cfg.module, '', cfg.psram);
  if (!status.core.installed || !status.library.installed) {
    throw new Error(`${board.core.name} 或 TFT_eSPI 未安装，请先安装工具链`);
  }
  if (board.id === 'waveshare_amoled216' && !status.gfxLibrary.ready) {
    throw new Error('Waveshare AMOLED 需要 GFX Library for Arduino 1.7.0，请先安装工具链');
  }
  if (board.minCore && status.core.version && compareVersions(normalizeCoreVersion(status.core.version), board.minCore) < 0) {
    throw new Error(`「${board.label}」需要 ${board.core.name} ≥ ${board.minCore}，当前安装的是 ${status.core.version}；请在“ESP32 核心版本”里选择 ${board.minCore} 或更新版本后重新安装工具链`);
  }

  await prepareBuild(cfg, job);

  job.stage = '编译固件';
  logJob(job, `[编译] ${board.label} · ${cfg.displayName} · 首次编译可能需要 1–3 分钟…`);
  // TFT_eSPI 库自身也要用这份 config.h，否则库会按自带的 ILI9341/NodeMCU 默认配置编译，
  // 导致驱动、引脚与 sketch 不一致（典型现象：只有背光、无画面）。
  const setupPath = path.join(BUILD_DIR, 'config.h').replace(/\\/g, '/');
  const cppExtraFlags = `-DTFT_ESPI_USER_SETUP_PATH="${setupPath}"`
    + (cfg.module === 'waveshare_amoled216' ? ' -DESP32QSPI_MAX_PIXELS_AT_ONCE=8192' : '');
  await runStep(job, cli, [
    'compile',
    '--fqbn',
    cfg.fqbn,
    '--output-dir',
    OUT_DIR,
    '--build-property',
    `compiler.cpp.extra_flags=${cppExtraFlags}`,
    BUILD_DIR,
  ]);

  const files = fs.readdirSync(OUT_DIR);
  const binName = files.find((f) => f.endsWith('.ino.bin')) || files.find((f) => f.endsWith('.bin'));
  if (!binName) throw new Error('编译完成但没有找到 .bin 文件');
  const binPath = path.join(OUT_DIR, binName);
  const binSize = fs.statSync(binPath).size;
  logJob(job, `[编译] ${binName} · ${(binSize / 1024).toFixed(1)} KB`);

  if (!upload) {
    job.result = { bin: binName, size: binSize, uploaded: false };
    return;
  }

  job.stage = '烧录到开发板';
  logJob(job, `[烧录] 端口 ${cfg.port}，请保持 USB 连接…`);
  try {
    await runStep(job, cli, [
      'upload',
      '-p',
      cfg.port,
      '--fqbn',
      cfg.fqbn,
      '--input-dir',
      OUT_DIR,
      BUILD_DIR,
    ]);
  } catch (err) {
    const recent = job.lines.slice(-8).join('\n');
    if (cfg.chip === 'ESP32-S3' && /Failed to connect|No serial data received/i.test(recent)) {
      logJob(job, '[提示] ESP32-S3 的原生 USB 口在运行应用固件时无法被 esptool 自动复位。');
      logJob(job, '[提示] 请把数据线改插到板子上标着 UART / COM 的 USB 口（推荐，之后可自动烧录与看日志）；');
      logJob(job, '[提示] 如果板子只有一个 USB 口：按住 BOOT 键 → 点一下 RESET / RST → 松开 BOOT，进入下载模式后重新点击“编译并烧录”。');
    }
    throw err;
  }

  job.result = {
    bin: binName,
    size: binSize,
    uploaded: true,
    port: cfg.port,
    module: cfg.module,
    display: cfg.display,
  };
  logJob(job, `[烧录] 上传完成（${board.label} · ${cfg.displayName}），开发板正在重启`);
}

/* --------------------------------- routing -------------------------------- */

function requireLocal(req, res) {
  const remote = req.socket.remoteAddress || '';
  const isLocal = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (!isLocal) {
    sendJSON(res, 403, { ok: false, error: '该功能只允许在运行 npm start 的电脑上访问' });
    return false;
  }
  const origin = req.headers.origin;
  const allowedOrigins = new Set([
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
    `http://[::1]:${PORT}`,
  ]);
  if (origin && !allowedOrigins.has(origin)) {
    sendJSON(res, 403, { ok: false, error: '非法来源，只服务本机页面' });
    return false;
  }
  return true;
}

async function handleFlashApi(req, res, pathname) {
  if (!requireLocal(req, res)) return;

  try {
    if (pathname === '/api/flash/status' && (req.method === 'GET' || req.method === 'HEAD')) {
      const url = new URL(req.url, 'http://localhost');
      const moduleId = url.searchParams.get('module') || url.searchParams.get('board') || '';
      const version = url.searchParams.get('version') || '';
      const psram = url.searchParams.get('psram') || url.searchParams.get('memory') || '';
      const mirror = url.searchParams.get('mirror') === '1' || url.searchParams.get('mirror') === 'true';
      const status = await getStatus(moduleId, version, psram, mirror);
      return sendJSON(res, 200, { ok: true, ...status });
    }

    if (pathname === '/api/flash/meta' && (req.method === 'GET' || req.method === 'HEAD')) {
      const sceneCatalog = flashSceneCatalog();
      return sendJSON(res, 200, {
        ok: true,
        modules: FLASH_SERIES_GROUPS.map((group) => ({
          key: group.key,
          label: group.label,
          items: group.items.map((m) => ({
            id: m.id,
            label: m.label,
            group: m.group,
            chip: m.chip,
            family: m.family,
            fqbn: m.fqbn,
            pins: m.pins,
            pinRules: m.pinRules,
            pinsNote: m.pinsNote,
            psramOptions: m.psramOptions,
            defaultPsram: m.defaultPsram,
            minCore: m.minCore,
            note: m.note,
            coreName: m.core.name,
            coreVersion: m.core.version,
          })),
        })),
        drivers: DISPLAY_DRIVER_PRESETS.map((d) => ({
          id: d.id,
          name: d.name,
          macro: d.macro,
        })),
        resolutions: FLASH_RESOLUTIONS,
        serialDrivers: SERIAL_DRIVER_TYPES,
        scenes: sceneCatalog.map((scene) => ({
          id: scene.id,
          sceneId: scene.sceneId,
          label: scene.label,
          category: scene.category,
          tags: scene.tags,
          builtin: scene.builtin,
        })),
        defaultScenes: sceneCatalog.map((scene) => scene.id),
        defaults: parseDefaults(),
      });
    }

    if (pathname === '/api/flash/ports' && (req.method === 'GET' || req.method === 'HEAD')) {
      const ports = await getPorts();
      return sendJSON(res, 200, { ok: true, ports });
    }

    if (pathname === '/api/flash/drivers' && (req.method === 'GET' || req.method === 'HEAD')) {
      const drivers = await getDriverStatus();
      return sendJSON(res, 200, { ok: true, ...drivers });
    }

    if (pathname === '/api/flash/wifi' && (req.method === 'GET' || req.method === 'HEAD')) {
      const refresh = new URL(req.url, 'http://localhost').searchParams.get('refresh') === '1';
      const wifi = await getWifiNetworks(refresh);
      return sendJSON(res, 200, { ok: true, ...wifi });
    }

    if (pathname === '/api/flash/driver/install' && req.method === 'POST') {
      const body = await readJSON(req);
      const type = body.type === 'cp210x' ? 'cp210x' : body.type === 'ch340' ? 'ch340' : '';
      if (!type) return sendJSON(res, 400, { ok: false, error: '驱动类型必须是 ch340 或 cp210x' });
      if (process.platform !== 'win32') {
        return sendJSON(res, 400, { ok: false, error: '网页一键安装驱动仅支持 Windows；Linux / macOS 通常已内置驱动' });
      }
      const job = createJob('driver');
      runJob(job, (j) => installDriverJob(j, type));
      return sendJSON(res, 200, { ok: true, jobId: job.id });
    }

    if (pathname === '/api/flash/cache-dir' && (req.method === 'GET' || req.method === 'HEAD')) {
      return sendJSON(res, 200, { ok: true, ...scanCacheDir() });
    }

    if (pathname === '/api/flash/cache-dir' && req.method === 'POST') {
      const body = await readJSON(req);
      const result = saveCacheDir(body.path);
      return sendJSON(res, 200, { ok: true, ...result });
    }

    if (pathname === '/api/flash/cache-dir/pick' && req.method === 'POST') {
      const selected = await pickDirectoryNative();
      if (!selected) {
        return sendJSON(res, 200, { ok: true, cancelled: true, ...scanCacheDir() });
      }
      const result = saveCacheDir(selected);
      return sendJSON(res, 200, { ok: true, ...result });
    }

    if (pathname === '/api/flash/preview' && req.method === 'POST') {
      const body = await readJSON(req);
      const cfg = sanitizeConfig(body, false);
      return sendJSON(res, 200, { ok: true, config: redactConfig(generateConfig(cfg)) });
    }

    if (pathname === '/api/flash/tool/install' && req.method === 'POST') {
      const body = await readJSON(req);
      const type = ['cli', 'core', 'lib', 'gfx'].includes(body.type) ? body.type : '';
      const boardId = resolveModule(body.module || body.board).id;
      const board = resolveModule(boardId);
      if (!type) return sendJSON(res, 400, { ok: false, error: '工具类型必须是 cli / core / lib / gfx' });
      if (type !== 'cli' && !findCli()) {
        return sendJSON(res, 400, { ok: false, error: '请先安装 arduino-cli，再安装开发板核心、TFT_eSPI 或 GFX Library' });
      }
      const job = createJob(`tool-${type}`);
      runJob(job, async (j) => {
        if (type === 'cli') await installCliStep(j, true);
        else if (type === 'core') await installCoreStep(j, board.id, body.version, body.mirror === true);
        else if (type === 'lib') await installLibStep(j, board.id);
        else await installGfxLibStep(j);
        const status = await getStatus(board.id, '', '', body.mirror === true);
        j.result = {
          tool: type,
          board: board.id,
          installed: type === 'cli' ? status.cli.installed : type === 'core' ? status.core.installed : type === 'gfx' ? status.gfxLibrary.installed : status.library.installed,
        };
      });
      return sendJSON(res, 200, { ok: true, jobId: job.id });
    }

    if (pathname === '/api/flash/tool/local' && req.method === 'POST') {
      if (activeJob) return sendJSON(res, 409, { ok: false, error: '已有任务正在运行，请等待完成' });
      const url = new URL(req.url, 'http://localhost');
      const type = ['cli', 'core', 'lib', 'gfx'].includes(url.searchParams.get('type')) ? url.searchParams.get('type') : '';
      const boardId = resolveModule(url.searchParams.get('module') || url.searchParams.get('board')).id;
      const board = resolveModule(boardId);
      if (!type) return sendJSON(res, 400, { ok: false, error: '工具类型必须是 cli / core / lib / gfx' });
      if (type !== 'cli' && !findCli()) {
        return sendJSON(res, 400, { ok: false, error: '请先安装 arduino-cli，再安装开发板核心、TFT_eSPI 或 GFX Library' });
      }

      let safeName = path.basename(String(url.searchParams.get('filename') || 'upload.bin'))
        .replace(/[^\p{L}\p{N}._()+ -]/gu, '_')
        .slice(0, 120);
      if (!safeName || safeName === '.' || safeName === '..') safeName = 'upload.bin';
      const lower = safeName.toLowerCase();
      const allowed = type === 'cli'
        ? /\.(zip|tar\.gz|tgz|exe|bin)$/.test(lower) || lower === 'arduino-cli'
        : type === 'core'
          ? /\.(tar\.bz2|tar\.gz|tgz|zip)$/.test(lower)
          : lower.endsWith('.zip');
      if (!allowed) {
        const expected = type === 'cli'
          ? '.zip / .tar.gz / .exe'
          : type === 'core'
            ? '开发板核心官方压缩包（.tar.bz2 / .zip）'
            : '库的 .zip 文件';
        return sendJSON(res, 400, { ok: false, error: `文件类型不支持，请选择 ${expected}` });
      }

      const length = Number(req.headers['content-length'] || 0);
      if (length > MAX_UPLOAD) {
        return sendJSON(res, 413, { ok: false, error: '文件超过 512MB 限制' });
      }

      const uploadId = crypto.randomBytes(8).toString('hex');
      const uploadDir = path.join(TOOLS_DIR, 'uploads', uploadId);
      fs.mkdirSync(uploadDir, { recursive: true });
      const dest = path.join(uploadDir, safeName);
      const out = fs.createWriteStream(dest);
      let received = 0;
      let tooBig = false;

      req.on('data', (chunk) => {
        received += chunk.length;
        if (received > MAX_UPLOAD && !tooBig) {
          tooBig = true;
          req.destroy();
          out.destroy();
        }
      });
      req.on('aborted', () => {
        out.destroy();
        fs.rmSync(uploadDir, { recursive: true, force: true });
      });
      out.on('error', (err) => {
        try {
          sendJSON(res, 500, { ok: false, error: `保存上传文件失败：${err.message}` });
        } catch {
          /* ignore */
        }
      });
      out.on('finish', () => {
        if (tooBig) return;
        try {
          const stat = fs.statSync(dest);
          if (stat.size < 16) throw new Error('上传文件内容为空');
          const job = createJob('tool-local');
          const mirror = url.searchParams.get('mirror') === '1' || url.searchParams.get('mirror') === 'true';
          runJob(job, (j) => localToolJob(j, type, dest, board.id, mirror));
          sendJSON(res, 200, { ok: true, jobId: job.id, filename: safeName, size: stat.size });
        } catch (err) {
          fs.rmSync(uploadDir, { recursive: true, force: true });
          try {
            sendJSON(res, 400, { ok: false, error: err.message || '上传失败' });
          } catch {
            /* ignore */
          }
        }
      });
      req.pipe(out);
      return;
    }

    if (pathname.startsWith('/api/flash/local-index/') && (req.method === 'GET' || req.method === 'HEAD')) {
      const token = pathname.slice('/api/flash/local-index/'.length).replace(/\.json$/i, '');
      const entry = localAssets.get(token);
      if (!entry) return sendJSON(res, 404, { ok: false, error: '本地索引不存在或已过期' });
      const body = JSON.stringify(entry.index);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }

    if (pathname.startsWith('/api/flash/local-core/') && (req.method === 'GET' || req.method === 'HEAD')) {
      const rest = pathname.slice('/api/flash/local-core/'.length);
      const slash = rest.indexOf('/');
      const token = slash >= 0 ? rest.slice(0, slash) : '';
      const filename = slash >= 0 ? decodeURIComponent(rest.slice(slash + 1)) : '';
      const entry = localAssets.get(token);
      let filePath = entry
        ? (entry.files ? entry.files.get(filename) : entry.filename === filename ? entry.filePath : '')
        : '';
      // 文件名可能经过一次额外编码，退回到唯一文件
      if (!filePath && entry && entry.files && entry.files.size === 1) {
        filePath = [...entry.files.values()][0];
      }
      if (!filePath || !fs.existsSync(filePath)) {
        return sendJSON(res, 404, { ok: false, error: '本地核心包不存在' });
      }
      const total = fs.statSync(filePath).size;
      let start = 0;
      let end = total - 1;
      let partial = false;
      const range = String(req.headers.range || '').trim();
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (m) {
          if (m[1]) start = parseInt(m[1], 10);
          if (m[2]) end = parseInt(m[2], 10);
          else end = total - 1;
          if (!Number.isFinite(start) || start < 0) start = 0;
          if (!Number.isFinite(end) || end >= total) end = total - 1;
          if (start > end) {
            res.writeHead(416, { 'Content-Range': `bytes */${total}` });
            res.end();
            return;
          }
          partial = true;
        }
      }
      const headers = {
        'Content-Type': 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Cache-Control': 'no-store',
      };
      if (partial) headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
      res.writeHead(partial ? 206 : 200, headers);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    if (pathname === '/api/flash/setup' && req.method === 'POST') {
      const body = await readJSON(req);
      const boardId = resolveModule(body.module || body.board).id;
      const job = createJob('setup');
      runJob(job, (j) => installToolchain(j, boardId, body.version, body.mirror === true));
      return sendJSON(res, 200, { ok: true, jobId: job.id });
    }

    if (pathname === '/api/flash/flash' && req.method === 'POST') {
      const body = await readJSON(req);
      const upload = body.upload !== false;
      const cfg = sanitizeConfig(body.config || body, upload);
      const job = createJob('flash');
      runJob(job, (j) => flashJob(j, cfg, upload));
      return sendJSON(res, 200, { ok: true, jobId: job.id });
    }

    if (pathname === '/api/flash/active' && (req.method === 'GET' || req.method === 'HEAD')) {
      return sendJSON(res, 200, { ok: true, job: jobSnapshot(activeJob) });
    }

    if (pathname.startsWith('/api/flash/job/') && pathname.endsWith('/cancel') && req.method === 'POST') {
      const id = pathname.slice('/api/flash/job/'.length, -'/cancel'.length);
      const job = jobs.get(id);
      if (!job) return sendJSON(res, 404, { ok: false, error: '任务不存在' });
      if (job !== activeJob || !['running', 'cancelling'].includes(job.status)) {
        return sendJSON(res, 409, { ok: false, error: '任务已结束，无需停止' });
      }
      cancelJob(job);
      return sendJSON(res, 200, { ok: true, cancelled: true });
    }

    if (pathname.startsWith('/api/flash/job/') && req.method === 'GET') {
      const id = pathname.slice('/api/flash/job/'.length);
      const job = jobs.get(id);
      if (!job) return sendJSON(res, 404, { ok: false, error: '任务不存在' });
      return sendJSON(res, 200, {
        ok: true,
        job: jobSnapshot(job),
      });
    }

    if (pathname === '/api/flash/firmware' && req.method === 'GET') {
      let files = [];
      try {
        files = fs.readdirSync(OUT_DIR);
      } catch {
        /* ignore */
      }
      const bin = files.find((f) => f.endsWith('.ino.bin')) || files.find((f) => f.endsWith('.bin'));
      if (!bin) return sendJSON(res, 404, { ok: false, error: '还没有编译好的固件' });
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="cyberprism-firmware.bin"',
        'Content-Length': fs.statSync(path.join(OUT_DIR, bin)).size,
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(path.join(OUT_DIR, bin)).pipe(res);
      return;
    }

    return sendJSON(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    const status = err.status || 400;
    return sendJSON(res, status, { ok: false, error: err.message || '请求失败' });
  }
}

/* ---------------------------------- server --------------------------------- */

const server = http.createServer(async (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    send(res, 400, 'Bad Request');
    return;
  }

  if (pathname.startsWith('/api/flash/')) {
    handleFlashApi(req, res, pathname);
    return;
  }

  if (pathname === '/api/ai' || pathname.startsWith('/api/ai/')) {
    if (!requireLocal(req, res)) return;
    await handleAiApi(req, res, pathname);
    return;
  }

  if (pathname === '/api/elements/sources' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!requireLocal(req, res)) return;
    sendJSON(res, 200, collectSources(ELEMENTS_JS_ROOT, ELEMENTS_CPP_ROOT));
    return;
  }

  if (pathname === '/api/elements/remote' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      const result = await refreshMetadata({ mirror: body.mirror });
      sendJSON(res, 200, { ...result, imported: readImportedRecords() });
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '拉取远程元素库失败' });
    }
    return;
  }

  if (pathname === '/api/elements/remote/updates' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      const result = await checkImportedUpdates({ mirror: body.mirror, repoUrls: body.repoUrls });
      sendJSON(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '检查远程更新失败' });
    }
    return;
  }

  if (pathname === '/api/elements/remote/record' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      const record = recordImported({
        repoUrl: body.repoUrl,
        author: body.author,
        showName: body.showName,
        category: body.category,
        commitId: body.commitId,
      });
      sendJSON(res, 200, { ok: true, record });
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '写入导入记录失败' });
    }
    return;
  }

  if (pathname === '/api/elements/remote/import' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      sendJSON(res, 200, await importRemoteElement({ repoUrl: body.repoUrl, mirror: body.mirror }));
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '导入远程元素失败' });
    }
    return;
  }

  if (pathname === '/api/elements/import' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSONLarge(req);
      const result = importSources({
        jsRoot: ELEMENTS_JS_ROOT,
        cppRoot: ELEMENTS_CPP_ROOT,
        packageId: body.packageId,
        files: body.files,
      });
      sendJSON(res, 200, result);
    } catch (err) {
      sendJSON(res, 400, { ok: false, error: err.message || '元素源码写入失败' });
    }
    return;
  }

  if (pathname === '/api/scenes' && (req.method === 'GET' || req.method === 'HEAD')) {
    sendJSON(res, 200, { ok: true, scenes: listScenes() });
    return;
  }

  if (pathname === '/api/modules' && (req.method === 'GET' || req.method === 'HEAD')) {
    sendJSON(res, 200, {
      ok: true,
      groups: MODULE_GROUPS,
      defaults: moduleDefs(DEFAULT_SCENE_MODULES),
    });
    return;
  }

  if (pathname === '/api/scenes/categories' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!requireLocal(req, res)) return;
    try {
      sendJSON(res, 200, { ok: true, ...listSceneCategoriesManager() });
    } catch (err) {
      sendJSON(res, 400, { ok: false, error: err.message || '读取场景分类失败' });
    }
    return;
  }

  if (pathname === '/api/scenes/categories/delete' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      const category = String(body.category || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, SCENE_CATEGORY_MAX_LEN);
      if (!category) throw Object.assign(new Error('分类名称不能为空'), { status: 400 });
      const state = loadSceneCategoryState();
      if (!state.hidden.includes(category)) state.hidden.push(category);
      saveSceneCategoryState(state);
      sendJSON(res, 200, { ok: true, category, ...listSceneCategoriesManager() });
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '删除场景分类失败' });
    }
    return;
  }

  if (pathname === '/api/scenes/remote' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      const result = await refreshSceneMetadata({ mirror: body.mirror });
      sendJSON(res, 200, { ...result, imported: readSceneImportedRecords() });
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '拉取共创场景库失败' });
    }
    return;
  }

  if (pathname === '/api/scenes/remote/updates' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      const result = await checkSceneImportedUpdates({ mirror: body.mirror, repoUrls: body.repoUrls });
      sendJSON(res, 200, { ok: true, ...result });
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '检查共创场景更新失败' });
    }
    return;
  }

  if (pathname === '/api/scenes/remote/record' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      const record = recordSceneImported({
        repoUrl: body.repoUrl,
        author: body.author,
        showName: body.showName,
        category: body.category,
        commitId: body.commitId,
        sceneUids: body.sceneUids,
        sceneMappings: body.sceneMappings,
      });
      sendJSON(res, 200, { ok: true, record });
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '写入共创场景导入记录失败' });
    }
    return;
  }

  if (pathname === '/api/scenes/remote/import' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      sendJSON(res, 200, await importRemoteScene({ repoUrl: body.repoUrl, mirror: body.mirror }));
    } catch (err) {
      sendJSON(res, err.status || 400, { ok: false, error: err.message || '导入共创场景失败' });
    }
    return;
  }

  if (pathname === '/api/scenes/export' && req.method === 'POST') {
    handleSceneExport(req, res);
    return;
  }

  if (pathname === '/api/scenes/import' && req.method === 'POST') {
    handleSceneImport(req, res);
    return;
  }

  if (pathname === '/api/scenes/publish' && req.method === 'POST') {
    handleScenePublish(req, res);
    return;
  }

  if (pathname === '/api/scenes/trash' && (req.method === 'GET' || req.method === 'HEAD')) {
    sendJSON(res, 200, { ok: true, scenes: listTrashScenes() });
    return;
  }

  if (pathname === '/api/scenes/trash/delete' && req.method === 'POST') {
    handleSceneTrashDelete(req, res);
    return;
  }

  if (pathname === '/api/scenes/trash/clear' && req.method === 'POST') {
    handleSceneTrashClear(req, res);
    return;
  }

  if (pathname === '/api/scenes/delete' && req.method === 'POST') {
    handleSceneDelete(req, res);
    return;
  }

  if (pathname === '/api/scenes/restore' && req.method === 'POST') {
    handleSceneRestore(req, res);
    return;
  }

  if (pathname === '/api/scenes/meta' && req.method === 'POST') {
    handleSceneMeta(req, res);
    return;
  }

  if (pathname === '/api/apps/publish' && req.method === 'POST') {
    handleAppPublish(req, res);
    return;
  }

  if (pathname === '/api/enclosures/library' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!requireLocal(req, res)) return;
    try {
      sendJSON(res, 200, { ok: true, presets: [...listWaveshareLibrary(), ...listLibrary()] });
    } catch (err) {
      sendJSON(res, 500, { ok: false, error: err.message || '读取内置外壳库失败' });
    }
    return;
  }

  if (pathname === '/api/enclosures' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!requireLocal(req, res)) return;
    try {
      sendJSON(res, 200, { ok: true, designs: listDesigns() });
    } catch (err) {
      sendJSON(res, 500, { ok: false, error: err.message || '读取外壳方案失败' });
    }
    return;
  }

  if (pathname === '/api/enclosures/generate' && req.method === 'POST') {
    if (!requireLocal(req, res)) return;
    try {
      const body = await readJSON(req);
      const design = createDesign(body);
      sendJSON(res, 200, design);
    } catch (err) {
      sendJSON(res, 400, { ok: false, error: err.message || '生成外壳失败' });
    }
    return;
  }

  if (pathname === '/api/apps' && (req.method === 'GET' || req.method === 'HEAD')) {
    sendJSON(res, 200, { ok: true, apps: listApps() });
    return;
  }

  if (pathname === '/api/apps/trash' && (req.method === 'GET' || req.method === 'HEAD')) {
    sendJSON(res, 200, { ok: true, apps: listDeletedApps() });
    return;
  }

  if (pathname === '/api/apps/delete' && req.method === 'POST') {
    handleAppDelete(req, res);
    return;
  }

  if (pathname === '/api/apps/restore' && req.method === 'POST') {
    handleAppRestore(req, res);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method Not Allowed');
    return;
  }

  let staticRoot = ROOT;
  if (pathname === '/apps' || pathname.startsWith('/apps/')) {
    staticRoot = APPS_DIR;
    pathname = pathname.slice('/apps'.length) || '/';
  }

  if (pathname === '/enclosures' || pathname.startsWith('/enclosures/')) {
    staticRoot = ENCLOSURES_DIR;
    pathname = pathname.slice('/enclosures'.length) || '/';
  }

  if (pathname.endsWith('/')) pathname += 'index.html';

  const filePath = path.normalize(path.join(staticRoot, pathname));
  if (filePath !== staticRoot && !filePath.startsWith(staticRoot + path.sep)) {
    send(res, 403, 'Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') send(res, 404, 'Not Found');
      else send(res, 500, 'Internal Server Error');
      return;
    }
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  CYBER PRISM · app manager + one-click flasher');
  console.log(`  → http://localhost:${PORT}`);
  console.log('');
  console.log('  Make sure the board and this computer are on the same Wi-Fi.');
  console.log('  Default device address: http://prism.local  (AP mode: http://192.168.4.1)');
  console.log('');
  console.log(`  Flasher tools: ${TOOLS_DIR}`);
  console.log(`  Build cache:   ${BUILD_ROOT}`);
  console.log('  First flash downloads arduino-cli + the selected board core + TFT_eSPI.');
  console.log('');
});
