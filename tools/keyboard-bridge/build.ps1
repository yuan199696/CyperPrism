# 编译 Windows 桌面键盘桥（.NET Framework 4.x 自带 csc，无需安装 SDK）。
# 用法：右键“使用 PowerShell 运行”或在本目录执行 ./build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw '找不到 .NET Framework csc.exe' }

$gac = Join-Path $env:WINDIR 'Microsoft.NET\assembly\GAC_MSIL'
function Find-Gac($name) {
  $p = Get-ChildItem (Join-Path $gac $name) -Recurse -Filter ($name + '.dll') -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
  if (-not $p) { throw "找不到 GAC 程序集 $name" }
  return $p
}
$uiaClient = Find-Gac 'UIAutomationClient'
$uiaTypes = Find-Gac 'UIAutomationTypes'
$windowsBase = Find-Gac 'WindowsBase'

$outDir = Join-Path $here 'bin'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$out = Join-Path $outDir 'CyberPrismKeyboardBridge.exe'
& $csc /nologo /target:winexe /platform:anycpu /optimize+ /codepage:65001 `
  /out:$out `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll `
  /r:System.Net.Http.dll /r:System.Web.Extensions.dll `
  /r:$uiaClient /r:$uiaTypes /r:$windowsBase `
  (Join-Path $here 'Program.cs')
if ($LASTEXITCODE -ne 0) { throw "编译失败（exit $LASTEXITCODE）" }
Write-Host "已生成 $out"
