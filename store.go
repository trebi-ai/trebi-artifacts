package artifacts

import (
	"context"
	"errors"
	"fmt"
	"io"
)

// ErrNotFound is a version, a file, or a confirm that does not exist.
var ErrNotFound = errors.New("artifact not found")

// ErrUnauthorized is a content link that is not valid for this artifact.
var ErrUnauthorized = errors.New("the content link is not valid for this artifact")

// ErrForbidden is a call that the page may not make, such as a bridge call
// from an opaque origin.
var ErrForbidden = errors.New("forbidden")

// LimitError is a save over a limit of the store. What is "files" or
// "version_bytes".
type LimitError struct {
	What  string
	Limit int64
}

func (e *LimitError) Error() string {
	switch e.What {
	case "files":
		return fmt.Sprintf("a version holds at most %d files", e.Limit)
	}
	return fmt.Sprintf("a version holds at most %d bytes", e.Limit)
}

// NotDeclaredError is a use of a capability or a name that trebi.json does
// not declare.
type NotDeclaredError struct{ Capability, Name string }

func (e *NotDeclaredError) Error() string {
	return fmt.Sprintf("trebi.json does not declare %s %s", e.Capability, e.Name)
}

// File is one file of a version.
type File struct {
	Path      string `json:"path"`
	SHA256    string `json:"sha256"`
	SizeBytes int64  `json:"size_bytes"`
	MIME      string `json:"mime"`
	// Frames is true for a viewer page that shows the files of its link in frames.
	Frames bool `json:"-"`
	// Popups is true for a viewer page whose links open a new tab.
	Popups bool `json:"-"`
}

// Version is one saved version of an artifact. Kind is the type of the
// bundle, Title is the title of the artifact, and Entry is the entry file.
type Version struct {
	ArtifactID string    `json:"artifact_id"`
	N          int       `json:"n"`
	Kind       Kind      `json:"kind"`
	Title      string    `json:"title"`
	Entry      string    `json:"entry"`
	Manifest   *Manifest `json:"manifest,omitempty"`
	Datasets   []string  `json:"datasets,omitempty"`
}

// Store reads the versions of the artifacts of a host. n 0 is the newest
// version. Errors: ErrNotFound.
type Store interface {
	Version(ctx context.Context, id string, n int) (Version, error)
	OpenFile(ctx context.Context, id string, n int, path string) (io.ReadCloser, File, error)
}

// BuildCache stores the React build of a version.
type BuildCache interface {
	LoadBuild(ctx context.Context, id string, n int) (Build, bool, error)
	SaveBuild(ctx context.Context, id string, n int, b Build) error
}
