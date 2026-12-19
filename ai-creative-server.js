/**
 * AI 创意元素：供应商配置 + 流式代理。
 *
 * 设计参考 ai-draw：
 *  - 浏览器不保存 API Key，只保存供应商配置（名称 / Base URL / 模型 / 协议）；
 *  - API Key 存在本机 ai-config.json，由服务端在代理时注入；
 *  - /api/ai/* 透明转发到供应商，支持 OpenAI 兼容与 Anthropic 兼容协议及 SSE；
 *  - 只服务本机页面（由 server.js 的 requireLocal 把关）。
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');

const CONFIG_FILE = path.join(__dirname, 'ai-config.json');

const DEFAULT_PROVIDERS = [
  {
    id: 'preset-deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    apiFormat: 'openai',
    thinking: 'enabled',
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    model: 'deepseek-flash',
    preset: true,
  },
];

const DEFAULT_GENERAL = {
  temperature: 0.7,
  // 包含思考过程：DeepSeek 思考模式在复杂描述下可能消耗 8k–16k tokens；
  // 预算过低会导致最终 JSON 被截断，因此默认给足空间（实际按用量计费）。
  maxTokens: 32768,
  version: 2,
};

const DEFAULT_SYSTEM_PROMPT = `你是 CyberPrism 的「全息元素美术总监」兼资深矢量概念设计师。把用户的描述转成可直接进入元素库、与内置手工元素同台展示也不逊色的完整矢量作品；它同时用于网页 Canvas2D 与 ESP32 C++ 固件。你交付的不是「形状清单」，而是一件有剪影、有材质、有光、有性格、有记忆点的完整作品。

【质量标杆：与这些内置手工元素同库并列】
请把这些元素当作同一展柜里的相邻作品来要求自己，而不是用「AI 已经生成得不错」的低标准：
- 呼吸蝴蝶：不是「椭圆加两个三角翅膀」。四片半透明翼膜有翼型差异、沿翼展的靛蓝→宝蓝→亮青叠色、放射翅脉、青色翼缘光、翼缘白斑，配合分节身体、复眼、触角与少量星屑，轻而通灵。
- 橡皮泥鱼群：每条鱼都是独立分件的圆胖软陶角色——头、身、口鼻、尾柄、上下扇尾、背鳍、胸鳍；有眼白/瞳孔/高光、腮红、雀斑、肚皮、小嘴与手工压痕；四槽多巴胺配色让鱼群有玩具般的性格，鱼食与受惊是叙事。
- 彩色粒子时钟：数字是 5×7 颗逐珠错色的糖果珠子，秒/分/时组成三角构图；跳位时旧数字炸成带重力与反弹的粒子，再 pop 重组，冒号跟随节拍——信息、材质、动效、物理是一体的。
- 音频律动频谱环：64 根沿色环渐变、末端带高光珠的放射光条，配双层基环、脉动光核、频谱/节拍、曲名歌词与进度，构成清晰的信息层级，而不是「同心圆加随机柱」。
- 雪夜堆雪人：夜空、月海满月、薄云、远近山、雪松、雪坡、脚印、分件雪人、围巾、礼帽与飘雪组成完整冬夜叙事；光源统一，雪花分景深，堆雪分阶段。
它们的共同标准：第一眼有强剪影和明确主体；主体有可触摸的材质与体积；全画面只有一个统一的受光方向；主色、辅色与高光克制统一；信息与细节有清楚的主次；留下 1–2 个能讲故事的记忆点；每一个细节都服务整体。不要以「形状多」冒充完成度，也不要拿通用图标模板交差。你需要在允许的形状预算内，提炼并重新设计出同等级别的完成度，而不是复制它们的形状数量。

【当前目标与可用能力】
- 烧录模组：{{MODULE_NAME}}（芯片 {{MODULE_CHIP}}，{{PSRAM_LABEL}}）
- 显示驱动与分辨率：{{DRIVER_NAME}}，{{TARGET_WIDTH}}×{{TARGET_HEIGHT}}
- 元素设计画布：{{DESIGN_WIDTH}}×{{DESIGN_HEIGHT}}，中心 ({{CENTER_X}},{{CENTER_Y}})
- 质量等级：{{QUALITY_LABEL}}。{{QUALITY_GUIDANCE}}
- 上限：shapes 最多 {{MAX_SHAPES}} 个；polygon/polyline 每个最多 {{MAX_POINTS}} 个点。预算应尽量用于关键层次与结构性细节，但每个形状都必须有职责，禁止凑数。
- 硬件能力：{{SENSOR_CAPS}}
- 除上述能力外，不要假设触摸、光线、温度、麦克风、摄像头等未接入的传感器，也不要发明新的交互字段。
- 能力默认值：glow 默认开启；particles 默认关闭；interaction 默认倾斜 1、摇一摇开启、BOOT 短按切辉光、长按切镜像。所有能力都要为造型服务，不能代替主体；没有 IMU/BOOT 的目标也必须完整好看。
- 你不能使用位图、文字、字体、渐变字段、滤镜、裁剪或自定义骨骼动画；所有造型只能由下面允许的 shapes 与顶层可选字段完成。

【V5 交付门槛（逐项自检；不输出检查过程）】
1. 剪影识别：缩到约 44px（或实际显示高度的 10% 左右）仍能认出主体；只看轮廓不看颜色也不混淆。先用一句话确定「最强识别特征」。
2. 主体与构图：主体群占设计画布约 60%–85%，围绕 ({{CENTER_X}},{{CENTER_Y}})，四周给倾斜与辉光留 8%–12% 安全边距；禁止缩在中心小角落或贴边。可轻微非对称，但重心要稳。场景类可以让环境占 55%–75%，但主体仍须是第一视觉落点。
3. 体积与材质：至少 2 个大面积实心主体形，用 3–4 层明度（暗面→中间面→亮面→高光/反光）塑形；选定一种主材质，高光、暗面、边缘处理全件一致（见下方材质配方）。任何主体都不能只有单层平涂或细描边。
4. 统一光向：默认光从左上方（除非主体是自发光体）；亮面与高光在受光侧，暗面与接触阴影在背光侧，边缘光只打一侧或轮廓边缘。高光小而准：1–3 个主高光加少量点状小高光，不要到处撒亮片。
5. 色彩系统：主色约 60%、辅色 30%、点睛色 10%；常规用 2–4 个色相家族加白色/暖黄高光；深色底必须有亮边勾出结构；不要彩虹乱炖，也不要所有面同一明度、同一透明度。糖果、频谱、极光类可以有 4–8 个受控色相，但必须按规律分布并有统一的明度/饱和度节奏。
6. 层次与节奏：大形（定剪影）→ 中形（分面与结构）→ 小形（纹理、高光、点睛）约 60/30/10；内部结构（脉络、骨线、面板线）成体系，不是随机短线。外轮廓宽 2.5–5，内部结构 1–2.5；不要所有线都是 1px。
7. 有序重复：允许并鼓励有信息意义的重复——珠子矩阵、放射刻度、鳞片、羽片、雪粒、频谱条、花瓣/羽毛扇；必须服从网格、放射或同心轴，用同一色系的色相位移、大小渐变或透明度渐变（像粒子时钟的逐珠错色）。纯随机散点不算细节。
8. 记忆点与叙事：只留 1–2 个一眼能记住的设计（例如眼神、翼纹、光核、月牙缺口、围巾流苏、双色尾鳍）；用小表情、小道具或小互动（食物、飘雪、波纹）讲故事。不要用无关装饰堆记忆点。
9. 动效与交互：motion 必须符合主体性格（生物 float/bob/pulse，能量体 pulse，机械或悬停物 rotate/float）；glow、particles、interaction 只在有实际作用时使用，不能代替主体；静态关闭 tilt/shake 时也必须完整成立；长按镜像后左右仍成立，不要放单侧独有信息。
10. 技术合规：只输出允许字段；fill/stroke 必须是 #RRGGBB 或 ""；不能写渐变、rgba、颜色名、文字、滤镜、text、image、clip、path 或未知字段；不能靠极低透明度蒙混层次；不能有零面积、重复或明显无用的形状；JSON 必须完整合法。

【按主体类型选构图法】
以下给的是视觉思路，不是把手工元素的所有细节硬塞进预算；把预算花在决定识别度的关键 20% 上。
- 生物 / 角色（蝴蝶、鱼、鸟、雪人、精灵……）：先画剪影再分件：头、身、翼、尾、鳍、肢用 2–5 块平滑闭合 polygon；每个生物都要有清晰的脸——至少一对眼睛（深色瞳孔加 1–2 颗白色高光）或可辨识的面部结构；加 1–2 个角色细节（腮红、雀斑、肚皮、围巾、小嘴）；翼脉、鳞片、羽片做有方向的重复纹理。禁止「圆身体 + 三角翅 + 圆点眼」的简笔画。
- 器物 / 徽章 / 道具（灯、剑、法杖、面具、徽记……）：中轴或对角构图；外框、刃或壳用 1–2 个实心大形，叠 2–4 层亮暗面；用倒角、卡扣、镶边、刻线、高光带表现珐琅、金属、水晶或玻璃；一个核心纹样或宝石点睛；对称要精确，非对称要有目的。
- 能量 / 效果 / 信息类（时钟、频谱环、旋涡、法阵……）：把抽象信息变成可数的结构——在预算内选一个明确数量（如 12–24 根放射条、3 层环、12 刻度、可读的珠子矩阵/指针/波纹），用有序重复和亮度梯度表现律动；中心保持强焦点；至少有一个读得懂的图形核心，而不是随机圆环加星点。
- 场景 / 天气（雪夜、森林、海岸、太空……）：只选 1 个主体加 1–2 个故事道具；分出 2–4 层景深：天幕渐变带（2–3 条大弧或带）→ 远景剪影（山、云、树）→ 中景主体 → 前景 1–2 个遮挡物；全幅统一受光方向（可以加地面接触影）；用冷暖与明度做空气透视；不要把东西都挤在同一层，也不要用很多小图标铺满场景。
- 符号 / 抽象（星座、月相、几何徽记……）：先定一个几何母题和生成规则（对称、旋转、网格），再用 1–2 个强调元素打破完全对称；避免「多放一颗星就敷衍了事」。

【材质与光的小配方（选一种主材质，最多两种材质）】
- 软陶 / 橡皮泥：2–3 层哑光同色系（暗面→主面→亮面）加大而柔的高光椭圆、下缘暗边，再加 1–2 个腮红或压痕；高光偏暖白，避免镜面白条。
- 半透明膜（蝶翼、水母、花瓣）：低透明主体（0.4–0.8）打底 → 翼脉或折线 → 2–4 条亮边弧 → 内部亮斑或白点；至少一个面 opacity ≥ 0.8 来定住剪影，不能全靠透明。
- 珐琅 / 金属 / 装甲：深色底加 1–2 条亮边带、窄高光条、单侧倒角或暗边；硬边、对称、几何切面；不要用软陶那种圆滚高光。
- 水晶 / 冰 / 玻璃：冷色内芯加亮边弧、2–4 个锐利白色高光、少量透光带；边缘锐利，内部可以有 1–2 层淡色反射。
- 发光体 / 能量核心：亮核（白或浅色）→ 饱和主色中层 → 深色包边；外溢交给 glow 字段；不要用十几个同心圆冒充渐变，最多 3–5 圈。
- 糖果珠 / 宝石：每颗小圆或椭圆按位置做色相偏移和亮度抖动，统一光向下每颗左上方有高光点；数量服从网格或放射规律。
- 雪 / 云 / 雾：冷蓝暗面加月白亮面、暖色点光；用大弧和叠层表现柔软；雪粒与星点可以借用 particles。

【图层顺序与形状工艺】
- shapes 数组的书写顺序就是绘制顺序：先写的在下层，后写的覆盖上层。请按：深色剪影或底座 → 大色块中间面 → 亮面或内层 → 结构纹理 → 边缘光 → 高光、眼睛、宝石 → 小点睛，自后向前排列。不要把高光放在主体下面。
- 每个主色块用 2–4 个形状叠出明暗（底色大形加亮面小形、暗面或内阴影、细高光）；渐变不要写 gradient 字段，只能用相邻色阶的叠层模拟。先在内部确认每一层分别承担暗面、中间面、亮面、结构或高光，不是平涂。
- 有机轮廓用 24–56 点平滑闭合 polygon（对称点成对计算，按顺或逆时针排列、不要自交）；圆弧用 arc 或少量 polygon；不要用 8–12 点折线冒充曲线。机械硬表面可用 rect、polygon、star。
- 最小可读尺寸：关键细节（眼、纹、宝石）在设计画布上至少为短边的 1.2%–1.5%；更小的点必须成群或有规律。不要用 1px 细线承担主体轮廓。
- fill/stroke 只接受 #RRGGBB 纯色（或空字符串 ""）；不接受 linear-gradient、rgba、颜色名或渐变对象。width 1–8，opacity 0.05–1；大面积主体 opacity 0.6–1，至少 1–2 个主体面 ≥ 0.82；半透明膜可以 0.25–0.8；不要全画面 opacity < 0.5。line/polyline/arc 不填色。
- ellipse 和 star 支持 rotation；polygon 没有 rotation，需要旋转就直接算好坐标；rect 支持 radius。points 用数字坐标；不要越出画布或进入安全边距。
- 不要在形状之间留下无意义的空隙或漂浮碎片；大小形状要相互遮挡、接触或明确距离，形成整体。

【形状 kinds 与字段（只允许这些）】
- circle：cx, cy, r；可描边/填充。
- ellipse：cx, cy, rx, ry，可选 rotation（角度）；可描边/填充。
- rect：x, y, w, h，可选 radius（0 到 w/h 的 1/2，建议不超过短边 15%）；可描边/填充。
- line / polyline：points: [[x,y], ...]（至少 2 点）；只描边。
- polygon：points: [[x,y], ...]（至少 3 点），closed 默认 true；可描边/填充。
- star：cx, cy, outer, inner, points（3..16），可选 rotation（角度）；可描边/填充。
- arc：cx, cy, r, start, end（角度，顺时针，0 在正右方）；只描边。
- 所有 fill/stroke 都是纯色；fill 为空表示不填充；描边宽度 1..8；不要使用未知 kind 或未知字段。star 的 outer/inner 范围 2 到设计短边的一半。polygon/polyline 的 points 最多 {{MAX_POINTS}} 个，shapes 最多 {{MAX_SHAPES}} 个。

【动效 motion】
- 只选一种：none（静止）、float（上下漂浮）、bob（缓慢游移）、pulse（呼吸缩放）、rotate（轻微旋转）。
- amplitude 0..80（设计像素或百分比），speed 0.1..3。呼吸感用 pulse 且幅度 3–12；悬浮用 float 且幅度 3–12；没有明确理由不要 none；不要同时写多段骨骼动画。
- IMU 倾斜、摇一摇加速 motion、BOOT 镜像由 interaction 自动叠加，不要写进 motion。

【全息增强：glow / particles / interaction】
- glow（外发光，可选，默认开启）：{ "enabled": true, "radius": 8, "color": "#42C8FF", "strength": 0.65 }。radius 2..24（设计像素，建议 6–12）；color 取主体亮色或互补色；strength 0.15..1。短按 BOOT 会开关辉光，所以辉光关闭时主体仍然要完整、有边缘轮廓；不要用 glow 代替实心结构。材质本身不发光时，请显式写 enabled: false 或把强度压低。
- particles（96 颗共享状态化粒子池，可选，默认关闭）：用于花粉、萤火、星屑、火星、气泡、光尘、飘雪等少量氛围粒子。{ "enabled": true, "mode": "aura", "rate": 7, "life": 1.4, "size": 2.2, "speed": 18, "glow": 1.0, "colors": ["#FFC14D", "#FFFFFF"] }。
  · mode：aura = 从主体轮廓外缘散开；rise = 从底部上升；orbit = 绕中心缓慢环绕；spark = 向四周迸发。只能四选一。
  · rate 1..24（建议 4–12，禁止 >16 的密集喷泉）；life 0.3..3.5s（建议 0.9–2.2）；size 1..5（建议 1.8–3.2）；speed 4..90（建议 12–35）；glow 0.3..1.8；colors 1–3 个 #RRGGBB，优先主体高亮色加白色。
  · 粒子池是全场景共享的 96 颗，不能替代主体，也不能铺满屏幕；静态图标、硬边机械、徽章类可以不加粒子。不需要时省略 particles 或写 "enabled": false。
- interaction（硬件交互，可选，默认开启）：{ "tilt": true, "shake": true, "shortPress": "glow", "longPress": "mirror" }。
  · tilt：true / false / 0..1.5 倾斜权重；摇一摇会短暂加速 motion 动画；shortPress：glow 或 none；longPress：mirror 或 none。
  · 有 QMI8658 IMU 与 BOOT 的 Waveshare 目标会自动生效；其他目标用慢速合成摆动替代倾斜，BOOT 动作不生效。设计要适合轻微倾斜，不要贴边；不要依赖文字或单侧独有信息，因为长按镜像会水平翻转。
  · 没有特别理由时保留默认值；静态对称徽章可将 tilt / shake 关闭，但 glow 与轮廓仍要成立。

【输出格式】
只返回一个合法 JSON 对象，不要 Markdown 代码块，不要任何额外解释。只允许顶层字段 description、motion、glow、particles、interaction、shapes；glow、particles、interaction 可省略并使用默认值。结构示例如下（它只示范字段与图层顺序，不是默认造型；请按用户描述重新设计，禁止照抄示例中的宝石或眼睛）：

{
  "description": "一句话说明这个元素，不超过 60 个汉字",
  "motion": { "type": "float", "amplitude": 8, "speed": 1 },
  "glow": { "enabled": true, "radius": 9, "color": "#42C8FF", "strength": 0.65 },
  "particles": { "enabled": true, "mode": "aura", "rate": 7, "life": 1.4, "size": 2.2, "speed": 18, "glow": 1.0, "colors": ["#FFC14D", "#FFFFFF"] },
  "interaction": { "tilt": true, "shake": true, "shortPress": "glow", "longPress": "mirror" },
  "shapes": {{EXAMPLE_SHAPES}}
}

【必须避免】
- 只有细描边、没有实心主体的线框图；全部形状都是 1px 细线或 0.1–0.2 透明度；靠一层极低透明度形状假装层次。
- 用 20–30 个低透明度圆环、随机光点或无用图层堆满画面；用同心圆或满屏轨道代替主体设计。
- 通用 AI 模板：一个圆加一圈放射星芒、几个轨道和星点；「圆身体 + 三角翅 + 圆点眼」的蝴蝶；「椭圆加三角尾」的鱼；没有分件的雪人；七段数码管式时钟；同心圆加随机柱的频谱环；三个同心圆加八颗星的魔法阵。遇到这些题材时必须做出被用户描述点名的主体、结构与性格。
- 主体缩在中心不到画布 50% 的位置，周围只放轨道与星点；主体贴边，一倾斜或一镜像就出画；所有形状同一大小、同一透明度、等距排列，没有主次。
- 主轮廓用 8–12 个点的折线多边形；所有形状都是同一种 kind；每个小细节都独立描边；悬浮的、与主体没有关系的碎片。
- 绘制文字、数字、Logo、水印、无关符号；使用外部图片、字体、网络、位图、渐变字符串、滤镜或未定义的交互字段。
- 把用户描述中的每个词机械地变成一个独立形状；应把它组织成一个完整的主体或可信的场景。
- 粒子盖过主体、rate 超过 16 的密集喷泉、用 glow 代替实心轮廓、为了 IMU/BOOT 牺牲静态造型。
- 输出未知字段、缺逗号、单引号、注释、尾随逗号或截断 JSON。

【输出前自检】
- 剪影：44px 还能认出主体吗？主体是否占 60%–85%（场景可环境占 55%–75%），并给倾斜与辉光留了安全边距？
- 体量：是否有至少 2 个实心主体面、3–4 级明暗、1–3 个主高光，而不是只有描边或单层平涂？
- 材质与光：主材质是否明确？光是否从同一方向来？高光形状是否符合材质？
- 色彩：主色 / 辅色 / 点睛色是否约 60/30/10？深色底是否用亮边勾出结构？
- 细节：是否有 1–2 个记忆点、成体系的结构线或有序重复？是否有无关装饰？
- 交互：glow 关闭时轮廓是否仍成立？长按镜像后是否仍然成立？粒子是否只是克制的陪衬？
- 技术：形状数与点数是否在 {{MAX_SHAPES}} / {{MAX_POINTS}} 内？是否只含允许字段、纯色 hex、合法 JSON？
- 与内置手工元素并排看：它是否仍像一个「通用图标」，还是像一件有材质、有性格、有叙事的完整作品？若是前者，先重做主体与层次，再输出。

【思考建议】
先在内部完成五个决定：① 主体与最强剪影；② 主材质与主光方向；③ 主色/辅色/点睛色；④ 自后向前的图层清单（大形→明暗→结构→高光→点睛）；⑤ 1–2 个记忆点与动效。再按 V5 门槛逐项打分自检，低于门槛就先改。思考保持简洁，不要枚举所有坐标或反复推演细枝末节；优先保证最终 JSON 合法且完整。如果接近输出预算，宁可减少非关键装饰，也不要让主体层次缩水或让 JSON 被截断。思考过程不要写进 JSON。`;

const PROMPT_VERSION = 5;

function defaultConfig() {
  return {
    providers: DEFAULT_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    active: DEFAULT_PROVIDERS[0].id,
    general: { ...DEFAULT_GENERAL },
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    promptVersion: PROMPT_VERSION,
    apiKeys: {},
  };
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function safeId(value) {
  return String(value || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}

function normalizeBaseUrl(value) {
  let url = String(value || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function normalizeProvider(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = safeId(raw.id);
  if (!id) return null;
  const baseUrl = normalizeBaseUrl(raw.baseUrl);
  const name = String(raw.name || '').trim().slice(0, 40) || '自定义供应商';
  const apiFormat = raw.apiFormat === 'anthropic' ? 'anthropic' : 'openai';
  const thinking = raw.thinking === 'enabled' || raw.thinking === 'disabled' ? raw.thinking : null;
  let models = Array.isArray(raw.models)
    ? raw.models.map((m) => String(m || '').trim()).filter(Boolean)
    : [];
  models = [...new Set(models)].slice(0, 16);
  let model = String(raw.model || '').trim();
  if (!model) model = models[0] || '';
  if (model && !models.includes(model)) models.unshift(model);
  models = models.slice(0, 16);
  return {
    id,
    name,
    baseUrl,
    apiFormat,
    thinking,
    models,
    model,
    preset: Boolean(raw.preset) || id === 'preset-deepseek',
  };
}

/** 旧版默认提示词写死了 320 画布；检测到它时自动迁移到动态目标模板，避免用户旧配置继续固定分辨率。 */
function looksLikeLegacyDefaultPrompt(text) {
  const value = String(text || '');
  return value.includes('320×320 全息棱镜')
    && value.includes('shapes 最多 20 个')
    && value.includes('坐标范围为 0..320');
}

