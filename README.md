# CyberPrism（赛博棱镜）

**一块屏幕、一枚分光棱镜，把像素折叠进玻璃内部，让画面悬浮在空气中。**

CyberPrism 是一个桌面全息显示项目：通过`ESP8266 / ESP32`等开发板驱动`LCD`等屏幕，画面经过 45° 分光棱镜反射后，在玻璃内部形成悬浮的虚像。配套的本地 Web 管理界面负责设备连接、实时预览、参数调节、固件烧录、场景与元素管理。

无需硬件也可以先在浏览器里体验完整的管理界面和棱镜模拟器。

<p align="center">
  <img src="docs/light.png" width="49%" alt="CyberPrism 管理界面浅色主题">
  <img src="docs/dark.png" width="49%" alt="CyberPrism 管理界面深色主题">
</p>

---

## 目录

- [项目简介](#项目简介)
- [功能特性](#功能特性)
- [技术架构](#技术架构)
- [快速开始](#快速开始)
- [如何部署](#如何部署)
- [如何使用](#如何使用)
- [配置说明](#配置说明)
- [项目结构](#项目结构)
- [开发与扩展](#开发与扩展)
- [常见问题](#常见问题)
- [许可证](#许可证)
- [完整手册](#完整手册)
- [开源致谢](#开源致谢)
- [赞助致谢](#赞助致谢)
- [交流学习](#交流学习)

---

## 项目简介

| 项目 | 说明 |
|---|---|
| 显示尺寸 | 240 × 240、320 × 320、480 × 480（2.16″ AMOLED）等 |
| 主控 | ESP8266 / ESP32 / ESP32-S3 等 |
| 显示驱动 | ST7796 / ILI9341 / ST7789 / CO5300 AMOLED（QSPI）等（以烧录面板选项为准） |
| 光学结构 | 立方体分光棱镜（如30 × 30 × 30 mm ） |
| 管理界面 | 浏览器访问本地 Node 服务 |
| 设备通信 | 浏览器通过局域网直接连接开发板 |
| 固件烧录 | 可由网页一键编译烧录 |
| 运行依赖 | Node.js 18+；Web 界面无需构建步骤 |
| [共创元素库](https://github.com/yuan199696/CyperPrismElement.git) | 迭代中，下载全球用户分享的元素 |
| [共创场景库](https://github.com/yuan199696/CyperPrismScene.git) | 下载全球用户分享的场景 |

管理界面本身是静态页面，但**不能直接双击 `web/index.html` 打开**。场景文件、应用列表、固件烧录、共创库等能力依赖本地 Node 服务，请通过 `npm start` 启动后访问 `http://localhost:3000`。

---

## 功能特性

- **悬浮显示**：黑底高亮画面经分光棱镜反射后悬浮在玻璃内部，支持镜像校正。
- **Web 管理台**：应用卡片、实时预览、参数调节、一键推送、明暗主题、响应式布局。
- **屏幕与棱镜模拟器**：没有硬件也能查看应用效果、调参数和预览推送结果。
- **一键烧录固件**：网页内安装工具链、选择开发板 / 屏幕 / 分辨率、填写 Wi-Fi、编译并上传，无需打开 Arduino IDE。
- **2.16″ AMOLED（CO5300 QSPI）**：支持 H0216F002AMV0 与 **Waveshare ESP32-S3-Touch-AMOLED-2.16**；H0216 默认仍为 320×320 居中，开启缩放铺满后按 480×480 填充；Waveshare 自动使用原生 480 自适应铺满（首页模拟器可切换缩放铺满），QSPI 四线推屏。Waveshare 上的「呼吸蝴蝶」会自动启用 QMI8658 倾斜 / 摇一摇快扇、BOOT 短按切辉光 / 长按切镜像与 96 粒子状态池，原生 480×480 下自动走 40 行全屏条带推屏。接线见 [MANUAL 4.6](MANUAL.md#46-216-英寸-480480-amoledco5300qspi) / [4.7 Waveshare](MANUAL.md#47-waveshare-esp32-s3-touch-amoled-216)。
- **内置应用与全息文字**：鱼缸、数据雨、星场、时钟、文字、光绘、冬雪、线条鱼、**呼吸蝴蝶**、**棱镜核心（3D）** 等；中文文字由浏览器渲染为位图，不依赖设备字库。
- **线条鱼按键喂食 + 一键羽绒服**：内置「线条鱼」场景支持设备 **BOOT / IO18 短按撒一把鱼食、BOOT 长按撒一大把、IO18 长按给鱼群穿/脱羽绒服**；网页端点击参数面板「喂食」/「一键穿羽绒服」按钮，或按 `F`（`Shift+F` 大把）/ `J`（羽绒服）。中间 PWR 键仍用于切换已保存场景，不用于喂食或换装。暖金色发光鱼食从上方落下，大鱼转向追食、小鱼群下潜争食，吃掉时有小水花/星光；吃完后鱼群会平滑游回自己原本的巡游水深，无鱼食时恢复原巡游。「一键羽绒服」会给大鱼、小鱼群和偶现的巨鱼穿上珊瑚红 / 鹅黄 / 冰蓝 / 薄荷 / 香芋紫 / 樱花粉的蓬松羽绒服（蓬松鼓包、暗色包边、绗缝线，带奶油色毛边的连帽 / 毛领、短袖与罗纹袖口、下摆束带、斜口袋和抽绳），再按一次脱下。
- **元素系统**：构成场景的最小单位，可组合元素库、`.CPE` 元素包导入 / 导出、Fabric.js 元素工坊、共创元素库；新增 **AI 创意**，用自然语言生成带 JS / C++ / 元素 ID 的可导入元素。
- **AI 创意**：元素库工具栏打开 AI 弹层；读取当前烧录配置（模组 / 芯片 / PSRAM / 驱动 / 分辨率）自动决定元素设计画布与质量等级（如 Waveshare 2.16 AMOLED 480×480 采用旗舰质量）；默认 DeepSeek，可配置任意 OpenAI / Anthropic 兼容供应商与全局提示词；对话中展示思考过程、Token（输入 / 输出 / 缓存命中）和元素卡片，支持自动加入多级分类、下载 `.CPE`；每次成功生成会保存为本地对话历史，可选择历史回看、继续对话反复修改，并「重新生成并覆盖」原元素。
- **场景管理**：场景是最终显示在终端的画面，支持DIY 场景、场景包导入 / 导出、标签、排序、分类管理、首页搜索。
- **共创元素库**：从 GitHub 元数据仓库发现元素，支持远程拉取元素库、一键导入、更新检查和导入记录。
- **共创场景库**：从 GitHub 元数据仓库发现场景，支持远程拉取场景库、一键导入、更新检查和导入记录。
- **参数化外壳（实验中）**：内置多套 1.28"–3.5" 外壳方案，可生成 STL / 3MF 或二次编辑；另有 **Waveshare 2.16 AMOLED 专属免螺丝可调俯仰外壳**（74 × 52 mm 底座、屏幕朝上、棱镜位于显示区正上方、顶部开口 C 形卡座、**底盖向上插入 + 4 支加粗盖板侧插销（Ø2.7 杆 / Ø2.8 孔）**、**插销式左侧盖（Ø3.5 杆插入左轴 Ø3.6 孔）**、可抽拔定位销四档定位（默认 40 mm）；v9.0 使用 Sculta-Pipe 真布尔重做，6 件全部水密；取消独立棱镜支架，托盘四角一体 5 mm L 形低定位唇（顶面降低 1.5 mm）；小轮毂支柱 Ø3.4×9.2（0.10 mm/边）；底座 C 形卡座加厚（弹臂 2.8×6、鞍体 r12、开口 8.86）；调节耳座/四孔盘在观看右侧（−X）、USB/后侧（−Y），插销式侧盖在观看左侧（+X）；倾角增大时棱镜向后（−Y）倒；左右各两个 18.5×20 mm 大侧窗；五孔 Ø3.6 + Ø4.2 导入锥；仅 1 个完整 3MF。
- **本地优先**：应用、场景和参数保存在本地；设备推送走局域网，不依赖云端账号。

---

## 技术架构

```text
┌──────────────────────────────┐
│ 浏览器管理界面（web/）        │
│ 应用卡片 / 参数 / 场景 / 模拟器 │
└──────────────┬───────────────┘
               │ HTTP / JSON
      ┌────────┴─────────┐
      │                  │
┌─────▼──────┐    ┌──────▼────────────┐
│ 本地 Node  │    │ ESP8266 / ESP32   │
│ server.js  │    │ 固件 + 屏幕 + 棱镜 │
└─────┬──────┘    └───────────────────┘
      │
      ├─ 静态文件与本地管理 API
      ├─ 场景包 / 元素包导入导出
      ├─ 共创库元数据与 Git 仓库
      └─ arduino-cli 一键烧录
```

- 应用切换、亮度、帧数据和文字位图由浏览器直接请求开发板。
- 文件管理、场景导入导出、共创库和固件烧录由本地 Node 服务完成。
- 开发板与运行管理界面的电脑需要在同一局域网；烧录则必须连接运行 Node 服务的这台电脑的 USB。

---

## 2.16 AMOLED 出厂固件恢复

Waveshare 官方提供了一份 **完整 16MB Flash 出厂镜像**，可用于排除屏幕、供电、FPC 和面板初始化问题。它会覆盖整片 Flash（包括当前 CyberPrism 固件、NVS 和文件系统），恢复后需要重新烧录项目固件。

- 文件名：`ESP32-S3-Touch-AMOLED-2.16_FactoryOnly_20260318.bin`
- 大小：`15,859,712` 字节
- SHA-256：`B6C403E95C6E53EB5417F3E23A0BE2E6266734896962BBBA1B9906FF1B67762B`
- 仓库路径：`firmware/ESP32-S3-Touch-AMOLED-2.16_FactoryOnly_20260318.bin`

下载地址：

```text
https://raw.githubusercontent.com/waveshareteam/ESP32-S3-Touch-AMOLED-2.16/main/firmware/ESP32-S3-Touch-AMOLED-2.16_FactoryOnly_20260318.bin
```

烧录命令（Windows，COM9 换成实际串口）：

```powershell
esptool --chip esp32s3 --port COM9 --baud 921600 write_flash 0x0 .\ESP32-S3-Touch-AMOLED-2.16_FactoryOnly_20260318.bin
```

如果无法连接，按住 **BOOT**，点一下 **RST**，再松开 BOOT 后重试。看到 `Hash of data verified.` 即烧录完成；断电重上电，屏幕应显示官方出厂画面。

> 这张板子的 AMOLED 必须使用 **ESP32 Arduino 核心 3.3.x + GFX Library for Arduino 1.7.0** 这一组版本；旧核心 2.0.17 下 CO5300 的 QSPI 写入会初始化成功但屏幕不刷新。项目的一键烧录面板需要安装对应核心版本。

烧录面板选择 **Waveshare AMOLED 2.16** 后会自动选中核心 **3.3.12**，并在工具链中显示 **GFX Library for Arduino 1.7.0**；该行支持复制下载链接、复制安装命令、在线安装/修复、本地 ZIP 安装四种方式。

管理页模拟器底部的 **圆角遮罩** 配置可在屏幕边缘叠加黑边：位置可选关闭 / 上 / 下 / 左 / 右 / 全部，默认关闭；遮罩面积滑块 0–20%，表示对应屏幕边长的黑边宽度百分比（上下按高度、左右按宽度，全部时四边分别计算）；切换场景时遮罩会自动重置为关闭。遮罩作用于最终推屏，不改变场景本身，可遮挡 AMOLED 物理圆角并让悬浮画面没有亮边。设置会随设备保存，页面也会记住本地选择。

Waveshare 预设与其他模组均默认选中 **左右镜像**。Waveshare 自动采用 **原生 480 自适应（铺满）**，不需要手动勾选：使用 480×480 画布，场景在逻辑 320 坐标系里描述、由矢量绘制层按目标分辨率重新栅格化，不是把 320 位图简单放大，画面铺满屏幕以弱化面板圆角/黑边。原生模式推屏数据量较大（Snow 场景实测约 20fps，80MHz QSPI 约 22–23fps；Waveshare 默认使用 80MHz，可在烧录页改回 40MHz）。首页模拟器底部另有 **缩放铺满** 开关，默认关闭；开启后设备用 320×320 场景最近邻放大铺满当前面板，适合其他分辨率/对比测试，但画质较低。缩放已抽成公共显示层：Waveshare、H0216 两个 CO5300 后端以及 ESP32-S3 帧缓冲后端都走同一套 320→面板分辨率的缩放；目标分辨率来自烧录配置。自定义文字/位图场景仍受 320 位图源限制。烧录面板的 **镜像方向** 下拉可选择 关闭 / 左右镜像 / 上下镜像 / 上下左右镜像。**安装方向** 现在会写入 CO5300 的 MADCTL，支持 0° / 90° / 180° / 270°；上下镜像内部通过“左右镜像 + 额外 180° 旋转”等价实现。

缩放目标分辨率由烧录配置决定（AMOLED 用 `AMOLED_PANEL_W/H`，其他帧缓冲屏用面板 `SCR_W/H`）。H0216 和 Waveshare 2.16 480×480 已有完整预设；其他尺寸/型号的 AMOLED 仍需要补充对应驱动、初始化、引脚和分辨率预设才能工作，不能仅凭屏幕尺寸自动识别；非正方形屏还需要额外的构图/裁切策略。

手动编译时的关键依赖：

```bash
arduino-cli core install esp32:esp32@3.3.12
arduino-cli lib install "GFX Library for Arduino@1.7.0"
arduino-cli lib install TFT_eSPI
```

FQBN：

```text
esp32:esp32:esp32s3:FlashSize=16M,PSRAM=opi,PartitionScheme=huge_app,CDCOnBoot=cdc
```

烧录面板勾选 **国内镜像** 时，ESP32 核心与工具链优先走 `dl.espressif.cn`；如果国内源安装失败，服务端会自动改用官方索引和官方版本重试，并在日志里显示 `[镜像] 自动回退官方源重试…`。

## 快速开始

### 1. 准备环境

- **Node.js 18 或更高版本**（推荐 Node 22 LTS 或更高）
- 现代浏览器（Chrome / Edge）
- 可选硬件：
  - ESP8266 NodeMCU / ESP32 / ESP32-S3 等开发板
  - 320 × 320 SPI 屏幕
  - 30 × 30 × 30 mm 分光棱镜

### 2. 启动管理界面

```bash
git clone <你的仓库地址>
cd CyberPrism
npm start
```

打开：

```text
http://localhost:3000
```

本项目当前没有运行时 npm 依赖，无需先执行 `npm install`，也没有前端构建步骤。

### 3. 先不接硬件体验

启动后可以直接：

1. 浏览首页应用卡片；
2. 点击卡片右上角滑杆按钮调节参数；
3. 查看屏幕与棱镜模拟器；
4. 打开「场景管理」查看内置场景、导入 / 导出场景包；
5. 在「共创场景库」浏览公开场景。

没有连接设备时，推送操作会提示先连接。

### 4. 连接真实硬件（最短路径）

1. 按默认接线连接屏幕和开发板：

   | 屏幕 | NodeMCU |
   |---|---|
   | SCL / SCK | D5 |
   | SDA / MOSI | D7 |
   | CS | D8 |
   | DC | D3 |
   | RES / RST | D2 |
   | BLK | 3V3 |
   | VCC | 3V3 |
   | GND | GND |

2. USB 连接开发板，打开管理界面右上角 **烧录固件**；
3. 首次点击 **安装 / 修复工具链**；
4. 选择开发板、屏幕驱动、分辨率，填写 2.4GHz Wi-Fi；
5. 点击 **一键编译并烧录**；
6. 烧录完成后，在顶栏设备按钮中连接 `http://prism.local` 或串口打印的 IP；
7. 选择应用，调参数，点击推送按钮。

详细接线、光学装配见 **[完整手册](MANUAL.md)**。

![接线图](docs/wiring.svg)

---

## 如何部署

### 部署方式一：本机运行

适合个人使用、开发调试和首次烧录。

```bash
npm start
```

默认监听：

```text
0.0.0.0:3000
```

本机访问 `http://localhost:3000`。局域网其他设备可通过 `http://<这台电脑的局域网 IP>:3000` 访问。

### 部署方式二：局域网常驻

适合把管理界面放在一台常开的电脑、NAS 或树莓派上。

Linux / macOS：

```bash
HOST=0.0.0.0 PORT=3000 npm start
```

Windows PowerShell：

```powershell
$env:HOST="0.0.0.0"
$env:PORT="3000"
npm start
```

然后访问：

```text
http://<服务器局域网 IP>:3000
```

项目当前没有官方 Docker 镜像。容器可以运行管理界面，但一键烧录需要把 USB 设备透传进容器并安装完整工具链，通常不如直接在宿主机运行简单。

需要确认：

- 系统防火墙允许 TCP 3000；
- 手机 / 平板 / 电脑和开发板在同一局域网；
- 设备使用 2.4GHz Wi-Fi（ESP8266 不支持 5GHz）。

### Linux systemd 示例

```ini
[Unit]
Description=CyberPrism
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=cyberprism
WorkingDirectory=/opt/CyberPrism
ExecStart=/usr/bin/node server.js
Environment=HOST=0.0.0.0
Environment=PORT=3000
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now cyberprism
```

如果需要在服务器上使用一键烧录，运行服务的用户还需要串口权限（常见为 `dialout` 组）；不同发行版请按实际设备调整。

### 反向代理与安全

项目默认**没有登录认证**，只适合受信任的局域网。

- 不要把管理界面直接暴露到公网；
- 不建议把 Node 服务部署到公网 VPS 后当作在线服务使用：一键烧录依赖本机 USB，且管理接口没有账号体系；
- 如果只在本机使用，建议设置 `HOST=127.0.0.1`；
- 如果通过 Nginx / Caddy 反向代理，请注意 `/api/flash/*` 等接口只允许本机调用，代理后可能被误判为本机请求；应在代理层额外限制来源 IP 或加认证；
- 一键烧录依赖运行 Node 服务的机器上的 USB 和 `arduino-cli`，不能通过普通静态托管或云函数完成；
- 不需要 HTTPS 也可以局域网使用；需要 HTTPS 时请在反向代理层配置。

### 固件部署

两种方式任选：

1. **网页一键烧录（推荐）**
   - 本机运行 `npm start`；
   - 顶栏 **烧录固件** → 安装工具链 → 选择开发板和屏幕 → 填 Wi-Fi → 编译并上传；
   - 第一次会下载 arduino-cli、开发板核心和 TFT_eSPI，约 200–500MB。

2. **Arduino IDE**
   - 打开 `firmware/CyberPrism/CyberPrism.ino`；
   - 安装 ESP8266 / ESP32 开发板支持和 TFT_eSPI；
   - 修改 `firmware/CyberPrism/config.h` 中的 Wi-Fi；
   - 选择开发板、端口并上传。

完整步骤、开发板设置、屏幕驱动和常见编译问题见 **[完整手册](MANUAL.md)**。

### 数据与备份

运行时生成的数据不在 Git 中，升级或迁移前建议备份：

```text
apps/                                  自定义应用与场景卡片
firmware/CyberPrism/src/scenes/        场景源码
firmware/CyberPrism/.scene-state.json  场景名称 / 分类 / 排序 / 导入状态
firmware/CyberPrism/.scene-categories.json 分类隐藏记录
enclosures/                            生成的外壳方案
dist/                                  导出的 .CPS 场景包（可选）
```

以下目录是缓存或工具链，不需要备份，也不应提交：

```text
.tools/          arduino-cli 与本地工具
.build/          编译缓存（可能包含 Wi-Fi 密码）
remote_scene/    共创场景库缓存
remote_element/  共创元素库缓存
```

升级代码后重新启动 `npm start` 即可；Node 服务没有数据库迁移步骤。

---

## 如何使用

### 1. 连接设备

点击顶栏右侧设备按钮：

- 默认地址：`http://prism.local`
- 路由器分配的 IP：`http://192.168.1.23`
- 开发板 AP 模式：`http://192.168.4.1`

连接后可查看信号强度、内存、存储空间、当前应用和亮度。若 `prism.local` 无法解析，直接使用 IP。

### 2. 烧录固件

顶栏 **烧录固件** 打开烧录面板：

1. 首次安装工具链；
2. 选择开发板系列与 PSRAM 选项；
3. 选择屏幕驱动与分辨率；
4. 填写 Wi-Fi，选择要编译进固件的场景；
5. **一键编译并烧录**，或 **仅编译** 后下载 `.bin`。

烧录只允许在运行 Node 服务的本机执行，需保持 USB 连接并关闭 Arduino IDE / 串口监视器。

### 3. 使用应用

1. 在首页应用库选择应用；
2. 点击卡片右上角滑杆按钮打开参数面板；
3. 调整数量、速度、帧率、亮度、颜色等参数；
4. 点击预览区右侧的圆形推送按钮，或参数面板里的 **推送到棱镜设备**；
5. 可把当前参数保存为“我的应用”。

支持搜索、分类筛选、分页和明暗主题。

### 4. 全息文字

选择 **全息文字** 应用，打开参数面板：

- 输入最多 40 个字符，支持换行；
- 选择字体、字号、字距和辉光；
- 默认开启“棱镜镜像”，保证反射后文字方向正确；
- 推送后浏览器渲染 320×320 单色位图，设备保存并显示。

中文不需要设备字库。

### 5. 场景管理

首页进入 **场景管理**，工具栏包含：

```text
共创场景库    导入场景    导出场景    分类管理    刷新
```

主要能力：

- 查看内置场景、DIY 场景和导入场景；
- 编辑场景名称、分类、标签、适配模组和排序；
- 自定义场景可进入 DIY 场景工作室修改 JS/C++；
- 导入场景可以编辑基础参数，但不显示 DIY，不能修改 C++ 实现；
- 导入 / 导出 `.CPS` 场景包；
- 删除场景会进入回收站，并同步隐藏首页绑定的应用；
- 删除场景后会同步清理共创导入记录，方便重新导入；
- **分类管理**可删除分类，已使用该分类的场景不受影响。

### 6. 共创场景库

「共创场景库」从 GitHub 元数据仓库读取公开场景：

- 支持搜索名称 / 作者 / 分类；
- 支持镜像地址；
- 一键导入后自动生成本地唯一场景 UID；
- 仓库有更新时可检查并更新已导入场景；
- 导入完成后弹窗显示作者、仓库、commit、场景 ID、UID 和分类详情。

元数据仓库：

[CyperPrismScene](https://github.com/yuan199696/CyperPrismScene.git)

### 7. 元素库与元素工坊

- **元素库**：按基础图形、自然、特效、生物、建筑等分类组合元素；
- **内置元素「蝴蝶」**：生物分类新增 kind 19 / `creatures&ButterflyHolo001`。参考 `cyper-prism-scene/butterfly` 的呼吸蝴蝶：四片参数化半透明全息翼膜（前翅 / 后翅不同翼型）、沿翼展靛蓝→宝蓝→亮青渐变、青色翼缘辉光、放射翅脉、翼缘白斑、分段腹部 / 胸节 / 复眼 / 贝塞尔触角，以及随下扑洒落的发光星点；叠加振翅与 4.6s 呼吸节律。DIY 参数对齐参考工程：振翅频率 / 呼吸周期 / 翅膀透明 / 亮度 / 翼缘辉光开关 / 发光粒子（开关、密度、寿命、尺寸、初速、辉光），以及前翅 / 后翅 / 翅脉 / 暗边 / 翼缘光 / 白斑 / 身体 / 触角八个部件的单色 / 三停渐变配色与渐变轴；另有位置、大小（16–160，默认 88）、速度与相位。JS 与固件 C++ 使用同一套翼型控制点、配色、粒子与动画参数。另有独立内置全屏场景 **「呼吸蝴蝶」**（`SCENEBflyHoloFull2026`）：自动探测 QMI8658 IMU（倾斜跟随 / 摇一摇受惊快扇 1.2s）与 Waveshare BOOT 键（短按开关翼缘辉光 / 长按 ≥600ms 开关镜像）；共享固定 96 颗状态化粒子池（下扑按密度发射、速度阻尼 / 上浮 / 寿命淡出，运行期不分配内存）；Waveshare AMOLED 原生 480×480 下自动按 40 行条带推屏，其他板型 / 缩放填充 / 遮罩自动退回普通帧缓冲；没有 IMU 时自动使用参考工程的慢速合成摆动。首页该场景的调参面板镜像提供同一整套蝴蝶配置（蝴蝶大小 / 振翅 / 呼吸 / 透明 / 主体亮度 / 辉光 / 发光粒子 / 八部件配色与渐变轴），修改后网页预览实时更新；推送到设备时以 99 项 float 的 `bflyCfg` CSV + `bflySize` 随应用配置下发，无需重新编译固件。只含一只蝴蝶元素的 DIY 自定义场景（如现有的「全息蝴蝶」）也会在首页自动获得同一套配置面板：默认值（含元素原始大小）从场景 spec 读取，改完后预览与模拟器实时更新，推送时同样用 `bflyCfg` + `bflySize` 覆盖设备端生成代码里的初始配置。含多只蝴蝶的场景保留各自生成时大小与配置。
- **参考工程三元素（不新增首页场景）**：新增 **橡皮泥鱼群**（kind 20 / `creatures&ClayFishHolo001`）、**彩色粒子时钟**（kind 21 / `effects&ParticleClock001`）、**音频律动频谱环**（kind 22 / `effects&MusicRing001`），分别移植自 `cyper-prism-scene` 的 clay-fish / particle-clock / music-ring。配置对齐参考 `index.html`：鱼群含数量 / 鱼的大小 / 游速 / 亮度 / 鱼食数量 / 分层视差·倾斜重力·晃动惊散 / 元素镜像 / 四槽单色或双色渐变（头→尾、背→腹）配色；粒子时钟含亮度 / 重力倍率 / 粒子留存 / 跟随系统时间 / 元素镜像；频谱环含亮度 / 频谱响应 / 基环半径 / 歌词开关·字号·颜色 / 元素镜像 / 演示曲目。**DIY 单元素场景上架后**，首页场景调参面板会自动追加该元素的配置，修改实时写回 custom spec 并更新预览 / 模拟器；推送时下发 `elemKind` + `elemCfg` CSV，固件 `element_scene_cfg.*` 作为全局覆盖，让生成好的 C++ 场景无需重新生成/编译即可采用首页设定（含多个可配置元素的场景保持各自生成时配置）。频谱环的网页预览仍用参考网页的 120BPM 模拟频谱（浏览器读不到设备 SD）；微雪 Waveshare ESP32-S3 2.16" 真机上启用真实音频播放（见下条）。鱼群、时钟在设备端使用已有 IMU 倾斜 / 摇一摇等能力。元素通用位置与范围仍由 `x / y / size` 控制（默认 size 160 即铺满 320 逻辑画布）。
- **新特效「雪夜堆雪人」（不新增首页场景）**：新增 **雪夜堆雪人** 元素（kind 23 / `effects&SnowfallSnowman001`，id `snowfall`），在 480×480 设计空间内做一整幅尽量真实的冬夜雪原：深蓝渐变夜空 + 闪烁星点 + 带柔光/薄云的满月、三层远山与薄雾、积雪松树、起伏雪坡、雪面星芒和脚印；飘雪按远/中/近/最前景 4 个景深层运动（6 臂雪花晶体、近景拖影、最前景虚焦 bokeh、风场湍流与阵风）；右侧雪人由三颗带自然轮廓/雪粒/月光体积明暗的雪球组成，配更大更有神的煤眼（双高光、会眨眼）、眉毛、腮红雀斑、歪胡萝卜鼻、会吐舌/眨眼/惊讶的搞怪表情、大小不一的煤块纽扣、会招手的树枝手臂、可换色针织围巾、6 款可换色帽子、积雪与接触阴影；默认是**红色针织毛线帽 + 憨憨吐舌**的搞怪雪人。**「堆雪人」滑杆 `snBuild`（0–100）** 分阶段堆出底球→中球→头→手臂→五官→围巾→帽子；`snHat` 戴帽子开关、`snScarf` 红围巾开关；`snManSize` 缩放整只雪人；`snAccum` 改变积雪厚度并让雪人随雪面升降。其余配置：降雪密度 `snFlakes`、雪花大小 `snSize`、落雪速度 `snSpeed`、风力 `snWind`（左负右正）、雪地星芒 `snSparkle`、亮度 `snBright`、冬夜背景 `snBackdrop`（关闭后只保留透明上空的雪花、雪地、雪人，可叠到其他场景）、元素内镜像 `snMirror`、帽子款式 `snHatType`（经典礼帽 / 针织毛线帽 / 圣诞帽 / 毛绒护耳帽 / 小水桶 / 巫师尖帽）、帽子颜色 `snHatColor`（默认 `#D9434E`，六款帽子均可用任意颜色）、围巾颜色 `snScarfColor`（默认 `#B8272E`，与帽子一样任意选色）与雪人表情 `snMood`（经典微笑 / 憨憨吐舌 / 眨眼搞怪 / 惊讶呆萌）。与前面三元素一致，单独做成 DIY 场景并上架后，首页场景调参面板会自动追加全部配置，并通过 `elemKind=4` + `elemCfg`（21 项 CSV；兼容旧 13 / 18 项，缺省帽型/帽色/表情/围巾色按默认补齐）覆盖固件生成场景中的默认数组；未新增首页内置场景。 **Windows 全局桌面桥**：`tools/keyboard-bridge/start.cmd` 启动托盘程序后，可在任意 Windows 应用（浏览器输入框、记事本、聊天窗口等）打字并同步到设备；底层用全局键盘钩子 + UI Automation 读焦点输入框（支持中文输入法与粘贴；密码框跳过；暂停/清空/设备地址在托盘右键菜单）。需要设备运行「键盘同步」场景；桌面程序数据只在内存里发往设备。**按键 / IMU 交互**：设备 BOOT 短按 → 堆一把雪（+20%；已堆好时雪人开心弹跳 + 雪雾），BOOT 长按 → 清空雪人、强阵风（可再短按从 0 重堆），摇一摇 → 雪人晃动、围巾/雪花被阵风吹乱、树梢雪块与雪雾抖落，倾斜 → 雪人/雪松/雪花分层视差与围巾风偏；网页预览用 `B`=BOOT 短按、`N`=BOOT 长按、`S`=摇一摇、方向键=倾斜（无操作时保留合成慢摆）。
- **新特效「秋日落叶树」（不新增首页场景）**：新增 **秋日落叶树** 元素（kind 24 / `effects&AutumnTree001`，id `autumn-tree`），480×480 秋日金色时刻场景：暖金天空与低角度柔光、远山/远树、金绿草地、树影与落叶；主体树可选 **枫树 / 银杏 / 梧桐 / 白桦** 四个树种（树形、树皮、叶形与配色各不相同：掌状红枫、扇形金黄银杏、宽大斑驳树皮的梧桐、白干金叶白桦）；树冠有前后受光层次和透光空隙，落叶按物种叶形以解析式多槽持续、随机地飘落、旋转/翻面、受风摆动并在地面铺成落叶层。配置：`atSpecies` 树种、`atSize` 树的大小、`atLeaves` 落叶密度、`atLeafSize` 叶片大小、`atFallSpeed` 飘落速度、`atWind` 风力（左负右正）、`atGround` 落叶铺地、`atBright` 亮度、`atBackdrop` 秋日背景（关闭后只留树、落叶和树下阴影/落叶堆，可叠加到别的场景）、`atImu` IMU 互动开关、`atMirror` 元素内镜像。**IMU / 按键**：摇一摇（`bflyLiveBurst`）触发更明显的阵风与更多落叶、树冠摇晃、地面落叶卷起；倾斜产生树/叶/背景视差与顺风摆动；BOOT 短按 = 摇树起风（一次爆发落叶），BOOT 长按 = 切换到下一树种；网页预览用 `B` / `N` / `S` / 方向键模拟，`atImu=0` 时忽略 IMU。与前面元素一致，单独做成 DIY 场景并上架后首页调参面板自动追加全部 11 项配置，推送时通过 `elemKind=5` + `elemCfg` 覆盖生成代码数组；未新增首页内置场景。
- **新特效「键盘打字」（不新增首页场景）**：新增 **键盘打字** 元素（kind 25 / `effects&KeyboardTyping001`，id `keyboard-typing`）——一块深色全息 live-typing 面板，实时显示键盘输入：英文/数字/标点/空格/Enter/Backspace、自动换行/滚动、闪烁光标，**点击画面后支持中文输入法与粘贴**（隐藏 textarea，输入内容可编辑）。配置 12 项：`kbSize` 字号、`kbColor` 文字颜色、`kbAccent` 光晕/粒子色、`kbGlow` 发光强度、`kbFade` 淡入淡出风格（0 柔和淡入淡出 / 1 粒子消散 / 2 余烬上浮 / 3 故障溶解）、`kbFadeDur` 淡入淡出时长、`kbLife` 文字停留（停止输入后闲置淡出；继续输入会恢复）、`kbSound` 打字音效（关闭 / 机械键盘 / 打字机 / 气泡轻敲 / 电子按键 / 木鱼）、`kbVolume` 音量、`kbBackdrop` 深色背景（关闭后透明只留文字/粒子/光标）、`kbMirror` 元素内镜像、`kbDemo` 待机自动演示。**音效**为网页端 WebAudio 纯合成（无外部素材；仅真实用户输入发声，演示静音）。**设备联动**：网页打字时若已保存设备地址，会把当前文本防抖 POST 到 `/api/typing`，固件 `typing_live.*` 保存最多 128 个码点与出生时间；C++ 端用现有满字库显示同类效果（逐字淡入、闲置淡出、4 种淡出风格、演示），无实体键盘/USB HID 主机能力，因此设备端输入来自网页 bridge；设备端也不播放打字音效（`kbSound/kbVolume` 仅网页生效）。网页键盘捕获在元素最近绘制时生效，会阻止雪/树等元素的 B/N/S 等键误触发；文本输入框聚焦时不抢键。单独做成 DIY 场景并上架后，首页调参面板会自动合并全部 12 项配置，推送用 `elemKind=6` + 16 项 `elemCfg` CSV（颜色拆分 RGB）覆盖 `ELEM_CFG_TYPING` 默认数组；未新增首页内置场景。
- **真机音乐播放与 SD 目录推送（music-ring）**：Waveshare 板启用 ES8311 + I2S0（MCLK 42 / BCLK 9 / LRCK 45 / DOUT 8 / PA 46）与 TF 卡 SPI3（CLK 2 / MOSI 1 / MISO 3 / CS 41），从 SD 卡 `/music` 播放 **MP3（内置 Helix 定点解码器）**、**WAV PCM16** 与 **FLAC（vendored microFLAC 流式解码，原生 `.flac`，4–32-bit / 单双声道 / 8–48kHz）**；读取同目录同名 UTF-8 歌词：优先 `.lrc`，兼容 `.txt`（可为带 `[mm:ss]` / `.xx` / `.xxx`、一行多时间戳的 LRC，也可为无时间戳纯文本——设备按曲目时长自动均分每句时间；同名 `.lrc` 与 `.txt` 都存在时按修改时间取较新者），用真实解码 PCM 做 64 段 FFT 驱动频谱与节拍，并同步曲名、序号、进度、当前 / 下一句歌词（设备端已换成参考完整 7542 字形 GB2312 字模，任意常用中文 LRC 可显示）。最多 64 首（FAT32 SD 卡，曲库 `/music`），按路径排序并自动下一首；VBR MP3 时长按首帧码率估算；WAV 仅支持 16-bit PCM；FLAC 仅支持原生 `.flac`（不含 Ogg FLAC）且最多双声道，输出转 16-bit 立体声，时长取 STREAMINFO。microFLAC 源码位于 `firmware/CyberPrism/src/scenes/micro_flac/`（Apache-2.0，见同目录 LICENSE）。音乐场景下 BOOT 键：单击播放/暂停、双击下一首、长按 ≥600ms 上一首。 **KEY3 音量键（GPIO18）**：音乐场景内单击音量 +10%、双击音量 −10%（范围 0–100%，默认 80%，NVS 掉电保存），长按不动作；PWR 电源键不参与音量。当前音量显示在「音乐到 SD 卡」面板提示，`/api/music/status` 的 `volume` 返回 0–100，也可用 `POST /api/music/control?cmd=volume&value=N` 设置。 **中间 PWR 键切场景**：短按切换到下一个已保存完整配置的已烧录场景（按注册表顺序循环），长按仍由 AXP2101 执行关机、不参与切换；PWR 键经 PMU 的共享 I²C（0x34）读取 PWRON IRQ，不使用 GPIO16。每个场景在网页推送或修改亮度 / 遮罩 / 缩放时自动保存完整配置（LittleFS `/sc_<UID>.json`）；只有保存过配置的场景会进入轮播，当前场景启动时会自动保存，其他场景各推送一次即可加入。接口：`GET /api/scene/playlist`（当前 / 已保存轮播场景、`pmu` 就绪状态）、`POST /api/scene/next`（等价中键短按）、`POST /api/scene/forget?type=UID`（移除某场景配置）。顶部歌名、播放状态（正在播放 / 已暂停）、当前播放 / 总数（`01/03`）是三个独立配置项（`mrShowTitle` / `mrShowState` / `mrShowCount`），**默认全部关闭不展示**；开启歌名后超过一行会自动换行（最多 3 行，中文逐字、英文整词，极长时末行省略），状态 / 序号行会跟随歌名末行下移。歌词展示新增 3 种内置效果（`mrLyricFx`）：**0 通用**、**1 粒子消散**（逐字错峰淡出上浮，粒子从整行飘散并随 IMU roll / pitch 偏移，整句轻微随动）、**2 从顶部掉落**（逐字从屏幕顶部掉落并回弹归位）；另支持**歌词渐变颜色**（`mrLyricGrad` 开关 + `mrLyricColor2` 末端色，从主色到末端色逐字横向渐变，当前句与下一句同时生效，默认关闭）。频谱环配置扩为 18 项：`[..., showTitle, showState, showCount, lyricFx, lyricGrad, lyric2R, lyric2G, lyric2B]`，旧 10 / 13 项配置与旧场景调用自动兼容（缺省项按默认值补齐）。无 SD 卡 / 无曲库 / 音频服务未就绪时自动回退到原来的 3 首模拟演示。首页「音频律动频谱环」场景的参数弹窗新增 **「音乐到 SD 卡」** 面板：选择本地目录后递归收集 `.mp3 / .wav / .flac / .lrc / .txt`，逐文件上传到 SD `/music`；**歌词必须与本次所选音乐 basename 同名才会随音乐一起上传**，只有歌词没有对应音乐时自动跳过（面板显示跳过数量，不会单独上传歌词）；**重名的音频 / 歌词直接跳过，不覆盖 SD 卡上已有文件**（目录内同名保留先出现的一份；SD 卡已有同名文件跳过且不上传）；歌词按同名自然配对（同名 `.lrc` 与 `.txt` 同时存在时优先 `.lrc`；`.txt` 的 GB18030/GBK/UTF-16 编码会在上传前自动转成 UTF-8）；上传时暂停解码并流式写 SD（先写临时文件再落盘；目标重名时不覆盖），结束后重扫曲库并恢复；长上传期间会暂停设备在线轮询，并在异常时用 `/api/ping` 确认设备存活，避免把“设备忙 / 状态超时”误报成“设备已断开，未上传”；面板显示设备 SD / 曲目 / 当前曲状态、上传进度与成功 / 跳过统计；SD 卡就绪时状态行显示**剩余容量 / 总容量**（`/api/music/status` 新增 `sdFreeBytes`、`sdTotalBytes`，字节数）。`/api/music/status` 同时返回 `files`（SD 上现有音频文件名，供前端在传输前跳过重名音频；重名歌词由设备端上传时返回 `skipped:true` 跳过，同样不覆盖）。设备接口：`GET /api/music/status`（SD、曲库、当前播放）、`POST /api/music/upload`（multipart 字段 `file`，支持 `?name=` 原名）、`POST /api/music/reload`；另提供维护接口 `POST /api/music/control`（cmd=next/prev/toggle/pause/resume/play&index=N|volume&value=0..100）、`GET /api/music/files`（SD 音频 / 歌词文件名、大小、所在目录）与 `POST /api/music/delete`（`name=…&scope=music|root`，仅删除指定文件并不覆盖其他文件）。「音乐到 SD 卡」面板新增 **SD 卡文件 · 可删除** 列表：逐文件显示类型 / 名称 / 大小 / 目录，点「删除」并确认后只删除该文件，随后自动重扫曲库、刷新容量与文件列表；删除当前播放曲目会自动切到相邻曲目。麦克风 / ESP-SR 语音识别仍未启用；网页预览不播放真实音频。
- **元素工坊**：基于 Fabric.js 的手绘元素编辑器；
- **AI 创意**：在元素库工具栏「AI创意」打开。填写元素名称和描述后，AI 生成受限矢量元素，并自动生成 Canvas2D JS、固件 C++、元素 UID 与 `.CPE`；可勾选「生成后自动加入元素库」并选择多级分类，取消勾选则只下载 `.CPE` 后手动导入；生成元素和普通导入元素一样支持导出、删除、回收站和参与 DIY 场景。
- **目标自适应与质量等级**：AI 弹层顶部显示当前烧录配置目标（如「Waveshare AMOLED 2.16 (CO5300) · 480×480」），打开弹层、点击刷新或每次生成前重新读取；据此决定元素设计画布尺寸和细节上限。Waveshare 2.16 AMOLED（ESP32-S3 + PSRAM + 480×480 原生矢量）使用**旗舰**质量：480×480 设计画布、推荐 20–32 个有效形状（上限 32）/ 96 点；ESP32-S3 + PSRAM 使用**高**质量（推荐 16–24，上限 24 / 80）；其他 PSRAM 配置或无 PSRAM 的 ESP32-S3 使用**标准**（推荐 12–18，上限 18 / 64）；ESP8266 / 无 PSRAM 使用**基础**（推荐 8–12，上限 12 / 48）。设计画布取当前目标屏幕短边；生成的 AST / JS / C++ 按该设计尺寸输出，并由元素运行时自动适配到元素逻辑帧；提示词与文档不再写死 320×320。
- **V5 手工元素同级提示词**：默认全局提示词以元素库内置的**呼吸蝴蝶、橡皮泥鱼群、彩色粒子时钟、音频律动频谱环、雪夜堆雪人**为并列质量标杆，要求 AI 在形状预算内达到手工元素同级完成度，而不是通用图标模板。新增 **V5 交付门槛**（剪影识别、60%–85% 主体与安全边距、3–4 级明暗与材质、统一光向、60/30/10 配色、60/30/10 层次节奏、有序重复、1–2 个记忆点与叙事、动效/交互、纯色技术合规）、**按主体类型的构图法**（生物角色 / 器物徽章 / 能量信息 / 场景天气 / 符号抽象）、**7 种材质与光配方**（软陶、半透明膜、珐琅金属、水晶玻璃、发光核心、糖果珠、雪云雾）、**图层顺序与形状工艺**（数组即绘制顺序：剪影→中间面→亮面→结构→边缘光→高光点睛；禁止 gradient / rgba 冒充分层；关键细节最小可读尺寸）、**反 AI 模板清单**（圆加放射星、圆身体加三角翅、七段数码管时钟、同心圆加随机柱等）。新增 `{{EXAMPLE_SHAPES}}` 动态变量：按当前设计画布生成 6 层字段示例（只示意结构，不固定造型）。`glow / particles / interaction` 与 `{{SENSOR_CAPS}}` 约定保留；旧 v1–v4 默认提示词自动升级到 v5，用户手写提示词不被覆盖。V5 会引导模型做更充分的设计自检；默认 `maxTokens` 32768 已用真实 DeepSeek 生成验证可输出完整 32 形状 JSON（含思考约 23k tokens），自行调低输出预算可能导致思考占满而截断。
- **本地对话历史与继续修改**：每次成功生成后，自动把元素名称、描述、分类、目标快照、每一轮的思考过程、模型原始 JSON、Token 用量与元素信息保存到浏览器 `localStorage`（`cyberprism.ai.history`；最多 20 条记录，每条最多保留 20 轮对话；旧版单轮记录会自动迁移为 turns 结构）。「历史记录」标签中可选择记录回看所有轮次的完整对话；在历史视图底部输入修改要求（如「把主色改成金色，增加粒子」「整体放大一点，再加一圈光环」），点「继续修改并覆盖」或按 `Ctrl+Enter`，AI 会在上一版 JSON 上做定向修改并输出完整新 JSON。每轮成功后保持原元素 UID、包 ID 与 JS / C++ 路径不变，原地覆盖元素库记录和源码文件（不新增重复元素），历史版本号递增。顶部「重新生成并覆盖」重试最新一轮（若最新一轮是修改，会在其修改前基础上重做该修改），不会丢弃之前的修改。继续修改与重试都会使用当前烧录目标、当前供应商/模型与当前全局提示词；修改模式提示词要求保留未要求改动的造型、配色、构图、动效以及 glow / particles / interaction 设置。清空 / 删除历史只删本地对话记录，不影响元素库。
- 支持 `.CPE` 元素包导入 / 导出；
- **共创元素库**：从远程元素仓库一键导入公开元素。

AI 创意默认供应商为 **DeepSeek**（`deepseek-flash`，思考模式开启），也支持添加任意 OpenAI / Anthropic 兼容供应商；默认全局提示词可在「AI创意 → 模型与提示词」的全宽模板编辑器中查看和修改（支持「展开编辑」全屏编辑），其中的 `{{TARGET_WIDTH}}`、`{{DESIGN_WIDTH}}`、`{{QUALITY_GUIDANCE}}`、`{{MAX_SHAPES}}`、`{{SENSOR_CAPS}}`、`{{EXAMPLE_SHAPES}}` 等变量会按当前烧录目标解析，并可预览解析结果。API Key 只保存在本机 `ai-config.json`，不会写入浏览器或仓库。

元数据仓库：

[CyperPrismElement](https://github.com/yuan199696/CyperPrismElement.git)

### 8. 屏幕与棱镜模拟器

首页右侧模拟器会根据当前应用参数实时绘制，并模拟分光棱镜的反射效果。没有硬件时也可以用来调画面、验证场景和预览文字。

### 9. 外壳方案

顶栏 **外壳方案** 打开参数化外壳工作室：

- 内置 1.28" 圆屏到 3.5" 宽屏的多套方案；
- **外壳库**还包含 **Waveshare 2.16 AMOLED · Tilt Dock** 专属外壳：完整包覆设备，保留 USB-C / 三按键 / 双麦克风 / 扬声器 / microSD 开孔；屏幕朝上装入托盘，40 mm 棱镜位于有效显示区正上方、可独立取出；无需螺丝（顶部开口 C 形卡座 + Ø9 光轴下压卡入；底盖向上插入 + 4 支 Ø2.7 盖板侧插销；左侧插销式侧盖；右侧小轮毂定位销四档俯仰 15°/28.33°/41.67°/55°）。当前 **v9.0**：C 形卡座加厚（弹臂 2.8×6 mm、开口 8.86 mm）、插销 Ø3.4×9.2、顶面降低 1.5 mm、后侧 USB 方向后倾、每侧前后两个 18.5×20 mm 大侧窗；6 件水密；**完整 3MF 只有一个** `Prism-Dock-216-v9.0-final-print.3mf`，另有 2 件补打 `reprint/Prism-Dock-216-v9.0-reprint-base-plug.3mf` 与验证件。详见 [`docs/v9.0-reinforced-cradle-thicker-pin.md`](docs/v9.0-reinforced-cradle-thicker-pin.md) 与 [`docs/sculta-dfm-report.md`](docs/sculta-dfm-report.md)。
- **通用 3D 打印工作流**：所有 3D 打印项目共用一套 profile 驱动的五步门禁（生成标准 → DFM 验证 → 最小结构打印验证 → 正式打印 → 装配/签核）。标准、模板、Schema 见 [`print-workflows/STANDARD.md`](print-workflows/STANDARD.md) / [`profile.template.json`](print-workflows/profile.template.json) / [`profile.schema.json`](print-workflows/profile.schema.json)；Waveshare 2.16 是第一个完整 profile（`enclosures/library/waveshare-amoled-216/print-workflow.config.json`）。引擎 `node scripts/print-workflow.mjs` 支持 `--profile <config>`、`--all`、`--build`、`--dfm`、`--require-physical`；外壳库任意项目的「打印工作流」按钮读取 `enclosures/print-workflows.json` 目录并在弹窗内切换 profile。当前报告见 [`docs/print-workflow-report.md`](docs/print-workflow-report.md)。- 可查看 3D 预览：文件列表中**每个 STL 都能单独打开可旋转、缩放的动态 3D 预览**；Waveshare 专属外壳还提供 **交互装配示意**（步骤高亮、爆炸图、俯仰角度联动、默认且唯一 40 mm 棱镜；**鼠标悬浮任意结构/具体机构显示名称、机构尺寸与相邻结构距离（如托盘屏窗、USB-C 缺口、耳座孔、四角卡座、底盖卡扣等）**，3D 单件预览同样支持悬浮查看机构；每个机构浮层附**作用说明、尺寸与设计配合间隙**（定位孔/卡座/卡扣/凹槽等逐项细分））；
- 下载 STL / 3MF / README；配置器新生成的 STL 同样带「3D 预览」按钮；
- 可把内置方案载入配置器二次编辑（专属外壳提供装配说明）。

生成文件保存在 `enclosures/`。

### 10. 光学装配

1. 屏幕发光面朝上，水平放在棱镜底面；
2. 让有效显示区对准棱镜底面，PCB 可从旁边伸出；
3. 用黑色哑光材料遮住 PCB 边缘和排线漏光；
4. 从棱镜侧面水平观察；
5. 环境越暗，悬浮效果越明显。

原理与光路图：

![光路原理](docs/optics.svg)

更完整的光学装配、遮光和镜像说明见 **[完整手册](MANUAL.md)**。

---

## 配置说明

### 服务端环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3000` | HTTP 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址；仅本机使用可设为 `127.0.0.1` |
| `ARDUINO_CLI_PATH` | 空 | 自定义 arduino-cli 可执行文件路径 |

示例：

```bash
PORT=3001 HOST=127.0.0.1 npm start
```

### AI 创意与模型配置

- 首次打开 AI 创意时默认供应商为 DeepSeek；在「模型与提示词」中填写 API Key 后即可调用真实模型。API Key 保存在项目根目录 `ai-config.json`（已加入 `.gitignore`，不会返回给浏览器），供应商列表、Base URL、模型、API 格式、思考模式、温度、最大输出 tokens 与全局提示词也保存在该文件；最大输出 tokens 包含思考过程，默认 **32768**（旧配置的默认 8192 会自动迁移），避免复杂描述下思考耗尽预算、最终 JSON 被截断；
- 也提供无需 Key 的 **演示模式**，用于体验思考过程、卡片、Token 用量、自动入库和下载流程；演示模式 token 为估算值；
- AI 服务端接口只允许运行本机服务的电脑访问（与烧录接口一致）；浏览器需通过 `http://localhost:3000` 或 `http://127.0.0.1:3000` 访问；
- 生成结构为受限矢量 AST，不执行模型生成的 JS；JS / C++ 由原有元素工坊生成器生成，并走现有 `.CPE` / 元素库导入流程；AST 可在 `motion` / `shapes` 之外带 `glow`、`particles`、`interaction`，JS 与 C++ 生成器会同步生成 Canvas2D 光晕 / 共享粒子池 / 合成倾斜代码，以及设备侧真实的 IMU、BOOT、96 粒池调用；旧元素包与手绘元素不携带这些字段时保持原有行为；
- 若模型仍返回非 JSON 或输出被截断：卡片会保留「查看模型原始输出」并提供「重新生成」按钮；解析器兼容 Markdown 代码块、`<think>` 标签、前后说明、注释与尾随逗号，并会识别 `finish_reason=length` 显示截断提示。
- AI 生成目标读取自「烧录固件」当前保存的配置（模组、芯片、PSRAM、驱动、分辨率）；若尚未在烧录页选择过，则使用烧录页默认值。配置项写入 localStorage，刷新页面或重开 AI 弹层后会重新读取；弹层内也提供「刷新」按钮。
- 当前 AI 生成的是矢量元素（圆、椭圆、矩形、线段、折线、多边形、星形、圆弧 + 位移动效），设计画布取目标屏幕短边，是方形画布；位图 / 序列帧 / 非方形元素仍请使用元素工坊。

### 固件配置

- Wi-Fi、屏幕驱动、分辨率、接线和镜像等可通过网页烧录面板配置；
- 直接使用 Arduino IDE 时修改 `firmware/CyberPrism/config.h`；
- 网页烧录生成的 `.build/CyberPrism/config.h` 可能包含 Wi-Fi 密码，不要提交或分享。

### 设备和网络

- 设备默认地址：`http://prism.local`
- AP 模式：`http://192.168.4.1`
- 必须使用 2.4GHz Wi-Fi；
- 浏览器、Node 服务和开发板需要在可互通的局域网中；
- 设备与电脑不在同一网络时，网页无法直接推送。

---

## 项目结构

```text
CyberPrism/
├── server.js                  # 静态服务、管理 API、烧录、场景/元素/外壳接口
├── remote-scenes.js           # 共创场景库元数据、Git 仓库和导入记录
├── remote-elements.js         # 共创元素库
├── element-package-server.js   # .CPE 元素包导入导出
├── ai-creative-server.js       # AI 创意：供应商配置、密钥与流式代理
├── enclosure-generator.js     # 参数化外壳 / STL 生成
├── apps/                      # 应用卡片、场景 JS、元素库
├── firmware/CyberPrism/       # ESP8266 / ESP32 固件与场景 C++
├── web/                       # 管理界面（HTML / CSS / JS / vendor）
├── docs/                      # README 图片与光路/接线图
├── enclosures/                # 生成的外壳方案
├── dist/                      # 导出的 .CPS 场景包
├── MANUAL.md                  # 完整硬件、固件、API 与开发手册
└── README.md
```

运行时还会生成 `.tools/`、`.build/`、`ai-config.json`（AI 供应商与密钥，已 gitignore）、`remote_scene/`、`remote_element/`、`.scene-state.json` 等本地数据，详见 [数据与备份](#数据与备份)。

---

## 开发与扩展

### 启动开发环境

```bash
npm run dev
```

`dev` 与 `start` 当前行为一致，没有额外的热更新服务或前端构建步骤。

### 添加应用

应用放在 `apps/<app-id>/`，通常包含一个以场景 UID 命名的 JS 文件：

```text
apps/my-app/SCENEXXXXXXXXXXXXXXXX.js
```

文件默认导出应用对象，声明 `type`、`sceneId`、场景 UID 和参数面板所需的 `controls`。浏览器预览、应用卡片和模拟器直接使用这份 JS。

### 添加场景

- **DIY 场景**：在场景管理 → DIY 场景工作室中创建，生成 C++ 场景并自动登记 `registry.cpp`；
- **手工场景**：在 `firmware/CyberPrism/src/scenes/` 添加 `<sceneUid>.cpp`，并在 `registry.cpp` 注册；
- **导入场景**：通过 `.CPS` 或共创场景库导入，服务端会自动生成新的本地 UID。

设备端运行的是固件里的 C++ 场景；网页 JS 负责预览、参数和模拟器效果。

### 主要接口

设备接口（浏览器直连开发板）：

```text
GET  /api/status
POST /api/app
POST /api/brightness
POST /api/typing      # 实时打字文本（JSON {"text":"..."}）
POST /api/frame
```

本地 Node 管理接口：

```text
GET  /api/apps
GET  /api/scenes
GET  /api/scenes/categories
POST /api/scenes/meta
POST /api/scenes/delete
POST /api/scenes/import
POST /api/scenes/export
POST /api/scenes/remote
POST /api/flash/...
GET  /api/ai/config
PUT  /api/ai/config
POST /api/ai/chat/completions
POST /api/ai/v1/messages
```

完整 API、场景格式、元素契约、固件显示原理和 C++ 实现细节见 **[完整手册](MANUAL.md)**。

---

## 常见问题

| 问题 | 处理 |
|---|---|
| `prism.local` 打不开 | 改用串口打印的 IP；部分 Windows 环境不解析 mDNS |
| 连不上设备 | 确认设备和电脑在同一 2.4GHz 网络；可尝试 AP 模式 `192.168.4.1` |
| 插 USB 没有 COM 口 | 更换数据线；安装 CH340 / CP210x 等串口驱动；点刷新端口 |
| 一键烧录失败 | 关闭 Arduino IDE / 串口监视器；检查工具链、开发板核心和 USB 连接 |
| 页面 3000 端口被占用 | 使用 `PORT=3001 npm start`，并访问对应端口 |
| 删除场景后想恢复 | 场景管理 → 回收站 → 恢复；恢复后绑定应用会重新出现 |
| 删除分类后场景还在 | 正常行为；分类删除只影响筛选和分类选择，不修改场景 |
| 导入场景没有 DIY | 预期行为；导入场景只允许编辑基础参数，不允许修改 C++ |
| 修改场景名称首页没变 | 保存后会刷新首页；若仍是旧缓存，强制刷新浏览器页面 |
| 屏幕黑屏 / 花屏 | 检查接线、驱动、分辨率、镜像和电源；见完整手册排障 |
| 中文显示不出来 | 使用全息文字工作台推送位图，不要直接向设备发送普通字符串 |

更多问题见 **[完整手册的常见问题章节](MANUAL.md)**。

---

## 许可证

* 当前项目采用 [Apache-2.0 license](https://github.com/yuan199696/CyperPrism?tab=Apache-2.0-1-ov-file#)开源协议。

* 项目中使用的第三方组件遵循其各自许可证，详见 [开源致谢](#开源致谢) 与 `web/vendor/` 中的声明。

---

## 完整手册

硬件接线、光学装配、Arduino 环境、固件显示原理、ESP32-S3 帧缓冲、场景格式、元素契约、完整 HTTP API 和详细排障都已整理在：

**[MANUAL.md](MANUAL.md)**

---

## 开源致谢

CyberPrism 的网页界面、固件、烧录工具链与 3D 外壳工作流，建立在许多开源项目、组织和个人作者长期维护之上。谨向所有直接或间接提供代码、工具、文档、测试与反馈的贡献者致以诚挚的感谢。你们的辛苦付出，让这个项目得以实现。

### 直接使用与内嵌的开源库

| 项目 | 用途 | 作者 / 维护者 | 许可 | 链接 |
|---|---|---|---|---|
| **Fabric.js** v6.7.1 | 元素工坊的 Canvas 交互编辑层（`web/vendor/fabric.mjs`） | Juriy Zaytsev、Maxim Chernyak 与 Fabric.js 社区 | MIT | [GitHub](https://github.com/fabricjs/fabric.js) |
| **microFLAC** | ESP32 端 FLAC / Ogg FLAC 流式解码（`firmware/CyberPrism/src/scenes/micro_flac/`） | Kevin Ahrendt / esphome-libs | Apache-2.0 | [GitHub](https://github.com/esphome-libs/micro-flac) |
| **Helix MP3 Decoder** | ESP32 端 MPEG Layer III 定点解码（`firmware/CyberPrism/src/scenes/helix/`） | RealNetworks / Helix Community；Jon Recker、Ken Cooke 等 | RPSL-1.0 / RCSL-1.0 | [Arduino 镜像](https://github.com/pschatzmann/codec-helix) · [许可说明](https://opensource.org/license/RPSL-1.0) |
| **Nayuki Simple FLAC** | microFLAC 解码实现的重要参考 | Nayuki | MIT | [项目页面](https://www.nayuki.io/page/simple-flac-implementation) |
| **Sculta** | 3D 外壳建模、STL 生成与 DFM 检查（可选打印工作流） | wrong-nebula | GPL-3.0 | [GitHub](https://github.com/wrong-nebula/sculta) |

> Helix 和 microFLAC 的许可证原文随源码保留在 `firmware/CyberPrism/src/scenes/helix/`（`LICENSE.txt`、`RPSL.txt`、`RCSL.txt`）与 `firmware/CyberPrism/src/scenes/micro_flac/LICENSE`；Fabric.js 的许可证原文位于 `web/vendor/fabric.LICENSE`；Sculta 的许可证位于 `.tools/sculta/LICENSE`。

### 固件构建、烧录与显示驱动生态

| 项目 | 用途 | 作者 / 维护者 | 许可 | 链接 |
|---|---|---|---|---|
| **Arduino CLI** | 本地编译、开发板核心与库安装、上传固件 | Arduino | GPL-3.0 | [GitHub](https://github.com/arduino/arduino-cli) |
| **Arduino ESP32 Core**（arduino-esp32） | ESP32 / ESP32-S3 的 Arduino API、编译工具链与预编译库 | Espressif Systems 与社区贡献者 | LGPL-2.1 | [GitHub](https://github.com/espressif/arduino-esp32) |
| **Arduino ESP8266 Core** | ESP8266 固件与 Arduino API | ESP8266 Arduino Team | LGPL-2.1 | [GitHub](https://github.com/esp8266/Arduino) |
| **ESP-IDF** | ESP32 系列底层 SDK（arduino-esp32 的基础） | Espressif Systems | Apache-2.0 | [GitHub](https://github.com/espressif/esp-idf) |
| **TFT_eSPI** v2.5.44 | TFT 面板初始化与显示驱动 | Bodmer | MIT / BSD（含上游声明） | [GitHub](https://github.com/Bodmer/TFT_eSPI) |
| **GFX Library for Arduino**（Arduino_GFX）v1.7.0 | Waveshare 2.16 AMOLED CO5300 QSPI 初始化与显示驱动 | Moon On Our Nation | BSD（含 Adafruit 声明） | [GitHub](https://github.com/moononournation/Arduino_GFX) |
| **esptool** | ESP 系列芯片烧录 | Espressif Systems | GPL-2.0 | [GitHub](https://github.com/espressif/esptool) |

一键烧录还会按开发板核心需要，使用或下载以下工具链组件。感谢以下项目及其维护者：

- [mkspiffs](https://github.com/igrr/mkspiffs) — SPIFFS 文件系统镜像工具
- [mklittlefs](https://github.com/earlephilhower/mklittlefs) — LittleFS 文件系统镜像工具
- [OpenOCD](https://github.com/openocd-org/openocd) — 开源片上调试工具
- [crosstool-NG](https://github.com/espressif/crosstool-NG) — Espressif 维护的交叉编译工具链构建系统

### 运行平台与其他工具

| 项目 | 用途 | 作者 / 维护者 | 许可 | 链接 |
|---|---|---|---|---|
| **Node.js** | 本地管理服务与烧录 API 运行时（项目无第三方 npm 运行时依赖） | OpenJS Foundation / Node.js 社区 | MIT | [GitHub](https://github.com/nodejs/node) |
| **Arduino IDE** | 可选的开发与手动编译环境 | Arduino | 上游许可 | [GitHub](https://github.com/arduino/arduino-ide) |

串口连接还依赖硬件厂商或操作系统提供的 USB 转串口驱动，感谢以下驱动及其维护者：[WCH CH340 / CH343](https://www.wch-ic.com/downloads/ch341ser_zip.html)、[Silicon Labs CP210x](https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers)、[FTDI VCP](https://ftdichip.com/drivers/vcp-drivers/)、[Prolific PL2303](https://www.prolific.com.tw/US/ShowProduct.aspx?p_id=225&pcid=41)。

AI 创意模块使用 DeepSeek API，感谢 DeepSeek 团队提供的模型与平台服务：[DeepSeek](https://www.deepseek.com/)。

### 特别致谢

- 感谢 **RealNetworks / Helix Community** 留下的 Helix MP3 定点解码成果，以及 **Phil Schatzmann** 维护的 Arduino 镜像；感谢 Jon Recker、Ken Cooke 等原始作者的工作。
- 感谢 **Kevin Ahrendt / esphome-libs** 带来高性能、适合嵌入式设备的 microFLAC，也感谢 **Nayuki** 的 Simple FLAC 参考实现。
- 感谢 **Bodmer** 长期维护 TFT_eSPI，感谢 **Moon On Our Nation** 维护 Arduino_GFX，让 ESP32 / ESP8266 驱动各种屏幕变得简单。
- 感谢 **Arduino、Espressif 和 ESP8266 社区**，以及所有为工具链、文档、示例、Issue 和 PR 付出时间的维护者。
- 感谢 **wrong-nebula** 的 Sculta，为 3D 外壳建模与 DFM 工作流提供了强大而高效的工具。
- 感谢 **Fabric.js 社区**让复杂的 Canvas 编辑体验变得可实现。
- 也感谢所有未被逐一点名、但为本项目所依赖的开源生态添砖加瓦的开发者、翻译者、测试者和用户。

> 第三方组件分别遵循其上游许可证；本项目的 Apache-2.0 许可不改变这些许可。若名单或链接有遗漏，欢迎提交 Issue 或 PR 更正。

---

## 打赏

<img src="docs/qr.jpg" style="zoom:33%;" />



## 赞助致谢

> 虚位以待...



## 交流学习

<img src="docs/communicate.png" style="zoom:33%;" />
