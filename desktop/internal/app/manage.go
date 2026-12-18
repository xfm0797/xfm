package app

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

// ContentFile is an editable Markdown file inside a site's content directory.
type ContentFile struct {
	Rel      string    `json:"rel"`
	Name     string    `json:"name"`
	Title    string    `json:"title"`
	Layout   string    `json:"layout"`
	Draft    bool      `json:"draft"`
	Modified time.Time `json:"modified"`
	Size     int64     `json:"size"`
}

// FileResult carries a file's text back to the editor.
type FileResult struct {
	OK      bool   `json:"ok"`
	Rel     string `json:"rel,omitempty"`
	Content string `json:"content,omitempty"`
	Error   string `json:"error,omitempty"`
}

// SiteDetail is everything the site management panel needs in one call.
type SiteDetail struct {
	Path         string            `json:"path"`
	ConfigFile   string            `json:"configFile"`
	Config       string            `json:"config"`
	ConfigSource string            `json:"configSource"` // "engine" / "text"
	Fields       map[string]string `json:"fields"`
	Expressions  []string          `json:"expressions"`
	Files        []ContentFile     `json:"files"`
	Themes       []string          `json:"themes"`
	Plugins      []string          `json:"plugins"`
	Deploy       DeploySettings    `json:"deploy"`
	Error        string            `json:"error"`
}

// siteFile resolves rel below root and rejects traversal / absolute paths.
func siteFile(root, rel string) (string, error) {
	if strings.TrimSpace(rel) == "" || strings.ContainsRune(rel, '\x00') {
		return "", fmt.Errorf("路径不能为空")
	}
	rel = strings.ReplaceAll(rel, "\\", "/")
	if strings.HasPrefix(rel, "/") || filepath.IsAbs(rel) {
		return "", fmt.Errorf("不允许绝对路径")
	}
	clean := filepath.Clean(filepath.FromSlash(rel))
	if clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("路径越界：%s", rel)
	}
	full := filepath.Join(root, clean)
	check, err := filepath.Rel(root, full)
	if err != nil || check == ".." || strings.HasPrefix(check, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("路径越界：%s", rel)
	}
	return full, nil
}

// configFileOf returns the config file name used by the site, in the same
// order as the engine's CONFIG_FILES. package.json only counts when HasConfig
// confirms its "xfm" field.
func configFileOf(root string) string {
	for _, name := range configFiles {
		if name == "package.json" {
			continue
		}
		if _, err := os.Stat(filepath.Join(root, name)); err == nil {
			return name
		}
	}
	if HasConfig(root) {
		return "package.json"
	}
	return ""
}

// GetSiteDetail collects config text, parsed fields, installed packages and content files.
func (s *Server) GetSiteDetail(path string) SiteDetail {
	detail := SiteDetail{Path: path, Fields: map[string]string{}, Files: []ContentFile{}, Themes: []string{}, Plugins: []string{}, Expressions: []string{}}
	if !HasConfig(path) {
		detail.Error = "不是有效的 xfmpress 站点"
		return detail
	}
	snap := loadConfigSnapshot(path, s.configRuntime())
	detail.ConfigFile = snap.ConfigFile
	detail.ConfigSource = snap.Origin
	detail.Fields = snap.Fields
	detail.Expressions = snap.Expressions
	detail.Deploy = snap.Deploy
	if detail.ConfigFile != "" {
		raw, err := os.ReadFile(filepath.Join(path, detail.ConfigFile))
		if err != nil {
			detail.Error = err.Error()
			return detail
		}
		detail.Config = string(raw)
	}
	detail.Files = listContent(path, snap.ContentDir)
	detail.Themes, detail.Plugins = installedPackages(path)
	return detail
}

// configRuntime safely reads the current CLI runtime (may be nil in tests).
func (s *Server) configRuntime() *xfm.Runtime {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.runtime
}

// editableFields are the plain-string config values the panel can edit safely.
var editableFields = []string{"title", "description", "author", "lang", "url", "base", "theme"}

// parseFields / contentDirOf / replaceFields live in config.go / configscan.go:
// they use a JS-aware lexer (and engine evaluation when Node is available).

