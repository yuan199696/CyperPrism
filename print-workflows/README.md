# CyberPrism 通用 3D 打印工作流

这里存放**跨项目通用**的 3D 打印工作流标准、profile 模板与签核模板。任何新的 3D 打印项目（内置外壳、DIY 件、工装夹具…）只要写一份 `print-workflow.config.json`，就能用同一个引擎通过五步门禁：

**① 生成标准 → ② DFM 验证 → ③ 最小结构打印验证 → ④ 正式打印 → ⑤ 装配/实物签核**

## 目录

| 文件 | 用途 |
|---|---|
| [`STANDARD.md`](STANDARD.md) | **通用标准 v1.0**：五步门禁、通过条件、验证件选型、变更控制、放行清单 |
| [`profile.template.json`](profile.template.json) | 新项目接入模板；复制为 `<项目>/print-workflow.config.json` 并填项目基线 |
| [`profile.schema.json`](profile.schema.json) | Profile JSON Schema（draft-07），可做编辑器校验 |
| [`acceptance-log.template.json`](acceptance-log.template.json) | 实物签核日志模板（复制到 profile.physical.log 指定路径） |
| `enclosures/library/waveshare-amoled-216/print-workflow.config.json` | 第一份完整 profile（Waveshare 2.16 Tilt Dock v8.0，无独立棱镜笼架），可直接照抄裁剪 |

## 快速使用

```powershell
# 只复核已接入的默认项目（当前 = Waveshare Tilt Dock）
node scripts/print-workflow.mjs

# 复核所有已发现 profile（enclosures/library/*/print-workflow.config.json）
node scripts/print-workflow.mjs --all

# 全链路重建某一个项目（Sculta/源 → 库/3MF → 最小验证件 → DFM → 复核）
node scripts/print-workflow.mjs --profile enclosures/library/<项目>/print-workflow.config.json --build

# 只刷新 DFM 后复核
node scripts/print-workflow.mjs --dfm

# 正式放行：所有必需实物签核必须 pass，否则退出码 2
node scripts/print-workflow.mjs --require-physical
```

退出码：`0` = 自动门禁通过（实物签核可能仍 pending）；`2` = 生成/DFM/验证件门禁失败，或 `--require-physical` 时实物未签核。

## 引擎会检查什么

- **生成标准**：文件清单/默认规格/配色；每件尺寸与源文件一致性（库内 STL 与 build 三角形顶点签名一致）；源文件不晚于 build；3MF 对象/项/材质、预排盘范围与重叠。
- **DFM**：按 profile 读取 `docs/sculta-dfm/*.json`；强制 `watertight/build_volume/clearance`、壁厚 ≥ profile 阈值、`wall_thickness` 不得 fail；只允许配置的支撑类失败；指定自支撑件 `printable=true`；DFM 不早于 STL。
- **最小验证件**：每个验证 3MF 存在且对象数正确、README 存在、验证件与正式件一致性（`fileEquals`）、必需裁片存在。
- **实物签核**：读取 `physical.log`，按 `physical.required` 逐项检查 `status:"pass"` 且 `date` 非空；不通过时 `releaseReady=false`。

## 产物

- 报告：`profile.report`（例：`docs/print-workflow-report.md`）与库内 `servedReport`（例：`print-workflow.md`）
- 机器可读：`profile.reportJson` 与库内 `profile.statusFile`（`workflow.json`）
- 目录：`enclosures/print-workflows.json`（Web 界面「打印工作流」按钮的 profile 选择器数据源）
- 第一份实例的 Web 入口：外壳库 → **Waveshare 2.16 · Tilt Dock** → **「打印工作流」**（对所有库项都显示；有多个 profile 时可在弹窗顶部切换）

## 接入新项目（最小步骤）

1. 复制 `profile.template.json` → `enclosures/library/<项目>/print-workflow.config.json`，填 `build.outputs/expectedFiles/bundle/dfm.parts/verification/physical` 等。
2. 复制 `acceptance-log.template.json` → profile.physical.log 指定路径；给 `physical.required` 每个 id 建一条 pending 记录。
3. 让 `build.commands` 成为一键重建链（当前 Waveshare 为 6 条命令；也可写成自己的 `scripts/build-xxx.mjs`）。
4. `node scripts/print-workflow.mjs --profile ... --build` → 按门禁修到生成/DFM/验证件全 pass。
5. 按「最小验证件」打印、试装、逐项填写签核日志；最后 `--require-physical` 退出 0。
6. 发布时引用 `workflow.json.generatedAt`、`libraryVersion` 与 `status.releaseReady`。

> 通用工作流不是“所有零件都免支撑”，而是让每个项目在**自己的 profile** 中明确：源在哪、怎么重建、按什么 DFM 阈值、先打哪些最小件、怎么算通过、实物谁签核。
