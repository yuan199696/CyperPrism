/**
 * Browser serial monitor for the flasher panel (Web Serial API).
 * Chrome / Edge only. Disconnects automatically before a flash job starts, and
 * reconnects after a board reset (which can raise a transient framing error).
 */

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

export function initSerialMonitor({ toast } = {}) {
  const overlay = document.getElementById('flashOverlay');
  const connectBtn = document.getElementById('serialConnect');
  const disconnectBtn = document.getElementById('serialDisconnect');
  const clearBtn = document.getElementById('serialClear');
  const copyBtn = document.getElementById('serialCopy');
  const baudSelect = document.getElementById('serialBaud');
  const autoScroll = document.getElementById('serialAutoScroll');
  const logEl = document.getElementById('serialLog');
  const statusEl = document.getElementById('serialStatus');
  if (!overlay || !connectBtn || !logEl) return;

  const notify = typeof toast === 'function' ? toast : () => {};

  if (!('serial' in navigator)) {
    connectBtn.disabled = true;
    baudSelect.disabled = true;
    statusEl.textContent = '不支持';
    logEl.textContent = '当前浏览器不支持 Web Serial。请用 Chrome 或 Edge 打开 http://localhost 页面；通过局域网 IP 访问时也无法使用。';
    return;
  }

  let device = null;
  let port = null;
  let reader = null;
  let keepReading = false;
  let baudRate = 115200;
  let retryTimer = 0;

  function setStatus(text, online) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.classList.toggle('is-online', Boolean(online));
  }

  function append(text) {
    const chunk = String(text || '').replace(/\r/g, '');
    if (!chunk) return;
    logEl.textContent += chunk;
    if (logEl.textContent.length > 90000) {
      logEl.textContent = logEl.textContent.slice(-70000);
    }
    if (autoScroll?.checked) logEl.scrollTop = logEl.scrollHeight;
  }

  function finishConnection() {
    keepReading = false;
    clearTimeout(retryTimer);
    retryTimer = 0;
    device = null;
    port = null;
    reader = null;
    connectBtn.disabled = false;
    disconnectBtn.disabled = true;
    baudSelect.disabled = false;
    setStatus('未连接', false);
    append('\n[串口已断开]\n');
  }

  async function openLoop(target) {
    try {
      await target.open({ baudRate, bufferSize: 8192 });
    } catch (err) {
      if (keepReading) notify(`串口打开失败：${err?.message || err}`, 'error');
      finishConnection();
      return;
    }

    port = target;
    setStatus(`已连接 · ${baudRate}`, true);
    append(`\n[已连接 ${baudRate} baud]\n`);

    const decoder = new TextDecoderStream();
    const closed = target.readable.pipeTo(decoder.writable).catch(() => {});
    const textReader = decoder.readable.getReader();
    reader = textReader;
    let retry = false;

    try {
      while (keepReading) {
        const { value, done } = await textReader.read();
        if (done) break;
        if (value) append(value);
      }
    } catch (err) {
      retry = keepReading;
      if (retry) append(`\n[串口读取中断] ${err?.message || err}\n`);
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
      try {
        await target.close();
      } catch {
        /* ignore */
      }
      if (port === target) port = null;
      reader = null;

      if (retry) {
        setStatus('重连中…', false);
        append('[检测到复位，自动重新连接…]\n');
        retryTimer = setTimeout(() => {
          retryTimer = 0;
          if (keepReading) openLoop(target);
        }, 500);
      } else {
        finishConnection();
      }
    }
  }

  async function connect() {
    if (device || keepReading) return;
    baudRate = Number(baudSelect.value) || 115200;
    connectBtn.disabled = true;
    try {
      const selected = await navigator.serial.requestPort();
      device = selected;
      keepReading = true;
      baudSelect.disabled = true;
      disconnectBtn.disabled = false;
      openLoop(selected);
    } catch (err) {
      connectBtn.disabled = false;
      keepReading = false;
      device = null;
      if (err?.name === 'NotFoundError') return; // user cancelled the picker
      notify(`串口打开失败：${err?.message || err}`, 'error');
      setStatus('打开失败', false);
    }
  }

  async function disconnect() {
    keepReading = false;
    clearTimeout(retryTimer);
    retryTimer = 0;
    try {
      await reader?.cancel();
    } catch {
      /* ignore */
    }
    if (!port && !reader) finishConnection();
  }

  connectBtn.addEventListener('click', connect);
  disconnectBtn.addEventListener('click', () => disconnect());
  clearBtn?.addEventListener('click', () => {
    logEl.textContent = '';
  });
  copyBtn?.addEventListener('click', async () => {
    const text = logEl.textContent.trim();
    if (!text) {
      notify('串口日志为空', 'info');
      return;
    }
    if (await copyText(text)) notify('已复制串口日志', 'success');
    else notify('复制失败，请手动选择日志', 'error');
  });

  // Release the port before arduino-cli opens it for upload.
  document.addEventListener(
    'click',
    (event) => {
      if (!device) return;
      if (event.target.closest('#flashStart, #flashCompileOnly')) {
        disconnect();
      }
    },
    true
  );

  // Also release when the flasher dialog is closed or the board is unplugged.
  new MutationObserver(() => {
    if (overlay.hidden && device) disconnect();
  }).observe(overlay, { attributes: true, attributeFilter: ['hidden'] });

  navigator.serial.addEventListener('disconnect', (event) => {
    if (device && event.target === device) disconnect();
  });
}
