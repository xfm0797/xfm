// Package xfm wraps the xfmpress CLI so a Go desktop app can drive it.
package xfm

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// Launcher is a resolved way to invoke xfmpress: either "node <bin/xfm.js>"
// or a native xfm binary found on PATH.
type Launcher struct {
	Exe    string   // node executable or xfm binary
	Prefix []string // leading args, e.g. the path to bin/xfm.js
	Origin string   // human-readable location
}

// String renders the launcher for display in the UI.
func (l Launcher) String() string {
	return strings.Join(append([]string{l.Exe}, l.Prefix...), " ")
}

// Command builds a command for the given arguments.
func (l Launcher) Command(ctx context.Context, args ...string) *exec.Cmd {
	all := make([]string, 0, len(l.Prefix)+len(args))
	all = append(all, l.Prefix...)
	all = append(all, args...)
	return exec.CommandContext(ctx, l.Exe, all...)
}

// Resolve finds an xfmpress launcher. hint may point to bin/xfm.js, to a
// directory containing xfmpress, or be empty for auto-detection. roots are
// additional directories to probe (the app repo and each known site).
func Resolve(hint string, roots ...string) (Launcher, error) {
	var candidates []string
	if hint != "" {
		candidates = append(candidates, hint)
	}
	for _, root := range roots {
		if root == "" {
			continue
		}
		candidates = append(candidates,
			filepath.Join(root, "bin", "xfm.js"),
			filepath.Join(root, "node_modules", "xfmpress", "bin", "xfm.js"),
		)
	}

	var tried []string
	for _, candidate := range candidates {
		abs, err := filepath.Abs(candidate)
		if err != nil {
			abs = candidate
		}
		tried = append(tried, abs)
		if launcher, ok := launcherFor(abs); ok {
			return launcher, nil
		}
	}

	if path, err := exec.LookPath("xfm"); err == nil {
		return Launcher{Exe: path, Origin: "PATH"}, nil
	}

	if global := npmGlobalRoot(); global != "" {
		cli := filepath.Join(global, "xfmpress", "bin", "xfm.js")
		tried = append(tried, cli)
		if launcher, ok := launcherFor(cli); ok {
			return launcher, nil
		}
	}

	return Launcher{}, fmt.Errorf(
		"找不到 xfmpress 命令行。已尝试：\n  %s\n\n请安装：npm i -g xfmpress，或在设置里指定 bin/xfm.js 路径",
		strings.Join(tried, "\n  "),
	)
}

func launcherFor(path string) (Launcher, bool) {
	info, err := os.Stat(path)
	if err != nil || info.IsDir() {
		return Launcher{}, false
	}
	switch strings.ToLower(filepath.Ext(path)) {
	case ".js", ".mjs", ".cjs":
		node, err := findNode()
		if err != nil {
			return Launcher{}, false
		}
		return Launcher{Exe: node, Prefix: []string{path}, Origin: filepath.Dir(path)}, true
	case ".exe", ".cmd", ".bat":
		return Launcher{Exe: path, Origin: filepath.Dir(path)}, true
	}
	return Launcher{}, false
}

func findNode() (string, error) {
	if path, err := exec.LookPath("node"); err == nil {
		return path, nil
	}
	if runtime.GOOS == "windows" {
		home, _ := os.UserHomeDir()
		for _, candidate := range []string{
			`C:\Program Files\nodejs\node.exe`,
			filepath.Join(home, "AppData", "Roaming", "nvm", "current", "node.exe"),
		} {
			if _, err := os.Stat(candidate); err == nil {
				return candidate, nil
			}
		}
	}
	return "", fmt.Errorf("找不到 node，请先安装 Node.js 18+")
}

func npmGlobalRoot() string {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "npm", "root", "-g")
	HideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}
