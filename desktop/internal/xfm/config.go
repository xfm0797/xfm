package xfm

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
)

// ConfigSnapshot is the part of an xfmpress config the desktop UI needs.
// Instead of guessing values with regexes, LoadConfig lets the engine's own
// loadConfig() evaluate the module and serializes a small, safe subset.
type ConfigSnapshot struct {
	Source      string            `json:"source"`
	Fields      map[string]string `json:"fields"`
	Expressions []string          `json:"expressions"`
	ContentDir  string            `json:"contentDir"`
	Deploy      map[string]any    `json:"deploy"`
}

// configScript is evaluated by `node -e`. It prefers the engine's loadConfig
// (so DEFAULTS, deepMerge, config.js, package.json "xfm" and ESM/CJS handling
// all match the CLI exactly), with a small built-in loader as a fallback when
// only a native xfm binary is available.
const configScript = `
const fs = require('fs');
const path = require('path');
const root = process.argv[1];
const cliRoot = process.argv[2] || '';
const KEYS = ['title', 'description', 'author', 'lang', 'url', 'base'];
const DEPLOY_KEYS = ['type', 'repo', 'branch', 'message', 'dest', 'keep'];

async function main() {
  let cfg = null, source = '', loader = null;
  const candidates = [];
  if (cliRoot) candidates.push(path.join(cliRoot, 'lib', 'engine', 'config.js'));
  try {
    candidates.push(require.resolve('xfmpress/lib/engine/config.js',
      { paths: [root, cliRoot].filter(Boolean) }));
  } catch (e) {}
  for (const c of candidates) {
    try { const m = require(c); if (m && typeof m.loadConfig === 'function') { loader = m; break; } } catch (e) {}
  }
  if (loader) {
    cfg = await loader.loadConfig(root);
    source = cfg.__source || '';
  } else {
    const files = ['xfm.config.mjs', 'xfm.config.js', 'xfm.config.cjs', 'xfm.config.json', 'config.js'];
    for (const f of files) {
      const abs = path.join(root, f);
      if (!fs.existsSync(abs)) continue;
      source = abs;
      if (f.endsWith('.mjs')) {
        const m = await import(require('url').pathToFileURL(abs).href + '?v=' + Date.now());
        cfg = m.default || m;
      } else if (f.endsWith('.json')) {
        cfg = JSON.parse(fs.readFileSync(abs, 'utf8'));
      } else {
        delete require.cache[require.resolve(abs)];
        const m = require(abs);
        cfg = m.default || m;
      }
      break;
    }
    if (!cfg) {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
        if (p && p.xfm) { cfg = p.xfm; source = path.join(root, 'package.json'); }
      } catch (e) {}
    }
  }
  cfg = cfg || {};
  const site = (cfg.site && typeof cfg.site === 'object') ? cfg.site : {};
  const fields = {}, expressions = [];
  for (const k of KEYS) {
    const v = site[k];
    if (typeof v === 'string') fields[k] = v;
    else if (v !== undefined && v !== null) expressions.push(k);
  }
  if (typeof cfg.theme === 'string') fields.theme = cfg.theme;
  else if (cfg.theme !== undefined && cfg.theme !== null) expressions.push('theme');
  const contentDir = typeof cfg.contentDir === 'string' ? cfg.contentDir : 'content';
  const deploy = {};
  if (cfg.deploy && typeof cfg.deploy === 'object') {
    for (const k of DEPLOY_KEYS) {
      const v = cfg.deploy[k];
      if (v === null || ['string', 'boolean', 'number'].indexOf(typeof v) >= 0) {
        if (v !== null && v !== undefined) deploy[k] = v;
      }
    }
  }
  process.stdout.write(JSON.stringify({
    source: source, fields: fields, expressions: expressions.sort(),
    contentDir: contentDir, deploy: deploy
  }));
}
main().catch(e => { process.stderr.write(String(e && e.message || e)); process.exit(1); });
`

// cliRoot derives the xfmpress installation root from the launcher (bin/xfm.js).
func (rt *Runtime) cliRoot() string {
	if len(rt.Launcher.Prefix) == 0 {
		return ""
	}
	entry := rt.Launcher.Prefix[0]
	if !strings.HasSuffix(strings.ToLower(entry), ".js") {
		return ""
	}
	return filepath.Dir(filepath.Dir(entry))
}

func (rt *Runtime) nodeExe() string {
	base := strings.ToLower(filepath.Base(rt.Launcher.Exe))
	if (strings.Contains(base, "node") || base == "node.exe") && len(rt.Launcher.Prefix) > 0 {
		return rt.Launcher.Exe
	}
	if node, err := FindNode(); err == nil && node != "" {
		return node
	}
	return ""
}

// LoadConfig evaluates a site's config with Node.js and returns the UI subset.
// The caller supplies a context with a timeout; a broken config is reported as
// an error so the app layer can fall back to text parsing.
func (rt *Runtime) LoadConfig(ctx context.Context, root string) (ConfigSnapshot, error) {
	var empty ConfigSnapshot
	node := rt.nodeExe()
	if node == "" {
		return empty, fmt.Errorf("Node.js 不可用")
	}
	cmd := exec.CommandContext(ctx, node, "-e", configScript, root, rt.cliRoot())
	cmd.Dir = root
	HideWindow(cmd)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		return empty, fmt.Errorf("配置求值失败: %s", msg)
	}
	raw := bytes.TrimSpace(stdout.Bytes())
	if len(raw) == 0 || len(raw) > 1<<20 {
		return empty, fmt.Errorf("配置求值返回异常输出")
	}
	var snap ConfigSnapshot
	if err := json.Unmarshal(raw, &snap); err != nil {
		return empty, fmt.Errorf("配置求值结果无法解析: %v", err)
	}
	if snap.Fields == nil {
		snap.Fields = map[string]string{}
	}
	if snap.Deploy == nil {
		snap.Deploy = map[string]any{}
	}
	return snap, nil
}
