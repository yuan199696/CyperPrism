# 内置 3D 打印工作流 · Waveshare 2.16 · Tilt Dock

> 自动生成：2026-12-31T10:20:41.155Z · 工作流 1.0 · library v39 · 状态：**自动化通过 · 待实物试打签核**

本工作流把“能画出来”到“能打、能装、能签核”串成 5 个门禁：**生成标准 → DFM → 最小结构打印验证 → 正式打印 → 装配/签核**。自动门禁可重复执行；实物签核不能由脚本代填。

## 门禁总览

| 门禁 | 状态 | 说明 |
|---|---|---|
| 生成标准 | ✅ pass | 34 项：源文件/STL/3MF/默认规格/排盘 |
| DFM 验证 | ✅ pass | 6 件 watertight / 壁厚 / 支撑分类 / 排盘 |
| 最小结构验证件 | ✅ pass | 4 个验证组合就绪，可直接打印 |
| 实物试打签核 | ⏳ pending | 5 项待签核（见 docs/print-validation-log.json） |

## 01 生成标准

- 唯一真源：sculta/waveshare-216/*.sculta（Sculta 真布尔），禁止手改 STL；build/*.stl 由 node scripts/build-sculta-parts.mjs 生成。
- 输出：`01-base.stl`、`02-device-shell.stl`、`04-rear-cover.stl`、`05-side-cap.stl`、`06-index-plug.stl`、`07-cover-pin.stl`；唯一 3MF = `Prism-Dock-216-v9.0-final-print.3mf`（9 对象 / 9 打印项 / 9 材质槽，4 色）。
- 唯一完整 3MF：Prism-Dock-216-v9.0-final-print.3mf（页面只保留这一个完整 3MF；5 个结构件 + 4 支盖板销 = 9 个打印对象 / 4 色，已排盘、无重叠，约 41.3 g / 66.5 min）；其余文件为 6 个独立 STL，验证件只在 test-coupon 目录。
- 已取消独立棱镜笼架：托盘顶面四角直接集成 4 个 5 mm 高 L 形低定位唇（内口 40.8 mm），40 mm 棱镜直接放入托盘；每边中段 28.8 mm 敞开，不设后壁/侧轨/前唇。
- 文件名不带 -40mm；棱镜尺寸唯一 40 mm；不再提供 03 棱镜支架或 30 mm 支架/整机 3MF。
- 单位 mm / 二进制 STL / 全件单一连通水密实体；库内 STL 必须与 build 输出的三角形顶点签名一致（法线由入库写入器重算）。
- 尺寸基线：底座 74×52×49.11（v9.0 C 形卡座）；托盘 69.5×51.4×34.4（v8.7 顶面降低1.5mm）；底盖 51.4×54×6.4；侧盖 9.05×16.4×16.4；小轮毂 10×10×11.5（v8.9 +2mm）；盖板销 7×7×8.4 mm。
- 关键配合基线（v9.0）：底座 4 孔 + 耳座孔 Ø3.6 通孔 + 两端 Ø4.2×0.7 导入锥 ↔ 小轮毂 Ø3.4×9.2 支柱（0.10 mm/边）；C 形卡座开口 8.86 ↔ Ø9 光轴（0.07 mm/边干涉，弹臂 2.8×6、鞍体 r12）；套环/盲孔 Ø2.8 ↔ 盖板销 Ø2.7（0.05 mm/边）；左轴 Ø3.6 ↔ 侧盖 Ø3.5 杆（0.05 mm/边）；棱镜 40 ↔ 四角定位唇内口 40.8（0.40 mm/边，唇高 5 mm）。
- 新增/修改零件必须同步：.sculta 源 → build → 库 → manifest → 3MF/排盘 → README → DFM → 最小验证件。

### 生成门禁结果

- ✅ manifest 可读: manifest.json
- ✅ 文件清单 = 7 个（1 3MF / 6 STL），无 -40mm/30mm 残留
- ✅ libraryVersion = 39（基线 39）
- ✅ 默认棱镜 = 40 mm（基线 40 mm）
- ✅ 棱镜选项 = [40]
- ✅ 配色唯一色数 = 4（应 4 色）
- ✅ 01-base.stl 底座: 74 × 52 × 49.11 mm（标准 74 × 52 × 49.11）
- ✅ 01-base.stl 库内副本 == build 几何（三角形顶点一致）
- ✅ 01-base.sculta 源文件存在
- ✅ 01-base.stl 不早于源文件（无需重建）
- ✅ 02-device-shell.stl 设备托盘（含四角 5 mm L 形低棱镜定位唇）: 69.5 × 51.4 × 34.4 mm（标准 69.5 × 51.4 × 34.4）
- ✅ 02-device-shell.stl 库内副本 == build 几何（三角形顶点一致）
- ✅ 02-device-shell.sculta 源文件存在
- ✅ 02-device-shell.stl 不早于源文件（无需重建）
- ✅ 04-rear-cover.stl 底盖: 51.4 × 54 × 6.4 mm（标准 51.4 × 54 × 6.4）
- ✅ 04-rear-cover.stl 库内副本 == build 几何（三角形顶点一致）
- ✅ 04-rear-cover.sculta 源文件存在
- ✅ 04-rear-cover.stl 不早于源文件（无需重建）
- ✅ 05-side-cap.stl 插销式左侧盖: 9.05 × 16.4 × 16.4 mm（标准 9.05 × 16.4 × 16.4）
- ✅ 05-side-cap.stl 库内副本 == build 几何（三角形顶点一致）
- ✅ 05-side-cap.sculta 源文件存在
- ✅ 05-side-cap.stl 不早于源文件（无需重建）
- ✅ 06-index-plug.stl 小轮毂定位销（v9.0：Ø10 旋钮 + Ø3.4×9.2 支柱）: 10 × 10 × 11.5 mm（标准 10 × 10 × 11.5）
- ✅ 06-index-plug.stl 库内副本 == build 几何（三角形顶点一致）
- ✅ 06-index-plug.sculta 源文件存在
- ✅ 06-index-plug.stl 不早于源文件（无需重建）
- ✅ 07-cover-pin.stl 盖板侧插销: 7 × 7 × 8.4 mm（标准 7 × 7 × 8.4）
- ✅ 07-cover-pin.stl 库内副本 == build 几何（三角形顶点一致）
- ✅ 07-cover-pin.sculta 源文件存在
- ✅ 07-cover-pin.stl 不早于源文件（无需重建）
- ✅ 整机 3MF 可读: Prism-Dock-216-v9.0-final-print.3mf
- ✅ Prism-Dock-216-v9.0-final-print.3mf：9 对象 / 9 打印项（应 9/9）
- ✅ 3MF 材质槽 9 个（应 9）
- ✅ 排盘范围 X 4.5–239.2 / Y 25.0–243.5 / Z 0–49.1 mm，在 256×256 盘内，无重叠

## 02 DFM 验证

输入：sculta-print 0.4.2（Bambu P1S 预设近似 P3C；PETG；0.4 mm 喷嘴 / 0.2 mm 层高）；必须通过：watertight / build_volume / clearance；允许的支撑类失败：bridges / floating_islands / overhangs / bed_adhesion；最小壁厚 ≥0.8 mm；DFM 必须不早于当前 STL。

| 零件 | printable | min wall | thin faces | overhang mm² | ceilings | islands | bed mm² | 质量 g | 时间 min |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 01-base.stl | false | 1.028 | 0 | 56.47 | 16 | 0 | 3164 | 18.816 | 28.66 |
| 02-device-shell.stl | false | 0.813 | 16 | 192.87 | 56 | 4 | 470.4 | 12.09 | 18.72 |
| 04-rear-cover.stl | false | 0.813 | 16 | 26.35 | 18 | 0 | 2433.6 | 8.809 | 11.76 |
| 05-side-cap.stl | true | 2 | 0 | 0 | 0 | 0 | 209.9 | 0.609 | 1.69 |
| 06-index-plug.stl | true | 3 | 0 | 0 | 0 | 0 | 78 | 0.354 | 1.61 |
| 07-cover-pin.stl | true | 2 | 0 | 0 | 0 | 0 | 38.2 | 0.143（×4） | 1.02（×4） |

**DFM 结论：通过。** 全 6 件 watertight、单连通；全件（含 ×N 件）约 **41.3 g / 67 min**。

全 6 件 watertight、单连通；支撑类失败项仍按 profile 规则放行（底座盘底/孔顶与悬挑、托盘屏窗/4.4 mm 套环/耳座/低定位唇下方小悬挑、底盖少量悬垂）；wall_thickness 仅 warn（最小 0.81 mm），未硬失败。侧盖 / 小轮毂 / 盖板销 printable=true；底座与托盘需树状支撑或 brim。

## 03 最小结构打印验证

**先打验证件再打整套。** 所有验证件必须是从正式几何裁出/复制并放在打印盘内的真实件；验收记录写入 `docs/print-validation-log.json`。

| 验证组合 | 3MF | 质量/时间 | 验收标准 |
|---|---|---:|---|
| 底盖插入 + 4 支 Ø2.7 盖板侧插销 | `test-coupon/Prism-Dock-216-v7.4-cover-joint-coupon.3mf` | 13.7 g / 22 min | 4 支 Ø2.7 销能穿过 Ø2.8 套环孔并进入 3.8 mm；Ø7 头贴住套环；向下拉底盖被挡住；拔销可拆。 |
| 托盘四角低定位唇 + 40 mm 棱镜试放（无笼架） | `test-coupon/Prism-Dock-216-v8.0-prism-fit-coupon.3mf` | 3.48 g / 5.2 min | 40 mm 棱镜能垂直顺畅放入四个 5 mm 高 L 形定位唇（内口 40.8、单边约 0.4 mm）；放入后不晃、不卡，四边中段 28.8 mm 敞开，正/侧/顶部观察均不被高壁遮挡；从上方可取。 |
| 设备上半部分外壳 + 四角低定位唇 → 40 mm 棱镜试放 | `test-coupon/Prism-Dock-216-v8.7-upper-prism-coupon.3mf` | 5.01 g / 8.14 min | 上半外壳（z≥0，高18.1mm；顶面/四角低定位唇已降低1.5mm）打印良好；40 mm 棱镜能顺畅放入四角低定位唇（内口40.8、单边约0.4mm）、不晃不卡；前/后 18.5×20 大侧窗上段与屏窗完整。 |
| 最小插入验证：拨杆/耳座裁片 + 底座四孔盘裁片（仅 2 件，平放） | `test-coupon/Prism-Dock-216-v8.7-insertion-coupon.3mf` | 2.17 g / 3.38 min | Ø2.8 小轮毂支柱能徒手顺畅穿过叠放的 Ø3.6 耳座孔（Ø4.2 导入锥）与 4 个 Ø3.6 底座孔（Ø4.2 导入锥）任意一个；耳座裁片已在后侧(−Y)方向。 |

- 单件试打：05-side-cap.stl（0.61 g / 1.7 min，插销式侧盖 Ø3.5 杆入 Ø3.6 孔）；06-index-plug.stl（0.32 g，可多打 2–3 个）；07-cover-pin.stl（0.143 g ×4，若已有 v7.3/v7.5 底盖与托盘底条只需重打 4 支 Ø2.7 销）；独立棱镜笼架已取消，不用打印。
- **迭代规则**：一次只改一个变量（定位唇高度/厚度/内口尺寸/圆角）；改后必须重新通过生成与 DFM 门禁，再重打棱镜顶框验证件；不要跳过签核。

### 验证件就绪检查

- ✅ Prism-Dock-216-v7.4-cover-joint-coupon.3mf: 6 对象 / 6 项（应 6）
- ✅ README: README.md
- ✅ Prism-Dock-216-v8.0-prism-fit-coupon.3mf: 1 对象 / 1 项（应 1）
- ✅ README: prism-cradle-fit-README.md
- ✅ Prism-Dock-216-v8.7-upper-prism-coupon.3mf: 1 对象 / 1 项（应 1）
- ✅ README: upper-prism-coupon-README.md
- ✅ Prism-Dock-216-v8.7-insertion-coupon.3mf: 2 对象 / 2 项（应 2）
- ✅ README: insertion-validation-README.md
- ✅ 底盖验证条 == 正式 04-rear-cover.stl
- ✅ 盖板销验证件 == 正式 07-cover-pin.stl
- ✅ v8.0 托盘顶框（四角低定位唇）裁片存在
- ✅ v8.1 上半外壳（屏窗+四角低定位唇）裁片存在
- ✅ insertion-validation-lever-ear.stl 存在
- ✅ insertion-validation-base-dial.stl 存在
- ✅ FINAL-PRINT.md 存在
- ✅ Prism-Dock-216-v8.7-upper-prism-coupon.3mf 存在
- ✅ Prism-Dock-216-v8.7-insertion-coupon.3mf 存在
- ✅ Prism-Dock-216-v9.0-final-print.3mf 存在
- ✅ Prism-Dock-216-v9.0-reprint-base-plug.3mf 存在

## 04 正式打印

PETG / 0.4 喷嘴 / 0.2 层高 / 3 墙 / 15–20% 填充；按 DFM 支撑与 brim 计划；清孔、清槽；v9.0 只需重打 01-base.stl（加厚 C 形卡座）与 06-index-plug.stl（Ø3.4×9.2 支柱）；02-device-shell、04-rear-cover、05-side-cap、07-cover-pin 与 4 支 Ø2.7 销沿用 v8.7/v8.8。

- 材料/工艺：PETG（PETG-CF/PA-CF 更佳），0.4 mm 喷嘴、0.2 mm 层高、3 墙、15–20% 填充；P3C 256×256×260；P1S/P1X 同盘可用。
- 支撑/brim：底座（右 r22 定位盘底/孔顶、C 形卡座外沿）需树状支撑；托盘（屏窗、底部 4.4 mm 套环、耳座、光轴及四角低定位唇下方 0.6 mm 小悬挑）需支撑 + brim；底盖可平放 + brim；侧盖/小轮毂/盖板销无需支撑，盖板销与侧盖建议 brim。v8.0 已无独立笼架，不再需要笼架的支撑/brim。
- 当前版本重打清单（v9.0，试打反馈：插销还是有点松；C 形卡座太薄易断）：①06-index-plug：支柱 Ø3.2→Ø3.4、长 9.2 不变（0.10 mm/边）；②01-base C 形卡座：弹臂 1.8×5→2.8×6 mm、鞍体 r11→12、顶部开口 8.4→8.86 mm（Ø9 轴 0.07 mm/边干涉；臂更厚、卡入力相近）。只需重打 01-base + 06-index-plug；用 reprint/Prism-Dock-216-v9.0-reprint-base-plug.3mf（2 对象，约 19.2 g / 30.3 min）。02 托盘/侧盖/底盖/盖板销/4 支销与 v8.7 验证件全部沿用。
- 后处理：清 C 形卡座内弧与顶部开口毛刺，不要用锉刀把弹臂磨松；Ø3.4 支柱与 Ø3.6 孔试插（0.10 mm/边），略紧可 600–800 目砂纸轻磨支柱，略松贴薄胶带；不要扩孔。

## 05 装配与签核

依次：C 卡座压入托盘（v9.0 厚臂，Ø9 轴过 8.86 开口） → 装整机（按键 +Y 近侧、USB-C −Y 远侧） → 底盖插入+4 支盖板销 → 托盘顶部放入 40 mm 棱镜（顶面降低1.5mm） → 观看左侧（+X）插销式侧盖 → 观看右侧（−X）USB/后侧（−Y）小轮毂 Ø3.4×9.2 插入四孔盘调 15°/55°；确认后倾方向、C 形卡座强度与插销松紧（应比 v8.9 略紧）。

1. 托盘两侧 Ø9 光轴对准底座 C 形卡座，竖直下压卡入；四档试对位。
2. 从托盘底部装入整机（屏幕朝上；三键朝后、USB-C 朝前）。
3. 底盖 46.2 mm 插合部向上插入 46.6 mm 开口/4.4 mm 套环，底盖盖板贴住套环下沿；前/后各 2 支 Ø2.7 盖板销推入至 Ø7 头贴住套环。
4. 40 mm 分光棱镜直接从托盘顶部放入四个 5 mm 高 L 形定位唇之间（内口 40.8，单边约 0.4 mm）；底面轻贴屏幕，确认 45° 光路方向。不再安装任何棱镜笼架。
5. 观看左侧（+X）插销式侧盖 Ø3.5 杆插入左光轴 Ø3.6 孔至 Ø16.4 头贴轴端；观看右侧（−X）小轮毂定位销穿托盘右侧 USB/后侧（−Y）耳座孔，插进底座右侧 USB/后侧四孔盘，试 15°/28.33°/41.67°/55°；确认倾角增大时 USB/后侧（−Y）下降、棱镜顶部向 −Y（后）倒、按键侧正面抬起。
6. 检查 USB-C 供电/按键/四档/压配/插拔/棱镜不晃；在 docs/print-validation-log.json 填 status:"pass", date 后再跑 --require-physical。

### 实物签核（不能由 DFM 代替）

当前：**pending**（5 项待签：cover-joint-v7.4、upper-prism-shell-fit、insertion-coupon、side-cap-v8.3、full-assembly）。记录文件：`docs/print-validation-log.json`。

## 复跑命令

```powershell
node scripts/print-workflow.mjs --build   # 全链路：Sculta 重建 → 库/3MF → 3 个验证组合 → DFM → 复核
node scripts/print-workflow.mjs --dfm     # 仅刷新 DFM 后复核
node scripts/print-workflow.mjs           # 只复核当前产物并写报告
node scripts/print-workflow.mjs --require-physical # 要求实物签核通过，否则退出码 2
```

产物：本报告写入 `docs/print-workflow-report.md` 与库内 `enclosures/library/waveshare-amoled-216/print-workflow.md`；机器可读状态 `enclosures/library/waveshare-amoled-216/workflow.json`；DFM 原始数据 `docs/sculta-dfm/`。
