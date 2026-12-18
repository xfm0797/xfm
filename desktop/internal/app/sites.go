package app

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

// Site is the UI-facing summary of an xfmpress project.
type Site struct {
	Path      string `json:"path"`
	Name      string `json:"name"`
	Title     string `json:"title"`
	Theme     string `json:"theme"`
	Config    string `json:"config"`
	Posts     int    `json:"posts"`
	HasDist   bool   `json:"hasDist"`
	LastBuild string `json:"lastBuild"`
}

// Keep this list identical to lib/engine/config.js CONFIG_FILES, including the
// legacy config.js: the desktop must recognize exactly the sites the CLI does.
var configFiles = []string{"xfm.config.mjs", "xfm.config.js", "xfm.config.cjs", "xfm.config.json", "config.js", "package.json"}

// HasConfig reports whether dir looks like an xfmpress site.
func HasConfig(dir string) bool {
	for _, name := range configFiles {
		if name == "package.json" {
			continue // handled below (needs the "xfm" field, not just the file)
		}
		if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
			return true
		}
	}
	var pkg struct {
		XFM json.RawMessage `json:"xfm"`
	}
	raw, err := os.ReadFile(filepath.Join(dir, "package.json"))
	if err != nil || json.Unmarshal(raw, &pkg) != nil {
		return false
	}
	return len(pkg.XFM) > 0 && string(pkg.XFM) != "null"
}

// Discover scans root and its subdirectories (bounded) for sites.
func Discover(root string) ([]Site, error) {
	sites, _, err := DiscoverWithRuntime(root, nil)
	return sites, err
}

// DiscoverWithRuntime is Discover with engine-backed config loading. When rt is
// nil every config is read with the JS-aware text scanner instead.
func DiscoverWithRuntime(root string, rt *xfm.Runtime) ([]Site, scanStats, error) {
	sites := []Site{}
	var stats scanStats
	if root == "" {
		return sites, stats, nil
	}
	if info, err := os.Stat(root); err != nil || !info.IsDir() {
		return sites, stats, nil
	}
	if _, err := os.ReadDir(root); err != nil {
		return sites, stats, err
	}
	seen := map[string]bool{}
	stats = walkTree(root, walkLimits{MaxDepth: maxSiteScanDepth, MaxNodes: maxScanNodes}, walkVisitor{
		Dir: func(dir string, _ int) bool {
			key := strings.ToLower(filepath.Clean(dir))
			if seen[key] {
				return false
			}
			seen[key] = true
			if !HasConfig(dir) {
				return true
			}
			if site, ok := InspectWith(dir, loadConfigSnapshot(dir, rt)); ok {
				sites = append(sites, site)
			}
			// A site owns its subtree (examples/, node_modules/, dist/ …):
			// don't report nested demo sites as workspace projects.
			return false
		},
	})
	sort.Slice(sites, func(i, j int) bool { return sites[i].Path < sites[j].Path })
	return sites, stats, nil
}

// Inspect builds a Site summary from a directory using text-based config parsing.
func Inspect(dir string) (Site, bool) {
	return InspectWith(dir, loadConfigSnapshot(dir, nil))
}

// InspectWith reuses an already resolved config snapshot (Discover avoids
// evaluating the same config twice).
func InspectWith(dir string, snap configSnapshot) (Site, bool) {
	if !HasConfig(dir) {
		return Site{}, false
	}
	site := Site{
		Path:  filepath.ToSlash(dir),
		Name:  filepath.Base(dir),
		Title: filepath.Base(dir),
		Theme: "default",
	}
	site.Config = snap.ConfigFile
	if title := snap.Fields["title"]; title != "" {
		site.Title = title
	}
	if theme := snap.Fields["theme"]; theme != "" {
		site.Theme = theme
	}
	site.Posts = countMarkdown(filepath.Join(dir, filepath.FromSlash(snap.ContentDir)))
	if info, err := os.Stat(filepath.Join(dir, "dist", "index.html")); err == nil {
		site.HasDist = true
		site.LastBuild = info.ModTime().Format(time.RFC3339)
	}
	return site, true
}

func countMarkdown(root string) int {
	count := 0
	walkTree(root, walkLimits{MaxDepth: maxFileScanDepth, MaxNodes: maxScanNodes}, walkVisitor{
		File: func(full string, _ os.DirEntry, _ int) {
			if strings.EqualFold(filepath.Ext(full), ".md") {
				count++
			}
		},
	})
	return count
}
