/**
 * 我的手绘元素 — 由 CyberPrism 元素工坊生成的手绘元素
 * 纯 Canvas2D，无第三方依赖。
 */
export const meta = {
  "kind": 990,
  "style": 0,
  "species": 0,
  "id": "element-d5424e86",
  "uid": "CP_2823462654e05c6b9f08062022c67f24_EFVIUII59U3ZJBk2",
  "label": "我的手绘元素",
  "group": "手绘",
  "hint": "元素工坊手绘元素"
};

const AST = {
  "format": "CyberPrism DIY Element",
  "version": 1,
  "width": 320,
  "height": 320,
  "name": "我的手绘元素",
  "categoryPath": [
    "共创",
    "手绘"
  ],
  "motion": {
    "type": "float",
    "amplitude": 5,
    "speed": 1
  },
  "timeline": {
    "enabled": true,
    "duration": 4,
    "loop": true,
    "keyframes": [
      {
        "t": 0,
        "x": 5,
        "y": 3,
        "scale": 1,
        "rotate": 0,
        "opacity": 1,
        "easing": "linear"
      },
      {
        "t": 1,
        "x": 10,
        "y": -6,
        "scale": 0.8,
        "rotate": -2,
        "opacity": 1,
        "easing": "inout"
      }
    ]
  },
  "rasterStatic": false,
  "layers": [
    {
      "type": "path",
      "points": [
        [
          92,
          106
        ],
        [
          78,
          116
        ],
        [
          76,
          125
        ],
        [
          80,
          133
        ],
        [
          93,
          137
        ],
        [
          117,
          135
        ],
        [
          122,
          125
        ],
        [
          120,
          113
        ],
        [
          113,
          107
        ],
        [
          95,
          106
        ]
      ],
      "closed": false,
      "stroke": "#26F7FF",
      "fill": "",
      "width": 2.5,
      "opacity": 1
    },
    {
      "type": "path",
      "points": [
        [
          126,
          123
        ],
        [
          132,
          115
        ],
        [
          149,
          114
        ],
        [
          183,
          124
        ],
        [
          186,
          131
        ],
        [
          185,
          135
        ],
        [
          178,
          140
        ],
        [
          167,
          143
        ],
        [
          156,
          143
        ],
        [
          130,
          134
        ],
        [
          126,
          130
        ],
        [
          126,
          127
        ]
      ],
      "closed": false,
      "stroke": "#FF5024",
      "fill": "",
      "width": 2.5,
      "opacity": 1
    },
    {
      "type": "path",
      "points": [
        [
          182,
          140
        ],
        [
          198,
          153
        ]
      ],
      "closed": false,
      "stroke": "#0040FF",
      "fill": "",
      "width": 2.5,
      "opacity": 1
    },
    {
      "type": "path",
      "points": [
        [
          193,
          140
        ],
        [
          214,
          130
        ]
      ],
      "closed": false,
      "stroke": "#0040FF",
      "fill": "",
      "width": 2.5,
      "opacity": 1
    }
  ]
};

function drawPath(ctx, layer, alpha) {
  const points = layer.points || [];
  if (points.length < 2) return;
  const stroke = layer.stroke ? layer.stroke : null;
  const fill = layer.fill ? layer.fill : null;
  ctx.save();
  ctx.globalAlpha = Number(layer.opacity ?? 1) * alpha;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  if (layer.closed) ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Number(layer.width) || 1; ctx.stroke(); }
  ctx.restore();
}

function easeT(t, mode) {
  t = Math.max(0, Math.min(1, t));
  if (mode === 'in') return t * t;
  if (mode === 'out') return t * (2 - t);
  if (mode === 'inout') return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
  return t;
}