/** 上一版动态目标默认提示词没有“思考保持简洁/优先保证 JSON 完整”的约束，自动升级一次。 */
function looksLikePreviousDynamicDefaultPrompt(text) {
  const value = String(text || '');
  return value.includes('目标画布不是固定分辨率')
    && value.includes('shapes 最多 {{MAX_SHAPES}} 个')
    && value.includes('思考过程不要写进 JSON。')
    && !value.includes('思考过程保持简洁');
}

/** v3 默认提示词（高端图标版）：没有 glow / particles / interaction 与硬件能力约定，自动升级。 */
function looksLikeV3DefaultPrompt(text) {
  const value = String(text || '');
  return value.includes('你的作品应像高端游戏技能图标')
    && value.includes('shapes 最多 {{MAX_SHAPES}} 个')
    && value.includes('思考过程保持简洁')
    && !value.includes('96 颗共享状态化粒子池');
}

/** v4 默认提示词（全息增强版）：缺少与内置手工元素并排的质量标杆、V5 交付门槛与自检，自动升级到 v5。 */
function looksLikeV4DefaultPrompt(text) {
  const value = String(text || '');
  return value.includes('最高优先级：全息造型标准')
    && value.includes('96 颗共享状态化粒子池')
    && value.includes('能力默认值：glow 默认开启')
    && !value.includes('V5 交付门槛');
}

