/**
 * First-run interactive tutorial: preparation, wiring, flashing, connecting
 * and pushing an app. The wiring diagram is generated as SVG so each wire and
 * both endpoints can be clicked and explained.
 */

const BOARD_KEY = 'cyberprism.flash.board';
const DISPLAY_KEY = 'cyberprism.flash.display';
const BAND_KEY = 'cyberprism.tutorial.band';

const BOARDS = {
  nodemcu: {
    name: 'NodeMCU 1.0 / ESP-12F',
    chip: 'ESP8266 · 3.3V',
    pins: { mosi: 'D7 · GPIO13', sclk: 'D5 · GPIO14', cs: 'D8 · GPIO15', dc: 'D3 · GPIO0', rst: 'D2 · GPIO4' },
    power: ['3V3', 'GND', '3V3'],
    note: 'ESP8266 的 3V3 输出电流有限，屏幕背光全亮时建议用独立 3.3V 电源。',
  },
  esp32: {
    name: 'ESP32 Dev Module',
    chip: 'ESP32 · 3.3V',
    pins: { mosi: 'GPIO23', sclk: 'GPIO18', cs: 'GPIO15', dc: 'GPIO2', rst: 'GPIO4' },
    power: ['3V3', 'GND', '3V3'],
    note: 'ESP32 的 GPIO15 有启动约束，接屏幕 CS 一般没问题，但避免再被其它电路拉高。',
  },
  esp32doit: {
    name: 'ESP32 DOIT DevKit V1',
    chip: 'ESP32 · 3.3V',
    pins: { mosi: 'GPIO23', sclk: 'GPIO18', cs: 'GPIO15', dc: 'GPIO2', rst: 'GPIO4' },
    power: ['3V3', 'GND', '3V3'],
    note: '与 ESP32 Dev Module 接线一致，板载稳压通常更宽裕。',
  },
  esp32s3: {
    name: 'ESP32-S3 Dev Module',
    chip: 'ESP32-S3 · 3.3V',
    pins: { mosi: 'GPIO11', sclk: 'GPIO12', cs: 'GPIO10', dc: 'GPIO9', rst: 'GPIO8' },
    power: ['3V3', 'GND', '3V3'],
    note: 'ESP32-S3 的默认 SPI 引脚与 ESP32 不同，烧录面板会自动使用这一组。',
  },
};

const DISPLAYS = {
  st7796: {
    name: 'ST7796 320×320',
    size: '1.54″ IPS',
    labels: { mosi: 'MOSI/SDA', sclk: 'SCK/SCL', cs: 'CS', dc: 'DC', rst: 'RESET', bl: 'BL' },
  },
  st7796_480: {
    name: 'ST7796 320×480',
    size: '实验性',
    labels: { mosi: 'MOSI/SDA', sclk: 'SCK/SCL', cs: 'CS', dc: 'DC', rst: 'RESET', bl: 'BL' },
  },
  ili9341: {
    name: 'ILI9341 240×320',
    size: '2.4″ / 2.8″',
    labels: { mosi: 'MOSI/SDA', sclk: 'SCK/SCL', cs: 'CS', dc: 'DC', rst: 'RST', bl: 'LED' },
  },
  st7789_240: {
    name: 'ST7789 240×240',
    size: '1.3″ IPS',
    labels: { mosi: 'MOSI/SDA', sclk: 'SCK/SCL', cs: 'CS', dc: 'DC', rst: 'RESET', bl: 'BL' },
  },
  st7789_320: {
    name: 'ST7789 240×320',
    size: '1.9″ / 2.0″',
    labels: { mosi: 'MOSI/SDA', sclk: 'SCK/SCL', cs: 'CS', dc: 'DC', rst: 'RESET', bl: 'BL' },
  },
  st7735: {
    name: 'ST7735 128×160',
    size: '1.8″',
    labels: { mosi: 'MOSI/SDA', sclk: 'SCK/SCL', cs: 'CS', dc: 'DC', rst: 'RESET', bl: 'BL' },
  },
  ili9488: {
    name: 'ILI9488 320×480',
    size: '3.5″',
    labels: { mosi: 'MOSI/SDA', sclk: 'SCK/SCL', cs: 'CS', dc: 'DC', rst: 'RST', bl: 'LED' },
  },
  gc9a01: {
    name: 'GC9A01 240×240',
    size: '圆形 1.28″',
    labels: { mosi: 'MOSI/SDA', sclk: 'SCK/SCL', cs: 'CS', dc: 'DC', rst: 'RESET', bl: 'BL' },
  },
};

