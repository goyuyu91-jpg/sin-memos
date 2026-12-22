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

func TestSinAttachmentBackupZIPAndManifest(t *testing.T) {
	content := []byte("N35 attachment content")
	memoUID := "memo-1"
	attachments := []*store.Attachment{
		{UID: "file-1", Filename: "../报告.txt", Type: "text/plain", Blob: content, MemoUID: &memoUID, CreatedTs: 100},
		{UID: "external-1", Filename: "website", Type: "text/uri-list", StorageType: storepb.AttachmentStorageType_EXTERNAL, Reference: "https://example.com"},
	}
	open := func(_ context.Context, attachment *store.Attachment) (io.ReadCloser, error) {
		return io.NopCloser(bytes.NewReader(attachment.Blob)), nil
	}
	data, manifest, err := buildSinAttachmentBackup(context.Background(), attachments, open, time.Unix(1000, 0), 1024)
	if err != nil {
		t.Fatal(err)
	}
	if manifest.FileCount != 1 || manifest.SkippedCount != 1 || manifest.TotalBytes != int64(len(content)) {
		t.Fatalf("unexpected manifest counts: %#v", manifest)
	}
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	if len(reader.File) != 2 {
		t.Fatalf("expected one attachment and manifest, got %d", len(reader.File))
	}
	file, err := reader.Open("files/file-1/报告.txt")
	if err != nil {
		t.Fatal(err)
	}
	actual, err := io.ReadAll(file)
	file.Close()
	if err != nil || !bytes.Equal(actual, content) {
		t.Fatalf("attachment content mismatch: %q %v", actual, err)
	}
	manifestFile, err := reader.Open("manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	var decoded sinAttachmentBackupManifest
	if err := json.NewDecoder(manifestFile).Decode(&decoded); err != nil {
		t.Fatal(err)
	}
	manifestFile.Close()
	hash := sha256.Sum256(content)
	if decoded.Files[1].SHA256 != hex.EncodeToString(hash[:]) || decoded.Files[1].MemoUID != memoUID {
		t.Fatalf("checksum or memo relation missing: %#v", decoded.Files[1])
	}
	if decoded.Files[0].Status != "external-link" || decoded.Files[0].ExternalURL != "https://example.com" {
		t.Fatalf("external link should be documented but not fetched: %#v", decoded.Files[0])
	}
	if err := verifySinAttachmentBackup(data, manifest); err != nil {
		t.Fatalf("attachment backup should pass integrity verification: %v", err)
	}
}

func TestSinAttachmentBackupVerificationDetectsTampering(t *testing.T) {
	content := []byte("N41 attachment content")
	attachments := []*store.Attachment{{UID: "file-1", Filename: "report.txt", Blob: content}}
	open := func(_ context.Context, attachment *store.Attachment) (io.ReadCloser, error) {
		return io.NopCloser(bytes.NewReader(attachment.Blob)), nil
	}
	data, manifest, err := buildSinAttachmentBackup(context.Background(), attachments, open, time.Unix(1000, 0), 1024)
	if err != nil {
		t.Fatal(err)
	}
	manifest.Files[0].SHA256 = "tampered"
	if err := verifySinAttachmentBackup(data, manifest); err == nil {
		t.Fatal("a tampered checksum must fail verification")
	}
}

func TestSinAttachmentBackupLimit(t *testing.T) {
	attachments := []*store.Attachment{{UID: "file-1", Filename: "large.bin", Blob: []byte("12345")}}
	open := func(_ context.Context, attachment *store.Attachment) (io.ReadCloser, error) {
		return io.NopCloser(bytes.NewReader(attachment.Blob)), nil
	}
	_, _, err := buildSinAttachmentBackup(context.Background(), attachments, open, time.Now(), 4)
	if !errors.Is(err, errSinAttachmentBackupTooLarge) {
		t.Fatalf("expected size limit error, got %v", err)
	}
}

func TestSinAttachmentBackupFailsOnReadError(t *testing.T) {
	attachments := []*store.Attachment{{UID: "file-1", Filename: "missing.bin"}}
	open := func(context.Context, *store.Attachment) (io.ReadCloser, error) {
		return nil, errors.New("missing")
	}
	if _, _, err := buildSinAttachmentBackup(context.Background(), attachments, open, time.Now(), 1024); err == nil {
		t.Fatal("a missing attachment must fail the whole export")
	}
}
