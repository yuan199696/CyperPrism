# CyberPrism（赛博棱镜）完整手册

> 本文档保留硬件接线、光学装配、固件原理、场景/元素开发、HTTP API 和完整排障细节。
>
> 新用户请先阅读 **[README.md](README.md)** 完成快速开始和部署；需要深入硬件或二次开发时再回到本文档。

---

## 目录

- [1. 你会得到什么](#1-你会得到什么)
- [2. 物料清单](#2-物料清单)
- [3. 原理：为什么画面会“浮”起来](#3-原理为什么画面会浮起来)
- [4. 接线](#4-接线)
- [5. 安装 Arduino 环境与固件](#5-安装-arduino-环境与固件)
- [6. 电脑端管理界面](#6-电脑端管理界面)
- [7. 光学装配：把画面放进棱镜](#7-光学装配把画面放进棱镜)
- [8. 应用与参数说明](#8-应用与参数说明)
- [9. 固件与通信原理](#9-固件与通信原理)
- [10. HTTP API](#10-http-api)
- [11. 常见问题](#11-常见问题)
- [12. 目录结构](#12-目录结构)

---

## 1. 你会得到什么

- **悬浮显示**：320 × 320 像素的画面，经分光棱镜反射后出现在 30mm 玻璃立方体内部。
- **十个可切换应用**：深海鱼缸、数据雨、曲速星场、脉冲环、NTP 轨道时钟、全息文字、光绘利萨茹、冬雪、线条鱼、棱镜核心（3D）。
- **任意文字 / 图案**：中文、英文、Logo 都可以。浏览器把文字渲染成 320×320 的单色位图，再通过 Wi-Fi 传给开发板。
- **纯前端管理界面**：应用管理由浏览器直连开发板；可选的网页一键烧录由本地 Node 服务完成。支持明暗主题、实时预览、参数调节与一键推送。
- **AI 创意元素**：在 DIY 元素库工具栏用自然语言生成带 JS / C++ / 元素 ID 的矢量元素，可选择自动加入多级分类或下载 `.CPE`；读取当前烧录模组与分辨率自动决定设计画布与质量等级（Waveshare 2.16 AMOLED 为旗舰质量）；默认 DeepSeek，可配置供应商与全局提示词，详见 [8.2 AI 创意元素](#ai-创意元素供应商--全局提示词--自动入库)。
- **断电记忆**：当前应用与文字位图保存在开发板 Flash 里，重新上电自动恢复。
- **设备资源详情**：连接开发板后，在顶栏设备按钮展开的详情里实时显示 RAM / PSRAM / LittleFS / 固件分区的已用百分比与容量，以及芯片型号、主频、Flash 容量，方便判断内存和存储是否吃紧。
- **ESP32 国内镜像**：烧录面板可开关；开启后 ESP32 核心与工具链优先走 `dl.espressif.cn`，国内源失败会自动回退官方源，适合国内网络。
- **模组系列 / 驱动预设**：烧录面板按乐鑫官网「模组系列」分组（ESP32-S / ESP32-C / ESP32-E / ESP32-H / ESP32 / ESP8266，共 14 个系列），每个系列再用 PSRAM 开关选择是否带 PSRAM；显示驱动与分辨率完全独立，任意驱动可配 8 种分辨率。
- **网页一键烧录**：自动安装 arduino-cli、开发板核心和 TFT_eSPI，检测串口、配置屏幕与 Wi-Fi、编译并上传，无需打开 Arduino IDE。

> 项目按 **320 × 320** 的方形 ST7796 面板设计。如果你的屏是 320 × 480 的长条屏，需要同时改固件 `SCR_H` 和前端画布尺寸，见[常见问题](#11-常见问题)。

---

## 快速开始（30 分钟版）

| 步骤 | 做什么 | 去哪里看 |
|---|---|---|
| 1 | 按图接 8 根线：`SCL→D5`、`SDA→D7`、`CS→D8`、`DC→D3`、`RES→D2`、`BLK→3V3`、`3V3→VCC`、`GND→GND` | [第 4 节](#4-接线) |
| 2 | 安装 Arduino IDE、ESP8266 3.x、TFT_eSPI | [5.1](#51-安装-arduino-ide-与-esp8266-支持) |
| 3 | 修改 `firmware/CyberPrism/config.h` 里的 Wi-Fi，选择 NodeMCU 1.0 / 4MB (FS:2MB)，上传 | [5.3](#53-修改-wi-fi) |
| 3' | **或者**：不装 Arduino IDE，直接点网页右上角「烧录固件」→ 安装工具链 → 填参数 → 一键烧录 | [6.7](#67-一键烧录无需-arduino-ide) |
| 4 | 串口 115200 看到 IP；浏览器打开 `http://IP/api/status` 能返回 JSON | [5.5](#55-上传) |
| 5 | 在项目根目录 `npm start`，打开 `http://localhost:3000`，连接设备，推送应用 | [第 6 节](#6-电脑端管理界面) |
| 6 | 把屏幕放进棱镜，关灯，从侧面看 | [第 7 节](#7-光学装配把画面放进棱镜) |

---

## 2. 物料清单

| 物料 | 规格 | 说明 |
|---|---|---|
| 开发板 | NodeMCU 1.0 / ESP-12F（安信可） | 4MB Flash，2.4GHz Wi-Fi；也支持 ESP32 Dev Module / DOIT / S3 |
| 屏幕 | 1.54 吋 IPS 方形，ST7796，320×320，SPI | 常见 8 针：VCC/GND/SCL/SDA/RES/DC/CS/BLK |
| 分光棱镜 | 30 × 30 × 30 mm 立方体分光棱镜 | 45° 介质膜，约 50% 反射 / 50% 透射 |
| 杜邦线 | 母对母 8 根 | 尽量短，20cm 以内 |
| 电源 | USB 5V（电脑 / 充电头） | 背光约 100mA，建议 1A 以上电源 |
| 遮光材料 | 黑色哑光卡纸 / 黑色绒布 / 黑色电工胶带 | 吸收透射光、遮住模块边缘漏光 |
| 可选 | 3D 打印支架 / 亚克力底座 | 让屏幕、棱镜、观察方向固定 |

**几个容易忽略的点：**

1. **1.54 吋是“对角线”**。320×320 方形面板的有效显示区约 **27.7 × 27.7 mm**，可以完整落在 30mm 棱镜的底面内。
2. 但**屏幕模块的 PCB 通常比有效区大**（约 40 × 40 mm）。安装时让玻璃有效区对准棱镜底面，PCB 从旁边伸出去即可，不需要把整块 PCB 塞进 30mm 里。
3. 模块边缘、排线、背光边框会漏光。用黑色胶带或黑绒布把棱镜底面四周包一圈，只留下有效显示区，效果会干净很多。
4. 分光棱镜是光学件，尽量**捏侧面、不要摸通光面**；有指纹时用镜头布 + 少量无水乙醇轻轻擦拭。

---

## 3. 原理：为什么画面会“浮”起来

分光棱镜由两块直角棱镜胶合而成，胶合面镀了 45° 分光膜。它同时做两件事：

- **约 50% 的光被反射**，改变方向，进入你的眼睛；
- **约 50% 的光透射**，继续向前，从另一面射出。

把屏幕水平放在棱镜底面、发光面朝上；你从棱镜的侧面水平看进去：

1. 屏幕像素向上发光；
2. 光线在 45° 分光膜上反射，转向你的眼睛；
3. 你的大脑沿着反射光“往回看”，会认为光来自分光膜后面的某个位置；
4. 这个位置就是屏幕关于 45° 面的**镜像**——一块竖立在棱镜内部的“虚像”。

因为棱镜是透明的，你同时能看到玻璃边缘和内部空间，于是虚像看起来像**悬浮在玻璃里**。屏幕是黑底、内容是高亮像素时，黑色部分几乎不发光，反射里只有图案本身，悬浮感最强。

![光路原理](docs/optics.svg)

这也解释了几个使用要点：

- **环境越暗，玻璃越“消失”**。开灯时棱镜表面会反射房间，悬浮感变弱。
- **黑底比白底好**。白底会把整块玻璃照亮，看起来像一块发光的板子。
- **反射会左右镜像**。所以固件默认开启 `MIRROR_X`，文字工作台默认开启“棱镜镜像”，让悬空文字读起来是正的。
- **虚像距离由几何决定**，不需要调焦；眼睛自然对焦在棱镜表面附近即可。

---

## 4. 接线

> 下面是默认的 **NodeMCU + ST7796** 接线。使用其它模组或屏幕时，可在网页烧录面板分别选择模组系列、PSRAM 开关、显示驱动与分辨率，默认 GPIO 见 [模组系列 / 显示驱动预设](#模组系列--显示驱动预设)。

![接线图](docs/wiring.svg)

### 4.1 引脚对照表

| ST7796 模块 | NodeMCU 丝印 | ESP8266 GPIO | 作用 |
|---|---|---|---|
| VCC | 3V3 | — | 3.3V 供电 |
| GND | GND | — | 地，必须共地 |
| SCL / SCK | D5 | GPIO14 | SPI 时钟 |
| SDA / MOSI | D7 | GPIO13 | SPI 数据（主出从入） |
| RES / RST | D2 | GPIO4 | 屏幕复位 |
| DC / RS | D3 | GPIO0 | 数据 / 命令选择 |
| CS | D8 | GPIO15 | 片选 |
| BLK / LED | 3V3 | — | 背光正极（常亮） |

> 不同模块的丝印可能是 `SCK/CLK`、`MOSI/SDI`、`RST`、`RS`、`LED/BL`，按功能对应即可。14 针模块多出来的 `MISO/SDO`、触摸引脚（`T_CLK`、`T_CS`、`T_DIN`、`T_DO`、`T_IRQ`）**全部不接**。

### 4.2 每一步在做什么

1. **VCC / GND**：给屏幕供电。ST7796 是 3.3V 逻辑。如果模块自带 5V→3.3V 稳压芯片（板上通常有一颗小芯片和电感），VCC 也可以接 NodeMCU 的 `VIN`（USB 5V）；否则接 `3V3`。
2. **SCL / SDA**：SPI 的时钟和数据。ESP8266 的硬件 SPI 固定在 `D5/GPIO14` 和 `D7/GPIO13`，所以这两根不要换。
3. **CS**：片选。拉低时屏幕才接收数据。接 `D8/GPIO15`。
4. **DC**：告诉屏幕“接下来的是命令还是像素数据”。接 `D3/GPIO0`。
5. **RES**：上电复位。接 `D2/GPIO4`。有些模块可以把 RES 直接接 3V3，但接 GPIO 更可靠。
6. **BLK**：背光 LED 正极。直接接 `3V3` 时背光常亮，亮度由固件做软件调光。背光电流约 100mA，NodeMCU 的 3V3 稳压器通常够用；如果出现屏幕闪烁、板子重启，改用外部 3.3V 1A 电源并共地。

### 4.3 接线顺序（建议）

1. **拔掉 USB**，不要带电插拔。
2. 先接 `GND`，再接 `3V3`。
3. 接 SPI 四根：`SCL → D5`、`SDA → D7`、`CS → D8`、`DC → D3`。
4. 接 `RES → D2`。
5. 最后接 `BLK → 3V3`。
6. 检查一遍有没有插错排、有没有 5V 接到信号脚。
7. 插 USB，板载蓝色 LED 应该亮起。

### 4.4 关于 D8 / GPIO15 的启动问题

ESP8266 启动时要求 `GPIO15` 为低电平。屏幕的 CS 上电默认是低，所以大多数模块直接接 `D8` 没问题。

如果你的板子**插上屏幕后无法启动**（串口一直输出乱码或反复重启），把 CS 改接到 `D0/GPIO16`，然后修改 `firmware/CyberPrism/config.h`：

```cpp
#define TFT_CS     16   // D0
```

### 4.5 电源注意

- 所有 GND 必须连在一起。
- 信号脚是 3.3V 电平，**不要接 5V**。
- 背光全亮时电流约 100mA，加上 ESP8266 的 Wi-Fi 峰值电流，建议 USB 电源至少 1A。
- 杜邦线太长会导致花屏。先短线测试，稳定后再考虑走线。

### 4.6 2.16 英寸 480×480 AMOLED（CO5300，QSPI）

本项目的第二块参考屏是华夏彩光 **H0216F002AMV0**：2.16 英寸、480RGB×480、驱动 IC **CO5300**、QSPI/MIPI 接口、触摸 IC **CST9220**。当前固件只驱动显示，触摸暂未接入。

#### 接线（ESP32-S3，QSPI 4 线）

| FPC 脚 | 模块信号 | 接到 ESP32-S3 | 说明 |
|---:|---|---:|---|
| 1 | GND | GND | 共地 |
| 2 | TP_INT | GPIO6 | 触摸中断，可选 |
| 3 | TP_RST | GPIO7 | 触摸复位，可选 |
| 4 | TP_SDA | GPIO4 | 触摸 I2C 数据，可选 |
| 5 | TP_SCL | GPIO5 | 触摸 I2C 时钟，可选 |
| 6 | TP_3.3 | 3.3V | 触摸供电；若模块资料标注为输出则留空 |
| 7 | GND | GND | 共地 |
| 8 | IOVCC | 3.3V | 逻辑供电 1.65–3.3V |
| 9 | VCI | 3.3V | DDIC DCDC 供电 2.7–3.6V |
| 10 | VBAT | **3.7–4.5V** | AMOLED 升压输入，不能接 3.3V |
| 11 | VCI_EN | 3.3V | 使能，可接 3.3V 或 GPIO 拉高 |
| 12 | GND | GND | 共地 |
| 13 | MTPPWR | 悬空 | 工厂 MTP 用，正常不接 |
| 14 | RESET | GPIO9 | 屏幕复位，低有效 |
| 15 | CSX | GPIO10 | QSPI 片选 |
| 16 | SDIRDX / QSPI-D0 | GPIO11 | QSPI 数据 0 |
| 17 | DCX / QSPI-D1 | GPIO13 | QSPI 数据 1 |
| 18 | WRX / SCL | GPIO12 | QSPI 时钟 |
| 19 | D(1) / QSPI-D3 | GPIO21 | QSPI 数据 3 |
| 20 | D(0) / QSPI-D2 | GPIO14 | QSPI 数据 2 |
| 21 | TE | GPIO8（可选） | tearing effect，当前固件不依赖 |
| 22 | GND | GND | 共地 |
| 23–30 | MIPI D1P/D1N/CLKP/CLKN/D0P/D0N | 不接 | 使用 QSPI 时不接 MIPI |
| 31 | GND | GND | 共地 |

**上电顺序与电源：**

1. 先接 GND，再接 3.3V（IOVCC / VCI / VCI_EN / TP_3.3）。
2. VBAT 单独提供 **3.7–4.5V**：3.7V 锂电池，或 3.3V→4.2V 升压模块（建议 ≥300mA）。**不要用 ESP32-S3 的 3.3V 引脚直接接 VBAT**。
3. 模块附近加 10µF + 1µF 去耦；VBAT 和 VCI 各一组。
4. 杜邦线尽量短，SCLK/D0–D3 最好等长并靠近 GND；40MHz QSPI 对线长比普通 SPI 更敏感。

#### 在烧录面板里使用

1. 模组系列选 **ESP32-S3**，PSRAM 选 **8MB OPI（N16R8）**；
2. 显示驱动选 **CO5300 AMOLED（QSPI）**；
3. 分辨率会自动固定为 **480×480**（CO5300 面板固定分辨率）；
4. 接线方案保持默认即可，默认 GPIO 就是上表；
5. 颜色顺序选 **RGB**；如果红蓝互换再选 BGR；
6. 按下表确认 `config.h` 生成项：

| 宏 | 值 |
|---|---|
| `CO5300_DRIVER` | 打开 |
| `SCR_W` / `SCR_H` | 320 / 320（逻辑画面，居中） |
| `CO5300_PIN_SCLK` | 12 |
| `CO5300_PIN_D0` | 11 |
| `CO5300_PIN_D1` | 13 |
| `CO5300_PIN_D2` | 14 |
| `CO5300_PIN_D3` | 21 |
| `CO5300_PIN_CS` | 10 |
| `CO5300_PIN_RST` | 9 |
| `LCD_DATA_FREQ` | 40000000（40MHz QSPI） |

#### 驱动实现

- 代码：`firmware/CyberPrism/src/display_amoled.cpp` / `display_amoled.h`；
- 320×320×16bpp 场景帧缓冲放在 PSRAM，居中推送到 480×480 面板；
- 场景先画进 `TFT_eSprite`，再按 16×8 瓦片做哈希，只把变化区域通过 QSPI 推给 CO5300；
- 命令/参数阶段使用单线，像素阶段使用 4 线（`SPI_TRANS_MODE_QIO`）；
- 初始化序列来自模块资料 `ICNA331..O2.txt`：`FE 00`、`C4 80`、`3A 55`、`35 00`、`53 20`、`51 FF`、`63 FF`、`2A/2B`、`36`、`11`、`29`；
- 需要 ESP32-S3 + PSRAM，ESP8266 / 无 PSRAM 的 S3 不支持。

> 该驱动已在 **ESP32 核心 2.0.17** 下编译通过（约 947KB Flash / 109KB RAM），但尚未在你手上的 AMOLED 实机上验证。若上电黑屏，优先检查 VBAT 是否有 3.7V 以上、RESET 是否被拉低、CS/SCLK/D0–D3 是否接对。

> **串口出现 `check_trans_valid ... multi-line and half duplex` 或大量 `polling can't get buslock`**：前者是 QSPI 四线传输没有使用半双工，后者是带 `SPI_TRANS_CS_KEEP_ACTIVE` 的事务没有先持有总线锁。当前 `display_amoled.cpp` 已给 SPI 设备加上 `SPI_DEVICE_HALFDUPLEX`，并在命令+参数、像素写入序列前后显式 `spi_device_acquire_bus()` / `spi_device_release_bus()`，请重新编译并烧录；只按复位键不会更新固件。若修复后仍有花屏/闪屏，把烧录面板的 SPI 频率先降到 20MHz，并缩短 QSPI 排线。

---

### 4.7 Waveshare ESP32-S3-Touch-AMOLED-2.16

这是另一块 2.16 英寸 **480×480 AMOLED**，驱动同样是 **CO5300 QSPI**，但引脚与 4.6 的 H0216F002AMV0 不同。烧录面板已内置专用开发板选项。

| 项目 | 参数 |
|---|---|
| 主控 | ESP32-S3R8，8MB PSRAM，16MB Flash |
| 显示 | 2.16" AMOLED，CO5300，480×480 |
| 触摸 | CST9220（当前固件只驱动显示） |
| 显示接口 | QSPI 四线 |
| 烧录面板选项 | **Waveshare AMOLED 2.16 (CO5300)** |

#### QSPI 接线

| 信号 | GPIO |
|---|---:|
| LCD_SCLK | 38 |
| LCD_SDIO0 / D0 | 4 |
| LCD_SDIO1 / D1 | 5 |
| LCD_SDIO2 / D2 | 6 |
| LCD_SDIO3 / D3 | 7 |
| LCD_CS | 12 |
| LCD_RESET | 39 |

#### 烧录

1. 顶栏 **烧录固件**；
2. 模组选择 **Waveshare AMOLED 2.16 (CO5300)**；
3. 驱动会自动固定为 CO5300，分辨率固定 480×480；
4. 选择 8MB OPI PSRAM；
5. 颜色顺序默认 **RGB**；
6. 一键编译并烧录。

#### 480×480 面板上的场景

现有场景和 `.CPS` 仍按 **320×320** 设计。为兼容全部场景，固件在 480×480 面板中央绘制 320×320 逻辑画面，四周保留黑色边框：

```text
┌──────────────────── 480 ────────────────────┐
│ 80px 黑边                                   │
│        ┌──────── 320×320 场景 ────────┐      │
│        │                              │      │
│        │         CyberPrism           │      │
│        │                              │      │
│        └──────────────────────────────┘      │
│ 80px 黑边                                   │
└─────────────────────────────────────────────┘
```

- 40mm 分光棱镜的可用像面约 73% 屏幕宽度；
- 320/480 = 66.7%，正好落在 40mm 棱镜安全区内；
- 因此不会为了填满 480 而裁掉现有场景；
- 文字帧、场景动画、共创场景库导入的场景都可直接使用；
- 后续如果要制作 **原生 480×480 场景**，可单独增加 480 逻辑渲染模式。

#### 已验证

- 使用 ESP32 核心 3.3.12 + GFX Library 1.7.0 编译通过：Flash 约 1.19MB（38%），RAM 约 101KB（31%）；
- 实机 AMOLED 已正常点亮；
- Waveshare 分支使用 **Arduino_GFX 1.7.0 的 CO5300 QSPI 驱动**（`display_amoled_ws.cpp`），场景仍是 PSRAM 320×320，居中推送到 480×480；
- TFT_eSprite 的 16-bit 像素按字节交换存储，推屏前做 `__builtin_bswap16()` 并批量写入，修正偏蓝/偏紫颜色；
- **Waveshare 预设与其他模组均默认选中左右镜像**；模拟器底部可配置 **圆角遮罩**：位置可选关闭/上/下/左/右/全部（默认关闭），面积滑块 0–20%，按对应屏幕边长计算黑边宽度（上下按高度、左右按宽度），切换场景时自动重置为关闭；作用于最终推屏并随设备保存；自动采用 **原生 480 自适应（铺满）**（480 矢量重绘、非 320 位图放大，铺满屏幕弱化圆角/黑边；Snow 场景约 20fps，80MHz QSPI 约 22–23fps，Waveshare 默认 80MHz、可改回 40MHz；无需勾选；首页模拟器底部另有 **缩放铺满** 开关，默认关闭，开启后按 320×320 场景最近邻放大铺满当前面板，适合其他分辨率/对比但画质较低；缩放已抽成公共显示层，Waveshare/H0216 两个 CO5300 后端和 ESP32-S3 帧缓冲后端共用，目标分辨率取自烧录配置）；自定义文字/位图场景仍受源分辨率限制；镜像方向通过下拉选择关闭/左右/上下/上下左右；“安装方向”通过 `SCREEN_ROTATION` 写入 MADCTL，支持 0°/90°/180°/270°；上下镜像通过“左右镜像 + 额外 180° 旋转”等价实现；
- 生成配置会打开 `CO5300_WAVESHARE`、`CO5300_DRIVER`，并把四线引脚写成 38/4/5/6/7、CS 12、RST 39；场景画布和缩放目标由烧录配置决定（AMOLED 为 `AMOLED_PANEL_W/H`，其他帧缓冲屏为面板 `SCR_W/H`）；当前 Waveshare 2.16 480×480 与 H0216 CO5300 有完整预设，其他尺寸/型号即使开启“缩放铺满”也需要补充驱动、初始化、引脚和分辨率，非正方形屏还需构图/裁切策略，不能自动识别硬件尺寸；
- **必须使用 ESP32 Arduino 核心 3.3.x**；核心 2.0.17 下会出现 `gfx->begin()` 成功、串口有日志、但屏幕不刷新的现象；
> 参考：[Waveshare ESP32-S3-Touch-AMOLED-2.16](https://docs.waveshare.com/ESP32-S3-Touch-AMOLED-2.16)

## 5. 安装 Arduino 环境与固件

> 不想安装 Arduino IDE？可以跳过这一节，直接看 [6.7 一键烧录](#67-一键烧录无需-arduino-ide)。

### 5.1 安装 Arduino IDE 与 ESP8266 支持

1. 安装 [Arduino IDE 2.x](https://www.arduino.cc/en/software)。
2. 打开 **文件 → 首选项 → 其他开发板管理器地址**，填入：

   ```text
   https://arduino.esp8266.com/stable/package_esp8266com_index.json
   ```

3. 打开 **工具 → 开发板 → 开发板管理器**，搜索 `esp8266`，安装 **esp8266 by ESP8266 Community**（3.x 版本）。
4. 打开 **工具 → 管理库**，搜索 `TFT_eSPI`，安装 **TFT_eSPI by Bodmer**。

本项目**不需要** ArduinoJson、FastLED 等其他库。

### 5.2 打开工程

用 Arduino IDE 打开：

```text
firmware/CyberPrism/CyberPrism.ino
```

文件夹里还有：

- `config.h`：Wi-Fi、屏幕尺寸、引脚、镜像方向等全部配置；
- `scenes.h`：AppState、对外绘制 API；`src/scenes/` 下每个场景一个独立文件，`registry.cpp` 统一登记，`scene_gfx.cpp` 提供共享绘制工具；
- `CyberPrism.ino`：启动流程、HTTP 服务、数据持久化。

### 5.3 修改 Wi-Fi

打开 `firmware/CyberPrism/config.h`，把前两行改成你的 **2.4GHz** Wi-Fi：

```cpp
#define WIFI_SSID       "你的WiFi名称"
#define WIFI_PASS       "你的WiFi密码"
```

> ESP8266 不支持 5GHz。手机热点请确认是 2.4GHz 频段。

如果连接失败，开发板会自动开启热点：

- 名称：`CyberPrism`
- 密码：`cyberprism`
- 地址：`http://192.168.4.1`

### 5.4 开发板设置

在 **工具** 菜单里选择：

| 项目 | 值 |
|---|---|
| 开发板 | NodeMCU 1.0 (ESP-12E Module) |
| CPU Frequency | 80 MHz |
| Flash Size | 4MB (FS:2MB OTA:~1019KB) |
| Upload Speed | 115200 |
| Port | 你的 COM 口 |

> Flash Size 必须留出文件系统空间，固件用 LittleFS 保存应用配置和文字位图。`FS:2MB` 或 `FS:1MB` 都可以。

### 5.5 上传

1. 用 USB 连接 NodeMCU。
2. 点击 **上传**。
3. 上传完成后打开 **串口监视器**，波特率 `115200`。
4. 正常会看到：

   ```text
   === CyberPrism ===
   [wifi] connected, IP 192.168.1.23
   [mdns] http://prism.local
   [http] server started
   [app] running Deep Reef @ 12 fps
   ```

5. 屏幕上会先显示启动信息，然后进入默认的深海鱼缸。透过棱镜看，文字可能是镜像的，这是正常的（固件对场景做了镜像，启动信息没有）。

### 5.6 编译不过怎么办

本项目在 `config.h` 里通过 `#define USER_SETUP_LOADED` 直接提供 TFT_eSPI 配置，正常情况下不需要改库文件。

如果你的 TFT_eSPI 版本不认这个宏，出现“找不到 ST7796 驱动 / 引脚重复定义”之类错误：

1. 打开 Arduino 库目录下的 `TFT_eSPI/User_Setup.h`（先备份）；
2. 把 `config.h` 第 4 节的 `#define TFT_*`、`ST7796_DRIVER`、`SPI_FREQUENCY` 等配置复制进去；
3. 在 `config.h` 中注释掉 `#define USER_SETUP_LOADED`；
4. 重新编译。

---

## 6. 电脑端管理界面

### 6.1 启动

需要 Node.js 18 或更高版本。在项目根目录执行：

```bash
npm start
```

然后打开：

```text
http://localhost:3000
```

第一次使用可以直接点右上角的 **新手教程**：里面按“准备 → 接线 → 烧录固件 → 连接设备 → 安装应用”分五步，接线图可以切换开发板 / 屏幕组合，点击任意一根线会高亮两端引脚并解释这根线的作用与原理。

### 6.2 连接开发板

连接入口在**顶栏右侧的设备按钮**（未连接时显示「未连接」）：

- **一键连接**：点击按钮会直接用上次保存的地址连接（首次默认 `http://prism.local`），同时展开连接面板；
- 面板里可修改地址：同一 Wi-Fi 下用 `http://prism.local`（mDNS）或串口打印的 IP，例如 `http://192.168.1.23`；AP 模式用 `http://192.168.4.1`；点“连接”或回车即可；
- **一键断开**：连接后按钮变为“已连接”，点击按钮会展开/收起**连接详情**，详情面板里的“断开”按钮可以一键断开；
- 连接成功后详情里显示：信号强度、剩余内存、渲染帧率、运行时间、Device storage 空间占用、当前正在播放的应用，以及背光亮度滑块。
- 详情里还有一个**帧性能监视**开关（默认关闭）：开启后浏览器会请求开发板串口，固件逐帧打印 `[frame] fps=… render=… push=…`，网页实时把帧率、渲染耗时、推屏耗时显示在设备详情和右侧模拟器里。该功能会占用串口、CPU 与一部分无线带宽，低配置模组可能比较吃力；需先烧录最新固件。打开 USB 串口可能触发 ESP32-S3 复位、Wi-Fi/HTTP 短暂断开，页面会自动等待设备重启并重试最多 15 秒；只有设备明确返回 `/api/perf` 不存在时，才会判定固件不支持。

> **Device storage** 展示设备的空间占用（已用百分比 + 已用 / 总量）：运行内存 RAM、PSRAM（带 PSRAM 的板子才有，帧缓冲也计入）、文件系统 LittleFS、固件程序 App；右上角小标签显示芯片型号、主频和 Flash 容量。

> 这些数值来自开发板 `/api/status` 的实时返回（每 10 秒轮询一次），老版本固件没有对应字段时，空间面板会自动隐藏。`/api/status` 的静态资源字段在设备端缓存（启动、保存配置 / 上传文字位图后刷新），避免轮询时扫描 LittleFS 阻塞蝴蝶动画；固件还返回 `fpsActual` / `renderMs` / `pushMs` / `maxGapMs`（最近一个 4 秒窗口的实测帧率、渲染耗时、推屏耗时和最大帧间隔）用于诊断掉帧。`/api/status` 字段说明见 [10.1](#101-查询)。

> 地址会自动换成开发板返回的 IP 并保存；后续一键连接不再依赖 mDNS，避免 `prism.local` 解析偶尔卡住几十秒、被误判成“连接已断开”。如果路由器重新分配了 IP，重新用 `prism.local` 连一次即可。`prism.local` 打不开时直接用 IP（部分 Windows 环境默认不解析 mDNS）。

### 6.3 推送应用

1. 在应用库里点选一个应用；
2. 点击卡片右上角的**滑杆图标按钮**（悬停提示“设置应用参数”），在参数弹窗里调节数量、速度、帧率、亮度、主色 / 辅色；
3. 点击**首页“屏幕与棱镜模拟”控制区最右侧的圆形推送按钮**（只有图标、没有文字，鼠标悬停会提示“推送到棱镜设备”）。

> 参数较多的应用会把次级选项折叠成一组（例如线条鱼的「水母」默认收起，标题右侧会显示当前水母数量）；点一下分组标题即可展开 / 收起。

> 应用库每页最多显示 **6 个应用**；鼠标在应用区域滚动即可翻页，上/下页之间使用滑动 + 高度过渡动画，不会生硬跳转。下方圆点用于指示当前页，也可以点击切换；搜索或筛选后会自动回到第一页。

推送是即时的：开发板收到 JSON 后立刻切换场景，并把配置写进 Flash。

### 6.4 全息文字

选中“全息文字”后，点击卡片上的滑杆图标打开参数弹窗，里面会出现文字工作台：

- 输入最多 40 个字符，支持换行；
- 字体：Orbitron（科技感）、DM Sans（克制）、JetBrains Mono（终端）；
- 字号、字距、辉光强度；
- **镜像方向**：下拉选择关闭 / 左右镜像 / 上下镜像 / 上下左右镜像，按棱镜反射方向选择；所有模组（含 Waveshare AMOLED）默认左右镜像；
- 下方预览是“你透过棱镜看到的样子”。

点击推送时，浏览器会：

1. 把文字渲染到 320×320 画布；
2. 按亮度阈值打包成 **1bpp 位图**（12,800 字节）；**设备位图会关闭文字辉光并使用更高阈值**，只保留清晰字形，避免辉光把相邻文字连成蓝色色块；网页预览仍保留辉光效果；
3. `POST /api/frame` 把位图传给开发板；
4. 开发板保存到 LittleFS，并叠加扫描线与偶发横向撕裂。

> 全息文字依赖固件中的 `bitmap` 场景。烧录固件时即使没有勾选“全息文字（位图）”，构建也会自动把它加入场景清单，避免文字推送后黑屏。文字推送只发送 `/api/frame`，由固件内部切换到 bitmap 场景并保存参数，不再额外发送 `/api/app`，因此对旧固件也保持兼容。bitmap 场景为静态画面，固件每 1.5 秒做一次整屏自恢复重绘，避免首帧或差异推屏偶发漏刷后一直黑屏。

中文不需要在开发板上装字库，因为文字是浏览器渲染好的像素。

### 6.5 在参数弹窗里直接推送

点击卡片上的滑杆按钮打开参数弹窗，调好参数后点击 **推送到棱镜设备**：浏览器会用当前参数直接推送并关闭弹窗；未连接设备时会提示先连接。此前保存在浏览器 `localStorage` 里的“我的应用”预设仍然保留，可以在“我的”筛选里继续使用或删除。

### 6.6 明暗主题

右上角太阳 / 月亮按钮切换。首次访问会跟随系统的 `prefers-color-scheme`，之后记住你的选择。

### 6.7 一键烧录（无需 Arduino IDE）

如果你不想安装 Arduino IDE，可以直接在网页里编译并烧录。烧录由本机的 Node 服务调用 `arduino-cli` 完成；应用管理本身仍然是浏览器直连开发板。

1. 在项目根目录运行 `npm start`，打开 `http://localhost:3000`。
2. 点击右上角的 **烧录固件**。
3. **第一次使用**：点击 **安装 / 修复工具链**。程序会自动下载：
   - arduino-cli
   - ESP8266 开发板核心
   - TFT_eSPI 库

   合计约 200–500MB（取决于开发板核心），只需安装一次；右侧日志会显示下载与安装进度。
4. 用 USB 连接 NodeMCU。在下方 **USB 串口驱动** 卡片查看状态：`OK` / `READY` 表示驱动正常；`MISSING` 时在「驱动类型」下拉选择对应驱动后点 **安装驱动**（会弹 UAC），装完拔插一次 USB，再点 **刷新端口**。也可以直接手动输入 `COM3` 或 `/dev/ttyUSB0`。
5. 填写 Wi-Fi 名称 / 密码，并配置模组与屏幕：
   - **模组系列**：按乐鑫官网系列分组选择（ESP32-S / ESP32-C / ESP32-E / ESP32-H / ESP32 / ESP8266），再按模组实际情况打开/关闭 **PSRAM** 开关；会自动套用默认 GPIO、FQBN 和需要安装的核心；
   - **ESP32 核心版本**：ESP8266 模组不显示；C2 / C6 / H2 需要 ≥ 3.0.7，C5 / C61 需要 4.0.0，选择模组时会自动提示并切换；
   - **显示驱动**与**分辨率**：完全独立选择，任意驱动可配任意分辨率，每个分辨率选项都标注尺寸（如 `320×320（1.54″ IPS）`）；
- **编译场景**：列表实时读取场景库（含自定义场景与最新改名 / 标签），支持关键字搜索，可多选要编译进固件的场景，默认全部；未选中的场景不会编译，固件更小；
   - **Wi-Fi 名称**可以直接输入，也可以点输入框右侧的扫描按钮，从电脑当前扫描到的列表里选择；列表会标注信号、加密方式与频段，ESP8266 / ESP32 只支持 2.4GHz；
- Wi-Fi 名称和密码会缓存在浏览器 localStorage 中，刷新页面后自动回填；共用电脑时请注意清理浏览器数据。
   - **安装方向**：0° / 90° / 180° / 270°；
   - **棱镜镜像**、**BGR / RGB**、**IPS 反相**、**SPI 频率**；
   - 展开 **接线方案 / 高级参数** 可以选择「按模组默认」、CS→D0，或自定义 GPIO；
   - 点 **预览生成的 config.h** 可以在日志区查看最终写入固件的配置（密码会隐藏）。
6. 点击 **一键编译并烧录**。编译完成后会自动通过 USB 上传，开发板重启后按新的 Wi-Fi 配置联网。
7. 如果只想生成固件，点 **仅编译**，完成后点日志下方的 **下载 .bin**。

注意：

- 烧录时请关闭 Arduino IDE / 串口监视器，并保持 USB 连接。
- `arduino-cli` 安装在项目 `.tools/`，ESP8266 核心与 TFT_eSPI 安装到系统的 Arduino 数据目录（例如 Windows 的 `%LOCALAPPDATA%\Arduino15`）；编译缓存在 `.build/`。这些目录都已加入 `.gitignore`，`.build/CyberPrism/config.h` 会包含 Wi-Fi 密码，请不要提交或分享。
- 烧录接口只接受**本机**请求；从局域网其他设备打开页面时只能管理应用，不能烧录。
- 首次自动下载失败（GitHub 访问较慢）时，可以自行安装 `arduino-cli` 并加入 PATH，或设置环境变量 `ARDUINO_CLI_PATH` 指向可执行文件，然后手动执行：

  ```bash
  arduino-cli core update-index --additional-urls https://arduino.esp8266.com/stable/package_esp8266com_index.json
  arduino-cli core install esp8266:esp8266 --additional-urls https://arduino.esp8266.com/stable/package_esp8266com_index.json
  arduino-cli lib install TFT_eSPI
  ```

  重启 `npm start` 后刷新页面即可。也可以在每个工具行点 **复制链接** 下载官方文件，再用 **本地安装**。

- 安装开发板核心会写入用户的 Arduino 数据目录（例如 Windows 的 `%LOCALAPPDATA%\Arduino15`），不会修改项目文件。
- 第 5 节的 Arduino IDE 流程仍然保留，适合需要改代码或排查编译问题的场景。

#### 工具链逐项安装 / 本地安装

工具链三行都支持独立操作：

| 按钮 | 作用 |
|---|---|
| 复制链接 | 复制该工具的官方下载地址（CLI 是直接压缩包；Core 是发布页；TFT_eSPI 是 ZIP） |
| 命令安装 | 复制该工具的安装命令，可自己在终端执行 |
| 安装 / 修复 | 只安装这一个工具；已安装时按钮显示“修复”，会重新下载 / 安装 |
| 本地安装 | 选择提前下载好的官方文件，上传到本地服务并执行安装 |

**命令安装**复制的内容：

- arduino-cli：按当前系统生成下载、解压、验证命令（Windows 为 PowerShell，macOS/Linux 为 curl + tar）；
- 开发板核心：`arduino-cli core update-index` + `core install`，使用当前选择开发板对应的 package index；
- TFT_eSPI：`arduino-cli lib install TFT_eSPI`。

核心和库的命令需要先把 `arduino-cli` 加入 PATH；如果剪贴板不可用，命令会自动显示在右侧日志里。

本地安装支持的文件：

- **arduino-cli**：官方 release 的 `.zip` / `.tar.gz`，或 `arduino-cli` 可执行文件；
- **开发板核心**：ESP8266 用官方 `esp8266-<version>.tar.bz2`，ESP32 用官方 `esp32-<version>.zip`。程序会生成一个本地 package index，把核心包指向你上传的文件；如果编译工具链（xtensa / esptool）还没安装，仍会联网下载；
- **TFT_eSPI**：库的 `.zip`（GitHub 的 Download ZIP 即可）。

本地安装时，右侧日志会显示：

- 上传文件在电脑上的完整路径和大小；
- 解压 / 复制 / `arduino-cli` 安装命令；
- 核心安装还会显示版本、SHA-256、本地索引地址和本地包地址。

TFT_eSPI 和开发板核心的安装 / 本地安装需要先有 arduino-cli；CLI 未安装时按钮会禁用。可以先 **本地安装** CLI，再装其他工具。

官方下载地址：

- arduino-cli：https://github.com/arduino/arduino-cli/releases/latest
- ESP8266 core：https://github.com/esp8266/Arduino/releases/latest
- ESP32 core：https://github.com/espressif/arduino-esp32/releases/latest
- TFT_eSPI：https://github.com/Bodmer/TFT_eSPI/archive/refs/heads/master.zip

> 每次下载工具时，日志都会打印实际使用的下载链接和执行命令，方便排查网络问题。所有安装 / 本地安装任务共用右侧日志与进度条。

> **`arduino-cli core install` 会下载什么？** 它不是下载一个文件，而是读取 package index，把「核心本体 + 编译工具链」一起装好。以 ESP8266 3.1.2 为例（Windows）：核心 `esp8266-3.1.2.zip` 约 37.5MB，xtensa gcc 工具链约 68MB，mkspiffs / mklittlefs / python3 等约 7MB，合计约 110–130MB；安装到 `%LOCALAPPDATA%\Arduino15\packages\esp8266`。只手动下载核心 zip 并用「本地安装」时，核心本体来自你的文件，但编译工具链如果本机没有，arduino-cli 仍会联网下载。完全离线可以在有网络的电脑上执行一次安装，然后把整个 `Arduino15/packages/esp8266` 目录和 `package_esp8266com_index.json` 复制过去。

#### 手动安装时文件放在 Arduino15 的哪里

以 Windows 默认路径 `%LOCALAPPDATA%\Arduino15`（PowerShell 里是 `$env:LOCALAPPDATA\Arduino15`）为例，完整目录应长这样：

```text
Arduino15\
├── package_esp8266com_index.json          # 包清单，放在 Arduino15 根目录
└── packages\
    └── esp8266\
        ├── hardware\
        │   └── esp8266\
        │       └── 3.1.2\                 # esp8266-3.1.2.zip 解压到这里
        │           ├── boards.txt
        │           ├── platform.txt
        │           ├── cores\
        │           ├── libraries\
        │           ├── variants\
        │           ├── bootloaders\
        │           └── tools\             # 核心自带 SDK / signing / ld 脚本
        └── tools\                         # 外部工具链，不是核心里的 tools
            ├── xtensa-lx106-elf-gcc\
            │   └── 3.1.0-gcc10.3-e5f9fec\
            │       ├── bin\               # xtensa-lx106-elf-g++.exe 在这里
            │       ├── include\
            │       └── lib\
            ├── mkspiffs\
            │   └── 3.1.0-gcc10.3-e5f9fec\
            │       └── mkspiffs.exe
            ├── mklittlefs\
            │   └── 3.1.0-gcc10.3-e5f9fec\
            │       └── mklittlefs.exe
            └── python3\
                └── 3.7.2-post1\
                    └── python.exe / python3.exe
```

关键点：

- **核心版本目录**是 `packages/esp8266/hardware/esp8266/3.1.2`，`boards.txt`、`platform.txt` 必须直接在这个目录下。如果解压后多了一层 `esp8266-3.1.2/`，把里面的内容上移一层。
- **外部工具链**的目录名来自 package index 的 `toolsDependencies`：
  - `xtensa-lx106-elf-gcc` / `3.1.0-gcc10.3-e5f9fec`
  - `mkspiffs` / `3.1.0-gcc10.3-e5f9fec`
  - `mklittlefs` / `3.1.0-gcc10.3-e5f9fec`
  - `python3` / `3.7.2-post1`
- 每个工具解压后，`bin\`（编译器）或 `mkspiffs.exe` / `python.exe` 要直接位于对应版本目录下；如果多了一层同名文件夹，同样上移。
- `hardware/.../3.1.2/tools` 是核心自带的 SDK / 脚本；`packages/esp8266/tools` 才是 xtensa 编译器、python 等外部工具，两个不要混。
- 索引文件放 `Arduino15\package_esp8266com_index.json`；版本号和工具版本以索引里的 `platforms[].version`、`toolsDependencies` 为准。
- macOS 路径是 `~/Library/Arduino15`，Linux 是 `~/.arduino15`，内部结构相同。
- 最稳妥的离线方式：在有网电脑上执行一次安装，复制整个 `Arduino15\packages\esp8266` 和索引 JSON 到目标电脑，不要手动搬 zip 文件。

#### 模组系列 / 显示驱动预设

烧录面板提供三个下拉框和一个开关：**模组系列**、**显示驱动**、**分辨率**，以及 **PSRAM** 开关；选择 ESP32 系列时，工具链的 **ESP32 core** 标题旁会多出 **国内镜像** 开关（同一行，不影响右侧按钮）。

模组系列与乐鑫官网的「模组系列」分组一致：

- **ESP32-S**：ESP32-S31 · ESP32-S3 · ESP32-S2
- **ESP32-C**：ESP32-C6 · ESP32-C61 · ESP32-C5 · ESP32-C3 · ESP32-C2
- **ESP32-E**：ESP32-E22
- **ESP32-H**：ESP32-H4 · ESP32-H21 · ESP32-H2
- **ESP32**：ESP32
- **ESP8266**：ESP8266

> S31 / E22 / H4 / H21 / C5 / C61 是较新的系列，官方 Arduino 核心尚未全部提供对应开发板。面板会先列出来并提示所需核心版本，选中后如果当前核心还不支持，编译时会给出明确错误。

切换模组系列时：

- 自动套用该芯片的默认 GPIO、引脚限制、FQBN 与需要安装的核心；
- **PSRAM 开关**：由用户根据模组实际情况自行判断；点开关旁的 **?** 按钮会弹出 3 条说明（怎么判断、PSRAM 的作用、S3 开启时的 OPI 配置）。ESP32-S3 打开时按 8MB OPI（N16R8 / WROOM-2）编译并开启帧缓冲加速，关闭时按 4MB Flash、回退直绘；ESP32 / S2 打开时使用 `PSRAM=enabled`（WROVER）；不支持的系列会禁用开关。
- **怎么判断模组有没有 PSRAM**：看型号里的 `R2` / `R8` 后缀（如 N16R8 = 16MB Flash + 8MB PSRAM，N8R2 = 8MB Flash + 2MB PSRAM），也可以看模组丝印，或看串口启动日志 / 设备状态里的 PSRAM 容量。**PSRAM 的作用**：给 ESP32-S3 当屏幕帧缓冲，开启后只推变化区域，线条鱼约 43fps；没有 PSRAM 会自动回退直绘（约 14fps）。
- 需要更高版本核心的系列会提示并自动选好版本（C2 / C6 / H2 需要 ≥ 3.0.7，C5 / C61 及新系列需要 4.0.0）；
- 工具链里的核心行、安装按钮、本地安装、复制命令都指向对应核心。

**编译场景**从场景库实时读取（包括自定义场景），可多选，默认全部：

- 支持按**名称 / 标签 / 分类 / 场景 ID** 搜索，搜索后点「全选匹配」即可只编译匹配项；
- 未选中的场景不会把 `.cpp` 编译进固件，可减小固件体积；
- 切换应用时如果当前保存的场景未编译，固件会自动回退到第一个已编译场景，不会黑屏；
- 选择会保存在浏览器里，下次打开沿用；默认（没有保存过）为全部场景。

显示驱动与分辨率**互相独立**，不再强制绑定：

- 驱动：ST7796 / ILI9341 / ST7789 / ST7735 / ILI9488 / GC9A01；
- 分辨率：320×320（1.54″ IPS）、320×480（3.5″ / 4.0″）、480×320（3.5″ 横屏）、240×320（2.4″ / 2.8″）、240×240（1.3″ IPS / 圆形 1.28″）、170×320（1.9″ IPS）、128×160（1.8″）、80×160（0.96″ IPS）；
- 任意驱动可以配任意分辨率；编译时写入对应的 `xxx_DRIVER` 驱动宏与 `SCR_W / SCR_H`；
- ST7796 + 320×320 仍保留「GRAM 480 行 + `TFT_Y_OFFSET`」的特殊处理，其它组合按 `SCR_W × SCR_H` 生成；
- 驱动和分辨率各自记住上次选择，切换其中一个不会重置另一个；
- 非 320×320 屏幕：场景会按分辨率适配，全息文字 320×320 位图等比缩放并居中；应用库预览仍按 320×320 设计。

常用接线（BLK 接 3V3，所有 GND 共地，3.3V 逻辑；面板选「按模组默认」时使用下表引脚）：

| 模组系列 | SCLK | MOSI | CS | DC | RST |
|---|---|---|---|---|---|
| ESP8266 | D5 | D7 | D8 | D3 | D2 |
| ESP32 | 18 | 23 | 15 | 2 | 4 |
| ESP32-S2 | 36 | 35 | 34 | 33 | 38 |
| ESP32-S3 | 12 | 11 | 10 | 9 | 8 |
| ESP32-C3 | 4 | 6 | 7 | 10 | 5 |
| ESP32-C2 / ESP8684 | 4 | 5 | 6 | 7 | 10 |
| ESP32-C6 | 6 | 7 | 10 | 11 | 15 |
| ESP32-H2 | 4 | 5 | 7 | 8 | 10 |
| ESP32-C5 / C61 | 4 | 5 | 6 | 7 | 8 |

> ESP32-S31 沿用 S3 默认引脚，ESP32-E22 沿用 ESP32 默认引脚，ESP32-H4 / H21 沿用 H2 默认引脚；这些新系列目前仅作占位，实际接线请以官方数据手册为准。

接线时注意这些 GPIO 不能拿来做屏幕信号（校验也会拦下）：

| 芯片 | 不能使用 | 原因 |
|---|---|---|
| ESP8266 | GPIO6–11 | 接内部 SPI Flash |
| 经典 ESP32 | GPIO6–11、GPIO34–39 | Flash 专用 / 34–39 只能输入 |
| ESP32-S2 | GPIO26–32、GPIO19–20 | Flash / 原生 USB |
| ESP32-S3 | GPIO19–20、GPIO26–37 | 原生 USB / Flash / PSRAM |
| ESP32-C3 | GPIO12–17、GPIO18–19 | Flash / 原生 USB |
| ESP32-C2 / ESP8684 | GPIO11–17 | Flash |
| ESP32-C6 | GPIO12–13、GPIO24–30 | 原生 USB / Flash |
| ESP32-H2 | GPIO26–27 | 原生 USB |
| ESP32-C5 | GPIO12–17 | Flash |
| ESP32-C61 | GPIO12–17、GPIO24–30 | Flash / PSRAM |

> **ESP32-S3 想开帧缓冲加速**：模组系列选 **ESP32-S3**，并打开 **PSRAM** 开关；FQBN 会自动带 `FlashSize=16M,PSRAM=opi`，固件据此自动开启「PSRAM 帧缓冲 + 变化区域 DMA 推屏」，线条鱼约 43fps、深海鱼缸约 30fps、冬雪约 30fps（40MHz SPI 实测），比普通直绘快 2–3 倍且几乎无整屏闪烁。关闭 PSRAM 也能跑，只是没有帧缓冲加速。方案细节见 [9.6 ESP32-S3 帧缓冲 + DMA 推屏](#96-esp32-s3-帧缓冲--dma-推屏性能优化)。

> **ESP32-S3 烧录口怎么选**：优先用板子上标着 **UART / COM** 的 USB 口（CH340 / CH343 等桥接芯片，能自动复位、也能看串口日志）。如果只用标着 **USB** 的原生 USB 口：板子预装固件若启用了 TinyUSB，esptool 无法自动复位，第一次烧录需要**按住 BOOT 键 → 点一下 RESET / RST → 松开 BOOT** 进入下载模式；本项目固件默认不启用 USB CDC，烧录完成后原生 USB 口不会出现在串口列表里，所以日常还是建议插 UART 口。

支持的显示驱动：

| 驱动 | 驱动宏 |
|---|---|
| ST7796 | `ST7796_DRIVER` |
| ILI9341 | `ILI9341_DRIVER` |
| ST7789 | `ST7789_DRIVER` |
| ST7735 | `ST7735_DRIVER` |
| ILI9488 | `ILI9488_DRIVER` |
| GC9A01 | `GC9A01_DRIVER` |

支持的分辨率（与驱动自由组合）：

| 分辨率 | 典型屏幕 |
|---|---|
| 320×320 | 1.54″ IPS（本项目默认） |
| 320×480 | 3.5″ / 4.0″ |
| 480×320 | 3.5″ 横屏 |
| 240×320 | 2.4″ / 2.8″ |
| 240×240 | 1.3″ IPS / 圆形 1.28″ |
| 170×320 | 1.9″ IPS |
| 128×160 | 1.8″ |
| 80×160 | 0.96″ IPS |

注意：

- ESP32 核心默认使用 **2.0.17**（轻量版，约 800MB），支持 ESP32 / S2 / S3 / C3；也可在烧录面板「ESP32 核心版本」下拉切换 3.0.7 / 3.3.13 / 4.0.0（4.0.0 是「统一核心」、需约 2.3GB）。**ESP32-C2 / C6 / H2 模组需要 ≥ 3.0.7，C5 / C61 需要 4.0.0**，选择这些模组时面板会自动切换并提示。各版本差异与离线文件清单见下文 [ESP32 核心版本与离线文件](#esp32-核心版本与离线文件)。

- **ESP32 国内镜像**：选择 ESP32 系列后，工具链中 **ESP32 core** 标题旁会出现「国内镜像」开关；开启后 ESP32 核心与工具链改用 `package_esp32_index_cn.json` + `dl.espressif.cn`，安装版本自动带 `-cn` 后缀（如 `2.0.17-cn`、`3.3.13-cn`）。如果国内源安装失败，会自动回退官方 `package_esp32_index.json` 和官方版本重试；arduino-cli、TFT_eSPI 和 ESP8266 仍走官方源。
- **ESP32 高性能显示**：固件在**经典 ESP32** 上会自动 `initDMA()` 启用 SPI DMA；烧录面板的 SPI 频率默认 **40 MHz（短线）**。ESP32-S3 开启 PSRAM 帧缓冲时，`SPI_FREQUENCY` 与 `LCD_DATA_FREQ` 都会写入你选择的频率（不再自动降频）；这块 ST7796 实测 40MHz 更稳，若 80MHz 黑屏请手动改回 40MHz。ESP8266 无此能力，最高 40 MHz。
- **SPI 模式**：下拉支持模式 0 / 1 / 2 / 3（对应 SPI_MODE0–SPI_MODE3）。多数屏幕用模式 0；部分 ST7796 需要模式 3。
- **ESP32-S3 帧缓冲加速（推荐）**：TFT_eSPI 2.5.44 在 S3 上调用 `initDMA()` 后普通 SPI 写会失效，因此 S3 走另一条路线：
  - 场景先画进 **PSRAM 里的 320×320 帧缓冲**（纯内存绘制，不占用 SPI）；
  - 每帧按 16×8 瓦片做哈希，只把发生变化的区域用 **ESP-IDF SPI Master + DMA** 推到屏幕，静态背景只在第一帧发送；
  - TFT_eSPI 只负责面板初始化，像素传输由固件里的 `src/display_s3.cpp` 接管；SPI 数据频率与烧录面板选择一致（默认 40MHz；这块 ST7796 实测 40MHz 更稳，80MHz 可能黑屏）。
  - 实测（N16R8 + 8MB PSRAM，320×320）：**线条鱼 ≈ 43fps（渲染 10ms + 推屏 10ms）、深海鱼缸 ≈ 30fps（渲染 14–15ms + 推屏 15–17ms）、冬雪 ≈ 30fps（渲染 15ms + 推屏 12–13ms）**，相比之前的 14fps 直绘提升 2–3 倍，且只更新变化区域，肉眼几乎看不到整屏闪烁。
  - 关于 60fps：320×320×16bpp = 200KB/帧，40MHz SPI 实测带宽约 4.4MB/s，整帧就要 45ms（≈22fps），所以「全帧 60fps」在 40MHz 下物理上做不到；本方案通过局部刷新把每帧数据降到十几 KB～几十 KB，才把帧率拉到 30–44fps。若需要更高帧率，需要更短的排线在 60/80MHz 下验证（当前面板实测 80MHz 黑屏）。
  - 没有 PSRAM 的 S3（N4 / MINI-1 等模组）会自动回退到原来的直绘路径；ESP8266 / 经典 ESP32 不受影响。
  - 完整方案（架构图、代码位置、`USE_FRAMEBUFFER` / `LCD_DATA_FREQ` 开关、性能数据、60fps 边界、调试方法）见 [9.6 ESP32-S3 帧缓冲 + DMA 推屏](#96-esp32-s3-帧缓冲--dma-推屏性能优化)。
- 颜色顺序、IPS 反相、安装方向、镜像仍可在参数里调整；不同批次模块可能需要微调。
- 接线预设可选 **按模组默认** 或 **自定义**；日志会显示最终使用的 GPIO。
- 固件已加入 ESP8266 / ESP32 条件编译；第 4 节的接线图是默认的 NodeMCU 示例，其他模组按上表或面板默认值接线。
- ST7735 等部分模块如果偏移/花屏，可能需要在 TFT_eSPI 里调整 `TAB_COLOUR`；本项目默认 0。

#### 本地工具缓存目录：优先用本地 zip，缺失再联网

烧录面板的 **本地工具缓存** 支持选择一个目录（系统文件夹窗口，或直接输入路径）。这个路径是**运行 `npm start` 这台电脑上的本地路径**，不是浏览器上传，所以 100MB 级的工具包不会被重复上传。

服务端会扫描目录顶层的 `zip / tar.gz / tar.bz2 / exe / json` 文件，安装时按文件优先级处理：

- **arduino-cli**：优先使用 `arduino-cli*.zip` / `arduino-cli*.tar.gz` / `arduino-cli.exe`；没有才从 GitHub 下载。
- **开发板核心（ESP32）**：直接用 Windows 自带的 `tar` 把本地 zip 解压到 arduino-cli 的数据目录（`Arduino15/packages/esp32/...`），绕开下载器。**本地有的文件用本地，本地没有的会自动联网下载**；其中 mkspiffs / mklittlefs / openocd 下载失败也不影响编译和烧录（只用于文件系统或调试）。
- **开发板核心（ESP8266）**：优先使用 `<package>-<version>.zip`，并用目录里的工具 zip 生成一个本地 package index；本地找不到的工具会从依赖里剔除，无需联网补齐。
- **TFT_eSPI**：优先使用 `TFT_eSPI*.zip`（`lib install --zip-path`）；没有才联网安装。
- 可选的 `package_esp8266com_index.json` / `package_esp32_index.json` 也可以放进目录；完全离线时用它来解析版本和工具依赖。
- 文件名最好和官方索引里的 `archiveFileName` 一致；核心也支持按 `esp8266-<version>.zip` / `esp32-<version>.zip` 识别版本。
- 选中的目录会保存到 `.tools/cache-dir.json`，重启服务后仍生效。
- 安装日志里以 `[本地缓存]` / `[离线安装]` 开头的行会显示实际使用的目录、核心和工具；被跳过的工具会明确列出（不影响编译与烧录）。

例如目录里放好：

```text
D:\ArduinoZIP\
├── arduino-cli_1.6.0_Windows_64bit.zip
├── esp8266-3.1.2.zip
├── i686-w64-mingw32.xtensa-lx106-elf-e5f9fec.220621.zip
├── i686-w64-mingw32.mkspiffs-7fefeac.220621.zip
├── i686-w64-mingw32.mklittlefs-30b7fc1.220621.zip
├── python3-3.7.2.post1-embed-win32v2a.zip
├── TFT_eSPI-master.zip
└── package_esp8266com_index.json
```

然后打开烧录面板 → 选择目录 / 输入路径 → 扫描 → 正常点击安装或烧录即可。日志会显示哪些文件来自本地、哪些仍从网络下载。

#### ESP32 核心版本与离线文件

arduino-esp32 的 **4.0.0** 是「统一核心」：一个平台同时打包了 ESP32 / S2 / S3 / C3 / C5 / C6 / H2 / P4 全部芯片的编译器与预编译库，工具链总下载量约 **2.3GB**（光是 riscv 工具链就 919MB）。对只需要标准 ESP32（如 NodeMCU-32S）的场景，这些大多用不上。

- **ESP32 国内镜像**：烧录面板可开关；开启后 ESP32 核心与工具链优先走 `dl.espressif.cn`，国内源失败会自动回退官方源重试；版本会自动带 `-cn` 后缀，适合国内网络。

| | 2.0.17（默认） | 4.0.0（统一核心） |
|---|---|---|
| 总下载量 | 约 813MB | 约 2.3GB |
| 支持芯片 | ESP32 / S2 / S3 / C3 | ESP32 全系列（S2/S3/C3/C5/C6/H2/P4） |
| 标准 ESP32 编译必需 | 约 385MB | 约 640MB |
| riscv 工具链 | 245.9MB | 919.3MB |

**2.0.17 离线文件清单（Windows，保持原始文件名放入缓存目录）：**

标准 ESP32（NodeMCU-32S）编译 + 烧录必需（约 385MB）：

| 文件 | 大小 |
|---|---|
| [esp32-2.0.17.zip](https://github.com/espressif/arduino-esp32/releases/download/2.0.17/esp32-2.0.17.zip) | 242.9 MB |
| [xtensa-esp32-elf-gcc8_4_0-esp-2021r2-patch5-win32.zip](https://github.com/espressif/crosstool-NG/releases/download/esp-2021r2-patch5/xtensa-esp32-elf-gcc8_4_0-esp-2021r2-patch5-win32.zip) | 113.1 MB |
| [xtensa-esp-elf-gdb-11.2_20220823-i686-w64-mingw32.zip](https://github.com/espressif/binutils-gdb/releases/download/esp-gdb-v11.2_20220823/xtensa-esp-elf-gdb-11.2_20220823-i686-w64-mingw32.zip) | 22.2 MB |
| [esptool-v4.5.1-win64.zip](https://github.com/espressif/arduino-esp32/releases/download/2.0.7/esptool-v4.5.1-win64.zip) | 6.3 MB |
| [mkspiffs-0.2.3-arduino-esp32-win32.zip](https://github.com/igrr/mkspiffs/releases/download/0.2.3/mkspiffs-0.2.3-arduino-esp32-win32.zip) | 0.2 MB |
| [x86_64-w64-mingw32.mklittlefs-c41e51a.200706.zip](https://github.com/earlephilhower/esp-quick-toolchain/releases/download/3.0.0-gnu12/x86_64-w64-mingw32.mklittlefs-c41e51a.200706.zip) | 0.3 MB |

如需**完全离线**（避免安装时联网补下其他芯片的工具），再补这 5 个（约 428MB）：

| 文件 | 大小 |
|---|---|
| [xtensa-esp32s2-elf-gcc8_4_0-esp-2021r2-patch5-win32.zip](https://github.com/espressif/crosstool-NG/releases/download/esp-2021r2-patch5/xtensa-esp32s2-elf-gcc8_4_0-esp-2021r2-patch5-win32.zip) | 78.5 MB |
| [xtensa-esp32s3-elf-gcc8_4_0-esp-2021r2-patch5-win32.zip](https://github.com/espressif/crosstool-NG/releases/download/esp-2021r2-patch5/xtensa-esp32s3-elf-gcc8_4_0-esp-2021r2-patch5-win32.zip) | 78.8 MB |
| [riscv32-esp-elf-gcc8_4_0-esp-2021r2-patch5-win32.zip](https://github.com/espressif/crosstool-NG/releases/download/esp-2021r2-patch5/riscv32-esp-elf-gcc8_4_0-esp-2021r2-patch5-win32.zip) | 245.9 MB |
| [riscv32-esp-elf-gdb-11.2_20220823-i686-w64-mingw32.zip](https://github.com/espressif/binutils-gdb/releases/download/esp-gdb-v11.2_20220823/riscv32-esp-elf-gdb-11.2_20220823-i686-w64-mingw32.zip) | 22.4 MB |
| [openocd-esp32-win32-0.12.0-esp32-20230921.zip](https://github.com/espressif/openocd-esp32/releases/download/v0.12.0-esp32-20230921/openocd-esp32-win32-0.12.0-esp32-20230921.zip) | 2.6 MB |

> GitHub 直连较慢时，可在上面任意链接前加 `https://gh-proxy.com/` 前缀走镜像下载（如 `https://gh-proxy.com/https://github.com/espressif/...`）。

> **下载策略**：本地缓存目录里有的 zip 直接使用；没有的会自动从官方地址下载。核心包、编译器、esptool 是编译/烧录的硬性依赖，缺一个就会回退其他安装方式；mkspiffs / mklittlefs / openocd 若下载失败会跳过并提示，不影响编译和烧录。

#### 任务恢复与停止

- 刷新浏览器后重新打开 **烧录固件**，会自动恢复当前正在运行的任务，显示阶段、日志和状态；任务进行中关闭按钮会暂时禁用。
- 日志下方有 **停止任务**：会终止下载请求以及编译 / 上传子进程，任务状态变为 `CANCELLED`，之后可以重新安装。
- 如果点击安装时提示“已有任务”，面板会尝试自动恢复该任务；恢复后可以直接查看日志或停止。
- 服务端在停止请求 3 秒后做兜底清理，避免某个卡住的 Promise 一直占用任务槽。

#### USB 串口驱动

NodeMCU 常见的 USB 转串口芯片有两种：

- **CH340 / CH341**（USB VID `1A86`）：大多数 NodeMCU；
- **CP2102 / CP210x**（USB VID `10C4`）：部分开发板。

烧录面板的「开发板端口」下方会自动检测并显示：

| 状态 | 含义 |
|---|---|
| `OK` | 已识别到设备，驱动正常 |
| `READY` | 驱动包已安装，等待插入开发板 |
| `MISSING` | 检测到设备但驱动未安装（错误代码 28），下拉会自动选中对应驱动 |
| `NO DEVICE` | 没有检测到 CH340 / CP210x 设备 |

在「驱动类型」下拉里选择 **CH340 / CH341** 或 **CP210x**，再点 **安装驱动**，程序会下载官方驱动并调用 Windows `pnputil` 安装；点 **驱动官网** 可跳转对应官方下载页。CH343 / CH9102、FT232 / FTDI、PL2303 不支持网页静默安装，点「官网安装」或「驱动官网」会打开官方下载页。检测到驱动已安装时不再显示安装按钮，只保留「驱动官网」链接。

安装时会弹出 **UAC 管理员确认**，点“是”；完成后拔插一次 USB，再点 **重新检测**。

官方手动下载地址：

- CH340 / CH341（WCH）：[CH341SER.ZIP 官方下载](https://www.wch-ic.com/downloads/ch341ser_zip.html)
- CP210x（Silicon Labs）：[CP210x VCP Drivers](https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers)
- CH343 / CH9102（WCH）：[CH343SER.ZIP 官方下载](https://www.wch-ic.com/downloads/CH343SER_ZIP.html)
- FT232 / FTDI：[FTDI VCP Drivers](https://ftdichip.com/drivers/vcp-drivers/)
- PL2303（Prolific）：[Prolific 驱动下载](https://www.prolific.com.tw/US/ShowProduct.aspx?p_id=225&pcid=41)

> CP210x 的官方直链在部分网络/区域可能返回 403。此时页面会在日志里提示，请打开上面的 Silicon Labs 官方页面手动下载安装；Windows 10/11 有时也会通过 Windows Update 自动装好 CP210x。

Windows 也可以在 **设备管理器 → 端口 (COM 和 LPT)** 手动确认：

- `USB-SERIAL CH340 (COM3)` / `Silicon Labs CP210x ... (COM3)`：正常；
- 带黄色感叹号的 `USB2.0-Serial` / `CP2102 USB to UART Bridge`：通常就是缺驱动。

Linux / macOS 通常已内置 `ch341` / `cp210x` 驱动，直接插上即可；macOS 老版本如果识别不到，可以到 WCH / Silicon Labs 页面下载对应系统驱动。

> 换了驱动仍然没有端口：确认 USB 线支持数据传输（不是纯充电线），并直接插电脑主板 USB 口，不要经过无源 Hub。

### 6.8 屏幕与棱镜模拟器（原理）

屏幕和棱镜还在快递路上时，也可以在网页里看到应用“跑起来”的样子。**“屏幕与棱镜模拟”位于首页应用库右侧，高度与卡片列表（最高一页）一致、宽度随之加宽**：可拖动旋转、滚轮缩放、双击复位，并跟随当前选中的应用与参数实时更新。

光学原理（为什么画面会浮起来）见 [3. 原理](#3-原理为什么画面会浮起来)；这一节说明模拟器怎么在网页里复现它。

它和实机的关系是：**同一套场景引擎，在本地重新渲染一遍**，不是视频，也不是读取设备截图。

#### 画面从哪里来

1. 每个应用在 `web/js/scenes.js` 里都有一个 Canvas 渲染器，和固件里的 C++ 场景一一对应；
2. 模拟器在离屏的 `320 × 320` 画布上，按当前参数逐帧绘制；
3. 这张纹理同时贴到两个地方：**1.54″ 实体屏幕**和**棱镜内部的悬空像**。

所以看到的是“这段代码在 320×320 上运行会是什么样”。

#### 为什么要用正交投影

玻璃立方体和倾斜的屏幕都是 3D 物体。模拟器使用**正交投影**（orthographic）而不是透视投影：

- 先让每个顶点绕 Y 轴旋转 `yaw`、绕 X 轴旋转 `pitch`；
- 再直接丢掉 z，投影到屏幕坐标。

正交投影有一个关键好处：任何 3D 平面投影后仍然是**平行四边形**，正好可以用 Canvas 2D 的仿射矩阵（`setTransform` + `drawImage`）把 320×320 纹理贴上去，不需要做逐像素透视校正。

#### 玻璃立方体怎么画

- 立方体有 8 个顶点、6 个面；每个面先算平均深度，按 **从远到近** 排序；
- 面用低透明度的蓝白色渐变填充并描边，多层叠加后就有了玻璃的厚度感；
- 悬空像是插在立方体内部的一块平面（z ≈ 0.18），排在背面之后、正面之前绘制，于是会“透过玻璃”看到它；
- 6 条棱再单独用高亮线条加 `shadowBlur` 描一遍，形成玻璃边缘的亮线；
- 最外层叠加径向辉光，以及一层模糊、加色的画面副本，模拟玻璃内部的散射与光晕。

#### 屏幕模组怎么摆

- 1.54″ 模组是一块绕 X 轴倾斜 **55°** 的平面，放在棱镜前下方，对应“屏幕斜对棱镜、光被 45° 分光膜反射”的实机结构；
- PCB、屏幕凹陷、安装孔、FPC 座和排线都在同一个 3D 坐标系里投影，所以旋转视角时它们保持刚性关系，不会各自飘动；
- 屏幕纹理按屏幕四角做仿射映射，再叠加 1px 扫描线、黑色亮度遮罩和一层玻璃反光渐变。

#### 交互与物理量的对应

| 操作 | 模拟器里发生什么 |
| --- | --- |
| 拖动 | 改变 `yaw / pitch`，整个装置一起转；松手带惯性 |
| 滚轮 | 改变投影缩放 `zoom`（0.6–1.7） |
| 双击 | 回到 45° 默认视角 |
| 亮度滑块 | 屏幕纹理叠加黑色遮罩，悬空像同步变暗 |
| 电源 | 停止绘制纹理，只保留玻璃与反光，模拟熄屏 |
| 光路 | 打开从屏幕到棱镜的加色光锥 |
| 正视 / 45° / 俯视 | 设定目标角度，逐帧插值过去 |
| 鼠标移动 | 玻璃高光跟随指针，模拟环境反射 |

默认会缓慢自转，拖动后停止。

#### 它有多“真”，哪里不真

- 真：几何比例（30mm 棱镜、1.54″ 屏幕）、45° 分光后的悬浮位置、黑底成像特性，以及画面内容，都与实机一致；
- 真：连上开发板后，底部的 SIGNAL / FREE HEAP 来自设备 `/api/status`，不是编造的数据；
- 不真：不读取设备实际 framebuffer，也不会反映设备端的真实帧率、撕裂、色偏或坏点；画面是本地按同一套场景引擎重绘的近似结果。

#### 性能

- 只在弹窗打开时运行 `requestAnimationFrame`，约 30fps；
- 设备像素比上限为 2，`ResizeObserver` 跟随窗口尺寸；
- 场景先画在 320×320 的离屏画布，再贴两次，GPU 合成开销很小。

### 6.9 数据流向

```text
浏览器 ──HTTP──► ESP8266 (192.168.x.x)
   │                    ▲
   │                    │ USB / 编译 / 上传（可选）
   └── 静态页面 ── Node.js ──► 本地 arduino-cli
```

- Node.js 默认只提供 `web/` 静态文件，不代理应用数据；
- 浏览器直接访问开发板，所以**电脑和开发板必须在同一局域网**；
- 可选的“一键烧录”在本地 Node 进程里完成，需要 USB 连接和工具链；
- 所有数据都在本地，没有云端。

---

## 7. 光学装配：把画面放进棱镜

### 7.1 摆放

1. 屏幕水平放置，发光面朝上。
2. 把 30mm 分光棱镜轻轻放在屏幕有效区上方，让 **27.7mm 的有效显示区**落在棱镜底面内。
3. 从棱镜的**侧面**水平看进去，眼睛高度大致对准棱镜中心。
4. 缓慢旋转棱镜，找到一个反射最亮、重影最少的角度。立方体分光棱镜通常四个侧面都可以，选最干净的一面。

正确的光路是：

- 屏幕在棱镜底面；
- 45° 分光膜从左下到右上（从你的观察侧看）；
- 反射光水平进入你的眼睛；
- 透射光从另一面射出。

如果画面很暗、几乎看不到，先把房间灯关掉，亮度调到 100%，再换一个侧面观察。

### 7.2 遮光

- 棱镜的**出光面**（透射光射出的那一面）贴黑色哑光纸或黑绒布，吸收另外 50% 的光，避免它照到墙上形成光斑。
- 屏幕模块的 PCB、排线、背光边框用黑色胶带遮住，防止漏光从棱镜边缘透出来。
- 棱镜四周可以围一圈黑绒布，减少环境反射。
- 底座用黑色亚光材料，别用镜面或白色。

### 7.3 镜像与方向

- 默认 `MIRROR_X 1`：场景会左右翻转，适合透过棱镜观看。
- 文字工作台的“棱镜镜像”默认开启。
- 如果悬空文字是反的：检查“棱镜镜像”是否开启；或改 `config.h` 里的 `MIRROR_X`。
- 如果画面上下颠倒：改 `SCREEN_ROTATION` 为 `2`。
- 如果你暂时不装棱镜、只想直接看屏幕：把 `MIRROR_X` 改成 `0`，文字镜像也关掉。

### 7.4 视觉优化

- 内容用**黑底 + 单一高亮色**，悬浮感最好。
- 鱼缸、星场这类全屏动态场景，建议亮度 80–100%。
- 文字类内容可以适当降低亮度，避免玻璃边缘出现光晕。
- 观看距离 20–40cm，正对棱镜侧面，效果最稳定。
- 环境光越暗，虚像越像“凭空出现”。

---

## 8. 应用与参数说明

| 应用 | 固件 type | 可调参数 | 说明 |
|---|---|---|---|
| 深海鱼缸 | `SCENEEeMxo8uE5y2P4hBG` | 鱼群 2–10、海草 2–8、速度、帧率、亮度、主/辅色 | 深水渐变与斜射光柱、起伏沙床、岩石 / 珊瑚 / 海星、摇摆海草、小丑鱼 / 蓝倒吊 / 霓虹灯 / 神仙鱼、水母、气泡与浮游微粒，偶尔有一条鲸鲨缓缓掠过 |
| 数据雨 | `SCENEdegiidFCIYCfbiAC` | 速度、帧率、亮度、主/辅色 | 下坠的数据块、亮头、网格、偶发横向撕裂 |
| 曲速星场 | `SCENEjTm4iEQPVMTQ57AL` | 星点 30–110、速度、帧率、亮度、主/辅色 | 从中心向外扩散的星轨 |
| 脉冲环 | `SCENEScLpaeMPzXljojqD` | 速度、帧率、亮度、主/辅色 | 48 格刻度、扩散圆环、雷达扫描点 |
| 全息文字 | `SCENE6C51xGadLFrGw9uM` | 文字、字体、字号、字距、辉光、镜像、帧率、亮度、主/辅色 | 浏览器生成 1bpp 位图；固件叠加扫描线 / 故障 |
| 轨道时钟 | `SCENEGeFKdm82VvdUw6mv` | 帧率、亮度、主/辅色 | NTP 校时，七段数字，时区 +8 |
| 光绘利萨茹 | `SCENEVAKL0sWuPHNaMN3V` | 速度、帧率、亮度、主/辅色 | 专用 C++ 示例场景：三条利萨茹光绘曲线 + 呼吸光点 |
| 冬雪 | `SCENErv3MPfBj2phg18gn` | 雪花数量 20–140、飘落速度、积雪厚度 0–100、积满自动清除、林间小屋、帧率、亮度、主/辅色 | 雪山与两层松林、冷月与星空、月光下的雪坡、远处一间亮着暖窗的小木屋；雪片分三层飘落，落地后慢慢积厚，可调雪花数量与速度 |
| 棱镜核心（3D） | `SCENEPrismCore3D2026X` | 速度、帧率、亮度、主/辅色 | 二十面体晶体、反向旋转内层八面体、三层轨道、星尘、核心脉冲与四角 HUD，分类为 `3D` |\n| 线条鱼 | `SCENEl24HEbzIIXvDOKob` | 鱼群 2–10（大鱼 + 小鱼群）、气泡 0–40、水母 0–8、水母类型（普通 / 发光 / 随机）、水母颜色（单色 / 渐变 / 随机，渐变可自选两色）、水母大小范围、速度、帧率、亮度、主/辅色 | 摆动脊线勾出的霓虹线稿鱼（体色沿身体渐变、分叉细尾、背鳍 / 侧线 / 眼睛），成群小鱼掠过，上浮气泡与浮游微粒，深水光柱，偶尔有一尾巨型线鱼从远景缓慢滑过；可选水母：伞盖一收一放、触手缓慢摆动，支持发光水母与渐变 / 随机配色，体积在设定范围内随机；**按键喂食**：设备 **BOOT / IO18** 短按撒一把鱼食，**BOOT 长按**撒一大把；网页点击「喂食」或按 `F`（`Shift+F` 大把）；**一键羽绒服**：设备 **IO18 长按** / 网页 `J` / 参数面板按钮。中间 PWR 键仍切已保存场景 |
| 呼吸蝴蝶 | `SCENEBflyHoloFull2026` | 蝴蝶大小（16–160，默认 120）、速度、帧率、亮度，以及蝴蝶元素同款全套配置（振翅频率 / 呼吸周期 / 翅膀透明 / 主体亮度 / 翼缘辉光 / 发光粒子五项参数 / 八部件配色与渐变轴） | 全屏 1:1 呼吸蝴蝶（96 粒子状态池）；Waveshare AMOLED 自动启用 QMI8658 倾斜跟随 / 摇一摇快扇、BOOT 短按切辉光 / 长按切镜像，并自动按 40 行条带推屏；其他板型自动退回普通帧缓冲与慢速合成摆动 |

> 深海鱼缸是**整帧重绘**场景（320×320×RGB565 约 200KB/帧），需要 ESP32 / ESP32-S3 才能跑满 12fps，所以应用卡片上只标注了这两块板；ESP8266 会在应用库筛选里被隐藏。

> 另外固件里仍保留 `custom` 运行时图元引擎，随应用 JSON 的 `custom` 字段下发，详见 [8.2](#82-diy-应用工作室)。

**默认帧率**：烧录面板默认 30 fps，写入 `DEFAULT_FPS`，作为未指定 fps 时的兜底；应用参数里的渲染帧率会覆盖它（如线条鱼 45、鱼缸/冬雪 30、文字 10、时钟 5）。ESP8266 通过 SPI 全屏刷新的带宽有限，帧率过高不会更流畅，反而会让网页控制变慢。

**颜色**：主色用于主体，辅色用于高光 / 秒针 / 环。背景固定为黑色，这是悬浮效果的关键。

### 8.1 应用目录（apps/，可插拔）

管理界面里的每个应用都是项目根目录 `apps/` 下的一个独立文件夹，核心代码里不再写死应用列表：

```text
apps/
├── _kit.js              # 共享绘图工具：W/H、clamp、rgba、base、hud、sevenSeg
├── elements/            # 元素库：按分类组织，每个元素一个独立模块
│   ├── index.js
│   ├── basic/           # 基础图形：圆点 / 圆环 / 横线 / 十字
│   ├── nature/          # 自然：气泡 / 水草 / 星星 / 月亮 / 雪花 / 山脊 / 松树
│   ├── effects/         # 特效：光晕 / 光绘 / 数据雨 / 粒子环 / 刻度环 / 粒子时钟 / 音乐频谱环 / 雪夜堆雪人 / 秋日落叶树 / 键盘打字
│   ├── creatures/       # 生物：各种鱼 + 水母 + 蝴蝶
│   │   └── fish/        # 每种鱼一个文件：clownfish.js / tang.js / tetra.js / angel.js / linefish.js
│   └── architecture/    # 建筑：小屋
├── aquarium/
│   └── SCENEEeMxo8uE5y2P4hBG.js
├── rain/
│   └── SCENEdegiidFCIYCfbiAC.js
├── starfield/
├── rings/
├── text/
└── clock/
```

每个场景应用文件 `<sceneUid>.js` 默认导出一个应用对象，浏览器预览、应用卡片、棱镜模拟器都会直接用它；非场景类应用仍可使用 `app.js`：

```js
import { clamp, rgba, base, hud } from '../_kit.js';

export default {
  id: 'rain',
  order: 2,                          // 应用库排序
  type: 'SCENEdegiidFCIYCfbiAC',     // 推送到设备时使用的场景 UID
  sceneId: 'rain',                   // 仅用于卡片展示的场景 ID
  name: '数据雨',
  en: 'Data Rain',
  category: 'motion',                // motion / text / system
  boards: ['esp8266', 'esp32', 'esp32s3'],  // 适配的开发板（可多选）
  badge: 'STREAM',
  glyph: '<svg …></svg>',
  tagline: '下坠的数据块与撕裂扫描',
  defaults: { fps: 16, brightness: 100, fg: '#8CFF5A', accent: '#26F7FF', speed: 1.2 },
  controls: [
    { key: 'speed', label: '下落速度', min: 0.3, max: 2.4, step: 0.1, suffix: '×' },
  ],
  createScene(ctx, params) {
    return {
      draw(now, dt) { /* 在 320×320 的 2D context 上绘制 */ },
      setParams(next) { /* 参数变化 */ },
    };
  },
};
```

- 服务端扫描 `apps/*/<sceneUid>.js`（兼容 `app.js`），通过 `GET /api/apps` 返回列表，页面启动时动态 `import()` 加载；**新增或删除文件夹后刷新页面即可**，不需要改 `catalog.js` / `scenes.js` / `app.js`。
- 目录名建议与 `id` 一致；以 `_` 或 `.` 开头的目录会被忽略（`_kit.js` 就是共享工具）。
- `order` 控制同一场景下的应用排序；**整个首页应用库的顺序由绑定场景的排序号决定**（在场景管理里设置，见 [8.3](#83-场景管理标签与首页搜索)）。
- `category` 支持自定义：内置分类是 `motion` / `text` / `system`，写其他值（例如 `水族`）时会自动在应用库筛选条里多出一个对应的筛选项。
- `boards` 声明适配的开发板标签（`esp8266` / `esp32` / `esp32s3`，可多选）作为应用元数据保留，但**首页应用库不再显示 ESP8266 / ESP32 / ESP32-S3 这三个开发板筛选 chip**；应用卡片本身也不显示该标签。“屏幕与棱镜模拟”底部显示的是绑定场景的“适配模组”（在场景管理里维护，见 [8.3](#83-场景管理标签与首页搜索)）。
- 应用模块可以继续引用 `/js/text.js` 等现有工具，例如全息文字应用就用它生成 1bpp 位图。
- **固件限制**：设备上的场景是编译进 `firmware/CyberPrism/src/scenes/` 的 C++ 实现。新应用如果要在真实屏幕上显示，`type` 需要填写对应固件场景的 UID（`sceneUid`），或者自己新增一个场景模块并重新烧录；否则它只会在网页预览和模拟器里运行。

### 8.2 DIY 场景工作室

右上角 **DIY 场景** 打开工作室，不写代码也能组合出一个真实的 C++ 场景文件：

- **元素库**按分类提供 30 个元素包：**基础图形**（圆点 / 圆环 / 横线 / 十字）、**自然**（气泡 / 水草 / 星星 / 月亮 / 雪花 / 山脊 / 松树）、**特效**（光晕 / 光绘 / 数据雨 / 粒子环 / 刻度环 / 彩色粒子时钟 / 音频律动频谱环 / 雪夜堆雪人 / 秋日落叶树 / 键盘打字）、**生物**（小丑鱼 / 蓝倒吊 / 霓虹灯 / 神仙鱼 / 线条鱼 / 水母 / 蝴蝶 / 橡皮泥鱼群）、**建筑**（小屋）；其中 **水草、星星、雪花、山脊、松树、数据雨、粒子环、刻度环、小屋** 直接复用对应内置场景的绘制方案（深海鱼缸 / 冬雪 / 数据雨 / 脉冲环）；**蝴蝶** 为新增的程序化生物元素（kind 19 / `creatures&ButterflyHolo001`），移除了参考工程里的 IMU 倾斜 / 按键 / 全屏条带逻辑，改为元素参数与固定呼吸 / 振翅节律；JS 元素与固件 C++ 元素包同步；**元素数量不设上限**，可以按画面需要自由堆叠。每个元素都有**唯一 ID**，JS 的 `meta.uid` 与 C++ 的 `EL_UID_*` 宏使用同一个值，格式为 `<分类路径>&<16 位数字/大小写字母>`（子路径之间也用 `&` 连接，例如 `creatures&fish&m4g6A16nGYGkqOqC`）；**每个元素都是一个独立模块**：JS 侧在 [apps/elements](apps/elements)（例如基础图形 `basic/dot.js`、自然 `nature/snow.js`、生物 `creatures/fish/clownfish.js`、建筑 `architecture/house.js`），由 [apps/elements/index.js](apps/elements/index.js) 统一注册；固件侧在 [elements](firmware/CyberPrism/src/scenes/elements) 下按同样分类一一对应（例如 [nature/snow.h](firmware/CyberPrism/src/scenes/elements/nature/snow.h)），生成的 C++ 场景通过 [scene_elements.h](firmware/CyberPrism/src/scenes/scene_elements.h) 聚合调用；aquarium / linefish 场景的网页预览也已改为引用同一元素库，网页与烧录后设备共用同一套造型；
- **蝴蝶元素（kind 19）**：参考 `D:/project/AI/cyper-prism-scene/butterfly` 的「呼吸蝴蝶」实现。翼型控制点取自参考的 UP0/DN0/UP1/DN1，采样为 17 点；四片翼膜按翼根→翼尖做深靛→宝蓝→亮青渐变，外圈有暗色翼缘带与青色辉光描边，翼面有 5 / 4 条放射翅脉，上、下翼缘各有 4 颗白斑；身体由分段腹部、胸节、头节与复眼构成，两根二次贝塞尔触角带发光末端。动画叠加 1.05Hz 振翅（后翅相位滞后 0.16rad）与 4.6s 呼吸（亮度、开合、辉光同步变化），并在下扑时从翼缘洒落发光星点。DIY 参数对齐参考控制面板：**振翅频率**（1.05Hz）、**呼吸周期**（4.6s）、**翅膀透明**（0.55）、**亮度**（235）、**翼缘辉光**开关；**发光粒子**开关、**粒子密度**（26/s）、**粒子寿命**（1.8s）、**粒子尺寸**（3.2）、**粒子初速**（95）、**粒子辉光**（1.10）；**部件配色**提供前翅 / 后翅 / 翅脉 / 暗边 / 翼缘光 / 白斑 / 身体 / 触角八个部件，各自可设**单色 / 三停渐变**、三格颜色与**渐变轴**（翼面：沿展 / 弦向 / 对角；身体：头尾 / 左右 / 对角；触角：根→尖）；另有 **大小**（16–160，默认 88）、**速度**、**相位**、**X / Y**。默认配色直接采用参考工程 BPAL（前翅 `#05061F → #2E80FE → #39C9FE`、后翅 `#05061F → #2670FA → #37C1FE`、翅脉 `#080F24`、暗边 `#040B26`、翼缘光 `#42C8FF`、白斑 `#6CD0F6`、身体 `#080C14 → #080D16 → #0A101B`、触角 `#6EDEFF`）。C++ 实现 `elButterfly()` 位于 `firmware/CyberPrism/src/scenes/elements/creatures/butterfly.h`，与 `apps/elements/creatures/butterfly.js` 保持同源几何 / 配色 / 动画；配置以 99 个 float 的 `bflyCfg[]` 传入，`elements.h` 已统一收录。
- **蝴蝶的完整设备能力**：`butterfly_live.cpp` 提供共享 96 颗状态化粒子池（下扑阶段按密度从翼缘发射，随后按屏幕坐标做速度阻尼、上浮、寿命淡出与闪烁；固定数组、运行期不分配内存），以及 IMU / BOOT 的自动探测。Waveshare ESP32-S3-Touch-AMOLED-2.16 上自动启用 **QMI8658**（0x6B / SDA15 / SCL14）：面板倾斜跟随（滚转 + 俯仰压缩 + bob，限幅一阶平滑）、摇一摇（>1.75g，1.2s 受惊快扇，冷却 900ms）；**BOOT**（GPIO0）短按切换翼缘辉光、长按 ≥600ms 切换水平镜像（300ms 冷却）。探测不到 IMU 时自动使用参考工程的慢速合成摆动；非 Waveshare 板型不占用可能被显示总线使用的 GPIO0。内置全屏场景 **呼吸蝴蝶**（`SCENEBflyHoloFull2026`）复用同一元素与运行时，在 Waveshare 原生 480×480 下自动以 12×40 行条带推送；在缩放填充 / 遮罩 / 其他板型下自动退回普通帧缓冲。
- **首页场景参数（含蝴蝶大小）**：「呼吸蝴蝶」场景的首页调参面板与 DIY 蝴蝶元素共用同一套配置（**蝴蝶大小 `bflySize`（16–160，默认 120）**、`bflyFlapHz` / `bflyBreathS` / `bflyAlpha` / `bflyBright` / `bflyHalo` / 发光粒子六项 / 八部件的 `Mode` / `Axis` / `C0..C2`），网页预览与模拟器实时更新：内置场景的 `draw()` 直接按 `bflySize` 缩放，自定义场景把大小写回第 5 列 `size`。推送到设备时把 99 项 float 拼成 `bflyCfg` CSV、同时附带 `bflySize` 随应用 JSON 下发；固件保存到 `AppState.bflyCfg` / `AppState.bflySize` 并在场景 `enter` 时解析，`elButterfly()` 通过 `bflyLiveSizeOverride()` 应用全局尺寸，调整大小与配置无需重新烧录。对于只含一只蝴蝶元素的 DIY 自定义场景（如「全息蝴蝶」），首页也会自动把元素面板同款配置与大小合并进场景调参面板：默认值从 `@scene-spec` 的蝴蝶扩展参数与元素 `size` 读取，修改后网页预览 / 模拟器实时更新；推送的 `bflyCfg` / `bflySize` 会作为全局覆盖，让生成好的 C++ 场景无需重新编译就能采用首页参数。含多只不同配置蝴蝶的场景不自动加这套面板，保留各自生成时配置与大小；旧端未下发 `bflySize` 时回退到场景源码里的默认大小（内置场景 120）。
- **参考工程三元素（clay-fish / particle-clock / music-ring，不新增首页场景）**：元素库新增 **橡皮泥鱼群**（kind 20 / `creatures&ClayFishHolo001`）、**彩色粒子时钟**（kind 21 / `effects&ParticleClock001`）、**音频律动频谱环**（kind 22 / `effects&MusicRing001`），均可在 DIY 中单独或组合使用。配置与参考 `index.html` 对应：鱼群——数量、鱼的大小、游动速度、亮度、鱼食数量、分层视差、倾斜重力、晃动惊散、元素镜像、四槽配色（每槽单色/渐变，主色+渐变第二色，渐变轴头→尾 / 背→腹）；粒子时钟——亮度、重力倍率、粒子留存、跟随系统时间、元素镜像；频谱环——亮度、频谱响应、基环半径、显示歌词、歌词字号、歌词颜色、元素镜像、演示曲目。**当其中任一元素被单独做成 DIY 场景并上架时**，首页调参面板会自动合并该元素的全部配置（同时保留场景的帧率、亮度、速度等通用项）：修改会写回 `@scene-spec`，网页预览/模拟器实时更新；推送会附带 `elemKind`（1 鱼群 / 2 时钟 / 3 频谱环）与 `elemCfg` CSV，固件 `element_scene_cfg.*` 通过 `elemCfgGet()` 覆盖生成代码里的默认配置数组，无需重新生成或编译场景。支持含**恰好一个可配置元素**的场景；含多个可配置元素的场景不自动加面板，保持生成时配置。频谱环的网页预览仍使用参考网页的 120BPM 模拟频谱（浏览器读不到设备 SD）；微雪 Waveshare 真机上启用真实音乐播放（见下条）。鱼群 / 时钟在设备上可读取已有 IMU 倾斜 / 摇一摇。元件的通用位置与范围仍由 `x / y / size` 控制（默认 size 160 铺满 320 逻辑画布）。
- **真机音乐播放与「音乐到 SD 卡」**：Waveshare 板启用 ES8311 + I2S0（MCLK 42 / BCLK 9 / LRCK 45 / DOUT 8 / PA 46）与 TF 卡 SPI3（CLK 2 / MOSI 1 / MISO 3 / CS 41），从 SD `/music` 播放 MP3（Helix 解码器）、WAV PCM16 与 FLAC（vendored microFLAC 流式解码，原生 `.flac`，4–32-bit / 单双声道 / 8–48kHz），读取同名歌词：优先 `.lrc`，兼容 `.txt`（LRC 时间戳或纯文本；纯文本按曲目时长自动均分每句时间；同名两种格式存在时取较新者），用真实 PCM 做 64 段 FFT 驱动频谱与节拍，并同步曲名、序号、进度、当前 / 下一句歌词（完整 7542 字形 GB2312 字模，任意常用中文 LRC 可显示）。最多 64 首（FAT32 SD 卡，曲库 `/music`），按路径排序自动续播；VBR MP3 时长按首帧估算；WAV 只支持 16-bit PCM；FLAC 仅支持原生 `.flac`（不含 Ogg FLAC）且最多双声道，输出转 16-bit 立体声；microFLAC 在 `firmware/CyberPrism/src/scenes/micro_flac/`（Apache-2.0，见 LICENSE）。音乐场景下 BOOT 键：单击播放/暂停、双击下一首、长按 ≥600ms 上一首。 **KEY3 音量键（GPIO18）**：音乐场景内单击音量 +10%、双击音量 −10%（范围 0–100%，默认 80%，NVS 掉电保存），长按不动作；PWR 电源键不参与音量。当前音量显示在「音乐到 SD 卡」面板提示，`/api/music/status` 的 `volume` 返回 0–100，也可用 `POST /api/music/control?cmd=volume&value=N` 设置。 **中间 PWR 键切场景**：短按切换到下一个已保存完整配置的已烧录场景（按注册表顺序循环），长按仍由 AXP2101 执行关机、不参与切换；PWR 键经 PMU 的共享 I²C（0x34）读取 PWRON IRQ，不使用 GPIO16。每个场景在网页推送或修改亮度 / 遮罩 / 缩放时自动保存完整配置（LittleFS `/sc_<UID>.json`）；只有保存过配置的场景会进入轮播，当前场景启动时会自动保存，其他场景各推送一次即可加入。接口：`GET /api/scene/playlist`（当前 / 已保存轮播场景、`pmu` 就绪状态）、`POST /api/scene/next`（等价中键短按）、`POST /api/scene/forget?type=UID`（移除某场景配置）。顶部歌名、播放状态（正在播放 / 已暂停）、当前播放 / 总数（`01/03`）为三个独立配置项（`mrShowTitle` / `mrShowState` / `mrShowCount`），**默认全部关闭不展示**；开启歌名后超过一行自动换行（最多 3 行，中文逐字、英文整词，极长时末行省略），状态 / 序号跟随末行下移。歌词展示新增 3 种内置效果（`mrLyricFx`：0 通用 / 1 粒子消散 · IMU 联动 / 2 从顶部掉落），并支持歌词渐变颜色（`mrLyricGrad` + `mrLyricColor2`，主色→末端色逐字横向渐变，当前/下一句同步，默认关闭）；频谱环配置扩为 18 项，旧 10 / 13 项 elemCfg 与旧场景调用兼容，缺省项按默认值补齐。无 SD 卡 / 无曲库 / 音频服务未就绪时自动回退到 3 首模拟演示。首页「音频律动频谱环」场景的参数弹窗新增「音乐到 SD 卡」：选择本地目录 → 递归收集 `.mp3/.wav/.flac/.lrc/.txt` → 逐个上传到 SD `/music`；**歌词只有在本次选择中有同名音乐时才会上传**，孤立的 `.lrc/.txt` 自动跳过并显示跳过数量；**重名的音频 / 歌词直接跳过，不覆盖 SD 卡上已有文件**（目录内重名保留先出现的一份；SD 卡已有同名文件跳过且不上传）；歌词同名配对（同名 `.lrc` 与 `.txt` 同时存在时优先 `.lrc`；`.txt` 的 GB18030/GBK/UTF-16 编码会在上传前自动转成 UTF-8）；上传时暂停播放、先写临时文件再落盘（目标重名时不覆盖），结束后重扫并恢复；长上传期间暂停设备在线轮询，异常时用 `/api/ping` 确认设备存活，避免把设备忙碌误报为“设备已断开，未上传”；显示设备 SD / 曲库 / 当前曲状态、SD 卡剩余容量 / 总容量（`sdFreeBytes` / `sdTotalBytes`）、上传进度与成功 / 跳过统计。设备接口：`GET /api/music/status`（含 `files` 音频文件名列表、`sdFreeBytes` / `sdTotalBytes`）、`POST /api/music/upload`（multipart 字段 `file`）、`POST /api/music/reload`；另提供维护接口 `POST /api/music/control`（cmd=next/prev/toggle/pause/resume/play&index=N|volume&value=0..100）、`GET /api/music/files`（音频 / 歌词文件名、大小、所在目录）与 `POST /api/music/delete`（`name=…&scope=music|root`）；「音乐到 SD 卡」面板提供「SD 卡文件 · 可删除」列表，逐文件确认后只删除指定文件，并自动重扫曲库、刷新容量与文件列表。麦克风 / ESP-SR 仍未启用；网页预览无真实音频。
- **雪夜堆雪人（snowfall，kind 23 / `effects&SnowfallSnowman001`，不新增首页场景）**：新增的「特效」元素，独立实现夜间雪原：深蓝星空与满月光晕、薄云、三层远山、薄雾、积雪松树、雪坡、雪面星芒与脚印；4 层景深飘雪（远层细小慢速、中层 6 臂晶体、近层拖影、最前景虚焦 bokeh；受风力/湍流/阵风影响）；右侧雪人包含三颗不规则雪球、煤眼、胡萝卜鼻、煤块嘴、纽扣、树枝手臂、可换色针织围巾、6 款可换色帽子、积雪和沿月光方向的投影；默认造型为**红色针织毛线帽 + 憨憨吐舌**：更大更有神的煤眼（双高光、眨眼）、眉毛、腮红雀斑、略歪的胡萝卜鼻、大小不一的煤块纽扣（中球 3 + 底球 2）与会招手的树枝手臂。核心配置 **`snBuild` 堆雪人 0–100**：0 为空雪地，0→100 分阶段堆出底球→中球→头→手臂→五官→围巾→帽子；`snHat` 戴帽子开关、`snScarf` 红围巾开关，`snHatType` 六款帽子（0 经典礼帽 / 1 针织毛线帽 / 2 圣诞帽 / 3 毛绒护耳帽 / 4 小水桶 / 5 巫师尖帽）、`snHatColor` 帽子颜色（默认 `#D9434E`，可任意选色，毛边/绒球/金属件用固定对比色）、`snMood` 四种表情（0 经典微笑 / 1 憨憨吐舌 / 2 眨眼搞怪 / 3 惊讶呆萌）、`snScarfColor` 围巾颜色（默认 `#B8272E`，任意选色，与帽子颜色同样由主色推导暗部/亮部/罗纹/流苏），`snManSize` 缩放雪人，`snAccum` 改变积雪厚度并让雪人随雪面升降。其它配置：`snFlakes`（降雪密度 24–240）、`snSize`（雪花大小）、`snSpeed`（落雪速度）、`snWind`（风力，左负右正）、`snSparkle`（雪地星芒）、`snBright`（亮度）、`snBackdrop`（冬夜背景；关闭后上方透明，只保留雪地/雪人/雪花，可叠加到别的场景）、`snMirror`（元素内镜像；设备已有全局镜像，默认关）。在 DIY 单独做成场景并上架后，首页参数面板会自动合并全部 21 项配置，修改实时写回 custom spec；推送时发送 `elemKind=4` 与 `elemCfg` CSV（旧13项后追加帽型、帽色 RGB、表情、围巾色 RGB 共 8 项为 21 项；固件兼容旧 13 / 18 项 CSV，缺省字段补齐为默认红针织帽 + 憨憨吐舌 + 红围巾 #B8272E），固件 `element_scene_cfg.*` 的 `ELEM_CFG_SNOW` 覆盖生成代码默认数组。C++ 端使用 `scene_gfx` 图元与解析式雪花近似（非逐像素 SDF）。**按键 / IMU 交互**：除配置滑杆外，BOOT 短按每次给互动堆雪进度 +20%（0→20→40→60→80→100；堆好后再按触发雪人弹跳 + 雪雾），BOOT 长按清空雪人并吹起强阵风（可重新堆），摇一摇让雪人晃动、树梢抖雪、雪片被阵风吹乱，倾斜产生雪人/雪松/雪花分层视差与围巾风偏；状态只在本次场景内有效，切换场景或改 `snBuild` 滑杆后回到配置值。网页预览用 `B` / `N` / `S` / 方向键模拟；`butterfly_live` 新增单调递增的 BOOT 短按、长按、双击计数与场景世代 API（双击计数保留给后续使用），原有蝴蝶短按辉光 / 长按镜像不变。
- **秋日落叶树（autumn-tree，kind 24 / `effects&AutumnTree001`，不新增首页场景）**：新增的「特效」元素，在 480×480 设计空间呈现秋日金色时刻的秋景：暖金天空、低角度阳光与薄雾、层叠远山/远树、金绿草地、树影和落叶层；主体树 `atSpecies` 可选 **枫树 / 银杏 / 梧桐 / 白桦**（0–3），四者树形、树皮、叶形与叶色明显不同（掌状 5 裂红枫、扇形金黄银杏、宽大浅斑树皮梧桐、白干黑纹金叶白桦），树冠由层次叶片构成留出透光空隙。**随机落叶**：`atLeaves`（20–160）控制同时飘落的叶量，每片叶按物种叶形、随机起点/相位/摆幅/旋转/翻面/颜色/大小从树冠脱落，受 `atFallSpeed`、`atWind`、湍流影响并在地面形成 `atGround`（0–100）落叶层；`atSize` 缩放整棵树，`atLeafSize` 缩放叶片。**IMU / 按键**：`atImu` 开启时，摇一摇（`bflyLiveBurst`）触发强阵风与明显更多的爆发落叶（额外叶槽 + 落叶更快更乱、树冠摇晃、地面落叶卷起），倾斜产生树/叶/背景的视差与顺风摆动；`atImu=0` 时忽略 IMU，但 BOOT 仍可用。BOOT 短按 = 摇树起风爆发落叶；BOOT 长按 = 循环切换下一树种（枫→银杏→梧桐→白桦→枫）；网页预览用 `B` / `N` / `S` / 方向键模拟（`Shift` 加强）。`atBright` 调亮度；`atBackdrop=0` 时不画天空/太阳/远山/远景树/整块草地，只保留树、落叶与树下阴影/落叶堆（上方透明，可叠加）；`atMirror` 为元素内额外翻转（设备已有全局镜像，默认关）。DIY 单独做成场景并上架后，首页参数面板自动合并全部 11 项配置，修改写回 custom spec；推送用 `elemKind=5` 与 11 项 `elemCfg` CSV 覆盖 `element_scene_cfg.*` 的 `ELEM_CFG_TREE` 默认数组。C++ 端用 `scene_gfx` 图元近似 JS 的 Canvas 渐变/叶形细节（非逐像素一致）。
- **键盘打字（keyboard-typing，kind 25 / `effects&KeyboardTyping001`，不新增首页场景）**：新增的「特效」元素，是一块深色全息 live-typing 面板，**实时显示键盘输入**。网页端：英文/数字/标点/空格/Enter/Backspace、自动换行与滚动、闪烁光标；点击画面后隐藏 textarea 聚焦，支持**中文输入法**（composition 预览/提交）、粘贴与退格；输入文本类控件聚焦时不抢键；元素活跃时会阻止雪/树元素的 B/N/S 等键误触发。配置 12 项：`kbSize` 字号（16–72）、`kbColor` 文字颜色、`kbAccent` 光晕/粒子色、`kbGlow` 发光强度、`kbFade` 淡入淡出风格（0 柔和淡入淡出 / 1 粒子消散 / 2 余烬上浮 / 3 故障溶解；淡入为同风格的轻量版本）、`kbFadeDur` 淡入淡出时长、`kbLife` 文字停留（停止输入 kbLife 秒后开始淡出，继续输入可恢复；淡完清空并恢复演示）、`kbSound` 打字音效（关闭 / 机械键盘 / 打字机 / 气泡轻敲 / 电子按键 / 木鱼）、`kbVolume` 音量、`kbBackdrop` 深色背景（关闭后上方透明，只保留文字/粒子/光标）、`kbMirror` 元素内镜像、`kbDemo` 待机自动演示（中英短句逐字打出并按 kbFade 淡出，演示无声）。**音效**全部为网页 WebAudio 内置合成（无外部素材；仅真实用户输入发声）。**设备联动**：网页输入时若 localStorage 保存了设备地址，会把当前文本防抖 POST 到 `/api/typing`（JSON `{"text":"当前文本"}`，保留换行，取最后 128 码点）；固件 `typing_live.*` 保存码点与出生时间，C++ 端读取后用现有满字库 `music_ring_font.h` 渲染同样风格的实时文字（逐字淡入、闲置淡出、4 种淡出、自动演示）。**设备端没有 USB/BLE 键盘主机，也无打字音效**：设备屏幕上的实时文字来自网页 bridge（或自动演示）；`kbSound/kbVolume` 仅网页生效。DIY 单独做成场景并上架后，首页参数面板自动合并 12 项配置，推送用 `elemKind=6` 与 16 项 `elemCfg` CSV（颜色拆 RGB）覆盖 `ELEM_CFG_TYPING` 默认数组。 **Windows 全局桌面桥**：`tools/keyboard-bridge/start.cmd` 启动托盘程序后，可在任意 Windows 应用（浏览器输入框、记事本、聊天窗口等）打字并同步到设备；底层用全局键盘钩子 + UI Automation 读焦点输入框（支持中文输入法与粘贴；密码框跳过；暂停/清空/设备地址在托盘右键菜单）。需要设备运行「键盘同步」场景；桌面程序数据只在内存里发往设备。
- **元素包（.CPE）**：元素库支持多选元素后导出为 `.CPE`（ZIP + `manifest.json` + `js/` + `cpp/`），每个元素都带有自己的 JS 源码和 C++ 头文件，也可以导入其他用户的 `.CPE`。导出时会在元素 JS 末尾自动附带 `CYBERPRISM_RUNTIME` 运行时契约（JS/C++ 入口、参数 schema、参数控件样式、元素库展示样式、C++ 参数绑定），导入时静态读取契约并保存到元素库记录，不需要执行第三方代码；没有契约的旧包会自动走通用 fallback。导入时不校验元素类型（`kind`），元素分类由元素包中的 `categoryPath` 和导入弹窗里的目标分类决定，用户可以改成任意多级分类。导入时会自动填充元素原来的分类；如果当前元素库没有该分类，可以直接输入多级分类（用 `/` 分隔，至少一级，每一级名称不能与已有分类名称重复），导入元素会按目标分类重新生成符合规则且分类内唯一的 ID。如果目标分类路径和元素 ID 都与元素库中已有元素重复，导入预览会标红展示这些重复元素，并在最终导入时跳过、不写入元素库；其余元素正常导入。导入时源码会写入前端元素目录 `apps/elements/imported/<包ID>/` 和固件元素目录 `firmware/CyberPrism/src/scenes/elements/imported/<包ID>/`，元素包保存的分类、唯一 ID、源码文件与运行时契约一起用于前端元素库管理、动态预览和后续烧录；
- **元素 ID 规则**：自定义 / 导入元素的 UID 统一使用 `CP_<分类路径 MD5>_<16 位随机串>`，例如 `CP_2823462654e05c6b9f08062022c67f24_EFVIUII59U3ZJBk2`，全部为 ASCII。旧版 `<分类>&<随机串>` 中文 UID 会在网页启动时自动迁移，同时迁移元素库、回收站和本地 DIY 场景 spec；已发布场景源码、App 卡片中的旧 UID 也做了确定性迁移。内置元素保持原有 ID，避免破坏固件和已有场景；
- **元素工坊（Fabric.js）**：DIY 元素库 →「元素工坊」打开手绘元素编辑器。编辑器基于本地引入的 Fabric.js v6.7.1（MIT，`web/vendor/fabric.mjs`，许可证见 `web/vendor/fabric.LICENSE`），界面已适配明暗主题、桌面 / 平板 / 手机响应式布局，支持选择 / 拖动 / 缩放 / 旋转、画笔、直线、矩形、椭圆、橡皮、图层顺序、多选、图层描边颜色 / 填充颜色 / 填充开关、线宽、透明度、漂浮/游移/呼吸/旋转动画、时间轴关键帧、上传位图 / 贴图、离线发光特效、静态位图缓存、序列帧上传与 RGB332 压缩、元素成品实时预览，以及工程 JSON 保存/加载。Fabric 对象只在编辑层使用；纯矢量导出会压平变换为受限矢量 AST，包含位图时整幅画布会烘焙为 320×320 位图并自动生成独立 JS、C++ 源码、运行时契约和 `.CPE`，可以直接下载或通过现有导入弹窗加入元素库；生成元素同样支持动态预览、参数面板和 C++ 场景生成；
- **元素成品预览**：工坊画布下方「预览成品」会按真实运行时模块播放元素：矢量元素包含时间轴与动画，位图 / 序列帧使用打包后的 PNG 帧；预览面板可暂停、重置，并直接调节大小、动画速度等元素参数；
- **ESP32-S3 位图元素资源**：位图元素导出时生成 320×320 RGB565 + 1bpp 透明掩码，C++ 数组放在 `PROGMEM`/Flash，运行期通过 `sceneBitmap` 绘制，适合 ESP32-S3 N16R8（16MB Flash + 8MB PSRAM）承载整幅插画、手绘成品或带透明通道的复杂元素；离线发光会预先烘焙进位图，不增加运行期开销。当前位图元素按整幅画面烘焙，透明边缘为 1bpp 硬边，设备端参数为位图浮动速度。实测 N16R8 下整屏 320×320 透明位图镜像绘制约 **9–11ms/帧**（PSRAM 帧缓冲 + 行段优化），场景可稳定运行在 30fps 级别；烧录工具为 N16R8 自动使用 `huge_app` 3MB 应用分区，N8R2 使用 `default_8MB` 3MB 应用分区；
- **静态位图缓存**：位图元素可勾选「静态位图（只绘制一次）」；当场景只包含静态位图元素时，生成的 C++ 场景会缓存首帧，后续帧直接返回，不再重复清屏和绘制位图，亮度变化时会自动失效重绘；
- **时间轴关键帧**：元素工坊右栏可启用时间轴并编辑多个关键帧（位置 X/Y、缩放、旋转、透明度、缓动），生成 JS/C++ 时按周期插值；矢量元素支持全部属性，位图元素使用序列帧动画；
- **序列帧位图动画**：一次上传多张 PNG/JPEG/WebP，自动归一化为 320×320 帧，生成 C++ 多帧 RGB565 数组和帧选择 `switch`，JS 使用图片帧数组循环播放；设备端参数为播放速度。实测 10 帧 RGB565 固件约 **3.07MB / 97%** 应用分区，镜像绘制约 **9–11ms/帧**，稳定 13fps（测试场景限制 12fps）；可启用 **RGB332 索引压缩**，10 帧固件降至约 **2.04MB / 64%**，绘制约 **15–17ms/帧**，仍是 13fps；每帧压缩后约 115KB Flash，适合更大帧数或更小分区；
- **元素管理**：元素库 →「管理元素」支持按名称 / ID / 分类搜索；元素可移入回收站，回收站支持单个恢复、一键恢复、单个物理删除、一键清空。删除元素时会同步移除当前场景中已选用的该元素实例；物理删除元素时，如果它绑定了自定义场景，会先列出将被一起物理删除的场景；确认后这些场景会从场景库和首页移除。内置元素物理删除后会从元素库永久隐藏（源码仍保留在固件中）；
- **共创元素库**：入口在元素库工具栏「元素工坊」右侧，独立打开，不再放在「管理元素」弹窗里。元数据仓库为 [CyperPrismElement](https://github.com/yuan199696/CyperPrismElement.git)，根目录 `elements.json` 是对象数组，字段为 `type`（固定值 `element`）、`author`、`show_name`、`category`、`github_repo_url`（`id` 可选）。服务器会把元数据仓库拉到 `remote_element/registry`，把元素仓库拉到 `remote_element/repos/<仓库名>-<hash>`（`remote_element/` 已加入 `.gitignore`）；已存在的仓库会执行 `git pull`。元素仓库根目录只能包含一个或多个 `.CPE` 文件和可选的 `README.md`，否则视为非法元素：提示错误并删除已下载目录。共创元素列表支持一键导入，导入前按分类 / 元素 ID 判重，重复导入的仓库会标记「已导入」；导入弹窗默认分类取元数据里的 `category`，可继续改成多级分类。导入过程会显示日志和进度，包括仓库地址、拉取到的仓库目录、解析到的 .CPE / 元素数量、前端与固件元素源码目录、最终元素库分类；导入完成后弹框展示实际导入元素。导入成功后会记录到本地文件 `remote_element/imported.json`（作者、仓库地址、最新 commit id、元素名称、导入分类、导入/更新时间）。刷新共创元素列表时会用 `git ls-remote` 比对远端 HEAD：如果已导入仓库有更新的 commit，对应元素后显示「更新」按钮；点击更新会重新拉取仓库，并在更新模式下重新导入元素，保留原元素 UID、更新源码 / 参数 / 运行时契约。镜像地址可配置，只作用于远程元素库的 git 操作，最终 URL 形式为 `<镜像地址>/<仓库地址>`；
- 左侧为 320×320 实时预览：元素库里的元素既可以点击添加，也可以**直接拖到左侧画布**，松开时落在鼠标位置；画布内可拖动元素调整位置（鱼 / 山脊调高度，气泡 / 雨 / 雪调水平位置），支持**滚轮缩放**、**双击居中**、方向键微调（Shift 加速）、Delete 删除；已选元素卡片可展开调参、上移 / 下移 / 复制 / 删除，也可一键清空或恢复示例；**颜色、大小、位置等参数调整会实时反映到左侧预览**；**线条鱼元素支持设置大小或随机大小，并支持单色 / 渐变线色**，线条鱼的鱼种固定为线条鱼，参数里不能再切换为其它鱼种，线条鱼专属参数也只对线条鱼生效；颜色和大小会同步写入生成的 C++ 场景；背景支持**关闭 / 任意单色 / 任意顶部+底部双色渐变**，用取色器直接选择任意颜色（背景会自动压暗，避免抢主体）；
- 每次修改都会实时生成带注释的 C++ 代码，折叠在“查看生成的 C++ 场景”中，可展开查看或复制；
- 点“发布场景”会写入 `firmware/CyberPrism/src/scenes/<sceneUid>.cpp`，并在 `registry.cpp` 的自动登记区插入声明和 `{ "<sceneUid>", enterXxx, renderXxx }`；**场景展示 ID 允许重复**，只用于卡片展示，编辑已有场景时展示 ID 锁定不可修改；场景 JS 文件使用 `apps/<应用目录>/<sceneUid>.js`。每个场景还维护一个**场景 UID**（固定前缀 `SCENE` + 16 位数字/大小写字母）：C++ 场景源码写入 `@scene-id`、`@scene-uid` 和 `SCENE_UID` 宏，JS 场景应用写入 `sceneId`、`sceneUid` 字段，两边使用同一个 UID；服务端校验 UID 格式和全局唯一性，编辑已有场景时不可修改 UID。**展示 ID 只用于卡片文字，文件、注册表、API、设备推送与应用绑定都使用场景 UID。** 内置场景 UID 不允许通过 DIY 覆盖代码，需要改内置场景的展示信息或隐藏它请用 [8.3 场景管理](#83-场景管理标签与首页搜索)；
- **DIY 场景属于自定义场景**：内置开关不可用，后端也会拒绝把 DIY 场景设为内置场景。生成的 C++ 场景源码会写入 `@scene-type: custom` 和 `@element-ids`，上架首页的 JS 应用会写入 `sceneType: 'custom'` 与 `elementIds`；两者记录场景用到的所有元素 UID（JS 元素包与 C++ 元素包头共用 ID），便于后续追踪元素来源；分类支持**最多选择 3 个**（已有分类或自定义分类都计入上限），C++ 场景头的 `@scene-category` 以逗号分隔写入完整分类列表（最多 3 个），场景元数据同时保存一份，供场景管理展示和筛选；
- 勾选 **“同时上架到首页应用库”**（默认开启）时，会同时发布 `apps/diy-<sceneUid 小写>/<sceneUid>.js`；发布成功后首页应用库立即出现该场景卡片，可以直接预览、调参、推送；
- 勾选 **“同时烧录到固件”** 后，点击“发布场景”会复用烧录固件面板中的 Wi-Fi、串口、模组和显示配置，静默编译并上传最新固件，不打开烧录弹窗；结果区会显示编译 / 上传进度和最终固件大小。首次使用前需要先在顶部“烧录固件”中完成配置和工具链安装；
- 发布后仍需重新编译烧录固件（使用顶部“烧录固件”，或在发布时勾选“同时烧录到固件”），设备才能运行新场景。

#### AI 创意元素（供应商 · 全局提示词 · 自动入库）

元素库工具栏新增 **AI创意**，用自然语言生成元素，产出与元素工坊完全兼容的元素包（Canvas2D JS、固件 C++、元素 UID、运行时契约、`.CPE`）。

**生成目标与质量等级**

AI 不再使用固定的 320×320 提示词，而是在打开弹层、点击「刷新」或每次生成前读取「烧录固件」当前保存的配置：**模组、芯片、PSRAM、显示驱动、分辨率**。弹层顶部会显示「当前烧录配置目标」，例如：

```text
Waveshare AMOLED 2.16 (CO5300) · 480×480
ESP32-S3 · 8MB PSRAM · 旗舰质量 · 设计画布 480×480 · 最多 32 形状 / 96 点
```

- 设计画布取目标屏幕的短边（方形元素设计空间）：Waveshare 480×480 → 480×480；普通 320×320 → 320×320。这个数值来自烧录配置，不是写死的；
- 质量等级根据模组/芯片/PSRAM/分辨率计算：
  - **旗舰**：Waveshare 2.16 AMOLED（ESP32-S3 + PSRAM + 480×480 原生矢量）→ 480×480 设计画布，推荐 20–32 个有效形状（上限 32）/ 每个 96 点；
  - **高**：ESP32-S3 + PSRAM，或大分辨率 + PSRAM（如 H0216/480）→ 推荐 16–24，上限 24 / 80；
  - **标准**：其他 PSRAM 配置或（无 PSRAM 的）ESP32-S3 → 推荐 12–18，上限 18 / 64；
  - **基础**：ESP8266 / 无 PSRAM → 推荐 8–12，上限 12 / 48，强调粗轮廓、强对比与稳定性能；
- **V5 手工元素同级提示词**：以元素库内置的**呼吸蝴蝶、橡皮泥鱼群、彩色粒子时钟、音频律动频谱环、雪夜堆雪人**为并列质量标杆，要求 AI 在形状预算内达到同级完成度而不是通用图标模板。新增 **V5 交付门槛**（44px 剪影识别、60%–85% 主体与 8%–12% 安全边距、3–4 级明暗/材质、统一光向、60/30/10 配色、60/30/10 层次节奏、有序重复、1–2 个记忆点与叙事、动效与交互、纯色技术合规）、**按主体类型的构图法**（生物角色 / 器物徽章 / 能量信息 / 场景天气 / 符号抽象）、**7 种材质与光配方**（软陶、半透明膜、珐琅金属、水晶玻璃、发光核心、糖果珠、雪云雾）、**图层顺序与形状工艺**（shapes 数组即绘制顺序：剪影→中间面→亮面→结构→边缘光→高光点睛；禁止 gradient / rgba 等凭空渐变；最小可读尺寸；有序重复）、**反 AI 模板清单**（圆加放射星、圆身体加三角翅、七段数码管时钟、同心圆加随机柱等）。新增 `{{EXAMPLE_SHAPES}}` 变量，按当前目标画布生成 6 个图层的字段/顺序示例（只示意结构，不固定造型）。保留 `glow`（默认开启）、`particles`（默认关闭，96 颗共享粒子池，aura / rise / orbit / spark）、`interaction`（tilt / shake / shortPress / longPress）与 `{{SENSOR_CAPS}}`；旧 v1–v4 默认提示词自动升级到 v5，用户手写提示词保留。V5 会引导更充分的设计自检；默认 `maxTokens` 32768 已用真实 DeepSeek 生成验证可输出完整 32 形状 JSON（含思考约 23k tokens），自行调低输出预算可能导致思考占满而截断。
- 生成的 AST 的 `width/height` 使用设计画布尺寸，C++ 数组与 JS AST 坐标也按设计画布生成；生成的 JS/C++ 运行时会自动把设计画布缩放到元素逻辑帧，再按当前固件（原生 480 矢量或缩放铺满）渲染；因此 Waveshare 旗舰目标下，元素源码与几何细节不再被固定 320 画布限制；
- 如果尚未打开过烧录页，会使用烧录默认配置；在烧录页修改模组/分辨率后会写入 localStorage，下次打开 AI 或点击「刷新」即可读取到新目标。

功能说明：

1. **生成表单**：元素名称（必填）、元素描述（必填）；可勾选「生成后自动加入元素库」并选择多级分类（支持 `AI创意 / 霓虹 / 测试` 这类用 `/` 分隔的分类，也可以从已有分类下拉选择）。勾选自动加入时，会复用现有导入链路，将 JS 写入 `apps/elements/imported/<包ID>/`、C++ 写入 `firmware/CyberPrism/src/scenes/elements/imported/<包ID>/`，生成新的 `CP_<分类MD5>_<随机串>` 元素 ID，并立即出现在元素库中；取消勾选时只生成 `.CPE` 供下载，不写入元素库和工程目录；
2. **对话与思考过程**：右侧对话列表逐条展示用户描述、AI 思考过程（流式）和最终元素卡片。模型若没有返回思考内容，会明确显示「未返回思考过程」；默认 DeepSeek 供应商已开启思考模式；
3. **最终卡片**：展示元素名称、AI 描述、元素库分类（仅自动加入时展示）、元素预览、元素 UID、下载按钮和 Token 用量（输入、输出、缓存命中）。无论是否自动加入，都可以点击「下载元素（.CPE）」；下载的 `.CPE` 可回到元素库用「导入元素包」导入，也可分享给其他用户；自动加入的元素与普通导入元素一样支持导出、删除 / 回收站和参与 DIY 场景；
4. **模型供应商**：顶部下拉框选择供应商，默认 DeepSeek（`deepseek-flash`，OpenAI 兼容）。「模型与提示词」中可以配置显示名称、API 格式（OpenAI 兼容 / Anthropic 兼容）、思考模式、Base URL、模型、API Key、Temperature、最大输出 tokens，并可「添加供应商」或删除自定义供应商；DeepSeek 的 Anthropic 兼容 Base URL 为 `https://api.deepseek.com/anthropic`，OpenAI 兼容为 `https://api.deepseek.com`。**最大输出 tokens 包含思考过程**，默认 **32768**（旧配置的默认 8192 会一次性升级），避免复杂描述下 reasoning 占满预算、最终 JSON 为空或截断；若模型仍返回非 JSON / 被截断，卡片会保留原始输出并提供「重新生成」按钮，同时在 `finish_reason=length` 时给出截断提示；解析器兼容 Markdown 代码块、`<think>` 标签、前后说明、注释与尾随逗号；
5. **演示模式**：无需 API Key，本地生成示例元素并走完整链路（思考过程、解析、卡片、自动入库 / 下载）；Token 为估算值，不代表真实计费。用于体验功能或排查元素入库流程；
6. **全局提示词（v5 · 手工元素同级标准）**：默认提示词是**变量模板**，不写死分辨率；包含 `{{MODULE_NAME}}`、`{{TARGET_WIDTH}}`、`{{TARGET_HEIGHT}}`、`{{DESIGN_WIDTH}}`、`{{DESIGN_HEIGHT}}`、`{{QUALITY_LABEL}}`、`{{QUALITY_GUIDANCE}}`、`{{MAX_SHAPES}}`、`{{MAX_POINTS}}`、`{{SENSOR_CAPS}}`、`{{EXAMPLE_SHAPES}}` 等变量。V5 在 v4 的全息造型标准（60%–85% 主体、3–4 层明暗、半透明叠色、rim light、脉络与 1–2 个记忆点）与可选字段 `glow` / `particles` / `interaction` 之上，新增：① 以内置手工元素（呼吸蝴蝶、橡皮泥鱼群、彩色粒子时钟、音频律动频谱环、雪夜堆雪人）为并列质量标杆；② 10 条 V5 交付门槛与输出前自检；③ 生物角色 / 器物徽章 / 能量信息 / 场景天气 / 符号抽象五类构图法；④ 7 种材质与光配方；⑤ shapes 数组即绘制顺序、用纯色叠层模拟渐变等形状工艺；⑥ 反 AI 模板清单。受支持的 shapes 类型（circle / ellipse / rect / line / polyline / polygon / star / arc）、字段范围与只输出合法 JSON 的约定保持不变。`{{SENSOR_CAPS}}` 说明当前目标能力：Waveshare QMI8658 + BOOT 自动使用真实 IMU 倾斜 / 摇一摇与 BOOT 短按切辉光 / 长按切镜像；其他模组自动采用慢速合成摆动、BOOT 动作不生效，辉光与粒子池仍可用。编辑框为全宽多行模板编辑器，可点击「展开编辑」打开全屏模板编辑器；可直接修改、恢复默认并保存，下方「预览当前目标下的完整提示词」会显示解析后的结果。旧的 v1–v4 默认提示词会自动升级到 v5，用户手写的提示词不会被覆盖。请保留 JSON 结构约定，否则生成结果可能无法解析；
7. **安全与存储**：API Key 只写入本机 `ai-config.json`（已在 `.gitignore` 中忽略），由 Node 代理注入上游请求，不进入浏览器 localStorage；配置接口与 AI 代理只允许本机访问，需通过 `http://localhost:3000` 或 `http://127.0.0.1:3000` 使用；模型返回的只是受限矢量结构，项目不会执行模型生成的代码，JS / C++ 始终由现有元素工坊生成器产生；
8. **当前范围与硬件增强**：AI 生成矢量元素（图形 + float / bob / pulse / rotate 动效 + 可选 glow / particles / interaction），设计画布为当前目标短边决定的方形画布；暂不支持直接生成位图、序列帧或文字元素；位图 / 序列帧请使用元素工坊上传。生成的 JS 在浏览器预览中自动加入合成倾斜、辉光与共享粒子池；C++ 固件侧接入 `butterfly_live` 的 QMI8658 倾斜 / 摇一摇、BOOT 短按切辉光 / 长按切镜像与 96 颗共享粒子池（无 IMU / BOOT 的模组自动退化，不依赖这些输入）。`glow` 关闭或没有 `particles` 时仍保持完整主体；BOOT / IMU 相关效果只在设备端生效，网页只展示合成倾斜与粒子效果。

**本地对话历史 · 继续对话 · 覆盖重生成**

- 每次成功生成（包括自动入库 / 仅下载）后，会把这次对话保存到浏览器 `localStorage` 的 `cyberprism.ai.history`：元素名称、描述、分类、目标快照、模型供应商/模型，以及每一轮的用户要求、思考过程、模型原始 JSON、Token 用量和元素信息；最多保留 20 条记录，每条最多保留 20 轮对话，配额不足时优先保留最近记录。旧版单次生成记录没有 `turns`，打开时会自动迁移为单轮历史，可继续修改；
- 左侧第三个标签 **历史记录** 会列出本地历史（显示元素名、描述、时间、目标与版本、是否可覆盖原元素）。点击一条记录：右侧按顺序回放**全部轮次**的用户要求、思考过程、Token 用量与元素卡片，顶部显示历史横幅；旧版记录只有第 1 轮；
- **继续对话 / 反复修改**：历史视图底部固定显示「继续对话」输入框（`Ctrl+Enter` 或按钮提交，最多 2000 字）。例如输入「把主色改成紫色和青色，增加金色星芒」「整体放大一点，再加一圈光环」；系统会把**上一版完整元素 JSON、原始描述、已完成的修改列表、本次修改要求**一起发给模型，并附加「继续对话 / 修改模式」系统提示：只修改要求涉及的部分，保留未提及的造型、配色、构图与动效，输出完整的新 JSON（不是 diff）。成功后追加新一轮对话并原地覆盖原元素；
- **重新生成并覆盖**：顶部按钮会重试最新一轮——若最新一轮是初始生成，就重新按原描述生成；若最新一轮是修改，就用该修改之前的 base JSON 重新执行最新修改（保留此前的所有修改）。它会重新读取当前烧录目标、当前供应商/模型与当前全局提示词；成功后同样追加一轮（标记为重试修改 / 重新生成原描述）并覆盖原元素。要继续做新的修改，请用底部「继续对话」；
- **每一轮成功后**：保持原元素 UID、原包 ID 与 JS / C++ 路径不变，直接覆盖元素库原记录与两个源码文件，不新增重复元素；版本号递增（第 2 版、第 3 版…），横幅与卡片会显示「已覆盖原元素」。当前页面会刷新自定义元素 JS 模块缓存，已放入场景的该元素也会重新加载新版本渲染代码；
- 覆盖只发生在生成成功且写库成功之后；解析失败 / 模型报错时原元素与历史记录保持不变。若原元素已在元素库中被删除，会按原 UID 重新入库（卡片提示「已重新入库」）；若原生成仅下载、未加入元素库，则继续修改不会覆盖元素，仍按原设置处理；若当前目标画布尺寸变化，修改提示词会要求模型把上一版坐标和尺寸按比例适配到新画布；
- 历史记录中的继续修改 / 重试 / 重新生成都会重新读取**当前**目标与模型配置；想保留原目标可先在「烧录固件」中恢复配置再刷新目标；继续修改也使用当前全局提示词（可先更新提示词再回历史继续）；
- 每条历史右上角 `×` 可删除该记录，「清空历史」删除全部记录；删除历史只影响本地对话记录，**不会删除元素库里的元素**；可在「历史记录」中按名称、描述或修改要求搜索；初始生成完成后，元素卡片上也有「继续对话」按钮可直接打开该历史并定位到修改输入框。

AI 配置保存在项目根目录 `ai-config.json`，可通过「模型与提示词」保存、在页面切换供应商；删除该文件即可回到默认 DeepSeek 配置。

#### 元素包运行时契约（CYBERPRISM_RUNTIME）

从 DIY 元素库导出的 `.CPE`，会在**每个被选中元素的 JS 文件末尾**追加运行时契约。契约只写入 CPE 内的 JS 副本，不修改项目源码；未选中的元素 JS 不会写入。

```js
/* __CYBERPRISM_RUNTIME_BEGIN__ */
export const CYBERPRISM_RUNTIME = {
  version: 1,
  dynamic: true,
  jsEntry: "draw",
  cppEntry: "elOceanWave",
  cppArgs: [
    { param: "y" },
    { param: "size", cast: "int" },
    { param: "count", cast: "int" },
    { param: "lineColorA", color: true },
    { param: "lineColorB", color: true },
    { builtin: "tt" },
    { param: "speed", cast: "float" },
    { param: "phase", cast: "float" }
  ],
  display: {
    icon: "🌊",
    accent: "#35F0D0",
    summary: "浪高 {size}px · {count} 层"
  },
  params: [
    {
      key: "size", label: "浪高", type: "number",
      min: 10, max: 200, step: 1, default: 95,
      ui: { control: "slider", width: "full", unit: "px", accent: "#35F0D0", help: "拖动调整浪高" }
    }
  ]
};
/* __CYBERPRISM_RUNTIME_END__ */
```

**读取时机与规则**

- 导入 `.CPE` 时静态读取上述标记块，不执行包内 JS；解析结果保存到元素库记录，并随场景 spec 持久化。
- 没有契约的旧 CPE：
  - 已有内置 `kind`：继续使用内置元素渲染；
  - 未知 `kind`：使用通用 fallback 契约，若 JS 导出 `draw` 也可以动态预览。
- 导入仍然不校验元素类型；分类由 `categoryPath` 和用户在导入弹窗中填写的分类决定，支持任意多级分类。
- 导出的元素 JS / C++ 源码、唯一 ID、分类、契约一起保存；源码写入 `apps/elements/imported/<包ID>/` 与 `firmware/CyberPrism/src/scenes/elements/imported/<包ID>/`。

**契约字段**

- `version`：契约版本，当前为 `1`；
- `dynamic`：`true` 时使用包内 JS 做动态预览；
- `jsEntry`：JS 模块的渲染导出名，默认 `draw`；
- `cppEntry`：生成 C++ 场景时调用的函数名；
- `cppArgs`：C++ 调用参数绑定；
- `display`：元素库中的图标、强调色、卡片摘要；
- `params`：导入后自动生成的参数控件。

**`cppArgs` 参数绑定**

支持对象写法，不再依赖固定参数 token 列表：

- `{ "param": "size" }`：读取导入参数；
- `{ "param": "size", "cast": "int" }`：按 C++ 类型转换，`cast` 支持 `int` / `float` / `uint16_t` / `bool`；
- `{ "param": "lineColorA", "color": true }`：按 RGB 转成 `sceneRGB()`；
- `{ "builtin": "tt" }`：读取内置运行值；
- `{ "literal": 1.0 }`：固定字面量；
- 旧版字符串 token 仍兼容。

内置运行值 token：

```text
x / y / size / count / speed / phase / tt / color / colorA / colorB
```

自定义参数通过 `{ "param": "参数 key" }` 动态绑定，不需要为每个元素修改主项目代码。

**`params` 参数形式**

每个参数支持：

- `key` / `label` / `type` / `default`；
- 数字范围：`min` / `max` / `step`；
- 下拉选项：`options`；
- UI 配置：`ui.control`、`ui.width`、`ui.accent`、`ui.unit`、`ui.help`。

`type` 可选：

```text
number / color / select / checkbox / text
```

`ui.control` 可选：

```text
number / slider / color / select / switch / text / textarea
```

`ui.width` 可选 `full` / `half`。`ui.accent`、`ui.unit`、`ui.help` 分别控制强调色、单位和提示文字。

**`display` 展示样式**

- `icon`：元素库 / 元素卡片图标，可使用 emoji 或短文本；
- `accent`：图标与摘要的强调色；
- `summary`：卡片摘要模板，例如 `"浪高 {size}px · {count} 层"`，用 `{参数 key}` 动态替换。

**动态预览与 C++ 场景**

- `dynamic: true` 时，前端只从 `/apps/elements/imported/` 加载元素 JS，按 `jsEntry` 调用；
- 导入元素进入 DIY 场景后，spec 会保存 UID、名称、runtime 与当前参数；
- 生成 C++ 场景时自动 include 该元素的 C++ 头文件，并按 `cppEntry` / `cppArgs` 生成调用，例如：

```cpp
#include "elements/imported/<包ID>/custom/ocean-wave.h"
...
elOceanWave(300, (int)(95), (int)(4), sceneRGB(53, 240, 208), sceneRGB(11, 79, 158), tt, (float)(1), (float)(0));
```

为兼容和安全，以下部分仍是白名单：

- 可用的参数控件类型；
- 内置运行值 token；
- `ui` / `display` 中允许的颜色、宽度、图标长度；
- 动态 JS 只能从 imported 目录加载。

自定义 CPE 的 C++ 函数签名需要与 `cppArgs` 一致；元素 JS/C++ 属于用户代码，导入前应确认来源可信。

接口：`GET /api/scenes` 列出已登记场景，`POST /api/scenes/publish` 写入并自动登记，`POST /api/apps/publish` 用于上架首页应用卡片；都只接受本机页面请求；场景代码上限 120KB，应用代码上限 200KB。

> 固件里原有的运行时图元引擎（`custom`）仍然保留；现在 DIY 更推荐直接生成专用 C++ 场景，因为复杂度只受 MCU 性能限制。

项目自带示例 [SCENEVAKL0sWuPHNaMN3V.cpp](firmware/CyberPrism/src/scenes/SCENEVAKL0sWuPHNaMN3V.cpp)：三条利萨茹曲线 + 呼吸光点，对应网页预览 [SCENEVAKL0sWuPHNaMN3V.js](apps/lissajous/SCENEVAKL0sWuPHNaMN3V.js)。新增场景不需要改 HTTP 层，`knownType` 会查询同一张 `kScenes` 表。

> 设备端仍然运行固件里的 C++ 场景，所以应用里选的场景决定上传后屏幕显示什么；DIY 代码负责网页预览、应用卡片和棱镜模拟器的效果。

> 本次新增了 `custom` 固件场景，更新项目后需要重新执行一次“一键编译并烧录”，真机才会识别 `type: "custom"`。

### 8.3 场景管理、标签与首页搜索

顶部导航 **场景管理** 用来维护固件场景的展示信息：所有场景都可以编辑展示信息和排序，但**内置场景不能删除**；自定义场景删除后会进入回收站，可恢复或物理删除。场景管理还提供 **共创场景库**：浏览社区共享场景、按名称 / 作者 / 分类搜索、一键导入，并在作者仓库 commit 更新后一键更新已导入场景。

**场景卡片**

- 显示预览动画、名称、场景 id、分类、标签（`tag-chip`），以及 `内置 / 导入 / 固件` 标记；场景卡片不再显示 `已编辑` 标记；
- 自定义且非导入的场景卡片右上角有 **DIY** 按钮，点击进入 DIY 场景编辑器继续改 C++ 代码；底部操作区保留编辑和删除；
- **导入场景基础参数可编辑**：通过 `.CPS` 或共创场景库导入的场景左上角显示 `导入`，不显示 DIY 按钮；可以点击编辑修改名称、分类、标签、适配模组和排序等基础参数，但不能进入 DIY 场景编辑器修改 C++ 实现；导入场景仍可删除；

**编辑场景（名称 / 分类 / 多标签 / 适配模组 / 排序）**

- 所有场景都可以编辑 **名称、分类（最多 3 个）、多个标签、适配模组、排序号、内置状态**（内置场景同样可以编辑展示信息）；
- **设为内置场景**：编辑弹窗里的勾选项。勾选后场景标记为“内置”，不能删除；每个场景都可以随时取消勾选（固件自带场景默认勾选），取消后即可删除。
- **分类支持多选**：最多选择 3 个分类，可勾选已有分类或输入新分类后点“添加”；自定义分类同样受 3 个上限约束，输入框在选满后会自动禁用；
- 标签输入用逗号或空格分隔，最多 **8 个**，每个最长 **16 字**；自动去重（不区分大小写），输入框下方实时预览标签 chip；
- **适配模组**：多选乐鑫官方模组，用于替换首页“屏幕与棱镜模拟”里原来的“适配开发板”显示；支持“全选 / 清空”，未单独修改时默认 `ESP32-S3 / ESP32 / ESP8266`（当前固件支持的核心）。可选的官方系列与模组：

  | 系列 | 模组 |
  |---|---|
  | ESP32-S 系列 | ESP32-S31 · ESP32-S3 · ESP32-S2 |
  | ESP32-C 系列 | ESP32-C6 · ESP32-C61 · ESP32-C5 · ESP32-C3 · ESP32-C2 |
  | ESP32-E 系列 | ESP32-E22 |
  | ESP32-H 系列 | ESP32-H4 · ESP32-H21 · ESP32-H2 |
  | ESP32-P 系列 | ESP32-P4 |
  | ESP32 系列 | ESP32 |
  | ESP8266 系列 | ESP8266 |

- 修改保存在服务端的 `firmware/CyberPrism/.scene-state.json`（已加入 `.gitignore`），**不会改动 `src/scenes/*.cpp` 源码**；
- 修改场景名称后，首页绑定该场景的应用卡片标题、应用搜索和参数弹窗会同步使用最新场景名称；
- 编辑内置场景不会覆盖固件里的 C++ 实现，只影响管理界面、首页搜索和模拟器的适配显示。

**分类管理**

- 场景管理工具栏新增 **分类管理**，可查看每个分类正在被多少个场景使用，并删除分类；
- 删除分类只影响分类筛选和分类选择列表，**不会删除或修改已经使用该分类的场景**；
- 被删除的分类记录在 `firmware/CyberPrism/.scene-categories.json`，不会出现在筛选 chips 和编辑分类候选中；已使用该分类的场景仍保留原分类显示；
- 分类管理弹窗中的数量为当前可见场景中使用该分类的数量；

**排序（升序）**

- 每个场景可以设置 **排序号**（编辑弹窗里的“排序”），数字越小越靠前；场景管理列表按排序号**升序**显示，卡片 id 后面会显示 `#排序号`；
- **首页应用库的卡片顺序也跟随场景排序**：应用按绑定场景的排序号升序排列；同一场景的多个应用再按应用自身 `order` 和名称排序；
- 修改排序后会立刻反映到场景列表和首页；排序号保存在 `.scene-state.json`，删除后恢复场景会保留原排序；
- 默认排序号（与之前首页顺序一致）：

  | 排序 | 场景 |
  |---|---|
  | 10 | 深海鱼缸 `aquarium` |
  | 20 | 数据雨 `rain` |
  | 30 | 曲速星场 `starfield` |
  | 40 | 脉冲环 `rings` |
  | 50 | 全息文字 `bitmap` |
  | 60 | 轨道时钟 `clock` |
  | 70 | 光绘利萨茹 `lissajous` |
  | 15 | 棱镜核心（3D）`prism-core` |\n| 80 | 冬雪 `snow` |
  | 90 | 线条鱼 `linefish` |
  | 100 | 自定义图元 `custom` |

- 之后新增/发布的自定义场景默认从 **500** 起往后排，可在编辑弹窗里改成任意排序号。

**删除与回收站**

- **内置场景不能删除**；卡片上不显示删除按钮，服务端也会拒绝删除请求。固件自带场景可以取消“内置”勾选后再删除，删除时会从 `registry.cpp` 的 build 区块移除并进入回收站，恢复后重新登记；
- **自定义场景**：删除时 `src/scenes/<sceneUid>.cpp` 会被移动到 `firmware/CyberPrism/.scene-trash/`，同时从 `registry.cpp` 注销；
- 回收站支持按条 **恢复**，也支持 **单个物理删除** 和 **一键清空回收站**；物理删除会移除回收站文件与场景元数据，**不可恢复**；
- 回收站里的内置场景（例如老版本隐藏的内置场景）只显示“恢复”，不提供物理删除；
- **删除场景后首页应用同步隐藏**：场景进入回收站后，绑定该场景的首页应用卡片立即隐藏；场景恢复后应用自动重新显示，应用源文件不会被删除；

**场景包导入 / 导出（.CPS）**

- 场景管理工具栏新增 **导出场景** 和 **导入场景**；
- **导出**：弹窗中勾选一个或多个场景，打包为 `.CPS`（ZIP 结构），每个场景使用独立目录 `scenes/<场景 UID>/`，目录内必须且只能包含一个 `.js` 文件和一个 `.cpp` 文件；不再生成 `manifest.json`，每个场景 JS 末尾会嵌入 `CYBERPRISM_SCENE_PACKAGE` 元数据标记块（场景展示 ID、名称、分类、标签、排序、应用 ID、C++ 文件路径等），导入时从 JS 中动态读取；
- **导入**：读取 `.CPS` 后先校验，全部通过才写入；新包从场景 JS 的元数据标记块读取场景信息，旧版带 `manifest.json` 的 `.CPS` 仍兼容；校验 JS 与 C++ 中的场景 ID 一致（`sceneId` / `sceneUid` 任一不一致会终止整次导入）、场景 UID / 展示 ID 格式、源码大小和 `enterSceneXxx` / `renderSceneXxx` 实现；
- **目录结构校验**：每个场景必须位于 `scenes/<场景 UID>/` 独立目录，且目录内必须且只能有一个 `.js` 文件和一个 `.cpp` 文件；缺少、重复或包含其他文件时整包拒绝导入；
- 导入预览会列出场景名称、展示 ID、场景 UID 和原分类；每个场景有独立勾选框（默认全选，可取消或使用“全选”切换），只导入勾选的场景；每个场景的分类输入框已自动填充原分类，可改成任意分类（逗号分隔，最多 3 个）；
- **重复提示**：导入预览会把场景名称、展示 ID、场景 UID 与当前场景库比较，重复时显示警告标识；名称 / 展示 ID 重复只提示、不阻止导入，场景 UID 重复时会在导入时重新生成唯一 UID，不会覆盖或跳过；
- **唯一场景 UID**：每次导入都会生成新的 `SCENE` + 16 位 UID，并把 `.CPS` 源文件中所有旧 UID 引用改写为新 UID，包括 JS 的 `sceneUid` / `type`、C++ 的 `@scene-uid`、`enterSceneXxx()` / `renderSceneXxx()` 函数名和 JS 元数据块；导入结果会同时返回源 UID（`sourceSceneUid`）和本地新 UID（`sceneUid`）；
- 导入时自动创建不存在的分类；不存在的分类会随场景写入 `.scene-state.json` 并出现在分类筛选 chips 中；
- **导入排序**：不沿用包内排序号；以当前场景库已有场景的最大排序号为基准，每个成功导入的场景依次 `+1` 追加到末尾（例如当前最大为 12，则导入两个场景得到 13、14）；
- 导入结果弹窗会列出成功导入的场景、各自分类、跳过的场景及原因，以及自动创建的分类；
- 导入会写入 `firmware/CyberPrism/src/scenes/<sceneUid>.cpp`、`apps/<应用目录>/<sceneUid>.js`，并自动更新 `registry.cpp` 自动登记区；应用目录冲突时会自动追加后缀，避免覆盖其他场景的应用。

```http
POST /api/scenes/export             # 导出场景源文件 { ids: [...] }
POST /api/scenes/import             # 导入场景包 { scenes: [{ sceneUid, sceneId, name, categories, tags, order, appId, js, cpp }] }
```

**共创场景库**

- 场景管理工具栏的 **共创场景库** 入口会打开远程场景库，支持按场景名称、作者、分类、仓库地址搜索；
- 元数据仓库为 [CyperPrismScene](https://github.com/yuan199696/CyperPrismScene.git)，本地克隆目录为 `D:\project\AI\CyperPrismScene`，元数据文件为根目录 `scenes.json`；提交方式见该仓库 README；
- `scenes.json` 是对象数组，每条记录：
  ```json
  {
    "author": "作者",
    "show_name": "列表展示名称",
    "category": "分类/子分类",
    "github_repo_url": "https://github.com/用户/场景仓库.git",
    "type": "scene"
  }
  ```
  `category` 支持最多 3 个分类，用 `/` 分割；`type` 固定为 `scene`；
- 点击 **一键导入** 会克隆或更新作者仓库，克隆后只允许根目录存在一个或多个 `.CPS` 文件和最多一个 README 文件，发现其他文件或目录会停止导入并提示“仓库不合法”；
- 一个仓库可包含多个 `.CPS`，每个 `.CPS` 可包含多个场景；导入后场景默认使用元数据分类，并自动创建不存在的分类；
- 远程场景首次导入同样会生成本地唯一场景 UID，而不是沿用作者仓库中的 UID；
- 已导入仓库会记录在 `remote_scene/imported.json`，包含作者、展示名称、仓库地址、commit id、已导入场景 UID 和源 UID → 本地 UID 映射；
- 远程仓库更新时通过该映射覆盖本地对应场景，保持本地场景 UID 不变，不会重复创建新场景；
- 远程导入/更新完成后会弹出结果框，展示作者、仓库地址、commit、成功导入/更新/跳过数量，以及每个场景的名称、展示 ID、本地 UID、源 UID 和分类信息；
- 在场景管理中删除共创导入场景时，会同步从本地导入记录中移除该场景 UID 和源 UID → 本地 UID 映射；仓库只剩这一个场景时整条记录删除，再次打开共创场景库可重新一键导入；
- 每次打开或刷新共创场景库会检查已导入仓库的最新 commit；commit 变化时显示 **更新** 按钮，点击后用最新仓库内容覆盖更新已导入场景，保留本地场景排序；
- 支持设置 Git 镜像地址，镜像地址会追加在元数据仓库和作者场景仓库地址前面，并持久化保存；
- 共创场景仓库中的 `.CPS` 同样必须符合“每个场景独立目录、目录内一个 JS 和一个 CPP”的格式；客户端会复用普通 `.CPS` 的导入校验。

```http
POST /api/scenes/remote             # 拉取共创场景元数据 { mirror }
POST /api/scenes/remote/updates     # 检查已导入仓库更新 { mirror, repoUrls }
POST /api/scenes/remote/record      # 记录导入作者 / show_name / 仓库地址 / commit id / sceneUids
POST /api/scenes/remote/import      # 克隆或更新场景作者仓库，返回 .CPS 文件
```

**标签与搜索**

- 每个场景自带一组默认标签，例如：

  | 场景 | 默认标签 |
  |---|---|
  | `aquarium` 深海鱼缸 | 鱼、水族、深海 |
  | `rain` 数据雨 | 雨、代码、黑客 |
  | `starfield` 曲速星场 | 星空、太空、科幻 |
  | `linefish` 线条鱼 | 鱼、线条、霓虹 |
  | `clock` 轨道时钟 | 时钟、时间 |
  | `rings` 脉冲环 | 几何、脉冲 |
  | `lissajous` 光绘利萨茹 | 几何、光绘 |
  | `bitmap` 全息文字 | 文字、字幕 |
  | `custom` 自定义图元 | DIY、图元 |

- **场景管理搜索**：按名称、id、分类、标签或适配模组过滤；
- **首页应用库搜索**：新增搜索框（“搜索应用 / 标签 / 模组”），实时匹配应用名称、英文名、一句话描述、分类、id、标签（场景应用文件里可选的 `tags` + 绑定场景的标签），以及绑定场景的**适配模组**（例如搜 `ESP32-C6`、`ESP32-H2` 或系列前缀 `ESP32-C` 都能命中对应场景的应用）；
- 标签只用于**搜索**：首页应用卡片的 UI 保持原样，不会在卡片上显示标签；
- 场景被隐藏后，首页上绑定该场景的应用会隐藏，场景恢复后自动回来；
- 如果多个应用复用同一个固件场景的 `type`（场景 UID），它们会共享该场景的标签；需要独立标签时，可以在场景应用文件里加 `tags: ['标签A', '标签B']`。

**新增接口**（均只接受本机页面请求）

```http
GET  /api/scenes                    # 场景列表（含 order / tags / modules / hidden / modified / builtin / native，按 order 升序）
GET  /api/scenes/trash              # 回收站（隐藏的内置场景 + 已删除的自定义场景文件）
GET  /api/scenes/categories         # 分类管理列表（分类名 + 使用场景数量 + 已删除分类）
POST /api/scenes/categories/delete  # 删除分类（不修改使用该分类的场景） { category }
GET  /api/modules                   # 乐鑫官方模组系列目录（编辑场景的“适配模组”用）
POST /api/scenes/export             # 导出 .CPS 所需场景源文件 { ids: [...] }
POST /api/scenes/import             # 导入 .CPS { scenes: [{ sceneUid, sceneId, name, categories, tags, order, appId, js, cpp }] }
POST /api/scenes/remote             # 拉取共创场景库元数据 { mirror }
POST /api/scenes/remote/updates     # 检查共创场景仓库更新 { mirror, repoUrls }
POST /api/scenes/remote/record      # 写入共创场景导入记录 { repoUrl, author, showName, category, commitId, sceneUids }
POST /api/scenes/remote/import      # 克隆 / 更新共创场景作者仓库 { repoUrl, mirror }
POST /api/scenes/meta               # 编辑名称/分类/标签/适配模组/排序/内置状态 { id, name, category, categories, tags, modules, order, builtin }
POST /api/scenes/delete             # 删除：内置场景拒绝；自定义场景移入回收站
POST /api/scenes/trash/delete       # 物理删除回收站里的单个自定义场景 { id }，内置场景拒绝
POST /api/scenes/trash/clear        # 一键清空回收站（跳过内置场景）
POST /api/scenes/restore            # 恢复单个场景
```

---

### 8.4 外壳方案（3D 打印）

首页顶栏的 **外壳方案** 会打开参数化外壳工作室，包含「配置器」和「外壳库」两个子 Tab：

- 配置器：选择开发板、屏幕模组与分光棱镜尺寸，左侧 3D 预览会实时更新；屏幕、棱镜和开发板尺寸都可以手动输入自定义值；
- 外壳库：内置 1.28" 圆屏到 3.5" 宽屏的 7 套外壳方案，选中后可查看 3D 预览、下载 3MF / STL / README，或点「二次编辑」把参数载入配置器继续修改；
- 预览支持**鼠标拖动旋转、滚轮缩放、双击/按钮重置视角**；
- 底座、屏幕压框、棱镜支架、底部盖板四部分可分别选择颜色，预览、历史记录和 3MF 中都会使用对应颜色；
- 点击「生成 3D 打印文件」后，服务端在项目根目录 **`enclosures/`** 下创建独立子目录，写入：
  - `CyberPrism-kit.3mf`：多色整机，四个对象分别带材料颜色，适合 P3C / AMS 叠色打印
  - `01-base.stl`：底座（含屏幕 45° 支撑、板卡定位柱、走线缺口）
  - `02-screen-frame.stl`：屏幕压框
  - `03-prism-holder.stl`：45° 棱镜支架
  - `04-lid.stl`：底部散热盖板
  - `README.md`：该方案的参数、颜色清单、拓竹打印设置与装配步骤
  - `manifest.json`：尺寸、三角面数、颜色、文件下载地址等元数据
- 生成的文件可直接导入 **Bambu Studio**：X1 Carbon / P1S / P1P / A1 的打印床为 256 × 256 × 256 mm；A1 mini 为 180 × 180 × 180 mm，生成器会在超限时拒绝并提示减小尺寸；
- 所有零件均为二进制 STL / 3MF，单位毫米，默认壁厚 2.4 mm，PLA/PETG、0.4 mm 喷嘴、0.2 mm 层高、3 墙、15%–20% 填充即可打印；棱镜支架的 45° 悬垂建议开启树状支撑。

**接口**（均只接受本机页面请求）

```http
GET  /api/enclosures                 # 已生成的自定义外壳方案列表
GET  /api/enclosures/library         # 7 套内置外壳方案（首次访问时自动生成文件）
POST /api/enclosures/generate        # 生成新方案 { boardId, board:{w,d,h}, screenId, screen:{w,h,t}, prism, wall, clearance, colors }
GET  /enclosures/<id>/<file>         # 下载 STL / 3MF / README / manifest
```

外壳生成器位于 [enclosure-generator.js](enclosure-generator.js)，生成目录会被保留，方便回溯和重新打印；再次生成不会覆盖旧方案。内置方案写入 `enclosures/library/<preset-id>/`，自定义方案写入带时间戳的独立子目录。

---
## 9. 固件与通信原理

### 9.1 显示

- 驱动：TFT_eSPI + 可选 ST7796 / ILI9341 / ST7789 / ST7735 / ILI9488 / GC9A01，4 线 SPI；ESP8266 默认 27MHz，ESP32 常用 40MHz。
- 分辨率：320 × 320，RGB565。
- 全屏刷新一帧约 200KB 数据；40MHz SPI 实测约 4.4MB/s，整帧约 45ms，因此**整帧重绘的帧率上限约 22fps**。
- ESP8266 / 经典 ESP32 采用直接绘制（内存放不下 200KB 帧缓冲）；**ESP32-S3 + PSRAM** 会自动启用帧缓冲加速：
  - 场景画进 PSRAM 里的 320×320 帧缓冲，再按 16×8 瓦片差异用 IDF SPI + DMA 只推变化区域；
  - 静态背景只发一次，实测线条鱼约 43fps、深海鱼缸约 30fps、冬雪约 30fps（40MHz）；
  - 相关实现：`firmware/CyberPrism/src/display_s3.cpp`，`USE_FRAMEBUFFER` 宏在 `config.h` 里按「ESP32-S3 + PSRAM」自动打开。
- 亮度是**软件调光**：绘制颜色时按亮度比例缩放 RGB。背光始终全亮，所以暗色内容依然清晰。

### 9.2 场景

`src/scenes/` 下每个场景是一个独立的小型渲染器文件：

> **场景标识**：每个场景有两套标识。**展示 ID** 用于场景卡片文字，也允许重复（例如多个自定义场景都可以叫 `my-scene`）；**场景 UID**（`SCENE` + 16 位数字/大小写字母）是全局唯一标识，用于 `.cpp` 文件名、`registry.cpp` 的 `kScenes[]` 键、设备推送 `type`、场景 JS 文件名与 `type`、场景管理操作与 API。场景 C++ 源文件固定为 `src/scenes/<sceneUid>.cpp`，场景 JS 文件固定为 `apps/<应用目录>/<sceneUid>.js`，例如 `SCENErv3MPfBj2phg18gn.cpp` / `SCENErv3MPfBj2phg18gn.js`。DIY 生成的 C++ 入口函数也按 UID 生成（`enterScene<UID>` / `renderScene<UID>`），因此展示 ID 重名不会造成符号冲突。内置场景登记在 [SCENE_META/SCENE_UID_BY_ID](server.js) 中；自定义场景的展示 ID 写在 C++ 的 `@scene-id` 注释和 JS 应用的 `sceneId` 字段，UID 写在 `@scene-uid`、`SCENE_UID` 宏和 `sceneUid` 字段。

- **鱼缸**：`src/scenes/SCENEEeMxo8uE5y2P4hBG.cpp`。分层绘制：深水四段渐变 + 水面光带 / 荡漾光纹 + 三道斜射光柱 → 起伏沙床、岩石剪影（顶缘受光）、珊瑚、海星、贝壳 → 摇摆海草（多条弧形草叶 + 发光尖端）→ 气泡（含两个固定“气泡口”）、浮游微粒、脉动水母 → 四种鱼（小丑鱼的白条纹带黑边、蓝倒吊的黄色尾鳍与黑色调色板纹、霓虹灯鱼的侧线、神仙鱼的长鳍与竖纹），偶尔有一条鲸鲨剪影横穿远水。整帧重绘、不做擦除状态机，代码简单且元素可自由重叠；320×320×RGB565 约 200KB/帧，40MHz SPI 下 ESP32 以 12fps 稳定运行，ESP32-S3 同款配置可更高。
- **数据雨**：20 列，每列有位置、速度、长度；亮头 + 渐隐尾部 + 网格。
- **星场**：极坐标星点，距离随时间指数增长，投影成从中心向外的轨迹。
- **脉冲环**：多个相位错开的圆环 + 刻度 + 旋转扫描点。
- **时钟**：七段数字，NTP 同步，冒号闪烁，秒进度条。
- **位图**：逐行扫描 1bpp 缓冲，把连续亮像素合并成横线绘制；叠加每 4 行一条扫描线和偶发水平撕裂。画面只在收到新位图或亮度变化时重画一次，不会每帧整屏刷新。
- **自定义 custom**：按 `custom` 字段里的图元清单绘制圆点 / 圆环 / 横线 / 十字 / 粒子环，支持静止、环绕、呼吸、漂浮四种运动，可带拖尾与暗渐变背景（背景支持任意单色 / 双色渐变，格式 `@bg,#RRGGBB,#RRGGBB`）；由 DIY 工作室生成，真机与网页预览使用同一套语义。
- **光绘利萨茹 lissajous**：示例专用场景，独立文件 `src/scenes/SCENEVAKL0sWuPHNaMN3V.cpp`，用三条频率比不同的参数曲线 + 呼吸光点展示“单独写渲染器”的路径。
- **冬雪 snow**：`src/scenes/SCENErv3MPfBj2phg18gn.cpp`。安静的雪夜构图：四段渐变夜空 + 静态星空 + 带光晕的冷月；用三角形拼出远 / 近两层山脊，山尖盖雪；前后两排松树（远景暗、前景亮，枝头积雪、左受光右侧阴影）；地面是起伏的雪坡，从雪面到屏幕底部做连续纵深渐变，并在月亮下方带一条冷色反光。远处一间小木屋：石基、木墙、积雪屋顶、烟囱与缓缓上升的炊烟，窗口透出暖光并在雪面上投下一小片暖色。雪片按 `z`（0 远 → 1 近）分三层：大小、亮度、下落速度、横向摆动幅度随深度变化，近处雪片画成小六角星；落地后按尺寸向地面高度图沉积积雪（单列高度不超过「积雪厚度」），开启「积满自动清除」（`snowClear`）后平均高度达到 85% 会重新开始；「林间小屋」（`snowman`）控制小屋显示。整帧重绘，S3 上由帧缓冲 + 16×8 瓦片差异推屏，静态背景不会每帧占 SPI 带宽。
- **线条鱼 linefish**：`src/scenes/SCENEl24HEbzIIXvDOKob.cpp`。纯线稿霓虹鱼：身体按「沿脊线角度采样」生成，头部圆润、尾部收成一点，轮廓由上下两条镜像折线闭合而成，并随游动做波浪摆动；尾鳍是两片带弧度的分叉尾，另有背鳍 / 腹鳍 / 胸鳍 / 鳃线 / 侧线 / 圆眼。鱼的体色沿身体从头部色渐变到尾部色（主色 / 辅色 + 绿色 / 琥珀 / 紫色 / 白色轮换），轮廓外再错位画一层暗色描边当霓虹光晕。鱼群参数会拆成几条大鱼 + 一队小鱼；背景是深水四段渐变 + 水面波纹 + 三道斜射光柱 + 深处暗流线，气泡与浮游微粒点缀，约每 20 秒有一尾巨型暗色线鱼从远景缓慢滑过。可选水母（默认 0 只）：圆形伞盖 + 扇贝状伞缘 + 五条缓慢摆动的触手，伞盖一收一放地脉动；`jellyType` 支持普通 / 发光（伞盖外再叠两层光晕、触手末端带光点）/ 随机；`jellyColorMode` 支持单色 / 渐变（`jellyColorA` → `jellyColorB`）/ 随机颜色（HSV 随机色相）；`jellySizeMin` / `jellySizeMax` 控制每只水母的随机体积。整帧重绘，无线条残影。**按键喂食**：BOOT 或 IO18(KEY3) 用户键短按（或网页 `F` / 参数面板「喂食」按钮）从水面上方撒下约 7 颗暖金色发光鱼食，BOOT 长按（或网页 `Shift+F`）撒约 12 颗（同时最多 18 颗）；鱼食缓慢下沉、轻摆、8–12 秒后消散。大鱼会转向并平滑游向最近的一颗，鱼嘴贴近时吃掉并溅起小水花/星光；小鱼群也会向鱼食下潜并争食，巨鱼不受影响；吃光鱼食后会平滑游回各自原本的巡游水深，没有鱼食时恢复原巡游。状态只在本次场景保留，切换/改参数后重置。**一键羽绒服**：设备 IO18 长按（或网页 `J` / 参数面板「一键穿羽绒服」按钮）可给大鱼、小鱼群和偶现巨鱼穿上珊瑚红 / 鹅黄 / 冰蓝 / 薄荷 / 香芋紫 / 樱花粉的蓬松羽绒服——蓬松鼓包、暗色包边、绗缝线，带奶油色毛边的连帽 / 毛领、短袖与罗纹袖口、下摆束带、斜口袋和抽绳；再按一次脱下。羽绒服只画在鱼体上，不改变游动 / 喂食逻辑。
- **场景注册表**：所有场景在 `src/scenes/registry.cpp` 的 `kScenes[]` 里登记 `{ sceneUid, enter, tick }`；新增专用场景 = 一个 `.cpp` + 一行登记，HTTP 层与网页端无需改协议。
- **共享绘制层**：`scene_gfx.cpp` 统一提供镜像、亮度、颜色混合、椭圆与随机数；场景文件只关心自己的画面逻辑。

所有绘制都经过 `scene_gfx.cpp` 的 `sceneRect / sceneCircle / sceneTri / scenePixel / sceneLine / sceneRing` 包装，统一处理左右镜像和亮度，场景文件不需要重复写镜像逻辑。

### 9.3 文字位图格式

- 320 × 320，1bpp（1 位 = 1 像素）；
- 每行 40 字节，共 12,800 字节；
- 行优先，MSB 在左：`bit 7` 是最左边的像素；
- `1` = 点亮，`0` = 背景；
- 浏览器在打包前，如果“棱镜镜像”开启，会把 `x` 坐标翻转为 `319 - x`；
- 开发板用 `fg` 颜色绘制所有 `1`，背景使用 `bg`（通常是黑色）。

### 9.4 持久化

- `/app.json`：最近一次应用配置；
- `/frame.bin`：最近一次上传的 1bpp 位图；
- 启动时先读位图，再读配置；如果读取失败就回到默认鱼缸。
- 使用 LittleFS，断电不丢。

### 9.5 网络

- ESP8266 / ESP32 均使用 STA 模式连接 `WIFI_SSID`；15 秒失败后切到 AP 模式；
- mDNS 主机名 `prism`（`http://prism.local`）；
- 内置 HTTP 服务器监听 80 端口；
- 所有 `/api/*` 响应都带 CORS 头，允许浏览器直接跨域访问；
- `OPTIONS` 预检由 `onNotFound` 统一返回 204。

### 9.6 ESP32-S3 帧缓冲 + DMA 推屏（性能优化）

> 适用于 **ESP32-S3**（双核 Xtensa LX7 240MHz，带 PSRAM 的模组，如 N16R8）。
> 经典 ESP32 / ESP8266 仍走原来的直接绘制路径，不受本节影响。

#### 为什么需要它

| 项目 | 数值 |
|---|---|
| 一帧像素 | 320 × 320 × 16bit = **200KB** |
| SPI 带宽 | 40MHz 实测约 **4.4MB/s**（27MHz 约 3MB/s，20MHz 约 2MB/s） |
| 整帧传输 | 40MHz 下约 **45ms** → 整帧重绘上限约 **22fps** |
| 60fps 所需 | 200KB × 60 = **12.3MB/s**（超过 40MHz 理论 5MB/s，也超过 80MHz 的 10MB/s） |

也就是说：CPU 再快也没用，**瓶颈在 SPI 带宽**。全屏每帧都重传 200KB，帧率上不去，屏幕会闪；要让画面顺滑，只能**少传数据**。

#### 踩过的两个坑

1. **TFT_eSPI 2.5.44 在 ESP32-S3 上的 `initDMA()` 不可用**：调用后所有普通 SPI 写都会失效，表现为画面冻结在调用前的内容（黑屏/停在启动画面）。经典 ESP32 上的 `initDMA()` 没有这个问题。
2. **面板在 80MHz 下不稳定**：实测整屏黑屏；60MHz 数据频率实测帧率也没有提升。**这块 TK015F4000 / ST7796 建议用 40MHz**（烧录面板允许手动选 80MHz，但实测可能黑屏）。

因此 S3 不能依赖 TFT_eSPI 的 DMA，而是改成：**TFT_eSPI 只做面板初始化，像素写入由 ESP-IDF SPI Master + DMA 接管**。

#### 方案结构

```text
场景渲染（aquarium / linefish / …，全部通过 scene_gfx 绘制）
   ↓  纯内存操作，不占用 SPI
PSRAM 帧缓冲 320×320 RGB565（TFT_eSprite，约 200KB，从 8MB PSRAM 分配）
   ↓  每帧做 16×8 瓦片哈希，和上一帧比较
变化的瓦片 → 同一行内合并成矩形 → 拷贝到内部暂存区
   ↓  一次 setWindow + 一次连续 DMA 传输
ESP-IDF SPI Master + DMA（SPI2_HOST，40MHz，SPI_DMA_CH_AUTO）
   ↓
ST7796 面板（仅发送变化的区域；静态背景只在第一帧发送）
```

要点：

- **静态背景只发一次**：水体渐变、光柱、沙床、珊瑚等每帧颜色不变，哈希相同，不会被重传；
- **变化区域合并**：连续变化的瓦片合并成一条矩形，减少 `CASET/RASET` 次数；
- **暂存区**：把矩形内不连续的 PSRAM 行拷贝到内部 RAM 暂存块，再用**一次 DMA** 发完，避免“每行一次 SPI 事务”的开销（这是帧率从 14fps 提到 40fps+ 的关键之一）；
- **整屏变化兜底**：变化超过 2/3 时直接整屏推一次，避免退化成大量小矩形；
- **静态化动画元素**：光柱、水面光纹、浮游微粒改为静态，减少每帧变化的行数（鱼、水母、气泡、水草仍然在动）。

#### 代码位置与开关

| 文件 | 作用 |
|---|---|
| [`firmware/CyberPrism/src/display_s3.h`](firmware/CyberPrism/src/display_s3.h) | 对外接口：创建帧缓冲、接管 SPI、强制整屏、差异推屏 |
| [`firmware/CyberPrism/src/display_s3.cpp`](firmware/CyberPrism/src/display_s3.cpp) | IDF SPI + DMA 驱动、CASET/RASET、瓦片哈希、暂存区推屏 |
| [`firmware/CyberPrism/config.h`](firmware/CyberPrism/config.h) | `USE_FRAMEBUFFER` 自动开关；`LCD_DATA_FREQ` 数据频率（默认 40MHz） |
| [`firmware/CyberPrism/src/scenes/scene_gfx.cpp`](firmware/CyberPrism/src/scenes/scene_gfx.cpp) | `GFX` 绘制目标：帧缓冲模式下指向 `TFT_eSprite`，否则指向 `tft` |
| [`firmware/CyberPrism/CyberPrism.ino`](firmware/CyberPrism/CyberPrism.ino) | 启动时创建帧缓冲、启动画面后接管 SPI、主循环里 `sceneTick → displayS3Present` |
| [`server.js`](server.js) / [`web/js/flash.js`](web/js/flash.js) / [`web/index.html`](web/index.html) | 烧录面板：乐鑫官网模组系列（14 个）+ PSRAM 开关 + 驱动/分辨率独立选择 + 编译场景多选 |

开关（`config.h`）：

```c
/* ESP32-S3 + PSRAM 自动开启；没有 PSRAM 的 S3 自动回退直绘 */
#ifndef USE_FRAMEBUFFER
  #if defined(CONFIG_IDF_TARGET_ESP32S3) && defined(BOARD_HAS_PSRAM)
    #define USE_FRAMEBUFFER 1
  #else
    #define USE_FRAMEBUFFER 0
  #endif
#endif

/* 像素 DMA 频率；40MHz 最稳，短线可尝试 60MHz（需自己验证） */
#define LCD_DATA_FREQ  40000000
```

烧录器里模组系列选 **ESP32-S3**、打开 **PSRAM** 开关即可，FQBN 会自动带
`FlashSize=16M,PSRAM=opi`；该板型下 TFT_eSPI 的初始化 SPI 会被自动钳制到 40MHz，有效像素速率由 `LCD_DATA_FREQ` 决定。
烧录日志里会出现：

```text
[显示] ESP32-S3 帧缓冲模式：PSRAM 帧缓存 + 变化区域 DMA 推屏（TFT_eSPI 只做面板初始化）
```

#### 实测性能（N16R8，320×320，40MHz，串口 `[perf]` 输出）

| 场景 | 渲染/帧 | 推屏/帧 | 实际帧率 | 对比（旧直绘） |
|---|---|---|---|---|
| 线条鱼 | 10ms | 10ms | **43–44fps**（请求 45fps） | ~14fps |
| 深海鱼缸 | 14–15ms | 15–17ms | **~30fps**（请求 60fps） | ~11fps |
| 冬雪 | 15ms | 12–13ms | **~30fps**（请求 30fps） | 旧版 ~20fps |
| 首帧 | — | ~45ms | 一次性整屏 | — |

串口日志示例：

```text
[fb] framebuffer ready: 320x320 @40MHz SPI, psram free=8166007
[perf] fps=39.8 render=9ms push=14ms heap=244484
```

#### 关于 60fps：结论与边界

- **全帧 60fps 在 40MHz 下物理上做不到**（需要 12.3MB/s，40MHz 实测只有 4.4MB/s）；80MHz 需要更短的排线，且这块面板实测 80MHz 黑屏；
- 60MHz 数据频率实测帧率没有提升——此时瓶颈已经变成“每帧瓦片哈希 + 矩形/窗口开销”，不是传输字节数（而且 60MHz 是否稳定还取决于排线，需要自己验证）；
- 参考屏幕卖家自带的 ESP-IDF + LVGL 示例：它同样用 `SPI_DMA_CH_AUTO` + `trans_queue_depth` + LVGL `buff_dma = true`，但 SPI 只跑 20MHz，靠 **LVGL 局部刷新**保持流畅——这印证了“DMA 是省 CPU / 重叠传输，不能突破 SPI 带宽；真正有效的是少传数据”；
- 想继续往上，可以：① 在更短排线下验证 60/80MHz；② 做更细粒度脏矩形（只推变化的列片段）；③ 双缓冲 + 异步 DMA 队列，把渲染和上一帧推屏重叠；④ 降低色深/分辨率（会牺牲画质）。

#### 注意事项

- 帧缓冲模式启用后，`/api/panel/init`、`/api/panel/invert` 会返回 400（面板已初始化并交棒给 IDF SPI），需要重启开发板才能重新初始化面板；
- 若出现黑屏/花屏：确认选的是带 PSRAM 的板型、接线正确（SCLK 12 / MOSI 11 / CS 10 / DC 9 / RST 8）、`LCD_DATA_FREQ` 是否为 40MHz；可先降到 20MHz 验证硬件；
- 想彻底回退到旧路径：把 `config.h` 的 `USE_FRAMEBUFFER` 手动改成 `0` 后重新烧录（S3 直绘约 10–14fps）；
- 帧缓冲模式对内存的要求：PSRAM 至少 ~250KB 可用；没有 PSRAM 的 S3 会自动直绘，不会崩溃。

---

## 10. HTTP API

开发板地址以 `http://prism.local` 为例。

### 10.1 查询

```http
GET /api/ping
GET /api/status
GET /api/app
POST /api/perf?on=1    # 开启逐帧串口性能日志
POST /api/perf?on=0    # 关闭
```

`/api/status` 返回：

```json
{
  "ok": true,
  "device": "CyberPrism",
  "version": "1.0.1",
  "ip": "192.168.3.102",
  "app": "线条鱼",
  "type": "linefish",
  "fps": 60,
  "brightness": 100,
  "rssi": -29,
  "uptime": 437,
  "clock": true,
  "chip": "ESP32-S3",
  "cpu": 240,
  "heap": 242288,
  "heapTotal": 316620,
  "psram": 8165735,
  "psramTotal": 8385783,
  "flash": 16777216,
  "sketch": 926320,
  "appTotal": 1310720,
  "sketchFree": 1310720,
  "fsUsed": 8192,
  "fsTotal": 1441792,
  "fpsActual": 29.8,
  "renderMs": 8.2,
  "pushMs": 11.4,
  "maxGapMs": 38.5,
  "perf": false
}
```

`fpsActual` / `renderMs` / `pushMs` / `maxGapMs` 是最近一个 4 秒帧窗口的实测统计（`maxGapMs` 用于观察 HTTP 轮询或握手是否造成周期性掉帧）。静态资源统计在 `/api/status` 中缓存，不再每次请求扫描 LittleFS。

资源相关字段（首页 Device storage 面板使用）：

| 字段 | 含义 |
|---|---|
| `chip` / `cpu` | 芯片型号、CPU 主频（MHz） |
| `heap` / `heapTotal` | 空闲堆内存 / 总堆内存（字节） |
| `psram` / `psramTotal` | 空闲 PSRAM / 总 PSRAM（无 PSRAM 的板子为 0） |
| `flash` | Flash 芯片容量（字节） |
| `sketch` | 当前固件占用字节数 |
| `appTotal` | 固件可用的程序分区大小（对应编译输出 “Maximum is …”） |
| `sketchFree` | 剩余可用的固件空间（ESP32 为 OTA 可用空间） |
| `fsUsed` / `fsTotal` | LittleFS 已用 / 总空间（字节） |
| `perf` | 逐帧串口性能日志是否开启（由 `/api/perf` 控制，默认 `false`） |

> 老版本固件不返回 `heapTotal`、`psram`、`appTotal`、`fsUsed` 等字段，网页会自动隐藏对应的空间行。

### 10.2 切换应用

```http
POST /api/app
Content-Type: text/plain; charset=UTF-8
```

请求体是 JSON：

```json
{
  "type": "SCENEEeMxo8uE5y2P4hBG",
  "name": "Deep Reef",
  "fps": 12,
  "brightness": 100,
  "fg": "#26F7FF",
  "bg": "#000000",
  "accent": "#FF2D95",
  "fish": 7,
  "plants": 6,
  "stars": 90,
  "speed": 1.0
}
```

`type` 必须是对应场景的 UID（例如 `SCENEEeMxo8uE5y2P4hBG`、`SCENEdegiidFCIYCfbiAC` 等），缺少的字段会用默认值补齐。开发板会立即切换场景并保存到 Flash。

PowerShell 示例：

```powershell
$body = '{"type":"SCENEdegiidFCIYCfbiAC","name":"Rain","fps":16,"fg":"#8CFF5A","accent":"#26F7FF","speed":1.2}'
Invoke-RestMethod -Method Post -Uri "http://prism.local/api/app" `
  -ContentType "text/plain; charset=UTF-8" -Body $body
```

### 10.3 亮度

```http
POST /api/brightness?value=70
```

### 10.4 实时打字文本（`/api/typing`）

```http
POST /api/typing
Content-Type: application/json

{"text":"你好，CyberPrism。\n第二行"}
```

供「键盘打字」网页元素把当前输入同步到设备屏幕：最多 128 个 Unicode 码点，保存每字出生时间和最近变化时间（用于淡入/闲置淡出），**不写入 LittleFS/app.json，重启即清空**；返回 `{"ok":true,"count":N,"revision":R}`。

### 10.5 上传文字 / 图案位图

```http
POST /api/frame?name=Hologram&fg=%2326F7FF&bg=%23000000&accent=%23FF2D95&fps=10&brightness=100
Content-Type: text/plain;charset=UTF-8

<12800 字节 1bpp 位图的 base64 文本，约 17068 个字符>
```

位图必须是 320×320、1bpp（行优先、MSB 在左、每行 40 字节），共 **12800 字节**。

> **为什么用 base64 文本而不是原始二进制？** 开发板用的 ESP WebServer 在 POST 时会先把请求体读进 C 字符串：原始二进制里的 `0x00` 会被当成字符串结尾截断，导致固件收到的长度不对（旧版报错 `Body must be exactly 12800 bytes`）。改成 base64 文本后没有 NUL 字节，所有平台都能完整接收；网页端会自动编码，手动调用时用 `base64 -w0 frame.bin` 即可。

成功后开发板会切到 `bitmap` 场景，并保存位图。推荐直接用管理界面里的文字工作台生成，不需要自己打包。

> ESP8266 的内存比较紧张：base64 文本请求体约 17KB，解析时会同时占用请求缓冲和字符串副本。实测 ESP32 / ESP32-S3 没有压力；如果 ESP8266 推送文字失败并伴随串口重启，优先换 ESP32 / S3，或减少同时驻留的其它功能。

> 老固件（2026-12 之前）仍按原始二进制接收，升级固件后才能用新版网页推送文字；文字工作台与固件版本要配套。

### 10.5 本地管理接口（场景）

以下接口服务于场景管理对话框与 DIY 发布流程，只接受本机页面请求：

**场景**

```http
GET  /api/scenes                    # 列出已登记场景（含 order / tags / modules / hidden / modified / builtin / native，按 order 升序）
GET  /api/scenes/trash              # 回收站（隐藏的内置场景 + 已删除的自定义场景文件）
GET  /api/scenes/categories         # 分类管理列表（分类名、使用数量、已删除分类）
POST /api/scenes/categories/delete  # 删除分类（使用该分类的场景不受影响） { category }
GET  /api/modules                   # 乐鑫官方模组目录（分组 + 默认适配模组）
POST /api/scenes/meta               # 编辑展示信息：{ id, name, category, tags: [], modules: [], order, builtin }
POST /api/scenes/delete             # 删除：内置场景拒绝，自定义场景移入 .scene-trash/
POST /api/scenes/trash/delete       # 物理删除回收站单个自定义场景 { id }
POST /api/scenes/trash/clear        # 一键清空回收站（内置场景保留）
POST /api/scenes/restore            # 恢复单个场景 { id }
POST /api/scenes/publish            # DIY 生成 C++ 场景并自动登记 registry.cpp
```

**应用库**

```http
GET  /api/apps                      # 列出 apps/*/<sceneUid>.js（首页应用库数据源）
POST /api/apps/publish              # 发布/覆盖应用或 DIY 场景卡片 { id, code, overwrite }
```

场景的展示信息保存在 `firmware/CyberPrism/.scene-state.json`（不入库）；`GET /api/scenes` 的标签用于首页应用库搜索，`modules`（适配模组）用于“屏幕与棱镜模拟”底部的适配显示。

---

## 11. 常见问题

### 屏幕全白 / 全黑

1. 检查 `BLK` 是否接 3V3（全黑通常是背光没亮）。
2. 检查 `CS`、`DC`、`RES` 是否插错。
3. 确认 `config.h` 里是 `ST7796_DRIVER`，`TFT_WIDTH/HEIGHT` 是 320。
4. 把 `SPI_FREQUENCY` 降到 `20000000` 试试。
5. 用万用表确认屏幕 VCC 有 3.3V。

### ESP32-S3 帧缓冲模式黑屏 / 花屏 / 画面不刷新

先确认烧录时模组系列选的是 **ESP32-S3**、**PSRAM 开关是打开的**，并看串口日志：

```text
[fb] PSRAM framebuffer ok, free psram=...
[fb] framebuffer ready: 320x320 @40MHz SPI, psram free=...
[perf] fps=... render=...ms push=...ms
```

排查顺序：

1. 没有 `[fb] ... framebuffer` 日志：选错了模组（普通 ESP32-S3 没有 PSRAM 会回退直绘），改用带 PSRAM 的模组；
2. 有日志但黑屏：把 `config.h` 里的 `LCD_DATA_FREQ` 临时降到 `20000000` 验证接线，再试 40MHz；同时确认 SCLK 12 / MOSI 11 / CS 10 / DC 9 / RST 8；
3. 画面只刷新一部分 / 撕裂：检查是不是把 `LCD_DATA_FREQ` 调得过高（80MHz 这块面板会黑屏），或排线过长；
4. 面板参数接口返回 400：帧缓冲模式下面板已交给 IDF SPI 初始化，这是预期行为，重启开发板即可重新初始化；
5. 想回到旧直绘路径：把 `config.h` 的 `USE_FRAMEBUFFER` 改成 `0` 重新烧录。

完整方案与原理见 [9.6 ESP32-S3 帧缓冲 + DMA 推屏](#96-esp32-s3-帧缓冲--dma-推屏性能优化)。

### 为什么 ESP32-S3 只有 30–44fps，能不能到 60fps？

不能靠整帧重绘做到：320×320×16bpp 一帧 200KB，40MHz SPI 实测约 4.4MB/s，整帧就要 45ms（≈22fps）；60fps 需要 12.3MB/s，超过 40MHz 的上限。现在的做法是 **PSRAM 帧缓冲 + 只推变化区域**，线条鱼实测 43–44fps、深海鱼缸 / 冬雪约 30fps。想继续提高只能：缩短排线验证 60/80MHz、做更细的脏矩形、渲染与推屏双缓冲重叠，或降低色深/分辨率。详见 [9.6](#96-esp32-s3-帧缓冲--dma-推屏性能优化)。

### 颜色反相（黑变白）

IPS 屏常见。取消 `config.h` 中这一行的注释，重新上传：

```cpp
#define TFT_INVERSION_ON
```

网页烧录面板对应勾选「IPS 颜色反相」。

### TK015F4000 定制屏（白底 / 反相）

部分 1.54″ 320×320 ST7796 模组（例如 **TK015F4000**）使用的是卖家定制初始化。

- **现象**：能显示鱼缸/时钟内容，但黑底变白底、颜色整体发白（负片）；只打开 `TFT_INVERSION_ON` 仍无效，或者开机又变回白底。
- **原因**：
  1. 通用 TFT_eSPI 的 ST7796 电源/VCOM/伽马参数与该面板不完全匹配；
  2. 卖家初始化序列中的 `0x11`（Sleep Out）和 `0x29`（Display On）会重置之前发送的反相状态，所以 **反相命令必须在整套初始化之后重新发送**。
- **处理**（网页烧录面板）：
  - 勾选 **「TK015F4000 初始化」**；
  - 勾选 **「IPS 颜色反相」**；
  - SPI 模式 `0`，频率 `20 MHz`，纵向偏移 `0`；
  - `CS → D8 / GPIO15`，`DC → D3 / GPIO0`。
- 固件启动顺序已调整为：`tft.init()` → TK015F4000 初始化 → `setRotation()` → 重新发送 `0x21`。

**相关代码**

开关宏（`firmware/CyberPrism/config.h`）：

```cpp
/* 使用 TK015F4000 的定制 ST7796 初始化序列（电源/伽马/VCOM） */
#ifndef PANEL_VENDOR_INIT
  #define PANEL_VENDOR_INIT 0
#endif

/* 320×320 面板在 320×480 GRAM 中的起始行（TK015F4000 实测为 0） */
#ifndef TFT_Y_OFFSET
  #define TFT_Y_OFFSET 0
#endif

/* IPS 屏黑白 / 整体反相 */
// #define TFT_INVERSION_ON
// #define TFT_INVERSION_OFF
```

反相与定制初始化序列（`firmware/CyberPrism/CyberPrism.ino`）：

```cpp
static void applyPanelInversion() {
#ifdef TFT_INVERSION_ON
  tft.writecommand(0x21);
  delay(10);
#endif
#ifdef TFT_INVERSION_OFF
  tft.writecommand(0x20);
  delay(10);
#endif
}

static void panelVendorInit() {
  tft.writecommand(0x11); delay(120);              // Sleep Out
  tft.writecommand(0x36); tft.writedata(0x48);     // MADCTL
  tft.writecommand(0x3A); tft.writedata(0x55);     // COLMOD: RGB565
  tft.writecommand(0xF0); tft.writedata(0xC3);     // 命令集切换
  tft.writecommand(0xF0); tft.writedata(0x96);
  tft.writecommand(0xB4); tft.writedata(0x01);     // 显示反转控制
  tft.writecommand(0xB7); tft.writedata(0xC6);     // 入口模式
  tft.writecommand(0xB9); tft.writedata(0x02);
  tft.writecommand(0xC0); tft.writedata(0xF0); tft.writedata(0x65);  // 电源控制
  tft.writecommand(0xC1); tft.writedata(0x15);     // 电源控制 2
  tft.writecommand(0xC2); tft.writedata(0xAF);     // 电源控制 3
  tft.writecommand(0xC5); tft.writedata(0x22);     // VCOM
  tft.writecommand(0xE8);                          // 驱动时序
  tft.writedata(0x40); tft.writedata(0x8A); tft.writedata(0x00); tft.writedata(0x00);
  tft.writedata(0x29); tft.writedata(0x19); tft.writedata(0xA5); tft.writedata(0x33);
  tft.writecommand(0xE0);                          // 正伽马
  const uint8_t gp[14] = {0xD0, 0x04, 0x08, 0x09, 0x08, 0x15, 0x2F,
                          0x42, 0x46, 0x28, 0x15, 0x16, 0x29, 0x2D};
  for (uint8_t v : gp) tft.writedata(v);
  tft.writecommand(0xE1);                          // 负伽马
  const uint8_t gn[14] = {0xD0, 0x04, 0x09, 0x09, 0x08, 0x15, 0x2E,
                          0x46, 0x46, 0x28, 0x15, 0x15, 0x29, 0x2D};
  for (uint8_t v : gn) tft.writedata(v);
  tft.writecommand(0xF0); tft.writedata(0x3C);     // 退出命令集
  tft.writecommand(0xF0); tft.writedata(0x69);
  delay(120);
  tft.writecommand(0x29);                          // Display On
  applyPanelInversion();                           // 0x11/0x29 会重置反相，必须补发
}
```

`setup()` 中的调用顺序：

```cpp
tft.init();
#if PANEL_VENDOR_INIT
  panelVendorInit();
#endif
tft.setRotation(SCREEN_ROTATION);
applyPanelInversion();          // setRotation 之后再次确保反相状态
#if TFT_Y_OFFSET > 0
  tft.setViewport(0, TFT_Y_OFFSET, SCR_W, SCR_H);
#endif
```

- **调试接口**（无需重烧）：
  - `/api/panel/invert?on=1`：发送 `0x21`（反相开）；
  - `/api/panel/invert?on=0`：发送 `0x20`（反相关）；
  - `/api/panel/init`：重新执行整套初始化序列。

### 红蓝反了

在 `config.h` 中取消这一行的注释：

```cpp
#define TFT_RGB_ORDER 1
```

默认不定义时使用 BGR；`1` 表示 RGB。改完重新上传。

### 画面偏移 / 边缘有彩条

部分 320×320 ST7796 模块的显存窗口有偏移。先确认买的是 **320×320** 而不是 320×480；再尝试：

```cpp
#define SCREEN_ROTATION 2
```

如果仍然偏移，需要在 TFT_eSPI 的 ST7796 初始化里调整 `colstart/rowstart`，不同批次面板不完全一致。

### 插上屏幕后板子不启动

`GPIO15` 启动电平问题。把 `CS` 从 `D8` 改到 `D0`，并修改：

```cpp
#define TFT_CS 16
```

### 连不上 Wi-Fi

- ESP8266 只支持 2.4GHz；
- 检查 SSID / 密码；
- 看串口输出；
- 15 秒后会自动进入 AP 模式：连 `CyberPrism` / `cyberprism`，访问 `http://192.168.4.1`。

### `prism.local` 打不开

mDNS 在部分 Windows 环境不稳定。直接用串口打印的 IP 地址，或者在路由器后台找 `cyberprism` 设备。

### 插上 USB 没有 COM 口

1. 在烧录面板的「USB 串口驱动」卡片看状态：`MISSING` 时在「驱动类型」下拉选择对应驱动后点 **安装驱动**，详见 [串口驱动](#usb-串口驱动)；
2. 换一根确定能传数据的 USB 线，直接插主板 USB 口；
3. 打开 **设备管理器 → 端口 (COM 和 LPT)**：带黄色感叹号的设备就是缺驱动；
4. Windows 也可以手动下载 [CH341SER.ZIP](https://www.wch-ic.com/downloads/ch341ser_zip.html) 或 [CP210x 驱动](https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers)，解压/运行后重新插拔。

### 管理界面连接失败

- 确认电脑和开发板在同一 Wi-Fi；
- 用浏览器直接打开 `http://开发板IP/api/status`，能返回 JSON 说明板子正常；
- 如果页面通过 HTTPS 打开，浏览器会阻止访问 HTTP 开发板（混合内容），请用本项目自带的 `http://localhost:3000`。

### 推送文字失败 / 400

- 位图必须是 **320×320、1bpp、12800 字节**；请用管理界面的文字工作台推送；
- 新版固件接收的是 **base64 文本**（约 17068 字符），网页会自动编码；如果用命令行手动上传，记得先 base64；
- 看到 `Body must be base64 of a 12800-byte ...`：检查请求体是不是 base64 文本、有没有被截断；
- 看到 `Bad base64 frame`：base64 内容不完整或混入了非 base64 字符；
- 老固件报错 `Body must be exactly 12800 bytes`：升级到最新固件（base64 传输）。
- 串口能看到 `[frame] decode failed ...` 时，说明接收到了但解码失败，重新推送一次即可。

### 画面闪烁 / 撕裂

分平台说明：

- **ESP32-S3 + PSRAM（推荐配置）**：固件会自动启用 **PSRAM 帧缓冲 + 变化区域 DMA 推屏**（详见 [9.6](#96-esp32-s3-帧缓冲--dma-推屏性能优化)）。场景先画进内存，再把变化的区域推给屏幕，静态背景不重复发送。线条鱼实测 43–44fps、深海鱼缸 / 冬雪约 30fps，整屏闪烁基本消失。如果仍然明显闪烁：
  1. 确认选的是带 PSRAM 的板型，串口有 `[fb] framebuffer ready` 和 `[perf]` 日志；
  2. 确认 `LCD_DATA_FREQ` 与烧录面板选择一致（这块面板建议 40MHz，80MHz 可能黑屏）；
  3. 缩短杜邦线并共地。
- **ESP8266 / 经典 ESP32**：鱼缸等动态场景仍采用**每帧完整重绘**（没有 PSRAM 放不下 200KB 帧缓冲）。这样屏上任何时刻显示的都是完整一帧，不会出现“擦旧→画新”造成的拖影；代价是每帧约 200KB 数据，帧率受 SPI 带宽限制。若闪烁明显，可以把帧率降到 10fps 或更低、缩短杜邦线、在 20–40MHz 之间调整 SPI。

> 说明：市面上“全息鱼缸”成品多用 ESP32-S3 + PSRAM 开全屏帧缓冲 + DMA 推屏实现高帧率无闪烁；本项目的 S3 路线与之类似（帧缓冲 + 局部 DMA 刷新），ESP8266 没有 PSRAM，只能走“快速整帧重绘”这条等价路线。

### 中文显示不出来

文字是浏览器渲染的位图，所以中文、表情、Logo 都可以。如果预览里是方块，说明你的系统缺少对应字体，换一个字体或安装中文字体即可。

### 界面字体加载失败 / 没有网络

管理界面的 DM Sans、Orbitron、JetBrains Mono 来自 Google Fonts。加载失败时会自动回退到系统字体，功能不受影响。开发板本身不依赖互联网（只有 NTP 时钟需要）。

### 能不能播放视频 / GIF

不能。ESP8266 没有足够的 RAM 和带宽解码视频。本项目提供的是程序化动态场景 + 静态位图特效。想要视频效果，需要换成 ESP32-S3 等更强的主控。

### 会不会很耗电 / 发热

屏幕背光约 100mA，ESP8266 Wi-Fi 峰值约 170mA，整体不到 0.5A。长时间运行温热正常。光学件避免阳光直射。

---

## 12. 目录结构

```text
CyberPrism/
├── README.md                  # 本文
├── package.json               # npm start
├── server.js                  # 静态服务器 + /api/apps + 本地一键烧录 API + /api/enclosures
├── enclosure-generator.js     # 参数化 3D 外壳 / STL 生成器
├── enclosures/                # 3D 打印文件：library/<内置方案> + 自定义方案子目录
├── apps/                      # 可插拔应用（每个应用一个独立文件夹）
│   ├── _kit.js                # 共享 Canvas 绘图工具
│   ├── aquarium/SCENEEeMxo8uE5y2P4hBG.js
│   ├── rain/SCENEdegiidFCIYCfbiAC.js
│   ├── starfield/SCENEjTm4iEQPVMTQ57AL.js
│   ├── rings/SCENEScLpaeMPzXljojqD.js
│   ├── text/SCENE6C51xGadLFrGw9uM.js
│   └── clock/SCENEGeFKdm82VvdUw6mv.js
├── firmware/
│   └── CyberPrism/
│       ├── CyberPrism.ino     # 启动、HTTP API、持久化
│       ├── config.h           # Wi-Fi / 屏幕 / 引脚 / 镜像配置
│       ├── scenes.h           # AppState、绘制 API、场景声明
│       └── src/
│           ├── display_s3.h/.cpp  # S3 PSRAM 帧缓冲 + IDF SPI/DMA 差异推屏
│           └── scenes/
│               ├── scene_gfx.h/.cpp  # 共享绘制、镜像、亮度、随机数
│               ├── state.cpp         # app / frameBits 定义
│               ├── custom.cpp        # 旧 custom spec 兼容解析（setCustomScene）
│               ├── registry.cpp      # 场景注册表（唯一的场景清单，键为 sceneUid）
│               ├── SCENEEeMxo8uE5y2P4hBG.cpp  # aquarium · 深海鱼缸
│               ├── SCENEdegiidFCIYCfbiAC.cpp  # rain · 数据雨
│               ├── SCENEjTm4iEQPVMTQ57AL.cpp  # starfield · 曲速星场
│               ├── SCENEScLpaeMPzXljojqD.cpp  # rings · 脉冲环
│               ├── SCENEGeFKdm82VvdUw6mv.cpp  # clock · 轨道时钟
│               ├── SCENE6C51xGadLFrGw9uM.cpp  # bitmap · 全息文字
│               ├── SCENEVAKL0sWuPHNaMN3V.cpp  # lissajous · 光绘利萨茹
│               ├── SCENErv3MPfBj2phg18gn.cpp  # snow · 冬雪
│               ├── SCENEl24HEbzIIXvDOKob.cpp  # linefish · 线条鱼
│               ├── SCENEZuBXsTdE83rRVGuX.cpp  # my-scene · 自定义场景
├── web/
│   ├── index.html             # 管理界面
│   ├── assets/                # 站点图标（SVG + 32/180 PNG）
│   ├── css/
│   │   ├── tokens.css         # 设计 token（明暗主题）
│   │   ├── base.css           # 顶栏 / 基础排版 / 内联模拟器
│   │   ├── workspace.css      # 应用库 / 卡片 / 分页 / 设备弹层
│   │   ├── composer.css       # 参数面板 / 文字工作台 / 响应式
│   │   ├── flash.css          # 一键烧录弹窗
│   │   ├── simulator.css      # 屏幕与棱镜模拟器
│   │   ├── tutorial.css       # 新手教程
│   │   ├── diy.css            # DIY 场景工作室
│   │   └── enclosure.css      # 外壳方案工作室
│   └── js/
│       ├── catalog.js         # 应用加载器（扫 /api/apps + 动态 import）
│       ├── scenes.js          # createScene 适配层
│       ├── simulator.js       # 屏幕与棱镜模拟器
│       ├── tutorial.js        # 交互式新手教程
│       ├── diy.js             # DIY 模板、校验、预览与发布
│       ├── text.js            # 文字渲染 + 1bpp 打包
│       ├── device.js          # 开发板 HTTP 客户端
│       ├── flash.js           # 一键烧录前端逻辑
│       ├── enclosure.js       # 外壳方案交互、实时预览与下载
│       └── app.js             # 界面状态与交互
├── docs/
│   ├── wiring.svg             # 接线图
│   ├── optics.svg             # 光路原理图
│   ├── aquarium.png           # 深海鱼缸场景预览
│   ├── linefish.png           # 线条鱼场景预览
│   ├── linefish-jelly.png     # 线条鱼 + 水母效果
│   ├── snow.png               # 冬雪场景预览
│   ├── manager-light.jpg      # 界面截图（浅色）
│   └── manager-dark.jpg       # 界面截图（深色）
├── .tools/                    # 自动下载的 arduino-cli（忽略）
└── .build/                    # 编译缓存与生成的 config.h（忽略）
```

---

## 快速检查清单

- [ ] 屏幕默认 320×320 ST7796（或其他支持的驱动），3.3V 逻辑；
- [ ] 如果使用 ESP32 / ILI9341 等，在烧录面板选择对应模组、显示驱动和分辨率，确认默认 GPIO；
- [ ] `SCL→D5`、`SDA→D7`、`CS→D8`、`DC→D3`、`RES→D2`、`BLK→3V3`；
- [ ] 所有 GND 共地；
- [ ] **路线 A**：Arduino 装了 ESP8266 3.x 与 TFT_eSPI，`config.h` 改了 Wi-Fi，开发板选 NodeMCU 1.0，串口 115200 能看到 IP；
- [ ] **路线 B**：或直接用网页「烧录固件」安装工具链、选端口、填 WiFi/屏幕参数、一键编译烧录；
- [ ] `npm start` 后浏览器能打开 `localhost:3000`；
- [ ] 管理界面能连接 `http://开发板IP`；
- [ ] 棱镜底面贴住屏幕有效区，出光面贴黑纸；
- [ ] 关灯、亮度 100%、从侧面观察。

如果只能记住一件事：**黑底、高亮、暗环境、侧面看**。