const WIRES = [
  {
    id: 'vcc',
    color: '#ff6b6b',
    boardPin: 'vcc',
    displayPin: 'vcc',
    title: 'VCC → 3V3 · 电源',
    short: '屏幕供电',
    role: '给屏幕的逻辑和驱动电路供电。',
    why: 'ST7796 / ILI9341 都是 3.3V 逻辑器件。模块上有没有稳压芯片、能不能接 5V，要看丝印和背面元件，不能想当然。',
    warn: '先确认模块标注支持 3.3V。ESP8266 的 3V3 引脚电流有限，背光全亮时建议外部 3.3V 供电，并与开发板共地。',
  },
  {
    id: 'gnd',
    color: '#9aa7b2',
    boardPin: 'gnd',
    displayPin: 'gnd',
    title: 'GND → GND · 地线',
    short: '公共参考地',
    role: '给电源和所有 SPI 信号提供共同的 0V 参考。',
    why: 'SPI 的高低电平是相对于地来判断的。没有共地，数据线即使接对，屏幕也会随机花屏或完全没反应。',
    warn: '地线必须接，并且尽量与电源地接在同一点，避免长线形成地环路。',
  },
  {
    id: 'bl',
    color: '#7ee787',
    boardPin: 'bl',
    displayPin: 'bl',
    title: 'BL → 3V3 · 背光',
    short: '点亮背光',
    role: '给 LCD 的 LED 背光供电。',
    why: '大多数小尺寸 IPS 模块把背光 LED 和限流电阻做在板上，BL 接 3.3V 就常亮；少数模块支持 PWM 调光。',
    warn: '不要接 5V，除非模块明确标注 5V 输入。过压会烧背光或限流电阻。',
  },
  {
    id: 'cs',
    color: '#10e0ea',
    boardPin: 'cs',
    displayPin: 'cs',
    title: 'CS → 片选',
    short: '片选信号',
    role: '告诉屏幕“这组 SPI 数据是发给你的”。低电平有效。',
    why: 'SPI 总线上可以挂多个设备（屏幕、Flash、SD 卡）。主机把 CS 拉低选中某一个，其它设备忽略总线上的数据。',
    warn: 'NodeMCU 默认 CS 接 D8 / GPIO15，这个引脚上电时必须为低电平。接上屏幕后如果板子无法启动，先拔掉 D8 再上电，或在烧录面板里换一个自定义 CS 引脚。',
  },
  {
    id: 'rst',
    color: '#ff2d95',
    boardPin: 'rst',
    displayPin: 'rst',
    title: 'RESET → 复位',
    short: '硬件复位',
    role: '上电或异常时让屏幕控制器重新初始化。',
    why: 'TFT 控制器上电后需要一次确定的复位时序，之后才能接受初始化命令。接 RST 可以由程序控制复位，最稳。',
    warn: '不接 RST 时，部分模块能靠上电复位工作，但热插拔或干扰后可能白屏，建议接上。',
  },
  {
    id: 'dc',
    color: '#ffc14d',
    boardPin: 'dc',
    displayPin: 'dc',
    title: 'DC / RS → 数据/命令',
    short: '区分命令与数据',
    role: '告诉屏幕接下来总线上是“命令”还是“像素数据”。',
    why: 'TFT 没有独立的地址线，初始化命令、坐标参数和像素值都走同一组 SPI。DC 为低时是命令，为高时是数据。',
    warn: 'DC 接错通常表现为花屏、偏移或全白，因为初始化命令被当成像素写进去了。',
  },
  {
    id: 'mosi',
    color: '#9b7bff',
    boardPin: 'mosi',
    displayPin: 'mosi',
    title: 'MOSI / SDA → 数据线',
    short: '主机发数据',
    role: '把命令、参数和像素数据从开发板送进屏幕。',
    why: 'SPI 是全双工总线，但屏幕只接收，所以只需要主机输出（MOSI）这一根数据线。模块丝印可能标成 MOSI 或 SDA，指的是同一根线。',
    warn: '线尽量短（建议 15cm 内），并远离电源线；SPI 频率高时长线容易花屏。',
  },
  {
    id: 'sclk',
    color: '#4fffc4',
    boardPin: 'sclk',
    displayPin: 'sclk',
    title: 'SCLK / SCL → 时钟',
    short: 'SPI 时钟',
    role: '决定数据每一位的传输节奏。',
    why: '主机在时钟的边沿把数据推上 MOSI，屏幕在对应边沿采样。模块丝印可能标成 SCK 或 SCL，指的是同一根线。TFT_eSPI 默认用 27MHz，长线或劣质杜邦线可降到 20MHz。',
    warn: '如果画面有稳定条纹、颜色错位，先降低 SPI 频率，再检查接线长度。',
  },
];

