// Package dirstore keeps the versions of the artifacts of a host on a folder:
// <root>/<id>/<n>/ holds the files of version n of artifact id. It is the
// store of the standalone CLI and of a host with no database.
package dirstore

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/trebi-ai/trebi-artifacts"
)

// buildFolder is the folder of the React build of a version, inside it.
const buildFolder = ".build"

// Store is a store of artifact versions on a folder. New makes one whose
// root holds one folder for each artifact; NewBundle makes a read-only one
// of a single folder, as version 1.
type Store struct {
	root   string
	id     string
	bundle bool
}

// New makes a store on root. Errors: a root that is not a folder.
func New(root string) (*Store, error) {
	info, err := os.Stat(root)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		return nil, fmt.Errorf("%s is not a folder", root)
	}
	return &Store{root: root}, nil
}

// NewBundle makes a read-only store of one folder as version 1 of id. It
// reads the folder at each call, so a change shows at once. Put gives an
// error.
func NewBundle(dir, id string) *Store {
	return &Store{root: dir, id: id, bundle: true}
}

// FS gives the files of version n of id as a file system. n 0 is the newest
// version. Errors: ErrNotFound.
func (s *Store) FS(id string, n int) (fs.FS, error) {
	dir, _, err := s.versionDir(id, n)
	if err != nil {
		return nil, err
	}
	return os.DirFS(dir), nil
}

// Version reads version n of id. n 0 is the newest version.
func (s *Store) Version(ctx context.Context, id string, n int) (artifacts.Version, error) {
	dir, n, err := s.versionDir(id, n)
	if err != nil {
		return artifacts.Version{}, err
	}
	return s.versionOf(ctx, dir, id, n)
}

// OpenFile opens one file of version n of id.
func (s *Store) OpenFile(ctx context.Context, id string, n int, p string) (io.ReadCloser, artifacts.File, error) {
	dir, _, err := s.versionDir(id, n)
	if err != nil {
		return nil, artifacts.File{}, err
	}
	clean := filepath.Clean(p)
	if clean == "." || strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
		return nil, artifacts.File{}, artifacts.ErrNotFound
	}
	raw, err := os.ReadFile(filepath.Join(dir, clean))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, artifacts.File{}, artifacts.ErrNotFound
		}
		return nil, artifacts.File{}, err
	}
	sum := sha256.Sum256(raw)
	return io.NopCloser(bytes.NewReader(raw)), artifacts.File{
		Path: clean, SHA256: hex.EncodeToString(sum[:]), SizeBytes: int64(len(raw)),
		MIME: artifacts.FileMIME(clean),
	}, nil
}

// Put runs Check on src, copies its files to <root>/<id>/<n+1>/ through a
// temp folder and a rename, and gives the new version. Errors: the errors of
// Check, and I/O errors.
func (s *Store) Put(ctx context.Context, id string, src fs.FS) (artifacts.Version, error) {
	if s.bundle {
		return artifacts.Version{}, errors.New("a bundle store is read-only")
	}
	if _, err := artifacts.Check(ctx, src, artifacts.CheckOptions{}); err != nil {
		return artifacts.Version{}, err
	}
	base := filepath.Join(s.root, id)
	next := 1
	if entries, err := os.ReadDir(base); err == nil {
		for _, e := range entries {
			if !e.IsDir() {
				continue
			}
			if n, err := strconv.Atoi(e.Name()); err == nil && n >= next {
				next = n + 1
			}
		}
	}
	if err := os.MkdirAll(base, 0o755); err != nil {
		return artifacts.Version{}, err
	}
	tmp, err := os.MkdirTemp(base, ".trebi-write-*")
	if err != nil {
		return artifacts.Version{}, err
	}
	defer os.RemoveAll(tmp) //nolint:errcheck // the rename removes it
	err = fs.WalkDir(src, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if p == "." {
			return nil
		}
		if d.IsDir() {
			return os.MkdirAll(filepath.Join(tmp, p), 0o755)
		}
		if artifacts.Skip(p) {
			return nil
		}
		raw, err := fs.ReadFile(src, p)
		if err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(tmp, p), raw, 0o644)
	})
	if err != nil {
		return artifacts.Version{}, err
	}
	dst := filepath.Join(base, strconv.Itoa(next))
	if err := os.Rename(tmp, dst); err != nil {
		return artifacts.Version{}, err
	}
	return s.versionOf(ctx, dst, id, next)
}

