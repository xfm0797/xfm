package app

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/xfm"
)

// DeploySettings mirrors the `deploy` block of xfm.config.*:
//
//	deploy: { type: 'git', repo: 'git@github.com:user/repo.git', branch: 'gh-pages' }
//	deploy: { type: 'local', dest: '/var/www/site', keep: false }
type DeploySettings struct {
	Type    string `json:"type"`
	Repo    string `json:"repo,omitempty"`
	Branch  string `json:"branch,omitempty"`
	Message string `json:"message,omitempty"`
	Dest    string `json:"dest,omitempty"`
	Keep    bool   `json:"keep,omitempty"`
}

// Summary renders the deploy target for status messages and the UI.
func (d DeploySettings) Summary() string {
	switch d.Type {
	case "git":
		branch := d.Branch
		if branch == "" {
			branch = "gh-pages"
		}
		return "git → " + d.Repo + "#" + branch
	case "local":
		if d.Keep {
			return "local → " + d.Dest + "（保留多余文件）"
		}
		return "local → " + d.Dest
	}
	return "未配置"
}

var (
	deployKeyRE   = regexp.MustCompile(`["']?deploy["']?\s*:\s*\{`)
	deployFieldRE = regexp.MustCompile(`["']?\b(type|repo|branch|message|dest|keep)\b["']?\s*:\s*(?:'([^'\n]*)'|"([^"\n]*)"|(true|false))`)
)

// deployBlock locates `deploy: { ... }` in a config source. start is the index
// of the `deploy` keyword, end is the index just past the closing brace.
func deployBlock(src string) (start, end int, body string, ok bool) {
	loc := deployKeyRE.FindStringIndex(src)
	if loc == nil {
		return 0, 0, "", false
	}
	open := strings.Index(src[loc[0]:loc[1]], "{") + loc[0]
	depth := 0
	var quote byte
	for i := open; i < len(src); i++ {
		c := src[i]
		if quote != 0 {
			if c == '\\' {
				i++
				continue
			}
			if c == quote {
				quote = 0
			}
			continue
		}
		switch c {
		case '\'', '"', '`':
			quote = c
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				start = loc[0]
				for start < open && (src[start] == ' ' || src[start] == '\t') {
					start++
				}
				return start, i + 1, src[open+1 : i], true
			}
		}
	}
	return 0, 0, "", false
}

// parseDeploy reads the deploy block without executing the config module.
func parseDeploy(src string) DeploySettings {
	var d DeploySettings
	_, _, body, ok := deployBlock(src)
	if !ok {
		return d
	}
	for _, m := range deployFieldRE.FindAllStringSubmatch(body, -1) {
		value := m[2] + m[3] + m[4]
		switch m[1] {
		case "type":
			d.Type = strings.TrimSpace(value)
		case "repo":
			d.Repo = value
		case "branch":
			d.Branch = value
		case "message":
			d.Message = value
		case "dest":
			d.Dest = value
		case "keep":
			d.Keep = value == "true"
		}
	}
	if d.Type != "git" && d.Type != "local" {
		d.Type = ""
	}
	return d
}

