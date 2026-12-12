/**
 * Direct browser → ESP8266 client. No backend, no WebSocket: plain HTTP with
 * CORS enabled by the firmware.
 */

const STORE_KEY = 'cyberprism.device.url';
const AUTO_KEY = 'cyberprism.device.auto';
const TIMEOUT = 5000;

/* 位图帧用 base64 文本上传：ESP WebServer 读取原始二进制体时会被 0x00 截断 */
function bytesToBase64(bytes) {
  const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < src.length; i += chunk) {
    binary += String.fromCharCode.apply(null, src.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function normalizeBase(input) {
  let s = String(input || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  return s.replace(/\/+$/, '');
}

async function request(url, options = {}, timeout = TIMEOUT) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal, cache: 'no-store' });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { ok: res.ok, raw: text };
    }
    if (!res.ok || json?.ok === false) {
      const msg = json?.error || `设备返回 HTTP ${res.status}`;
      const error = new Error(msg);
      error.status = res.status;
      throw error;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export class PrismDevice {
  constructor() {
    let saved = null;
    try {
      saved = localStorage.getItem(STORE_KEY);
    } catch {
      /* private mode */
    }
    this.base = normalizeBase(saved || 'http://prism.local');
    this.auto = Boolean(saved);
    try {
      this.auto = Boolean(saved) && localStorage.getItem(AUTO_KEY) !== '0';
    } catch {
      this.auto = false;
    }
    this.online = false;
    this.status = null;
    this.pollTimer = null;
    this.failures = 0;
    this.busy = false;
    this.onChange = () => {};
    this.onDrop = () => {};
  }

  emit() {
    this.onChange(this);
  }

  remember(url) {
    this.base = normalizeBase(url);
    try {
      localStorage.setItem(STORE_KEY, this.base);
    } catch {
      /* private mode */
    }
  }

  async connect(url) {
    const base = normalizeBase(url);
    if (!base) throw new Error('请填写设备地址，例如 http://192.168.1.23');
    const ping = await request(`${base}/api/ping`, {}, 15000);
    // mDNS 的 prism.local 首次解析可能要几十秒，后续也会抖动。
    // 用 ping 返回的 IPv4 固定后续请求，避免状态轮询超时被误判为断开。
    const ip = String(ping.ip || '').trim();
    this.base = ip ? `http://${ip}` : base;
    this.remember(this.base);
    this.online = true;
    this.failures = 0;
    this.status = { ...ping, app: '—', type: '', fps: 0, brightness: 100 };
    this.setAuto(true);
    this.emit();
    await this.refresh().catch(() => {});
    this.startPolling();
    return ping;
  }

  setAuto(value) {
    this.auto = Boolean(value);
    try {
      localStorage.setItem(AUTO_KEY, this.auto ? '1' : '0');
    } catch {
      /* private mode */
    }
  }

  /** 用户主动断开：刷新后不再自动连接。 */
  manualDisconnect() {
    this.setAuto(false);
    this.disconnect();
  }

  disconnect(reason = '') {
    this.stopPolling();
    const wasOnline = this.online;
    this.online = false;
    this.status = null;
    this.failures = 0;
    this.emit();
    if (wasOnline && reason) this.onDrop(reason);
  }

  startPolling() {
    this.stopPolling();
    const loop = async () => {
      if (!this.online) return;
      try {
        await this.refresh();
      } catch {
        /* refresh() 内部计数 */
      }
      if (this.online) this.pollTimer = setTimeout(loop, 4000);
    };
    this.pollTimer = setTimeout(loop, 4000);
  }

  stopPolling() {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async refresh() {
    if (!this.online) return null;
    try {
      const status = await request(`${this.base}/api/status`, {}, 6000);
      if (!this.online) return null;
      this.status = { ...this.status, ...status };
      this.failures = 0;
      this.emit();
      return status;
    } catch (err) {
      this.failures += 1;
      // 偶发丢包或设备忙碌不算断开；连续多次失败才判定离线
      if (this.failures >= 5) this.disconnect('与棱镜的连接已断开');
      throw err;
    }
  }

  async pushApp(payload) {
    if (!this.online) throw new Error('设备未连接');
    const res = await request(
      `${this.base}/api/app`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(payload),
      },
      8000
    );
    this.status = { ...(this.status || {}), app: payload.name, type: payload.type, fps: payload.fps, brightness: payload.brightness };
    this.emit();
    return res;
  }

  async pushFrame(bytes, meta) {
    if (!this.online) throw new Error('设备未连接');
    const q = new URLSearchParams({
      name: meta.name || 'Hologram Text',
      fg: meta.fg,
      bg: meta.bg || '#000000',
      accent: meta.accent,
      fps: String(meta.fps),
      brightness: String(meta.brightness),
    });
    const res = await request(
      `${this.base}/api/frame?${q.toString()}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: bytesToBase64(bytes),
      },
      12000
    );
    this.status = {
      ...(this.status || {}),
      app: meta.name || 'Hologram Text',
      type: meta.type || '',
      fps: meta.fps,
      brightness: meta.brightness,
    };
    this.emit();
    return res;
  }

  /** 开关设备端的逐帧串口性能日志。 */
  async setPerf(enabled) {
    if (!this.online) throw new Error('设备未连接');
    const url = `${this.base}/api/perf?on=${enabled ? 1 : 0}`;
    try {
      return await request(url, { method: 'POST' }, 5000);
    } catch (err) {
      // 兼容已烧录的旧固件：handlePerf 重复加了 CORS 头，浏览器会拒绝读取
      // 响应（Failed to fetch），但请求其实已经到达设备。
      // 只要 /api/status 里存在 perf 字段，就用 no-cors 再发一次。
      const hasPerf = this.status && Object.prototype.hasOwnProperty.call(this.status, 'perf');
      if (!hasPerf) throw err;
      await fetch(url, { method: 'POST', mode: 'no-cors', cache: 'no-store' });
      return { ok: true, perf: Boolean(enabled), fallback: true };
    }
  }

  async setBrightness(value) {
    if (!this.online) return;
    const v = Math.round(value);
    const res = await request(`${this.base}/api/brightness?value=${v}`, { method: 'POST' }, 5000);
    this.status = { ...(this.status || {}), brightness: v };
    this.emit();
    return res;
  }
}
