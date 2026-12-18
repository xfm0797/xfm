package app

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/ui"
	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

// Settings are persisted in the user config directory.
type Settings struct {
	Workspace string `json:"workspace"`
	CliHint   string `json:"cliHint"`
}

// OpResult is returned by every UI-bound operation.
type OpResult struct {
	OK      bool   `json:"ok"`
	Message string `json:"message,omitempty"`
	Output  string `json:"output,omitempty"`
	Error   string `json:"error,omitempty"`
	URL     string `json:"url,omitempty"`
	File    string `json:"file,omitempty"`
}

func failed(message string) OpResult { return OpResult{Error: message} }

var ansiRE = regexp.MustCompile(`\x1b\[[0-9;]*m`)

type devProc struct {
	Path    string
	Port    string
	URL     string
	Started time.Time

	cancel context.CancelFunc
	cmd    *exec.Cmd
	buf    bytes.Buffer
	mu     sync.Mutex
}

func (d *devProc) snapshot() DevInfo {
	d.mu.Lock()
	defer d.mu.Unlock()
	return DevInfo{Path: d.Path, Port: d.Port, URL: d.URL, Started: d.Started, Output: d.buf.String()}
}

// DevInfo is a UI-facing view of a running preview server.
type DevInfo struct {
	Path    string    `json:"path"`
	Port    string    `json:"port"`
	URL     string    `json:"url"`
	Started time.Time `json:"started"`
	Output  string    `json:"output"`
}

// StateResponse is the full snapshot consumed by the UI on startup.
type StateResponse struct {
	Settings Settings  `json:"settings"`
	Sites    []Site    `json:"sites"`
	Version  string    `json:"version"`
	Launcher string    `json:"launcher"`
	Devs     []DevInfo `json:"devs"`
	Env      EnvInfo   `json:"env"`
	Scan     scanStats `json:"scan"`
	Error    string    `json:"error"`
}

// Server owns settings, the CLI runtime and running dev servers. It is shared
// by the Wails bindings and the optional localhost HTTP mode.
type Server struct {
	mu           sync.Mutex
	settings     Settings
	runtime      *xfm.Runtime
	launcher     string
	version      string
	initErr      string
	devs         map[string]*devProc
	settingsPath string

	envMu sync.Mutex
	env   EnvInfo
}

// NewServer loads persisted settings and resolves the CLI.
func NewServer() *Server {
	s := &Server{devs: map[string]*devProc{}}
	home, _ := os.UserConfigDir()
	s.settingsPath = filepath.Join(home, "xfm-desktop", "settings.json")
	if raw, err := os.ReadFile(s.settingsPath); err == nil {
		_ = json.Unmarshal(raw, &s.settings)
	}
	if s.settings.Workspace == "" {
		if cwd, err := os.Getwd(); err == nil {
			s.settings.Workspace = filepath.ToSlash(cwd)
		}
	}
	s.reconfigure()
	s.Bootstrap()
	return s
}

func (s *Server) reconfigure() {
	launcher, err := xfm.Resolve(s.settings.CliHint, s.settings.Workspace)
	if err != nil {
		s.initErr = err.Error()
		s.runtime, s.launcher, s.version = nil, "", ""
		return
	}
	s.initErr = ""
	s.runtime = &xfm.Runtime{Launcher: launcher}
	s.launcher = launcher.String()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	result := s.runtime.Version(ctx)
	s.version = strings.TrimSpace(result.Output)
	if s.version == "" {
		s.version = "unknown"
	}
}

func (s *Server) saveSettings() {
	if err := os.MkdirAll(filepath.Dir(s.settingsPath), 0o755); err == nil {
		if raw, err := json.MarshalIndent(s.settings, "", "  "); err == nil {
			_ = os.WriteFile(s.settingsPath, raw, 0o600)
		}
	}
}

// GetState returns the current snapshot.
func (s *Server) GetState() StateResponse {
	// Snapshot the small state under the lock, then scan outside it: config
	// evaluation can spawn Node, which must not block other UI calls.
	s.mu.Lock()
	settings, version, launcher, initErr, rt := s.settings, s.version, s.launcher, s.initErr, s.runtime
	s.mu.Unlock()
	sites, scan, err := DiscoverWithRuntime(settings.Workspace, rt)
	st := StateResponse{
		Settings: settings,
		Sites:    sites,
		Version:  version,
		Launcher: launcher,
		Env:      s.envSnapshot(),
		Scan:     scan,
		Error:    initErr,
		Devs:     []DevInfo{},
	}
	if err != nil && st.Error == "" {
		st.Error = err.Error()
	}
	s.mu.Lock()
	for _, dev := range s.devs {
		st.Devs = append(st.Devs, dev.snapshot())
	}
	s.mu.Unlock()
	return st
}

