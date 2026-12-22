package api

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	apipb "github.com/usememos/memos/proto/gen/api"
)

const (
	maxSinBackupBytes     = 32 << 20
	sinBackupRecentKeep   = 7
	sinBackupWeeklyKeep   = 4
	sinBackupMonthlyKeep  = 12
	sinAutoBackupInterval = 20 * time.Hour
)

var (
	sinBackupNamePattern = regexp.MustCompile(`^sin-(?:auto-)?backup-\d{8}-\d{6}\.\d{9}\.json$`)
	sinBackupMu          sync.Mutex
)

type sinBackupFile struct {
	Name      string
	CreatedAt time.Time
	SizeBytes int64
	Automatic bool
}

func (f sinBackupFile) proto() *apipb.SinBackup {
	return &apipb.SinBackup{
		Name:      f.Name,
		CreatedAt: f.CreatedAt.Format(time.RFC3339),
		SizeBytes: f.SizeBytes,
		Automatic: f.Automatic,
	}
}

func sinBackupTime(name string) (time.Time, error) {
	if !sinBackupNamePattern.MatchString(name) {
		return time.Time{}, fmt.Errorf("invalid backup name")
	}
	value := strings.TrimSuffix(strings.TrimPrefix(strings.TrimPrefix(name, "sin-backup-"), "sin-auto-backup-"), ".json")
	return time.Parse("20060102-150405.000000000", value)
}

func listSinBackupFiles(dir string) ([]sinBackupFile, error) {
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return []sinBackupFile{}, nil
	}
	if err != nil {
		return nil, err
	}
	files := []sinBackupFile{}
	for _, entry := range entries {
		if entry.IsDir() || !sinBackupNamePattern.MatchString(entry.Name()) {
			continue
		}
		createdAt, err := sinBackupTime(entry.Name())
		if err != nil {
			continue
		}
		info, err := entry.Info()
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		files = append(files, sinBackupFile{
			Name:      entry.Name(),
			CreatedAt: createdAt,
			SizeBytes: info.Size(),
			Automatic: strings.HasPrefix(entry.Name(), "sin-auto-backup-"),
		})
	}
	sort.Slice(files, func(i, j int) bool {
		if files[i].CreatedAt.Equal(files[j].CreatedAt) {
			return files[i].Name > files[j].Name
		}
		return files[i].CreatedAt.After(files[j].CreatedAt)
	})
	return files, nil
}

func validateSinBackupContent(content string) error {
	if len(content) == 0 || len(content) > maxSinBackupBytes {
		return fmt.Errorf("backup must contain 1 byte to 32 MiB")
	}
	var header struct {
		Format string `json:"format"`
	}
	if err := json.Unmarshal([]byte(content), &header); err != nil || header.Format != "sin-backup" {
		return fmt.Errorf("invalid Sin backup payload")
	}
	return nil
}

func pruneSinBackupFiles(dir string) error {
	files, err := listSinBackupFiles(dir)
	if err != nil {
		return err
	}
	keep := make(map[string]bool)
	weekSeen := make(map[string]bool)
	monthSeen := make(map[string]bool)
	weeksRetained := make(map[string]bool)
	monthsRetained := make(map[string]bool)
	for index, file := range files {
		year, week := file.CreatedAt.ISOWeek()
		weekKey := fmt.Sprintf("%04d-%02d", year, week)
		monthKey := file.CreatedAt.Format("2006-01")
		newWeek := !weekSeen[weekKey]
		newMonth := !monthSeen[monthKey]
		if index < sinBackupRecentKeep || (newWeek && len(weeksRetained) < sinBackupWeeklyKeep) || (newMonth && len(monthsRetained) < sinBackupMonthlyKeep) {
			keep[file.Name] = true
			if newWeek && len(weeksRetained) < sinBackupWeeklyKeep {
				weeksRetained[weekKey] = true
			}
			if newMonth && len(monthsRetained) < sinBackupMonthlyKeep {
				monthsRetained[monthKey] = true
			}
		}
		weekSeen[weekKey] = true
		monthSeen[monthKey] = true
	}
	for _, file := range files {
		if !keep[file.Name] {
			if err := os.Remove(filepath.Join(dir, file.Name)); err != nil && !os.IsNotExist(err) {
				return err
			}
		}
	}
	return nil
}

