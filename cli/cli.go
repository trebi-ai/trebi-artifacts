// Package cli is the stateless command line of trebi-artifacts: a folder
// in, a folder out. trebi mounts the commands under trebi artifact.
package cli

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/urfave/cli/v3"

	"github.com/trebi-ai/trebi-artifacts"
	"github.com/trebi-ai/trebi-artifacts/elements"
)

// Options are the parts that the host of the commands gives.
type Options struct {
	Name  string // the name of the root; trebi-artifacts by default
	Usage string // the usage of the root
	Build string // the build that --version prints
	Stdin io.Reader
	Stdout,
	Stderr io.Writer
	// Elements checks the version of the elements that a manifest pins.
	Elements *elements.Library
	// Renderer renders a pdf or a png. A nil Renderer uses Chrome or Chromium.
	Renderer artifacts.Renderer
}

// Command is the root command with all the subcommands, for the standalone
// binary. The commands return their exit code in the error, so the caller
// exits; Run does not exit the process.
func Command(o Options) *cli.Command {
	a := newApp(o)
	return &cli.Command{
		Name:      a.name,
		Usage:     a.usage,
		Version:   a.build,
		Writer:    a.stdout,
		ErrWriter: a.stderr,
		// The caller reads the exit code from the error. Run prints nothing.
		ExitErrHandler: func(context.Context, *cli.Command, error) {},
		Commands:       a.commands(),
	}
}

// Commands are the subcommands alone, so that trebi mounts them under
// trebi artifact.
func Commands(o Options) []*cli.Command {
	return newApp(o).commands()
}

// app holds the options with their defaults.
type app struct {
	name, usage, build string
	stdin              io.Reader
	stdout, stderr     io.Writer
	elements           *elements.Library
	renderer           artifacts.Renderer
}

func newApp(o Options) *app {
	if o.Name == "" {
		o.Name = "trebi-artifacts"
	}
	if o.Usage == "" {
		o.Usage = "Check and build the pages of Trebi artifacts"
	}
	if o.Stdin == nil {
		o.Stdin = os.Stdin
	}
	if o.Stdout == nil {
		o.Stdout = os.Stdout
	}
	if o.Stderr == nil {
		o.Stderr = os.Stderr
	}
	return &app{name: o.Name, usage: o.Usage, build: o.Build, stdin: o.Stdin, stdout: o.Stdout, stderr: o.Stderr, elements: o.Elements, renderer: o.Renderer}
}

func (a *app) commands() []*cli.Command {
	return []*cli.Command{a.checkCommand(), a.buildCommand(), a.exportCommand(), a.renderCommand(), a.serveCommand(), a.inspectCommand()}
}

// exit is the error of a command that printed its message. The code is the
// exit code of the process.
func exit(code int) error {
	return cli.Exit("", code)
}

// usageErr prints a message and the usage of cmd. The code is 2.
func (a *app) usageErr(cmd *cli.Command, msg string) error {
	a.errorf("%s\n", msg)
	a.errorf("usage: %s %s\n", cmd.FullName(), cmd.ArgsUsage)
	return exit(2)
}

// printf writes to the output. A write error of a command line has nowhere
// to go.
func (a *app) printf(format string, args ...any) {
	_, _ = fmt.Fprintf(a.stdout, format, args...)
}

// errorf writes to the error output.
func (a *app) errorf(format string, args ...any) {
	_, _ = fmt.Fprintf(a.stderr, format, args...)
}

// folder is the folder argument of a command. The default is the current
// folder.
func (a *app) folder(cmd *cli.Command) (string, error) {
	switch cmd.Args().Len() {
	case 0:
		return ".", nil
	case 1:
		return cmd.Args().First(), nil
	}
	return "", a.usageErr(cmd, cmd.Name+" takes one folder")
}

// printErr prints an error of the module: each field of an invalid bundle
// on its own line, else the message.
func (a *app) printErr(err error) {
	var invalid *artifacts.InvalidError
	if errors.As(err, &invalid) {
		for _, f := range invalid.Fields {
			a.errorf("%s: %s\n", f.Field, f.Message)
		}
		return
	}
	a.errorf("error: %v\n", err)
}

// printJSON writes v as JSON with an indent.
func (a *app) printJSON(v any) error {
	raw, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	_, err = fmt.Fprintln(a.stdout, string(raw))
	return err
}

func (a *app) checkCommand() *cli.Command {
	return &cli.Command{
		Name:      "check",
		Usage:     "Check a folder and print what the bundle needs",
		ArgsUsage: "<dir>",
		Flags: []cli.Flag{
			&cli.BoolFlag{Name: "json", Usage: "print the report as JSON"},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			dir, err := a.folder(cmd)
			if err != nil {
				return err
			}
			rep, err := artifacts.Check(ctx, os.DirFS(dir), artifacts.CheckOptions{Elements: a.elements})
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			if cmd.Bool("json") {
				return a.printJSON(rep)
			}
			a.printf("tier %s  kind %s  entry %s  files %d  bytes %d\n", rep.Tier, rep.Kind, rep.Entry, rep.Files, rep.Bytes)
			for _, w := range rep.Warnings {
				a.printf("warning: %s\n", w)
			}
			return nil
		},
	}
}

const buildArgs = "<dir> --portable -o <out> [--data f.json] [--assets] [--json]"

func (a *app) buildCommand() *cli.Command {
	return &cli.Command{
		Name:      "build",
		Usage:     "Build a folder into a copy that opens with no host",
		ArgsUsage: buildArgs,
		Flags: []cli.Flag{
			&cli.BoolFlag{Name: "portable", Usage: "make a portable copy: a plain page, one index.html of a doc or a report, a React page, a canvas, or a page that loads the runtime"},
			&cli.StringFlag{Name: "out", Aliases: []string{"o"}, Usage: "the folder that receives the build; it must be empty"},
			&cli.StringFlag{Name: "data", Usage: "the JSON file with the data of a report"},
			&cli.BoolFlag{Name: "assets", Usage: "add the assets of the runtime, such as the DuckDB WASM"},
			&cli.BoolFlag{Name: "json", Usage: "print the result as JSON"},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			dir, err := a.folder(cmd)
			if err != nil {
				return err
			}
			if !cmd.Bool("portable") {
				return a.usageErr(cmd, "build needs --portable; the other builds come later")
			}
			out := cmd.String("out")
			if out == "" {
				return a.usageErr(cmd, "build needs -o <out>")
			}
			var data []byte
			if f := cmd.String("data"); f != "" {
				if data, err = os.ReadFile(f); err != nil {
					return fmt.Errorf("read %s: %w", f, err)
				}
			}
			p, err := artifacts.BuildPortable(ctx, os.DirFS(dir), artifacts.PortableOptions{Out: out, Data: data, Elements: a.elements, Assets: cmd.Bool("assets")})
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			if cmd.Bool("json") {
				return a.printJSON(p)
			}
			for _, f := range p.Files {
				a.printf("%s\n", filepath.Join(out, f))
			}
			return nil
		},
	}
}
