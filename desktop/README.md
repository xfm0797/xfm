# XFM Desktop

用 Go 封装 [xfmpress](https://github.com/xfm0797/xfm) 的轻量桌面工作台。它启动一个本地 HTTP 服务、把内嵌的 Web 界面在默认浏览器里打开，所有站点操作都通过调用 `xfm` 命令行完成。

![XFM Desktop](screenshot.png)

## 为什么是浏览器界面

Go 原生窗口方案（Wails / webview）在本机需要 WebView2 与 C 编译器；用纯标准库的本地服务 + 浏览器可以：

- 编译出**单个可执行文件**，零第三方 Go 依赖、零 CGO
- 复用 xfmpress 官方 CLI 的全部能力，不重复实现引擎
- 跨平台：Windows / macOS / Linux 用同一份代码

它看起来像一个本地应用（独立进程、右下角托盘之外没有额外窗口），但不是原生窗口程序。需要原生窗口时可在 `internal/xfm` 封装层之上接 Wails，业务逻辑不用重写。

## 前置条件

- **Node.js 18+**（运行 xfmpress 引擎）
- **xfmpress CLI**，二选一：
  - `npm i -g xfmpress`
  - 仓库内已有 `bin/xfm.js`，在应用设置里填它的绝对路径

## 快速开始

```bash
cd desktop
go run .                       # 自动打开 http://127.0.0.1:8750/
go run . --port=9000           # 换端口
go run . --no-browser          # 只启动服务
```

编译成桌面可执行文件：

```bash
go build -trimpath -ldflags="-s -w" -o xfm-desktop.exe .   # Windows
go build -trimpath -ldflags="-s -w" -o xfm-desktop .       # macOS / Linux
```

Windows 也可直接双击 `scripts/build.bat`，Unix 用 `sh scripts/build.sh`。

## 功能

- **站点发现**：扫描工作目录本身及一级子目录，识别 `xfm.config.*` 和 `package.json` 的 `xfm` 字段
- **新建站点**：调用 `xfm create <name> --template=blog`
- **构建 / 清理**：调用 `xfm build` 与 `xfm clean`，命令输出在底部抽屉里查看
- **预览**：启动 `xfm dev`，自动分配空闲端口（从 4173 起）并打开预览链接；可随时停止
- **新建内容**：给站点执行 `xfm new post|page|draft <标题>`
- **站点信息 / 打开目录**：`xfm info` 与系统文件管理器
- **设置**：工作目录、CLI 路径；保存在用户配置目录（`UserConfigDir/xfm-desktop/settings.json`）

## 目录结构

```
desktop/
├── main.go                    # 入口：本地服务 + 打开浏览器 + 优雅退出
├── internal/xfm/              # CLI 封装层（可单独复用到 Wails 等前端）
│   ├── resolve.go             # CLI 定位：hint → 工作区 → PATH → npm global
│   ├── runner.go              # 命令执行、结果捕获、高层操作
│   └── platform_*.go          # 隐藏控制台窗口
├── internal/app/              # 业务层
│   ├── sites.go               # 站点发现与摘要
│   └── server.go              # HTTP API 与 dev 进程管理
├── internal/ui/web/           # go:embed 内嵌的界面（零构建）
└── scripts/                   # 构建脚本
```

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/state` | 设置、站点列表、CLI 版本、运行中的预览 |
| POST | `/api/settings` | `{workspace, cliHint}` |
| POST | `/api/create` | `{name, template}` |
| POST | `/api/build` | `{path, flags?}` |
| POST | `/api/clean` | `{path}` |
| POST | `/api/info` | `{path}` |
| POST | `/api/new` | `{path, layout, title}` |
| POST | `/api/dev` | `{path, port?}` → `{url}` |
| POST | `/api/stop` | `{path}` |
| POST | `/api/open` | `{path}` |

## 测试

```bash
go test ./...
```

覆盖 CLI 定位、命令输出/退出码捕获、站点发现、配置解析。

## 当前限制

- 工作区只扫描**一级子目录**，不递归
- 站点标题/主题从配置文件用正则读取（不加载 JS 模块），复杂表达式可能读不到，会回退到目录名
- 关闭窗口前请用 Ctrl+C 退出，应用会一并停掉所有预览子进程
