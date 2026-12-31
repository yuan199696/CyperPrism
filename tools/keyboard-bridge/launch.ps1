# 启动桌面键盘桥（托盘程序，不保留控制台窗口）。
# 复制到 %LOCALAPPDATA%\CyberPrism 再启动：既避免 ShellExecute 的 SmartScreen
# 拦截，也避开部分环境禁止直接执行工作区路径下 exe 的限制。
$ErrorActionPreference = 'Stop'
$src = Join-Path $PSScriptRoot 'bin\CyberPrismKeyboardBridge.exe'
if (-not (Test-Path $src)) {
  Write-Host '找不到 bin\CyberPrismKeyboardBridge.exe，请先运行 build.cmd。'
  Read-Host '按回车退出'
  exit 1
}
if (Get-Process -Name CyberPrismKeyboardBridge -ErrorAction SilentlyContinue) {
  Write-Host 'CyberPrism 键盘桥已经在运行（看系统托盘）。'
  exit 0
}
$dir = Join-Path $env:LOCALAPPDATA 'CyberPrism'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$exe = Join-Path $dir 'CyberPrismKeyboardBridge.exe'
Copy-Item $src $exe -Force
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.UseShellExecute = $false
$psi.WorkingDirectory = $dir
[System.Diagnostics.Process]::Start($psi) | Out-Null