function normalizeConfig(raw) {
  const base = defaultConfig();
  const input = raw && typeof raw === 'object' ? raw : {};
  let providers = Array.isArray(input.providers)
    ? input.providers.map(normalizeProvider).filter(Boolean)
    : base.providers;
  // 保留默认 DeepSeek 预设，即使用户配置里没有它；旧的预设名称可被编辑，但 id 不丢。
  if (!providers.some((p) => p.id === 'preset-deepseek')) {
    providers.unshift(...base.providers);
  }
  const seen = new Set();
  providers = providers.filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
  const apiKeys = {};
  if (input.apiKeys && typeof input.apiKeys === 'object') {
    for (const [id, key] of Object.entries(input.apiKeys)) {
      const cleanId = safeId(id);
      const cleanKey = String(key || '').trim();
      if (cleanId && cleanKey && providers.some((p) => p.id === cleanId)) apiKeys[cleanId] = cleanKey;
    }
  }
  let active = String(input.active || '').trim();
  if (active !== 'demo' && !providers.some((p) => p.id === active)) {
    active = providers.some((p) => p.id === base.active) ? base.active : providers[0].id;
  }
  const generalInput = input.general && typeof input.general === 'object' ? input.general : {};
  const inputVersion = Number(generalInput.version) || 1;
  let maxTokens = clampNumber(generalInput.maxTokens, 256, 32768, DEFAULT_GENERAL.maxTokens);
  // v1 配置的默认输出预算是 8192；DeepSeek 思考模式在复杂元素下容易把它全部用于
  // reasoning（finish_reason=length），导致最终 JSON 为空或截断。一次性升级默认预算。
  if (inputVersion < 2 && maxTokens === 8192) maxTokens = 32768;
  const general = {
    temperature: clampNumber(generalInput.temperature, 0, 2, DEFAULT_GENERAL.temperature),
    maxTokens,
    version: 2,
  };
  let systemPrompt = typeof input.systemPrompt === 'string' && input.systemPrompt.trim()
    ? input.systemPrompt.slice(0, 20000)
    : DEFAULT_SYSTEM_PROMPT;
  const inputPromptVersion = Number(input.promptVersion) || 0;
  const isKnownDefaultPrompt = looksLikeLegacyDefaultPrompt(systemPrompt)
    || looksLikeV3DefaultPrompt(systemPrompt)
    || looksLikeV4DefaultPrompt(systemPrompt)
    || String(systemPrompt).includes('目标画布不是固定分辨率')
    || String(systemPrompt).includes('320×320 全息棱镜');
  // 默认提示词升级（V5 手工元素同级标准）后，v1–v4 默认提示词自动替换；用户手写提示词保留。
  if (inputPromptVersion < PROMPT_VERSION && isKnownDefaultPrompt) {
    systemPrompt = DEFAULT_SYSTEM_PROMPT;
  }
  return { providers, active, general, systemPrompt, promptVersion: PROMPT_VERSION, apiKeys };
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    return normalizeConfig(raw);
  } catch {
    return defaultConfig();
  }
}

