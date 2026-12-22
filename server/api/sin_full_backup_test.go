package api

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"testing"
	"time"

	storepb "github.com/usememos/memos/proto/gen/store"
	"github.com/usememos/memos/store"
)

func testSinFullBackupJSON() []byte {
	payload := map[string]any{
		"format":            "sin-backup",
		"version":           3,
		"exportedAt":        "2026-11-22T00:00:00Z",
		"range":             map[string]any{"start": "2000-01-01", "end": "2026-11-22"},
		"fitnessCatalog":    []any{},
		"accountingEntries": []any{},
		"fitnessWorkouts":   []any{},
		"fitnessMeals":      []any{},
		"scheduleTodos":     []any{},
		"scheduleEvents":    []any{},
		"habits":            []any{},
		"habitLogs":         []any{},
		"bodyMetrics":       []any{},
		"assetAccounts":     []any{},
		"assetSnapshots":    []any{},
		"memos":             []any{},
		"sinPreferences":    []any{},
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		panic(err)
	}
	return encoded
}

func TestSinFullBackupBundle(t *testing.T) {
	content := []byte("N42 attachment content")
	memoUID := "memo-1"
	attachments := []*store.Attachment{
		{UID: "file-1", Filename: "photo.png", Type: "image/png", Blob: content, MemoUID: &memoUID, CreatedTs: 100},
		{UID: "external-1", Filename: "website", Type: "text/uri-list", StorageType: storepb.AttachmentStorageType_EXTERNAL, Reference: "https://example.com"},
	}
	open := func(_ context.Context, attachment *store.Attachment) (io.ReadCloser, error) {
		return io.NopCloser(bytes.NewReader(attachment.Blob)), nil
	}
	dataJSON := testSinFullBackupJSON()
	data, meta, err := buildSinFullBackup(context.Background(), dataJSON, attachments, open, time.Unix(1000, 0))
	if err != nil {
		t.Fatal(err)
	}
	if meta.FileCount != 1 || meta.SkippedCount != 1 || meta.TotalBytes != int64(len(content)) {
		t.Fatalf("unexpected bundle metadata: %#v", meta)
	}
	if meta.DataBytes != int64(len(dataJSON)) {
		t.Fatalf("unexpected data size: %d", meta.DataBytes)
	}
	if err := verifySinFullBackup(data, meta); err != nil {
		t.Fatalf("full backup should pass integrity verification: %v", err)
	}
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	dataFile, err := reader.Open("data.json")
	if err != nil {
		t.Fatal(err)
	}
	actual, err := io.ReadAll(dataFile)
	dataFile.Close()
	if err != nil || !bytes.Equal(actual, dataJSON) {
		t.Fatalf("data.json content mismatch: %q %v", actual, err)
	}
	bundleFile, err := reader.Open("bundle.json")
	if err != nil {
		t.Fatal(err)
	}
	var decoded sinFullBackupMeta
	if err := json.NewDecoder(bundleFile).Decode(&decoded); err != nil {
		t.Fatal(err)
	}
	bundleFile.Close()
	digest := sha256.Sum256(dataJSON)
	if decoded.Format != sinFullBackupFormat || decoded.Version != 1 || decoded.DataSHA256 != hex.EncodeToString(digest[:]) {
		t.Fatalf("unexpected bundle.json: %#v", decoded)
	}
}

func TestSinFullBackupRejectsInvalidData(t *testing.T) {
	open := func(context.Context, *store.Attachment) (io.ReadCloser, error) {
		return nil, errors.New("no attachments expected")
	}
	if _, _, err := buildSinFullBackup(context.Background(), []byte(`{"format":"other","version":3}`), nil, open, time.Now()); !errors.Is(err, errInvalidSinFullBackupData) {
		t.Fatalf("expected invalid data error for wrong format, got %v", err)
	}
	if _, _, err := buildSinFullBackup(context.Background(), []byte(`{"format":"sin-backup","version":2}`), nil, open, time.Now()); !errors.Is(err, errInvalidSinFullBackupData) {
		t.Fatalf("expected invalid data error for wrong version, got %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(testSinFullBackupJSON(), &payload); err != nil {
		t.Fatal(err)
	}
	delete(payload, "memos")
	encoded, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := buildSinFullBackup(context.Background(), encoded, nil, open, time.Now()); !errors.Is(err, errInvalidSinFullBackupData) {
		t.Fatalf("expected invalid data error for missing field, got %v", err)
	}
}

func TestSinFullBackupVerificationDetectsTampering(t *testing.T) {
	content := []byte("N42 tamper content")
	attachments := []*store.Attachment{{UID: "file-1", Filename: "photo.png", Blob: content}}
	open := func(_ context.Context, attachment *store.Attachment) (io.ReadCloser, error) {
		return io.NopCloser(bytes.NewReader(attachment.Blob)), nil
	}
	data, meta, err := buildSinFullBackup(context.Background(), testSinFullBackupJSON(), attachments, open, time.Unix(1000, 0))
	if err != nil {
		t.Fatal(err)
	}
	if err := verifySinFullBackup(data, meta); err != nil {
		t.Fatalf("fresh bundle should verify: %v", err)
	}
	tampered := meta
	tampered.DataSHA256 = "tampered"
	if err := verifySinFullBackup(data, tampered); err == nil {
		t.Fatal("a tampered data checksum must fail verification")
	}
	tampered = meta
	tampered.FileCount = 99
	if err := verifySinFullBackup(data, tampered); err == nil {
		t.Fatal("a tampered file count must fail verification")
	}
}
