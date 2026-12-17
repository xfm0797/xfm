package app

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

var packageRE = regexp.MustCompile(`^(@[a-z0-9][a-z0-9._-]*/)?(xfmpress-theme|xfm-plugin)-[a-z0-9][a-z0-9._-]*$`)

// normalizePackage turns a short name into the published package name.
func normalizePackage(kind, name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", fmt.Errorf("请填写包名或短名")
	}
	if packageRE.MatchString(name) {
		// Already a full official package name.
		return name, nil
	}
	if strings.HasPrefix(name, "@") {
		return "", fmt.Errorf("不支持的包名：%s（仅支持 xfmpress-theme-* / xfm-plugin-*）", name)
	}
	if strings.ContainsAny(name, `/\\:@ `) || strings.Contains(name, "..") {
		return "", fmt.Errorf("包名不合法：%s", name)
	}
	prefix := "xfmpress-theme-"
	if kind == "plugin" {
		prefix = "xfm-plugin-"
	} else if kind != "theme" {
		return "", fmt.Errorf("未知类型：%s", kind)
	}
	if strings.HasPrefix(name, "xfmpress-theme-") || strings.HasPrefix(name, "xfm-plugin-") {
		// Full package name wins over the selected kind.
	} else {
		name = prefix + name
	}
	if !packageRE.MatchString(name) {
		return "", fmt.Errorf("包名不合法：%s", name)
	}
	return name, nil
}

// installedPackages reads dependencies/devDependencies from the site package.json.
func installedPackages(root string) ([]string, []string) {
	themes, plugins := []string{}, []string{}
	raw, err := os.ReadFile(filepath.Join(root, "package.json"))
	if err != nil {
		return themes, plugins
	}
	var pkg struct {
		Dependencies    map[string]string `json:"dependencies"`
		DevDependencies map[string]string `json:"devDependencies"`
	}
	if json.Unmarshal(raw, &pkg) != nil {
		return themes, plugins
	}
	seen := map[string]bool{}
	names := make([]string, 0, len(pkg.Dependencies)+len(pkg.DevDependencies))
	for name := range pkg.Dependencies {
		names = append(names, name)
	}
	for name := range pkg.DevDependencies {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		if seen[name] || !packageRE.MatchString(name) {
			continue
		}
		seen[name] = true
		if strings.Contains(name, "xfmpress-theme-") {
			themes = append(themes, name)
		} else {
			plugins = append(plugins, name)
		}
	}
	return themes, plugins
}

func npmExecutable() (string, error) {
	if path, err := exec.LookPath("npm"); err == nil {
		return path, nil
	}
	if runtime.GOOS == "windows" {
		if path, err := exec.LookPath("npm.cmd"); err == nil {
			return path, nil
		}
		home, _ := os.UserHomeDir()
		for _, candidate := range []string{
			`C:\Program Files\nodejs\npm.cmd`,
			filepath.Join(home, "AppData", "Roaming", "nvm", "current", "npm.cmd"),
		} {
			if _, err := os.Stat(candidate); err == nil {
				return candidate, nil
			}
		}
	}
	return "", fmt.Errorf("找不到 npm，请先安装 Node.js 18+")
}

func runNpm(root string, args ...string) OpResult {
	if !HasConfig(root) {
		return failed("不是有效的 xfmpress 站点")
	}
	npm, err := npmExecutable()
	if err != nil {
		return failed(err.Error())
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	cmd, err := npmCommand(ctx, npm, args)
	if err != nil {
		return failed(err.Error())
	}
	cmd.Dir = root
	xfm.HideWindow(cmd)
	out, err := cmd.CombinedOutput()
	text := strings.TrimSpace(string(out))
	if ctx.Err() == context.DeadlineExceeded {
		return failed("npm 超时（3 分钟）")
	}
	if err != nil {
		if text == "" {
			text = err.Error()
		}
		return OpResult{Output: text, Error: "npm 执行失败"}
	}
	return OpResult{OK: true, Output: text}
}

// InstallPackage runs `npm install <xfmpress-theme-*|xfm-plugin-*>` in the site.
func (s *Server) InstallPackage(path, kind, name string, dev bool) OpResult {
	pkg, err := normalizePackage(kind, name)
	if err != nil {
		return failed(err.Error())
	}
	args := []string{"install", "--no-audit", "--no-fund"}
	if dev {
		args = append(args, "--save-dev")
	}
	args = append(args, pkg)
	result := runNpm(path, args...)
	if result.OK {
		result.Message = "已安装 " + pkg
	}
	return result
}

// UninstallPackage removes an installed theme/plugin from the site.
func (s *Server) UninstallPackage(path, name string) OpResult {
	pkg, err := normalizePackage("plugin", name)
	if err != nil {
		return failed(err.Error())
	}
	themes, plugins := installedPackages(path)
	if !contains(append(themes, plugins...), pkg) {
		return failed("该站点未安装 " + pkg)
	}
	result := runNpm(path, "uninstall", "--no-audit", "--no-fund", pkg)
	if result.OK {
		result.Message = "已卸载 " + pkg
	}
	return result
}