func contains(list []string, value string) bool {
	for _, item := range list {
		if item == value {
			return true
		}
	}
	return false
}

// SaveSiteConfig writes the config file verbatim.
func (s *Server) SaveSiteConfig(path, content string) OpResult {
	name := configFileOf(path)
	if name == "" {
		return failed("找不到站点配置文件")
	}
	full, err := siteFile(path, name)
	if err != nil {
		return failed(err.Error())
	}
	if err := os.WriteFile(full, []byte(content), 0o600); err != nil {
		return failed("保存失败: " + err.Error())
	}
	clearConfigCache()
	return OpResult{OK: true, Message: "配置已保存"}
}

// SaveSiteFields updates plain-string fields in place, keeping the rest of the file intact.
// fieldsJSON is an object of field name -> value (string binding keeps Wails codegen simple).
func (s *Server) SaveSiteFields(path, fieldsJSON string) OpResult {
	var fields map[string]string
	if err := json.Unmarshal([]byte(fieldsJSON), &fields); err != nil {
		return failed("设置格式错误: " + err.Error())
	}
	name := configFileOf(path)
	if name == "" {
		return failed("找不到站点配置文件")
	}
	full, err := siteFile(path, name)
	if err != nil {
		return failed(err.Error())
	}
	raw, err := os.ReadFile(full)
	if err != nil {
		return failed(err.Error())
	}
	src := string(raw)
	if name == "package.json" || strings.HasSuffix(name, ".json") {
		// JSON configs: let the full-text editor handle them (formatting-sensitive).
		return failed("JSON 配置请在「编辑配置文件」中修改")
	}
	src, changed, skipped := replaceFields(src, fields)
	if len(changed) == 0 {
		if len(skipped) > 0 {
			return failed("未找到字段：" + strings.Join(skipped, "、") + "，请在「编辑配置文件」中添加")
		}
		return failed("没有需要保存的字段")
	}
	if err := os.WriteFile(full, []byte(src), 0o600); err != nil {
		return failed("保存失败: " + err.Error())
	}
	clearConfigCache()
	message := "已保存 " + strings.Join(changed, "、")
	if len(skipped) > 0 {
		message += "；未找到 " + strings.Join(skipped, "、")
	}
	return OpResult{OK: true, Message: message}
}

// replaceFields edits only quoted string literals located by the lexer, so a
// same-named key in a comment, a string or a nested object is never touched.
func replaceFields(src string, fields map[string]string) (string, []string, []string) {
	var changed, skipped []string
	keys := make([]string, 0, len(fields))
	for key := range fields {
		if contains(editableFields, key) {
			keys = append(keys, key)
		}
	}
	sort.Strings(keys)
	type edit struct {
		start, end int
		value      string
	}
	var edits []edit
	entries := scanAssignments(src)
	for _, key := range keys {
		value := fields[key]
		a, ok := findAssignment(entries, key, assignmentGroup(key))
		if !ok || a.Quote == 0 || strings.ContainsAny(value, "'\n\r") ||
			(a.Quote == '"' && strings.Contains(value, "\"")) {
			skipped = append(skipped, key)
			continue
		}
		edits = append(edits, edit{start: a.ValueStart, end: a.ValueEnd, value: value})
		changed = append(changed, key)
	}
	// Apply from the end so earlier byte offsets stay valid.
	sort.Slice(edits, func(i, j int) bool { return edits[i].start > edits[j].start })
	for _, e := range edits {
		src = src[:e.start] + e.value + src[e.end:]
	}
	return src, changed, skipped
}

var (
	frontTitleRE = regexp.MustCompile(`(?m)^title\s*:\s*['"]?([^'"\n]+)['"]?\s*$`)
	frontTypeRE  = regexp.MustCompile(`(?m)^type\s*:\s*['"]?([^'"\n]+)['"]?\s*$`)
	frontDraftRE = regexp.MustCompile(`(?m)^draft\s*:\s*(true|false)\s*$`)
)

