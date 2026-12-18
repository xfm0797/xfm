package app

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

// configSnapshot is the resolved view of a site config used everywhere in the
// desktop app. Origin tells the UI whether the engine evaluated the module
// ("engine") or a JS-aware text scan was used as a fallback ("text").
type configSnapshot struct {
	ConfigFile  string
	Source      string
	Origin      string
	Fields      map[string]string
	Expressions []string
	ContentDir  string
	Deploy      DeploySettings
}

// Config evaluation starts a Node process, so results are cached by the config
// file's identity (path + mtime + size) plus the evaluation mode. Any write to
// a config invalidates the whole cache.
var configCache = struct {
	sync.Mutex
	items map[string]configSnapshot
}{items: map[string]configSnapshot{}}

func configCacheKey(root, name string, rt *xfm.Runtime) string {
	full := filepath.Join(root, name)
	mode := "text"
	if rt != nil {
		mode = "engine"
	}
	key := strings.ToLower(filepath.Clean(full)) + "|" + mode
	if info, err := os.Stat(full); err == nil {
		key += "|" + strconv.FormatInt(info.ModTime().UnixNano(), 10) + "|" + strconv.FormatInt(info.Size(), 10)
	}
	return key
}

func clearConfigCache() {
	configCache.Lock()
	configCache.items = map[string]configSnapshot{}
	configCache.Unlock()
}

func loadConfigSnapshot(root string, rt *xfm.Runtime) configSnapshot {
	name := configFileOf(root)
	snap := configSnapshot{
		ConfigFile:  name,
		Origin:      "none",
		Fields:      map[string]string{},
		Expressions: []string{},
		ContentDir:  "content",
	}
	if name == "" {
		return snap
	}
	key := configCacheKey(root, name, rt)
	configCache.Lock()
	cached, hit := configCache.items[key]
	configCache.Unlock()
	if hit {
		return cached
	}

	if rt != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		engine, err := rt.LoadConfig(ctx, root)
		cancel()
		if err == nil {
			snap.Origin = "engine"
			snap.Source = engine.Source
			for k, v := range engine.Fields {
				if contains(editableFields, k) {
					snap.Fields[k] = v
				}
			}
			snap.Expressions = filterEditable(engine.Expressions)
			snap.ContentDir = safeContentDir(engine.ContentDir)
			snap.Deploy = deployFromMap(engine.Deploy)
			markSourceExpressions(&snap, name, readConfigText(root))
			cacheConfig(key, snap)
			return snap
		}
		// A broken config (or a missing Node runtime) must not hide the site
		// from the workbench: fall back to the text scan below.
	}

	src := readConfigText(root)
	snap.Origin = "text"
	if strings.EqualFold(name, "package.json") {
		// JSON is parsed with encoding/json, never with the JS lexer.
		snap.Fields, snap.Expressions, snap.ContentDir, snap.Deploy = parsePackageConfig(src)
	} else {
		snap.Fields, snap.Expressions = parseFields(src)
		snap.ContentDir = safeContentDir(contentDirOf(src))
		snap.Deploy = parseDeploy(src)
	}
	cacheConfig(key, snap)
	return snap
}

// parsePackageConfig reads the "xfm" field of package.json. Both the standard
// nested form (xfm.site.title) and the flat form (xfm.title) are accepted.
func parsePackageConfig(src string) (map[string]string, []string, string, DeploySettings) {
	fields := map[string]string{}
	expressions := []string{}
	var doc struct {
		XFM map[string]any `json:"xfm"`
	}
	if json.Unmarshal([]byte(src), &doc) != nil || doc.XFM == nil {
		return fields, expressions, "content", DeploySettings{}
	}
	site, _ := doc.XFM["site"].(map[string]any)
	for _, key := range editableFields {
		var value any
		if key == "theme" {
			value = doc.XFM["theme"]
		} else if v, ok := site[key]; ok {
			value = v
		} else {
			value = doc.XFM[key]
		}
		if s, ok := value.(string); ok {
			fields[key] = s
		} else if value != nil {
			expressions = append(expressions, key)
		}
	}
	sort.Strings(expressions)
	dir := "content"
	if s, ok := doc.XFM["contentDir"].(string); ok {
		dir = safeContentDir(s)
	}
	deploy := DeploySettings{}
	if m, ok := doc.XFM["deploy"].(map[string]any); ok {
		deploy = deployFromMap(m)
	}
	return fields, expressions, dir, deploy
}

func cacheConfig(key string, snap configSnapshot) {
	configCache.Lock()
	configCache.items[key] = snap
	configCache.Unlock()
}

// markSourceExpressions keeps fields whose source value is an expression out of
// the editable set. The engine evaluates `url: process.env.X || ”` to a plain
// string, but writing back a new value would silently replace the expression;
// the lexer can tell the difference from the original source.
func markSourceExpressions(snap *configSnapshot, name, src string) {
	if name == "" || strings.EqualFold(name, "package.json") || strings.HasSuffix(strings.ToLower(name), ".json") {
		return // JSON values are always literals
	}
	entries := scanAssignments(src)
	for key := range snap.Fields {
		a, ok := findAssignment(entries, key, assignmentGroup(key))
		if ok && a.Quote == 0 {
			delete(snap.Fields, key)
			if !contains(snap.Expressions, key) {
				snap.Expressions = append(snap.Expressions, key)
			}
		}
	}
	sort.Strings(snap.Expressions)
}

func filterEditable(keys []string) []string {
	out := []string{}
	for _, k := range keys {
		if contains(editableFields, k) {
			out = append(out, k)
		}
	}
	sort.Strings(out)
	return out
}

func deployFromMap(m map[string]any) DeploySettings {
	var d DeploySettings
	d.Type, _ = m["type"].(string)
	d.Repo, _ = m["repo"].(string)
	d.Branch, _ = m["branch"].(string)
	d.Message, _ = m["message"].(string)
	d.Dest, _ = m["dest"].(string)
	d.Keep, _ = m["keep"].(bool)
	if d.Type != "git" && d.Type != "local" {
		return DeploySettings{}
	}
	return d
}

// safeContentDir keeps a configured content directory inside the site.
func safeContentDir(dir string) string {
	dir = strings.Trim(strings.TrimSpace(strings.ReplaceAll(dir, "\\", "/")), "/")
	if dir == "" || dir == "." || strings.Contains(dir, "..") || strings.Contains(dir, ":") {
		return "content"
	}
	return dir
}

// parseFields reads plain-string settings with a JS-aware lexer. This is the
// fallback when Node/engine evaluation is unavailable; it replaces the old
// regexes that also matched comments and nested objects.
func parseFields(src string) (map[string]string, []string) {
	fields := map[string]string{}
	var expressions []string
	entries := scanAssignments(src)
	for _, key := range editableFields {
		a, ok := findAssignment(entries, key, assignmentGroup(key))
		if !ok {
			continue
		}
		if a.Quote != 0 {
			fields[key] = src[a.ValueStart:a.ValueEnd]
		} else {
			expressions = append(expressions, key)
		}
	}
	sort.Strings(expressions)
	return fields, expressions
}

// contentDirOf reads config.contentDir if it is a plain string, else "content".
func contentDirOf(src string) string {
	a, ok := findAssignment(scanAssignments(src), "contentDir", "root")
	if !ok || a.Quote == 0 {
		return "content"
	}
	return safeContentDir(src[a.ValueStart:a.ValueEnd])
}
