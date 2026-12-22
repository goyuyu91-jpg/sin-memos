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
	"path/filepath"
	"sort"
	"strings"
	"time"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	apipb "github.com/usememos/memos/proto/gen/api"
	storepb "github.com/usememos/memos/proto/gen/store"
	"github.com/usememos/memos/store"
)

const maxSinAttachmentBackupBytes = 128 << 20

var errSinAttachmentBackupTooLarge = errors.New("attachment backup exceeds 128 MiB")

type sinAttachmentBackupEntry struct {
	UID         string `json:"uid"`
	Path        string `json:"path,omitempty"`
	Filename    string `json:"filename"`
	Type        string `json:"type"`
	Size        int64  `json:"size"`
	SHA256      string `json:"sha256,omitempty"`
	MemoUID     string `json:"memo_uid,omitempty"`
	CreatedAt   string `json:"created_at"`
	Storage     string `json:"storage"`
	Status      string `json:"status"`
	ExternalURL string `json:"external_url,omitempty"`
}

type sinAttachmentBackupManifest struct {
	Format       string                     `json:"format"`
	Version      int                        `json:"version"`
	ExportedAt   string                     `json:"exported_at"`
	FileCount    int                        `json:"file_count"`
	TotalBytes   int64                      `json:"total_bytes"`
	SkippedCount int                        `json:"skipped_count"`
	Files        []sinAttachmentBackupEntry `json:"files"`
}

func safeSinAttachmentFilename(filename string) string {
	name := filepath.Base(strings.ReplaceAll(filename, "\\", "/"))
	name = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return '_'
		}
		return r
	}, name)
	if name == "" || name == "." || name == "/" {
		return "attachment"
	}
	return name
}

func writeSinAttachmentToZip(ctx context.Context, archive *zip.Writer, attachment *store.Attachment, open func(context.Context, *store.Attachment) (io.ReadCloser, error), remaining int64) (int64, string, error) {
	reader, err := open(ctx, attachment)
	if err != nil {
		return 0, "", err
	}
	path := fmt.Sprintf("files/%s/%s", attachment.UID, safeSinAttachmentFilename(attachment.Filename))
	writer, err := archive.Create(path)
	if err != nil {
		reader.Close()
		return 0, "", err
	}
	hash := sha256.New()
	written, copyErr := io.Copy(io.MultiWriter(writer, hash), io.LimitReader(reader, remaining+1))
	closeErr := reader.Close()
	if copyErr != nil {
		return 0, "", copyErr
	}
	if closeErr != nil {
		return 0, "", closeErr
	}
	if written > remaining {
		return 0, "", errSinAttachmentBackupTooLarge
	}
	return written, hex.EncodeToString(hash.Sum(nil)), nil
}

// writeSinAttachmentEntries writes the attachment files and manifest.json into the given ZIP writer.
func writeSinAttachmentEntries(ctx context.Context, archive *zip.Writer, attachments []*store.Attachment, open func(context.Context, *store.Attachment) (io.ReadCloser, error), now time.Time, maxBytes int64) (sinAttachmentBackupManifest, error) {
	manifest := sinAttachmentBackupManifest{
		Format:     "sin-attachment-backup",
		Version:    1,
		ExportedAt: now.UTC().Format(time.RFC3339),
		Files:      []sinAttachmentBackupEntry{},
	}
	ordered := append([]*store.Attachment(nil), attachments...)
	sort.Slice(ordered, func(i, j int) bool { return ordered[i].UID < ordered[j].UID })
	for _, attachment := range ordered {
		entry := sinAttachmentBackupEntry{
			UID:       attachment.UID,
			Filename:  attachment.Filename,
			Type:      attachment.Type,
			Size:      attachment.Size,
			CreatedAt: time.Unix(attachment.CreatedTs, 0).UTC().Format(time.RFC3339),
			Storage:   attachment.StorageType.String(),
		}
		if attachment.MemoUID != nil {
			entry.MemoUID = *attachment.MemoUID
		}
		if attachment.StorageType == storepb.AttachmentStorageType_EXTERNAL {
			entry.Status = "external-link"
			entry.ExternalURL = attachment.Reference
			manifest.SkippedCount++
			manifest.Files = append(manifest.Files, entry)
			continue
		}
		written, checksum, err := writeSinAttachmentToZip(ctx, archive, attachment, open, maxBytes-manifest.TotalBytes)
		if err != nil {
			return manifest, err
		}
		entry.Path = fmt.Sprintf("files/%s/%s", attachment.UID, safeSinAttachmentFilename(attachment.Filename))
		entry.Size = written
		entry.SHA256 = checksum
		entry.Status = "stored"
		manifest.FileCount++
		manifest.TotalBytes += written
		manifest.Files = append(manifest.Files, entry)
	}
	manifestJSON, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return manifest, err
	}
	manifestWriter, err := archive.Create("manifest.json")
	if err != nil {
		return manifest, err
	}
	if _, err := manifestWriter.Write(manifestJSON); err != nil {
		return manifest, err
	}
	return manifest, nil
}