func listContent(root, contentDir string) []ContentFile {
	files := []ContentFile{}
	base := filepath.Join(root, filepath.FromSlash(contentDir))
	walkTree(base, walkLimits{MaxDepth: maxFileScanDepth, MaxNodes: maxScanNodes}, walkVisitor{
		File: func(full string, d os.DirEntry, _ int) {
			if !strings.EqualFold(filepath.Ext(full), ".md") {
				return
			}
			rel, err := filepath.Rel(root, full)
			if err != nil {
				return
			}
			info, err := d.Info()
			if err != nil {
				return
			}
			file := ContentFile{
				Rel:      filepath.ToSlash(rel),
				Name:     d.Name(),
				Title:    d.Name(),
				Modified: info.ModTime(),
				Size:     info.Size(),
			}
			if raw, err := os.ReadFile(full); err == nil {
				text := string(raw)
				if m := frontTitleRE.FindStringSubmatch(text); len(m) > 1 {
					file.Title = strings.TrimSpace(m[1])
				}
				if m := frontTypeRE.FindStringSubmatch(text); len(m) > 1 {
					file.Layout = strings.TrimSpace(m[1])
				}
				if m := frontDraftRE.FindStringSubmatch(text); len(m) > 1 {
					file.Draft = m[1] == "true"
				}
			}
			if file.Layout == "" {
				if strings.Contains(filepath.ToSlash(rel), "/posts/") {
					file.Layout = "post"
				} else {
					file.Layout = "page"
				}
			}
			files = append(files, file)
		},
	})
	sort.Slice(files, func(i, j int) bool { return files[i].Modified.After(files[j].Modified) })
	return files
}

// ReadContent loads one Markdown file for the editor.
func (s *Server) ReadContent(path, rel string) FileResult {
	full, err := s.contentTarget(path, rel)
	if err != nil {
		return FileResult{Error: err.Error()}
	}
	raw, err := os.ReadFile(full)
	if err != nil {
		return FileResult{Error: "读取失败: " + err.Error()}
	}
	return FileResult{OK: true, Rel: rel, Content: string(raw)}
}

// WriteContent saves one Markdown file from the editor.
func (s *Server) WriteContent(path, rel, content string) OpResult {
	full, err := s.contentTarget(path, rel)
	if err != nil {
		return failed(err.Error())
	}
	if _, err := os.Stat(full); err != nil {
		return failed("文件不存在，请刷新内容列表")
	}
	if err := os.WriteFile(full, []byte(content), 0o600); err != nil {
		return failed("保存失败: " + err.Error())
	}
	return OpResult{OK: true, Message: "已保存 " + filepath.Base(full)}
}

// DeleteContent removes one Markdown file (post / page / draft) from content/.
// The path goes through the same checks as Read/Write: it must be an existing
// .md file inside the site's content directory, never outside it.
func (s *Server) DeleteContent(path, rel string) OpResult {
	full, err := s.contentTarget(path, rel)
	if err != nil {
		return failed(err.Error())
	}
	if info, err := os.Stat(full); err != nil || info.IsDir() {
		return failed("文件不存在，请刷新内容列表")
	}
	if err := os.Remove(full); err != nil {
		return failed("删除失败: " + err.Error())
	}
	return OpResult{OK: true, Message: "已删除 " + filepath.Base(full), File: filepath.ToSlash(rel)}
}

// contentTarget validates that rel points at an existing Markdown file inside content/.
func (s *Server) contentTarget(root, rel string) (string, error) {
	if !strings.HasSuffix(strings.ToLower(rel), ".md") {
		return "", fmt.Errorf("只允许编辑 .md 文件")
	}
	full, err := siteFile(root, rel)
	if err != nil {
		return "", err
	}
	dir := loadConfigSnapshot(root, s.configRuntime()).ContentDir
	prefix := filepath.Clean(filepath.Join(root, filepath.FromSlash(dir))) + string(filepath.Separator)
	if !strings.HasPrefix(full, prefix) {
		return "", fmt.Errorf("只能编辑 %s/ 目录下的内容", dir)
	}
	return full, nil
}

func readConfigText(root string) string {
	name := configFileOf(root)
	if name == "" {
		return ""
	}
	raw, err := os.ReadFile(filepath.Join(root, name))
	if err != nil {
		return ""
	}
	return string(raw)
}
