// XFM Desktop is a small Go shell around the xfmpress CLI.
// It serves an embedded web UI on localhost and opens it in the default browser.
package main

import (
	"context"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"syscall"
	"time"

	"github.com/xfm0797/xfm/desktop/internal/app"
)

func main() {
	port := flag.String("port", "8750", "桌面工作台监听端口")
	noBrowser := flag.Bool("no-browser", false, "不自动打开浏览器")
	flag.Parse()

	address := "127.0.0.1:" + *port
	listener, err := net.Listen("tcp", address)
	if err != nil {
		fmt.Fprintf(os.Stderr, "端口 %s 已被占用，可用 --port 换一个：%v\n", *port, err)
		os.Exit(1)
	}

	server := app.NewServer()
	httpServer := &http.Server{Handler: server.Handler()}
	url := "http://" + address + "/"

	fmt.Println("⚡ XFM Desktop 已启动")
	fmt.Println("   界面：" + url)
	fmt.Println("   按 Ctrl+C 退出")

	if !*noBrowser {
		go func() {
			time.Sleep(350 * time.Millisecond)
			openBrowser(url)
		}()
	}

	go func() {
		signals := make(chan os.Signal, 1)
		signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
		<-signals
		server.Shutdown()
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = httpServer.Shutdown(ctx)
	}()

	if err := httpServer.Serve(listener); err != nil && err != http.ErrServerClosed {
		fmt.Fprintf(os.Stderr, "服务异常：%v\n", err)
		os.Exit(1)
	}
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		fmt.Fprintf(os.Stderr, "无法自动打开浏览器，请手动访问 %s：%v\n", url, err)
	}
}
