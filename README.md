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
- [赞助致谢](#赞助致谢)
- [交流学习](#交流学习)

---

## 项目简介

| 项目 | 说明 |
|---|---|
| 显示尺寸 | 240 × 240、320 × 320 等 |
| 主控 | ESP8266 / ESP32 / ESP32-S3 等 |
| 显示驱动 | ST7796 / ILI9341 / ST7789 等（以烧录面板选项为准） |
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
- **内置应用与全息文字**：鱼缸、数据雨、星场、时钟、文字、光绘、冬雪、线条鱼等；中文文字由浏览器渲染为位图，不依赖设备字库。
- **元素系统**：构成场景的最小单位，可组合元素库、`.CPE` 元素包导入 / 导出、Fabric.js 元素工坊、共创元素库。
- **场景管理**：场景是最终显示在终端的画面，支持DIY 场景、场景包导入 / 导出、标签、排序、分类管理、首页搜索。
- **共创元素库**：从 GitHub 元数据仓库发现元素，支持远程拉取元素库、一键导入、更新检查和导入记录。
- **共创场景库**：从 GitHub 元数据仓库发现场景，支持远程拉取场景库、一键导入、更新检查和导入记录。
- **参数化外壳（实验中）**：内置多套 1.28"–3.5" 外壳方案，可生成 STL / 3MF 或二次编辑。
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
- **元素工坊**：基于 Fabric.js 的手绘元素编辑器；
- 支持 `.CPE` 元素包导入 / 导出；
- **共创元素库**：从远程元素仓库一键导入公开元素。

元数据仓库：

[CyperPrismElement](https://github.com/yuan199696/CyperPrismElement.git)

### 8. 屏幕与棱镜模拟器

首页右侧模拟器会根据当前应用参数实时绘制，并模拟分光棱镜的反射效果。没有硬件时也可以用来调画面、验证场景和预览文字。

### 9. 外壳方案

顶栏 **外壳方案** 打开参数化外壳工作室：

- 内置 1.28" 圆屏到 3.5" 宽屏的多套方案；
- 可查看 3D 预览；
- 下载 STL / 3MF / README；
- 可把内置方案载入配置器二次编辑。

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

运行时还会生成 `.tools/`、`.build/`、`remote_scene/`、`remote_element/`、`.scene-state.json` 等本地数据，详见 [数据与备份](#数据与备份)。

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

* 项目中使用的第三方组件（例如 Fabric.js）遵循其各自许可证，详见对应文件与 `web/vendor/` 中的声明。

---

## 完整手册

硬件接线、光学装配、Arduino 环境、固件显示原理、ESP32-S3 帧缓冲、场景格式、元素契约、完整 HTTP API 和详细排障都已整理在：

**[MANUAL.md](MANUAL.md)**

## 打赏

<img src="docs/qr.jpg" style="zoom:33%;" />



## 赞助致谢

> 虚位以待...



## 交流学习

<img src="docs/communicate.png" style="zoom:33%;" />
