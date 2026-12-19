/**
 * AI 创意元素弹层。
 *
 * - 描述 -> 模型思考/输出 -> 受限矢量 AST -> 复用元素工坊生成 JS / C++ / 元素 ID / .CPE
 * - 可选自动加入元素库（写入 apps/elements/imported 与固件 elements/imported）
 * - 供应商配置与全局提示词保存在本机服务端 ai-config.json（API Key 不进浏览器）
 * - 默认供应商 DeepSeek；另提供无需 Key 的演示模式用于体验与自测
 */

import { downloadBlob } from './element-package.js';
import {
  importPackage,
  listCategoryPaths,
  readPackageSources,
  resolveCategoryInput,
} from './element-library.js';
import { buildElementPackageFromAst } from './element-studio.js';
import {
  AI_DEFAULT_CATEGORY,
  buildAiElementAst,
  demoElementResponse,
  demoModifyElementResponse,
  estimateTokens,
  parseAiElementText,
  renderElementPreview,
} from './ai-element.js';
import {
  PROMPT_VARIABLES,
  renderPromptTemplate,
  resolveAiTarget,
} from './ai-target.js';

const DEFAULT_CATEGORY = AI_DEFAULT_CATEGORY;
const DOOMED_KEY = 'cyberprism.ai.draft';
const HISTORY_KEY = 'cyberprism.ai.history';
const HISTORY_LIMIT = 20;
const HISTORY_MAX_TURNS = 20;
const FOLLOWUP_MAX_LENGTH = 2000;
const MODIFY_MODE_PROMPT = `

【继续对话 / 修改模式】
用户正在基于上一版元素提出修改要求，而不是从零生成新元素。你必须把它当作对已有作品的迭代：
1. 仔细阅读「上一版元素 JSON」与「本次修改要求」，先判断需要改动哪些形状、颜色、动效、辉光、粒子或交互参数；
2. 只修改要求涉及的部分，保留未提及的主体轮廓、构图、配色、动效、层次，以及 glow / particles / interaction 设置；可以微调细节，但不要无故重画整个元素；若用户提到发光、粒子、倾斜、摇一摇、按键或镜像，优先改对应的 glow / particles / interaction 字段或相关造型；如果上一版明显低于全局提示词的 V5 质量门槛（主体体量、材质、层次或高光不足），允许在不改变用户要求与主体识别的前提下补强基础质量，不能越改越简陋；
3. 输出完整的新 JSON 对象（不是 diff、不是局部片段），仍然遵守上面的全部设计规范、质量等级、形状字段与数量限制；
4. 继续按全局提示词的 V5 交付门槛自检：保证主体清晰、实心层次、平滑轮廓、材质一致与对比度，不要因为修改而退化成线框、通用图标模板或堆叠装饰；不要输出未知字段；
5. 只返回一个合法 JSON 对象，不要输出解释、Markdown 代码块或修改说明。`;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fallbackNotify(message, type = 'info') {
  const stack = document.querySelector('#toastStack');
  if (!stack) {
    if (type === 'error') console.warn(message);
    else console.log(message);
    return;
  }
  const node = document.createElement('div');
  node.className = `toast is-${type}`;
  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.textContent = type === 'error' ? '!' : type === 'success' ? '✓' : 'i';
  const text = document.createElement('span');
  text.textContent = String(message || '');
  node.appendChild(icon);
  node.appendChild(text);
  stack.appendChild(node);
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 260);
  }, type === 'error' ? 4400 : 3200);
}

function formatTokens(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0';
  return Math.round(n).toLocaleString('zh-CN');
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const inputTokens = Number(usage.inputTokens ?? usage.prompt_tokens ?? 0) || 0;
  const outputTokens = Number(usage.outputTokens ?? usage.completion_tokens ?? 0) || 0;
  const cachedInputTokens = Number(
    usage.cachedInputTokens
      ?? usage.prompt_cache_hit_tokens
      ?? usage.prompt_tokens_details?.cached_tokens
      ?? 0,
  ) || 0;
  if (!inputTokens && !outputTokens && !cachedInputTokens) return null;
  return { inputTokens, outputTokens, cachedInputTokens };
}

