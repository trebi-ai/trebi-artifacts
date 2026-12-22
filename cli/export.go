package cli

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"

	"github.com/urfave/cli/v3"

	"github.com/trebi-ai/trebi-artifacts"
	"github.com/trebi-ai/trebi-artifacts/chrome"
	"github.com/trebi-ai/trebi-artifacts/dirstore"
	"github.com/trebi-ai/trebi-artifacts/elements"
)

const (
	exportArgs = "<dir> --format pdf|png|html|md|docx [--board PATH] [--paper letter|a4] -o <file>"
	renderArgs = "<dir> [--data f.json] [-o <file>]"
)

func (a *app) exportCommand() *cli.Command {
	return &cli.Command{
		Name:      "export",
		Usage:     "Export a doc, a page, or a canvas as a file",
		ArgsUsage: exportArgs,
		Flags: []cli.Flag{
			&cli.StringFlag{Name: "format", Aliases: []string{"f"}, Value: "md", Usage: "pdf | png | html | md | docx"},
			&cli.StringFlag{Name: "board", Usage: "one board of a canvas; the default is each board in a zip"},
			&cli.StringFlag{Name: "paper", Value: "letter", Usage: "letter | a4"},
			&cli.StringFlag{Name: "out", Aliases: []string{"o"}, Usage: "the file that receives the export"},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			dir, err := a.folder(cmd)
			if err != nil {
				return err
			}
			out := cmd.String("out")
			if out == "" {
				return a.usageErr(cmd, "export needs -o <file>")
			}
			format := cmd.String("format")
			switch format {
			case "pdf", "png", "html", "md", "docx":
			default:
				a.errorf("error: unknown format %q; use pdf, png, html, md, or docx\n", format)
				return exit(1)
			}
			paper := cmd.String("paper")
			if paper != "letter" && paper != "a4" {
				return a.usageErr(cmd, "paper must be letter or a4")
			}
			file, err := a.exportBundle(ctx, dir, artifacts.ExportFormat(format), cmd.String("board"), paper)
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			if err := os.WriteFile(out, file.Body, 0o644); err != nil {
				a.printErr(err)
				return exit(1)
			}
			a.printf("wrote %s\n", out)
			return nil
		},
	}
}

// localHost serves the folder dir on a free port of 127.0.0.1 until stop.
func localHost(dir string, lib *elements.Library) (h *artifacts.Host, origin string, stop func(), err error) {
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, "", nil, err
	}
	h, err = artifacts.NewHost(dirstore.NewBundle(dir, "local"), key, artifacts.HostOptions{Elements: lib})
	if err != nil {
		return nil, "", nil, err
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, "", nil, err
	}
	srv := &http.Server{Handler: h.Handler()}
	go func() { _ = srv.Serve(ln) }()
	return h, "http://" + ln.Addr().String(), func() { _ = srv.Close() }, nil
}

// exportBundle exports dir in one format. It serves the folder on
// 127.0.0.1:0 with the same host as serve, so that a render can load the
// page. A nil Renderer uses Chrome or Chromium.
func (a *app) exportBundle(ctx context.Context, dir string, format artifacts.ExportFormat, board, paper string) (artifacts.ExportFile, error) {
	lib := a.elements
	if lib == nil {
		var err error
		if lib, err = elements.New(elements.FS()); err != nil {
			return artifacts.ExportFile{}, err
		}
	}
	renderer := a.renderer
	if renderer == nil && (format == artifacts.ExportPDF || format == artifacts.ExportPNG) {
		path, err := chrome.FindBrowser()
		if err != nil {
			return artifacts.ExportFile{}, err
		}
		renderer = chrome.New(path, chrome.Options{})
	}
	h, origin, stop, err := localHost(dir, lib)
	if err != nil {
		return artifacts.ExportFile{}, err
	}
	defer stop()
	makeURL, err := h.ExportURL(ctx, "local", 1, origin)
	if err != nil {
		return artifacts.ExportFile{}, err
	}
	return artifacts.ExportBundle(ctx, os.DirFS(dir), artifacts.BundleExport{
		Format: format, Board: board, Paper: paper, Name: filepath.Base(dir),
		Elements: lib, Renderer: renderer, URL: makeURL,
	})
}

func (a *app) renderCommand() *cli.Command {
	return &cli.Command{
		Name:      "render",
		Usage:     "Fill the report of a folder and print its Markdown and subject",
		ArgsUsage: renderArgs,
		Flags: []cli.Flag{
			&cli.StringFlag{Name: "data", Usage: "the JSON file with the data of the report; the default is the data file of the bundle"},
			&cli.StringFlag{Name: "out", Aliases: []string{"o"}, Usage: "write the Markdown to this file"},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			dir, err := a.folder(cmd)
			if err != nil {
				return err
			}
			fsys := os.DirFS(dir)
			m, err := readManifest(fsys)
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			if m == nil || m.Report == nil {
				a.errorf("error: %s has no report; add a report block to %s\n", dir, artifacts.ManifestPath)
				return exit(1)
			}
			t, err := artifacts.LoadReport(fsys, *m.Report)
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			data, err := reportData(cmd.String("data"), fsys, m.Report.Data)
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			out, err := t.Render(data, artifacts.RenderOptions{Field: "data"})
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			if out.Subject != "" {
				a.printf("subject: %s\n", out.Subject)
			}
			if file := cmd.String("out"); file != "" {
				if err := os.WriteFile(file, out.Markdown, 0o644); err != nil {
					a.printErr(err)
					return exit(1)
				}
				a.printf("wrote %s\n", file)
				return nil
			}
			if out.Subject != "" {
				a.printf("\n")
			}
			_, err = a.stdout.Write(out.Markdown)
			return err
		},
	}
}

// readManifest reads trebi.json of a bundle. A missing manifest gives nil.
func readManifest(fsys fs.FS) (*artifacts.Manifest, error) {
	raw, err := fs.ReadFile(fsys, artifacts.ManifestPath)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	m, errs := artifacts.ParseManifest(raw)
	if len(errs) > 0 {
		return nil, &artifacts.InvalidError{Fields: errs}
	}
	return m, nil
}

// reportData gives the data of a report: the file of the flag, else the data
// file of the bundle. A missing data file gives no data.
func reportData(flag string, fsys fs.FS, file string) (map[string]any, error) {
	if flag != "" {
		raw, err := os.ReadFile(flag)
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", flag, err)
		}
		return parseData(raw)
	}
	raw, err := fs.ReadFile(fsys, file)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return parseData(raw)
}

// parseData reads the data of a report as a JSON object.
func parseData(raw []byte) (map[string]any, error) {
	var data map[string]any
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, artifacts.Invalid("data", "is not a JSON object: %s", err)
	}
	return data, nil
}