const STEPS = [
  { id: 'prepare', no: '01', label: '准备' },
  { id: 'wire', no: '02', label: '接线' },
  { id: 'flash', no: '03', label: '烧录固件' },
  { id: 'connect', no: '04', label: '连接设备' },
  { id: 'app', no: '05', label: '安装应用' },
];

const ICONS = {
  board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="2.5"></rect><path d="M8 5V3.5M12 5V3.5M16 5V3.5M8 20.5V19M12 20.5V19M16 20.5V19"></path><rect x="7" y="9" width="5" height="6" rx="1"></rect></svg>',
  screen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="13" rx="2"></rect><path d="M8 20.5h8M12 17.5v3"></path></svg>',
  prism: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8 20.5 19H3.5L12 2.8Z"></path><path d="M12 2.8v16.2M3.5 19l8.5-8.1L20.5 19"></path></svg>',
  cable: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v4a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v4"></path><circle cx="4" cy="4" r="1.6"></circle><circle cx="20" cy="20" r="1.6"></circle></svg>',
  usb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v13"></path><path d="M8.5 12.5 12 16l3.5-3.5"></path><circle cx="12" cy="19.5" r="2"></circle><path d="M12 6.5 10 9M12 8l2-2"></path></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 5 13.5h5.5L10 22l8-11.5h-5.5L13 2Z"></path></svg>',
  wifi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 9.5a13 13 0 0 1 17 0M6.8 13a8.4 8.4 0 0 1 10.4 0M10 16.4a3.8 3.8 0 0 1 4 0"></path><circle cx="12" cy="19.4" r="0.9" fill="currentColor" stroke="none"></circle></svg>',
  app: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6"></rect><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"></rect><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"></rect><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"></rect></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.2 4.2L19 7"></path></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 21 20H3L12 3.5Z"></path><path d="M12 9v5M12 17h.01"></path></svg>',
  hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V5.5a1.8 1.8 0 0 1 3.6 0V11"></path><path d="M12.6 10.2V4.8a1.8 1.8 0 0 1 3.6 0V11"></path><path d="M16.2 11V7.6a1.8 1.8 0 0 1 3.6 0V14a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6v-2.2a1.8 1.8 0 0 1 3.6 0"></path></svg>',
};

function readBand() {
  try {
    const saved = JSON.parse(localStorage.getItem(BAND_KEY) || '{}');
    if (BOARDS[saved.board] && DISPLAYS[saved.display]) return saved;
  } catch {
    /* ignore */
  }
  try {
    const board = localStorage.getItem(BOARD_KEY);
    const display = localStorage.getItem(DISPLAY_KEY);
    if (BOARDS[board] && DISPLAYS[display]) return { board, display };
  } catch {
    /* ignore */
  }
  return { board: 'nodemcu', display: 'st7796' };
}

