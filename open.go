package artifacts

import (
	"context"
	"io"

	"github.com/trebi-ai/trebi-artifacts/elements"
)

// SetElements sets the library that serves the runtime under /_t/ and the
// pages of the viewers. A host that has no library at NewHost calls it
// before it serves.
func (h *Host) SetElements(lib *elements.Library) {
	h.opts.Elements = lib
}

// Open returns one file of version n of id, with no content link. n 0 is
// the newest version. An empty path is the entry file. It does what
// OpenLink does after the cap: a React page, then the viewer of a doc or a
// canvas, then a board page, then a file of the bundle. A plain HTML page
// gets the theme of o. A host uses it where it has the id and the version
// and no cap, for example a share upload.
func (h *Host) Open(ctx context.Context, id string, n int, p string, o OpenOpts) (io.ReadCloser, File, error) {
	v, err := h.store.Version(ctx, id, n)
	if err != nil {
		return nil, File{}, err
	}
	return h.openVersion(ctx, v, p, o)
}

// OpenPage serves the shell page (p "") or a build file of the React page
// of version n of id. ok is false when the version is not a React page or
// p names a bundle file.
func (h *Host) OpenPage(ctx context.Context, id string, n int, p string) (io.ReadCloser, File, bool, error) {
	v, err := h.store.Version(ctx, id, n)
	if err != nil {
		return nil, File{}, false, err
	}
	return h.openPage(ctx, v, p)
}

// OpenViewer serves the viewer page of a doc, a Markdown file, or a canvas
// of version n of id at p "", doc.md, or canvas.json. ok is false when the
// version has no viewer or p names another file.
func (h *Host) OpenViewer(ctx context.Context, id string, n int, p string) (io.ReadCloser, File, bool, error) {
	v, err := h.store.Version(ctx, id, n)
	if err != nil {
		return nil, File{}, false, err
	}
	return h.openViewer(ctx, v, p)
}

// OpenBoard serves the board page p of the canvas of version n of id with
// the board script of the elements. ok is false for another kind, another
// file type, or a larger file.
func (h *Host) OpenBoard(ctx context.Context, id string, n int, p string) (io.ReadCloser, File, bool, error) {
	v, err := h.store.Version(ctx, id, n)
	if err != nil {
		return nil, File{}, false, err
	}
	return h.openBoard(ctx, v, p)
}
