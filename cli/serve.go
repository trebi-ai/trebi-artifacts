package cli

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"time"

	"github.com/urfave/cli/v3"

	"github.com/trebi-ai/trebi-artifacts"
	"github.com/trebi-ai/trebi-artifacts/dirstore"
	"github.com/trebi-ai/trebi-artifacts/elements"
	"github.com/trebi-ai/trebi-artifacts/live"
)

const serveArgs = "<dir> [--addr 127.0.0.1:0] [--open]"

// serveCommand serves a folder with the public host page, the runtime, the
// sandboxed content link, and the bridge. It has no handlers, so the bridge
// answers hello and saves downloads; a page that asks for another capability
// gets not_declared.
func (a *app) serveCommand() *cli.Command {
	return &cli.Command{
		Name:      "serve",
		Usage:     "Serve a folder with the public host page and a local bridge",
		ArgsUsage: serveArgs,
		Flags: []cli.Flag{
			&cli.StringFlag{Name: "addr", Value: "127.0.0.1:0", Usage: "the address that the server listens on"},
			&cli.BoolFlag{Name: "open", Usage: "open the host page in the browser"},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			dir, err := a.folder(cmd)
			if err != nil {
				return err
			}
			if info, err := os.Stat(dir); err != nil || !info.IsDir() {
				a.printErr(fmt.Errorf("%s is not a folder", dir))
				return exit(1)
			}
			ln, err := net.Listen("tcp", cmd.String("addr"))
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			defer func() { _ = ln.Close() }()
			lib := a.elements
			if lib == nil {
				if lib, err = elements.New(elements.FS()); err != nil {
					a.printErr(err)
					return exit(1)
				}
			}
			key := make([]byte, 32)
			if _, err := rand.Read(key); err != nil {
				a.printErr(err)
				return exit(1)
			}
			h, err := artifacts.NewHost(dirstore.NewBundle(dir, "local"), key, artifacts.HostOptions{
				Elements: lib, Reload: "/_reload",
			})
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			l, err := h.Link(ctx, "local", 1, "serve", 0)
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			hub := live.NewHub(dir)
			mux := http.NewServeMux()
			mux.Handle("/", h.Handler())
			mux.Handle("/_reload", hub)
			srv := &http.Server{Handler: mux}
			go func() {
				<-ctx.Done()
				_ = srv.Close()
			}()
			hostURL := "http://" + ln.Addr().String() + l.HostURL
			a.printf("host: %s\n", hostURL)
			if cmd.Bool("open") {
				openBrowser(hostURL)
			}
			changes := make(chan live.Change)
			go func() { _ = live.NewWatcher(dir, 500*time.Millisecond).Run(ctx, changes) }()
			go func() {
				for {
					select {
					case c := <-changes:
						hub.Send(c)
					case <-ctx.Done():
						return
					}
				}
			}()
			if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
				a.printErr(err)
				return exit(1)
			}
			return nil
		},
	}
}

// openBrowser opens url in the browser of the machine. A failure has nowhere
// to go: the person still has the address on the command line.
func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}
