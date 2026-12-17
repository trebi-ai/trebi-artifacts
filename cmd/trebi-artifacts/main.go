// Command trebi-artifacts is the stateless CLI of the page host core of
// Trebi artifacts.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"runtime/debug"
	"syscall"

	urfave "github.com/urfave/cli/v3"

	"github.com/trebi-ai/trebi-artifacts/cli"
	"github.com/trebi-ai/trebi-artifacts/elements"
)

// version is set at build time with -ldflags "-X main.version=...".
var version = ""

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	lib, err := elements.New(elements.FS())
	if err != nil {
		fmt.Fprintln(os.Stderr, "trebi-artifacts:", err)
		os.Exit(1)
	}
	err = cli.Command(cli.Options{Name: "trebi-artifacts", Build: build(), Elements: lib}).Run(ctx, os.Args)
	var code urfave.ExitCoder
	if errors.As(err, &code) {
		os.Exit(code.ExitCode())
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "trebi-artifacts:", err)
		os.Exit(1)
	}
}

// build is the -X version, else the module version, else empty.
func build() string {
	if version != "" {
		return version
	}
	if bi, ok := debug.ReadBuildInfo(); ok && bi.Main.Version != "(devel)" {
		return bi.Main.Version
	}
	return ""
}