function timelineAt(time) {
  const tl = AST.timeline;
  const neutral = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };
  if (!tl || !tl.enabled) return neutral;
  const frames = Array.isArray(tl.keyframes) ? tl.keyframes : [];
  if (frames.length < 2) return neutral;
  const duration = Math.max(0.2, Number(tl.duration) || 4);
  const cycle = tl.loop === false ? Math.min(time, duration) : ((time % duration) + duration) % duration;
  const u = Math.max(0, Math.min(1, cycle / duration));
  let index = 0;
  for (let i = 1; i < frames.length; i += 1) {
    if (u >= (Number(frames[i].t) || 0)) index = i;
  }
  const from = frames[index];
  const to = frames[Math.min(frames.length - 1, index + 1)];
  const t0 = Math.max(0, Math.min(1, Number(from.t) || 0));
  const t1 = Math.max(0, Math.min(1, Number(to.t) || 0));
  const raw = t1 > t0 ? (u - t0) / (t1 - t0) : 0;
  const f = easeT(raw, to.easing || 'linear');
  const lerp = (a, b) => a + (b - a) * f;
  return {
    x: lerp(Number(from.x) || 0, Number(to.x) || 0),
    y: lerp(Number(from.y) || 0, Number(to.y) || 0),
    scale: lerp(Number(from.scale) || 1, Number(to.scale) || 1),
    rotate: lerp(Number(from.rotate) || 0, Number(to.rotate) || 0),
    opacity: Math.max(0, Math.min(1, lerp(Number(from.opacity) ?? 1, Number(to.opacity) ?? 1))),
  };
}

export function draw(ctx, options = {}) {
  const x = Number(options.x ?? 160);
  const y = Number(options.y ?? 160);
  const size = Math.max(10, Number(options.size) || 44);
  const speed = Math.max(0.05, Number(options.speed) || 1);
  const phase = Number(options.phase) || 0;
  const tt = Number(options.tt) || 0;
  const alpha = Math.max(0, Math.min(1, Number(options.alpha ?? 1)));
  const motion = AST.motion || { type: 'none', amplitude: 0, speed: 1 };
  const time = tt * speed + phase;
  const amp = Number(motion.amplitude) || 0;
  let ox = 0, oy = 0, pulse = 1, rot = 0;
  if (motion.type === 'float') oy = Math.sin(time) * amp;
  else if (motion.type === 'bob') { ox = Math.sin(time) * amp; oy = Math.cos(time * 0.7) * amp * 0.6; }
  else if (motion.type === 'pulse') pulse = 1 + Math.sin(time) * amp / 100;
  else if (motion.type === 'rotate') rot = Math.sin(time) * amp * Math.PI / 180;
  const tl = timelineAt(time);
  const scale = size / 44;
  ctx.save();
  ctx.translate(x + ox * scale + tl.x, y + oy * scale + tl.y);
  ctx.scale(scale * pulse * tl.scale, scale * pulse * tl.scale);
  ctx.translate(160, 160);
  const totalRot = rot + tl.rotate * Math.PI / 180;
  if (totalRot) ctx.rotate(totalRot);
  ctx.translate(-160, -160);
  for (const layer of AST.layers || []) drawPath(ctx, layer, alpha * tl.opacity);
  ctx.restore();
}

/* __CYBERPRISM_RUNTIME_BEGIN__ */
export const CYBERPRISM_RUNTIME = {"version":1,"dynamic":true,"jsEntry":"draw","cppEntry":"elStudio779f5788","cppArgs":[{"builtin":"x"},{"builtin":"y"},{"param":"size","cast":"int"},{"builtin":"tt"},{"param":"speed","cast":"float"},{"builtin":"phase"}],"display":{"icon":"✎","accent":"#26F7FF","summary":"手绘 · {size}px"},"params":[{"key":"size","label":"大小","type":"number","min":10,"max":160,"step":1,"default":44,"ui":{"control":"slider","width":"full","unit":"px"}},{"key":"speed","label":"动画速度","type":"number","min":0.1,"max":3,"step":0.1,"default":1,"ui":{"control":"slider","width":"full","unit":"x"}}]};
/* __CYBERPRISM_RUNTIME_END__ */
