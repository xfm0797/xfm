package app

import (
	"context"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

func TestDiscoverRecursiveAndPruned(t *testing.T) {
	root := t.TempDir()
	makeSite(t, root, "xfm.config.mjs", "Workspace Root", "default")
	makeSite(t, filepath.Join(root, "clients", "acme"), "xfm.config.mjs", "Acme", "nav")
	// Nested demo site and generated trees must not become extra projects.
	makeSite(t, filepath.Join(root, "clients", "acme", "examples", "demo"), "xfm.config.mjs", "Demo", "docs")
	makeSite(t, filepath.Join(root, "node_modules", "pkg"), "xfm.config.mjs", "Dep", "docs")
	makeSite(t, filepath.Join(root, "dist", "old"), "xfm.config.mjs", "Output", "docs")

	sites, stats, err := DiscoverWithRuntime(root, nil)
	if err != nil {
		t.Fatal(err)
	}
	// A workspace root that is itself a site owns its whole subtree.
	if len(sites) != 1 || sites[0].Title != "Workspace Root" {
		t.Fatalf("unexpected sites: %#v", sites)
	}
	if stats.Dirs != 1 {
		t.Fatalf("site root should be pruned, got dirs=%d", stats.Dirs)
	}
}

func TestDiscoverNestedSites(t *testing.T) {
	root := t.TempDir()
	makeSite(t, filepath.Join(root, "clients", "acme"), "xfm.config.mjs", "Acme", "nav")
	makeSite(t, filepath.Join(root, "clients", "beta"), "xfm.config.cjs", "Beta", "docs")
	makeSite(t, filepath.Join(root, "node_modules", "pkg"), "xfm.config.mjs", "Dep", "docs")
	sites, _, err := DiscoverWithRuntime(root, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(sites) != 2 {
		t.Fatalf("expected 2 nested sites, got %d: %#v", len(sites), sites)
	}
	if sites[0].Title != "Acme" || sites[1].Title != "Beta" {
		t.Fatalf("unexpected order/titles: %#v", sites)
	}
}

func TestDiscoverDepthLimit(t *testing.T) {
	root := t.TempDir()
	deep := root
	for i := 0; i <= maxSiteScanDepth+1; i++ {
		deep = filepath.Join(deep, "level"+strconv.Itoa(i))
	}
	makeSite(t, deep, "xfm.config.mjs", "Too Deep", "default")
	sites, stats, err := DiscoverWithRuntime(root, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(sites) != 0 {
		t.Fatalf("site beyond depth limit should be skipped: %#v", sites)
	}
	if !stats.Truncated {
		t.Fatal("traversal should report truncation at the depth limit")
	}
}

func TestContentScanSkipsGeneratedDirs(t *testing.T) {
	root := t.TempDir()
	content := filepath.Join(root, "content")
	for _, rel := range []string{
		"posts", "node_modules", "dist", ".hidden", ".xfm",
	} {
		if err := os.MkdirAll(filepath.Join(content, rel), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for _, rel := range []string{
		"posts/one.md", "node_modules/skip.md", "dist/skip.md", ".hidden/skip.md", ".xfm/skip.md",
	} {
		if err := os.WriteFile(filepath.Join(content, filepath.FromSlash(rel)), []byte("---\ntitle: X\n---\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if got := countMarkdown(content); got != 1 {
		t.Fatalf("countMarkdown = %d, want 1", got)
	}
	files := listContent(root, "content")
	if len(files) != 1 || files[0].Rel != "content/posts/one.md" {
		t.Fatalf("unexpected files: %#v", files)
	}
}

func TestWalkTreeDoesNotFollowSymlinks(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "xfm.config.mjs"), []byte("export default {};"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(root, "linked")); err != nil {
		t.Skipf("symlinks unavailable: %v", err)
	}
	stats := walkTree(root, walkLimits{MaxDepth: 4, MaxNodes: 100}, walkVisitor{})
	if stats.Dirs != 1 {
		t.Fatalf("symlinked directory was followed: %#v", stats)
	}
}

func TestWaitForPreview(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable) // the dev server's "building…" reply
	})}
	go func() { _ = srv.Serve(listener) }()
	defer srv.Close()
	port := strconv.Itoa(listener.Addr().(*net.TCPAddr).Port)
	if !waitForPreview(context.Background(), port) {
		t.Fatal("waitForPreview should treat a live port as ready")
	}
}
