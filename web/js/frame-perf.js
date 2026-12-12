/**
 * 帧性能监视（Web Serial）。
 *
 * 开启后向设备发送 /api/perf?on=1，让固件逐帧打印：
 *   [frame] fps=29.8 render=8.21 push=11.42
 * 浏览器读取串口日志并实时更新设备面板与模拟器。
 */

const BAUD_RATE = 115200;
const PAINT_INTERVAL = 100;
const FRAME_RE = /\[frame\]\s+fps=([\d.]+)\s+render=([\d.]+)\s+push=([\d.]+)/;

export function initFramePerf({ device, toast } = {}) {
  const toggle = document.getElementById('perfToggle');
  if (!toggle) return { sync() {} };

  const notify = typeof toast === 'function' ? toast : () => {};
  const note = document.getElementById('perfNote');
  const panel = document.getElementById('perfMetrics');
  const fields = {
    fps: document.getElementById('perfFps'),
    render: document.getElementById('perfRender'),
    push: document.getElementById('perfPush'),
  };
  const sim = {
    fps: document.getElementById('simPerfFps'),
    render: document.getElementById('simPerfRender'),
    push: document.getElementById('simPerfPush'),
    wraps: {
      fps: document.getElementById('simPerfFpsMetric'),
      render: document.getElementById('simPerfRenderMetric'),
      push: document.getElementById('simPerfPushMetric'),
    },
  };

  toggle.disabled = true;

  if (!('serial' in navigator)) {
    if (note) note.textContent = '当前浏览器或访问方式不支持 Web Serial：请使用 Chrome / Edge，并通过 http://localhost 打开页面。';
    return { sync() {} };
  }

  let port = null;
  let reader = null;
  let keepReading = false;
  let enabled = false;
  let busy = false;
  let buffer = '';
  let latest = null;
  let lastPaint = 0;

  function setVisible(on) {
    if (panel) panel.hidden = !on;
    Object.values(sim.wraps).forEach((wrap) => {
      if (wrap) wrap.hidden = !on;
    });
    if (!on) {
      latest = null;
      buffer = '';
      Object.values(fields).forEach((el) => {
        if (el) el.textContent = '—';
      });
      [sim.fps, sim.render, sim.push].forEach((el) => {
        if (el) el.textContent = '—';
      });
    }
  }

  function paint(stats) {
    if (fields.fps) fields.fps.textContent = stats.fps.toFixed(1);
    if (fields.render) fields.render.textContent = `${stats.render.toFixed(2)} ms`;
    if (fields.push) fields.push.textContent = `${stats.push.toFixed(2)} ms`;
    if (sim.fps) sim.fps.textContent = stats.fps.toFixed(1);
    if (sim.render) sim.render.textContent = `${stats.render.toFixed(1)} ms`;
    if (sim.push) sim.push.textContent = `${stats.push.toFixed(1)} ms`;
  }

  function consume(text) {
    buffer += text;
    let idx = buffer.indexOf('\n');
    while (idx >= 0) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      const match = FRAME_RE.exec(line);
      if (match) {
        latest = {
          fps: Number(match[1]),
          render: Number(match[2]),
          push: Number(match[3]),
        };
        const now = performance.now();
        if (now - lastPaint >= PAINT_INTERVAL) {
          lastPaint = now;
          paint(latest);
        }
      }
      idx = buffer.indexOf('\n');
    }
    if (buffer.length > 4000) buffer = buffer.slice(-2000);
  }

  async function disable({ tellDevice = true } = {}) {
    const wasActive = enabled || keepReading;
    keepReading = false;
    enabled = false;
    busy = true;
    try {
      await reader?.cancel();
    } catch {
      /* ignore */
    }
    reader = null;
    const target = port;
    port = null;
    if (target) {
      try {
        await target.close();
      } catch {
        /* ignore */
      }
    }
    if (wasActive && tellDevice && device?.online) {
      try {
        await device.setPerf(false);
      } catch {
        /* 旧固件可能没有该接口 */
      }
    }
    toggle.checked = false;
    toggle.disabled = !device?.online;
    setVisible(false);
    busy = false;
    return wasActive;
  }

  async function readLoop(target) {
    const decoder = new TextDecoderStream();
    const closed = target.readable.pipeTo(decoder.writable).catch(() => {});
    const textReader = decoder.readable.getReader();
    reader = textReader;
    try {
      while (keepReading) {
        const { value, done } = await textReader.read();
        if (done) break;
        if (value) consume(value);
      }
    } catch (err) {
      if (keepReading) notify(`串口读取中断：${err?.message || err}`, 'error');
    } finally {
      try {
        textReader.releaseLock();
      } catch {
        /* ignore */
      }
      try {
        await closed;
      } catch {
        /* ignore */
      }
      if (reader === textReader) reader = null;
      if (port === target) {
        port = null;
        try {
          await target.close();
        } catch {
          /* ignore */
        }
      }
      if (keepReading) {
        keepReading = false;
        enabled = false;
        busy = false;
        toggle.checked = false;
        toggle.disabled = !device?.online;
        setVisible(false);
        if (device?.online) device.setPerf(false).catch(() => {});
        notify('串口已断开，帧性能监视已停止', 'error');
      }
    }
  }

  async function enableDeviceLogging() {
    let lastError = null;
    // 打开 USB 串口可能触发 ESP32-S3 复位，随后 Wi-Fi / HTTP 会短暂断开。
    // 给设备留出重启和重新联网的时间，而不是 3 次快速重试后直接判定固件不支持。
    await new Promise((resolve) => setTimeout(resolve, 600));
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        await device.setPerf(true);
        return;
      } catch (err) {
        lastError = err;
        // 404 才是真正没有 /api/perf 的旧固件；其他错误继续等待重启完成。
        if (err?.status === 404) throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw lastError || new Error('无法开启设备性能日志');
  }

  async function enable() {
    if (busy || enabled || !device?.online) return;
    busy = true;
    toggle.disabled = true;

    let target = null;
    try {
      target = await navigator.serial.requestPort();
    } catch (err) {
      busy = false;
      toggle.checked = false;
      toggle.disabled = !device?.online;
      if (err?.name !== 'NotFoundError') notify(`无法选择串口：${err?.message || err}`, 'error');
      return;
    }

    try {
      await target.open({ baudRate: BAUD_RATE, bufferSize: 8192 });
    } catch (err) {
      try {
        await target.close();
      } catch {
        /* ignore */
      }
      busy = false;
      toggle.checked = false;
      toggle.disabled = !device?.online;
      notify(`串口打开失败：${err?.message || err}`, 'error');
      return;
    }

    port = target;
    keepReading = true;
    enabled = true;
    latest = null;
    lastPaint = 0;

    try {
      await enableDeviceLogging();
    } catch (err) {
      keepReading = false;
      enabled = false;
      const opened = port;
      port = null;
      try {
        await opened?.close();
      } catch {
        /* ignore */
      }
      busy = false;
      toggle.checked = false;
      toggle.disabled = !device?.online;
      setVisible(false);
      if (err?.status === 404) {
        notify('固件不支持帧性能监视，请先烧录最新固件', 'error');
      } else {
        notify(`帧性能监视启动失败：${err?.message || '设备暂时无响应'}。设备可能刚被 USB 串口复位，请稍后重试`, 'error');
      }
      return;
    }

    setVisible(true);
    toggle.checked = true;
    toggle.disabled = false;
    busy = false;
    readLoop(target).catch(() => {});
  }

  toggle.addEventListener('change', () => {
    if (toggle.checked) enable();
    else disable();
  });

  navigator.serial.addEventListener('disconnect', (event) => {
    if (port && event.target === port && enabled) {
      disable();
      notify('设备串口已拔出，帧性能监视已停止', 'error');
    }
  });

  window.addEventListener('pagehide', () => {
    if (!enabled || !device?.online) return;
    try {
      fetch(`${device.base}/api/perf?on=0`, { cache: 'no-store', keepalive: true }).catch(() => {});
    } catch {
      /* ignore */
    }
  });

  return {
    sync(online) {
      if (!online) {
        // 打开 USB 串口会触发设备复位，HTTP 轮询会短暂显示离线；
        // 此时正在等待设备重新启动，不能直接取消帧性能监视。
        if (busy) return;
        if (enabled || keepReading) disable({ tellDevice: false });
        toggle.checked = false;
        toggle.disabled = true;
        setVisible(false);
        return;
      }
      if (!busy) toggle.disabled = false;
      // 页面默认不采集性能：若设备还留着上次会话的日志开关，连接后复位。
      if (!enabled && !busy && device?.status?.perf) device.setPerf(false).catch(() => {});
    },
  };
}
