package dirstore

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/trebi-ai/trebi-artifacts"
)

func TestDirStore(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	s, err := New(root)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := New(filepath.Join(root, "nope")); err == nil {
		t.Fatal("a missing root must fail")
	}
	// Put twice gives versions 1 and 2.
	ctx := context.Background()
	v1, err := s.Put(ctx, "a", fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<p>one</p>")}})
	if err != nil {
		t.Fatal(err)
	}
	if v1.N != 1 || v1.Entry != "index.html" || v1.Kind != "html" {
		t.Fatalf("v1 = %+v", v1)
	}
	if _, err := s.Put(ctx, "a", fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<p>two</p>")}}); err != nil {
		t.Fatal(err)
	}
	v2, err := s.Version(ctx, "a", 0)
	if err != nil || v2.N != 2 {
		t.Fatalf("newest = %+v, %v", v2, err)
	}
	rc, f, err := s.OpenFile(ctx, "a", 0, "index.html")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rc.Close() }()
	if f.SizeBytes != int64(len("<p>two</p>")) || f.MIME != "text/html; charset=utf-8" {
		t.Fatalf("file = %+v", f)
	}
	// A bad bundle writes nothing.
	if _, err := s.Put(ctx, "b", fstest.MapFS{"_t/x": &fstest.MapFile{Data: []byte("x")}}); err == nil {
		t.Fatal("a reserved path must fail")
	}
	if _, err := os.Stat(filepath.Join(root, "b")); !os.IsNotExist(err) {
		t.Fatalf("bad bundle wrote a folder: %v", err)
	}
	// NewBundle shows a changed file at once.
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<p>a</p>"), 0o644); err != nil {
		t.Fatal(err)
	}
	b := NewBundle(dir, "x")
	rc, _, err = b.OpenFile(ctx, "x", 0, "index.html")
	if err != nil {
		t.Fatal(err)
	}
	_ = rc.Close()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<p>b</p>"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, f, err = b.OpenFile(ctx, "x", 0, "index.html")
	if err != nil || f.SizeBytes != int64(len("<p>b</p>")) {
		t.Fatalf("changed file = %+v, %v", f, err)
	}
	if _, err := b.Put(ctx, "x", fstest.MapFS{}); err == nil {
		t.Fatal("a bundle store must refuse Put")
	}
	// The build cache.
	build := artifacts.Build{JS: []byte("x")}
	if err := s.SaveBuild(ctx, "a", 0, build); err != nil {
		t.Fatal(err)
	}
	got, ok, err := s.LoadBuild(ctx, "a", 0)
	if err != nil || !ok || string(got.JS) != "x" {
		t.Fatalf("build = %+v, %v, %v", got, ok, err)
	}
}
