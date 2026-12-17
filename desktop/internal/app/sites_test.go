package app

import (
	"os"
	"path/filepath"
	"testing"
)

func makeSite(t *testing.T, dir, config, title, theme string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(dir, "content", "posts"), 0o755); err != nil {
		t.Fatal(err)
	}
	body := "export default {\n  site: { title: '" + title + "' },\n  theme: '" + theme + "',\n};\n"
	if err := os.WriteFile(filepath.Join(dir, config), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "content", "posts", "one.md"), []byte("---\ntitle: One\n---\n"), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestInspect(t *testing.T) {
	dir := t.TempDir()
	makeSite(t, dir, "xfm.config.mjs", "测试站点", "nav")
	site, ok := Inspect(dir)
	if !ok {
		t.Fatal("Inspect did not recognize the site")
	}
	if site.Title != "测试站点" || site.Theme != "nav" {
		t.Fatalf("site = %#v", site)
	}
	if site.Posts != 1 || site.Config != "xfm.config.mjs" {
		t.Fatalf("posts/config = %d/%s", site.Posts, site.Config)
	}
	if site.HasDist {
		t.Fatal("fresh site must not be marked as built")
	}
}

func TestDiscoverScansSubdirectories(t *testing.T) {
	root := t.TempDir()
	makeSite(t, filepath.Join(root, "alpha"), "xfm.config.mjs", "Alpha", "default")
	makeSite(t, filepath.Join(root, "beta"), "xfm.config.js", "Beta", "docs")
	if err := os.Mkdir(filepath.Join(root, "node_modules"), 0o755); err != nil {
		t.Fatal(err)
	}
	sites, err := Discover(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(sites) != 2 {
		t.Fatalf("expected 2 sites, got %d: %#v", len(sites), sites)
	}
	titles := map[string]bool{}
	for _, site := range sites {
		titles[site.Title] = true
	}
	if !titles["Alpha"] || !titles["Beta"] {
		t.Fatalf("unexpected titles: %#v", titles)
	}
}

func TestPackageJSONXFMField(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "package.json"),
		[]byte(`{"name":"s","xfm":{"title":"Pkg Site","theme":"butterfly"}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	site, ok := Inspect(dir)
	if !ok {
		t.Fatal("package.json xfm field not detected")
	}
	if site.Title != "Pkg Site" || site.Theme != "butterfly" {
		t.Fatalf("site = %#v", site)
	}
}
