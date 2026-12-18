package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"testing"

	"github.com/comamessenger/comamessenger/core/internal/storage"
)

type moveTarget struct {
	storage.BlobStore
	content []byte
	mime    string
	writes  int
}

func (s *moveTarget) Open(_ context.Context, _ string) (io.ReadCloser, storage.Blob, error) {
	if s.content == nil {
		return nil, storage.Blob{}, storage.ErrNotFound
	}
	return io.NopCloser(bytes.NewReader(s.content)), storage.Blob{Size: int64(len(s.content)), ContentType: s.mime}, nil
}

func (s *moveTarget) Put(_ context.Context, in storage.PutRequest) (storage.Blob, error) {
	s.writes++
	s.mime = in.ContentType
	data, err := io.ReadAll(in.Body)
	s.content = data
	return storage.Blob{}, err
}

func TestCopyAndCheck(t *testing.T) {
	ctx := t.Context()
	src, err := storage.NewLocalBlobStore(t.TempDir(), 0)
	if err != nil {
		t.Fatal(err)
	}
	data := []byte("original")
	f := moveFile{key: "objects/test", mime: "text/plain", size: int64(len(data)), sum: sha256.Sum256(data)}
	dst := &moveTarget{}
	if err := copyAndCheck(ctx, src, dst, f); !errors.Is(err, storage.ErrNotFound) {
		t.Fatalf("missing local file: %v", err)
	}
	if _, err := src.Put(ctx, storage.PutRequest{Key: f.key, Size: f.size, Body: bytes.NewReader(data)}); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := copyAndCheck(ctx, src, dst, f); err != nil {
			t.Fatal(err)
		}
	}
	dst.content[0] ^= 1
	if err := copyAndCheck(ctx, src, dst, f); !errors.Is(err, storage.ErrChecksumMismatch) {
		t.Fatalf("corrupt destination: %v", err)
	}
	dst.mime = "image/png"
	if err := copyAndCheck(ctx, src, dst, f); err == nil {
		t.Fatal("accepted incorrect media type")
	}
	if dst.writes != 1 {
		t.Fatalf("wrote destination %d times", dst.writes)
	}
}