func buildSinAttachmentBackup(ctx context.Context, attachments []*store.Attachment, open func(context.Context, *store.Attachment) (io.ReadCloser, error), now time.Time, maxBytes int64) ([]byte, sinAttachmentBackupManifest, error) {
	var buffer bytes.Buffer
	archive := zip.NewWriter(&buffer)
	manifest, err := writeSinAttachmentEntries(ctx, archive, attachments, open, now, maxBytes)
	if err != nil {
		return nil, manifest, err
	}
	if err := archive.Close(); err != nil {
		return nil, manifest, err
	}
	return buffer.Bytes(), manifest, nil
}

// verifySinAttachmentBackupReader checks the attachment files and manifest inside an already-opened ZIP reader.
func verifySinAttachmentBackupReader(reader *zip.Reader, manifest sinAttachmentBackupManifest) error {
	entries := make(map[string]bool)
	counted := 0
	for _, file := range reader.File {
		entries[file.Name] = true
		if file.Name == "manifest.json" || strings.HasPrefix(file.Name, "files/") {
			counted++
		}
	}
	if !entries["manifest.json"] {
		return errors.New("attachment backup is missing manifest.json")
	}
	if counted != manifest.FileCount+1 {
		return fmt.Errorf("attachment backup has %d files, manifest expects %d", counted, manifest.FileCount+1)
	}
	stored := 0
	var totalBytes int64
	for _, entry := range manifest.Files {
		switch entry.Status {
		case "stored":
			if entry.Path == "" || !entries[entry.Path] {
				return fmt.Errorf("attachment %s is missing from the archive", entry.UID)
			}
			file, err := reader.Open(entry.Path)
			if err != nil {
				return err
			}
			hash := sha256.New()
			written, copyErr := io.Copy(hash, file)
			closeErr := file.Close()
			if copyErr != nil {
				return copyErr
			}
			if closeErr != nil {
				return closeErr
			}
			if written != entry.Size {
				return fmt.Errorf("attachment %s has %d bytes, manifest expects %d", entry.UID, written, entry.Size)
			}
			if hex.EncodeToString(hash.Sum(nil)) != entry.SHA256 {
				return fmt.Errorf("attachment %s checksum mismatch", entry.UID)
			}
			stored++
			totalBytes += written
		case "external-link":
			if entry.Path != "" && entries[entry.Path] {
				return fmt.Errorf("external attachment %s must not be stored in the archive", entry.UID)
			}
		default:
			return fmt.Errorf("attachment %s has unknown status %q", entry.UID, entry.Status)
		}
	}
	if stored != manifest.FileCount {
		return fmt.Errorf("attachment backup verified %d files, manifest expects %d", stored, manifest.FileCount)
	}
	if totalBytes != manifest.TotalBytes {
		return fmt.Errorf("attachment backup verified %d bytes, manifest expects %d", totalBytes, manifest.TotalBytes)
	}
	return nil
}

func verifySinAttachmentBackup(data []byte, manifest sinAttachmentBackupManifest) error {
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return err
	}
	return verifySinAttachmentBackupReader(reader, manifest)
}

func (s *APIService) ExportSinAttachmentBackup(ctx context.Context, _ *apipb.ExportSinAttachmentBackupRequest) (*apipb.ExportSinAttachmentBackupResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	attachments, err := s.Store.ListAttachments(ctx, &store.FindAttachment{CreatorID: &user.ID, SkipDefaultLimit: true})
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list attachments: %v", err)
	}
	now := time.Now()
	content, manifest, err := buildSinAttachmentBackup(ctx, attachments, s.openAttachmentContent, now, maxSinAttachmentBackupBytes)
	if errors.Is(err, errSinAttachmentBackupTooLarge) {
		return nil, status.Error(codes.FailedPrecondition, "附件超过 128 MiB，请分批导出或扩容后再备份")
	}
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to export attachment backup: %v", err)
	}
	if err := verifySinAttachmentBackup(content, manifest); err != nil {
		return nil, status.Errorf(codes.Internal, "attachment backup failed integrity verification: %v", err)
	}
	return &apipb.ExportSinAttachmentBackupResponse{
		Filename:     fmt.Sprintf("sin-attachments-%s.zip", now.Format("20060102")),
		Content:      content,
		FileCount:    int32(manifest.FileCount),
		TotalBytes:   manifest.TotalBytes,
		SkippedCount: int32(manifest.SkippedCount),
	}, nil
}
