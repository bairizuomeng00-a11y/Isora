<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<h1 align="center">
  <img src="art/Isora.iconset/icon_128x128.png" alt="" width="76" height="76"><br>
  屿间 Isora
</h1>

<p align="center">在一个窗口中切换多个账号，分别保留登录状态、标签页和网络设置。</p>

<p align="center">
  <a href="https://github.com/bairizuomeng00-a11y/Isora/releases/download/v1.7.1/Isora-1.7.1-mac-arm64.zip"><strong>下载应用</strong></a> ·
  <a href="#安装">安装</a> ·
  <a href="GUIDE.md">使用指南</a> ·
  <a href="#构建">构建</a><br>
  <sub>macOS · Apple Silicon · <a href="https://github.com/bairizuomeng00-a11y/Isora/releases/tag/v1.7.1">v1.7.1</a> · <a href="LICENSE">MITNC 1.0</a></sub>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" width="100%" alt="创意工作室的空间总览，五个容器中有两个正在运行，卡片显示各自的封面、网络和开关">
</picture>

<p align="center"><sub>图中容器、访问记录、节点与延迟均为示例。</sub></p>

<details>
<summary>查看五组界面的浅色和深色原图</summary>

| 界面 | 查看原图 |
| --- | --- |
| 空间总览 | [浅色](docs/images/overview-light.png "空间总览浅色原图") · [深色](docs/images/overview-dark.png "空间总览深色原图") |
| 容器浏览页 | [浅色](docs/images/browser-light.png "容器浏览页浅色原图") · [深色](docs/images/browser-dark.png "容器浏览页深色原图") |
| 仪表盘 | [浅色](docs/images/activity-light.png "仪表盘浅色原图") · [深色](docs/images/activity-dark.png "仪表盘深色原图") |
| 代理与订阅 | [浅色](docs/images/network-light.png "代理与订阅浅色原图") · [深色](docs/images/network-dark.png "代理与订阅深色原图") |
| 容器网络设置 | [浅色](docs/images/editor-network-light.png "容器网络设置浅色原图") · [深色](docs/images/editor-network-dark.png "容器网络设置深色原图") |

</details>

## 在一个窗口里切换账号

**空间用来分组，容器保存浏览资料。** 比如在「创意工作室」里创建「设计协作」和「开发文档」两个容器，就能用不同账号同时登录同一个网站。

- **进入容器**　点卡片或侧栏名称，直接在内嵌的 Chromium 156 中浏览。左边是竖排标签页，新标签页显示当前容器的书签。
- **返回总览**　按 <kbd>⌥ S</kbd> 或点左上角的四宫格，网页继续在后台运行。再按一次可回到最近使用的容器。
- **单独启停**　卡片右下角的蓝色三角可在后台启动容器，红色方块可关闭它。关闭后仍会保留书签、持久 Cookie 和扩展数据。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/browser-dark.png">
  <img src="docs/images/browser-light.png" width="100%" alt="开发文档容器的起始页，左侧排列三个网页标签，新标签页显示 GitHub、MDN 和 Apple 书签">
</picture>

**界面语言**　在「设置 → 通用 → 界面语言」选择「跟随系统」、简体中文或 English。默认跟随 macOS，首选语言为中文时使用简体中文，其他语言使用英文。切换后立即生效，重启后保留。切换界面语言会保留容器的网页语言、时区和已打开的标签页。

