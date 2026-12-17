// XFM Desktop is a native Wails window wrapping the xfmpress CLI.
package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	application := NewApp()

	// Frameless: the topbar is draggable and draws its own
	// minimise / maximise / close buttons (see frontend/style.css).
	err := wails.Run(&options.App{
		Title:            "XFM Desktop",
		Width:            1280,
		Height:           860,
		MinWidth:         960,
		MinHeight:        640,
		Frameless:        true,
		AssetServer:      &assetserver.Options{Assets: assets},
		BackgroundColour: &options.RGBA{R: 244, G: 248, B: 247, A: 1},
		OnStartup:        application.startup,
		OnShutdown:       application.shutdown,
		Bind:             []interface{}{application},
	})
	if err != nil {
		log.Fatal(err)
	}
}