func createSinBackupFile(dir, content string, automatic bool, now time.Time) (sinBackupFile, error) {
	if err := validateSinBackupContent(content); err != nil {
		return sinBackupFile{}, err
	}
	files, err := listSinBackupFiles(dir)
	if err != nil {
		return sinBackupFile{}, err
	}
	if automatic && len(files) > 0 && now.Sub(files[0].CreatedAt) < sinAutoBackupInterval {
		return files[0], nil
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return sinBackupFile{}, err
	}
	prefix := "sin-backup-"
	if automatic {
		prefix = "sin-auto-backup-"
	}
	name := prefix + now.UTC().Format("20060102-150405.000000000") + ".json"
	temporary, err := os.CreateTemp(dir, ".sin-backup-*.tmp")
	if err != nil {
		return sinBackupFile{}, err
	}
	temporaryName := temporary.Name()
	defer os.Remove(temporaryName)
	if _, err := temporary.WriteString(content); err != nil {
		temporary.Close()
		return sinBackupFile{}, err
	}
	if err := temporary.Sync(); err != nil {
		temporary.Close()
		return sinBackupFile{}, err
	}
	if err := temporary.Close(); err != nil {
		return sinBackupFile{}, err
	}
	if err := os.Rename(temporaryName, filepath.Join(dir, name)); err != nil {
		return sinBackupFile{}, err
	}
	if err := pruneSinBackupFiles(dir); err != nil {
		slog.Warn("Sin backup was saved but retention cleanup failed", slog.String("error", err.Error()))
	}
	createdAt, _ := sinBackupTime(name)
	return sinBackupFile{Name: name, CreatedAt: createdAt, SizeBytes: int64(len(content)), Automatic: automatic}, nil
}

func readSinBackupFile(dir, name string) (sinBackupFile, string, error) {
	if !sinBackupNamePattern.MatchString(name) {
		return sinBackupFile{}, "", fmt.Errorf("invalid backup name")
	}
	path := filepath.Join(dir, name)
	info, err := os.Stat(path)
	if err != nil {
		return sinBackupFile{}, "", err
	}
	if !info.Mode().IsRegular() || info.Size() > maxSinBackupBytes {
		return sinBackupFile{}, "", fmt.Errorf("invalid backup file")
	}
	content, err := os.ReadFile(path)
	if err != nil {
		return sinBackupFile{}, "", err
	}
	createdAt, err := sinBackupTime(name)
	if err != nil {
		return sinBackupFile{}, "", err
	}
	file := sinBackupFile{Name: name, CreatedAt: createdAt, SizeBytes: info.Size(), Automatic: strings.HasPrefix(name, "sin-auto-backup-")}
	return file, string(content), nil
}

func (s *APIService) sinBackupDir(userID int32) string {
	return filepath.Join(s.Profile.Data, "sin-backups", fmt.Sprintf("user-%d", userID))
}

func (s *APIService) CreateSinBackup(ctx context.Context, request *apipb.CreateSinBackupRequest) (*apipb.SinBackup, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if err := validateSinBackupContent(request.GetContent()); err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid Sin backup: %v", err)
	}
	sinBackupMu.Lock()
	defer sinBackupMu.Unlock()
	file, err := createSinBackupFile(s.sinBackupDir(user.ID), request.GetContent(), request.GetAutomatic(), time.Now())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to save Sin backup: %v", err)
	}
	return file.proto(), nil
}

func (s *APIService) ListSinBackups(ctx context.Context, _ *apipb.ListSinBackupsRequest) (*apipb.ListSinBackupsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	files, err := listSinBackupFiles(s.sinBackupDir(user.ID))
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list Sin backups: %v", err)
	}
	response := &apipb.ListSinBackupsResponse{Backups: []*apipb.SinBackup{}}
	for _, file := range files {
		response.Backups = append(response.Backups, file.proto())
	}
	return response, nil
}

func (s *APIService) GetSinBackup(ctx context.Context, request *apipb.GetSinBackupRequest) (*apipb.GetSinBackupResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	file, content, err := readSinBackupFile(s.sinBackupDir(user.ID), request.GetName())
	if os.IsNotExist(err) {
		return nil, status.Error(codes.NotFound, "Sin backup not found")
	}
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "failed to read Sin backup: %v", err)
	}
	return &apipb.GetSinBackupResponse{Backup: file.proto(), Content: content}, nil
}
