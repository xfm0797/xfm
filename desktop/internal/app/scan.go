package app

import (
	"os"
	"path/filepath"
	"strings"
)

// Directory walking is shared by site discovery, post counting and the content
// editor. All three used to call filepath.WalkDir directly, which happily
// descends into node_modules/, dist/, .xfm/ and other generated trees: a single
// refresh could stat tens of thousands of files. walkTree adds the same guard
// rails everywhere: ignored directories, symlinks, depth and node budgets.
const (
	maxSiteScanDepth = 6 // how deep below the workspace to look for sites
	maxFileScanDepth = 8 // how deep below a site's content dir to look for .md
	maxScanNodes     = 20000
)

// ignoredDirs are generated / tool-owned trees that never contain site sources.
// Hidden directories are covered by isIgnoredDir.
var ignoredDirs = map[string]bool{
	"node_modules": true,
	"dist":         true,
	"build":        true,
	"coverage":     true,
	"vendor":       true,
	"__pycache__":  true,
}

func isIgnoredDir(name string) bool {
	return strings.HasPrefix(name, ".") || ignoredDirs[name]
}

// scanStats describes one traversal.
type scanStats struct {
	Dirs      int  `json:"dirs"`
	Files     int  `json:"files"`
	Truncated bool `json:"truncated"`
}

type walkLimits struct {
	MaxDepth int
	MaxNodes int
}

type walkVisitor struct {
	// Dir is called for root and every directory below it. Returning false
	// prunes that subtree (used when a directory already is a site).
	Dir func(dir string, depth int) bool
	// File is called for every non-directory, non-symlink entry.
	File func(full string, entry os.DirEntry, depth int)
}

// walkTree performs an iterative depth-first traversal so a deep tree cannot
// blow the Go stack. Symlinked directories are never followed, and the node
// budget puts a hard ceiling on pathological workspaces.
func walkTree(root string, limits walkLimits, v walkVisitor) scanStats {
	var stats scanStats
	if limits.MaxDepth < 0 {
		limits.MaxDepth = 0
	}
	if limits.MaxNodes <= 0 {
		limits.MaxNodes = maxScanNodes
	}
	type node struct {
		path  string
		depth int
	}
	stack := []node{{path: root, depth: 0}}
	for len(stack) > 0 {
		cur := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		if stats.Dirs+stats.Files >= limits.MaxNodes {
			stats.Truncated = true
			return stats
		}
		stats.Dirs++
		if v.Dir != nil && !v.Dir(cur.path, cur.depth) {
			continue
		}
		entries, err := os.ReadDir(cur.path)
		if err != nil {
			continue // unreadable directory: skip, don't fail the whole scan
		}
		children := []node{}
		for _, entry := range entries {
			if stats.Dirs+stats.Files+len(children) >= limits.MaxNodes {
				stats.Truncated = true
				break
			}
			if entry.Type()&os.ModeSymlink != 0 {
				continue
			}
			full := filepath.Join(cur.path, entry.Name())
			if entry.IsDir() {
				if isIgnoredDir(entry.Name()) {
					continue
				}
				if cur.depth+1 > limits.MaxDepth {
					stats.Truncated = true
					continue
				}
				children = append(children, node{path: full, depth: cur.depth + 1})
				continue
			}
			stats.Files++
			if v.File != nil {
				v.File(full, entry, cur.depth+1)
			}
		}
		// Push in reverse so the stack yields os.ReadDir order (alphabetical).
		for i := len(children) - 1; i >= 0; i-- {
			stack = append(stack, children[i])
		}
	}
	return stats
}
