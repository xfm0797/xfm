package app

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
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

var configFiles = []string{"xfm.config.mjs", "xfm.config.js", "xfm.config.cjs", "xfm.config.json"}

// HasConfig reports whether dir looks like an xfmpress site.
func HasConfig(dir string) bool {
	for _, name := range configFiles {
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
	return len(pkg.XFM) > 0
}

// Discover scans root itself and its immediate subdirectories for sites.
func Discover(root string) ([]Site, error) {
	sites := []Site{}
	if root == "" {
		return sites, nil
	}
	if info, err := os.Stat(root); err != nil || !info.IsDir() {
		return sites, nil
	}
	if site, ok := Inspect(root); ok {
		sites = append(sites, site)
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return sites, err
	}
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		name := entry.Name()
		if strings.HasPrefix(name, ".") || name == "node_modules" || name == "dist" {
			continue
		}
		if site, ok := Inspect(filepath.Join(root, name)); ok {
			sites = append(sites, site)
		}
	}
	return sites, nil
}

// Inspect builds a Site summary from a directory.
func Inspect(dir string) (Site, bool) {
	if !HasConfig(dir) {
		return Site{}, false
	}
	site := Site{
		Path:  filepath.ToSlash(dir),
		Name:  filepath.Base(dir),
		Title: filepath.Base(dir),
		Theme: "default",
	}
	for _, name := range configFiles {
		full := filepath.Join(dir, name)
		if raw, err := os.ReadFile(full); err == nil {
			site.Config = name
			site.Title, site.Theme = parseConfig(string(raw), site.Title, site.Theme)
			break
		}
	}
	if site.Config == "" {
		if raw, err := os.ReadFile(filepath.Join(dir, "package.json")); err == nil {
			site.Config = "package.json"
			var pkg struct {
				XFM map[string]any `json:"xfm"`
			}
			if json.Unmarshal(raw, &pkg) == nil {
				if title, ok := pkg.XFM["title"].(string); ok && title != "" {
					site.Title = title
				}
				if theme, ok := pkg.XFM["theme"].(string); ok && theme != "" {
					site.Theme = theme
				}
			}
		}
	}

	site.Posts = countMarkdown(filepath.Join(dir, "content"))
	if info, err := os.Stat(filepath.Join(dir, "dist", "index.html")); err == nil {
		site.HasDist = true
		site.LastBuild = info.ModTime().Format(time.RFC3339)
	}
	return site, true
}

var (
	titleRE = regexp.MustCompile(`(?m)\btitle\s*:\s*['"]([^'"]+)['"]`)
	themeRE = regexp.MustCompile(`(?m)\btheme\s*:\s*['"]([^'"]+)['"]`)
)

func parseConfig(src, fallbackTitle, fallbackTheme string) (string, string) {
	title, theme := fallbackTitle, fallbackTheme
	if m := titleRE.FindStringSubmatch(src); len(m) > 1 && m[1] != "" {
		title = m[1]
	}
	if m := themeRE.FindStringSubmatch(src); len(m) > 1 && m[1] != "" {
		theme = m[1]
	}
	return title, theme
}

func countMarkdown(root string) int {
	count := 0
	filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if !d.IsDir() && strings.EqualFold(filepath.Ext(path), ".md") {
			count++
		}
		return nil
	})
	return count
}
