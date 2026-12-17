package xfm

import (
	"bytes"
	"context"
	"os/exec"
	"strings"
	"time"
)

// Result captures one CLI invocation.
type Result struct {
	Args     []string
	Output   string
	ExitCode int
	Err      error
	Duration time.Duration
}

// OK reports a successful, zero-exit invocation.
func (r Result) OK() bool { return r.Err == nil && r.ExitCode == 0 }

// Runtime holds the resolved CLI and runs commands against site directories.
type Runtime struct {
	Launcher Launcher
}

// Run executes `xfm <args...>` with dir as the working directory.
func (rt *Runtime) Run(ctx context.Context, dir string, args ...string) Result {
	started := time.Now()
	cmd := rt.Launcher.Command(ctx, args...)
	if dir != "" {
		cmd.Dir = dir
	}
	HideWindow(cmd)

	var buf bytes.Buffer
	cmd.Stdout = &buf
	cmd.Stderr = &buf
	err := cmd.Run()

	code := 0
	if err != nil {
		if exitErr, ok := err.(*exec.ExitError); ok {
			code = exitErr.ExitCode()
		} else {
			code = -1
		}
	}
	return Result{
		Args:     args,
		Output:   strings.TrimRight(buf.String(), "\r\n"),
		ExitCode: code,
		Err:      err,
		Duration: time.Since(started),
	}
}

// Version returns `xfm --version` output.
func (rt *Runtime) Version(ctx context.Context) Result {
	return rt.Run(ctx, "", "--version")
}

// Build builds a site: `xfm build [dir] [flags...]`.
func (rt *Runtime) Build(ctx context.Context, dir string, flags ...string) Result {
	args := append([]string{"build"}, flags...)
	if dir != "" {
		args = append(args, dir)
	}
	return rt.Run(ctx, "", args...)
}

// Clean removes a site's output directory: `xfm clean [dir]`.
func (rt *Runtime) Clean(ctx context.Context, dir string, flags ...string) Result {
	args := append([]string{"clean"}, flags...)
	if dir != "" {
		args = append(args, dir)
	}
	return rt.Run(ctx, "", args...)
}

// Info reports site information: `xfm info [dir]`.
func (rt *Runtime) Info(ctx context.Context, dir string) Result {
	args := []string{"info"}
	if dir != "" {
		args = append(args, dir)
	}
	return rt.Run(ctx, "", args...)
}

// Create scaffolds a new site: `xfm create <name> --template=<tpl>`.
func (rt *Runtime) Create(ctx context.Context, parent, name, template string) Result {
	args := []string{"create", name}
	if template != "" {
		args = append(args, "--template="+template)
	}
	return rt.Run(ctx, parent, args...)
}

// New adds a post/page/draft to a site: `xfm new <layout> <title>`.
func (rt *Runtime) New(ctx context.Context, dir, layout, title string) Result {
	args := []string{"new"}
	if layout != "" {
		args = append(args, layout)
	}
	if title != "" {
		args = append(args, title)
	}
	return rt.Run(ctx, dir, args...)
}

// Deploy builds and publishes a site: `xfm deploy [flags...] [dir]`.
func (rt *Runtime) Deploy(ctx context.Context, dir string, flags ...string) Result {
	args := append([]string{"deploy"}, flags...)
	if dir != "" {
		args = append(args, dir)
	}
	return rt.Run(ctx, "", args...)
}

// StartDev launches a long-running dev server. The caller owns the process.
func (rt *Runtime) StartDev(ctx context.Context, dir string, port string) (*exec.Cmd, error) {
	args := []string{"dev"}
	if dir != "" {
		args = append(args, dir)
	}
	if port != "" {
		args = append(args, "--port="+port)
	}
	cmd := rt.Launcher.Command(ctx, args...)
	HideWindow(cmd)
	return cmd, nil
}
