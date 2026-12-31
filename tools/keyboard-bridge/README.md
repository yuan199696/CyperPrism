# CyberPrism 桌面键盘桥（Windows）

在**任意 Windows 程序**里打字 → POST 到 CyberPrism 设备的 `/api/typing` → 设备「键盘同步」场景实时显示。
这是独立的桌面辅助程序；浏览器做不到跨应用捕获键盘，所以需要它在本机后台运行。

## 使用

1. 确保设备在线、屏幕停留在 **「键盘同步」** 场景（场景名/keyboard-typing 元素；设备端仍需这个场景才能显示文字）。
2. 双击 `start.cmd`（或右键 → 使用 PowerShell 运行 `launch.ps1`）。会出现系统托盘图标。
   - 程序会复制到 `%LOCALAPPDATA%\CyberPrism\CyberPrismKeyboardBridge.exe` 后启动（避开 SmartScreen 和部分环境禁止直接运行工作区 exe 的限制）。
3. 设备地址保存在 `%APPDATA%\CyberPrism\keyboard-bridge.url`。本机已写入 `http://192.168.3.103`。
   - 换网络/换 IP：右键托盘图标 → **设备地址…** 输入 `http://设备IP`（也支持 `http://prism.local`，前提是系统能解析 mDNS）。
4. 现在在记事本、浏览器输入框、Word、聊天窗口等任意程序打字即可同步。
5. 右键托盘菜单：
   - **暂停全局监听**：暂停期间不读取、不发送任何按键；输入密码前建议先暂停。
   - **清空设备文字**：发送空文本，设备回到自动演示。
   - **开机自动启动**：写入 HKCU Run 项（默认关闭，勾选后才生效）。
   - **退出**。

停止：托盘右键 → 退出，或任务管理器结束 `CyberPrismKeyboardBridge.exe`。
检查地址：`http://192.168.3.103/api/ping`；或看设备 `/api/status`。

## 捕获方式

- **英文 / 数字 / 标点 / Enter / Backspace**
  `WH_KEYBOARD_LL` 全局低层键盘钩子 + 当前键盘布局 `ToUnicodeEx`；不拦截/不吞掉按键，原程序照常收到。
  忽略 Ctrl / Alt / Win 快捷键；输入法处于中文组字状态时跳过拼音按键。
- **中文输入法 / 粘贴 / 网页输入框**
  每 140 ms 用 Windows UI Automation 读取**当前焦点输入框**的 ValuePattern（部分控件用 TextPattern 读光标附近文本）。
  一旦发现输入框文字变化，就把最后 200 个 UTF-16 字符作为同步缓冲（设备使用最后 128 个码点）。
  这样拼音候选窗提交后的中文、粘贴、输入框自身的编辑都能同步。
- **密码框**：UI Automation 的 `IsPassword` 为真时跳过（包括键盘捕获）；程序自身的窗口也不捕获。
  首次切换到密码框有最多约 140ms 的轮询延迟，敏感输入前建议先在托盘菜单使用「暂停全局监听」。
- 数据只在内存里，按 45ms 防抖后 `POST /api/typing`（JSON `{"text":"..."}`）；**不写文字日志/磁盘，不发送到设备以外的地址**。
- 设备端空闲 `kbLife+kbFadeDur` 后会自动淡出并回演示；桌面端缓冲区保留，下次按键继续发送。

## 限制

- 仅 **Windows**；只在本机当前登录会话有效（锁屏/UAC 安全桌面不捕获）。
- 浏览器安全模型限制下，**纯网页无法监听其它应用**；必须运行本桌面助手。
- UI Automation 读不到输入框的程序（部分游戏、终端、管理员权限窗口等）：
  ASCII/数字/标点可通过键盘钩子同步；**中文输入法提交后的文字可能读不到**（低层钩子只能看到拼音按键，不会把拼音当汉字发送）。
  UIPI：普通权限的助手不能读取以管理员身份运行的程序的 UIA 文本；需要时以管理员身份运行助手（低层钩子对正常程序仍可用）。
- UIA 镜像会显示焦点输入框的**尾部文字**（最多 200 字符）；若光标前的文本很长，设备会显示输入框末尾的内容。
- 设备仍须处于「键盘同步」场景；不会自动切换其它场景，也不会让所有设备场景都显示文字。

## 文件

- `Program.cs` — WinForms 托盘程序（.NET Framework 4.x，自带运行时，无需另装 .NET SDK）
- `build.ps1` / `build.cmd` — 使用系统自带 csc 编译到 `bin\CyberPrismKeyboardBridge.exe`
- `launch.ps1` / `start.cmd` — 复制到 LOCALAPPDATA 后启动
- `bin\CyberPrismKeyboardBridge.exe` — 构建产物

## 调试

```powershell
# 可选日志（只写按键码/长度/状态，不写文字内容）
CyberPrismKeyboardBridge.exe --url=http://192.168.3.103 --log=D:\Temp\kb-bridge.log
```

支持命令行：`--url=…` 临时覆盖地址；`--config=…` 指定 URL 配置文件；`--paused` 启动即暂停；`--no-uia` 只用键盘钩子（不读中文/输入框）。

## 重新编译

双击 `build.cmd`，或：

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\build.ps1
```

构建依赖：Windows 自带 .NET Framework 4.x 的 `csc.exe` 与 GAC 里的 `UIAutomationClient.dll` / `UIAutomationTypes.dll` / `WindowsBase.dll`。
