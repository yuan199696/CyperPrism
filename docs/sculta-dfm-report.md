# Sculta-print 安装与 Waveshare 2.16 外壳 DFM 报告

日期：2026-12-19  
目标：安装 `wrong-nebula/sculta` 的 3D 打印插件 `sculta-print`，对当前 v3.3 的 5 个 STL 做真实 DFM 检查。

> 仓库实际名称为 [wrong-nebula/sculta](https://github.com/wrong-nebula/sculta)（`sculpta` 为笔误）。本项目采用 **GPL-3.0-or-later**；这里以独立本地二进制使用，未把其代码并入 CyberPrism 的 JS 源码。

## 已安装内容

| 项目 | 位置 / 版本 |
|---|---|
| `sculta-print.exe` | `D:\project\AI\CyberPrism\.tools\sculta\sculta-print.exe`（4.49 MB，独立运行） |
| 版本 | sculta-print **0.4.2**，源码 commit `bdf8553`（上游 workspace 0.4.8-dev） |
| 源码 | `D:\Tools\sculta`（Rust workspace，已本地裁剪为 `sculta-core` + `sculta-lang` + `sculta-print`） |
| 构建工具 | Rust 1.100.1 `x86_64-pc-windows-gnu`（`D:\Tools\rustup`、`D:\Tools\cargo`）+ MSYS2 MinGW-w64 GCC 16.2.0（`D:\Tools\msys2`） |
| 附带文件 | `.tools/sculta/LICENSE`、`.tools/sculta/README.md` |
| 复跑脚本 | `scripts/sculta-dfm.mjs` |

重新运行（打印前建议每次建模后跑一遍）：

```powershell
node scripts/sculta-dfm.mjs
node scripts/sculta-dfm.mjs --printer bambu_x1c --material PETG
```

脚本会按 `manifest.json` 的 `printLayout.transforms` 先把 STL 转到真实打印姿态，再调用 `sculta-print check`。

> P3C 不在 `sculta-print 0.4.2` 的 18 个机型预设中，本次用 **bambu_p1s**（256×256×256 mm）近似 P3C（256×256×260 mm，Z 仅差 4 mm，本模型最高 49.3 mm，不影响结论），材料 `PETG`，0.4 mm 喷嘴、0.2 mm 层高默认。  
> `sculta-print` 的退出码 `3` 表示 DFM 未通过，不等于程序安装失败。

## 检查结果（v3.3 · P1S / PETG / mm）

| 零件 | printable | 最小壁厚 | 薄壁面 | 悬垂面积 | 未支撑天花板 | 悬浮岛 | 热床接触 | 质量 | 估计时间 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 01-base | false | **0.076 mm** | 10 | 200 mm² | 40 | 12 | 4434 mm² | 32.4 g | 45.8 min |
| 02-device-shell | false | **0.399 mm** | 17 | 221 mm² | 66 | 18 | 383 mm² | 12.6 g | 19.2 min |
| 03-prism-holder-40mm | false | **0.300 mm** | 64 | 0 | 56 | 31 | 23 mm² | 6.7 g | 10.8 min |
| 04-rear-cover | false | **0.200 mm** | 92 | 0 | 80 | 38 | 38 mm² | 13.3 g | 18.1 min |
| 05-side-cap | false | **0.139 mm** | 144 | 0 | 0 | 0 | 210 mm² | 0.5 g | 1.0 min |

失败检查项（`pass` 以外）：

- 01-base：`watertight`、`overhangs`、`bridges`、`floating_islands`、`wall_thickness`
- 02-device-shell：同上 5 项
- 03-prism-holder-40mm：`bridges`、`floating_islands`、`wall_thickness`，`bed_adhesion` 仅警告；**`watertight` 通过**
- 04-rear-cover：`watertight`、`bed_adhesion`（Critical）、`bridges`、`floating_islands`、`wall_thickness`
- 05-side-cap：`watertight`、`wall_thickness`（其他项通过）

完整 JSON 与 4 视图热图在 [`docs/sculta-dfm/`](sculta-dfm/)：
`dfm-*.json`、`heatmap-*.png`。

## 怎么解读这些数字

### 1. 是真问题的部分

- **所有零件的 `printable=false` 很大程度来自“非水密网格”**。  
  当前 `waveshare-216-enclosure.js` 是用许多相互重叠的 box/cylinder/arc 拼出的，**没有做真正的布尔并集**。Sculta 报告：base `NM=4`、shell `NM=46`、cover `NM=8`、cap `consistent_winding=false`；只有棱镜笼架通过 watertight。  
  这会让 `floating_islands`、最小壁厚 0.076/0.139/0.200/0.300 mm 等出现**接缝/内部重叠面造成的误报**（例如 0.076 mm 极可能是盒子交叠的细片，而不是实际可量到的壁）。这些数字应作为“需要清理几何”的信号，不能逐个当作真实壁厚。
- **底盖（04）的打印姿态确实不稳**：当前 3MF 把外侧朝下放在热床上，只有散热筋/指槽/卡扣脚着床（37.8 mm²），DFM 报告 **重心投影落在热床接触区域之外 → 会翘/倒**；并有 z=3.7 mm 的 2134 mm² 未支撑天花板、高宽比 4.67。当前“外侧朝下、无需支撑”的说明需要改。
- **棱镜笼架（03-40）热床接触只有 23 mm²**（四只定位脚），有 bed adhesion 警告；需要 brim，或换更稳的打印方向并加支撑（其 56 个未支撑天花板也建议支撑）。
- **托盘（02）的 51.4 mm 跨屏窗桥接**（DFM 等效 z=23.8）、66 个未支撑天花板、221 mm² 严重悬垂：屏窗朝上打印时需要充分树状支撑；这与此前 README 的支撑说明一致，但现在有量化位置。
- **底座（01）z=5 的台阶下表面**有 1740 mm² 水平悬空需要支撑（树状/普通支撑），否则易塌；也可以考虑取消台阶或改斜坡。

### 2. 不能靠 DFM 判断的部分

- **拨杆强度**：DFM 只做壁厚/悬垂/间隙等几何筛查，不做 FEA/疲劳。v3.3 的 1.8 mm 厚拨杆没有被专门标成关键薄壁；它是否耐用仍需 PETG/PA-CF 实物测试。
- **装配配合**：`check` 是单零件检查；多件 clearance/contact 需要多零件 GLB 或 `sculta eval` 场景，本次未完成。
- **P3C 专属参数**：用 P1S 近似；正式打印前请按 P3C 的 256×256×260 与 PETG 实际参数复核。
- 自动摆向（`orient`）在非水密网格上给出的结果不稳定（底盖最佳候选热床接触为 0 或支撑量异常），只能作参考，不能盲信。

## 建议的下一步

1. **先解决打印姿态**（不改几何也能做）：
   - 底盖：不要按当前“筋朝下、无支撑”打印；加 brim + 全面支撑，或翻转/换姿态重新评估；
   - 笼架：加 brim，并支撑四柱/后壁/侧轨的悬空；
   - 托盘：屏窗桥接与四角卡座下方必须加支撑；
   - 底座：z=5 的整个台阶下表面加支撑。
2. **用真正布尔运算重做关键网格**（Sculta 最值得用的地方）：
   - 把“重叠盒子并集”改成 `union / cut` 的严格流形几何：真实开窗、真实卡座孔、真实卡扣槽；
   - 目标先达到 `watertight=pass`，再重跑 `scripts/sculta-dfm.mjs`；
   - 之后 `floating_islands`/最小壁厚结果才有较高参考价值。
3. 重跑 DFM，再用 Bambu Studio 的 P3C 配置切片；DFM 通过 ≠ 拨杆强度通过，仍需实物试打。

## 安装记录（供维护）

- Rust 通过 rsproxy 镜像安装：`rustup-init --default-host x86_64-pc-windows-gnu --profile minimal`。
- 链接器使用 MSYS2 MinGW GCC 16.2.0（MSYS2 base 来自清华镜像，GCC 来自华为云镜像）；Zig 方案因缺少 MinGW `msvcrt/synchronization` 库未采用。
- 上游源码只做了本地 workspace 成员裁剪（保留 core/lang/print）并补齐 `grammar/sculta_pipe.gbnf`，未改 sculta-print 业务逻辑。
- `.tools/` 与 `.build/` 在 `.gitignore` 中，二进制和构建产物不会进入仓库；报告和脚本已放在 `docs/` 与 `scripts/`。
