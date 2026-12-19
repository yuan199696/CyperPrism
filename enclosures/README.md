# 3D 打印外壳文件

这个目录由首页的「外壳方案」自动生成，每个方案单独一个子目录。

- `library/<preset-id>/`：7 套通用内置外壳（1.28" 圆屏到 3.5" 宽屏）以及 `waveshare-amoled-216/` 微雪 2.16" AMOLED 专属可调俯仰外壳；
- 其他子目录：用户在「配置器」里生成的自定义方案；

- `enclosure-generator.js`：参数化外壳生成器（二进制 STL + 多色 3MF）；
- 每个子目录包含：
  - `CyberPrism-kit.3mf`：四个分件对象 + 各自的颜色，适合拓竹 P3C / AMS 叠色打印；
  - `01-base.stl`、`02-screen-frame.stl`、`03-prism-holder.stl`、`04-lid.stl`：可分件单色打印；
  - `README.md`：该方案的参数、颜色清单、拓竹打印设置与装配步骤；
  - `manifest.json`：尺寸、三角面数、颜色和下载地址等元数据；
- STL / 3MF 可直接导入 Bambu Studio（拓竹 X1 / P1 / A1 系列）；
- 不建议手动修改生成的文件，重新生成会创建新目录。
