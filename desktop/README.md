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

- 原生窗口由操作系统提供，不是浏览器里打开的网页
- 前端零框架、零构建：原生 HTML/CSS/JS，`frontend/build.js` 只是把三个文件复制到 `dist/` 供 `go:embed` 嵌入
- 同一份前端也支持 HTTP 调试模式：检测到 Wails 绑定就用绑定，否则回退到 `fetch('/api/...')`

## 前置条件

- **Go 1.26+**
- **Wails v2 CLI**：`go install github.com/wailsapp/wails/v2/cmd/wails@latest`
- **Windows WebView2 Runtime**（Win11 自带；Win10 需安装 Evergreen Runtime）
- **Node.js 18+**（运行 xfmpress 引擎）
- **xfmpress CLI**，二选一：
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

## 功能

- **站点发现**：扫描工作目录本身及一级子目录，识别 `xfm.config.*` 和 `package.json` 的 `xfm` 字段
- **新建站点**：调用 `xfm create <name> --template=blog`
- **构建 / 清理**：调用 `xfm build` 与 `xfm clean`，命令输出在底部抽屉里查看
- **预览**：启动 `xfm dev`，自动分配空闲端口（从 4173 起），用系统浏览器打开预览；可随时停止
- **新建内容**：给站点执行 `xfm new post|page|draft <标题>`
- **站点信息 / 打开目录**：`xfm info` 与系统文件管理器
- **设置**：工作目录、CLI 路径；保存在用户配置目录（`UserConfigDir/xfm-desktop/settings.json`）

## 目录结构

```
desktop/
├── main.go                    # Wails 入口：窗口配置、嵌入资源、绑定注册
├── app.go                     # Wails 绑定方法（供 window.go.main.App 调用）
├── wails.json                 # Wails 项目配置
├── internal/xfm/              # CLI 封装层
│   ├── resolve.go             # CLI 定位：hint → 工作区 → PATH → npm global
│   ├── runner.go              # 命令执行、结果捕获、高层操作
│   └── platform_*.go          # 隐藏控制台窗口
├── internal/app/              # 业务层（Wails 绑定与 HTTP 调试共用）
│   ├── sites.go               # 站点发现与摘要
│   └── server.go              # 导出操作 + dev 进程管理 + HTTP handler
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
| `NewContent(path, layout, title)` | 新建文章/页面/草稿 |
| `StartDev(path, port)` | 启动预览，返回 URL |
| `StopDev(path)` | 停止预览 |
| `OpenFolder(path)` | 打开项目目录 |
| `OpenURL(url)` | 用系统浏览器打开本地预览 |

业务层在 `internal/app/server.go` 同时暴露等价的 HTTP API（`/api/state`、`/api/build` 等），便于在普通浏览器里调试界面。

## 测试

```bash
go test ./...
```

覆盖 CLI 定位、命令输出/退出码捕获、站点发现、配置解析。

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

每个压缩包含可执行文件、`README.md` 与 `screenshot.png`，并附同名 `.sha256`。也可在 Actions 页手动运行 **Desktop release** 并填写版本号（留空则用 `0.0.0-dev.<运行号>`）。内核发版仍用 `vX.Y.Z` 标签，两套 tag 互不干扰。

## 当前限制

- 工作区只扫描**一级子目录**，不递归
- 站点标题/主题从配置文件用正则读取（不加载 JS 模块），复杂表达式可能读不到，会回退到目录名
- 预览是在系统浏览器里打开，不是窗口内嵌页面（`xfm dev` 的页面由 Node 服务提供）
