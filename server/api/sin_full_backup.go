package api

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"time"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	apipb "github.com/usememos/memos/proto/gen/api"
	"github.com/usememos/memos/store"
)

const sinFullBackupFormat = "sin-full-backup"

var errInvalidSinFullBackupData = errors.New("invalid sin-backup data")

var sinFullBackupRequiredKeys = []string{
	"format",
	"version",
	"exportedAt",
	"range",
	"fitnessCatalog",
	"accountingEntries",
	"fitnessWorkouts",
	"fitnessMeals",
	"scheduleTodos",
	"scheduleEvents",
	"habits",
	"habitLogs",
	"bodyMetrics",
	"assetAccounts",
	"assetSnapshots",
	"memos",
	"sinPreferences",
}

type sinFullBackupMeta struct {
	Format       string `json:"format"`
	Version      int    `json:"version"`
	CreatedAt    string `json:"created_at"`
	DataSHA256   string `json:"data_sha256"`
	DataBytes    int64  `json:"data_bytes"`
	FileCount    int    `json:"file_count"`
	SkippedCount int    `json:"skipped_count"`
	TotalBytes   int64  `json:"total_bytes"`
}

// validateSinFullBackupData enforces the same structural rules as the N40
// client-side integrity check, but on the server before any bytes are packed.
func validateSinFullBackupData(data []byte) error {
	if len(data) == 0 || len(data) > maxSinBackupBytes {
		return fmt.Errorf("%w: size must be 1 byte to 32 MiB", errInvalidSinFullBackupData)
	}
	var payload map[string]json.RawMessage
	if err := json.Unmarshal(data, &payload); err != nil {
		return fmt.Errorf("%w: not valid JSON", errInvalidSinFullBackupData)
	}
	var format string
	if raw, ok := payload["format"]; ok {
		if err := json.Unmarshal(raw, &format); err != nil {
			format = ""
		}
	}
	if format != "sin-backup" {
		return fmt.Errorf("%w: format must be sin-backup", errInvalidSinFullBackupData)
	}
	var version int
	if raw, ok := payload["version"]; ok {
		if err := json.Unmarshal(raw, &version); err != nil {
			version = 0
		}
	}
	if version != 3 {
		return fmt.Errorf("%w: version must be 3", errInvalidSinFullBackupData)
	}
	for _, key := range sinFullBackupRequiredKeys {
		if _, ok := payload[key]; !ok {
			return fmt.Errorf("%w: missing %s", errInvalidSinFullBackupData, key)
		}
	}
	return nil
}

// buildSinFullBackup merges the client-built sin-backup JSON and every
// attachment into a single ZIP: bundle.json + data.json + manifest.json + files/*.
func buildSinFullBackup(ctx context.Context, dataJSON []byte, attachments []*store.Attachment, open func(context.Context, *store.Attachment) (io.ReadCloser, error), now time.Time) ([]byte, sinFullBackupMeta, error) {
	var meta sinFullBackupMeta
	if err := validateSinFullBackupData(dataJSON); err != nil {
		return nil, meta, err
	}
	var buffer bytes.Buffer
	archive := zip.NewWriter(&buffer)
	manifest, err := writeSinAttachmentEntries(ctx, archive, attachments, open, now, maxSinAttachmentBackupBytes)
	if err != nil {
		return nil, meta, err
	}
	dataWriter, err := archive.Create("data.json")
	if err != nil {
		return nil, meta, err
	}
	if _, err := dataWriter.Write(dataJSON); err != nil {
		return nil, meta, err
	}
	digest := sha256.Sum256(dataJSON)
	meta = sinFullBackupMeta{
		Format:       sinFullBackupFormat,
		Version:      1,
		CreatedAt:    now.UTC().Format(time.RFC3339),
		DataSHA256:   hex.EncodeToString(digest[:]),
		DataBytes:    int64(len(dataJSON)),
		FileCount:    manifest.FileCount,
		SkippedCount: manifest.SkippedCount,
		TotalBytes:   manifest.TotalBytes,
	}
	bundleJSON, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return nil, meta, err
	}
	bundleWriter, err := archive.Create("bundle.json")
	if err != nil {
		return nil, meta, err
	}
	if _, err := bundleWriter.Write(bundleJSON); err != nil {
		return nil, meta, err
	}
	if err := archive.Close(); err != nil {
		return nil, meta, err
	}
	return buffer.Bytes(), meta, nil
}

