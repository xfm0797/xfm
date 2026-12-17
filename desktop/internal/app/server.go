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
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/ui"
	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

type Settings struct {
	Workspace string `json:"workspace"`
	CliHint   string `json:"cliHint"`
}

type apiResponse struct {
	OK      bool   `json:"ok"`
	Message string `json:"message,omitempty"`
	Output  string `json:"output,omitempty"`
	Error   string `json:"error,omitempty"`
	URL     string `json:"url,omitempty"`
}

type devProc struct {
	Path    string    `json:"path"`
	Port    string    `json:"port"`
	URL     string    `json:"url"`
	Started time.Time `json:"started"`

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

// Server owns settings, the CLI runtime and running dev servers.
type Server struct {
	mu           sync.Mutex
	settings     Settings
	runtime      *xfm.Runtime
	launcher     string
	version      string
	initErr      string
	devs         map[string]*devProc
	settingsPath string
}

// NewServer loads persisted settings and resolves the CLI.
func NewServer() *Server {
	s := &Server{
		devs: map[string]*devProc{},
	}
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
	return s
}

func (s *Server) reconfigure() {
	launcher, err := xfm.Resolve(s.settings.CliHint, s.settings.Workspace)
	if err != nil {
		s.initErr = err.Error()
		s.runtime = nil
		s.launcher = ""
		s.version = ""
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

type stateResponse struct {
	Settings Settings  `json:"settings"`
	Sites    []Site    `json:"sites"`
	Version  string    `json:"version"`
	Launcher string    `json:"launcher"`
	Devs     []DevInfo `json:"devs"`
	Error    string    `json:"error"`
}

func (s *Server) state() stateResponse {
	s.mu.Lock()
	defer s.mu.Unlock()
	sites, err := Discover(s.settings.Workspace)
	st := stateResponse{
		Settings: s.settings,
		Sites:    sites,
		Version:  s.version,
		Launcher: s.launcher,
		Error:    s.initErr,
		Devs:     []DevInfo{},
	}
	if err != nil && st.Error == "" {
		st.Error = err.Error()
	}
	for _, dev := range s.devs {
		st.Devs = append(st.Devs, dev.snapshot())
	}
	return st
}

// Handler returns the HTTP handler for both the UI and the JSON API.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/state", s.handleState)
	mux.HandleFunc("POST /api/settings", s.handleSettings)
	mux.HandleFunc("POST /api/refresh", s.handleRefresh)
	mux.HandleFunc("POST /api/create", s.handleCreate)
	mux.HandleFunc("POST /api/build", s.handleBuild)
	mux.HandleFunc("POST /api/clean", s.handleClean)
	mux.HandleFunc("POST /api/info", s.handleInfo)
	mux.HandleFunc("POST /api/new", s.handleNew)
	mux.HandleFunc("POST /api/dev", s.handleDevStart)
	mux.HandleFunc("POST /api/stop", s.handleDevStop)
	mux.HandleFunc("POST /api/open", s.handleOpen)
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

func (s *Server) handleState(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, s.state())
}

func (s *Server) handleRefresh(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, s.state())
}

func (s *Server) handleSettings(w http.ResponseWriter, r *http.Request) {
	var body Settings
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	s.mu.Lock()
	s.settings = Settings{
		Workspace: strings.TrimSpace(body.Workspace),
		CliHint:   strings.TrimSpace(body.CliHint),
	}
	if s.settings.Workspace == "" {
		if cwd, err := os.Getwd(); err == nil {
			s.settings.Workspace = filepath.ToSlash(cwd)
		}
	}
	s.reconfigure()
	s.saveSettings()
	s.mu.Unlock()
	writeJSON(w, apiResponse{OK: true, Message: "设置已保存", Output: s.state().Launcher})
}

func (s *Server) withRuntime(w http.ResponseWriter, fn func(*xfm.Runtime) apiResponse) {
	s.mu.Lock()
	runtimeRef := s.runtime
	errText := s.initErr
	s.mu.Unlock()
	if runtimeRef == nil {
		writeJSON(w, apiResponse{Error: errText})
		return
	}
	writeJSON(w, fn(runtimeRef))
}

func (s *Server) handleCreate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name     string `json:"name"`
		Template string `json:"template"`
	}
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" || strings.ContainsAny(name, `/\`) || name == "." || name == ".." {
		writeJSON(w, apiResponse{Error: "站点名不合法"})
		return
	}
	s.mu.Lock()
	workspace := s.settings.Workspace
	s.mu.Unlock()
	s.withRuntime(w, func(rt *xfm.Runtime) apiResponse {
		result := rt.Create(context.Background(), workspace, name, body.Template)
		return resultToResponse(result, "站点已创建")
	})
}