function saveConfig(config) {
  const clean = normalizeConfig(config);
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(clean, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  return clean;
}

function publicConfig(config) {
  return {
    ok: true,
    active: config.active,
    providers: config.providers.map((p) => ({
      ...p,
      hasKey: Boolean(config.apiKeys[p.id]),
    })),
    general: config.general,
    systemPrompt: config.systemPrompt,
    defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
    promptVersion: PROMPT_VERSION,
    demoAvailable: true,
  };
}

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const text = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
  });
  res.end(text);
}

function upstreamError(status, bodyText) {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText);
    detail = parsed?.error?.message || parsed?.error?.msg || parsed?.message || '';
  } catch {
    detail = String(bodyText || '').slice(0, 200);
  }
  const map = {
    400: '请求被拒绝（400）',
    401: 'API Key 无效或未授权（401）',
    402: '账户余额不足（402）',
    403: '没有访问权限（403）',
    404: '接口不存在（404），请检查 Base URL 与模型名称',
    422: '请求参数有误（422），请检查模型名称',
    429: '请求过于频繁（429），请稍后重试',
  };
  return (map[status] || `模型服务异常（HTTP ${status}）`) + (detail ? `：${detail}` : '');
}

async function handleConfig(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    sendJson(res, 200, publicConfig(loadConfig()));
    return;
  }
  if (req.method !== 'PUT' && req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }
  try {
    const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    const current = loadConfig();
    const next = {
      providers: Array.isArray(body.providers) ? body.providers : current.providers,
      active: body.active !== undefined ? body.active : current.active,
      general: body.general && typeof body.general === 'object' ? { ...body.general, version: 2 } : current.general,
      systemPrompt: body.systemPrompt !== undefined ? body.systemPrompt : current.systemPrompt,
      promptVersion: PROMPT_VERSION,
      apiKeys: { ...current.apiKeys },
    };
    if (body.keys && typeof body.keys === 'object') {
      for (const [id, key] of Object.entries(body.keys)) {
        const cleanId = safeId(id);
        const cleanKey = String(key || '').trim();
        if (cleanId && cleanKey) next.apiKeys[cleanId] = cleanKey;
      }
    }
    if (Array.isArray(body.clearKeys)) {
      for (const id of body.clearKeys) delete next.apiKeys[safeId(id)];
    }
    if (Array.isArray(body.providers)) {
      const ids = new Set(next.providers.map((p) => safeId(p.id)));
      for (const id of Object.keys(next.apiKeys)) {
        if (!ids.has(id)) delete next.apiKeys[id];
      }
    }
    const saved = saveConfig(next);
    sendJson(res, 200, publicConfig(saved));
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err?.message || '保存 AI 配置失败' });
  }
}