// normalizeDeploy validates user input and fills defaults. An empty Type
// means "deployment disabled".
func normalizeDeploy(d DeploySettings) (DeploySettings, error) {
	clean := DeploySettings{
		Type:    strings.ToLower(strings.TrimSpace(d.Type)),
		Repo:    strings.TrimSpace(d.Repo),
		Branch:  strings.TrimSpace(d.Branch),
		Message: strings.TrimSpace(d.Message),
		Dest:    strings.TrimSpace(d.Dest),
		Keep:    d.Keep,
	}
	switch clean.Type {
	case "", "none":
		return DeploySettings{}, nil
	case "git":
		if clean.Repo == "" {
			return clean, fmt.Errorf("git 部署需要填写仓库地址 repo，例如 git@github.com:user/repo.git")
		}
		if clean.Branch == "" {
			clean.Branch = "gh-pages"
		}
		for _, pair := range [][2]string{{"仓库地址", clean.Repo}, {"分支", clean.Branch}, {"提交信息", clean.Message}} {
			if strings.ContainsAny(pair[1], "'\"`\n\r") {
				return clean, fmt.Errorf("%s不能包含引号、反引号或换行", pair[0])
			}
		}
		if strings.ContainsAny(clean.Branch, " ~^:?*[\\") || strings.HasPrefix(clean.Branch, "/") ||
			strings.HasSuffix(clean.Branch, "/") || strings.HasSuffix(clean.Branch, ".lock") || strings.Contains(clean.Branch, "..") {
			return clean, fmt.Errorf("分支名不合法：%s", clean.Branch)
		}
		clean.Dest, clean.Keep = "", false
		return clean, nil
	case "local":
		if clean.Dest == "" {
			return clean, fmt.Errorf("local 部署需要填写目标目录 dest，例如 /var/www/site 或 ../deploy")
		}
		if strings.ContainsAny(clean.Dest, "'\"`\n\r") {
			return clean, fmt.Errorf("目标目录不能包含引号、反引号或换行")
		}
		clean.Repo, clean.Branch, clean.Message = "", "", ""
		return clean, nil
	default:
		return clean, fmt.Errorf("未知部署类型：%s（可选 git / local）", clean.Type)
	}
}

// deployLiteral renders the deploy block as a JS object property.
func deployLiteral(d DeploySettings) string {
	if d.Type == "" {
		return ""
	}
	parts := []string{"type: '" + d.Type + "'"}
	switch d.Type {
	case "git":
		parts = append(parts, "repo: '"+d.Repo+"'", "branch: '"+d.Branch+"'")
		if d.Message != "" {
			parts = append(parts, "message: '"+d.Message+"'")
		}
	case "local":
		parts = append(parts, "dest: '"+d.Dest+"'")
		if d.Keep {
			parts = append(parts, "keep: true")
		}
	}
	return "deploy: { " + strings.Join(parts, ", ") + " }"
}

// applyDeploy replaces, inserts or removes the deploy block in a JS config
// while leaving the rest of the file byte-for-byte intact.
func applyDeploy(src string, d DeploySettings) (string, error) {
	start, end, _, ok := deployBlock(src)
	if d.Type == "" {
		if !ok {
			return src, nil
		}
		return removeDeployBlock(src, start, end), nil
	}
	literal := deployLiteral(d)
	if ok {
		return src[:start] + literal + src[end:], nil
	}
	closeIdx := strings.LastIndex(src, "}")
	if closeIdx < 0 {
		return "", fmt.Errorf("无法在配置文件中找到对象结尾，请用「编辑配置文件」手动添加 deploy 字段")
	}
	head := strings.TrimRight(src[:closeIdx], " \t\r\n")
	comma := ""
	if head != "" {
		switch head[len(head)-1] {
		case '{', ',', '[':
		default:
			comma = ","
		}
	}
	return head + comma + "\n  " + literal + ",\n" + src[closeIdx:], nil
}

// removeDeployBlock deletes `deploy: {...}` together with its trailing comma
// and line break. A trailing comma left on the previous property stays valid
// in JS object literals.
func removeDeployBlock(src string, start, end int) string {
	after := end
	for after < len(src) && (src[after] == ' ' || src[after] == '\t') {
		after++
	}
	if after < len(src) && src[after] == ',' {
		after++
	}
	lineEnd := after
	for lineEnd < len(src) && (src[lineEnd] == ' ' || src[lineEnd] == '\t' || src[lineEnd] == '\r') {
		lineEnd++
	}
	if lineEnd < len(src) && src[lineEnd] == '\n' {
		after = lineEnd + 1
	}
	head := strings.TrimRight(src[:start], " \t")
	return head + src[after:]
}

