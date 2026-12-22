package api

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const testSinBackupPayload = `{"format":"sin-backup","version":3,"memos":[]}`

func TestSinBackupAutomaticDeduplication(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 11, 22, 8, 0, 0, 0, time.UTC)
	first, err := createSinBackupFile(dir, testSinBackupPayload, true, now)
	if err != nil {
		t.Fatal(err)
	}
	second, err := createSinBackupFile(dir, `{"format":"sin-backup","version":3,"memos":[1]}`, true, now.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if first.Name != second.Name {
		t.Fatalf("automatic backup should be deduplicated: %q != %q", first.Name, second.Name)
	}
	files, err := listSinBackupFiles(dir)
	if err != nil || len(files) != 1 {
		t.Fatalf("expected one deduplicated file, got %#v, %v", files, err)
	}
	manual, err := createSinBackupFile(dir, testSinBackupPayload, false, now.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if manual.Automatic || manual.Name == first.Name {
		t.Fatalf("manual backup must create a distinct snapshot: %#v", manual)
	}
}

func TestSinBackupRetention(t *testing.T) {
	dir := t.TempDir()
	start := time.Date(2026, 1, 1, 8, 0, 0, 0, time.UTC)
	latest := make([]string, 0, 7)
	for day := 0; day < 70; day++ {
		file, err := createSinBackupFile(dir, testSinBackupPayload, true, start.AddDate(0, 0, day))
		if err != nil {
			t.Fatal(err)
		}
		latest = append(latest, file.Name)
		if len(latest) > 7 {
			latest = latest[1:]
		}
	}
	files, err := listSinBackupFiles(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(files) < 7 || len(files) > 23 {
		t.Fatalf("retention should keep between 7 and 23 files, got %d", len(files))
	}
	for index, name := range latest {
		found := false
		for _, file := range files {
			if file.Name == name {
				found = true
				break
			}
		}
		if !found {
			t.Fatalf("recent backup %d %q was pruned", index, name)
		}
	}
}

func TestSinBackupValidationAndAtomicWrite(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 11, 22, 8, 0, 0, 0, time.UTC)
	for _, content := range []string{"", "not-json", `{"format":"other"}`, strings.Repeat("x", maxSinBackupBytes+1)} {
		if _, err := createSinBackupFile(dir, content, true, now); err == nil {
			t.Fatalf("expected invalid content to be rejected: %.30s", content)
		}
	}
	file, err := createSinBackupFile(dir, testSinBackupPayload, true, now)
	if err != nil {
		t.Fatal(err)
	}
	_, content, err := readSinBackupFile(dir, file.Name)
	if err != nil || content != testSinBackupPayload {
		t.Fatalf("round trip failed: %v", err)
	}
	if _, _, err := readSinBackupFile(dir, "../memos_prod.db"); err == nil {
		t.Fatal("path traversal must be rejected")
	}
	matches, err := filepath.Glob(filepath.Join(dir, "*.tmp"))
	if err != nil || len(matches) != 0 {
		t.Fatalf("temporary files should be cleaned up: %v %v", matches, err)
	}
	info, err := os.Stat(filepath.Join(dir, file.Name))
	if err != nil || info.Size() != int64(len(testSinBackupPayload)) {
		t.Fatalf("unexpected file metadata: %v %v", info, err)
	}
}