const esc = (text) => String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function createTutorial({ onOpenFlasher, onGoConnect } = {}) {
  const overlay = document.getElementById('tutorialOverlay');
  if (!overlay) return { open() {}, close() {}, isOpen: () => false };

  const rail = document.getElementById('tutRail');
  const main = document.getElementById('tutMain');
  const progress = document.getElementById('tutProgressBar');
  const stepLabel = document.getElementById('tutStepLabel');
  const prevBtn = document.getElementById('tutPrev');
  const nextBtn = document.getElementById('tutNext');
  const closeBtn = document.getElementById('tutClose');

  const band = readBand();
  let boardId = band.board;
  let displayId = band.display;
  let stepIndex = 0;
  let selectedWire = '';
  let lastFocus = null;

  const board = () => BOARDS[boardId] || BOARDS.nodemcu;
  const displayInfo = () => DISPLAYS[displayId] || DISPLAYS.st7796;
  const wireById = (id) => WIRES.find((w) => w.id === id);

  function saveBand() {
    try {
      localStorage.setItem(BAND_KEY, JSON.stringify({ board: boardId, display: displayId }));
    } catch {
      /* ignore */
    }
  }

  function boardPinRows() {
    const b = board();
    return [
      { wire: 'vcc', label: b.power[0] },
      { wire: 'gnd', label: b.power[1] },
      { wire: 'cs', label: b.pins.cs },
      { wire: 'rst', label: b.pins.rst },
      { wire: 'dc', label: b.pins.dc },
      { wire: 'mosi', label: b.pins.mosi },
      { wire: 'sclk', label: b.pins.sclk },
      { wire: 'bl', label: b.power[2] },
    ];
  }

  function displayPinRows() {
    const labels = displayInfo().labels;
    return [
      { wire: 'vcc', label: 'VCC' },
      { wire: 'gnd', label: 'GND' },
      { wire: 'cs', label: labels.cs },
      { wire: 'rst', label: labels.rst },
      { wire: 'dc', label: labels.dc },
      { wire: 'mosi', label: labels.mosi },
      { wire: 'sclk', label: labels.sclk },
      { wire: 'bl', label: labels.bl },
    ];
  }

  /* -------------------------------- diagram -------------------------------- */

  function buildDiagram() {
    const bp = boardPinRows();
    const dp = displayPinRows();
    const y0 = 152;
    const gap = 43;
    const bY = new Map(bp.map((p, i) => [p.wire, y0 + i * gap]));
    const dY = new Map(dp.map((p, i) => [p.wire, y0 + i * gap]));

    const wires = WIRES.map((w) => {
      const by = bY.get(w.id);
      const dy = dY.get(w.id);
      const d = `M 372 ${by} C 498 ${by}, 542 ${dy}, 668 ${dy}`;
      return `
        <path class="tut-wire" data-wire="${w.id}" d="${d}" stroke="${w.color}" tabindex="0" role="button" aria-label="${esc(w.title)}"></path>
        <path class="tut-wire-flow" data-flow="${w.id}" d="${d}" stroke-dasharray="5 17"></path>
        <text class="tut-wire-label" data-label="${w.id}" x="520" y="${(by + dy) / 2 - 9}" text-anchor="middle">${esc(w.short)}</text>`;
    }).join('');

    const boardPins = bp.map((p) => {
      const color = wireById(p.wire)?.color || '#10e0ea';
      const y = bY.get(p.wire);
      return `
        <g class="tut-pin" data-wire="${p.wire}" role="button" tabindex="0" aria-label="${esc(p.label)}">
          <rect x="244" y="${y - 15}" width="128" height="30" rx="8" fill="transparent"></rect>
          <text x="356" y="${y + 4}" text-anchor="end">${esc(p.label)}</text>
          <circle cx="372" cy="${y}" r="4.5" fill="${color}"></circle>
          <circle class="tut-pin-ring" cx="372" cy="${y}" r="9" stroke="${color}"></circle>
        </g>`;
    }).join('');

    const displayPins = dp.map((p) => {
      const color = wireById(p.wire)?.color || '#10e0ea';
      const y = dY.get(p.wire);
      return `
        <g class="tut-pin" data-wire="${p.wire}" role="button" tabindex="0" aria-label="${esc(p.label)}">
          <rect x="668" y="${y - 15}" width="96" height="30" rx="8" fill="transparent"></rect>
          <text x="684" y="${y + 4}" text-anchor="start">${esc(p.label)}</text>
          <circle cx="668" cy="${y}" r="4.5" fill="${color}"></circle>
          <circle class="tut-pin-ring" cx="668" cy="${y}" r="9" stroke="${color}"></circle>
        </g>`;
    }).join('');

    return `
      <svg viewBox="0 0 1040 570" role="img" aria-label="${esc(board().name)} 与 ${esc(displayInfo().name)} 的 SPI 接线图">
        <defs>
          <linearGradient id="tutBoard" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#16232c"></stop>
            <stop offset="0.55" stop-color="#0a1218"></stop>
            <stop offset="1" stop-color="#070d12"></stop>
          </linearGradient>
          <linearGradient id="tutDisplay" x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0" stop-color="#121a20"></stop>
            <stop offset="1" stop-color="#070b0f"></stop>
          </linearGradient>
          <linearGradient id="tutScreen" x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0" stop-color="#0b2c31"></stop>
            <stop offset="0.6" stop-color="#071a1e"></stop>
            <stop offset="1" stop-color="#04090c"></stop>
          </linearGradient>
        </defs>

        ${wires}

        <g class="tut-device">
          <rect x="64" y="84" width="308" height="430" rx="22" fill="url(#tutBoard)" stroke="rgba(170,225,240,0.22)"></rect>
          <rect x="84" y="106" width="76" height="7" rx="3.5" fill="rgba(160,220,235,0.16)"></rect>
          <text x="88" y="140" fill="#e3f7ff" font-size="15" font-weight="600">${esc(board().name)}</text>
          <text x="88" y="160" fill="rgba(160,200,215,0.55)" font-size="9.5" font-family="JetBrains Mono, monospace" letter-spacing="1">${esc(board().chip)}</text>
          <rect x="44" y="180" width="24" height="66" rx="5" fill="#26333c" stroke="rgba(200,235,245,0.25)"></rect>
          <rect x="100" y="196" width="96" height="76" rx="8" fill="#0d171d" stroke="rgba(160,220,235,0.16)"></rect>
          <text x="148" y="240" text-anchor="middle" fill="rgba(160,210,225,0.45)" font-size="9" font-family="JetBrains Mono, monospace">MCU</text>
          <text x="100" y="296" fill="rgba(150,195,210,0.4)" font-size="8.5" font-family="JetBrains Mono, monospace">USB · 3.3V LOGIC</text>
          <text x="100" y="486" fill="rgba(150,195,210,0.3)" font-size="8" font-family="JetBrains Mono, monospace">先接线，再上电</text>
          ${boardPins}
        </g>

        <g class="tut-device">
          <rect x="668" y="104" width="308" height="410" rx="22" fill="url(#tutDisplay)" stroke="rgba(170,225,240,0.22)"></rect>
          <text x="770" y="140" fill="#e3f7ff" font-size="14" font-weight="600">${esc(displayInfo().name)}</text>
          <text x="770" y="158" fill="rgba(160,200,215,0.55)" font-size="9" font-family="JetBrains Mono, monospace" letter-spacing="0.5">${esc(displayInfo().size)}</text>
          <rect x="770" y="174" width="186" height="186" rx="10" fill="url(#tutScreen)" stroke="rgba(16,224,234,0.28)"></rect>
          <rect x="780" y="184" width="166" height="166" rx="6" fill="none" stroke="rgba(16,224,234,0.12)"></rect>
          <text x="863" y="258" text-anchor="middle" fill="rgba(150,255,250,0.5)" font-size="11" font-family="JetBrains Mono, monospace">${esc(displayInfo().name.split(' ')[0])}</text>
          <text x="863" y="276" text-anchor="middle" fill="rgba(160,200,215,0.4)" font-size="8" font-family="JetBrains Mono, monospace">320 × 320</text>
          <text x="770" y="392" fill="rgba(150,195,210,0.35)" font-size="8.5" font-family="JetBrains Mono, monospace">丝印顺序可能不同</text>
          <text x="770" y="408" fill="rgba(150,195,210,0.35)" font-size="8.5" font-family="JetBrains Mono, monospace">以模块背面标注为准</text>
          ${displayPins}
        </g>
      </svg>`;
  }

  /* -------------------------------- steps ---------------------------------- */

  function renderRail() {
    rail.innerHTML = STEPS.map((step, i) => `
      <button class="tut-rail-item${i === stepIndex ? ' is-active' : ''}" type="button" data-step="${i}">
        <span class="tut-rail-no">${step.no}</span>
        <span>${step.label}</span>
      </button>`).join('');
  }

  function boardOptions() {
    return Object.entries(BOARDS).map(([id, b]) =>
      `<option value="${id}"${id === boardId ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
  }

  function displayOptions() {
    return Object.entries(DISPLAYS).map(([id, d]) =>
      `<option value="${id}"${id === displayId ? ' selected' : ''}>${esc(d.name)}（${esc(d.size)}）</option>`).join('');
  }

  function pinTableRows() {
    const bp = boardPinRows();
    const dp = displayPinRows();
    return WIRES.map((w) => {
      const b = bp.find((p) => p.wire === w.id);
      const d = dp.find((p) => p.wire === w.id);
      return `
        <button class="tut-pin-row" type="button" data-wire="${w.id}">
          <span class="tut-pin-chip"><i style="--wire:${w.color}"></i><span class="tut-pin-name">${esc(d?.label || '')}</span></span>
          <span class="tut-pin-name">${esc(b?.label || '')}</span>
          <span class="tut-pin-role">${esc(w.short)}</span>
        </button>`;
    }).join('');
  }

  const TEMPLATES = {
    prepare: () => `
      <h3>准备这些硬件</h3>
      <p class="tut-lede">不需要一次全部到位：只有开发板和 USB 线也能先烧录固件、用模拟器看效果。屏幕和棱镜到了再接上。</p>
      <div class="tut-grid">
        <div class="tut-card">
          <div class="tut-card-head"><span class="tut-card-icon">${ICONS.board}</span><b>开发板</b></div>
          <p>NodeMCU / ESP8266 或 ESP32。教程和烧录面板会自动切换引脚。</p>
        </div>
        <div class="tut-card">
          <div class="tut-card-head"><span class="tut-card-icon">${ICONS.screen}</span><b>SPI 屏幕</b></div>
          <p>默认 1.54″ ST7796 320×320。也支持 ILI9341、ST7789、ST7735、ILI9488、GC9A01。</p>
        </div>
        <div class="tut-card">
          <div class="tut-card-head"><span class="tut-card-icon">${ICONS.prism}</span><b>30mm 分光棱镜</b></div>
          <p>立方体分光棱镜，放在屏幕上方，把画面反射成悬空虚像。</p>
        </div>
        <div class="tut-card">
          <div class="tut-card-head"><span class="tut-card-icon">${ICONS.cable}</span><b>杜邦线 × 8</b></div>
          <p>建议母对母、10–15cm。线越短，SPI 信号越稳。</p>
        </div>
        <div class="tut-card">
          <div class="tut-card-head"><span class="tut-card-icon">${ICONS.usb}</span><b>USB 数据线</b></div>
          <p>必须能传数据，不能是纯充电线，否则电脑看不到串口。</p>
        </div>
      </div>
      <div class="tut-note">${ICONS.warn}<span>接线和插拔前先断开 USB 电源。屏幕是 3.3V 逻辑器件，不要凭感觉接 5V。</span></div>
      <div class="tut-actions">
        <button class="btn btn-primary btn-sm" type="button" data-tut-go="wire">开始接线</button>
      </div>`,

    wire: () => `
      <h3>按图接线</h3>
      <p class="tut-lede">选择你的开发板和屏幕，然后点击任意一根连线或引脚。对应的两个端点会高亮，右侧显示这根线的作用、原理和注意事项。</p>
      <div class="tut-wire-controls">
        <label class="tut-select"><span>开发板</span><select id="tutBoard">${boardOptions()}</select></label>
        <label class="tut-select"><span>屏幕</span><select id="tutDisplay">${displayOptions()}</select></label>
        <span class="tut-wire-hint">点击连线 / 引脚查看说明</span>
      </div>
      <div class="tut-wiring" id="tutWiring">
        <div class="tut-diagram" id="tutDiagram">${buildDiagram()}</div>
        <aside class="tut-wire-panel" id="tutWirePanel"></aside>
      </div>
      <div class="tut-pin-table">
        <div class="tut-pin-row tut-pin-head"><span>屏幕引脚</span><span>开发板引脚</span><span>作用</span></div>
        ${pinTableRows()}
      </div>
      <div class="tut-note">${ICONS.warn}<span>${esc(board().note)} 接完先检查一遍：VCC/GND 不要反，所有线都在 3.3V 逻辑下工作。</span></div>
      <div class="tut-actions">
        <button class="btn btn-secondary btn-sm" type="button" data-tut-go="flash">接好了，去烧录</button>
      </div>`,

    flash: () => `
      <h3>把固件烧进开发板</h3>
      <p class="tut-lede">网页内置一键烧录：自动安装工具链、生成屏幕配置、编译并上传，不需要打开 Arduino IDE。</p>
      <div class="tut-steps-list">
        <div class="tut-step-card"><span class="tut-step-no">1</span><div><b>安装 USB 串口驱动</b><p>在烧录面板点“重新检测”。没有 COM 口时安装 CH340 或 CP210x 驱动。</p></div></div>
        <div class="tut-step-card"><span class="tut-step-no">2</span><div><b>选择开发板与屏幕</b><p>下拉选择实际型号。引脚预设和 TFT_eSPI 驱动宏会一起更新。</p></div></div>
        <div class="tut-step-card"><span class="tut-step-no">3</span><div><b>填写 Wi-Fi</b><p>只支持 2.4GHz。密码至少 8 位，开放网络留空。</p></div></div>
        <div class="tut-step-card"><span class="tut-step-no">4</span><div><b>一键编译并烧录</b><p>首次会下载 200–500MB 工具链。已有本地 zip 会优先使用，缺失的才联网。</p></div></div>
      </div>
      <div class="tut-actions">
        <button class="btn btn-primary btn-sm" type="button" data-tut-action="flash">${ICONS.bolt} 打开一键烧录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-tut-go="connect">已经烧好了</button>
      </div>
      <div class="tut-note">${ICONS.warn}<span>烧录前关闭 Arduino IDE 和串口监视器，保持 USB 连接；上传时开发板会自动复位。</span></div>`,

    connect: () => `
      <h3>连接棱镜</h3>
      <p class="tut-lede">烧录并重启后，开发板会连接你填写的 Wi-Fi。让电脑和开发板在同一个局域网，然后在右侧“棱镜设备”面板点连接。</p>
      <div class="tut-grid">
        <div class="tut-card">
          <div class="tut-card-head"><span class="tut-card-icon">${ICONS.wifi}</span><b>同一 Wi-Fi</b></div>
          <p>地址填 <span class="tut-code">http://prism.local</span>，或路由器里看到的设备 IP。</p>
        </div>
        <div class="tut-card">
          <div class="tut-card-head"><span class="tut-card-icon">${ICONS.wifi}</span><b>AP 直连</b></div>
          <p>没有路由器时，连接开发板热点，地址用 <span class="tut-code">http://192.168.4.1</span>。</p>
        </div>
        <div class="tut-card">
          <div class="tut-card-head"><span class="tut-card-icon">${ICONS.usb}</span><b>找不到 IP？</b></div>
          <p>打开串口监视器（115200）能看到启动日志和分配到的 IP。</p>
        </div>
      </div>
      <div class="tut-note">${ICONS.hand}<span>Windows 上 <span class="tut-code">prism.local</span> 的 mDNS 解析可能很慢。连接成功后地址会自动固定为设备 IP，后续就不会再断开。</span></div>
      <div class="tut-actions">
        <button class="btn btn-primary btn-sm" type="button" data-tut-action="connect">去连接设备</button>
      </div>`,

    app: () => `
      <h3>安装并推送应用</h3>
      <p class="tut-lede">连接成功后，浏览器直接和开发板通信。选一个应用，调好参数，点“推送到棱镜”即可；画面会立即切换并写入 Flash。</p>
      <div class="tut-steps-list">
        <div class="tut-step-card"><span class="tut-step-no">1</span><div><b>在应用库选择应用</b><p>鱼缸、数据雨、星场、脉冲环、时钟、全息文字。</p></div></div>
        <div class="tut-step-card"><span class="tut-step-no">2</span><div><b>调节参数</b><p>数量、速度、帧率、配色、亮度；文字应用还能改字体、字号、辉光和镜像。</p></div></div>
        <div class="tut-step-card"><span class="tut-step-no">3</span><div><b>推送到棱镜</b><p>卡片右上角或右侧模拟器里的推送按钮都可以；首页右侧的“屏幕与棱镜模拟”会实时跟随当前应用。</p></div></div>
        <div class="tut-step-card"><span class="tut-step-no">4</span><div><b>预览与设备状态</b><p>右侧的模拟器会实时跟随参数；推送结果可在顶栏设备按钮的连接详情里确认。</p></div></div>
      </div>
      <div class="tut-note">${ICONS.prism}<span>屏幕和棱镜还没到时，首页右侧的模拟器会按 30mm 棱镜和 1.54″ 屏幕的几何关系，把当前应用实时画在虚拟屏幕和棱镜里。</span></div>
      <div class="tut-check">${ICONS.check}<span>之后随时可以点右上角“新手教程”重新打开这份指南。</span></div>`,
  };

  /* ------------------------------ wire selection ---------------------------- */

  function renderWirePanel() {
    const panel = document.getElementById('tutWirePanel');
    if (!panel) return;
    const wire = wireById(selectedWire);
    if (!wire) {
      panel.innerHTML = `<div class="tut-wire-empty">${ICONS.hand}<span>点击左侧任意一根连线，或下方表格里的一行。<br>屏幕和开发板两端的引脚会同时高亮。</span></div>`;
      return;
    }
    panel.innerHTML = `
      <div class="tut-wire-title"><span class="tut-wire-dot" style="--wire:${wire.color}"></span>${esc(wire.title)}</div>
      <dl class="tut-wire-desc">
        <div><dt>作用</dt><dd>${esc(wire.role)}</dd></div>
        <div><dt>原理</dt><dd>${esc(wire.why)}</dd></div>
        <div><dt>注意</dt><dd class="is-warn">${esc(wire.warn)}</dd></div>
        <div><dt>当前组合</dt><dd>${esc(board().name)} · ${esc(displayInfo().name)}</dd></div>
      </dl>`;
  }

  function applyWireSelection() {
    const wrap = document.getElementById('tutWiring');
    if (!wrap) return;
    const active = Boolean(selectedWire);
    wrap.classList.toggle('has-active', active);
    wrap.querySelectorAll('.tut-wire').forEach((p) => p.classList.toggle('is-active', p.dataset.wire === selectedWire));
    wrap.querySelectorAll('.tut-wire-flow').forEach((p) => p.classList.toggle('is-on', p.dataset.flow === selectedWire));
    wrap.querySelectorAll('.tut-wire-label').forEach((p) => p.classList.toggle('is-on', p.dataset.label === selectedWire));
    wrap.querySelectorAll('.tut-pin').forEach((p) => p.classList.toggle('is-hot', p.dataset.wire === selectedWire));
    main.querySelectorAll('.tut-pin-row[data-wire]').forEach((row) => row.classList.toggle('is-active', row.dataset.wire === selectedWire));
    renderWirePanel();
  }

  function selectWire(id) {
    if (!wireById(id)) return;
    selectedWire = selectedWire === id ? '' : id;
    applyWireSelection();
    if (selectedWire && window.matchMedia('(max-width: 1040px)').matches) {
      document.getElementById('tutWirePanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  /* -------------------------------- rendering ------------------------------- */

  function renderStep() {
    const step = STEPS[stepIndex];
    renderRail();
    progress.style.width = `${((stepIndex + 1) / STEPS.length) * 100}%`;
    stepLabel.textContent = `${step.no} / ${String(STEPS.length).padStart(2, '0')}`;
    main.innerHTML = TEMPLATES[step.id]();
    prevBtn.disabled = stepIndex === 0;
    nextBtn.textContent = stepIndex === STEPS.length - 1 ? '完成教程' : '下一步';
    if (step.id === 'wire') {
      selectedWire = '';
      applyWireSelection();
    }
    main.scrollTop = 0;
  }

  function goStep(id) {
    const next = STEPS.findIndex((step) => step.id === id);
    if (next < 0) return;
    stepIndex = next;
    renderStep();
  }

  function runAction(action) {
    if (action === 'flash') {
      saveBand();
      onOpenFlasher?.();
    } else if (action === 'connect') {
      close();
      onGoConnect?.();
    }
  }

  /* -------------------------------- listeners ------------------------------- */

  rail.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-step]');
    if (!btn) return;
    stepIndex = Number(btn.dataset.step) || 0;
    renderStep();
  });

  main.addEventListener('click', (event) => {
    const go = event.target.closest('[data-tut-go]');
    if (go) {
      goStep(go.dataset.tutGo);
      return;
    }
    const action = event.target.closest('[data-tut-action]');
    if (action) {
      runAction(action.dataset.tutAction);
      return;
    }
    const row = event.target.closest('.tut-pin-row[data-wire]');
    if (row) {
      selectWire(row.dataset.wire);
      return;
    }
    const node = event.target.closest('.tut-wire, .tut-pin');
    if (node) selectWire(node.dataset.wire);
  });

  main.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const node = event.target.closest('.tut-wire, .tut-pin');
    if (!node) return;
    event.preventDefault();
    selectWire(node.dataset.wire);
  });

  main.addEventListener('change', (event) => {
    if (event.target.id === 'tutBoard') {
      boardId = event.target.value;
      saveBand();
      renderStep();
    } else if (event.target.id === 'tutDisplay') {
      displayId = event.target.value;
      saveBand();
      renderStep();
    }
  });

  prevBtn.addEventListener('click', () => {
    if (stepIndex <= 0) return;
    stepIndex -= 1;
    renderStep();
  });

  nextBtn.addEventListener('click', () => {
    if (stepIndex >= STEPS.length - 1) {
      close();
      return;
    }
    stepIndex += 1;
    renderStep();
  });

  closeBtn.addEventListener('click', close);

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || overlay.hidden) return;
    const flash = document.getElementById('flashOverlay');
    if (flash && !flash.hidden) return;
    event.preventDefault();
    close();
  });

  /* ---------------------------------- open ---------------------------------- */

  function open(start = 0) {
    if (!overlay.hidden) return;
    lastFocus = document.activeElement;
    stepIndex = Math.min(Math.max(0, Number(start) || 0), STEPS.length - 1);
    overlay.hidden = false;
    document.body.classList.add('is-locked');
    renderStep();
    requestAnimationFrame(() => closeBtn?.focus({ preventScroll: true }));
  }

  function close() {
    if (overlay.hidden) return;
    overlay.hidden = true;
    document.body.classList.remove('is-locked');
    lastFocus?.focus?.({ preventScroll: true });
  }

  return {
    open,
    close,
    isOpen: () => !overlay.hidden,
  };
}


