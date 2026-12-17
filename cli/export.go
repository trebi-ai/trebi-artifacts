package cli

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/urfave/cli/v3"

	"github.com/trebi-ai/trebi-artifacts"
)

const (
	exportArgs = "<dir> --format html|docx|md|pdf -o <file>"
	renderArgs = "<dir> [--data f.json] [-o <file>]"
)

func (a *app) exportCommand() *cli.Command {
	return &cli.Command{
		Name:      "export",
		Usage:     "Export the doc of a folder as a file",
		ArgsUsage: exportArgs,
		Flags: []cli.Flag{
			&cli.StringFlag{Name: "format", Aliases: []string{"f"}, Value: "md", Usage: "md | html | docx | pdf"},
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
			case "md", "html", "docx", "pdf":
			default:
				a.errorf("error: unknown format %q; use md, html, docx, or pdf\n", format)
				return exit(1)
			}
			if format == "pdf" {
				file, err := a.exportDoc(ctx, dir, artifacts.ExportHTML)
				if err != nil {
					a.printErr(err)
					return exit(1)
				}
				if err := a.printPDF(file.Body, out); err != nil {
					a.printErr(err)
					return exit(1)
				}
				a.printf("wrote %s\n", out)
				return nil
			}
			file, err := a.exportDoc(ctx, dir, artifacts.ExportFormat(format))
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

// exportDoc reads the doc of dir and gives it in one format. A report is
// filled with its data file; another doc is its entry file.
func (a *app) exportDoc(ctx context.Context, dir string, format artifacts.ExportFormat) (artifacts.ExportFile, error) {
	fsys := os.DirFS(dir)
	rep, err := artifacts.Check(ctx, fsys, artifacts.CheckOptions{Elements: a.elements})
	if err != nil {
		return artifacts.ExportFile{}, err
	}
	switch rep.Kind {
	case artifacts.KindDoc, artifacts.KindMarkdown, artifacts.KindEmail:
	default:
		return artifacts.ExportFile{}, fmt.Errorf("export needs a doc; %s is a %s bundle", dir, rep.Kind)
	}
	doc, title, err := docOf(fsys, rep)
	if err != nil {
		return artifacts.ExportFile{}, err
	}
	return artifacts.Export(ctx, artifacts.ExportSource{Name: filepath.Base(dir), Title: title, Doc: doc, Files: fsys},
		artifacts.ExportOptions{Format: format})
}

// docOf gives the doc of a bundle and its title. A report is filled with its
// data; another doc is its entry file.
func docOf(fsys fs.FS, rep artifacts.Report) ([]byte, string, error) {
	title := strings.TrimSuffix(path.Base(rep.Entry), path.Ext(rep.Entry))
	m, err := readManifest(fsys)
	if err != nil {
		return nil, "", err
	}
	if m == nil || m.Report == nil {
		doc, err := fs.ReadFile(fsys, rep.Entry)
		return doc, title, err
	}
	t, err := artifacts.LoadReport(fsys, *m.Report)
	if err != nil {
		return nil, "", err
	}
	data, err := reportData("", fsys, m.Report.Data)
	if err != nil {
		return nil, "", err
	}
	out, err := t.Render(data, artifacts.RenderOptions{Field: "data"})
	if err != nil {
		return nil, "", err
	}
	return out.Markdown, cmp.Or(out.Subject, title), nil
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

// printPDF writes the PDF of an HTML page with headless Chrome or Chromium.
// A machine with no browser gives an error that names it.
func (a *app) printPDF(page []byte, out string) error {
	browser, err := findBrowser()
	if err != nil {
		return err
	}
	f, err := os.CreateTemp("", "trebi-artifacts-*.html")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()
	if _, err := f.Write(page); err != nil {
		_ = f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	args := []string{"--headless", "--disable-gpu", "--no-pdf-header-footer", "--print-to-pdf=" + out, "file://" + f.Name()}
	var stderr bytes.Buffer
	cmd := exec.Command(browser, args...)
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("%s did not print the PDF: %v: %s", browser, err, strings.TrimSpace(stderr.String()))
	}
	return nil
}

// findBrowser gives the path of Chrome or Chromium: a name of PATH, else the
// app of macOS.
func findBrowser() (string, error) {
	for _, name := range []string{"google-chrome", "chromium", "chromium-browser", "chrome"} {
		if p, err := exec.LookPath(name); err == nil {
			return p, nil
		}
	}
	if runtime.GOOS == "darwin" {
		const app = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
		if _, err := os.Stat(app); err == nil {
			return app, nil
		}
	}
	return "", errors.New("pdf needs Chrome or Chromium; install one, or use --format html")
}