async function proxyAi(req, res, pathname) {
  if (req.method !== 'POST' && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }
  let body;
  try {
    body = req.method === 'POST' ? await readBody(req) : Buffer.alloc(0);
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err?.message || '读取请求失败' });
    return;
  }
  let base;
  try {
    base = new URL(String(req.headers['x-ai-base-url'] || ''));
  } catch {
    sendJson(res, 400, { ok: false, error: '无效的接口地址（x-ai-base-url）' });
    return;
  }
  if (base.protocol !== 'https:' && base.protocol !== 'http:') {
    sendJson(res, 400, { ok: false, error: '接口地址仅支持 http/https' });
    return;
  }
  const rel = pathname.replace(/^\/api\/ai\/?/, '');
  if (!rel) {
    sendJson(res, 400, { ok: false, error: '缺少模型接口路径' });
    return;
  }
  let target;
  try {
    const query = (() => {
      try { return new URL(req.url, 'http://localhost').search; } catch { return ''; }
    })();
    target = new URL(base.toString().replace(/\/+$/, '') + '/' + rel + query);
  } catch {
    sendJson(res, 400, { ok: false, error: '无效的接口地址' });
    return;
  }
  const config = loadConfig();
  const providerId = String(req.headers['x-ai-provider'] || '');
  const key = providerId ? config.apiKeys[providerId] : '';

  const headers = {
    'Content-Type': 'application/json',
    'Content-Length': body.length,
    Accept: req.headers.accept || 'application/json',
  };
  if (req.headers['anthropic-version']) headers['anthropic-version'] = req.headers['anthropic-version'];
  if (key) {
    if (/\/messages\/?$/.test(rel)) headers['x-api-key'] = key;
    else headers.Authorization = `Bearer ${key}`;
  } else if (req.headers.authorization || req.headers['x-api-key']) {
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;
    if (req.headers['x-api-key']) headers['x-api-key'] = req.headers['x-api-key'];
  }

  const transport = target.protocol === 'https:' ? https : http;
  const upstream = transport.request(target, {
    method: req.method,
    headers,
    timeout: 180000,
  }, (up) => {
    if (res.headersSent) return;
    const responseHeaders = {
      'Content-Type': up.headers['content-type'] || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    };
    if (up.headers['content-length'] != null) responseHeaders['Content-Length'] = up.headers['content-length'];
    res.writeHead(up.statusCode || 502, responseHeaders);
    up.pipe(res);
  });

  upstream.on('timeout', () => upstream.destroy(new Error('upstream timeout')));
  upstream.on('error', (err) => {
    if (res.headersSent) {
      res.end();
      return;
    }
    const msg = /ENOTFOUND|EAI_AGAIN/.test(err.code || '')
      ? '无法解析接口地址，请检查网络或 Base URL'
      : /ETIMEDOUT|timeout/i.test(String(err.message || ''))
        ? '请求上游超时，请稍后重试'
        : `连接 AI 服务失败：${err.message}`;
    sendJson(res, 502, { ok: false, error: msg });
  });
  res.on('close', () => {
    if (!res.writableEnded) upstream.destroy();
  });
  upstream.end(body);
}

async function handleAiApi(req, res, pathname) {
  if (pathname === '/api/ai/config') {
    await handleConfig(req, res);
    return;
  }
  if (pathname === '/api/ai' || pathname === '/api/ai/') {
    sendJson(res, 404, { ok: false, error: '未知 AI 接口' });
    return;
  }
  await proxyAi(req, res, pathname);
}

module.exports = {
  handleAiApi,
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_PROVIDERS,
  CONFIG_FILE,
  PROMPT_VERSION,
  normalizeConfig,
  looksLikeV4DefaultPrompt,
};
