package app

import (
	"context"
	"fmt"
	"os/exec"
	"runtime"
	"strings"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

// MinCLIVersion is the oldest xfmpress CLI the desktop app is built against.
// `xfm deploy` and npm-packaged themes landed in 0.4.19.
const MinCLIVersion = "0.4.19"

// EnvInfo reports the Node.js / xfmpress toolchain state shown in the UI.
type EnvInfo struct {
	Ready       bool     `json:"ready"`
	Busy        bool     `json:"busy"`
	Message     string   `json:"message"`
	Warning     string   `json:"warning,omitempty"`
	Node        string   `json:"node"`
	NodeVersion string   `json:"nodeVersion"`
	CLI         string   `json:"cli"`
	CLIVersion  string   `json:"cliVersion"`
	Log         []string `json:"log"`
	Error       string   `json:"error"`
}

// Bootstrap checks Node.js and the xfmpress CLI at app startup and installs
// whatever is missing (Node.js LTS via winget / Homebrew, xfmpress via
// `npm install -g xfmpress`). It runs in the background so the window can
// open immediately; the UI polls GetState().env.busy for progress.
func (s *Server) Bootstrap() {
	s.envMu.Lock()
	if s.env.Busy {
		s.envMu.Unlock()
		return
	}
	s.env = EnvInfo{Busy: true, Message: "正在检测 Node.js 与 xfmpress…"}
	s.envMu.Unlock()
	go s.bootstrap()
}

// RepairEnv re-runs the startup toolchain check (UI retry button).
func (s *Server) RepairEnv() OpResult {
	s.Bootstrap()
	return OpResult{OK: true, Message: "正在重新检测运行环境"}
}

func (s *Server) envSnapshot() EnvInfo {
	s.envMu.Lock()
	defer s.envMu.Unlock()
	env := s.env
	env.Log = append([]string{}, s.env.Log...)
	return env
}

func (s *Server) envLogf(format string, args ...any) {
	line := fmt.Sprintf(format, args...)
	s.envMu.Lock()
	s.env.Log = append(s.env.Log, line)
	if len(s.env.Log) > 40 {
		s.env.Log = s.env.Log[len(s.env.Log)-40:]
	}
	s.env.Message = line
	s.envMu.Unlock()
}

func (s *Server) envFail(err error) {
	message := err.Error()
	s.envMu.Lock()
	s.env.Busy = false
	s.env.Ready = false
	s.env.Error = message
	s.env.Message = message
	s.envMu.Unlock()
}

func (s *Server) bootstrap() {
	s.envLogf("检查 Node.js 与 xfmpress 运行环境")
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()

	// 1. Node.js: locate it, or install Node.js LTS with the system package manager.
	node, err := xfm.FindNode()
	if err != nil {
		s.envLogf("未检测到 Node.js，尝试自动安装 Node.js LTS…")
		if err := installNode(ctx, func(msg string) { s.envLogf("%s", msg) }); err != nil {
			s.envFail(err)
			return
		}
		node, err = xfm.FindNode()
		if err != nil {
			s.envFail(fmt.Errorf("Node.js 安装后仍未找到，请手动安装 Node.js 18+ 后重启软件"))
			return
		}
	}
	nodeVersion := xfm.NodeVersion(ctx, node)
	warning := ""
	if major, ok := xfm.ParseVersion(nodeVersion); ok && major[0] < 18 {
		warning = fmt.Sprintf("当前 Node.js %s 低于 18，xfmpress 可能无法运行，建议升级 Node.js LTS", nodeVersion)
	}
	s.envMu.Lock()
	s.env.Node = node
	s.env.NodeVersion = nodeVersion
	s.env.Warning = warning
	s.envMu.Unlock()
	s.envLogf("Node.js %s 已就绪（%s）", nodeVersion, node)

	// 2. xfmpress CLI: install globally when missing, upgrade when too old.
	s.mu.Lock()
	cliReady := s.runtime != nil
	cliVersion := s.version
	s.mu.Unlock()

	upgrade := false
	if !cliReady {
		s.envLogf("未检测到 xfmpress 命令行，执行 npm install -g xfmpress…")
	} else if !xfm.VersionAtLeast(cliVersion, MinCLIVersion) {
		upgrade = true
		s.envLogf("xfmpress %s 低于桌面端所需的 %s，执行 npm install -g xfmpress 升级…", cliVersion, MinCLIVersion)
	}
	if !cliReady || upgrade {
		if err := xfm.InstallCLI(ctx, node, func(msg string) { s.envLogf("%s", msg) }); err != nil {
			s.envFail(err)
			return
		}
		// Re-resolve so a freshly installed CLI (maybe not on PATH yet) is picked up.
		s.mu.Lock()
		s.reconfigure()
		cliReady = s.runtime != nil
		cliVersion = s.version
		initErr := s.initErr
		s.mu.Unlock()
		if !cliReady {
			s.envFail(fmt.Errorf("%s", initErr))
			return
		}
		if upgrade && !xfm.VersionAtLeast(cliVersion, MinCLIVersion) {
			// A pinned/older CLI (e.g. custom hint path) still wins over the
			// global one: keep working, but tell the user how to fix it.
			s.envMu.Lock()
			if s.env.Warning == "" {
				s.env.Warning = fmt.Sprintf("xfmpress %s 低于建议版本 %s，请更新或清空设置里的「xfm 命令行路径」", cliVersion, MinCLIVersion)
			}
			s.envMu.Unlock()
		}
	}

	s.mu.Lock()
	ready := s.runtime != nil
	launcher, cliVersion, initErr := s.launcher, s.version, s.initErr
	s.mu.Unlock()
	if !ready {
		s.envFail(fmt.Errorf("%s", initErr))
		return
	}
	s.envMu.Lock()
	s.env.Ready = true
	s.env.Busy = false
	s.env.Error = ""
	s.env.CLI = launcher
	s.env.CLIVersion = cliVersion
	s.envMu.Unlock()
	s.envLogf("xfmpress %s 已就绪，运行环境检查完成", cliVersion)
}

// installNode installs Node.js LTS via the platform package manager.
func installNode(ctx context.Context, log func(string)) error {
	switch runtime.GOOS {
	case "windows":
		if path, err := exec.LookPath("winget"); err == nil {
			log("使用 winget 安装 Node.js LTS，可能需要几分钟…")
			cmd := exec.CommandContext(ctx, path, "install", "--id", "OpenJS.NodeJS.LTS", "-e",
				"--silent", "--accept-package-agreements", "--accept-source-agreements")
			xfm.HideWindow(cmd)
			out, err := cmd.CombinedOutput()
			if err != nil {
				return fmt.Errorf("winget 安装 Node.js 失败：%s", briefOutput(out, err))
			}
			return nil
		}
		if path, err := exec.LookPath("choco"); err == nil {
			log("使用 Chocolatey 安装 Node.js LTS，可能需要几分钟…")
			cmd := exec.CommandContext(ctx, path, "install", "nodejs-lts", "-y", "--no-progress")
			xfm.HideWindow(cmd)
			out, err := cmd.CombinedOutput()
			if err != nil {
				return fmt.Errorf("Chocolatey 安装 Node.js 失败：%s", briefOutput(out, err))
			}
			return nil
		}
		return fmt.Errorf("未检测到 Node.js，且找不到 winget / choco；请手动安装 Node.js 18+（https://nodejs.org）后重启软件")
	case "darwin":
		if path, err := exec.LookPath("brew"); err == nil {
			log("使用 Homebrew 安装 Node.js，可能需要几分钟…")
			cmd := exec.CommandContext(ctx, path, "install", "node")
			xfm.HideWindow(cmd)
			out, err := cmd.CombinedOutput()
			if err != nil {
				return fmt.Errorf("Homebrew 安装 Node.js 失败：%s", briefOutput(out, err))
			}
			return nil
		}
		return fmt.Errorf("未检测到 Node.js，且找不到 Homebrew；请手动安装 Node.js 18+（https://nodejs.org）后重启软件")
	default:
		return fmt.Errorf("未检测到 Node.js，请用系统包管理器安装 Node.js 18+ 后重启软件")
	}
}

func briefOutput(out []byte, err error) string {
	text := strings.TrimSpace(string(out))
	if text == "" {
		return err.Error()
	}
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	if len(lines) > 4 {
		lines = lines[len(lines)-4:]
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}
