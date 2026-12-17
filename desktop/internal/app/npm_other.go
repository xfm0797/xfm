//go:build !windows

package app

import (
	"context"
	"os/exec"
)

// npmCommand runs npm directly on Unix (it is a script or symlink on PATH).
func npmCommand(ctx context.Context, npm string, args []string) (*exec.Cmd, error) {
	return exec.CommandContext(ctx, npm, args...), nil
}
