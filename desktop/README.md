# XFM Desktop

用 Go + [Wails v2](https://wails.io/) 封装 [xfmpress](https://github.com/xfm0797/xfm) 的**原生桌面窗口**。业务逻辑复用 xfmpress 官方 CLI，界面是零构建的静态前端，通过 Wails 绑定直接调用 Go 方法。

![XFM Desktop](screenshot.png)

## 架构

```
Wails 原生窗口 (WebView2 / WKWebView / WebKitGTK)
        │  window.go.main.App.*
        ▼
app.go 绑定层 ──► internal/app 业务层 ──► internal/xfm CLI 封装 ──► node bin/xfm.js
```

- 原生窗口由操作系统提供，不是浏览器里打开的网页；`Frameless: true` + `--wails-draggable: drag` 让自绘标题栏可拖动，右上角是最小化 / 最大化 / 关闭按钮（走 Wails runtime，未注入时回退到 Go 绑定）
- 前端零框架、零构建：原生 HTML/CSS/JS，`frontend/build.js` 只是把三个文件复制到 `dist/` 供 `go:embed` 嵌入
- 同一份前端也支持 HTTP 调试模式：检测到 Wails 绑定就用绑定，否则回退到 `fetch('/api/...')`

## 前置条件

- **Go 1.26+**
- **Wails v2 CLI**：`go install github.com/wailsapp/wails/v2/cmd/wails@latest`
- **Windows WebView2 Runtime**（Win11 自带；Win10 需安装 Evergreen Runtime）
- **Node.js 18+ 与 xfmpress CLI**：启动软件时自动检测，未安装时自动执行全局安装（Windows 用 winget / choco 装 Node.js LTS，macOS 用 Homebrew，随后 `npm install -g xfmpress`）；自动安装不可用时再手动准备：
  - `npm i -g xfmpress`
  - 仓库内已有 `bin/xfm.js`，在应用设置里填它的绝对路径

## 快速开始

```bash
cd desktop
wails dev                      # 开发模式，热重载
wails build                    # 生成原生可执行文件
wails build -o xfm-desktop.exe # 指定输出名
```

Windows 可直接运行 `scripts/build.bat`，Unix 用 `sh scripts/build.sh`。
若本机网络访问 `sum.golang.org` 不稳定，设置 `GOSUMDB=off` 后再安装依赖。

## 应用图标

![XFM Desktop 图标](build/appicon.png)

`build/appicon.png`（1024×1024，圆角外透明）是 Wails 的图标源：Windows 由它生成 `build/windows/icon.ico`，macOS 由它生成 `.app` 内的 `iconfile.icns`；矢量设计稿在 `assets/appicon.svg`。

设计与 xfmpress 品牌对标：

- 沿用 nav 主题 / OG 默认图的青绿→蓝对角渐变（`#0ea5a4 → #159fbf → #3b8fe0`）、柔光与 2×2 点阵标志
- 白色 `xfm` 字标取自工作台 brand-mark（Segoe UI Bold）
- 圆角 squircle + 内描边，保证 16–1024px 各尺寸清晰

换图标时：改 `assets/appicon.svg` → 渲染成 1024×1024 PNG 覆盖 `build/appicon.png` → 删掉 `build/windows/icon.ico` 再执行 `wails build`（CI 上因为 ico 不入库，会自动从 PNG 生成）。渲染可用无头 Chrome：

```bash
chrome --headless=new --hide-scrollbars --force-device-scale-factor=1 \
  --default-background-color=00000000 --screenshot=build/appicon.png \
  --window-size=1024,1024 assets/appicon.svg
```

## 功能

- **启动环境自检**：打开软件时后台检查 Node.js 与 xfmpress。缺少 Node.js 时用 winget / Chocolatey（Windows）或 Homebrew（macOS）自动安装 LTS；缺少 xfmpress（或版本低于 0.4.19）时自动执行 `npm install -g xfmpress`。首页顶部实时显示检测步骤，失败可在横幅里点「重新检测」
- **站点发现**：扫描工作目录本身及一级子目录，识别 `xfm.config.*` 和 `package.json` 的 `xfm` 字段
- **新建站点**：调用 `xfm create <name> --template=blog`
- **构建 / 清理**：调用 `xfm build` 与 `xfm clean`，命令输出在底部抽屉里查看
- **预览**：启动 `xfm dev`，自动分配空闲端口（从 4173 起），用系统浏览器打开预览；可随时停止
- **新建内容**：给站点执行 `xfm new post|page|draft <标题>`，创建成功立刻弹出编辑器
- **内容编辑**：站点管理 →「内容编辑」列出 `content/` 下全部 Markdown，点击即编辑；`Ctrl+S` / 保存按钮写回磁盘，未保存时关闭会提示；每篇文章 / 页面右侧有「删除」按钮（二次确认后从磁盘移除）
- **主题 / 插件**：站点管理 →「主题 / 插件」输入短名（如 `butterfly`、`rss`）或完整包名，`npm install` 到站点；已装包可一键「启用」主题或卸载
- **站点设置**：常用字段（标题、描述、作者、语言、URL、base、主题）表单化保存，原位替换不破坏配置格式；含表达式的字段提示用「编辑配置文件」全文修改
- **部署设置**：站点管理 →「部署设置」选择 `git`（仓库地址、分支、提交信息）或 `local`（目标目录、是否保留多余文件），保存时只改写配置文件里的 `deploy` 块；`xfm.config.json` 走 JSON 重写，`package.json` 配置会提示用全文编辑
- **一键部署**：首页标题区「新建站点」右侧，选择站点后展示当前部署目标，可选试运行 / 强制推送，执行 `xfm deploy` 并显示命令输出
- **配置文件全文编辑**：在编辑器里直接改 `xfm.config.*` 并保存
- **站点信息 / 打开目录**：`xfm info` 与系统文件管理器
- **设置**：工作目录、CLI 路径；保存在用户配置目录（`UserConfigDir/xfm-desktop/settings.json`）
- **官方网站**：标题栏刷新按钮旁的地球图标，点击用系统浏览器打开 https://xfm.loc.cc

## 目录结构

```
desktop/
├── main.go                    # Wails 入口：窗口配置、嵌入资源、绑定注册
├── app.go                     # Wails 绑定方法（供 window.go.main.App 调用）
├── wails.json                 # Wails 项目配置
├── internal/xfm/              # CLI 封装层
│   ├── resolve.go             # CLI 定位：hint → 工作区 → PATH → npm global
│   ├── runner.go              # 命令执行、结果捕获、高层操作（含 deploy）
│   ├── toolchain.go           # Node / npm 定位、全局安装 xfmpress、版本比较
│   └── platform_*.go          # 隐藏控制台窗口
├── internal/app/              # 业务层（Wails 绑定与 HTTP 调试共用）
│   ├── sites.go               # 站点发现与摘要
│   ├── manage.go              # 配置/内容读写与删除、字段替换、路径安全
│   ├── deploy.go              # deploy 配置解析/写回、`xfm deploy` 执行
│   ├── packages.go            # npm 主题/插件安装与卸载
│   ├── bootstrap.go           # 启动时检查 Node/xfmpress 并自动安装
│   ├── server.go              # 导出操作 + dev 进程管理 + HTTP handler
│   └── *_test.go              # 站点发现、配置/内容、部署、HTTP 路由单测
├── internal/ui/web/           # HTTP 调试模式使用的界面源文件
├── frontend/                  # Wails 原生窗口前端（index/style/app + build.js + dist）
└── scripts/                   # 构建脚本
```

## Wails 绑定方法

| 方法 | 说明 |
| --- | --- |
| `GetState()` | 设置、站点列表、CLI 版本、运行中的预览 |
| `SaveSettings(workspace, cliHint)` | 保存设置并重新定位 CLI |
| `CreateSite(name, template)` | 新建站点 |
| `BuildSite(path, flags)` | 构建 |
| `CleanSite(path)` | 清理输出目录 |
| `GetInfo(path)` | `xfm info` |
| `NewContent(path, layout, title)` | 新建文章/页面/草稿，返回新文件相对路径 |
| `GetSiteDetail(path)` | 配置全文、常用字段、内容列表、已装主题/插件 |
| `SaveSiteConfig(path, content)` | 全文保存配置文件 |
| `SaveSiteFields(path, fieldsJSON)` | 原位替换常用字段 |
| `InstallPackage(path, kind, name, dev)` | `npm install` 主题/插件包 |
| `UninstallPackage(path, name)` | `npm uninstall` 已装包 |
| `ReadContent(path, rel)` / `WriteContent(path, rel, content)` | 读写 `content/` 下的 Markdown |
| `DeleteContent(path, rel)` | 删除 `content/` 下的文章 / 页面（`.md`） |
| `SaveDeploySettings(path, settingsJSON)` | 校验并写回配置文件的 `deploy` 块 |
| `DeploySite(path, optionsJSON)` | 按已保存的部署配置执行 `xfm deploy`（可试运行 / 强制） |
| `RepairEnv()` | 重新执行启动环境检查（缺失时自动全局安装） |
| `StartDev(path, port)` | 启动预览，返回 URL |
| `StopDev(path)` | 停止预览 |
| `OpenFolder(path)` | 打开项目目录 |
| `OpenURL(url)` | 用系统浏览器打开本地预览或官方网站（白名单见 `app.AllowedURL`） |
| `WindowMinimise()` / `WindowToggleMaximise()` / `Quit()` | 自绘标题栏窗口按钮（runtime 回退） |

业务层在 `internal/app/server.go` 同时暴露等价的 HTTP API（`/api/state`、`/api/build`、`/api/site/*`、`/api/content/*` 等），便于在普通浏览器里调试界面。读写一律经 `siteFile` 做路径校验：内容文件必须在 `content/`（或配置的 `contentDir`）下，且只能是 `.md`，配置文件只允许站点根部的已知文件名。

包安装只接受官方前缀 `xfmpress-theme-*` / `xfm-plugin-*`（含 scoped 插件），执行 `npm install --no-audit --no-fund [--save-dev]`，超时 3 分钟，不经 shell，避免命令注入。

## 测试

```bash
go test ./...
```

覆盖 CLI 定位、命令输出/退出码捕获、站点发现、配置解析、字段替换、路径越界防护、包名规整、内容读写与删除、deploy 配置的读写/校验、部署参数校验、版本比较、HTTP 路由。

启动自检在后台协程中执行：`GetState().env` 的 `busy / message / log / ready / warning / error` 供前端轮询展示；安装 Node.js 依赖系统包管理器（Windows `winget` 或 `choco`，macOS `brew`），Linux 只提示手动安装；安装 xfmpress 用同一份 node 运行 `npm-cli.js install -g xfmpress`，不依赖 PATH 刷新。

## 发布 Release

`.github/workflows/desktop-release.yml` 在推送 `desktop-v*` 标签时编译五个平台并创建 GitHub Release：

```bash
git tag -a desktop-v1.0.0 -m 'desktop-v1.0.0'
git push origin desktop-v1.0.0
```

| 产物 | 平台 |
| --- | --- |
| `windows-amd64.zip` | Windows x64 |
| `linux-amd64.tar.gz` | Linux x64 |
| `linux-arm64.tar.gz` | Linux ARM64 |
| `darwin-amd64.tar.gz` | macOS Intel |
| `darwin-arm64.tar.gz` | macOS Apple Silicon |

每个压缩包含可执行文件、`README.md`、`screenshot.png` 与 `appicon.png`，并附同名 `.sha256`。也可在 Actions 页手动运行 **Desktop release** 并填写版本号（留空则用 `0.0.0-dev.<运行号>`）。内核发版仍用 `vX.Y.Z` 标签，两套 tag 互不干扰。

## 当前限制

- 工作区只扫描**一级子目录**，不递归
- 站点标题/主题从配置文件用正则读取（不加载 JS 模块），复杂表达式可能读不到，会回退到目录名
- 预览是在系统浏览器里打开，不是窗口内嵌页面（`xfm dev` 的页面由 Node 服务提供）
