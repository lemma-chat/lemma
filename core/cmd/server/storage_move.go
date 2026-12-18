package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/sync/errgroup"

	"github.com/comamessenger/comamessenger/core/internal/config"
	"github.com/comamessenger/comamessenger/core/internal/database"
	"github.com/comamessenger/comamessenger/core/internal/storage"
)

type moveFile struct {
	key, mime string
	size      int64
	sum       [32]byte
}

// Copy only missing keys. A conflicting object is an error, never overwritten.
// Reading the destination back is mandatory even on a resumed migration.
func copyAndCheck(ctx context.Context, src, dst storage.BlobStore, f moveFile) error {
	r, meta, err := dst.Open(ctx, f.key)
	if errors.Is(err, storage.ErrNotFound) {
		local, info, sourceErr := src.Open(ctx, f.key)
		if sourceErr != nil {
			return sourceErr
		}
		defer local.Close()
		if info.Size != f.size {
			return storage.ErrSizeMismatch
		}
		if _, err := dst.Put(ctx, storage.PutRequest{Key: f.key, ContentType: f.mime, Size: f.size, Body: local, ExpectedSHA256: &f.sum}); err != nil {
			return err
		}
		r, meta, err = dst.Open(ctx, f.key)
	}
	if err != nil {
		return err
	}
	defer r.Close()
	if meta.Size != f.size || meta.ContentType != f.mime {
		return fmt.Errorf("destination metadata mismatch")
	}
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(r, f.size+1))
	if err != nil {
		return err
	}
	if n != f.size || [32]byte(h.Sum(nil)) != f.sum {
		return storage.ErrChecksumMismatch
	}
	return nil
}

// stage copies while the source is live. commit runs with Core stopped, locks
// the manifest, catches up and verifies it again before changing any rows.
func moveLocalFiles(cfg config.Config, mode string) error {
	if cfg.Storage.Driver != "s3" || (mode != "stage" && mode != "commit") {
		return fmt.Errorf("expected local-to-s3 stage|commit with an S3 destination")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	src, err := storage.NewLocalBlobStore(cfg.Storage.LocalPath, 0)
	if err != nil {
		return err
	}
	dst, err := storage.NewS3BlobStore(ctx, storage.S3Options(cfg.S3))
	if err != nil {
		return err
	}
	if err = dst.CheckBucket(ctx); err != nil {
		return err
	}
	pool, err := database.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	if mode == "commit" {
		if _, err = tx.Exec(ctx, "LOCK TABLE files, file_uploads IN SHARE ROW EXCLUSIVE MODE NOWAIT"); err != nil {
			return err
		}
	}
	var unsafe bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM files WHERE
		status='pending' OR (status <> 'deleted' AND ready_at IS NOT NULL AND status <> 'ready')
		OR (status='ready' AND (sha256 IS NULL OR storage_driver <> 'local')))
		OR EXISTS(SELECT 1 FROM file_uploads WHERE status IN ('active','uploading'))`).Scan(&unsafe)
	if err != nil {
		return err
	}
	if unsafe {
		return fmt.Errorf("pending uploads, incomplete checksums or mixed storage; refusing migration")
	}
	rows, err := tx.Query(ctx, "SELECT storage_key,mime,size,sha256 FROM files WHERE status='ready' ORDER BY id")
	if err != nil {
		return err
	}
	manifest, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (moveFile, error) {
		var f moveFile
		var sum []byte
		err := r.Scan(&f.key, &f.mime, &f.size, &sum)
		if err != nil {
			return f, err
		}
		if len(sum) != 32 {
			return f, storage.ErrChecksumMismatch
		}
		copy(f.sum[:], sum)
		return f, nil
	})
	if err != nil {
		return err
	}
	if len(manifest) == 0 {
		return fmt.Errorf("empty source manifest")
	}
	group, checkCtx := errgroup.WithContext(ctx)
	group.SetLimit(5)
	for _, f := range manifest {
		group.Go(func() error { return copyAndCheck(checkCtx, src, dst, f) })
	}
	if err = group.Wait(); err != nil {
		return err
	}
	if mode == "commit" {
		tag, err := tx.Exec(ctx, `UPDATE files SET storage_driver='s3',bucket=$1 WHERE status='ready' AND storage_driver='local'`, cfg.S3.Bucket)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != int64(len(manifest)) {
			return fmt.Errorf("file manifest changed")
		}
		if err = tx.Commit(ctx); err != nil {
			return err
		}
	}
	fmt.Fprintf(os.Stdout, "local-to-s3 %s: verified %d objects by size, MIME and SHA-256\n", mode, len(manifest))
	return nil
}