// verifySinFullBackup re-opens the finished bundle and checks every part:
// bundle.json metadata, data.json checksum, and the full attachment manifest.
func verifySinFullBackup(data []byte, expected sinFullBackupMeta) error {
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return err
	}
	entries := make(map[string]bool)
	for _, file := range reader.File {
		entries[file.Name] = true
	}
	if !entries["bundle.json"] {
		return errors.New("full backup is missing bundle.json")
	}
	if !entries["data.json"] {
		return errors.New("full backup is missing data.json")
	}
	bundleFile, err := reader.Open("bundle.json")
	if err != nil {
		return err
	}
	var meta sinFullBackupMeta
	decodeErr := json.NewDecoder(bundleFile).Decode(&meta)
	closeErr := bundleFile.Close()
	if decodeErr != nil {
		return decodeErr
	}
	if closeErr != nil {
		return closeErr
	}
	if meta.Format != sinFullBackupFormat || meta.Version != 1 {
		return fmt.Errorf("unexpected full backup header %q v%d", meta.Format, meta.Version)
	}
	if meta.DataSHA256 != expected.DataSHA256 || meta.DataBytes != expected.DataBytes ||
		meta.FileCount != expected.FileCount || meta.SkippedCount != expected.SkippedCount ||
		meta.TotalBytes != expected.TotalBytes || meta.CreatedAt != expected.CreatedAt {
		return errors.New("bundle.json does not match the exported backup metadata")
	}
	dataFile, err := reader.Open("data.json")
	if err != nil {
		return err
	}
	hash := sha256.New()
	written, copyErr := io.Copy(hash, dataFile)
	closeErr = dataFile.Close()
	if copyErr != nil {
		return copyErr
	}
	if closeErr != nil {
		return closeErr
	}
	if written != meta.DataBytes {
		return fmt.Errorf("data.json has %d bytes, bundle expects %d", written, meta.DataBytes)
	}
	if hex.EncodeToString(hash.Sum(nil)) != meta.DataSHA256 {
		return errors.New("data.json checksum mismatch")
	}
	manifestFile, err := reader.Open("manifest.json")
	if err != nil {
		return err
	}
	var manifest sinAttachmentBackupManifest
	decodeErr = json.NewDecoder(manifestFile).Decode(&manifest)
	closeErr = manifestFile.Close()
	if decodeErr != nil {
		return decodeErr
	}
	if closeErr != nil {
		return closeErr
	}
	if err := verifySinAttachmentBackupReader(reader, manifest); err != nil {
		return fmt.Errorf("attachment part failed verification: %w", err)
	}
	return nil
}

func (s *APIService) ExportSinFullBackup(ctx context.Context, request *apipb.ExportSinFullBackupRequest) (*apipb.ExportSinFullBackupResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	dataJSON := []byte(request.GetContent())
	if err := validateSinFullBackupData(dataJSON); err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid Sin backup: %v", err)
	}
	attachments, err := s.Store.ListAttachments(ctx, &store.FindAttachment{CreatorID: &user.ID, SkipDefaultLimit: true})
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list attachments: %v", err)
	}
	now := time.Now()
	content, meta, err := buildSinFullBackup(ctx, dataJSON, attachments, s.openAttachmentContent, now)
	if errors.Is(err, errSinAttachmentBackupTooLarge) {
		return nil, status.Error(codes.FailedPrecondition, "附件超过 128 MiB，请分批导出或扩容后再备份")
	}
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to export full backup: %v", err)
	}
	if err := verifySinFullBackup(content, meta); err != nil {
		return nil, status.Errorf(codes.Internal, "full backup failed integrity verification: %v", err)
	}
	return &apipb.ExportSinFullBackupResponse{
		Filename:     fmt.Sprintf("sin-full-backup-%s.zip", now.Format("20060102")),
		Content:      content,
		DataBytes:    meta.DataBytes,
		FileCount:    int32(meta.FileCount),
		TotalBytes:   meta.TotalBytes,
		SkippedCount: int32(meta.SkippedCount),
	}, nil
}
