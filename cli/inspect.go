package cli

import (
	"context"
	"os"
	"path/filepath"
	"strings"

	"github.com/urfave/cli/v3"

	"github.com/trebi-ai/trebi-artifacts/chrome"
	"github.com/trebi-ai/trebi-artifacts/elements"
)

const inspectArgs = "<dir> [--sizes phone,tablet,desktop] [--route R]... [--shots <dir>] [--json]"

var inspectSizes = map[string]chrome.Viewport{
	"phone":   {Name: "phone", Width: 390, Height: 844, Mobile: true, Touch: true},
	"tablet":  {Name: "tablet", Width: 820, Height: 1180, Mobile: true, Touch: true},
	"desktop": {Name: "desktop", Width: 1280, Height: 800},
}

func (a *app) inspectCommand() *cli.Command {
	return &cli.Command{
		Name:      "inspect",
		Usage:     "Open the page of a folder at several sizes and report its faults",
		ArgsUsage: inspectArgs,
		Flags: []cli.Flag{
			&cli.StringFlag{Name: "sizes", Value: "phone,tablet,desktop", Usage: "the sizes, with a comma between them"},
			&cli.StringSliceFlag{Name: "route", Usage: "a hash route of the page, such as /tasks; the default is the page itself"},
			&cli.StringFlag{Name: "shots", Usage: "write one PNG of the first route for each size to this folder"},
			&cli.BoolFlag{Name: "json", Usage: "print the result as JSON"},
		},
		Action: a.inspect,
	}
}

func (a *app) inspect(ctx context.Context, cmd *cli.Command) error {
	dir, err := a.folder(cmd)
	if err != nil {
		return err
	}
	o := chrome.InspectOptions{
		Routes:  cmd.StringSlice("route"),
		Probe:   "/_t/app@1/probe.js",
		Targets: map[string]bool{"phone": true, "tablet": true},
	}
	if len(o.Routes) > 0 {
		o.Shot = o.Routes[0]
	}
	for _, name := range strings.Split(cmd.String("sizes"), ",") {
		v, ok := inspectSizes[strings.TrimSpace(name)]
		if !ok {
			return a.usageErr(cmd, "a size is phone, tablet or desktop")
		}
		o.Viewports = append(o.Viewports, v)
	}
	res, err := a.inspectDir(ctx, dir, o)
	if err != nil {
		a.printErr(err)
		return exit(1)
	}
	if shots := cmd.String("shots"); shots != "" {
		if err := os.MkdirAll(shots, 0o755); err != nil {
			return err
		}
		for _, p := range res.Pages {
			if p.PNG == nil {
				continue
			}
			if err := os.WriteFile(filepath.Join(shots, p.Viewport+".png"), p.PNG, 0o644); err != nil {
				return err
			}
		}
	}
	found := 0
	for _, p := range res.Pages {
		for _, f := range p.Findings {
			if f.Impact != "moderate" { // a warning
				found++
			}
		}
	}
	if cmd.Bool("json") {
		if err := a.printJSON(res); err != nil {
			return err
		}
	} else {
		for _, p := range res.Pages {
			for _, f := range p.Findings {
				a.printf("%s %s %s: %s %s\n", f.Viewport, "#"+strings.TrimPrefix(f.Route, "#"), f.Kind, f.Target, f.Message)
			}
		}
		a.printf("pages %d  findings %d\n", len(res.Pages), found)
	}
	if found > 0 {
		return exit(1)
	}
	return nil
}

// inspectDir serves dir as serve does and inspects its page.
func (a *app) inspectDir(ctx context.Context, dir string, o chrome.InspectOptions) (chrome.InspectResult, error) {
	var none chrome.InspectResult
	lib := a.elements
	if lib == nil {
		var err error
		if lib, err = elements.New(elements.FS()); err != nil {
			return none, err
		}
	}
	path, err := chrome.FindBrowser()
	if err != nil {
		return none, err
	}
	h, origin, stop, err := localHost(dir, lib)
	if err != nil {
		return none, err
	}
	defer stop()
	l, err := h.Link(ctx, "local", 1, "inspect", 0)
	if err != nil {
		return none, err
	}
	return chrome.New(path, chrome.Options{}).Inspect(ctx, origin+l.URL, o)
}