// versionDir gives the folder of version n of id, and its number. n 0 is
// the newest version.
func (s *Store) versionDir(id string, n int) (string, int, error) {
	if s.bundle {
		return s.root, 1, nil
	}
	base := filepath.Join(s.root, id)
	if n > 0 {
		dir := filepath.Join(base, strconv.Itoa(n))
		if info, err := os.Stat(dir); err != nil || !info.IsDir() {
			return "", 0, artifacts.ErrNotFound
		}
		return dir, n, nil
	}
	entries, err := os.ReadDir(base)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "", 0, artifacts.ErrNotFound
		}
		return "", 0, err
	}
	best := 0
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		if v, err := strconv.Atoi(e.Name()); err == nil && v > best {
			best = v
		}
	}
	if best == 0 {
		return "", 0, artifacts.ErrNotFound
	}
	return filepath.Join(base, strconv.Itoa(best)), best, nil
}

// versionOf reads the metadata of the version in dir.
func (s *Store) versionOf(ctx context.Context, dir, id string, n int) (artifacts.Version, error) {
	files := map[string][]byte{}
	err := fs.WalkDir(os.DirFS(dir), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if p != "." && (p == buildFolder || artifacts.Skip(p+"/")) {
				return fs.SkipDir
			}
			return nil
		}
		if artifacts.Skip(p) {
			return nil
		}
		raw, err := fs.ReadFile(os.DirFS(dir), p)
		if err != nil {
			return err
		}
		files[p] = raw
		return nil
	})
	if err != nil {
		return artifacts.Version{}, err
	}
	paths := make([]string, 0, len(files))
	for p := range files {
		paths = append(paths, p)
	}
	slices.Sort(paths)
	var m *artifacts.Manifest
	if raw, ok := files[artifacts.ManifestPath]; ok {
		parsed, errs := artifacts.ParseManifest(raw)
		if len(errs) > 0 {
			return artifacts.Version{}, &artifacts.InvalidError{Fields: errs}
		}
		m = parsed
	}
	entry, err := artifacts.ResolveEntry(paths, m)
	if err != nil {
		return artifacts.Version{}, err
	}
	var kind artifacts.Kind
	if m != nil {
		kind = m.Type
	} else {
		head := files[entry]
		if len(head) > 4096 {
			head = head[:4096]
		}
		kind, _ = artifacts.DetectKind(entry, head)
		if artifacts.IsJSXEntry(entry) {
			kind = artifacts.KindApp
		}
	}
	v := artifacts.Version{ArtifactID: id, N: n, Kind: kind, Title: id, Entry: entry, Manifest: m}
	if m != nil {
		for name := range m.Datasets {
			v.Datasets = append(v.Datasets, name)
		}
		slices.Sort(v.Datasets)
	}
	return v, nil
}

// LoadBuild reads the React build of version n of id. ok is false when the
// version has no build.
func (s *Store) LoadBuild(ctx context.Context, id string, n int) (artifacts.Build, bool, error) {
	dir, _, err := s.versionDir(id, n)
	if err != nil {
		return artifacts.Build{}, false, err
	}
	raw, err := os.ReadFile(filepath.Join(dir, buildFolder, "build.json"))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return artifacts.Build{}, false, nil
		}
		return artifacts.Build{}, false, err
	}
	var b artifacts.Build
	if err := json.Unmarshal(raw, &b); err != nil {
		return artifacts.Build{}, false, err
	}
	return b, true, nil
}

// SaveBuild writes the React build of version n of id.
func (s *Store) SaveBuild(ctx context.Context, id string, n int, b artifacts.Build) error {
	if s.bundle {
		return errors.New("a bundle store is read-only")
	}
	dir, _, err := s.versionDir(id, n)
	if err != nil {
		return err
	}
	folder := filepath.Join(dir, buildFolder)
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return err
	}
	raw, err := json.Marshal(b)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(folder, ".trebi-write-*")
	if err != nil {
		return err
	}
	name := tmp.Name()
	if _, err := tmp.Write(raw); err != nil {
		_ = tmp.Close()
		os.Remove(name) //nolint:errcheck // the write failed
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(name) //nolint:errcheck // the close failed
		return err
	}
	return os.Rename(name, filepath.Join(folder, "build.json"))
}
