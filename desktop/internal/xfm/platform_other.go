//go:build !windows

package xfm

import "os/exec"

// HideWindow is a no-op on platforms without a console window.
func HideWindow(_ *exec.Cmd) {}
