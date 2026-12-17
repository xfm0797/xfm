//go:build windows

package xfm

import (
	"os/exec"
	"syscall"
)

// CREATE_NO_WINDOW is a Win32 process-creation flag; the standard syscall
// package does not export it, so keep the documented value here.
const createNoWindow = 0x08000000

// HideWindow keeps CLI child processes from flashing a console window.
func HideWindow(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.CreationFlags |= createNoWindow
}