function mergeOpenAiUsage(usage, raw) {
  if (!raw) return usage;
  const input = Number(raw.prompt_tokens) || 0;
  const output = Number(raw.completion_tokens) || 0;
  const cached = Number(
    raw.prompt_tokens_details?.cached_tokens
      ?? raw.prompt_cache_hit_tokens
      ?? 0,
  ) || 0;
  const next = usage || { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
  if (input) next.inputTokens = input;
  if (output) next.outputTokens = output;
  if (cached) next.cachedInputTokens = cached;
  return next;
}

function mergeAnthropicUsage(usage, raw, delta = false) {
  if (!raw) return usage;
  const next = usage || { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
  if (delta) {
    const output = Number(raw.output_tokens) || 0;
    if (output) next.outputTokens = output;
    return next;
  }
  const cached = Number(raw.cache_read_input_tokens) || 0;
  const input = (Number(raw.input_tokens) || 0) + cached + (Number(raw.cache_creation_input_tokens) || 0);
  if (input) next.inputTokens = input;
  if (cached) next.cachedInputTokens = cached;
  const output = Number(raw.output_tokens) || 0;
  if (output) next.outputTokens = output;
  return next;
}

function isAbortError(error) {
  return error?.name === 'AbortError' || /abort/i.test(String(error?.message || ''));
}

function saveDraft(draft) {
  try {
    localStorage.setItem(DOOMED_KEY, JSON.stringify(draft));
  } catch {
    /* ignore */
  }
}

function readDraft() {
  try {
    const raw = localStorage.getItem(DOOMED_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ------------------------- local conversation history ------------------------ */

/** 把旧版“单次生成”历史记录迁移为 turns 数组，兼容已有 localStorage 数据。 */
function normalizeHistoryTurns(record) {
  let source = Array.isArray(record?.turns)
    ? record.turns.filter((turn) => turn && typeof turn === 'object')
    : [];
  if (!source.length && String(record?.rawText || '').trim()) {
    source = [{
      kind: 'initial',
      instruction: '',
      version: Number(record.revision) || 1,
      reasoning: record.reasoning || '',
      rawText: record.rawText || '',
      usage: record.usage || null,
      target: record.target || null,
      providerName: record.providerName || '',
      providerId: record.providerId || '',
      model: record.model || '',
      demo: Boolean(record.demo),
      createdAt: Number(record.createdAt) || Date.now(),
    }];
  }
  return source.map((turn, index) => {
    const instruction = String(turn.instruction || '');
    const fallbackKind = instruction ? 'modify' : 'initial';
    return {
      ...turn,
      id: String(turn.id || `${record.id || 'hist'}-turn-${index + 1}`),
      kind: ['initial', 'modify', 'retry'].includes(turn.kind) ? turn.kind : fallbackKind,
      instruction,
      baseRawText: String(turn.baseRawText || ''),
      baseTarget: turn.baseTarget || null,
      version: Number(turn.version) || index + 1,
      reasoning: String(turn.reasoning ?? record.reasoning ?? ''),
      rawText: String(turn.rawText ?? record.rawText ?? ''),
      usage: turn.usage || record.usage || null,
      target: turn.target || record.target || null,
      providerName: String(turn.providerName || record.providerName || ''),
      providerId: String(turn.providerId || record.providerId || ''),
      model: String(turn.model || record.model || ''),
      demo: Boolean(turn.demo ?? record.demo),
      createdAt: Number(turn.createdAt) || Number(record.createdAt) || Date.now(),
    };
  });
}

function loadHistoryRecords() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    const items = Array.isArray(raw) ? raw : (Array.isArray(raw?.items) ? raw.items : []);
    return items
      .filter((item) => item && typeof item === 'object' && item.id && item.name)
      .map((item) => {
        const turns = normalizeHistoryTurns(item);
        const revision = Math.max(1, Number(item.revision) || 1, turns.length || 1, turns[turns.length - 1]?.version || 1);
        return {
          ...item,
          categoryPath: Array.isArray(item.categoryPath) ? item.categoryPath.map(String) : [DEFAULT_CATEGORY],
          revision,
          turns,
          createdAt: Number(item.createdAt) || Date.now(),
          updatedAt: Number(item.updatedAt) || Number(item.createdAt) || Date.now(),
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function writeHistoryRecords(records) {
  let items = [...records]
    .filter((item) => item && item.id && item.name)
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    .slice(0, HISTORY_LIMIT);
  while (items.length) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
      return items;
    } catch {
      // localStorage 配额不足时丢弃最旧记录，优先保住最近对话。
      items = items.slice(0, -1);
    }
  }
  try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
  return [];
}

function saveHistoryRecord(record) {
  const existing = loadHistoryRecords();
  const index = existing.findIndex((item) => item.id === record.id);
  if (index >= 0) existing[index] = record;
  else existing.unshift(record);
  return writeHistoryRecords(existing);
}

function deleteHistoryRecord(id) {
  return writeHistoryRecords(loadHistoryRecords().filter((item) => item.id !== id));
}

function clearHistoryRecords() {
  try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
}

function newHistoryId() {
  return `hist-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 流式调用模型。provider.id === 'demo' 时走本地演示。
 * 返回 { text, reasoning, usage }。
 */
async function streamModel({
  provider,
  model,
  apiFormat,
  thinking,
  systemPrompt,
  userPrompt,
  temperature,
  maxTokens,
  name,
  description,
  signal,
  onReasoning,
  onDelta,
}) {
  if (provider === 'demo') {
    return streamDemo({ systemPrompt, userPrompt, name, description, signal, onReasoning, onDelta });
  }

  const isAnthropic = apiFormat === 'anthropic';
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];
  let url;
  let body;
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    'x-ai-base-url': provider.baseUrl,
    'x-ai-provider': provider.id,
  };
  if (isAnthropic) {
    url = '/api/ai/v1/messages';
    headers['anthropic-version'] = '2023-06-01';
    body = {
      model,
      messages: [{ role: 'user', content: userPrompt }],
      system: systemPrompt,
      max_tokens: maxTokens,
      stream: true,
      temperature,
    };
    if (thinking) body.thinking = { type: thinking };
  } else {
    url = '/api/ai/chat/completions';
    body = {
      model,
      messages,
      stream: true,
      temperature,
      max_tokens: maxTokens,
      stream_options: { include_usage: true },
    };
    if (thinking) body.thinking = { type: thinking };
  }

  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify(body),
  }).catch((error) => {
    if (isAbortError(error)) throw error;
    throw new Error('网络请求失败：无法连接本地服务或 AI 供应商');
  });

  if (!response.ok) {
    let detail = '';
    try {
      const text = await response.text();
      const parsed = JSON.parse(text);
      detail = parsed?.error?.message || parsed?.error?.msg || parsed?.message || text.slice(0, 220);
    } catch {
      detail = '';
    }
    const labels = {
      400: '请求被拒绝（400）',
      401: 'API Key 无效或未授权（401）',
      402: '账户余额不足（402）',
      403: '没有访问权限（403）',
      404: '接口不存在（404），请检查 Base URL 与模型名称',
      422: '请求参数有误（422），请检查模型名称',
      429: '请求过于频繁（429）',
    };
    throw new Error((labels[response.status] || `模型服务异常（HTTP ${response.status}）`) + (detail ? `：${detail}` : ''));
  }

  const contentType = String(response.headers.get('content-type') || '');
  if (/application\/json/i.test(contentType) && !/event-stream/i.test(contentType)) {
    const json = await response.json();
    let text = '';
    let reasoning = '';
    let usage = null;
    let finishReason = '';
    if (isAnthropic) {
      const blocks = Array.isArray(json?.content) ? json.content : [];
      for (const block of blocks) {
        if (block?.type === 'thinking') reasoning += String(block.thinking || '');
        if (block?.type === 'text') text += String(block.text || '');
      }
      usage = mergeAnthropicUsage(null, json?.usage || {});
      usage = mergeAnthropicUsage(usage, json?.usage || {}, true);
      finishReason = String(json?.stop_reason || '');
    } else {
      const message = json?.choices?.[0]?.message || {};
      text = String(message.content || '');
      reasoning = String(message.reasoning_content || message.reasoning || '');
      usage = mergeOpenAiUsage(null, json?.usage);
      finishReason = String(json?.choices?.[0]?.finish_reason || '');
    }
    if (reasoning) onReasoning?.(reasoning);
    if (text) onDelta?.(text);
    return { text, reasoning, usage, finishReason };
  }

  if (!response.body) throw new Error('模型没有返回可读取的数据流');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let full = '';
  let reasoning = '';
  let usage = null;
  let finishReason = '';

  const handleLine = (line) => {
    const clean = line.trim();
    if (!clean.startsWith('data:')) return;
    const payload = clean.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let data;
    try {
      data = JSON.parse(payload);
    } catch {
      return;
    }
    if (isAnthropic) {
      if (data.type === 'message_start' && data.message?.usage) {
        usage = mergeAnthropicUsage(usage, data.message.usage, false);
        if (data.message.stop_reason) finishReason = String(data.message.stop_reason);
      } else if (data.type === 'message_delta') {
        if (data.usage) usage = mergeAnthropicUsage(usage, data.usage, true);
        if (data.delta?.stop_reason) finishReason = String(data.delta.stop_reason);
      } else if (data.type === 'content_block_delta' && data.delta) {
        if (data.delta.type === 'thinking_delta' && data.delta.thinking) {
          reasoning += data.delta.thinking;
          onReasoning?.(data.delta.thinking);
        } else if (data.delta.type === 'text_delta' && data.delta.text) {
          full += data.delta.text;
          onDelta?.(data.delta.text);
        }
      } else if (data.type === 'error') {
        throw new Error(data.error?.message || 'Anthropic 接口返回错误');
      }
    } else {
      if (data.usage) usage = mergeOpenAiUsage(usage, data.usage);
      const choice = data.choices?.[0];
      if (choice?.finish_reason) finishReason = String(choice.finish_reason);
      const delta = choice?.delta;
      if (delta) {
        const thinkingText = delta.reasoning_content || delta.reasoning;
        if (thinkingText) {
          reasoning += thinkingText;
          onReasoning?.(thinkingText);
        }
        if (delta.content) {
          const content = typeof delta.content === 'string' ? delta.content : '';
          if (content) {
            full += content;
            onDelta?.(content);
          }
        }
      }
      const errorMessage = data.error?.message || data.error?.msg;
      if (errorMessage) throw new Error(errorMessage);
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      handleLine(line);
    }
  }
  if (buffer) handleLine(buffer);
  return { text: full, reasoning, usage: normalizeUsage(usage), finishReason };
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('已停止生成'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('已停止生成'), { name: 'AbortError' }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function streamDemo({ systemPrompt, userPrompt, name, description, target, signal, onReasoning, onDelta }) {
  const demo = demoElementResponse(description, name, {
    designSize: target?.designWidth || 320,
    target,
  });
  const reasoningChunks = String(demo.reasoning).match(/[\s\S]{1,26}/g) || [];
  for (const chunk of reasoningChunks) {
    await sleep(26, signal);
    onReasoning?.(chunk);
  }
  await sleep(160, signal);
  const jsonChunks = String(demo.jsonText).match(/[\s\S]{1,120}/g) || [];
  for (const chunk of jsonChunks) {
    await sleep(30, signal);
    onDelta?.(chunk);
  }
  const input = estimateTokens(systemPrompt) + estimateTokens(userPrompt);
  const output = estimateTokens(demo.reasoning) + estimateTokens(demo.jsonText);
  return {
    text: demo.jsonText,
    reasoning: demo.reasoning,
    usage: {
      inputTokens: input,
      cachedInputTokens: Math.round(input * 0.28),
      outputTokens: output,
      estimated: true,
    },
    finishReason: 'stop',
  };
}

async function streamDemoModify({
  systemPrompt,
  userPrompt,
  instruction,
  previousRawText,
  previousDesignSize,
  name,
  description,
  target,
  signal,
  onReasoning,
  onDelta,
}) {
  const demo = demoModifyElementResponse(previousRawText, instruction, {
    designSize: target?.designWidth || 320,
    previousDesignSize: previousDesignSize || target?.designWidth || 320,
    name,
    description,
    target,
  });
  const reasoningChunks = String(demo.reasoning).match(/[\s\S]{1,26}/g) || [];
  for (const chunk of reasoningChunks) {
    await sleep(22, signal);
    onReasoning?.(chunk);
  }
  await sleep(140, signal);
  const jsonChunks = String(demo.jsonText).match(/[\s\S]{1,120}/g) || [];
  for (const chunk of jsonChunks) {
    await sleep(24, signal);
    onDelta?.(chunk);
  }
  const input = estimateTokens(systemPrompt) + estimateTokens(userPrompt);
  const output = estimateTokens(demo.reasoning) + estimateTokens(demo.jsonText);
  return {
    text: demo.jsonText,
    reasoning: demo.reasoning,
    usage: {
      inputTokens: input,
      cachedInputTokens: Math.round(input * 0.28),
      outputTokens: output,
      estimated: true,
    },
    finishReason: 'stop',
  };
}

function normalizeClientConfig(data) {
  const providers = (Array.isArray(data?.providers) ? data.providers : []).map((p) => ({
    id: String(p.id || ''),
    name: String(p.name || '未命名供应商'),
    baseUrl: String(p.baseUrl || ''),
    apiFormat: p.apiFormat === 'anthropic' ? 'anthropic' : 'openai',
    thinking: p.thinking === 'enabled' || p.thinking === 'disabled' ? p.thinking : null,
    models: Array.isArray(p.models) ? p.models.map(String) : [],
    model: String(p.model || ''),
    preset: Boolean(p.preset),
    hasKey: Boolean(p.hasKey),
  }));
  let active = String(data?.active || '');
  if (active !== 'demo' && !providers.some((p) => p.id === active)) active = providers[0]?.id || 'demo';
  return {
    providers,
    active,
    general: {
      temperature: Number(data?.general?.temperature ?? 0.7),
      maxTokens: Number(data?.general?.maxTokens ?? 32768),
      version: Number(data?.general?.version) || 2,
    },
    systemPrompt: String(data?.systemPrompt || ''),
    defaultSystemPrompt: String(data?.defaultSystemPrompt || ''),
    demoAvailable: data?.demoAvailable !== false,
  };
}

export function openAiCreative(options = {}) {
  const previous = document.querySelector('.ai-overlay');
  if (previous) previous.remove();
  const notify = typeof options.notify === 'function' ? options.notify : fallbackNotify;
  const root = document.createElement('div');
  root.className = 'ai-overlay';
  root.innerHTML = `
    <div class="ai-panel" role="dialog" aria-modal="true" aria-label="AI 创意元素">
      <header class="ai-head">
        <div class="ai-heading">
          <p class="eyebrow">AI CREATIVE · ELEMENT</p>
          <div class="ai-title-row"><b>AI 创意</b><span class="ai-beta">BETA</span></div>
          <p>描述一个元素，AI 生成可直接导入元素库的 JS / C++ / .CPE</p>
        </div>
        <div class="ai-head-controls">
          <label class="ai-provider-pick"><span>模型供应商</span><select id="aiProviderSelect" aria-label="模型供应商"></select></label>
          <button class="btn btn-secondary btn-sm" id="aiSettingsJump" type="button">模型配置</button>
          <button class="ai-close" id="aiClose" type="button" aria-label="关闭">×</button>
        </div>
      </header>
      <div class="ai-body">
        <aside class="ai-side">
          <div class="ai-tabs" role="tablist" aria-label="AI 创意面板">
            <button type="button" class="ai-tab is-active" data-ai-tab="generate" role="tab" aria-selected="true">生成元素</button>
            <button type="button" class="ai-tab" data-ai-tab="config" role="tab" aria-selected="false">模型与提示词</button>
            <button type="button" class="ai-tab" data-ai-tab="history" role="tab" aria-selected="false">历史记录 <em id="aiHistoryCount">0</em></button>
          </div>
          <div class="ai-target-bar" id="aiTargetBar">
            <div class="ai-target-copy">
              <span class="ai-target-eyebrow">当前烧录配置目标</span>
              <b id="aiTargetTitle">正在读取烧录配置…</b>
              <small id="aiTargetSub">模组 · 分辨率 · 质量等级</small>
            </div>
            <button class="ai-target-refresh" id="aiTargetRefresh" type="button" title="重新读取烧录面板的模组与分辨率">刷新</button>
          </div>
          <div class="ai-side-scroll">
            <div class="ai-panel-tab" data-ai-panel="generate">
              <div class="ai-intro">
                <b>把想法变成可运行元素</b>
                <span>自动生成 Canvas2D JS、固件 C++、元素 UID 与 .CPE；可自动加入元素库，也可只下载后自行导入。</span>
              </div>
              <label class="ai-field"><span>元素名称 <em>必填</em></span>
                <input id="aiName" type="text" maxlength="40" spellcheck="false" autocomplete="off" placeholder="例如：霓虹蝴蝶">
              </label>
              <label class="ai-field"><span>元素描述 <em>必填</em></span>
                <textarea id="aiDescription" rows="5" maxlength="2000" placeholder="描述它的造型、配色、动作和气质，例如：一只发光的全息蝴蝶，青色和洋红色半透明翅膀，带星点，缓慢上下飘动"></textarea>
                <small>描述越具体，生成结果越稳定。不要要求绘制文字或依赖外部图片。</small>
              </label>
              <label class="ai-check">
                <input id="aiAutoAdd" type="checkbox" checked>
                <span><b>生成后自动加入元素库</b><small>自动写入 JS / C++ 源码并生成元素 ID；取消勾选则只下载 .CPE 后手动导入。</small></span>
              </label>
              <div class="ai-cat-block" id="aiCategoryBlock">
                <label class="ai-field"><span>加入元素库分类 <em>必填</em></span>
                  <div class="ai-cat-row">
                    <select id="aiCategoryPick" aria-label="选择已有分类"></select>
                    <input id="aiCategory" type="text" maxlength="80" spellcheck="false" list="aiCategoryList" value="${DEFAULT_CATEGORY}" placeholder="例如：AI创意 / 霓虹">
                  </div>
                  <datalist id="aiCategoryList"></datalist>
                  <small>可用多级分类，用 / 分隔；不存在的分类会自动新建。</small>
                </label>
                <p class="ai-hint" id="aiCategoryHint"></p>
              </div>
              <div class="ai-provider-hint" id="aiProviderHint"></div>
              <div class="ai-form-actions">
                <button class="btn btn-primary ai-generate-btn" id="aiGenerate" type="button">生成元素</button>
                <button class="btn btn-secondary btn-sm" id="aiClearChat" type="button">清空对话</button>
              </div>
            </div>
            <div class="ai-panel-tab" data-ai-panel="config" hidden>
              <div class="ai-intro">
                <b>模型与全局提示词</b>
                <span>供应商配置保存在本机服务端；API Key 只写入 <code>ai-config.json</code>，不会保存在浏览器。</span>
              </div>
              <div class="ai-cfg-current"><span>当前供应商</span><b id="aiCfgCurrent">—</b><small>可在页面顶部下拉框切换</small></div>
              <div class="ai-demo-note" id="aiDemoNote" hidden>
                演示模式无需 API Key：会在本地生成一个示例元素并走完整解析 / 卡片 / 自动入库链路。Token 为估算值，不代表真实计费。
              </div>
              <div id="aiCfgProviderFields">
                <label class="ai-field"><span>显示名称</span><input id="aiCfgName" type="text" maxlength="40" spellcheck="false"></label>
                <div class="ai-two">
                  <label class="ai-field"><span>API 格式</span>
                    <select id="aiCfgFormat">
                      <option value="openai">OpenAI 兼容</option>
                      <option value="anthropic">Anthropic 兼容</option>
                    </select>
                  </label>
                  <label class="ai-field"><span>思考模式</span>
                    <select id="aiCfgThinking">
                      <option value="enabled">开启</option>
                      <option value="disabled">关闭</option>
                      <option value="">使用默认</option>
                    </select>
                  </label>
                </div>
                <label class="ai-field"><span>Base URL</span><input id="aiCfgBaseUrl" type="text" spellcheck="false" placeholder="https://api.deepseek.com"></label>
                <label class="ai-field"><span>模型</span>
                  <input id="aiCfgModel" type="text" spellcheck="false" list="aiCfgModelList" placeholder="deepseek-flash">
                  <datalist id="aiCfgModelList"></datalist>
                </label>
                <div class="ai-key-row">
                  <label class="ai-field"><span>API Key</span><input id="aiCfgKey" type="password" spellcheck="false" autocomplete="new-password" placeholder="输入 API Key"></label>
                  <button class="ai-text-btn" id="aiCfgClearKey" type="button" hidden>清除已保存 Key</button>
                </div>
                <p class="ai-hint" id="aiCfgKeyHint"></p>
                <p class="ai-cfg-note">DeepSeek：OpenAI 兼容填 <code>https://api.deepseek.com</code>；Anthropic 兼容填 <code>https://api.deepseek.com/anthropic</code>。其他 OpenAI 兼容服务填对应 Base URL 即可。</p>
              </div>
              <div class="ai-provider-actions">
                <button class="btn btn-secondary btn-sm" id="aiAddProvider" type="button">＋ 添加供应商</button>
                <button class="btn btn-secondary btn-sm" id="aiDeleteProvider" type="button" hidden>删除当前供应商</button>
              </div>
              <div class="ai-sep"></div>
              <div class="ai-cfg-group ai-prompt-group">
                <div class="ai-cfg-head">
                  <span>全局提示词 <em>模板</em></span>
                  <div class="ai-cfg-head-actions">
                    <button class="ai-text-btn" id="aiPromptExpand" type="button">展开编辑</button>
                    <button class="ai-text-btn" id="aiPromptReset" type="button">恢复默认</button>
                  </div>
                </div>
                <textarea id="aiPrompt" class="ai-prompt-editor" rows="16" spellcheck="false" wrap="soft" aria-label="全局提示词模板"></textarea>
                <p class="ai-hint">全局提示词是模板：{{TARGET_WIDTH}}、{{DESIGN_WIDTH}}、{{QUALITY_GUIDANCE}}、{{MAX_SHAPES}}、{{SENSOR_CAPS}}、{{EXAMPLE_SHAPES}} 等变量会在每次生成前按当前烧录配置解析。默认提示词（V5）已包含内置手工元素质量标杆、V5 交付门槛与自检、动态目标、全息造型/材质标准、glow / particles / interaction 可选字段与 JSON 输出格式；若大幅改写，请保留这些结构约定。</p>
                <details class="ai-prompt-preview">
                  <summary>预览当前目标下的完整提示词</summary>
                  <pre id="aiPromptPreview"></pre>
                </details>
                <details class="ai-var-help">
                  <summary>可用目标变量</summary>
                  <div class="ai-var-list" id="aiVarList"></div>
                </details>
              </div>
              <div class="ai-two">
                <label class="ai-field"><span>Temperature</span><input id="aiCfgTemp" type="number" min="0" max="2" step="0.1" value="0.7"></label>
                <label class="ai-field"><span>最大输出 tokens <em>含思考</em></span><input id="aiCfgMaxTokens" type="number" min="256" max="32768" step="256" value="32768"></label>
              </div>
              <p class="ai-hint ai-token-hint">最大输出 tokens 包含模型思考过程。DeepSeek 思考模式在复杂描述下可能消耗 8k–16k tokens；默认 32768，若调低需自行承担 JSON 被截断的风险。</p>
              <div class="ai-save-row">
                <button class="btn btn-primary" id="aiSaveConfig" type="button">保存模型配置</button>
                <span class="ai-hint" id="aiCfgStatus"></span>
              </div>
            </div>
            <div class="ai-panel-tab" data-ai-panel="history" hidden>
              <div class="ai-history-head">
                <b>本地对话历史</b>
                <span>保存在此浏览器 localStorage；选择一条记录可回看全部轮次、继续对话反复修改并覆盖原元素。</span>
              </div>
              <div class="ai-history-tools">
                <input id="aiHistorySearch" type="search" placeholder="搜索名称、描述或修改要求…" autocomplete="off" spellcheck="false" aria-label="搜索对话历史">
                <button class="ai-text-btn ai-history-clear" id="aiHistoryClearAll" type="button">清空历史</button>
              </div>
              <div class="ai-history-list" id="aiHistoryList"></div>
              <p class="ai-hint ai-history-note">最多保留 20 条记录、每条 20 轮对话；清空历史只删除本地对话记录，不会删除元素库里的元素。</p>
            </div>
          </div>
        </aside>
        <section class="ai-chat">
          <header class="ai-chat-head">
            <div><b>对话</b><span id="aiChatMeta">0 次生成</span></div>
            <span class="ai-chat-tip">思考过程 · 最终卡片 · Token 用量</span>
          </header>
          <div class="ai-history-banner" id="aiHistoryBanner" hidden>
            <div class="ai-history-banner-copy">
              <span class="eyebrow">LOCAL CONVERSATION HISTORY</span>
              <b id="aiHistoryBannerTitle">历史对话</b>
              <small id="aiHistoryBannerSub"></small>
            </div>
            <div class="ai-history-banner-actions">
              <button class="btn btn-primary btn-sm" id="aiHistoryRegenerate" type="button">重新生成并覆盖</button>
              <button class="btn btn-secondary btn-sm" id="aiHistoryBack" type="button">返回当前对话</button>
            </div>
          </div>
          <div class="ai-chat-list" id="aiChatList">
            <div class="ai-empty" id="aiEmpty">
              <div class="ai-empty-orb" aria-hidden="true"></div>
              <b>还没有对话</b>
              <p>填写元素名称和描述，点击「生成元素」。这里会实时展示 AI 思考过程，完成后生成可下载的元素卡片。</p>
            </div>
          </div>
          <form class="ai-followup" id="aiFollowupForm" hidden>
            <div class="ai-followup-head">
              <div><b>继续对话</b><small id="aiFollowupMeta"></small></div>
              <span class="ai-followup-tip">Ctrl+Enter 发送</span>
            </div>
            <div class="ai-followup-row">
              <textarea id="aiFollowupInput" rows="2" maxlength="2000" spellcheck="false" placeholder="继续修改：例如把主色改成金色、翅膀再大一点、增加外发光粒子…" aria-label="继续修改元素的要求"></textarea>
              <button class="btn btn-primary btn-sm" id="aiFollowupSend" type="submit">继续修改并覆盖</button>
            </div>
          </form>
        </section>
      </div>
    </div>
    <div class="ai-prompt-modal" id="aiPromptModal" hidden>
      <div class="ai-prompt-dialog" role="dialog" aria-modal="true" aria-label="编辑全局提示词">
        <header class="ai-prompt-dialog-head">
          <div>
            <p class="eyebrow">GLOBAL SYSTEM PROMPT · TEMPLATE</p>
            <div class="ai-title-row"><b>全局提示词模板</b><span class="ai-beta">TEMPLATE</span></div>
          </div>
          <button class="ai-close" id="aiPromptModalClose" type="button" aria-label="关闭提示词编辑">×</button>
        </header>
        <p class="ai-prompt-dialog-hint">支持 {{TARGET_WIDTH}}、{{DESIGN_WIDTH}}、{{QUALITY_GUIDANCE}}、{{MAX_SHAPES}}、{{MAX_POINTS}}、{{SENSOR_CAPS}} 等变量；左侧「预览当前目标下的完整提示词」可查看解析结果。保存模型配置后写入 <code>ai-config.json</code>。</p>
        <textarea id="aiPromptFull" spellcheck="false" wrap="soft" aria-label="全局提示词模板（展开编辑）"></textarea>
        <footer class="ai-prompt-dialog-foot">
          <span class="ai-hint" id="aiPromptModalStatus"></span>
          <div class="ai-prompt-dialog-actions">
            <button class="btn btn-secondary btn-sm" id="aiPromptModalReset" type="button">恢复默认</button>
            <button class="btn btn-primary btn-sm" id="aiPromptModalApply" type="button">完成编辑</button>
          </div>
        </footer>
      </div>
    </div>`;
  document.body.appendChild(root);

  const $ = (selector) => root.querySelector(selector);
  const el = {
    providerSelect: $('#aiProviderSelect'),
    settingsJump: $('#aiSettingsJump'),
    close: $('#aiClose'),
    tabs: [...root.querySelectorAll('[data-ai-tab]')],
    panels: [...root.querySelectorAll('[data-ai-panel]')],
    historyCount: $('#aiHistoryCount'),
    historyList: $('#aiHistoryList'),
    historySearch: $('#aiHistorySearch'),
    historyClearAll: $('#aiHistoryClearAll'),
    historyBanner: $('#aiHistoryBanner'),
    historyBannerTitle: $('#aiHistoryBannerTitle'),
    historyBannerSub: $('#aiHistoryBannerSub'),
    historyRegenerate: $('#aiHistoryRegenerate'),
    historyBack: $('#aiHistoryBack'),
    followupForm: $('#aiFollowupForm'),
    followupInput: $('#aiFollowupInput'),
    followupSend: $('#aiFollowupSend'),
    followupMeta: $('#aiFollowupMeta'),
    targetBar: $('#aiTargetBar'),
    targetTitle: $('#aiTargetTitle'),
    targetSub: $('#aiTargetSub'),
    targetRefresh: $('#aiTargetRefresh'),
    name: $('#aiName'),
    description: $('#aiDescription'),
    autoAdd: $('#aiAutoAdd'),
    categoryBlock: $('#aiCategoryBlock'),
    categoryPick: $('#aiCategoryPick'),
    category: $('#aiCategory'),
    categoryList: $('#aiCategoryList'),
    categoryHint: $('#aiCategoryHint'),
    providerHint: $('#aiProviderHint'),
    generate: $('#aiGenerate'),
    clearChat: $('#aiClearChat'),
    chatList: $('#aiChatList'),
    chatMeta: $('#aiChatMeta'),
    empty: $('#aiEmpty'),
    cfgCurrent: $('#aiCfgCurrent'),
    demoNote: $('#aiDemoNote'),
    cfgProviderFields: $('#aiCfgProviderFields'),
    cfgName: $('#aiCfgName'),
    cfgFormat: $('#aiCfgFormat'),
    cfgThinking: $('#aiCfgThinking'),
    cfgBaseUrl: $('#aiCfgBaseUrl'),
    cfgModel: $('#aiCfgModel'),
    cfgModelList: $('#aiCfgModelList'),
    cfgKey: $('#aiCfgKey'),
    cfgClearKey: $('#aiCfgClearKey'),
    cfgKeyHint: $('#aiCfgKeyHint'),
    cfgAddProvider: $('#aiAddProvider'),
    cfgDeleteProvider: $('#aiDeleteProvider'),
    prompt: $('#aiPrompt'),
    promptExpand: $('#aiPromptExpand'),
    promptReset: $('#aiPromptReset'),
    promptModal: $('#aiPromptModal'),
    promptModalClose: $('#aiPromptModalClose'),
    promptModalApply: $('#aiPromptModalApply'),
    promptModalReset: $('#aiPromptModalReset'),
    promptModalStatus: $('#aiPromptModalStatus'),
    promptFull: $('#aiPromptFull'),
    promptPreview: $('#aiPromptPreview'),
    varList: $('#aiVarList'),
    cfgTemp: $('#aiCfgTemp'),
    cfgMaxTokens: $('#aiCfgMaxTokens'),
    saveConfig: $('#aiSaveConfig'),
    cfgStatus: $('#aiCfgStatus'),
  };

  let config = null;
  let target = null;
  let targetLoading = false;
  let savedProviderIds = new Set();
  const pendingKeys = new Map();
  const pendingClear = new Set();
  let busy = false;
  let preparing = false;
  let activeController = null;
  let chatCount = 0;
  let historyRecords = loadHistoryRecords();
  let historyView = null;
  let historyQuery = '';
  let liveChatStash = null;
  let closed = false;
  let scrollScheduled = false;
  let lastFocused = document.activeElement;

  const activeProvider = () => config?.providers.find((p) => p.id === config.active) || null;
  const activeModel = () => {
    if (config?.active === 'demo') return 'demo';
    const p = activeProvider();
    return p?.model || '';
  };

  /* ------------------------- local history view & replay ------------------------ */

  function snapshotElement(record) {
    if (!record || !record.uid) return null;
    return {
      uid: record.uid,
      sourceUid: record.sourceUid || record.uid,
      id: record.id || '',
      name: record.name || '',
      hint: record.hint || '',
      kind: record.kind,
      categoryPath: Array.isArray(record.categoryPath) ? [...record.categoryPath] : [],
      packageId: record.packageId || '',
      jsFile: record.jsFile || '',
      cppFile: record.cppFile || '',
      jsUrl: record.jsUrl || '',
      cppPath: record.cppPath || '',
    };
  }

  function snapshotTarget(value) {
    return value && typeof value === 'object' ? { ...value } : null;
  }

  function formatHistoryTime(timestamp) {
    try {
      const date = new Date(Number(timestamp) || Date.now());
      const pad = (n) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    } catch {
      return '';
    }
  }

  function historyTargetLabel(recordTarget) {
    if (!recordTarget) return '未知目标';
    const size = recordTarget.targetWidth && recordTarget.targetHeight
      ? `${recordTarget.targetWidth}×${recordTarget.targetHeight}`
      : (recordTarget.designSize ? `${recordTarget.designSize} 设计画布` : '');
    return [size, recordTarget.qualityLabel ? `${recordTarget.qualityLabel}质量` : ''].filter(Boolean).join(' · ') || '当前目标';
  }

  function shortHistoryUid(uid) {
    const value = String(uid || '');
    return value.length > 26 ? `${value.slice(0, 16)}…${value.slice(-6)}` : value;
  }

  function updateHistoryCount() {
    if (el.historyCount) el.historyCount.textContent = String(historyRecords.length);
    if (el.historyClearAll) el.historyClearAll.disabled = busy || !historyRecords.length;
  }

  function renderHistoryList() {
    updateHistoryCount();
    if (!el.historyList) return;
    if (!historyRecords.length) {
      el.historyList.innerHTML = '<div class="ai-history-empty"><b>还没有本地对话历史</b><p>每次成功生成元素后会自动保存到这里。选择一条历史记录，可回看每一轮对话、继续修改并覆盖原元素。</p></div>';
      return;
    }
    const query = historyQuery.trim().toLowerCase();
    const filtered = historyRecords.filter((record) => {
      if (!query) return true;
      return [
        record.name,
        record.description,
        record.providerName,
        record.model,
        record.target?.moduleName,
        record.target?.qualityLabel,
        ...(record.turns || []).map((turn) => turn.instruction),
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
    if (!filtered.length) {
      el.historyList.innerHTML = `<div class="ai-history-empty"><b>没有匹配「${esc(historyQuery.trim())}」的历史</b><p>换个关键词，或清空搜索框查看全部记录。</p></div>`;
      return;
    }
    el.historyList.innerHTML = filtered.map((record) => {
      const hasElement = Boolean(record.element?.uid);
      const badge = hasElement ? '可覆盖原元素' : (record.autoAdd ? '原生成未入库' : '历史 · 仅下载');
      const active = historyView?.id === record.id;
      return `
        <article class="ai-history-item${active ? ' is-active' : ''}" data-history-id="${esc(record.id)}" role="button" tabindex="0" aria-pressed="${active ? 'true' : 'false'}">
          <div class="ai-history-item-head">
            <b>${esc(record.name)}</b>
            <span class="ai-history-tag ${hasElement ? 'is-cover' : 'is-plain'}">${esc(badge)}</span>
          </div>
          <p class="ai-history-desc">${esc(record.description || '（未保存描述）')}</p>
          <div class="ai-history-meta">
            <span>${esc(formatHistoryTime(record.updatedAt))}</span>
            <span>${esc(historyTargetLabel(record.target))}</span>
            <span>第 ${record.revision || 1} 版</span>
          </div>
          <button class="ai-history-del" type="button" data-history-del="${esc(record.id)}" title="删除这条历史记录（不会删除元素）" aria-label="删除历史记录 ${esc(record.name)}">×</button>
        </article>`;
    }).join('');
  }

  function updateHistoryBanner() {
    if (!el.historyBanner) return;
    if (!historyView) {
      el.historyBanner.hidden = true;
      updateFollowupUi();
      return;
    }
    const record = historyView;
    const hasElement = Boolean(record.element?.uid);
    el.historyBanner.hidden = false;
    el.historyBannerTitle.textContent = `历史对话 · ${record.name}`;
    const overwriteText = hasElement
      ? `将覆盖原元素 ${shortHistoryUid(record.element.uid)}`
      : (record.autoAdd ? '原生成未加入元素库，重试将按原设置尝试入库' : '原生成仅下载，重试不会覆盖元素库');
    el.historyBannerSub.textContent = `${formatHistoryTime(record.updatedAt)} · ${historyTargetLabel(record.target)} · 第 ${record.revision || 1} 版 · ${overwriteText}`;
    el.historyBannerSub.title = hasElement ? `原元素 UID：${record.element.uid}` : '';
    el.historyRegenerate.textContent = hasElement ? '重新生成并覆盖' : '重新生成元素';
    el.historyRegenerate.title = '按当前目标、模型与提示词重试最新一轮；不会丢弃之前的修改。要改内容请用下方「继续对话」';
    el.historyRegenerate.disabled = busy || preparing;
    el.historyBack.disabled = busy;
    updateFollowupUi();
  }

  function historyReplayForm(record, turn = null) {
    const element = record.element && record.element.uid ? record.element : null;
    const categoryPath = Array.isArray(element?.categoryPath) && element.categoryPath.length
      ? element.categoryPath.map(String)
      : (Array.isArray(record.categoryPath) && record.categoryPath.length ? record.categoryPath.map(String) : [DEFAULT_CATEGORY]);
    const isDemo = Boolean(turn?.demo ?? record.demo);
    const providerName = turn?.providerName || record.providerName || '';
    const model = turn?.model || record.model || '';
    const providerId = turn?.providerId || record.providerId || '';
    return {
      name: element?.name || record.name,
      description: record.description || '',
      autoAdd: Boolean(element || record.autoAdd),
      categoryPath,
      target: turn?.target || record.target || target || {},
      demo: isDemo,
      provider: isDemo ? null : { name: providerName || 'AI', model, id: providerId },
      overwriteElement: element,
    };
  }

  function historyTurns(record) {
    if (!record) return [];
    if (Array.isArray(record.turns) && record.turns.length) return record.turns;
    return normalizeHistoryTurns(record);
  }

  function collectModifyInstructions(turns) {
    const seen = new Set();
    const list = [];
    for (const turn of turns || []) {
      const instruction = String(turn?.instruction || '').trim();
      if (!instruction || seen.has(instruction)) continue;
      seen.add(instruction);
      list.push(instruction);
    }
    return list.slice(-10);
  }

  /**
   * 解析历史操作：
   * - 传入 instruction：继续对话，新增 modify 轮；
   * - 未传入 instruction：重试最新一轮（初始轮则重新生成原描述，修改轮则保留其 base 再重做该修改）；
   * - history 为空：普通首次生成。
   */
  function resolveHistoryAction(history, instructionRaw) {
    const instruction = String(instructionRaw || '').trim();
    if (!history) {
      return { mode: 'initial', kind: null, instruction: '', baseRawText: '', baseTarget: null, priorInstructions: [], previousTurn: null, version: 1, followUp: false };
    }
    const turns = historyTurns(history);
    const latest = turns[turns.length - 1] || null;
    const nextVersion = Math.max(Number(history.revision) || 1, turns.length || 1, Number(latest?.version) || 0) + 1;
    if (instruction) {
      return {
        mode: 'modify',
        kind: 'modify',
        instruction,
        baseRawText: String(latest?.rawText || history.rawText || ''),
        baseTarget: latest?.target || history.target || null,
        priorInstructions: collectModifyInstructions(turns),
        previousTurn: latest,
        version: nextVersion,
        followUp: true,
      };
    }
    if (latest?.instruction) {
      const priorTurns = turns.slice(0, -1);
      const previous = priorTurns[priorTurns.length - 1] || null;
      return {
        mode: 'modify',
        kind: 'retry',
        instruction: latest.instruction,
        baseRawText: String(latest.baseRawText || previous?.rawText || latest.rawText || history.rawText || ''),
        baseTarget: latest.baseTarget || previous?.target || latest.target || history.target || null,
        priorInstructions: collectModifyInstructions(priorTurns),
        previousTurn: latest,
        version: nextVersion,
        followUp: false,
      };
    }
    return {
      mode: 'initial',
      kind: 'retry',
      instruction: '',
      baseRawText: '',
      baseTarget: null,
      priorInstructions: [],
      previousTurn: latest,
      version: nextVersion,
      followUp: false,
    };
  }

  function buildModificationPrompts({ form, targetPrompt, action }) {
    const prior = action.priorInstructions || [];
    const previousTarget = action.baseTarget || action.previousTurn?.target || null;
    const prevW = Number(previousTarget?.designWidth || previousTarget?.designSize) || 0;
    const prevH = Number(previousTarget?.designHeight || previousTarget?.designSize) || 0;
    const curW = Number(form.target.designWidth) || 0;
    const curH = Number(form.target.designHeight) || 0;
    const lines = [
      '请基于上一版元素做定向修改，输出完整的新 JSON（不是 diff）。',
      targetPrompt,
      `元素名称：${form.name}`,
      `原始描述：${form.description}`,
    ];
    if (prior.length) {
      lines.push(`已完成的修改（按先后顺序）：\n${prior.map((item, index) => `${index + 1}. ${item}`).join('\n')}`);
    }
    lines.push(`【上一版元素 JSON】\n${String(action.baseRawText || '').trim()}`);
    if (prevW && curW && (prevW !== curW || prevH !== curH)) {
      lines.push(`注意：上一版 JSON 按 ${prevW}×${prevH} 设计画布生成，当前设计画布是 ${curW}×${curH}。请把上一版的坐标、半径与尺寸按比例适配到当前画布，保持造型比例与构图。`);
    }
    lines.push(`【本次修改要求】\n${action.instruction}`);
    lines.push('【修改原则】\n- 只修改要求涉及的部分；未提及的造型、配色、构图、动效尽量保持；\n- 可以在不违背要求的前提下微调细节，但不要重新设计整个元素；\n- 输出完整、合法、可直接解析的 JSON，不要只输出差异或解释，不要使用 Markdown 代码块；\n- 继续遵守系统提示中的质量标杆、V5 质量门槛、质量等级、形状字段与数量限制；修改后不得低于上一版完成度，若上一版有明显缺项可在不违背要求的前提下补强。');
    return {
      systemPrompt: `${form.systemPrompt}${MODIFY_MODE_PROMPT}`,
      userPrompt: lines.join('\n\n'),
    };
  }

  function buildHistoryTurnArtifacts(record, form, turn) {
    const rt = turn.target || record.target || {};
    const designWidth = Number(rt.designWidth || rt.designSize) || 320;
    const designHeight = Number(rt.designHeight || rt.designSize) || designWidth;
    const rawSpec = parseAiElementText(turn.rawText || '');
    const ast = buildAiElementAst(rawSpec, {
      name: form.name,
      categoryPath: form.categoryPath,
      designWidth,
      designHeight,
      maxShapes: Number(rt.maxShapes) || 32,
      maxPoints: Number(rt.maxPoints) || 96,
    });
    const artifactOptions = {
      hint: `AI 创意 · ${String(ast.description || form.description).slice(0, 34)}`,
      group: 'AI创意',
      generator: 'CyberPrism AI 创意',
      icon: '✦',
      summary: 'AI 创意 · {size}px',
    };
    if (record.element?.uid) artifactOptions.uid = record.element.uid;
    const artifacts = buildElementPackageFromAst(ast, form.name, form.categoryPath.join('/'), artifactOptions);
    return { ast, artifacts };
  }

  function readHistoryRegenerationForm(record) {
    if (!config) throw new Error('模型配置尚未加载完成');
    const overwriteElement = record.element && record.element.uid ? record.element : null;
    const effectiveTarget = target || record.target;
    if (!effectiveTarget) throw new Error('未能读取当前烧录配置目标，请先在「烧录固件」中确认模组与屏幕分辨率');
    const name = String(overwriteElement?.name || record.name || '').trim();
    if (!name) throw new Error('历史记录缺少元素名称');
    if (name.length > 40) throw new Error('元素名称不能超过 40 个字符');
    if (/[\\/:*?"<>|]/.test(name)) throw new Error('元素名称不能包含 \\ / : * ? " < > | 等字符');
    const description = String(record.description || '').trim();
    if (!description) throw new Error('历史记录缺少元素描述');
    if (description.length > 2000) throw new Error('元素描述不能超过 2000 个字符');
    const categoryPath = Array.isArray(overwriteElement?.categoryPath) && overwriteElement.categoryPath.length
      ? overwriteElement.categoryPath.map(String)
      : (Array.isArray(record.categoryPath) && record.categoryPath.length ? record.categoryPath.map(String) : [DEFAULT_CATEGORY]);
    if (!categoryPath.length) throw new Error('历史记录缺少元素分类');
    const autoAdd = overwriteElement ? true : Boolean(record.autoAdd);
    const promptTemplate = String(el.prompt.value || '').trim();
    if (!promptTemplate) throw new Error('全局提示词不能为空，请到「模型与提示词」填写或恢复默认');
    const systemPrompt = renderPromptTemplate(promptTemplate, effectiveTarget);
    const general = readGeneral();
    let provider = null;
    let demo = false;
    if (config.active === 'demo') {
      demo = true;
    } else {
      provider = activeProvider();
      if (!provider) throw new Error('未找到当前供应商，请到「模型与提示词」配置');
      validateProvider(provider);
      if (!provider.hasKey) {
        throw new Error(`供应商「${provider.name}」尚未配置 API Key，请先到「模型与提示词」保存配置，或切换到演示模式`);
      }
      provider = { ...provider, models: [...(provider.models || [])] };
    }
    return {
      name,
      description,
      autoAdd,
      categoryPath,
      systemPrompt,
      promptTemplate,
      target: effectiveTarget,
      general,
      provider,
      demo,
      overwriteElement,
      historyId: record.id,
    };
  }

  function createTurnRecord({ action, form, version, reasoning, rawText, usage, target: usedTarget }) {
    return {
      id: `turn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      kind: action.kind || 'initial',
      instruction: String(action.instruction || ''),
      baseRawText: action.mode === 'modify' ? String(action.baseRawText || '').slice(0, 200000) : '',
      baseTarget: action.mode === 'modify' ? snapshotTarget(action.baseTarget) : null,
      version,
      createdAt: Date.now(),
      reasoning: String(reasoning || '').slice(0, 200000),
      rawText: String(rawText || '').slice(0, 200000),
      usage: normalizeUsage(usage),
      target: snapshotTarget(usedTarget || form.target),
      providerName: form.demo ? '演示模式' : providerLabel(form.provider),
      providerId: form.provider?.id || '',
      model: form.demo ? 'demo' : (form.provider?.model || ''),
      demo: Boolean(form.demo),
    };
  }

  function createHistoryRecord({ history, form, turn, element }) {
    const now = Date.now();
    const elementRecord = element ? snapshotElement(element) : (history?.element || null);
    const previousTurns = history ? historyTurns(history) : [];
    let turns = [...previousTurns, turn];
    if (turns.length > HISTORY_MAX_TURNS) turns = turns.slice(-HISTORY_MAX_TURNS);
    return {
      version: 2,
      id: history?.id || newHistoryId(),
      createdAt: history?.createdAt || now,
      updatedAt: now,
      revision: turn.version,
      name: elementRecord?.name || form.name,
      description: form.description,
      autoAdd: Boolean(form.autoAdd || elementRecord),
      categoryPath: elementRecord?.categoryPath?.length ? [...elementRecord.categoryPath] : [...form.categoryPath],
      target: snapshotTarget(turn.target || form.target),
      providerName: turn.providerName,
      providerId: turn.providerId,
      model: turn.model,
      demo: turn.demo,
      reasoning: turn.reasoning,
      rawText: turn.rawText,
      usage: turn.usage,
      element: elementRecord,
      turns,
    };
  }

  function buildFollowUpUserMessage(form, { instruction, kind = 'modify', version = 1 }) {
    const article = document.createElement('article');
    article.className = 'ai-msg ai-msg-user';
    const cat = form.autoAdd ? form.categoryPath.join(' / ') : '';
    const tagText = kind === 'retry'
      ? `重试修改 · 第 ${version} 版`
      : `继续修改 · 第 ${version} 版`;
    const quoteText = kind === 'retry' ? '继续对话 · 重试上一轮修改' : '继续对话 · 定向修改';
    article.innerHTML = `
      <div class="ai-msg-meta"><span>你</span><span>元素：${esc(form.name)}</span></div>
      <div class="ai-user-bubble ai-user-bubble-followup">
        <div class="ai-followup-quote">${esc(quoteText)}</div>
        <p>${esc(instruction)}</p>
        <div class="ai-user-tags">
          <span>${form.autoAdd ? `自动加入：${esc(cat)}` : '仅下载 .CPE'}</span>
          <span>${form.provider ? esc(providerLabel(form.provider)) : '演示模式'}</span>
          <span>${esc(form.target?.targetWidth ?? '?')}×${esc(form.target?.targetHeight ?? '?')} · ${esc(form.target?.qualityLabel || '自定义')}</span>
          <span>${esc(tagText)}</span>
        </div>
      </div>`;
    return article;
  }

  function renderHistoryConversation(record) {
    if (!historyView || !record) return;
    const turns = historyTurns(record);
    el.chatList.replaceChildren();
    if (!turns.length) {
      const empty = document.createElement('div');
      empty.className = 'ai-history-empty';
      empty.innerHTML = '<b>这条历史记录缺少对话内容</b><p>无法回放。可以删除该记录后重新生成一个元素。</p>';
      el.chatList.appendChild(empty);
      updateHistoryBanner();
      updateChatMeta();
      updateFollowupUi();
      return;
    }
    turns.forEach((turn, index) => {
      const isLatest = index === turns.length - 1;
      const form = historyReplayForm(record, turn);
      if (turn.kind === 'initial') {
        el.chatList.appendChild(buildUserMessage(form, [`初始生成 · 第 ${turn.version || 1} 版`]));
      } else if (turn.kind === 'retry' && !turn.instruction) {
        el.chatList.appendChild(buildUserMessage(form, [`重新生成原描述 · 第 ${turn.version || 1} 版`]));
      } else {
        el.chatList.appendChild(buildFollowUpUserMessage(form, {
          instruction: turn.instruction || '',
          kind: turn.kind === 'retry' ? 'retry' : 'modify',
          version: turn.version || index + 1,
        }));
      }
      const refs = addAssistantShell(form);
      const reasoning = String(turn.reasoning || '');
      setThinkText(refs, reasoning || '这条历史轮次没有保存思考过程。', reasoning ? '历史思考过程' : '未保存');
      setAnswerStatus(refs, isLatest ? '正在回放最新结果…' : `正在回放第 ${turn.version || index + 1} 版…`, 'live');
      let built;
      try {
        built = buildHistoryTurnArtifacts(record, form, turn);
      } catch (error) {
        appendError(refs, new Error(`无法回放历史预览：${error?.message || error}`), {
          title: `第 ${turn.version || index + 1} 版历史回放失败`,
          raw: turn.rawText || '',
          usage: turn.usage,
          demo: turn.demo,
          status: '无法回放',
        });
        return;
      }
      setAnswerStatus(refs, isLatest ? '历史生成结果' : `第 ${turn.version || index + 1} 版生成结果`, 'done');
      buildResultCard({
        ast: built.ast,
        artifacts: built.artifacts,
        form,
        usage: turn.usage,
        refs,
        saved: { ...record, revision: turn.version || index + 1 },
        onRegenerate: isLatest ? () => regenerateSelectedHistory() : null,
      });
    });
    updateHistoryBanner();
    updateChatMeta();
    updateFollowupUi();
    scheduleScroll();
  }

  function updateFollowupUi() {
    const form = el.followupForm;
    if (!form) return;
    const show = Boolean(historyView);
    form.hidden = !show;
    if (!show) return;
    const hasElement = Boolean(historyView.element?.uid);
    el.followupSend.textContent = hasElement ? '继续修改并覆盖' : '继续修改元素';
    el.followupMeta.textContent = hasElement
      ? `基于第 ${historyView.revision || 1} 版继续修改；成功后原地覆盖原元素（UID 不变）`
      : (historyView.autoAdd
        ? '原生成未入库；继续修改后会按原设置尝试加入元素库'
        : '原生成仅下载；继续修改不会覆盖元素库');
    el.followupInput.disabled = busy || preparing;
    el.followupSend.disabled = busy || preparing;
    el.followupForm.classList.toggle('is-busy', busy || preparing);
  }

  function submitFollowUp() {
    if (busy || closed || preparing) return;
    const record = historyView;
    if (!record) return;
    const instruction = String(el.followupInput.value || '').trim();
    if (!instruction) {
      notify('请填写要继续修改的地方', 'error');
      el.followupInput.focus({ preventScroll: true });
      return;
    }
    if (instruction.length > FOLLOWUP_MAX_LENGTH) {
      notify(`修改要求不能超过 ${FOLLOWUP_MAX_LENGTH} 个字符`, 'error');
      return;
    }
    generate({ history: record, instruction });
  }

  function enterHistoryView(record) {
    if (busy || !record) return;
    if (!historyView) {
      const fragment = document.createDocumentFragment();
      while (el.chatList.firstChild) fragment.appendChild(el.chatList.firstChild);
      liveChatStash = { fragment, count: chatCount, empty: el.empty };
      el.empty = null;
    }
    if (historyView?.id !== record.id && el.followupInput) el.followupInput.value = '';
    historyView = record;
    renderHistoryList();
    updateHistoryBanner();
    renderHistoryConversation(record);
    updateFollowupUi();
  }

  function exitHistoryView() {
    if (!historyView) return;
    historyView = null;
    if (el.historyBanner) el.historyBanner.hidden = true;
    if (el.followupInput) el.followupInput.value = '';
    updateFollowupUi();
    if (liveChatStash) {
      el.chatList.replaceChildren(liveChatStash.fragment);
      chatCount = liveChatStash.count;
      el.empty = liveChatStash.empty || null;
      liveChatStash = null;
    }
    updateChatMeta();
    renderHistoryList();
  }

  function selectHistory(id) {
    if (busy) return;
    const record = historyRecords.find((item) => item.id === id);
    if (!record) return;
    enterHistoryView(record);
  }

  function regenerateSelectedHistory() {
    if (busy || closed || preparing) return;
    const record = historyView;
    if (!record) return;
    generate({ history: record });
  }

  function commitHistoryRecord(recordData) {
    const saved = saveHistoryRecord(recordData);
    historyRecords = loadHistoryRecords();
    if (historyView && historyView.id === recordData.id) {
      historyView = saved.find((item) => item.id === recordData.id) || recordData;
      updateHistoryBanner();
    }
    renderHistoryList();
    if (historyView) updateChatMeta();
    return historyView && historyView.id === recordData.id ? historyView : recordData;
  }

  function switchTab(name) {
    if (busy && historyView) return;
    if (name !== 'history' && historyView) exitHistoryView();
    el.tabs.forEach((tab) => {
      const on = tab.dataset.aiTab === name;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', String(on));
    });
    el.panels.forEach((panel) => {
      panel.hidden = panel.dataset.aiPanel !== name;
    });
    if (name === 'history') renderHistoryList();
    if (name === 'config' && config) {
      renderConfigFields();
      renderPromptPreview();
    }
  }

  function renderTargetUi() {
    if (!el.targetBar) return;
    if (!target) {
      el.targetTitle.textContent = '未读取到烧录配置';
      el.targetSub.textContent = '将使用默认目标；可在「烧录固件」中确认模组与分辨率';
      return;
    }
    el.targetTitle.textContent = `${target.moduleName} · ${target.targetWidth}×${target.targetHeight}`;
    el.targetSub.textContent = `${target.moduleChip} · ${target.psramLabel} · ${target.qualityLabel}质量 · 设计画布 ${target.designWidth}×${target.designHeight} · 最多 ${target.maxShapes} 形状 / ${target.maxPoints} 点`;
    el.targetBar.dataset.quality = target.qualityKey;
    el.targetBar.title = `目标来自：${target.sourceLabel}；显示驱动：${target.driverName}；原生支持：${target.nativeLabel}`;
  }

  function renderPromptPreview() {
    if (!el.promptPreview) return;
    const template = el.prompt.value || config?.systemPrompt || '';
    if (!target) {
      el.promptPreview.textContent = '正在读取烧录目标…';
      return;
    }
    el.promptPreview.textContent = renderPromptTemplate(template, target);
  }

  async function refreshTarget({ refreshMeta = false } = {}) {
    if (targetLoading) return target;
    targetLoading = true;
    try {
      target = await resolveAiTarget({ refreshMeta });
    } catch {
      target = null;
    } finally {
      targetLoading = false;
    }
    renderTargetUi();
    renderPromptPreview();
    return target;
  }

  function renderVarList() {
    if (!el.varList) return;
    el.varList.innerHTML = PROMPT_VARIABLES
      .map(([name, desc]) => `<span class="ai-var-item"><code>${esc(name)}</code><i>${esc(desc)}</i></span>`)
      .join('');
  }

  function scheduleScroll() {
    if (scrollScheduled) return;
    scrollScheduled = true;
    requestAnimationFrame(() => {
      scrollScheduled = false;
      if (!closed) el.chatList.scrollTop = el.chatList.scrollHeight;
    });
  }

  function setBusy(value) {
    busy = Boolean(value);
    el.generate.disabled = busy;
    el.providerSelect.disabled = busy;
    el.clearChat.disabled = busy;
    el.name.disabled = busy;
    el.description.disabled = busy;
    el.autoAdd.disabled = busy;
    el.category.disabled = busy;
    el.categoryPick.disabled = busy;
    el.historySearch.disabled = busy;
    el.historyClearAll.disabled = busy || !historyRecords.length;
    el.historyBack.disabled = busy;
    el.historyRegenerate.disabled = busy || preparing || !historyView;
    el.historyList.classList.toggle('is-busy', busy);
    el.tabs.forEach((tab) => {
      tab.disabled = busy && Boolean(historyView);
    });
    root.classList.toggle('is-busy', busy);
    el.generate.textContent = busy ? '生成中…' : '生成元素';
    el.chatList.classList.toggle('is-streaming', busy);
    updateFollowupUi();
  }

  function updateChatMeta() {
    if (historyView) {
      el.chatMeta.textContent = `历史对话 · 第 ${historyView.revision || 1} 版`;
      return;
    }
    el.chatMeta.textContent = chatCount ? `${chatCount} 次生成` : '0 次生成';
  }

  function persistActive(value) {
    if (!value) return;
    if (value !== 'demo' && !savedProviderIds.has(value)) return;
    fetch('/api/ai/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: value }),
    }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
    }).catch((error) => {
      notify(`切换供应商失败：${error.message || '网络错误'}`, 'error');
    });
  }

  function providerLabel(provider) {
    if (!provider) return '演示模式';
    return provider.name || provider.id;
  }

  function renderProviderSelect() {
    if (!config) return;
    const real = config.providers.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.hasKey ? '' : ' · 未配置 Key'}</option>`).join('');
    const demo = config.demoAvailable ? '<option value="demo">演示模式（无需 Key）</option>' : '';
    el.providerSelect.innerHTML = real + demo;
    el.providerSelect.value = config.active;
    el.providerSelect.disabled = busy;
  }

  function renderProviderHint() {
    if (!config) {
      el.providerHint.innerHTML = '<span class="ai-warn">正在读取模型配置…</span>';
      return;
    }
    if (config.active === 'demo') {
      el.providerHint.innerHTML = '<span class="ai-info">演示模式：不调用真实模型，生成本地示例元素；Token 为估算值。</span>';
      return;
    }
    const p = activeProvider();
    if (!p) {
      el.providerHint.innerHTML = '<span class="ai-warn">未找到当前供应商，请到「模型与提示词」配置。</span>';
      return;
    }
    if (!p.hasKey) {
      el.providerHint.innerHTML = `<span class="ai-warn">当前供应商「${esc(p.name)}」尚未配置 API Key。 <button class="ai-inline-btn" type="button" data-ai-jump-config>去配置</button></span>`;
      return;
    }
    const thinkingLabel = p.thinking === 'enabled' ? '开启' : p.thinking === 'disabled' ? '关闭' : '默认';
    el.providerHint.innerHTML = `<span class="ai-info">当前使用：<b>${esc(p.name)}</b> · ${esc(p.model || '未选择模型')} · 思考模式：${thinkingLabel}</span>`;
  }

  function renderCategoryOptions() {
    const paths = listCategoryPaths().sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const list = [...new Set([...paths, DEFAULT_CATEGORY])];
    el.categoryList.innerHTML = list.map((path) => `<option value="${esc(path)}"></option>`).join('');
    el.categoryPick.innerHTML = `<option value="__custom__">新建 / 手动输入分类…</option>${list.map((path) => `<option value="${esc(path)}">${esc(path)}</option>`).join('')}`;
    syncCategoryPick();
    updateCategoryHint();
  }

  function syncCategoryPick() {
    const value = String(el.category.value || '').trim();
    const has = [...el.categoryPick.options].some((opt) => opt.value === value);
    el.categoryPick.value = has ? value : '__custom__';
  }

  function updateCategoryHint() {
    el.categoryBlock.hidden = !el.autoAdd.checked;
    if (!el.autoAdd.checked) {
      el.categoryHint.textContent = '';
      return;
    }
    try {
      const resolved = resolveCategoryInput(el.category.value);
      const created = resolved.created.length
        ? `将新建分类：${resolved.created.map((path) => path.join(' / ')).join(' → ')}`
        : '';
      el.categoryHint.textContent = `将加入：${resolved.path.join(' / ')}${created ? `（${created}）` : ''}`;
      el.categoryHint.className = 'ai-hint is-ok';
    } catch (error) {
      el.categoryHint.textContent = error?.message || '分类无效';
      el.categoryHint.className = 'ai-hint is-error';
    }
  }

  function renderConfigFields() {
    if (!config) return;
    const demo = config.active === 'demo';
    const p = activeProvider();
    el.cfgCurrent.textContent = demo ? '演示模式' : (p?.name || '—');
    el.demoNote.hidden = !demo;
    el.cfgProviderFields.hidden = demo;
    el.cfgDeleteProvider.hidden = demo || !p || p.preset || p.id === 'preset-deepseek';
    el.cfgClearKey.hidden = demo || !p || (!p.hasKey && !pendingClear.has(p.id));
    el.cfgTemp.value = String(config.general.temperature);
    el.cfgMaxTokens.value = String(config.general.maxTokens);
    if (el.prompt.value !== config.systemPrompt) el.prompt.value = config.systemPrompt;
    if (!p || demo) {
      el.cfgKeyHint.textContent = '';
      el.cfgKeyHint.className = 'ai-hint';
      return;
    }
    el.cfgName.value = p.name;
    el.cfgFormat.value = p.apiFormat;
    el.cfgThinking.value = p.thinking || '';
    el.cfgBaseUrl.value = p.baseUrl;
    el.cfgModel.value = p.model;
    el.cfgModelList.innerHTML = (p.models || []).map((m) => `<option value="${esc(m)}"></option>`).join('');
    el.cfgKey.value = '';
    el.cfgKey.placeholder = p.hasKey ? '已保存，留空保持不变' : '输入 API Key';
    refreshKeyHint();
  }

  function refreshKeyHint() {
    if (config?.active === 'demo') return;
    const p = activeProvider();
    if (!p) return;
    const pending = pendingKeys.get(p.id);
    if (pending) {
      el.cfgKeyHint.textContent = '新 API Key 将在点击「保存模型配置」后生效。';
      el.cfgKeyHint.className = 'ai-hint is-ok';
    } else if (pendingClear.has(p.id)) {
      el.cfgKeyHint.textContent = '保存后将清除已配置的 API Key。';
      el.cfgKeyHint.className = 'ai-hint is-error';
    } else if (p.hasKey) {
      el.cfgKeyHint.textContent = '已配置 API Key（不会在浏览器中显示）。';
      el.cfgKeyHint.className = 'ai-hint is-ok';
    } else {
      el.cfgKeyHint.textContent = '尚未配置 API Key；真实模型调用需要填写。也可以先切换到演示模式体验。';
      el.cfgKeyHint.className = 'ai-hint is-warn';
    }
    el.cfgClearKey.hidden = !(p.hasKey || pendingClear.has(p.id));
  }

  async function aiRequest(path, options = {}) {
    const res = await fetch(path, {
      cache: 'no-store',
      ...options,
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function applyConfigResponse(data) {
    config = normalizeClientConfig(data);
    savedProviderIds = new Set(config.providers.map((p) => p.id));
    pendingKeys.clear();
    pendingClear.clear();
    renderProviderSelect();
    renderProviderHint();
    renderConfigFields();
    renderPromptPreview();
    el.cfgStatus.textContent = '';
  }

  async function loadConfig() {
    try {
      const data = await aiRequest('/api/ai/config');
      applyConfigResponse(data);
    } catch (error) {
      config = {
        providers: [],
        active: 'demo',
        general: { temperature: 0.7, maxTokens: 32768, version: 2 },
        systemPrompt: '请根据用户描述生成一个全息矢量元素，并返回约定的 JSON。',
        defaultSystemPrompt: '请根据用户描述生成一个全息矢量元素，并返回约定的 JSON。',
        demoAvailable: true,
      };
      renderProviderSelect();
      renderProviderHint();
      renderConfigFields();
      renderPromptPreview();
      el.providerHint.innerHTML = `<span class="ai-warn">读取模型配置失败：${esc(error.message || '网络错误')}。可先使用演示模式，或确认本机服务正在运行。</span>`;
    }
  }

  function readGeneral() {
    const temperature = Number(el.cfgTemp.value);
    const maxTokens = Number(el.cfgMaxTokens.value);
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
      throw new Error('Temperature 需在 0–2 之间');
    }
    if (!Number.isFinite(maxTokens) || maxTokens < 256 || maxTokens > 32768) {
      throw new Error('最大输出 tokens 需在 256–32768 之间');
    }
    return { temperature, maxTokens, version: Number(config?.general?.version) || 2 };
  }

  function validateProvider(p) {
    if (!p) throw new Error('请选择供应商');
    if (!String(p.name || '').trim()) throw new Error('供应商名称不能为空');
    if (!/^https?:\/\//i.test(String(p.baseUrl || '').trim())) {
      throw new Error(`供应商「${p.name}」的 Base URL 需以 http:// 或 https:// 开头`);
    }
    if (!String(p.model || '').trim()) throw new Error(`请为供应商「${p.name}」填写模型名称`);
  }

  function readForm() {
    const name = String(el.name.value || '').trim();
    if (!name) throw new Error('请填写元素名称');
    if (name.length > 40) throw new Error('元素名称不能超过 40 个字符');
    if (/[\\/:*?"<>|]/.test(name)) throw new Error('元素名称不能包含 \\ / : * ? " < > | 等字符');
    const description = String(el.description.value || '').trim();
    if (!description) throw new Error('请描述你想要的元素');
    if (description.length > 2000) throw new Error('元素描述不能超过 2000 个字符');
    const autoAdd = Boolean(el.autoAdd.checked);
    let categoryPath = [DEFAULT_CATEGORY];
    if (autoAdd) {
      const resolved = resolveCategoryInput(el.category.value);
      categoryPath = resolved.path;
    }
    if (!target) throw new Error('未能读取当前烧录配置目标，请先在「烧录固件」中确认模组与屏幕分辨率');
    const promptTemplate = String(el.prompt.value || '').trim();
    if (!promptTemplate) throw new Error('全局提示词不能为空，请到「模型与提示词」填写或恢复默认');
    const systemPrompt = renderPromptTemplate(promptTemplate, target);
    if (!config) throw new Error('模型配置尚未加载完成');
    if (config.active === 'demo') {
      return {
        name,
        description,
        autoAdd,
        categoryPath,
        systemPrompt,
        promptTemplate,
        target,
        general: { temperature: Number(el.cfgTemp.value) || 0.7, maxTokens: Number(el.cfgMaxTokens.value) || 32768, version: Number(config?.general?.version) || 2 },
        provider: null,
        demo: true,
      };
    }
    const provider = activeProvider();
    if (!provider) throw new Error('未找到当前供应商，请到「模型与提示词」配置');
    validateProvider(provider);
    if (!provider.hasKey) {
      throw new Error(`供应商「${provider.name}」尚未配置 API Key，请先到「模型与提示词」保存配置，或切换到演示模式`);
    }
    return {
      name,
      description,
      autoAdd,
      categoryPath,
      systemPrompt,
      promptTemplate,
      target,
      general: readGeneral(),
      provider: { ...provider, models: [...(provider.models || [])] },
      demo: false,
    };
  }

  function buildUserMessage(form, extraTags = []) {
    const article = document.createElement('article');
    article.className = 'ai-msg ai-msg-user';
    const cat = form.autoAdd ? form.categoryPath.join(' / ') : '';
    const tags = [
      form.autoAdd ? `自动加入：${esc(cat)}` : '仅下载 .CPE',
      form.provider ? esc(providerLabel(form.provider)) : '演示模式',
      `${esc(form.target?.targetWidth ?? '?')}×${esc(form.target?.targetHeight ?? '?')} · ${esc(form.target?.qualityLabel || '自定义')}`,
      ...extraTags.map((tag) => esc(tag)),
    ];
    article.innerHTML = `
      <div class="ai-msg-meta"><span>你</span><span>元素：${esc(form.name)}</span></div>
      <div class="ai-user-bubble">
        <p>${esc(form.description)}</p>
        <div class="ai-user-tags">${tags.map((tag) => `<span>${tag}</span>`).join('')}</div>
      </div>`;
    return article;
  }

  function addUserMessage(form, { regenerate = false } = {}) {
    if (el.empty) el.empty.hidden = true;
    chatCount += 1;
    updateChatMeta();
    const extraTags = regenerate ? [form.overwriteElement ? '重新生成 · 覆盖原元素' : '重新生成 · 历史对话'] : [];
    el.chatList.appendChild(buildUserMessage(form, extraTags));
    scheduleScroll();
  }

  function addAssistantShell(form) {
    const article = document.createElement('article');
    article.className = 'ai-msg ai-msg-assistant';
    const providerName = form.provider ? providerLabel(form.provider) : '演示模式';
    const modelName = form.provider ? form.provider.model : 'demo';
    article.innerHTML = `
      <div class="ai-msg-meta"><span>AI</span><span>${esc(providerName)} · ${esc(modelName)}</span></div>
      <details class="ai-think" open>
        <summary><span>思考过程</span><span class="ai-think-status">等待模型…</span></summary>
        <div class="ai-think-body"><span class="ai-placeholder">等待模型输出思考过程…</span></div>
      </details>
      <div class="ai-answer-status"><span class="ai-spinner" aria-hidden="true"></span><span class="ai-answer-status-text">正在生成元素…</span></div>
      <div class="ai-answer"></div>`;
    el.chatList.appendChild(article);
    scheduleScroll();
    return {
      article,
      think: article.querySelector('.ai-think'),
      thinkBody: article.querySelector('.ai-think-body'),
      thinkStatus: article.querySelector('.ai-think-status'),
      answerStatus: article.querySelector('.ai-answer-status'),
      answerStatusText: article.querySelector('.ai-answer-status-text'),
      answer: article.querySelector('.ai-answer'),
    };
  }

  function setThinkText(refs, text, status = '思考中…') {
    if (!refs) return;
    refs.thinkBody.textContent = text || '';
    refs.thinkBody.classList.toggle('is-empty', !String(text || '').trim());
    refs.thinkStatus.textContent = status;
    refs.thinkStatus.classList.toggle('is-live', status.includes('中'));
    scheduleScroll();
  }

  function setAnswerStatus(refs, text, mode = 'live') {
    if (!refs) return;
    refs.answerStatusText.textContent = text;
    refs.answerStatus.dataset.mode = mode;
    refs.answerStatus.classList.toggle('is-error', mode === 'error');
    refs.answerStatus.classList.toggle('is-done', mode === 'done');
    const spinner = refs.answerStatus.querySelector('.ai-spinner');
    if (spinner) spinner.hidden = mode !== 'live';
  }

  function usageMarkup(usage, demo = false) {
    const normalized = normalizeUsage(usage);
    if (!normalized) return '<div class="ai-usage is-missing">Token 用量：模型未返回</div>';
    return `
      <div class="ai-usage" title="输入 / 输出 / 命中缓存的 token 数">
        <span class="ai-usage-title">Token 用量${demo ? '（演示估算）' : ''}</span>
        <span class="ai-usage-item"><i>输入</i><b>${formatTokens(normalized.inputTokens)}</b></span>
        <span class="ai-usage-item"><i>输出</i><b>${formatTokens(normalized.outputTokens)}</b></span>
        <span class="ai-usage-item ai-usage-cache"><i>缓存命中</i><b>${formatTokens(normalized.cachedInputTokens)}</b></span>
      </div>`;
  }

  function appendError(refs, error, extra = {}) {
    setAnswerStatus(refs, extra.status || '生成失败', 'error');
    const box = document.createElement('div');
    box.className = 'ai-error-box';
    box.innerHTML = `<b>${esc(extra.title || '生成失败')}</b><p>${esc(error?.message || '未知错误')}</p>`;
    if (extra.raw) {
      const details = document.createElement('details');
      details.className = 'ai-raw';
      details.innerHTML = `<summary>查看模型原始输出</summary><pre></pre>`;
      details.querySelector('pre').textContent = String(extra.raw);
      box.appendChild(details);
    }
    if (extra.usage) {
      const usage = document.createElement('div');
      usage.innerHTML = usageMarkup(extra.usage, extra.demo);
      box.appendChild(usage.firstElementChild);
    }
    if (typeof extra.onRetry === 'function') {
      const actions = document.createElement('div');
      actions.className = 'ai-error-actions';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-secondary btn-sm';
      retry.textContent = '重新生成';
      retry.addEventListener('click', () => {
        if (busy) return;
        retry.disabled = true;
        extra.onRetry();
      });
      actions.appendChild(retry);
      box.appendChild(actions);
    }
    refs.answer.appendChild(box);
    scheduleScroll();
  }

  async function importGeneratedElement(artifacts, categoryPath, card, refs, form, options = {}) {
    const badge = card.querySelector('.ai-card-badge');
    const categoryEl = card.querySelector('.ai-card-category');
    const statusEl = card.querySelector('.ai-card-status');
    const overwriteElement = options.overwriteElement || null;
    try {
      badge.textContent = overwriteElement ? '正在覆盖…' : '正在加入…';
      badge.className = 'ai-card-badge is-pending';
      statusEl.textContent = overwriteElement
        ? `正在覆盖原元素（UID 保持不变：${shortHistoryUid(overwriteElement.uid)}）…`
        : '正在写入 JS / C++ 源码并加入元素库…';
      const sourceData = readPackageSources(artifacts.manifest);
      const reusePackageId = String(overwriteElement?.packageId || '');
      const packageId = /^[A-Za-z0-9_-]{4,64}$/.test(reusePackageId)
        ? reusePackageId
        : `pkg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const saved = await aiRequest('/api/elements/import', {
        method: 'POST',
        body: JSON.stringify({ packageId, files: sourceData.files }),
      });
      const result = importPackage(artifacts.manifest, categoryPath.join('/'), saved, { overwrite: Boolean(overwriteElement) });
      if (!result.imported.length && !result.updated.length) {
        throw new Error('元素已存在或未能写入元素库');
      }
      const updated = result.updated[0] || null;
      const element = updated || result.imported[0] || null;
      if (overwriteElement && updated) {
        badge.textContent = '已覆盖原元素';
        badge.className = 'ai-card-badge is-ok';
        statusEl.textContent = `已覆盖元素库中的原元素，UID 保持不变（${shortHistoryUid(element.uid)}），JS / C++ 源码已更新`;
        notify(`「${form.name}」已覆盖原元素（UID 不变）`, 'success');
      } else {
        badge.textContent = overwriteElement ? '已重新入库' : '已加入元素库';
        badge.className = 'ai-card-badge is-ok';
        statusEl.textContent = overwriteElement
          ? `原元素记录已不存在，已按原 UID 重新加入元素库（${shortHistoryUid(element.uid)}）`
          : `已自动加入元素库（JS ${sourceData.jsCount} / C++ ${sourceData.cppCount}）`;
        notify(`「${form.name}」已加入元素库：${categoryPath.join(' / ')}`, 'success');
      }
      categoryEl.innerHTML = `<span>元素库分类</span><b>${esc(categoryPath.join(' / '))}</b>`;
      if (typeof options.onImported === 'function') {
        try { options.onImported(result); } catch { /* ignore */ }
      }
      if (refs) scheduleScroll();
      return { element, result, overwritten: Boolean(updated) };
    } catch (error) {
      badge.textContent = overwriteElement ? '覆盖失败' : '加入失败';
      badge.className = 'ai-card-badge is-error';
      categoryEl.innerHTML = `<span>元素库分类</span><b>${esc(categoryPath.join(' / '))}</b>`;
      statusEl.textContent = `${overwriteElement ? '覆盖原元素失败' : '自动加入失败'}：${error?.message || '未知错误'}；${overwriteElement ? '原元素未被覆盖，可查看原始输出后重试' : '仍可下载 .CPE 后手动导入'}`;
      notify(`${overwriteElement ? '覆盖原元素失败' : '自动加入元素库失败'}：${error?.message || '未知错误'}`, 'error');
      return null;
    }
  }

  function addContinueConversationButton(card, historyId) {
    if (!card || !historyId) return;
    const actions = card.querySelector('.ai-card-actions');
    if (!actions || actions.querySelector('.ai-continue-btn')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-secondary btn-sm ai-continue-btn';
    button.textContent = '继续对话';
    button.title = '打开本地历史记录，继续修改并覆盖此元素';
    button.addEventListener('click', () => {
      if (busy) return;
      const record = historyRecords.find((item) => item.id === historyId);
      if (!record) {
        notify('本地历史记录不存在', 'error');
        return;
      }
      switchTab('history');
      selectHistory(historyId);
      setTimeout(() => {
        if (closed || el.followupForm.hidden) return;
        el.followupInput.focus({ preventScroll: false });
        el.chatList.scrollTop = el.chatList.scrollHeight;
      }, 0);
    });
    actions.insertBefore(button, actions.firstChild);
  }

  function buildResultCard({ ast, artifacts, form, usage, refs, saved = null, overwrite = false, onRegenerate = null }) {
    const demo = Boolean(form.demo);
    const savedMode = Boolean(saved);
    const savedElement = saved?.element || null;
    const hasSavedElement = Boolean(savedElement?.uid);
    const card = document.createElement('article');
    card.className = 'ai-result-card';
    let badgeText;
    let badgeClass;
    let statusText;
    if (savedMode) {
      badgeText = hasSavedElement ? '历史元素 · 已入库' : (saved.autoAdd ? '历史 · 未入库' : '历史 · 仅下载');
      badgeClass = hasSavedElement ? 'is-ok' : 'is-muted';
      const canRegenerate = typeof onRegenerate === 'function';
      statusText = hasSavedElement
        ? `历史生成 · 第 ${saved.revision || 1} 版 · 原元素 UID 保持不变${canRegenerate ? '；点「重新生成并覆盖」将更新原元素' : ''}`
        : (saved.autoAdd
          ? `第 ${saved.revision || 1} 版生成未成功加入元素库${canRegenerate ? '；重新生成会按原设置尝试入库' : ''}`
          : `第 ${saved.revision || 1} 版仅下载、未加入元素库${canRegenerate ? '；重新生成不会覆盖元素库中的元素' : ''}`);
    } else if (overwrite) {
      badgeText = '待覆盖原元素';
      badgeClass = 'is-pending';
      statusText = '准备覆盖原元素（UID 保持不变）…';
    } else {
      badgeText = form.autoAdd ? '待加入元素库' : '仅下载';
      badgeClass = form.autoAdd ? 'is-pending' : 'is-muted';
      statusText = form.autoAdd ? '准备加入元素库…' : '未自动加入元素库，可下载 .CPE 后手动导入。';
    }
    const categoryHtml = (savedMode ? (form.autoAdd || hasSavedElement) : form.autoAdd)
      ? `<div class="ai-card-category"><span>元素库分类</span><b>${esc(form.categoryPath.join(' / '))}</b></div>`
      : '<div class="ai-card-category"><span>元素库</span><b>未自动加入（下载后自行导入）</b></div>';
    card.innerHTML = `
      <div class="ai-card-preview"><canvas width="160" height="160" aria-label="元素预览"></canvas></div>
      <div class="ai-card-main">
        <div class="ai-card-head">
          <div class="ai-card-name">${esc(ast.name)}</div>
          <span class="ai-card-badge ${badgeClass}">${esc(badgeText)}</span>
        </div>
        <p class="ai-card-desc">${esc(ast.description || form.description)}</p>
        ${categoryHtml}
        <div class="ai-card-status">${esc(statusText)}</div>
        ${usageMarkup(usage, demo)}
        <div class="ai-card-actions">
          ${savedMode && onRegenerate ? `<button class="btn btn-primary btn-sm ai-regenerate-btn" type="button">${hasSavedElement ? '重新生成并覆盖' : '重新生成元素'}</button>` : ''}
          <button class="btn ${savedMode ? 'btn-secondary' : 'btn-primary'} btn-sm ai-download-btn" type="button">下载元素（.CPE）</button>
          <span class="ai-card-id" title="元素唯一 ID">${esc(artifacts.manifest.elements[0]?.uid || '')}</span>
        </div>
      </div>`;
    const canvas = card.querySelector('canvas');
    renderElementPreview(canvas, ast);
    const downloadBtn = card.querySelector('.ai-download-btn');
    downloadBtn.addEventListener('click', () => {
      const fileName = String(artifacts.fileName || `${ast.name}.CPE`).replace(/[\\/:*?"<>|]/g, '_');
      downloadBlob(new Blob([artifacts.zip], { type: 'application/zip' }), fileName);
      notify(`已下载 ${fileName}`, 'success');
    });
    if (savedMode && onRegenerate) {
      const regenerateBtn = card.querySelector('.ai-regenerate-btn');
      regenerateBtn.addEventListener('click', () => {
        if (busy) return;
        onRegenerate();
      });
    }
    refs.answer.appendChild(card);
    scheduleScroll();
    let importPromise = Promise.resolve(null);
    if (!savedMode && form.autoAdd) {
      importPromise = importGeneratedElement(artifacts, form.categoryPath, card, refs, form, {
        overwriteElement: form.overwriteElement || null,
      });
    }
    return { card, importPromise };
  }

  async function generate(options = {}) {
    const history = options.history || null;
    const followUpRaw = history && typeof options.instruction === 'string' ? options.instruction.trim() : '';
    if (busy || closed || preparing) return;
    if (followUpRaw.length > FOLLOWUP_MAX_LENGTH) {
      notify(`修改要求不能超过 ${FOLLOWUP_MAX_LENGTH} 个字符`, 'error');
      return;
    }
    preparing = true;
    try {
      await refreshTarget();
    } finally {
      preparing = false;
    }
    let form;
    try {
      form = history ? readHistoryRegenerationForm(history) : readForm();
    } catch (error) {
      notify(error?.message || '请检查表单', 'error');
      if (!history && /分类|名称|描述|提示词/.test(String(error?.message || ''))) {
        if (/提示词/.test(String(error?.message || ''))) switchTab('config');
      }
      return;
    }
    const action = resolveHistoryAction(history, followUpRaw);
    if (action.mode === 'modify' && !action.baseRawText.trim()) {
      notify('上一版元素 JSON 缺失，无法继续修改；请重新生成一个历史版本', 'error');
      return;
    }
    let refs;
    let reasoning = '';
    let text = '';
    const retryOptions = history ? (followUpRaw ? { history, instruction: followUpRaw } : { history }) : {};
    const retry = () => generate(retryOptions);
    try {
      if (history && action.mode === 'modify') {
        if (el.empty) el.empty.hidden = true;
        chatCount += 1;
        updateChatMeta();
        el.chatList.appendChild(buildFollowUpUserMessage(form, {
          instruction: action.instruction,
          kind: action.kind === 'retry' ? 'retry' : 'modify',
          version: action.version,
        }));
        scheduleScroll();
      } else {
        addUserMessage(form, { regenerate: Boolean(history) });
      }
      refs = addAssistantShell(form);
      setBusy(true);
      activeController = new AbortController();
      const { signal } = activeController;
      let streamResult;
      const onReasoning = (chunk) => {
        reasoning += chunk;
        setThinkText(refs, reasoning, '思考中…');
      };
      const onDelta = (chunk) => {
        text += chunk;
        setAnswerStatus(refs, `正在生成元素结构…（已输出 ${text.length} 字符）`, 'live');
        scheduleScroll();
      };

      setAnswerStatus(refs, '正在连接模型…', 'live');
      const targetPrompt = `当前目标：${form.target.moduleName}（${form.target.moduleChip}，${form.target.psramLabel}）· 显示分辨率 ${form.target.targetWidth}×${form.target.targetHeight} · ${form.target.qualityLabel}质量 · 元素设计画布 ${form.target.designWidth}×${form.target.designHeight}。`;
      const normalUserPrompt = `请为 CyberPrism 生成一个全息元素。\n${targetPrompt}\n元素名称：${form.name}\n用户描述：${form.description}\n质量要求：以全局提示词中的内置手工元素质量标杆与 V5 交付门槛为准，先在内部完成设计决策与自检，再输出；不要套用通用图标模板。\n请严格输出约定的 JSON 对象，不要输出 Markdown 或额外解释。`;
      let systemPromptToSend = form.systemPrompt;
      let userPromptToSend = normalUserPrompt;
      if (action.mode === 'modify') {
        const prompts = buildModificationPrompts({ form, targetPrompt, action });
        systemPromptToSend = prompts.systemPrompt;
        userPromptToSend = prompts.userPrompt;
      }
      if (form.demo) {
        if (action.mode === 'modify') {
          streamResult = await streamDemoModify({
            systemPrompt: systemPromptToSend,
            userPrompt: userPromptToSend,
            instruction: action.instruction,
            previousRawText: action.baseRawText,
            previousDesignSize: action.baseTarget?.designWidth || form.target.designWidth,
            name: form.name,
            description: form.description,
            target: form.target,
            signal,
            onReasoning,
            onDelta,
          });
        } else {
          streamResult = await streamDemo({
            systemPrompt: systemPromptToSend,
            userPrompt: `${targetPrompt}\n元素名称：${form.name}\n用户描述：${form.description}`,
            name: form.name,
            description: form.description,
            target: form.target,
            signal,
            onReasoning,
            onDelta,
          });
        }
      } else {
        streamResult = await streamModel({
          provider: form.provider,
          model: form.provider.model,
          apiFormat: form.provider.apiFormat,
          thinking: form.provider.thinking,
          systemPrompt: systemPromptToSend,
          userPrompt: userPromptToSend,
          temperature: form.general.temperature,
          maxTokens: form.general.maxTokens,
          name: form.name,
          description: form.description,
          signal,
          onReasoning,
          onDelta,
        });
      }
      if (closed) return;
      const finalReasoning = String(streamResult?.reasoning || reasoning || '');
      if (finalReasoning.trim()) {
        setThinkText(refs, finalReasoning, '思考完成');
      } else {
        setThinkText(refs, '该供应商/模型未返回思考过程。可在「模型与提示词」中开启思考模式。', '未返回');
      }
      const finalText = String(streamResult?.text || text || '');
      const usage = normalizeUsage(streamResult?.usage);
      const finishReason = String(streamResult?.finishReason || '');
      const truncated = finishReason === 'length' || finishReason === 'max_tokens';
      setAnswerStatus(refs, '正在解析元素结构并生成 JS / C++…', 'live');

      let ast;
      try {
        const rawSpec = parseAiElementText(finalText);
        ast = buildAiElementAst(rawSpec, {
          name: form.name,
          categoryPath: form.categoryPath,
          designWidth: form.target.designWidth,
          designHeight: form.target.designHeight,
          maxShapes: form.target.maxShapes,
          maxPoints: form.target.maxPoints,
        });
      } catch (error) {
        const parseError = truncated
          ? new Error(`模型在生成完整 JSON 之前达到了最大输出上限（finish_reason=${finishReason}）。请重试；或在「模型与提示词」中把最大输出 tokens 提高到 32768。已保留完整思考过程与原始输出供排查。`)
          : error;
        appendError(refs, parseError, {
          title: truncated ? '模型输出被截断' : (action.mode === 'modify' ? '修改结果解析失败' : '元素结构解析失败'),
          raw: finalText,
          usage,
          demo: form.demo,
          onRetry: retry,
        });
        setThinkText(refs, finalReasoning || '该供应商/模型未返回思考过程。', finalReasoning ? '思考完成' : '未返回');
        return;
      }

      const overwriteElement = form.overwriteElement || null;
      const artifactOptions = {
        hint: `AI 创意 · ${String(ast.description || form.description).slice(0, 34)}`,
        group: 'AI创意',
        generator: 'CyberPrism AI 创意',
        icon: '✦',
        summary: 'AI 创意 · {size}px',
      };
      if (overwriteElement?.uid) artifactOptions.uid = overwriteElement.uid;
      const artifacts = buildElementPackageFromAst(ast, form.name, form.categoryPath.join('/'), artifactOptions);
      setAnswerStatus(refs, overwriteElement
        ? (action.mode === 'modify' ? '修改已生成，正在覆盖原元素…' : '元素已生成，正在覆盖原元素…')
        : (action.mode === 'modify' ? '修改已生成' : '元素已生成'), 'done');
      const { card, importPromise } = buildResultCard({
        ast,
        artifacts,
        form,
        usage,
        refs,
        overwrite: Boolean(overwriteElement),
      });
      const importInfo = await importPromise;
      const elementRecord = importInfo?.element || null;
      const overwriteFailed = Boolean(overwriteElement) && !elementRecord;
      if (!closed) {
        if (importInfo?.overwritten) setAnswerStatus(refs, '已覆盖原元素', 'done');
        else if (elementRecord) setAnswerStatus(refs, '元素已生成并加入元素库', 'done');
        else if (form.autoAdd) setAnswerStatus(refs, '元素已生成，但入库失败', 'error');
      }
      if (!overwriteFailed) {
        const turn = createTurnRecord({
          action,
          form,
          version: action.version,
          reasoning: finalReasoning,
          rawText: finalText,
          usage,
          target: form.target,
        });
        const recordData = createHistoryRecord({ history, form, turn, element: elementRecord });
        const savedRecord = commitHistoryRecord(recordData);
        if (historyView && historyView.id === savedRecord.id) {
          historyView = savedRecord;
          if (action.followUp && el.followupInput) el.followupInput.value = '';
          updateHistoryBanner();
          updateChatMeta();
          updateFollowupUi();
        }
        saveDraft({ name: form.name, description: form.description, category: el.category.value });
        if (history && !closed && !form.autoAdd) {
          notify(action.followUp ? `「${form.name}」已继续修改` : `「${form.name}」已重新生成`, 'success');
        }
        if (!history && !closed) addContinueConversationButton(card, savedRecord.id);
      } else if (!closed) {
        historyView = historyRecords.find((item) => item.id === history?.id) || historyView;
        updateHistoryBanner();
        updateChatMeta();
        updateFollowupUi();
        notify('覆盖原元素失败，历史记录与原元素保持不变，可重试', 'error');
      }
    } catch (error) {
      if (closed) return;
      if (isAbortError(error)) {
        setAnswerStatus(refs, '已停止生成', 'error');
        return;
      }
      const usage = normalizeUsage(error?.usage);
      appendError(refs, error, {
        title: history
          ? (action.mode === 'modify' ? '继续修改失败（原元素未修改）' : '重新生成失败（原元素未修改）')
          : '生成失败',
        usage,
        demo: form.demo,
        status: '生成失败',
        onRetry: retry,
      });
      setThinkText(refs, reasoning || '未获得思考过程。', reasoning ? '已保留部分思考' : '未返回');
    } finally {
      if (!closed) {
        setBusy(false);
        activeController = null;
        scheduleScroll();
      }
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    try { activeController?.abort(); } catch { /* ignore */ }
    document.removeEventListener('keydown', onKeyDown);
    root.remove();
    try { lastFocused?.focus?.({ preventScroll: true }); } catch { /* ignore */ }
  }

  function onKeyDown(event) {
    if (event.key === 'Escape' && !closed) {
      if (!el.promptModal.hidden) {
        event.preventDefault();
        closePromptEditor();
        return;
      }
      event.preventDefault();
      close();
    }
  }

  /* ------------------------------ event wiring ------------------------------ */

  el.close.addEventListener('click', close);
  el.settingsJump.addEventListener('click', () => switchTab('config'));
  el.tabs.forEach((tab) => tab.addEventListener('click', () => switchTab(tab.dataset.aiTab)));

  el.providerSelect.addEventListener('change', () => {
    if (!config) return;
    config.active = el.providerSelect.value;
    renderProviderHint();
    renderConfigFields();
    persistActive(config.active);
  });

  el.autoAdd.addEventListener('change', () => {
    updateCategoryHint();
    if (el.autoAdd.checked) {
      syncCategoryPick();
      updateCategoryHint();
    }
  });
  el.categoryPick.addEventListener('change', () => {
    if (el.categoryPick.value === '__custom__') {
      el.category.focus();
    } else {
      el.category.value = el.categoryPick.value;
    }
    updateCategoryHint();
  });
  el.category.addEventListener('input', () => {
    syncCategoryPick();
    updateCategoryHint();
  });
  el.category.addEventListener('change', () => {
    syncCategoryPick();
    updateCategoryHint();
  });

  el.providerHint.addEventListener('click', (event) => {
    if (event.target.closest('[data-ai-jump-config]')) switchTab('config');
  });

  el.targetRefresh.addEventListener('click', async () => {
    if (targetLoading) return;
    el.targetRefresh.disabled = true;
    el.targetRefresh.textContent = '读取中…';
    try {
      const next = await refreshTarget({ refreshMeta: true });
      notify(next ? `已读取烧录目标：${next.moduleName} · ${next.targetWidth}×${next.targetHeight}` : '读取烧录目标失败', next ? 'success' : 'error');
    } finally {
      el.targetRefresh.disabled = false;
      el.targetRefresh.textContent = '刷新';
    }
  });

  el.generate.addEventListener('click', () => generate());
  el.clearChat.addEventListener('click', () => {
    if (busy) return;
    chatCount = 0;
    updateChatMeta();
    el.chatList.innerHTML = '';
    el.empty = null;
    const empty = document.createElement('div');
    empty.className = 'ai-empty';
    empty.innerHTML = '<div class="ai-empty-orb" aria-hidden="true"></div><b>对话已清空</b><p>继续填写元素名称和描述，开始下一次 AI 生成。</p>';
    el.chatList.appendChild(empty);
    el.empty = empty;
  });

  el.historyBack.addEventListener('click', () => {
    if (busy) return;
    exitHistoryView();
  });
  el.historyRegenerate.addEventListener('click', regenerateSelectedHistory);
  el.historySearch.addEventListener('input', () => {
    historyQuery = el.historySearch.value || '';
    renderHistoryList();
  });
  el.historyClearAll.addEventListener('click', () => {
    if (busy || !historyRecords.length) return;
    if (!window.confirm(`确定清空全部 ${historyRecords.length} 条本地对话历史？\n只删除浏览器里的对话记录，不会删除元素库中的元素。`)) return;
    clearHistoryRecords();
    historyRecords = [];
    historyQuery = '';
    el.historySearch.value = '';
    if (historyView) exitHistoryView();
    renderHistoryList();
    notify('已清空本地对话历史，元素库中的元素不受影响', 'success');
  });
  el.historyList.addEventListener('click', (event) => {
    const deleteBtn = event.target.closest('[data-history-del]');
    if (deleteBtn) {
      event.stopPropagation();
      if (busy) return;
      const id = deleteBtn.dataset.historyDel;
      const record = historyRecords.find((item) => item.id === id);
      if (!record) return;
      if (!window.confirm(`删除历史记录「${record.name}」？\n只删除这条本地对话记录，不会删除元素库中的元素。`)) return;
      historyRecords = deleteHistoryRecord(id);
      if (historyView?.id === id) exitHistoryView();
      renderHistoryList();
      notify('已删除本地历史记录（元素库未改动）', 'success');
      return;
    }
    const item = event.target.closest('[data-history-id]');
    if (item) selectHistory(item.dataset.historyId);
  });
  el.historyList.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const item = event.target.closest('[data-history-id]');
    if (!item || event.target.closest('[data-history-del]')) return;
    event.preventDefault();
    selectHistory(item.dataset.historyId);
  });
  el.followupForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitFollowUp();
  });
  el.followupInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submitFollowUp();
    }
  });

  el.cfgName.addEventListener('input', () => {
    const p = activeProvider();
    if (!p) return;
    p.name = el.cfgName.value;
    const label = `${p.name}${p.hasKey ? '' : ' · 未配置 Key'}`;
    [...el.providerSelect.options].forEach((opt) => {
      if (opt.value === p.id) opt.textContent = label;
    });
    el.cfgCurrent.textContent = p.name || '—';
  });
  el.cfgFormat.addEventListener('change', () => {
    const p = activeProvider();
    if (p) p.apiFormat = el.cfgFormat.value === 'anthropic' ? 'anthropic' : 'openai';
  });
  el.cfgThinking.addEventListener('change', () => {
    const p = activeProvider();
    if (p) p.thinking = el.cfgThinking.value || null;
  });
  el.cfgBaseUrl.addEventListener('input', () => {
    const p = activeProvider();
    if (p) p.baseUrl = el.cfgBaseUrl.value.trim();
  });
  el.cfgModel.addEventListener('input', () => {
    const p = activeProvider();
    if (!p) return;
    p.model = el.cfgModel.value.trim();
    if (p.model && !p.models.includes(p.model)) p.models = [p.model, ...p.models].slice(0, 16);
    el.cfgModelList.innerHTML = p.models.map((m) => `<option value="${esc(m)}"></option>`).join('');
  });
  el.cfgKey.addEventListener('input', () => {
    const p = activeProvider();
    if (!p) return;
    const value = el.cfgKey.value.trim();
    if (value) {
      pendingKeys.set(p.id, value);
      pendingClear.delete(p.id);
    } else {
      pendingKeys.delete(p.id);
    }
    refreshKeyHint();
  });
  el.cfgClearKey.addEventListener('click', () => {
    const p = activeProvider();
    if (!p) return;
    pendingClear.add(p.id);
    pendingKeys.delete(p.id);
    el.cfgKey.value = '';
    refreshKeyHint();
  });
  el.prompt.addEventListener('input', () => {
    if (config) config.systemPrompt = el.prompt.value;
    el.cfgStatus.textContent = '提示词有未保存的修改';
    if (!el.promptModal.hidden && el.promptFull.value !== el.prompt.value) el.promptFull.value = el.prompt.value;
    renderPromptPreview();
  });
  el.promptReset.addEventListener('click', () => {
    if (!config) return;
    config.systemPrompt = config.defaultSystemPrompt || '';
    el.prompt.value = config.systemPrompt;
    if (!el.promptModal.hidden) el.promptFull.value = config.systemPrompt;
    el.cfgStatus.textContent = '已恢复默认提示词（保存后生效）';
    renderPromptPreview();
  });

  function openPromptEditor() {
    if (!config) return;
    el.promptFull.value = el.prompt.value;
    el.promptModal.hidden = false;
    el.promptModalStatus.textContent = '可直接编辑模板；修改会实时同步回配置表单。';
    setTimeout(() => {
      if (!closed) {
        el.promptFull.focus({ preventScroll: true });
        el.promptFull.setSelectionRange(el.promptFull.value.length, el.promptFull.value.length);
      }
    }, 0);
  }

  function closePromptEditor({ focus = true } = {}) {
    if (el.promptModal.hidden) return;
    el.promptModal.hidden = true;
    if (focus && !closed) el.promptExpand?.focus({ preventScroll: true });
  }

  el.promptExpand.addEventListener('click', openPromptEditor);
  el.promptModalClose.addEventListener('click', () => closePromptEditor());
  el.promptModalApply.addEventListener('click', () => closePromptEditor());
  el.promptModal.addEventListener('click', (event) => {
    if (event.target === el.promptModal) closePromptEditor();
  });
  el.promptFull.addEventListener('input', () => {
    el.prompt.value = el.promptFull.value;
    if (config) config.systemPrompt = el.promptFull.value;
    el.cfgStatus.textContent = '提示词有未保存的修改';
    el.promptModalStatus.textContent = '已同步到模板，保存模型配置后生效。';
    renderPromptPreview();
  });
  el.promptModalReset.addEventListener('click', () => {
    if (!config) return;
    const value = config.defaultSystemPrompt || '';
    config.systemPrompt = value;
    el.prompt.value = value;
    el.promptFull.value = value;
    el.cfgStatus.textContent = '已恢复默认提示词（保存后生效）';
    el.promptModalStatus.textContent = '已恢复默认模板；保存模型配置后生效。';
    renderPromptPreview();
  });
  el.cfgTemp.addEventListener('input', () => {
    if (config) config.general.temperature = Number(el.cfgTemp.value) || 0;
  });
  el.cfgMaxTokens.addEventListener('input', () => {
    if (config) config.general.maxTokens = Number(el.cfgMaxTokens.value) || 0;
  });

  el.cfgAddProvider.addEventListener('click', () => {
    if (!config) return;
    const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const provider = {
      id,
      name: '新供应商',
      baseUrl: 'https://api.openai.com/v1',
      apiFormat: 'openai',
      thinking: null,
      models: ['gpt-4o-mini'],
      model: 'gpt-4o-mini',
      preset: false,
      hasKey: false,
    };
    config.providers.push(provider);
    config.active = id;
    renderProviderSelect();
    renderProviderHint();
    renderConfigFields();
    renderCategoryOptions();
    switchTab('config');
    el.cfgName.focus();
    el.cfgName.select?.();
    el.cfgStatus.textContent = '已添加供应商草稿，填写完成后点击保存。';
  });

  el.cfgDeleteProvider.addEventListener('click', () => {
    if (!config) return;
    const p = activeProvider();
    if (!p || p.preset || p.id === 'preset-deepseek') return;
    if (!window.confirm(`确定删除供应商「${p.name || p.id}」？保存配置后生效。`)) return;
    config.providers = config.providers.filter((item) => item.id !== p.id);
    savedProviderIds.delete(p.id);
    pendingKeys.delete(p.id);
    pendingClear.delete(p.id);
    config.active = config.providers.some((item) => item.id === 'preset-deepseek')
      ? 'preset-deepseek'
      : (config.providers[0]?.id || 'demo');
    renderProviderSelect();
    renderProviderHint();
    renderConfigFields();
    el.cfgStatus.textContent = '供应商已从草稿移除，保存后生效。';
  });

  el.saveConfig.addEventListener('click', async () => {
    if (!config) return;
    el.saveConfig.disabled = true;
    el.cfgStatus.textContent = '正在保存…';
    try {
      for (const p of config.providers) validateProvider(p);
      if (!String(el.prompt.value || '').trim()) throw new Error('全局提示词不能为空');
      const general = readGeneral();
      const providers = config.providers.map((p) => {
        const model = String(p.model || '').trim();
        return {
          id: p.id,
          name: String(p.name || '').trim(),
          baseUrl: String(p.baseUrl || '').trim().replace(/\/+$/, ''),
          apiFormat: p.apiFormat === 'anthropic' ? 'anthropic' : 'openai',
          thinking: p.thinking === 'enabled' || p.thinking === 'disabled' ? p.thinking : null,
          models: [...new Set([model, ...(p.models || [])].filter(Boolean))].slice(0, 16),
          model,
          preset: Boolean(p.preset),
        };
      });
      let active = config.active;
      if (active !== 'demo' && !providers.some((p) => p.id === active)) active = providers[0]?.id || 'demo';
      const keys = {};
      pendingKeys.forEach((key, id) => {
        if (key && providers.some((p) => p.id === id)) keys[id] = key;
      });
      const data = await aiRequest('/api/ai/config', {
        method: 'PUT',
        body: JSON.stringify({
          providers,
          active,
          general,
          systemPrompt: el.prompt.value,
          keys,
          clearKeys: [...pendingClear],
        }),
      });
      applyConfigResponse(data);
      el.cfgStatus.textContent = '模型配置已保存';
      notify('模型配置已保存', 'success');
    } catch (error) {
      el.cfgStatus.textContent = error?.message || '保存失败';
      notify(error?.message || '保存模型配置失败', 'error');
    } finally {
      el.saveConfig.disabled = false;
    }
  });

  renderCategoryOptions();
  renderVarList();
  renderHistoryList();
  updateHistoryCount();
  renderTargetUi();
  el.autoAdd.checked = true;
  updateCategoryHint();
  const draft = readDraft();
  if (draft && draft.name) {
    // 只在用户主动打开时恢复上次的描述草稿，名称可继续修改。
    el.name.value = draft.name;
    el.description.value = draft.description || '';
    if (draft.category) el.category.value = draft.category;
    syncCategoryPick();
    updateCategoryHint();
  }
  el.providerSelect.innerHTML = '<option value="demo">演示模式（无需 Key）</option>';
  el.providerHint.innerHTML = '<span class="ai-info">正在读取模型配置…</span>';
  updateChatMeta();
  document.addEventListener('keydown', onKeyDown);
  refreshTarget();
  loadConfig();
  setTimeout(() => {
    if (!closed) {
      el.name.focus({ preventScroll: true });
      el.name.select?.();
    }
  }, 0);
  return { close, root };
}