// SaveDeploySettings validates the deploy settings and writes them into the
// site config file.
func (s *Server) SaveDeploySettings(path, settingsJSON string) OpResult {
	var input DeploySettings
	if err := json.Unmarshal([]byte(settingsJSON), &input); err != nil {
		return failed("部署设置格式错误: " + err.Error())
	}
	deploy, err := normalizeDeploy(input)
	if err != nil {
		return failed(err.Error())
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
	lower := strings.ToLower(name)
	if lower == "package.json" {
		return failed("该站点把配置放在 package.json 的 xfm 字段里，请用「编辑配置文件」修改 deploy")
	}
	var next string
	if strings.HasSuffix(lower, ".json") {
		next, err = applyDeployJSON(string(raw), deploy)
	} else {
		next, err = applyDeploy(string(raw), deploy)
	}
	if err != nil {
		return failed(err.Error())
	}
	if err := os.WriteFile(full, []byte(next), 0o600); err != nil {
		return failed("保存失败: " + err.Error())
	}
	clearConfigCache()
	if deploy.Type == "" {
		return OpResult{OK: true, Message: "已关闭部署（移除了 deploy 配置）"}
	}
	return OpResult{OK: true, Message: "部署设置已保存：" + deploy.Summary()}
}

// applyDeployJSON updates xfm.config.json by decoding and re-encoding it.
func applyDeployJSON(src string, d DeploySettings) (string, error) {
	var doc map[string]any
	if err := json.Unmarshal([]byte(src), &doc); err != nil {
		return "", fmt.Errorf("JSON 配置解析失败: %v", err)
	}
	if d.Type == "" {
		delete(doc, "deploy")
	} else {
		block := map[string]any{"type": d.Type}
		switch d.Type {
		case "git":
			block["repo"], block["branch"] = d.Repo, d.Branch
			if d.Message != "" {
				block["message"] = d.Message
			}
		case "local":
			block["dest"] = d.Dest
			if d.Keep {
				block["keep"] = true
			}
		}
		doc["deploy"] = block
	}
	out, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return "", err
	}
	return string(out) + "\n", nil
}

// DeployOptions are the switches the UI may pass to `xfm deploy`. Passing a
// struct (not raw flags) keeps arbitrary arguments out of the CLI invocation.
type DeployOptions struct {
	DryRun  bool   `json:"dryRun"`
	NoBuild bool   `json:"noBuild"`
	Force   bool   `json:"force"`
	Keep    bool   `json:"keep"`
	Message string `json:"message"`
}

// DeploySite runs `xfm deploy` for a site using the deploy settings saved in
// site management (the deploy block of xfm.config.*).
func (s *Server) DeploySite(path, optionsJSON string) OpResult {
	var opts DeployOptions
	if strings.TrimSpace(optionsJSON) != "" {
		if err := json.Unmarshal([]byte(optionsJSON), &opts); err != nil {
			return failed("部署参数格式错误: " + err.Error())
		}
	}
	if !HasConfig(path) {
		return failed("不是有效的 xfmpress 站点")
	}
	deploy := loadConfigSnapshot(path, s.configRuntime()).Deploy
	if deploy.Type == "" {
		return failed("该站点还没有配置部署目标，请先到「站点管理 → 部署设置」保存部署配置")
	}
	flags := []string{}
	if opts.DryRun {
		flags = append(flags, "--dry-run")
	}
	if opts.NoBuild {
		flags = append(flags, "--no-build")
	}
	if opts.Force {
		flags = append(flags, "--force")
	}
	if opts.Keep {
		flags = append(flags, "--keep")
	}
	if msg := strings.TrimSpace(opts.Message); msg != "" {
		if strings.ContainsAny(msg, "\n\r\x00") {
			return failed("提交信息不能包含换行")
		}
		flags = append(flags, "--message="+msg)
	}
	return s.withRuntime(func(rt *xfm.Runtime) OpResult {
		ctx, cancel := context.WithTimeout(context.Background(), 6*time.Minute)
		defer cancel()
		response := resultToResponse(rt.Deploy(ctx, path, flags...), "部署完成")
		if ctx.Err() == context.DeadlineExceeded {
			return failed("部署超时（6 分钟）")
		}
		if response.OK {
			if opts.DryRun {
				response.Message = "试运行完成（未推送、未改动）"
			} else {
				response.Message = "部署完成：" + deploy.Summary()
			}
		}
		return response
	})
}
