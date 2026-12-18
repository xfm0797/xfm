package app

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

func TestParseFieldsIgnoresCommentsAndNestedKeys(t *testing.T) {
	src := `export default {
  // title: 'Comment Title',
  site: {
    title: 'Real Title',
    description: 'Desc',
    /* url: 'https://ignored' */
    inquiry: { title: 'Nested Title' },
  },
  home: { title: 'Hero Title' },
  theme: 'docs',
};`
	fields, expressions := parseFields(src)
	if fields["title"] != "Real Title" || fields["theme"] != "docs" || fields["description"] != "Desc" {
		t.Fatalf("unexpected fields: %#v", fields)
	}
	if len(expressions) != 0 {
		t.Fatalf("unexpected expressions: %#v", expressions)
	}
}

func TestReplaceFieldsOnlyTouchesTopLevelSite(t *testing.T) {
	src := `export default {
  // title: 'Comment Title',
  site: {
    title: 'Old',
    inquiry: { title: 'Nested Title' },
  },
  theme: 'default',
};`
	out, changed, skipped := replaceFields(src, map[string]string{"title": "New", "theme": "nav"})
	if !strings.Contains(out, "// title: 'Comment Title'") || !strings.Contains(out, "inquiry: { title: 'Nested Title' }") {
		t.Fatalf("comment or nested key was modified: %s", out)
	}
	if !strings.Contains(out, "title: 'New'") || !strings.Contains(out, "theme: 'nav'") {
		t.Fatalf("top-level fields not replaced: %s", out)
	}
	if strings.Join(changed, ",") != "theme,title" || len(skipped) != 0 {
		t.Fatalf("changed=%v skipped=%v", changed, skipped)
	}
}

func TestContentDirFromConfig(t *testing.T) {
	if got := contentDirOf(`export default { contentDir: 'source', site: { title: 'X' } };`); got != "source" {
		t.Fatalf("contentDirOf = %q", got)
	}
	if got := safeContentDir("../outside"); got != "content" {
		t.Fatalf("unsafe contentDir should fall back, got %q", got)
	}
}

func TestLegacyConfigJSRecognized(t *testing.T) {
	root := t.TempDir()
	makeSite(t, root, "config.js", "Legacy", "butterfly")
	site, ok := Inspect(root)
	if !ok || site.Config != "config.js" || site.Title != "Legacy" || site.Theme != "butterfly" {
		t.Fatalf("legacy config.js not handled: %#v %v", site, ok)
	}
}

// TestEngineConfigSnapshot verifies the primary (engine-evaluated) config path
// against the real CLI in this repository. It skips when Node is unavailable.
func TestEngineConfigSnapshot(t *testing.T) {
	node, err := xfm.FindNode()
	if err != nil {
		t.Skip("Node.js unavailable")
	}
	cli := filepath.Join("..", "..", "..", "bin", "xfm.js")
	if abs, err := filepath.Abs(cli); err == nil {
		if _, err := os.Stat(abs); err != nil {
			t.Skipf("CLI entry not found: %s", abs)
		} else {
			cli = abs
		}
	}
	rt := &xfm.Runtime{Launcher: xfm.Launcher{Exe: node, Prefix: []string{cli}}}
	root := t.TempDir()
	config := `export default {
  site: { title: 'Engine Site', url: process.env.SITE_URL || '', lang: 'zh-CN' },
  theme: 'nav',
  contentDir: 'content',
  deploy: { type: 'local', dest: '../deploy', keep: true },
};`
	if err := os.WriteFile(filepath.Join(root, "xfm.config.mjs"), []byte(config), 0o644); err != nil {
		t.Fatal(err)
	}
	snap := loadConfigSnapshot(root, rt)
	if snap.Origin != "engine" {
		t.Fatalf("engine evaluation was not used: %#v", snap)
	}
	if snap.Fields["title"] != "Engine Site" || snap.Fields["theme"] != "nav" || snap.Fields["lang"] != "zh-CN" {
		t.Fatalf("unexpected fields: %#v", snap.Fields)
	}
	if !contains(snap.Expressions, "url") {
		t.Fatalf("expression field not reported: %#v", snap.Expressions)
	}
	if snap.ContentDir != "content" || snap.Deploy.Type != "local" || !snap.Deploy.Keep || snap.Deploy.Dest != "../deploy" {
		t.Fatalf("unexpected contentDir/deploy: %q / %#v", snap.ContentDir, snap.Deploy)
	}
	// Cache hit must return the same snapshot without re-evaluating the module.
	if again := loadConfigSnapshot(root, rt); again.Origin != "engine" || again.Fields["title"] != "Engine Site" {
		t.Fatalf("cached snapshot mismatch: %#v", again)
	}
	// A write invalidates the cache so the UI immediately sees the new value.
	s := &Server{}
	if got := s.SaveSiteFields(root, `{"title":"Renamed"}`); !got.OK {
		t.Fatalf("SaveSiteFields: %#v", got)
	}
	updated := loadConfigSnapshot(root, rt)
	if updated.Fields["title"] != "Renamed" {
		t.Fatalf("cache not invalidated after write: %#v", updated.Fields)
	}
	if !contains(updated.Expressions, "url") {
		t.Fatalf("expression field lost: %#v / %#v", updated.Fields, updated.Expressions)
	}
}
