package app

// configscan.go locates `key: value` entries in a JS/JSON config with a small
// lexer instead of regexes. Regexes used to match keys inside comments, inside
// strings and inside nested objects (`inquiry.title` looked like site.title),
// which made the settings panel edit the wrong value.

// assignment is one `key: <value>` entry at the top level or inside site: {}.
// ValueStart/ValueEnd point at the value bytes *inside* the quotes when Quote
// is set, otherwise at the raw expression (trimmed).
type assignment struct {
	Key        string
	Group      string // "root" or "site"
	ValueStart int
	ValueEnd   int
	Quote      byte // '"' or '\'' for a plain quoted literal; 0 for expressions
}

func isSpace(c byte) bool { return c == ' ' || c == '\t' || c == '\r' || c == '\n' }
func isIdentStart(c byte) bool {
	return c == '_' || c == '$' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}
func isIdentPart(c byte) bool { return isIdentStart(c) || (c >= '0' && c <= '9') }

// skipLiteral advances i past a quoted string (including escapes) and returns
// the index just after the closing quote.
func skipLiteral(src string, i int, quote byte) int {
	for j := i + 1; j < len(src); j++ {
		if src[j] == '\\' {
			j++
			continue
		}
		if src[j] == quote {
			return j + 1
		}
	}
	return len(src)
}

// scanAssignments walks the source once, skipping comments and string bodies.
func scanAssignments(src string) []assignment {
	var out []assignment
	var stack []string // brace contexts: "root", "site" or ""
	group := func() string {
		if len(stack) == 0 {
			return ""
		}
		return stack[len(stack)-1]
	}
	var lastIdent string
	var cur *assignment
	nested := 0 // parentheses/brackets/braces opened inside the current value

	finish := func(end int) {
		if cur == nil {
			return
		}
		a := *cur
		for end > a.ValueStart && isSpace(src[end-1]) {
			end--
		}
		start := a.ValueStart
		for start < end && isSpace(src[start]) {
			start++
		}
		a.ValueStart, a.ValueEnd = start, end
		out = append(out, a)
		cur = nil
	}

	for i := 0; i < len(src); {
		c := src[i]
		if isSpace(c) {
			i++
			continue
		}
		// comments
		if c == '/' && i+1 < len(src) && src[i+1] == '/' {
			i += 2
			for i < len(src) && src[i] != '\n' {
				i++
			}
			continue
		}
		if c == '/' && i+1 < len(src) && src[i+1] == '*' {
			i += 2
			for i+1 < len(src) && !(src[i] == '*' && src[i+1] == '/') {
				i++
			}
			i += 2
			continue
		}
		// quoted literals / template literals (96 == backtick)
		if c == '\'' || c == '"' || c == 96 {
			end := skipLiteral(src, i, c)
			if cur != nil && cur.ValueStart == i {
				a := *cur
				if c == 96 {
					a.ValueStart, a.ValueEnd = i, end // expression, not editable
				} else {
					a.Quote, a.ValueStart, a.ValueEnd = c, i+1, end-1
				}
				out = append(out, a)
				cur = nil
			}
			i = end
			continue
		}
		if isIdentStart(c) {
			j := i + 1
			for j < len(src) && isIdentPart(src[j]) {
				j++
			}
			lastIdent = src[i:j]
			i = j
			continue
		}
		switch c {
		case ':':
			if cur == nil && lastIdent != "" && (group() == "root" || group() == "site") {
				j := i + 1
				for j < len(src) && isSpace(src[j]) {
					j++
				}
				cur = &assignment{Key: lastIdent, Group: group(), ValueStart: j}
				nested = 0
			}
		case '{':
			finish(i) // `key: {` is an object value, never a plain string
			g := ""
			if len(stack) == 0 {
				g = "root"
			} else if group() == "root" && lastIdent == "site" {
				g = "site"
			}
			stack = append(stack, g)
		case '}':
			if nested > 0 {
				nested--
			} else {
				finish(i)
				if len(stack) > 0 {
					stack = stack[:len(stack)-1]
				}
			}
		case '(', '[':
			if cur != nil {
				nested++
			}
		case ')', ']':
			if nested > 0 {
				nested--
			}
		case ',', ';':
			if nested == 0 {
				finish(i)
				lastIdent = ""
			}
		}
		i++
	}
	finish(len(src))
	return out
}

// assignmentGroup is the object where the engine reads a given top-level key.
func assignmentGroup(key string) string {
	if key == "theme" || key == "contentDir" || key == "deploy" {
		return "root"
	}
	return "site"
}

// findAssignment returns the first editable assignment for key in group.
func findAssignment(entries []assignment, key, group string) (assignment, bool) {
	for _, a := range entries {
		if a.Key == key && a.Group == group {
			return a, true
		}
	}
	return assignment{}, false
}
