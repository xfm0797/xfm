package app

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseDeployJSAndJSON(t *testing.T) {
	js := `export default {
  site: { title: 'Demo' },
  deploy: {
    type: 'git',
    repo: 'git@github.com:user/repo.git',
    branch: 'gh-pages',
    message: 'publish site',
  },
};`
	d := parseDeploy(js)
	if d.Type != "git" || d.Repo != "git@github.com:user/repo.git" || d.Branch != "gh-pages" || d.Message != "publish site" {
		t.Fatalf("parsed git deploy = %#v", d)
	}
	if got := d.Summary(); got != "git → git@github.com:user/repo.git#gh-pages" {
		t.Fatalf("Summary() = %q", got)
	}

	jsonCfg := "{\n  \"site\": { \"title\": \"Demo\" },\n  \"deploy\": { \"type\": \"local\", \"dest\": \"/var/www/site\", \"keep\": true }\n}"
	j := parseDeploy(jsonCfg)
	if j.Type != "local" || j.Dest != "/var/www/site" || !j.Keep {
		t.Fatalf("parsed json deploy = %#v", j)
	}

	if none := parseDeploy("export default { theme: 'nav' };"); none.Type != "" {
		t.Fatalf("unconfigured deploy should have empty type: %#v", none)
	}
	if unknown := parseDeploy("export default { deploy: { type: 'ftp' } };"); unknown.Type != "" {
		t.Fatalf("unknown deploy type should be ignored: %#v", unknown)
	}
}

func TestApplyDeployInsertReplaceRemove(t *testing.T) {
	base := "export default {\n  site: { title: 'Demo' },\n  theme: 'nav',\n};\n"

	inserted, err := applyDeploy(base, DeploySettings{Type: "git", Repo: "git@x:r.git", Branch: "gh-pages"})
	if err != nil {
		t.Fatalf("insert: %v", err)
	}
	if !strings.Contains(inserted, "  deploy: { type: 'git', repo: 'git@x:r.git', branch: 'gh-pages' },\n};\n") {
		t.Fatalf("unexpected insert:\n%s", inserted)
	}
	if !strings.HasPrefix(inserted, "export default {\n  site: { title: 'Demo' },\n  theme: 'nav',\n") {
		t.Fatalf("existing content damaged:\n%s", inserted)
	}

	replaced, err := applyDeploy(inserted, DeploySettings{Type: "local", Dest: "../deploy", Keep: true})
	if err != nil {
		t.Fatalf("replace: %v", err)
	}
	if strings.Contains(replaced, "git@x") || strings.Count(replaced, "deploy:") != 1 {
		t.Fatalf("replace left stale block:\n%s", replaced)
	}
	if got := parseDeploy(replaced); got.Type != "local" || got.Dest != "../deploy" || !got.Keep {
		t.Fatalf("round-trip parse = %#v", got)
	}

	removed, err := applyDeploy(replaced, DeploySettings{})
	if err != nil {
		t.Fatalf("remove: %v", err)
	}
	if removed != base {
		t.Fatalf("remove did not restore original:\n got: %q\nwant: %q", removed, base)
	}

	// A trailing property without a comma still gets a valid separator.
	noComma := "export default {\n  theme: 'nav'\n};\n"
	out, err := applyDeploy(noComma, DeploySettings{Type: "local", Dest: "out"})
	if err != nil {
		t.Fatalf("insert without comma: %v", err)
	}
	if !strings.Contains(out, "theme: 'nav',\n  deploy: { type: 'local', dest: 'out' },\n}") {
		t.Fatalf("separator missing:\n%s", out)
	}
}

func TestRemoveDeployInTheMiddle(t *testing.T) {
	src := "export default {\n  site: { title: 'Demo' },\n  deploy: { type: 'local', dest: 'out' },\n  theme: 'nav',\n};\n"
	out, err := applyDeploy(src, DeploySettings{})
	if err != nil {
		t.Fatal(err)
	}
	want := "export default {\n  site: { title: 'Demo' },\n  theme: 'nav',\n};\n"
	if out != want {
		t.Fatalf("remove middle:\n got: %q\nwant: %q", out, want)
	}
}

func TestSaveDeploySettings(t *testing.T) {
	root := testSite(t)
	s := &Server{}

	res := s.SaveDeploySettings(root, `{"type":"git","repo":"git@github.com:u/r.git"}`)
	if !res.OK {
		t.Fatalf("SaveDeploySettings: %#v", res)
	}
	detail := s.GetSiteDetail(root)
	if detail.Deploy.Type != "git" || detail.Deploy.Branch != "gh-pages" {
		t.Fatalf("deploy not persisted: %#v", detail.Deploy)
	}
	if !strings.Contains(detail.Config, "theme: 'default'") || !strings.Contains(detail.Config, "process.env.SITE_URL") {
		t.Fatalf("config damaged:\n%s", detail.Config)
	}

	for _, bad := range []string{`{"type":"git"}`, `{"type":"local"}`, `{"type":"ftp"}`, `{"type":"git","repo":"a'b"}`} {
		if got := s.SaveDeploySettings(root, bad); got.OK {
			t.Errorf("SaveDeploySettings(%s) should fail", bad)
		}
	}

	if res := s.SaveDeploySettings(root, `{"type":""}`); !res.OK {
		t.Fatalf("disable deploy: %#v", res)
	}
	if got := s.GetSiteDetail(root).Deploy.Type; got != "" {
		t.Fatalf("deploy should be removed, got %q", got)
	}
}

