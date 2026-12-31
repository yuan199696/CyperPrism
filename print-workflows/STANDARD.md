# CyberPrism 通用 3D 打印工作流标准 · v1.0

适用于本仓库内**所有以后新增的 3D 打印项目**（FDM/FFF 为主；树脂/其他工艺可复用同一门禁框架，替换 profile 中的工具与阈值）。  
目标：把“能建模”变成“**可重复生成 → 可验证打印 → 最小件试装 → 正式打印 → 实物签核**”，并让每个结论都有可追溯的机器可读记录。Waveshare 2.16 Tilt Dock 是第一个实现（见 `enclosures/library/waveshare-amoled-216/print-workflow.config.json`）。

> 任何打印项目只能按冻结的 profile 发布。**自动 DFM 通过 ≠ 可正式放行**；必须有实物签核（或 profile 里明确豁免并说明理由）。

## 1. 五个门禁（缺一不可）

| 门禁 | 必须回答的问题 | 通过条件（默认） |
|---|---|---|
| **G1 生成标准** | 打印源是否唯一、可重建、无手改 STL？ | `.sculta` / CAD 源可重建；build 不早于源；库内副本与 build 三角形几何一致；文件/规格/3MF/排盘与 profile 基线一致 |
| **G2 DFM 验证** | 这组几何在当前工艺下能不能打？ | 所有件 watertight=pass、单连通；`build_volume / clearance` pass；最小壁厚 ≥ 0.8 mm；`wall_thickness` 不得 fail；除 `bridges / floating_islands / overhangs / bed_adhesion` 外不得有其他 fail；标 `mustPrintable` 的自支撑件必须 `printable=true` |
| **G3 最小结构打印验证** | 关键配合/薄壁/插销/活动结构能不能真的装上？ | 至少 1 组**从正式几何裁出**的最小验证件；先打验证件、按验收标准逐项通过；不允许只靠 DFM 代替；迭代时一次只改一个变量 |
| **G4 正式打印** | 是否按冻结版本与已验证工艺生产？ | 只用通过 G1–G3 的版本；按 profile 的打印方向/材料/层高/支撑/brim/后处理；记录重打清单与清洁项 |
| **G5 装配与实物签核** | 整机真的能装、能动、能通电吗？ | 完成装配/功能清单；在签核日志逐项填写 `status:"pass"` 与日期；`--require-physical` 退出 0 后才算 release |

## 2. 通用规则（对所有项目）

1. **唯一真源**：几何只改源文件（本项目为 `sculta/<project>/*.sculta`），由脚本重建 `build/*.stl`，禁止直接改 STL。入库副本从 build 写入并做几何一致性校验。
2. **单位与格式**：毫米（mm）；STL 二进制、3MF 为毫米单位；文件名不带临时规格后缀（如 `-40mm`），默认规格只保留一个、文件列表与 profile 完全一致。
3. **可追溯版本**：每次几何/配合变更必须 bump 版本（如 `v7.4 → v7.5`），同步 manifest / profile / 3MF / README / 报告；旧版本验证件只在历史记录中保留。
4. **最小验证优先**：先打印能回答当前疑问的最小裁片/单件，而不是整套。验证件必须来自**正式几何裁出或原样复制**，不能用简化示意件。
5. **一次只改一个变量**：孔径、杆径、配合长度、壁厚分次改；改后重新过 G1/G2，再重打对应验证件。
6. **记录而非记忆**：门禁结果由 `scripts/print-workflow.mjs` 写报告与 JSON；实物签核写 `docs/print-validation-log.json`（按项目可在 profile 指定其他路径）。
7. **失败即阻断**：自动门禁失败或实物签核未通过时，项目状态为“未放行”；不得以“差不多能打”跳过。

## 3. Profile：把任一打印项目接入通用引擎

每个项目放一个 `print-workflow.config.json`（可在 `enclosures/library/<项目>/` 下，引擎自动发现）。完整字段见 [`profile.template.json`](profile.template.json) 与 [`profile.schema.json`](profile.schema.json)。要点：

- `id / name / version / rootDir / libraryId`：身份与产物目录。
- `build`：`commands`（一键重建：CAD→STL→库→3MF→验证件→DFM）、`expectedFiles`、`outputs`（文件/尺寸/源文件）、`bundle`（3MF 对象/项/材质/床/排盘映射）、`rules / stepBody`。
- `dfm`：`command`、`tool`、`reportDir`、`parts`（`file`、`json`、`mustPrintable`）、`rules`（必须通过的检查、允许的支撑类失败、最小壁厚、DFM 新鲜度、件数倍率）、`summaryText / stepBody`。
- `verification`：`coupons`（3MF、对象数、质量/时间、README、验收标准）、`fileEquals`（验证件与正式件一致性）、`requiredFiles`、`singlePartsText`、`iterationRule`。
- `production`：`stepBody`、`notes`（材料/层高/墙数/填充/支撑/brim/重打清单/后处理）。
- `signoff`：`stepBody`、`steps`（装配/功能清单）。
- `physical`：`log` 路径、`required`（必须 pass 的实物项目及名称）。
- `standards`、`commands`、`reports`：给 Web 工作流界面与报告展示。

