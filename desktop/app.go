package main

import (
	"context"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"github.com/xfm0797/xfm/desktop/internal/app"
)

// App exposes the workbench operations to the Wails frontend.
type App struct {
	ctx context.Context
	srv *app.Server
}

// NewApp creates the bound application object.
func NewApp() *App {
	return &App{srv: app.NewServer()}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

func (a *App) shutdown(_ context.Context) {
	a.srv.Shutdown()
}

// GetState returns settings, discovered sites, CLI version and running previews.
func (a *App) GetState() app.StateResponse {
	return a.srv.GetState()
}

// SaveSettings updates the workspace and CLI hint.
func (a *App) SaveSettings(workspace, cliHint string) app.OpResult {
	return a.srv.ApplySettings(workspace, cliHint)
}

// CreateSite scaffolds a site in the workspace.
func (a *App) CreateSite(name, template string) app.OpResult {
	return a.srv.Create(name, template)
}

// BuildSite builds a site.
func (a *App) BuildSite(path, flags string) app.OpResult {
	return a.srv.Build(path, flags)
}

// CleanSite removes a site's output directory.
func (a *App) CleanSite(path string) app.OpResult {
	return a.srv.Clean(path)
}

// GetInfo returns `xfm info` output.
func (a *App) GetInfo(path string) app.OpResult {
	return a.srv.Info(path)
}

// NewContent adds a post, page or draft.
func (a *App) NewContent(path, layout, title string) app.OpResult {
	return a.srv.NewContent(path, layout, title)
}

// StartDev starts a preview server and returns its URL.
func (a *App) StartDev(path, port string) app.OpResult {
	return a.srv.StartDev(path, port)
}

// StopDev stops a site's preview server.
func (a *App) StopDev(path string) app.OpResult {
	return a.srv.StopDev(path)
}

// OpenFolder reveals a directory in the file manager.
func (a *App) OpenFolder(path string) app.OpResult {
	return a.srv.Open(path)
}

// OpenURL opens a local preview in the system browser.
func (a *App) OpenURL(url string) app.OpResult {
	if !strings.HasPrefix(url, "http://127.0.0.1:") && !strings.HasPrefix(url, "http://localhost:") {
		return app.OpResult{Error: "只允许打开本地预览地址"}
	}
	runtime.BrowserOpenURL(a.ctx, url)
	return app.OpResult{OK: true, Message: "已在浏览器打开预览"}
}
