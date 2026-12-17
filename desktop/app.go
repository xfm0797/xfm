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

// GetSiteDetail loads config, content files and installed packages for a site.
func (a *App) GetSiteDetail(path string) app.SiteDetail {
	return a.srv.GetSiteDetail(path)
}

// SaveSiteConfig writes the site's config file verbatim.
func (a *App) SaveSiteConfig(path, content string) app.OpResult {
	return a.srv.SaveSiteConfig(path, content)
}

// SaveSiteFields updates the common site settings without reformatting the config.
func (a *App) SaveSiteFields(path, fieldsJSON string) app.OpResult {
	return a.srv.SaveSiteFields(path, fieldsJSON)
}

// InstallPackage installs a theme/plugin npm package into a site.
func (a *App) InstallPackage(path, kind, name string, dev bool) app.OpResult {
	return a.srv.InstallPackage(path, kind, name, dev)
}

// UninstallPackage removes an installed theme/plugin from a site.
func (a *App) UninstallPackage(path, name string) app.OpResult {
	return a.srv.UninstallPackage(path, name)
}

// ReadContent loads a Markdown file into the editor.
func (a *App) ReadContent(path, rel string) app.FileResult {
	return a.srv.ReadContent(path, rel)
}

// WriteContent saves a Markdown file from the editor.
func (a *App) WriteContent(path, rel, content string) app.OpResult {
	return a.srv.WriteContent(path, rel, content)
}

// DeleteContent removes a post or page from the site's content directory.
func (a *App) DeleteContent(path, rel string) app.OpResult {
	return a.srv.DeleteContent(path, rel)
}

// SaveDeploySettings writes the deploy block of the site config.
func (a *App) SaveDeploySettings(path, settingsJSON string) app.OpResult {
	return a.srv.SaveDeploySettings(path, settingsJSON)
}

// DeploySite runs `xfm deploy` with the deploy settings saved for the site.
func (a *App) DeploySite(path, optionsJSON string) app.OpResult {
	return a.srv.DeploySite(path, optionsJSON)
}

// RepairEnv re-runs the startup Node.js / xfmpress toolchain check.
func (a *App) RepairEnv() app.OpResult {
	return a.srv.RepairEnv()
}

// WindowMinimise / WindowToggleMaximise / Quit back the frameless title bar.
func (a *App) WindowMinimise() {
	runtime.WindowMinimise(a.ctx)
}

func (a *App) WindowToggleMaximise() {
	runtime.WindowToggleMaximise(a.ctx)
}

func (a *App) Quit() {
	runtime.Quit(a.ctx)
}

// OpenURL opens a local preview or the official site in the system browser.
func (a *App) OpenURL(url string) app.OpResult {
	if !app.AllowedURL(url) {
		return app.OpResult{Error: "只允许打开本地预览地址或官方网站"}
	}
	runtime.BrowserOpenURL(a.ctx, url)
	if strings.HasPrefix(url, app.OfficialSite) {
		return app.OpResult{OK: true, Message: "已在浏览器打开官方网站"}
	}
	return app.OpResult{OK: true, Message: "已在浏览器打开预览"}
}
