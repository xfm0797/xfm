package app

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSiteFileRejectsTraversal(t *testing.T) {
	root := t.TempDir()
	for _, rel := range []string{"", "../x.md", "..", "content/../../x.md", "/etc/passwd", "C:\\x"} {
		if _, err := siteFile(root, rel); err == nil {
			t.Errorf("siteFile(%q) should reject traversal/absolute path", rel)
		}
	}
	full, err := siteFile(root, "content/posts/a.md")
	if err != nil {
		t.Fatalf("valid path rejected: %v", err)
	}
	if !strings.HasPrefix(full, root) {
		t.Fatalf("resolved path escaped root: %s", full)
	}
}

func TestParseFields(t *testing.T) {
	src := `export default {
  site: {
    title: 'XFM Notes',
    description: '关于静态站点',
    url: process.env.SITE_URL || '',
    base: process.env.SITE_BASE || '/',
  },
  theme: 'default',
};`
	fields, expressions := parseFields(src)
	if fields["title"] != "XFM Notes" || fields["theme"] != "default" {
		t.Fatalf("unexpected fields: %#v", fields)
	}
	if _, ok := fields["url"]; ok {
		t.Fatal("expression field should not be parsed as a plain value")
	}
	if strings.Join(expressions, ",") != "base,url" {
		t.Fatalf("unexpected expressions: %#v", expressions)
	}
}

func TestReplaceFields(t *testing.T) {
	src := `export default {
  site: { title: 'Old', url: process.env.SITE_URL || '' },
  theme: 'default',
};`
	out, changed, skipped := replaceFields(src, map[string]string{"title": "New", "theme": "butterfly", "author": "xfm"})
	if !strings.Contains(out, "title: 'New'") || !strings.Contains(out, "theme: 'butterfly'") {
		t.Fatalf("fields not replaced: %s", out)
	}
	if !strings.Contains(out, "url: process.env.SITE_URL || ''") {
		t.Fatal("expression field must stay untouched")
	}
	if strings.Join(changed, ",") != "theme,title" {
		t.Fatalf("unexpected changed: %#v", changed)
	}
	if strings.Join(skipped, ",") != "author" {
		t.Fatalf("unexpected skipped: %#v", skipped)
	}
	if !strings.Contains(src, "title: 'Old'") {
		t.Fatal("source string must not be mutated in place by the caller")
	}
}

func TestNormalizePackage(t *testing.T) {
	cases := []struct{ kind, name, want string }{
		{"theme", "butterfly", "xfmpress-theme-butterfly"},
		{"plugin", "rss", "xfm-plugin-rss"},
		{"theme", "xfmpress-theme-nav", "xfmpress-theme-nav"},
		{"plugin", "@scope/xfm-plugin-foo", "@scope/xfm-plugin-foo"},
	}
	for _, c := range cases {
		got, err := normalizePackage(c.kind, c.name)
		if err != nil || got != c.want {
			t.Errorf("normalizePackage(%q,%q) = %q, %v; want %q", c.kind, c.name, got, err, c.want)
		}
	}
	for _, bad := range []string{"../evil", "npm:foo", "a/b", "rm -rf", "@evil/pkg"} {
		if _, err := normalizePackage("theme", bad); err == nil {
			t.Errorf("normalizePackage should reject %q", bad)
		}
	}
}

func testSite(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	config := `export default {
  site: { title: 'Demo', url: process.env.SITE_URL || '' },
  theme: 'default',
};`
	if err := os.WriteFile(filepath.Join(root, "xfm.config.mjs"), []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	pkg := `{"dependencies":{"xfmpress-theme-butterfly":"0.4.25"},"devDependencies":{"xfm-plugin-rss":"0.4.3"}}`
	if err := os.WriteFile(filepath.Join(root, "package.json"), []byte(pkg), 0o600); err != nil {
		t.Fatal(err)
	}
	post := filepath.Join(root, "content", "posts")
	if err := os.MkdirAll(post, 0o755); err != nil {
		t.Fatal(err)
	}
	body := "---\ntitle: Hello\ntype: post\ndraft: false\n---\n\nWorld\n"
	if err := os.WriteFile(filepath.Join(post, "hello.md"), []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return root
}

func TestGetSiteDetailAndWrites(t *testing.T) {
	root := testSite(t)
	s := &Server{}
	detail := s.GetSiteDetail(root)
	if detail.Error != "" {
		t.Fatalf("GetSiteDetail: %s", detail.Error)
	}
	if detail.ConfigFile != "xfm.config.mjs" || detail.Fields["title"] != "Demo" {
		t.Fatalf("unexpected config: %s / %#v", detail.ConfigFile, detail.Fields)
	}
	if len(detail.Themes) != 1 || len(detail.Plugins) != 1 || len(detail.Files) != 1 {
		t.Fatalf("unexpected detail: %#v", detail)
	}
	if detail.Files[0].Title != "Hello" || detail.Files[0].Rel != "content/posts/hello.md" {
		t.Fatalf("unexpected file: %#v", detail.Files[0])
	}
	if got := s.ReadContent(root, "content/posts/hello.md"); !got.OK || !strings.Contains(got.Content, "World") {
		t.Fatalf("ReadContent: %#v", got)
	}
	if got := s.WriteContent(root, "content/posts/hello.md", "edited"); !got.OK {
		t.Fatalf("WriteContent: %#v", got)
	}
	if got := s.WriteContent(root, "../outside.md", "bad"); got.OK {
		t.Fatal("WriteContent must reject paths outside content/")
	}
	if got := s.SaveSiteFields(root, `{"title":"Renamed","theme":"butterfly"}`); !got.OK {
		t.Fatalf("SaveSiteFields: %#v", got)
	}
	updated := s.GetSiteDetail(root)
	if updated.Fields["title"] != "Renamed" || updated.Fields["theme"] != "butterfly" {
		t.Fatalf("fields not persisted: %#v", updated.Fields)
	}
	if !strings.Contains(updated.Config, "process.env.SITE_URL") {
		t.Fatal("expression field was damaged")
	}
	if got := s.SaveSiteConfig(root, updated.Config+"\n// edited\n"); !got.OK {
		t.Fatalf("SaveSiteConfig: %#v", got)
	}
	if got := s.GetSiteDetail(root); !strings.Contains(got.Config, "// edited") {
		t.Fatal("config text not persisted")
	}
}

func TestAllowedURL(t *testing.T) {
	allowed := []string{
		"http://127.0.0.1:4173/",
		"http://localhost:4173/",
		OfficialSite,
		OfficialSite + "/docs/",
	}
	for _, u := range allowed {
		if !AllowedURL(u) {
			t.Errorf("AllowedURL(%q) should be true", u)
		}
	}
	blocked := []string{
		"",
		"https://example.com/",
		OfficialSite + ".evil.com/",
		"http://localhost.evil.com:4173/",
		"file:///C:/windows/system32",
	}
	for _, u := range blocked {
		if AllowedURL(u) {
			t.Errorf("AllowedURL(%q) should be false", u)
		}
	}
	if got := (&Server{}).OpenURL("https://example.com/"); got.OK || got.Error == "" {
		t.Fatalf("OpenURL should reject external URL: %#v", got)
	}
}