**1.7.1 网页偏好**　每个容器可以单独预览日期和数字格式、设置 Web Worker 语言及备用列表，也可以一键恢复推荐。详见[网页格式与后台语言](GUIDE.md#网页格式与后台语言)。

在「设置 → 通用」里还可以选择浅色、深色或跟随系统，以及开启「重新打开上次的标签页」。恢复标签时会重新加载网页，未提交的表单可能丢失，登录过期后仍需重新验证。

## 从网站找到对应的容器

想继续看一份文档，却忘了开在哪个容器里？在**仪表盘**切到「所有空间」，搜索网站名。例如，搜索 `github.com` 后展开结果，点「定位标签」，就能回到「开发文档」里打开的页面。若标签已关闭，可以直接进入对应容器。

仪表盘也能只看当前空间。切换近 7 天或近 30 天的访问趋势，同时查看当前打开的标签、书签和运行中的容器。统计来自本机内嵌浏览器。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/activity-dark.png">
  <img src="docs/images/activity-light.png" width="100%" alt="仪表盘显示当前空间近七天的访问趋势、容器概况和网站明细，每个网站都列出关联容器">
</picture>

## 给不同容器选不同线路

「设计协作」可以沿用系统网络，「日语校对」使用东京节点，「海外调研」使用另一个订阅的温哥华节点。各容器可以同时运行，每个容器一次使用一条线路。

1. 在 **更多 → 代理与订阅** 批量粘贴订阅链接，或导入多链接清单、Clash / Mihomo YAML 文件。
2. 在「全部订阅」中按名称或推荐城市筛选。按名称搜索 `日本`，点「筛选测速」，再按延迟排序。运行中的容器会继续使用原有节点。
3. 点卡片上的 **… → 编辑容器 → 网络代理**，选定订阅和节点后保存。也可以手动填写 HTTP、HTTPS 或 SOCKS5 代理。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/network-dark.png">
  <img src="docs/images/network-light.png" width="100%" alt="代理与订阅汇总两个演示订阅的十个节点，按延迟从低到高排列，列出推荐城市与订阅来源">
</picture>

<details>
<summary><strong>查看容器的网络设置和城市推荐</strong></summary>

在「网络代理」选中节点后，屿间会根据离线城市库推荐时区、语言和坐标。以东京为例，点「全部设置」可预览 `Asia/Tokyo` 和 `ja-JP`，确认后可以仅应用地区，也可以选择设备模板。推荐城市是参考值，实际出口位置需要另行核对。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-network-dark.png">
  <img src="docs/images/editor-network-light.png" width="100%" alt="容器的网络代理设置，已选择东京演示节点，显示时区、语言和自动选择物理网卡选项">
</picture>

</details>

> 新建容器使用订阅代理时，屿间默认选择物理网卡连接节点。[节点测速](GUIDE.md#用物理网卡测速)也会使用物理网卡，节点提供方可以看到本机公网 IP。可在容器里[更改连接方式](GUIDE.md#和-clash-verge-同时使用)。

## 扩展、脚本与备份

- **扩展按容器启用**　扩展库初始为空。在「更多 → 扩展管理」中导入 ZIP 或含 `manifest.json` 的文件夹，各空间就能共用这份扩展。每个容器独立保存扩展开关和数据，也可以为新容器设置默认启用项。内嵌 Chromium 支持部分 Chrome 扩展接口。需要更多接口时可选用 [Chrome 兼容模式](GUIDE.md#外观快捷键与兼容模式)。
- **脚本按需运行**　在「更多 → 脚本」中选择当前空间里正在运行的容器，只执行可信的脚本。
- **导出与迁移**　将容器导出为 `.isora` 文件。要同时备份浏览资料，请先停止容器。导出包可能包含登录凭据和订阅地址，请妥善保存。详见[关闭、删除和备份](GUIDE.md#关闭删除和备份)。

## 安装

1. 在 Apple Silicon Mac 上下载 [Isora 1.7.1 安装包](https://github.com/bairizuomeng00-a11y/Isora/releases/download/v1.7.1/Isora-1.7.1-mac-arm64.zip)，用 [SHA256SUMS.txt](https://github.com/bairizuomeng00-a11y/Isora/releases/download/v1.7.1/SHA256SUMS.txt) 核对文件。当前构建采用本机临时签名，未经 Apple 公证。
2. 解压后将 `Isora.app` 放到 `~/Applications/`。按 <kbd>⌘ 空格</kbd> 打开聚焦，搜索「屿间」、`Isora` 或 `Yujian`。
3. 首次打开时，「默认空间」已有「个人容器」和「工作容器」。点卡片即可开始浏览，也可以按 <kbd>⌘ N</kbd> 新建容器。

屿间将资料保存在 `~/Library/Application Support/Isora`，不会自动读取其他浏览器的登录资料。各容器分开保存网站数据，仍共享这台 Mac 和应用进程。使用系统网络的容器可能共用同一个公网出口。

## 构建

在 Apple Silicon Mac 上准备 Node.js 22.12 或更高版本、npm、Python 3.9 或更高版本，Xcode 命令行工具（含 `xcrun clang`），以及系统的 `ditto`、`codesign` 和 `curl`。本次构建使用 Node.js 26.8.1。依赖和运行时版本锁定在 `package-lock.json` 和 `tools/fetch.py` 中。

首次构建需在本机提供 HTTP 代理，默认地址为 `127.0.0.1:7897`。可在构建前用 `ISORA_BUILD_PROXY` 指定其他本机 HTTP 代理地址。

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run package
```

构建结果为 `release/Isora.app`，标识符为 `local.isora.browser`。脚本只在本项目的 `release` 子目录生成本地临时签名的应用，不会安装或改写已有软件。

<details>
<summary>下载校验、离线构建和界面素材</summary>

首次构建通过指定的本机 HTTP 代理从官方 GitHub Releases 获取 Electron 和 Mihomo，校验下载包及 Mihomo 可执行文件的 SHA-256。离线构建可用环境变量 `ELECTRON_ZIP` 指定同版官方压缩包，并将对应版本的已解压内核放在 `dist/mihomo`。界面素材和图标集已随源码提供，运行 `node tools/art.mjs` 可重新生成。

</details>

<details>
<summary>扩展库、代理连接、测速与离线地区资料</summary>

### 扩展库与独立容器

- `src/main/extensions/library.ts` 管理应用级候选列表。只有用户导入扩展后才会保存候选，移除后重启仍为空。
- `src/main/extensions/package.ts` 逐个处理 ZIP 条目，也支持直接选择根目录带 `manifest.json` 的文件夹。ZIP 和目录使用同一套文件内容摘要。导入前展示声明的权限，只在确认后把副本加入库，代码等到在容器中启用后再执行。原文件可移动。
- `src/main/extensions/manifest.ts` 预先计算标识以便区分候选，遵循 Chromium 的[扩展清单处理](https://chromium.googlesource.com/chromium/src/+/main/extensions/common/extension.cc)和[扩展 ID 生成规则](https://chromium.googlesource.com/chromium/src/+/main/components/crx_file/id_util.cc)。实际载入后会核对 Electron 返回的 ID。图标采用大小受限的本地 PNG，不加载远程图像。
- `data/extension-library.json` 记录库的默认选项。创建、批量创建及复制配置时，默认启用的扩展写入各自的 `profiles/<ID>/extension-list.json`。只复用扩展程序文件，存储保存在各个独立的 Chromium 会话中。停用、重新启用、取消默认或移除候选不清空容器存储。
- `tests/extensions.cjs` 用两个普通测试扩展验证空库、ZIP 与文件夹导入、权限确认、弹窗与选项、各容器独立存储、默认启用、停用与重启。测试扩展仅在源码中供验证使用。

### 按容器连接代理节点

新建、批量创建和复制容器配置时，选用订阅节点默认保存 `auto`。原本走系统网络或手动代理的容器首次改用订阅节点时也使用此默认值。编辑旧订阅容器时保留原选择。在编辑器中切换节点时沿用这次选定的连接方式。显式选「跟随系统」会清掉网卡偏好。

macOS 版在启动订阅容器时读取本地 `proxyInterface`。留空时沿用原先的配置，`auto` 使用优先级最高的物理默认路由，`enN` 只选这一张网卡。设置只写入所选节点的运行时副本。不会改写订阅、全局路由或 Clash Verge 的配置。复制或导出容器时不传递本机偏好。

- `src/main/proxy-guard/node-interface.ts` 在本机识别网卡和默认路由。启用时共用一个检测器，约每 4 秒读取一次本机接口，地址变化时刷新路由表，路由优先级约每 30 秒复查。应用不会定时探测外部 IP。
- `src/main/proxy-guard/route-watch.ts` 通过当前实例的本地认证控制接口重新加载配置并核对生效的节点网卡和规则。断网期间保留该容器的 SOCKS 监听并使用 `MATCH,REJECT`。切换失败会停止该容器的内核。参考 [Mihomo 出站接口](https://wiki.metacubex.one/config/proxies/#interface-name)和[控制接口](https://wiki.metacubex.one/api/)。
- `tests/route-network.cjs` 只在测试进程中替换网卡枚举和路由表，验证真实的三个 Mihomo 实例在切换、全断开、恢复和重启时的行为。`tests/interfaces.cjs` 与打包版回归测试使用 Mac 的可用物理网卡和本机模拟节点，需有物理网络连接。

### 订阅延迟

- `src/main/subscription-delay.ts` 统一处理单个、筛选和全部测速。每轮自动选择一张物理网卡，按订阅分组，每组同时探测至多 10 个节点。临时进程只开放带随机密钥的本机控制端口，没有浏览器代理端口，默认规则为 `MATCH,REJECT`。
- `src/main/proxy-guard/measurement.ts` 在测试前后核验节点名称、网卡和上游。Mihomo 的[测速接口](https://wiki.metacubex.one/api/)请求带 `expected=204`。结合目标地址的 `extra[url].alive` 判断结果，排除有耗时的错误页面。带上游的代理链、直连和不支持绑定的节点会标为「已跳过」。
- 每批前后及整轮保存前检查网卡与本机地址，检查信息只在内存中使用。取消、断网、检测到网络切换或内核绑定不符时不提交本轮结果。写入前按原始配置再次核对，跳过已删除或编辑的节点。旧记录没有可核验的物理网卡时保留在本机，显示「待重测」，不参与延迟排名。
- `tests/subscriptions.cjs` 校验临时内核配置、返回 403 的失败页面和独立线路。`tests/packaged.mjs` 用两个本机模拟订阅复测 124 个节点、重启和容器编辑器的 108 个筛选结果。

### 离线地区资料

普通构建直接使用源码包内的 `src/data`、`assets/flags` 与 `assets/ip-city.mmdb.gz`。不会在运行时下载城市库。桌面进程按需读取本地 MMDB，网页界面使用独立 Worker 解压并检索城市索引，空闲时释放。节点自定义城市只存本机节点标识和 GeoNames 标识。已有配置不会因推荐发生变化。

如需更新地名快照，请将以下公开输入放到 `.test/region-data`。

- [GeoNames 数据目录](https://download.geonames.org/export/dump/) 中的 `cities1000.zip`、`admin1CodesASCII.txt` 和 `countryInfo.txt`。
- [GeoNames 地名别名表](https://download.geonames.org/export/dump/alternatenames/) 中的 ZIP 文件。按 `tools/regions.py` 开头列出的地区代码下载，保留两字母大写文件名并放入 `aliases/` 子目录。
- [flag-icons 7.10.0](https://www.npmjs.com/package/flag-icons/v/7.10.0) 的 npm tarball，另存为 `flags.tgz`。脚本校验 SHA-512、解析 SVG 并按本版规则映射展示图标。

在装有 Swift 的 Mac 上运行 `python3 -B tools/regions.py .test/region-data`。另从 [DB-IP IP to City Lite](https://db-ip.com/db/download/ip-to-city-lite) 下载 gzip 压缩的 MMDB，核对官方摘要后存为 `assets/ip-city.mmdb.gz`。更换快照时同步更新 `src/main/region-ip.test.ts` 中的 SHA-256、使用说明和 `notices/Regional-Data.txt`。GeoNames 和 DB-IP Lite 使用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。

</details>

## 验证

```sh
npm run test:desktop
npm run test:packaged
ISORA_WEB=1 npm run test:packaged
QA_LEGACY="/path/to/1.0.0/Isora.app" npm run test:desktop
QA_LEGACY="/path/to/1.0.0/Isora.app" npm run test:packaged
```

<details>
<summary>桌面与打包版测试说明</summary>

桌面测试仅使用 `.test` 中的模拟资料、本机回环地址（39471 至 39473 和临时分配的测试端口）和测试扩展。测试程序模拟 Mihomo 发布页与发布接口，覆盖有新版、连接中断、代理恢复、限流和已是最新几种状态。测试会主动触发无效节点、重名空间和 HTTP 503 等失败分支。图标回归覆盖预设、文件选择、拖入图片、缩放与重置、取消、格式错误、跨进程保留和还原。截图检查包含窄窗口、宽窗口、明暗主题、菜单、长名称与滚动列表。统计截图中的历史和书签是临时构造的示例，不会写入正式应用。

打包版测试使用临时资料，只在本次测试进程启用本机随机调试端口。常规测试为代理端口设置临时解析规则。使用 `ISORA_WEB=1` 才会测试通过本机 7897 代理查询 Mihomo 版本和访问 <https://example.com/>。可用 `QA_LEGACY` 指定可信的本地 1.0.0 应用来测试原位迁移。桌面测试还可用该变量指定 1.4.2 安装路径，在临时配置中核对旧版容器、设置、站点数据和扩展。普通启动不附带测试参数。

</details>

<details>
<summary>源码目录与测试覆盖范围</summary>

- `src/main.ts` 负责主窗口、初始容器、菜单和应用退出。
- `src/main/workspaces.ts` 和 `src/shared/workspaces.ts` 维护 `data/workspaces.json`。空间不持有浏览器会话。分组以容器 ID 映射到空间 ID，移动时不会复制浏览器文件。
- `src/shared/analytics.ts` 汇总容器历史中的每日计数、网页标签和书签。仪表盘仅接收按网站汇总后的结果，不额外持久化网址日志。
- `src/main/core-updates.ts` 和 `src/shared/core-update.ts` 管理启动检查、三天定时检查、休眠唤醒及失败重试。
- `src/ui/workspace-icon.tsx` 在管理页裁剪本机图片。空间目录保存内置图案、颜色和可选的 128 × 128 PNG 缩略图，兼容早期未设置图标的目录。
- `src/main/github.ts` 只为应用管理请求创建临时 Chromium 网络会话，固定使用本机混合代理 `127.0.0.1:7897`。HTTP 与 SOCKS5 只在网络连接失败时切换，下载重定向保持同一代理。日常检查仅读取官方稳定版重定向的响应头，安装时才请求资产清单和校验摘要。容器内网页使用各自的网络配置。
- `src/main/spaces.ts` 负责标签页、缩略图、快捷键、会话切换和代理恢复。
- `src/main/sessions.ts` 管理独立持久会话、扩展、权限及下载。
- `src/main/trust.ts` 只允许本地管理界面的主帧调用管理接口。
- `src/main/chrome-manager.ts` 保留手动选择的外部兼容模式。
- `src/ui` 包含 React 和 CSS，支持浅色、深色和系统主题。
- `src/main/subscription-files.ts` 解析链接清单，`subscription-import.ts` 负责导入预览、去重和刷新，`subscription-delay.ts` 按节点 ID 处理分组测速。管理页与容器选项共用 `src/ui/node-picker.tsx` 的筛选和排序控件。
- `tests/regions.cjs` 在真实窗口验证地区图标、城市搜索、候选城市、手动纠错、仅应用地区、整套设置预览及撤销、精确坐标和浏览器实际语言与时区。
- `tests/subscriptions.cjs` 用多个本机 HTTP 服务模拟订阅、不同延迟和浏览器出口，直接运行随包 Mihomo。测试包括同名节点、按名称筛选、独立代理、失败恢复、选择性测速和应用重启。
- `tests/power.cjs` 以临时资料验证卡片开关、列表、侧栏、快速返回预览、两个容器同时运行和独立关闭，检查本机测试站点的 Cookie、扩展和书签能否恢复。
- `tests/editor.cjs` 在普通窗口和最小窗口逐帧核对容器弹窗、分段控件和底部操作的位置，检查切换、键盘操作、表单与列表的滚动恢复。`tests/packaged.mjs` 还会验证减少动态效果时的行为。
- `notices` 列出第三方来源和 Mihomo GPL 许可证。应用中附带 Electron、Chromium、原版及依赖许可。

</details>

[发布检查](RELEASING.md) · [使用指南](GUIDE.md) · [第三方声明](NOTICE.md)

## 来源和许可

屿间基于 taills 的[原浏览器项目 v0.0.5](https://api.github.com/repositories/1245876585) 二次开发，原代码保留 [MIT 许可](notices/Upstream-MIT.txt)。

新增且有权许可的部分使用 [MIT + NO CLAUDE（MITNC-1.0）](LICENSE)。SPDX 标识为 `LicenseRef-MITNC-1.0`。这是一份源码可用许可，第 2 节规定了许可对象的限制，不符合 [OSI 开源定义第 5 条](https://opensource.org/osd)。第三方软件与资料的许可见 [NOTICE.md](NOTICE.md)。
