package xfm

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestResolveHintScript(t *testing.T) {
	dir := t.TempDir()
	cli := filepath.Join(dir, "xfm.js")
	if err := os.WriteFile(cli, []byte("console.log('ok')"), 0o644); err != nil {
		t.Fatal(err)
	}
	launcher, err := Resolve(cli)
	if err != nil {
		t.Fatalf("Resolve failed: %v", err)
	}
	if len(launcher.Prefix) != 1 || launcher.Prefix[0] != cli {
		t.Fatalf("unexpected prefix: %#v", launcher.Prefix)
	}
	if launcher.Exe == "" {
		t.Fatal("node executable not resolved")
	}
	if !strings.Contains(launcher.String(), "xfm.js") {
		t.Fatalf("String() = %q", launcher.String())
	}
}

func TestResolveStructuredDir(t *testing.T) {
	dir := t.TempDir()
	cli := filepath.Join(dir, "bin", "xfm.js")
	if err := os.MkdirAll(filepath.Dir(cli), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(cli, []byte(""), 0o644); err != nil {
		t.Fatal(err)
	}
	launcher, err := Resolve("", dir)
	if err != nil {
		t.Fatalf("Resolve failed: %v", err)
	}
	if len(launcher.Prefix) != 1 || launcher.Prefix[0] != cli {
		t.Fatalf("unexpected prefix: %#v", launcher.Prefix)
	}
}

func TestRunCapturesOutputAndExitCode(t *testing.T) {
	node, err := findNode()
	if err != nil {
		t.Skip("node not available")
	}
	dir := t.TempDir()
	script := filepath.Join(dir, "run.js")
	if err := os.WriteFile(script, []byte("console.log('hello'); process.exit(0);"), 0o644); err != nil {
		t.Fatal(err)
	}
	rt := &Runtime{Launcher: Launcher{Exe: node, Prefix: []string{script}}}
	result := rt.Run(context.Background(), dir)
	if !result.OK() {
		t.Fatalf("unexpected failure: %v / %q", result.Err, result.Output)
	}
	if !strings.Contains(result.Output, "hello") {
		t.Fatalf("output = %q", result.Output)
	}

	failing := filepath.Join(dir, "fail.js")
	if err := os.WriteFile(failing, []byte("process.exit(3);"), 0o644); err != nil {
		t.Fatal(err)
	}
	rt = &Runtime{Launcher: Launcher{Exe: node, Prefix: []string{failing}}}
	result = rt.Run(context.Background(), dir)
	if result.OK() || result.ExitCode != 3 {
		t.Fatalf("expected exit code 3, got %d (%v)", result.ExitCode, result.Err)
	}
}
