package xfm

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// FindNode locates the Node.js executable on PATH or in common install dirs.
// The desktop app uses it at startup to detect a missing Node.js runtime.
func FindNode() (string, error) {
	if path, err := exec.LookPath("node"); err == nil {
		return path, nil
	}
	for _, candidate := range nodeCandidates() {
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("找不到 node，请先安装 Node.js 18+")
}

func nodeCandidates() []string {
	home, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "windows":
		programFiles := os.Getenv("ProgramFiles")
		if programFiles == "" {
			programFiles = `C:\Program Files`
		}
		list := []string{
			filepath.Join(programFiles, "nodejs", "node.exe"),
			filepath.Join(home, "AppData", "Roaming", "nvm", "current", "node.exe"),
			filepath.Join(home, "scoop", "apps", "nodejs-lts", "current", "node.exe"),
			filepath.Join(home, "scoop", "apps", "nodejs", "current", "node.exe"),
		}
		// nvm-windows keeps every version in its own directory (v20.x, v22.x…).
		if matches, _ := filepath.Glob(filepath.Join(home, "AppData", "Roaming", "nvm", "v*", "node.exe")); len(matches) > 0 {
			list = append(list, matches...)
		}
		return list
	case "darwin":
		return []string{
			"/opt/homebrew/bin/node",
			"/usr/local/bin/node",
			filepath.Join(home, ".volta", "bin", "node"),
		}
	default:
		return []string{
			"/usr/bin/node",
			"/usr/local/bin/node",
			filepath.Join(home, ".volta", "bin", "node"),
		}
	}
}

// NodeVersion returns the `node --version` string (e.g. "v22.23.4").
func NodeVersion(ctx context.Context, node string) string {
	if node == "" {
		var err error
		if node, err = FindNode(); err != nil {
			return ""
		}
	}
	cmd := exec.CommandContext(ctx, node, "--version")
	HideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

// Npm describes how to invoke npm. Running npm-cli.js with the node binary
// keeps working even when npm is not on PATH (e.g. right after installing Node).
type Npm struct {
	Exe    string
	Prefix []string
}

// Command builds an npm command for the given arguments. On Windows a .cmd
// fallback is routed through cmd.exe because batch files are not executables.
func (n Npm) Command(ctx context.Context, args ...string) *exec.Cmd {
	all := make([]string, 0, len(n.Prefix)+len(args))
	all = append(all, n.Prefix...)
	all = append(all, args...)
	if runtime.GOOS == "windows" && isBatchFile(n.Exe) {
		return exec.CommandContext(ctx, "cmd.exe", append([]string{"/d", "/c", n.Exe}, all...)...)
	}
	return exec.CommandContext(ctx, n.Exe, all...)
}

func isBatchFile(path string) bool {
	lower := strings.ToLower(path)
	return strings.HasSuffix(lower, ".cmd") || strings.HasSuffix(lower, ".bat")
}

// FindNpm resolves a way to run npm, preferring node + npm-cli.js.
func FindNpm(node string) (Npm, error) {
	if node == "" {
		node, _ = FindNode()
	}
	if node != "" {
		dir := filepath.Dir(node)
		for _, cli := range []string{
			filepath.Join(dir, "node_modules", "npm", "bin", "npm-cli.js"),
			filepath.Join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
		} {
			if info, err := os.Stat(cli); err == nil && !info.IsDir() {
				return Npm{Exe: node, Prefix: []string{cli}}, nil
			}
		}
	}
	names := []string{"npm"}
	if runtime.GOOS == "windows" {
		names = []string{"npm.cmd", "npm"}
	}
	for _, name := range names {
		if path, err := exec.LookPath(name); err == nil {
			return Npm{Exe: path}, nil
		}
	}
	if runtime.GOOS == "windows" {
		var candidates []string
		if pf := os.Getenv("ProgramFiles"); pf != "" {
			candidates = append(candidates, filepath.Join(pf, "nodejs", "npm.cmd"))
		}
		candidates = append(candidates, `C:\Program Files\nodejs\npm.cmd`)
		if home, err := os.UserHomeDir(); err == nil {
			candidates = append(candidates, filepath.Join(home, "AppData", "Roaming", "nvm", "current", "npm.cmd"))
		}
		for _, candidate := range candidates {
			if _, err := os.Stat(candidate); err == nil {
				return Npm{Exe: candidate}, nil
			}
		}
	}
	return Npm{}, fmt.Errorf("找不到 npm，请先安装 Node.js 18+")
}

// GlobalRoot returns npm's global node_modules directory. It asks npm first
// and falls back to the directory layout next to the node binary.
func GlobalRoot(node string) string {
	if npm, err := FindNpm(node); err == nil {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		cmd := npm.Command(ctx, "root", "-g")
		HideWindow(cmd)
		if out, err := cmd.Output(); err == nil {
			if root := strings.TrimSpace(string(out)); root != "" {
				return root
			}
		}
	}
	if node == "" {
		var err error
		if node, err = FindNode(); err != nil {
			return ""
		}
	}
	dir := filepath.Dir(node)
	if runtime.GOOS == "windows" {
		return filepath.Join(dir, "node_modules")
	}
	return filepath.Clean(filepath.Join(dir, "..", "lib", "node_modules"))
}

// InstallCLI runs `npm install -g xfmpress`. log (optional) receives progress
// lines so the desktop UI can show what is happening.
func InstallCLI(ctx context.Context, node string, log func(string)) error {
	npm, err := FindNpm(node)
	if err != nil {
		return err
	}
	cmd := npm.Command(ctx, "install", "-g", "--no-audit", "--no-fund", "xfmpress")
	HideWindow(cmd)
	var buf bytes.Buffer
	cmd.Stdout = &buf
	cmd.Stderr = &buf
	if log != nil {
		log("执行 npm install -g xfmpress")
	}
	if err := cmd.Run(); err != nil {
		tail := lastLines(buf.String(), 6)
		if tail != "" {
			return fmt.Errorf("npm install -g xfmpress 失败：%s", tail)
		}
		return fmt.Errorf("npm install -g xfmpress 失败：%v", err)
	}
	return nil
}

func lastLines(text string, n int) string {
	lines := strings.Split(strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n")), "\n")
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}

var semverRE = regexp.MustCompile(`(\d+)\.(\d+)\.(\d+)`)

// ParseVersion extracts major.minor.patch from strings like "0.4.25" or "v0.4.25".
func ParseVersion(text string) ([3]int, bool) {
	var out [3]int
	m := semverRE.FindStringSubmatch(text)
	if len(m) < 4 {
		return out, false
	}
	for i := 0; i < 3; i++ {
		value, err := strconv.Atoi(m[i+1])
		if err != nil {
			return out, false
		}
		out[i] = value
	}
	return out, true
}

// VersionAtLeast reports whether current >= minimum (semver, patch level).
func VersionAtLeast(current, minimum string) bool {
	cur, okCur := ParseVersion(current)
	min, okMin := ParseVersion(minimum)
	if !okCur || !okMin {
		return false
	}
	for i := 0; i < 3; i++ {
		if cur[i] != min[i] {
			return cur[i] > min[i]
		}
	}
	return true
}