接入步骤：

1. 复制 [`profile.template.json`](profile.template.json) 为 `<项目目录>/print-workflow.config.json`，填好自己的路径、标准与验证件。
2. 建立 `docs/print-validation-log.json`（或 profile 指定路径）：复制 [`acceptance-log.template.json`](acceptance-log.template.json)，每个 `physical.required.id` 一条，初始 `pending`。
3. 让 `build.commands` 可一键重建并更新 DFM 报告；`--build` 会按顺序执行它们。
4. 运行：
   ```powershell
   node scripts/print-workflow.mjs --profile enclosures/library/<项目>/print-workflow.config.json --build
   node scripts/print-workflow.mjs --all
   node scripts/print-workflow.mjs --require-physical
   ```
5. 引擎自动写：`workflow.json`（给 Web 界面）、`print-workflow.md`（库内报告）、`docs/print-workflow-report.md`/`.json`，并维护 `enclosures/print-workflows.json` 目录；外壳库的「打印工作流」按钮会列出所有 profile。

## 4. 最小验证件怎么选（通用模板）

| 验证件类型 | 用途 | 通用验收示例 |
|---|---|---|
| **A. 关键接口配对件** | 卡扣/插销/插接/铰链/压配 | 对齐、能插入、有预期手感（明确间隙/过盈）；防脱/防转/活动功能成立；5–10 次插拔不松脱不开裂 |
| **B. 完整形状 + 接口裁片** | 试放实物（棱镜/屏幕/设备/模块） | 实物能完整放入/取出、四周单边间隙符合设计、无硬塞/卡住、顶部可拿取 |
| **C. 单件试打** | 细杆/小销/弹性件/薄壁件 | 可打印性与强度（无缺料/层纹/断裂）、配合松紧可调整（砂纸/胶带） |
| **D. 整机功能装配** | 所有交互 | 装配顺序成立；关键活动件全行程/全部档位可用；通电/接口/散热/按键正常 |

验证件要求：

- 从正式几何 `intersect` 裁出或原样复制；3MF 预排盘、对象数与文件自身可由引擎核对。
- 每个验证件写清**质量/时间、打印注意（brim/支撑/清孔）、验收标准、明确不能验证的内容**。
- 记录结果：`pass` 才能进入下一阶段；`fail` 记录现象+下一步单变量修正；`pending` 不算通过。
- 一次只改一个变量；改后重新过 G1/G2，重打对应验证件。

## 5. DFM 与打印参数基线

- **工具**：`sculta-print 0.4.2`；当前用 `bambu_p1s` 预设近似 P3C（P1S 256×256×256 / P3C 256×256×260），材料 PETG、0.4 mm 喷嘴、0.2 mm 层高。
- 原始 JSON/热图在 `docs/sculta-dfm/`；引擎按 profile 读取，要求 DFM 不早于当前 STL。
- 默认打印建议：PETG（更强韧性可用 PETG-CF / PA-CF）；3 墙、15–20% 填充；小着床件 brim 5–8 mm；有悬挑/顶棚的件按 DFM 清单加树状支撑；孔、槽、定位脚、销杆打印后清干净。
- 极小配合（≤0.1 mm/边摩擦或间隙）一定要在 profile 的 `singlePartsText` / 验证件验收中写清砂纸轻磨与薄胶带补救方法；不要用扩孔来“救”。

## 6. 变更控制与放行清单

- 任何几何/配合/文件结构改动：bump 版本 → 更新 profile 基线 → `--build`（重建+验证件+DFM）→ 通过 G1/G2 → 重打受影响的最小验证件 → 更新签核日志 → 再 `--require-physical`。
- 仅文档/UI 改动：可只跑默认复核；若影响验证件或文件清单，仍按变更处理。
- 放行前最后 3 件事：
  1. `node scripts/print-workflow.mjs --require-physical` 退出码 0；
  2. 报告 `status.releaseReady === true`；
  3. commit/发布时引用 `workflow.json` 的 `generatedAt` 与 `libraryVersion`。
- 未完成实物签核时只允许“自动化通过 · 待实物试打签核”，禁止写成“已验证/可量产”。

## 7. 第一份 profile 参考

`enclosures/library/waveshare-amoled-216/print-workflow.config.json` 是完整示例（v8.0 已取消独立棱镜笼架）：6 件 STL、唯一 40 mm 整机 3MF（9 对象/4 色）、DFM 规则、2 个最小验证组合（底盖连接 / 托盘四角低定位唇试放棱镜）、实物签核 4 项。新项目可照着裁剪字段，不要复制其中的尺寸基线或验证结论。