// ApplySettings updates the workspace / CLI hint and re-resolves the CLI.
func (s *Server) ApplySettings(workspace, cliHint string) OpResult {
	s.mu.Lock()
	s.settings = Settings{Workspace: strings.TrimSpace(workspace), CliHint: strings.TrimSpace(cliHint)}
	if s.settings.Workspace == "" {
		if cwd, err := os.Getwd(); err == nil {
			s.settings.Workspace = filepath.ToSlash(cwd)
		}
	}
	s.reconfigure()
	s.saveSettings()
	launcher := s.launcher
	s.mu.Unlock()
	return OpResult{OK: true, Message: "设置已保存", Output: launcher}
}

func (s *Server) withRuntime(fn func(*xfm.Runtime) OpResult) OpResult {
	s.mu.Lock()
	runtimeRef, errText := s.runtime, s.initErr
	s.mu.Unlock()
	if runtimeRef == nil {
		return failed(errText)
	}
	return fn(runtimeRef)
}

// Create scaffolds a new site in the workspace.
func (s *Server) Create(name, template string) OpResult {
	name = strings.TrimSpace(name)
	if name == "" || strings.ContainsAny(name, `/\`) || name == "." || name == ".." {
		return failed("站点名不合法")
	}
	s.mu.Lock()
	workspace := s.settings.Workspace
	s.mu.Unlock()
	return s.withRuntime(func(rt *xfm.Runtime) OpResult {
		return resultToResponse(rt.Create(context.Background(), workspace, name, template), "站点已创建")
	})
}

// Build builds a site, with optional extra CLI flags.
func (s *Server) Build(path, flags string) OpResult {
	extra := []string{}
	if strings.TrimSpace(flags) != "" {
		extra = strings.Fields(flags)
	}
	return s.withRuntime(func(rt *xfm.Runtime) OpResult {
		return resultToResponse(rt.Build(context.Background(), path, extra...), "构建完成")
	})
}

// Clean removes a site's output directory.
func (s *Server) Clean(path string) OpResult {
	return s.withRuntime(func(rt *xfm.Runtime) OpResult {
		return resultToResponse(rt.Clean(context.Background(), path), "清理完成")
	})
}

// Info returns `xfm info` output for a site.
func (s *Server) Info(path string) OpResult {
	return s.withRuntime(func(rt *xfm.Runtime) OpResult {
		return resultToResponse(rt.Info(context.Background(), path), "")
	})
}

var createdFileRE = regexp.MustCompile(`已创建\s+([^\s]+\.md)`)

// NewContent adds a post, page or draft to a site and returns the created file
// relative to the site root, so the UI can open it in the editor immediately.
func (s *Server) NewContent(path, layout, title string) OpResult {
	return s.withRuntime(func(rt *xfm.Runtime) OpResult {
		result := resultToResponse(rt.New(context.Background(), path, layout, title), "内容已创建")
		if !result.OK {
			return result
		}
		clean := ansiRE.ReplaceAllString(result.Output, "")
		if m := createdFileRE.FindStringSubmatch(clean); len(m) > 1 {
			rel := filepath.ToSlash(m[1])
			if _, err := os.Stat(filepath.Join(path, filepath.FromSlash(rel))); err == nil {
				result.File = rel
			}
		}
		return result
	})
}

// StartDev launches a preview server and returns its URL. It waits until the
// server answers before handing the URL to the embedded preview frame, so the
// iframe never shows a blank "connection refused" page on first launch.
func (s *Server) StartDev(path, port string) OpResult {
	s.mu.Lock()
	if s.runtime == nil {
		errText := s.initErr
		s.mu.Unlock()
		return failed(errText)
	}
	if _, running := s.devs[path]; running {
		s.mu.Unlock()
		return failed("该站点的预览已在运行")
	}
	port = strings.TrimSpace(port)
	if port == "" {
		port = freePort(4173)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cmd, err := s.runtime.StartDev(ctx, path, port)
	if err != nil {
		cancel()
		s.mu.Unlock()
		return failed(err.Error())
	}
	dev := &devProc{Path: path, Port: port, URL: "http://127.0.0.1:" + port + "/", Started: time.Now(), cancel: cancel, cmd: cmd}
	cmd.Stdout = &dev.buf
	cmd.Stderr = &dev.buf
	if err := cmd.Start(); err != nil {
		cancel()
		s.mu.Unlock()
		return failed("启动预览失败: " + err.Error())
	}
	s.devs[path] = dev
	go func() {
		_ = cmd.Wait()
		s.mu.Lock()
		if s.devs[path] == dev {
			delete(s.devs, path)
		}
		s.mu.Unlock()
	}()
	s.mu.Unlock()

	message := "预览已启动"
	if !waitForPreview(context.Background(), port) {
		message = "预览已启动（服务仍在准备中，可稍后点刷新）"
	}
	return OpResult{OK: true, Message: message, URL: dev.URL}
}

// waitForPreview polls the dev server over loopback. A 503 ("building…") from
// the xfm dev server also counts as ready: the port is live and the iframe can
// be refreshed once the first build finishes.
func waitForPreview(ctx context.Context, port string) bool {
	client := &http.Client{Timeout: 900 * time.Millisecond}
	url := "http://127.0.0.1:" + port + "/"
	deadline := time.Now().Add(12 * time.Second)
	for time.Now().Before(deadline) {
		select {
		case <-ctx.Done():
			return false
		default:
		}
		resp, err := client.Get(url)
		if err == nil {
			_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
			_ = resp.Body.Close()
			return true
		}
		time.Sleep(200 * time.Millisecond)
	}
	return false
}

// StopDev stops the preview server for a site.
func (s *Server) StopDev(path string) OpResult {
	s.mu.Lock()
	dev, ok := s.devs[path]
	if ok {
		dev.cancel()
		if dev.cmd.Process != nil {
			_ = dev.cmd.Process.Kill()
		}
		delete(s.devs, path)
	}
	s.mu.Unlock()
	if !ok {
		return failed("该站点没有运行中的预览")
	}
	return OpResult{OK: true, Message: "预览已停止"}
}

// Open reveals a directory in the system file manager.
func (s *Server) Open(path string) OpResult {
	if info, err := os.Stat(path); err != nil || !info.IsDir() {
		return failed("目录不存在")
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer.exe", path)
	case "darwin":
		cmd = exec.Command("open", path)
	default:
		cmd = exec.Command("xdg-open", path)
	}
	xfm.HideWindow(cmd)
	if err := cmd.Start(); err != nil {
		return failed("打开目录失败: " + err.Error())
	}
	return OpResult{OK: true, Message: "已打开目录"}
}

// OfficialSite is the xfmpress website opened by the title bar shortcut.
const OfficialSite = "https://xfm.loc.cc"

// AllowedURL reports whether url may be handed to the system browser.
// Only local previews and the official site are accepted, so the UI cannot be
// tricked into launching arbitrary external addresses.
func AllowedURL(url string) bool {
	if strings.HasPrefix(url, "http://127.0.0.1:") || strings.HasPrefix(url, "http://localhost:") {
		return true
	}
	return url == OfficialSite || strings.HasPrefix(url, OfficialSite+"/")
}

// OpenURL opens a preview link (or the official site) in the system browser.
func (s *Server) OpenURL(url string) OpResult {
	if !AllowedURL(url) {
		return failed("只允许打开本地预览地址或官方网站")
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		return failed("打开链接失败: " + err.Error())
	}
	if strings.HasPrefix(url, OfficialSite) {
		return OpResult{OK: true, Message: "已在浏览器打开官方网站"}
	}
	return OpResult{OK: true, Message: "已在浏览器打开预览"}
}

func resultToResponse(result xfm.Result, okMessage string) OpResult {
	response := OpResult{Output: result.Output}
	if result.OK() {
		response.OK, response.Message = true, okMessage
		return response
	}
	if result.Err != nil {
		response.Error = result.Err.Error()
	} else {
		response.Error = "命令退出码 " + strconv.Itoa(result.ExitCode)
	}
	return response
}

// Shutdown stops every preview server started by this app.
func (s *Server) Shutdown() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for path, dev := range s.devs {
		dev.cancel()
		if dev.cmd.Process != nil {
			_ = dev.cmd.Process.Kill()
		}
		delete(s.devs, path)
	}
}

func freePort(start int) string {
	for port := start; port < start+20; port++ {
		listener, err := net.Listen("tcp", "127.0.0.1:"+strconv.Itoa(port))
		if err == nil {
			_ = listener.Close()
			return strconv.Itoa(port)
		}
	}
	return strconv.Itoa(start)
}

// ---- Optional localhost HTTP mode (handy for debugging the web UI in a browser) ----

// Handler exposes the same operations over HTTP.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, s.GetState()) })
	mux.HandleFunc("POST /api/settings", func(w http.ResponseWriter, r *http.Request) {
		var body Settings
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.ApplySettings(body.Workspace, body.CliHint))
	})
	mux.HandleFunc("POST /api/refresh", func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, s.GetState()) })
	mux.HandleFunc("POST /api/create", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Name     string `json:"name"`
			Template string `json:"template"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.Create(body.Name, body.Template))
	})
	mux.HandleFunc("POST /api/build", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path  string `json:"path"`
			Flags string `json:"flags"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.Build(body.Path, body.Flags))
	})
	mux.HandleFunc("POST /api/clean", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.Clean(body.Path))
	})
	mux.HandleFunc("POST /api/info", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.Info(body.Path))
	})
	mux.HandleFunc("POST /api/new", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path   string `json:"path"`
			Layout string `json:"layout"`
			Title  string `json:"title"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.NewContent(body.Path, body.Layout, body.Title))
	})
	mux.HandleFunc("POST /api/dev", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
			Port string `json:"port"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.StartDev(body.Path, body.Port))
	})
	mux.HandleFunc("POST /api/stop", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.StopDev(body.Path))
	})
	mux.HandleFunc("POST /api/open", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.Open(body.Path))
	})
	mux.HandleFunc("POST /api/openurl", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			URL string `json:"url"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.OpenURL(body.URL))
	})
	mux.HandleFunc("POST /api/site/detail", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, SiteDetail{Error: "请求格式错误: " + err.Error()})
			return
		}
		writeJSON(w, s.GetSiteDetail(body.Path))
	})
	mux.HandleFunc("POST /api/site/config", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path    string `json:"path"`
			Content string `json:"content"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.SaveSiteConfig(body.Path, body.Content))
	})
	mux.HandleFunc("POST /api/site/fields", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path   string            `json:"path"`
			Fields map[string]string `json:"fields"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		raw, _ := json.Marshal(body.Fields)
		writeJSON(w, s.SaveSiteFields(body.Path, string(raw)))
	})
	mux.HandleFunc("POST /api/site/install", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
			Kind string `json:"kind"`
			Name string `json:"name"`
			Dev  bool   `json:"dev"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.InstallPackage(body.Path, body.Kind, body.Name, body.Dev))
	})
	mux.HandleFunc("POST /api/site/uninstall", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
			Name string `json:"name"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.UninstallPackage(body.Path, body.Name))
	})
	mux.HandleFunc("POST /api/content/read", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
			Rel  string `json:"rel"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, FileResult{Error: "请求格式错误: " + err.Error()})
			return
		}
		writeJSON(w, s.ReadContent(body.Path, body.Rel))
	})
	mux.HandleFunc("POST /api/content/write", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path    string `json:"path"`
			Rel     string `json:"rel"`
			Content string `json:"content"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.WriteContent(body.Path, body.Rel, body.Content))
	})
	mux.HandleFunc("POST /api/content/delete", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
			Rel  string `json:"rel"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		writeJSON(w, s.DeleteContent(body.Path, body.Rel))
	})
	mux.HandleFunc("POST /api/site/deploy", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path   string         `json:"path"`
			Deploy DeploySettings `json:"deploy"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		raw, _ := json.Marshal(body.Deploy)
		writeJSON(w, s.SaveDeploySettings(body.Path, string(raw)))
	})
	mux.HandleFunc("POST /api/deploy", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path    string        `json:"path"`
			Options DeployOptions `json:"options"`
		}
		if err := decode(r, &body); err != nil {
			writeJSON(w, failed("请求格式错误: "+err.Error()))
			return
		}
		raw, _ := json.Marshal(body.Options)
		writeJSON(w, s.DeploySite(body.Path, string(raw)))
	})
	mux.HandleFunc("POST /api/env/repair", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, s.RepairEnv())
	})
	mux.Handle("/", ui.Handler())
	return mux
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(value)
}

func decode(r *http.Request, target any) error {
	return json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(target)
}
