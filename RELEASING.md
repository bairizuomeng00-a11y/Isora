# 屿间 Isora 发布指南

## 许可

屿间的新增部分采用 [MIT + NO CLAUDE（MITNC-1.0）](LICENSE)。在仓库的许可说明中使用 `LicenseRef-MITNC-1.0`，npm 元数据使用 `SEE LICENSE IN LICENSE`。不要在发布平台上把整个项目归类为标准 MIT 或 OSI 开源项目。

原项目代码保留[原 MIT 许可](notices/Upstream-MIT.txt)。源代码包和应用中都应包含 [NOTICE.md](NOTICE.md) 及第三方许可。不要修改供应商的版权行。协议适用范围见 [README](README.md)。

## 在 Apple Silicon Mac 上构建

`tools/worker-pipes.c` 在启动 Chromium 前创建两条仅供主进程使用的匿名管道。共享线程由浏览器按容器上下文暂停和初始化。普通启动不会开放调试端口。`npm run test:desktop` 使用同一段管道初始化代码检查首次读取，直接用未包装的 Electron 启动会退回标签页级处理。

1. 核对 `package.json` 和 `package-lock.json` 中的包名与版本，检查 `src/shared/brand.json` 中的中英文名称。确认应用标识为 `local.isora.browser`。
2. 准备 Node.js、npm、Python 3 和 Xcode 命令行工具（含 `xcrun clang`）。在工作目录运行下方命令。GitHub 构建下载经本机 HTTP 代理，默认端口 7897。如果需要其他端口，请先设置 `ISORA_BUILD_PROXY`。离线运行时的准备方法见 README。
3. 只使用测试资料。确认身份切换、关闭重开、扩展、代理、订阅和明暗主题测试通过。安装包测试会启动和关闭独立的本地测试进程。

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run package
npm run test:desktop
npm run test:packaged
npm run release:local
```

`release:local` 在本地生成源码包、应用包、使用指南、发行说明和 SHA-256 清单。只打包项目源文件、已列明的图标与资源、测试程序和必要文档。它不会加入个人浏览器资料、代理订阅、测试输出、开发依赖或 Git 历史，也不会上传任何内容。

## 分发前

- 复查源码包中的文件，尤其是自定义图标、测试样例和下载地址。严禁发布订阅链接、密钥、个人资料、浏览器配置和含凭据的容器包。
- 核对应用签名以及中英文显示名，分别检查启动页、设置和许可页。构建脚本默认为本机临时签名。公开分发若需要 Apple 的信任与公证流程，应在最终签名、公证和装订票据后重新生成发行包和校验清单。
- 在二进制下载入口旁提供对应版本的 [Mihomo 源码](https://github.com/MetaCubeX/mihomo/archive/refs/tags/v1.19.36.tar.gz)及 [GPL v3](notices/Mihomo-LICENSE.txt)，持续保证用户可免费取得该对应源码。若使用自己的源码镜像，请核验快照与发布版本。
- 单独说明第三方地理数据的来源及版本，保留 [地区数据声明](notices/Regional-Data.txt)。
- 将校验文件放在发布包旁，下载后在同一目录运行 `shasum -a 256 -c SHA256SUMS.txt`。归档文件的散列用于核对完整性，发布者身份需通过可信渠道另行确认。

## 界面语言回归

- `npm run test:desktop` 在独立测试目录中检查系统语言、两种显式选择和重启后的偏好，验证容器资料不变。英文布局覆盖 920 × 610 和 1280 × 820 窗口，检查菜单、编辑器、仪表盘及明暗主题。
- `npm run test:packaged` 启动已打包应用，切换中英文并核对关于页、版本号和重启后的语言。测试前请先重新打包。
- 修改文案时，在 `src/shared/ui-en.json` 保留中英文的全部参数。`npm run typecheck` 检查键名，`npm test` 检查翻译和参数。