func TestDeleteContent(t *testing.T) {
	root := testSite(t)
	s := &Server{}
	target := filepath.Join(root, "content", "posts", "hello.md")

	if got := s.DeleteContent(root, "../xfm.config.mjs"); got.OK {
		t.Fatal("DeleteContent must reject paths outside content/")
	}
	if got := s.DeleteContent(root, "xfm.config.mjs"); got.OK {
		t.Fatal("DeleteContent must reject non-markdown files")
	}
	if got := s.DeleteContent(root, "content/posts/hello.md"); !got.OK {
		t.Fatalf("DeleteContent: %#v", got)
	}
	if _, err := os.Stat(target); !os.IsNotExist(err) {
		t.Fatalf("file still exists: %v", err)
	}
	if got := s.DeleteContent(root, "content/posts/hello.md"); got.OK {
		t.Fatal("deleting a missing file should fail")
	}
}

func TestDeploySiteValidation(t *testing.T) {
	s := &Server{}
	root := testSite(t)
	if got := s.DeploySite(root, "{}"); got.OK || !strings.Contains(got.Error, "部署") {
		t.Fatalf("unconfigured deploy should fail clearly: %#v", got)
	}
	if got := s.DeploySite(filepath.Join(root, "missing"), "{}"); got.OK {
		t.Fatal("non-site path should fail")
	}
	if got := s.DeploySite(root, "{bad json"); got.OK {
		t.Fatal("bad options JSON should fail")
	}
}

func TestHTTPNewRoutes(t *testing.T) {
	root := testSite(t)
	srv := httptest.NewServer((&Server{}).Handler())
	defer srv.Close()

	post := func(path string, payload any) OpResult {
		t.Helper()
		raw, _ := json.Marshal(payload)
		resp, err := http.Post(srv.URL+path, "application/json", bytes.NewReader(raw))
		if err != nil {
			t.Fatalf("POST %s: %v", path, err)
		}
		defer resp.Body.Close()
		var out OpResult
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
			t.Fatalf("decode %s: %v", path, err)
		}
		return out
	}

	if got := post("/api/site/deploy", map[string]any{
		"path":   root,
		"deploy": map[string]any{"type": "local", "dest": "../deployed"},
	}); !got.OK || !strings.Contains(got.Message, "local") {
		t.Fatalf("POST /api/site/deploy = %#v", got)
	}
	if got := post("/api/content/delete", map[string]any{"path": root, "rel": "content/posts/hello.md"}); !got.OK {
		t.Fatalf("POST /api/content/delete = %#v", got)
	}
	if _, err := os.Stat(filepath.Join(root, "content", "posts", "hello.md")); !os.IsNotExist(err) {
		t.Fatalf("file not deleted through HTTP: %v", err)
	}

	resp, err := http.Get(srv.URL + "/api/state")
	if err != nil {
		t.Fatalf("GET /api/state: %v", err)
	}
	defer resp.Body.Close()
	var state StateResponse
	if err := json.NewDecoder(resp.Body).Decode(&state); err != nil {
		t.Fatalf("decode state: %v", err)
	}
	if state.Sites == nil || state.Env.Busy {
		t.Fatalf("unexpected state: %#v", state)
	}
}

func TestNormalizeDeploy(t *testing.T) {
	got, err := normalizeDeploy(DeploySettings{Type: " GIT ", Repo: "git@x:r.git", Dest: "ignored"})
	if err != nil || got.Type != "git" || got.Branch != "gh-pages" || got.Dest != "" {
		t.Fatalf("normalize git: %#v, %v", got, err)
	}
	if _, err := normalizeDeploy(DeploySettings{Type: "git", Repo: "git@x:r.git", Branch: "bad branch"}); err == nil {
		t.Fatal("branch with space should be rejected")
	}
	got, err = normalizeDeploy(DeploySettings{Type: "local", Dest: "/srv/site", Keep: true, Repo: "x"})
	if err != nil || got.Repo != "" || !got.Keep {
		t.Fatalf("normalize local: %#v, %v", got, err)
	}
	if got, err := normalizeDeploy(DeploySettings{Type: "none"}); err != nil || got.Type != "" {
		t.Fatalf("normalize none: %#v, %v", got, err)
	}
}