func (s *Server) handleBuild(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path  string `json:"path"`
		Flags string `json:"flags"`
	}
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	flags := []string{}
	if strings.TrimSpace(body.Flags) != "" {
		flags = strings.Fields(body.Flags)
	}
	s.withRuntime(w, func(rt *xfm.Runtime) apiResponse {
		result := rt.Build(context.Background(), body.Path, flags...)
		return resultToResponse(result, "构建完成")
	})
}

func (s *Server) handleClean(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
	}
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	s.withRuntime(w, func(rt *xfm.Runtime) apiResponse {
		result := rt.Clean(context.Background(), body.Path)
		return resultToResponse(result, "清理完成")
	})
}

func (s *Server) handleInfo(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
	}
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	s.withRuntime(w, func(rt *xfm.Runtime) apiResponse {
		result := rt.Info(context.Background(), body.Path)
		return resultToResponse(result, "")
	})
}

func (s *Server) handleNew(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path   string `json:"path"`
		Layout string `json:"layout"`
		Title  string `json:"title"`
	}
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	s.withRuntime(w, func(rt *xfm.Runtime) apiResponse {
		result := rt.New(context.Background(), body.Path, body.Layout, body.Title)
		return resultToResponse(result, "内容已创建")
	})
}

func (s *Server) handleDevStart(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
		Port string `json:"port"`
	}
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.runtime == nil {
		writeJSON(w, apiResponse{Error: s.initErr})
		return
	}
	if _, running := s.devs[body.Path]; running {
		writeJSON(w, apiResponse{Error: "该站点的预览已在运行"})
		return
	}
	port := strings.TrimSpace(body.Port)
	if port == "" {
		port = freePort(4173)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cmd, err := s.runtime.StartDev(ctx, body.Path, port)
	if err != nil {
		cancel()
		writeJSON(w, apiResponse{Error: err.Error()})
		return
	}
	dev := &devProc{Path: body.Path, Port: port, URL: "http://127.0.0.1:" + port + "/", Started: time.Now(), cancel: cancel, cmd: cmd}
	cmd.Stdout = &dev.buf
	cmd.Stderr = &dev.buf
	if err := cmd.Start(); err != nil {
		cancel()
		writeJSON(w, apiResponse{Error: "启动预览失败: " + err.Error()})
		return
	}
	s.devs[body.Path] = dev
	go func() {
		_ = cmd.Wait()
		s.mu.Lock()
		if s.devs[body.Path] == dev {
			delete(s.devs, body.Path)
		}
		s.mu.Unlock()
	}()
	writeJSON(w, apiResponse{OK: true, Message: "预览已启动", URL: dev.URL})
}

func (s *Server) handleDevStop(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
	}
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	s.mu.Lock()
	dev, ok := s.devs[body.Path]
	if ok {
		dev.cancel()
		if dev.cmd.Process != nil {
			_ = dev.cmd.Process.Kill()
		}
		delete(s.devs, body.Path)
	}
	s.mu.Unlock()
	if !ok {
		writeJSON(w, apiResponse{Error: "该站点没有运行中的预览"})
		return
	}
	writeJSON(w, apiResponse{OK: true, Message: "预览已停止"})
}

func (s *Server) handleOpen(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
	}
	if err := decode(r, &body); err != nil {
		writeJSON(w, apiResponse{Error: "请求格式错误: " + err.Error()})
		return
	}
	if info, err := os.Stat(body.Path); err != nil || !info.IsDir() {
		writeJSON(w, apiResponse{Error: "目录不存在"})
		return
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer.exe", body.Path)
	case "darwin":
		cmd = exec.Command("open", body.Path)
	default:
		cmd = exec.Command("xdg-open", body.Path)
	}
	xfm.HideWindow(cmd)
	if err := cmd.Start(); err != nil {
		writeJSON(w, apiResponse{Error: "打开目录失败: " + err.Error()})
		return
	}
	writeJSON(w, apiResponse{OK: true, Message: "已打开目录"})
}

func resultToResponse(result xfm.Result, okMessage string) apiResponse {
	response := apiResponse{Output: result.Output}
	if result.OK() {
		response.OK = true
		response.Message = okMessage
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
