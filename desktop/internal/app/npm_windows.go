//go:build windows

package app

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
)

// npmCommand avoids the quirks of cmd.exe batch-file quoting on Windows.
// Prefer running npm's CLI script with node; fall back to an explicit
// SysProcAttr.CmdLine (cmd.exe uses a different unquoting algorithm).
func npmCommand(ctx context.Context, npm string, args []string) (*exec.Cmd, error) {
	lower := strings.ToLower(npm)
	if strings.HasSuffix(lower, ".cmd") || strings.HasSuffix(lower, ".bat") {
		cli := filepath.Join(filepath.Dir(npm), "node_modules", "npm", "bin", "npm-cli.js")
		if _, err := os.Stat(cli); err == nil {
			node, err := nodeExecutable()
			if err == nil {
				return exec.CommandContext(ctx, node, append([]string{cli}, args...)...), nil
			}
		}
		line := "cmd.exe /c \"" + quoteCmdArg(npm)
		for _, arg := range args {
			line += " " + quoteCmdArg(arg)
		}
		line += "\""
		cmd := exec.CommandContext(ctx, "cmd.exe")
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: line}
		return cmd, nil
	}
	return exec.CommandContext(ctx, npm, args...), nil
}

func quoteCmdArg(value string) string {
	if value != "" && !strings.ContainsAny(value, " \t\"") {
		return value
	}
	return `"` + strings.ReplaceAll(value, `"`, `\"`) + `"`
}

func nodeExecutable() (string, error) {
	if path, err := exec.LookPath("node"); err == nil {
		return path, nil
	}
	home, _ := os.UserHomeDir()
	for _, candidate := range []string{
		`C:\Program Files\nodejs\node.exe`,
		filepath.Join(home, "AppData", "Roaming", "nvm", "current", "node.exe"),
	} {
		if _, err := os.Stat(candidate); err == nil {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("找不到 node，请先安装 Node.js 18+")
}
