package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
)

var (
	ErrFitnessNotFound      = errors.New("fitness item not found")
	ErrFitnessAlreadyExists = errors.New("fitness item already exists")
)

type FitnessGroup struct {
	ID        string
	Title     string
	Exercises []*FitnessExercise
}

type FitnessExercise struct {
	ID      string
	GroupID string
	Title   string
}

// fitnessQuery keeps this small catalog's SQL shared across the three drivers.
// All values are parameters; PostgreSQL alone needs numbered placeholders.
func (s *Store) fitnessQuery(query string) string {
	if s.profile.Driver != "postgres" {
		return query
	}
	var result strings.Builder
	index := 0
	for _, char := range query {
		if char == '?' {
			index++
			fmt.Fprintf(&result, "$%d", index)
		} else {
			result.WriteRune(char)
		}
	}
	return result.String()
}

func fitnessMutationError(err error) error {
	if err == nil {
		return nil
	}
	message := strings.ToLower(err.Error())
	if strings.Contains(message, "unique") || strings.Contains(message, "duplicate") {
		return ErrFitnessAlreadyExists
	}
	return err
}

func (s *Store) seedFitnessGroups(ctx context.Context, ownerID int32) error {
	defaults := []string{"胸", "肩", "背", "手臂", "腿"}
	query := "INSERT INTO fitness_group (id, owner_id, title, seed_key, sort_order) VALUES (?, ?, ?, ?, ?)"
	switch s.profile.Driver {
	case "mysql":
		query = "INSERT IGNORE INTO fitness_group (id, owner_id, title, seed_key, sort_order) VALUES (?, ?, ?, ?, ?)"
	case "postgres":
		query += " ON CONFLICT DO NOTHING"
	default:
		query = "INSERT OR IGNORE INTO fitness_group (id, owner_id, title, seed_key, sort_order) VALUES (?, ?, ?, ?, ?)"
	}
	query = s.fitnessQuery(query)
	for index, title := range defaults {
		if _, err := s.driver.GetDB().ExecContext(ctx, query, uuid.NewString(), ownerID, title, fmt.Sprintf("default_%d", index), index); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) ListFitnessGroups(ctx context.Context, ownerID int32) ([]*FitnessGroup, error) {
	if err := s.seedFitnessGroups(ctx, ownerID); err != nil {
		return nil, err
	}
	rows, err := s.driver.GetDB().QueryContext(ctx, s.fitnessQuery("SELECT id, title FROM fitness_group WHERE owner_id = ? ORDER BY sort_order, created_ts, id"), ownerID)
	if err != nil {
		return nil, err
	}
	groups := []*FitnessGroup{}
	byID := map[string]*FitnessGroup{}
	for rows.Next() {
		group := &FitnessGroup{Exercises: []*FitnessExercise{}}
		if err := rows.Scan(&group.ID, &group.Title); err != nil {
			rows.Close()
			return nil, err
		}
		groups = append(groups, group)
		byID[group.ID] = group
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	rows, err = s.driver.GetDB().QueryContext(ctx, s.fitnessQuery("SELECT id, group_id, title FROM fitness_exercise WHERE owner_id = ? ORDER BY created_ts, id"), ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		exercise := &FitnessExercise{}
		if err := rows.Scan(&exercise.ID, &exercise.GroupID, &exercise.Title); err != nil {
			return nil, err
		}
		if group := byID[exercise.GroupID]; group != nil {
			group.Exercises = append(group.Exercises, exercise)
		}
	}
	return groups, rows.Err()
}

func (s *Store) CreateFitnessGroup(ctx context.Context, ownerID int32, title string) (*FitnessGroup, error) {
	group := &FitnessGroup{ID: uuid.NewString(), Title: title, Exercises: []*FitnessExercise{}}
	_, err := s.driver.GetDB().ExecContext(ctx, s.fitnessQuery("INSERT INTO fitness_group (id, owner_id, title) VALUES (?, ?, ?)"), group.ID, ownerID, title)
	if err != nil {
		return nil, fitnessMutationError(err)
	}
	return group, nil
}

func (s *Store) UpdateFitnessGroup(ctx context.Context, ownerID int32, id, title string) (*FitnessGroup, error) {
	var existing string
	err := s.driver.GetDB().QueryRowContext(ctx, s.fitnessQuery("SELECT id FROM fitness_group WHERE id = ? AND owner_id = ?"), id, ownerID).Scan(&existing)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrFitnessNotFound
	}
	if err != nil {
		return nil, err
	}
	_, err = s.driver.GetDB().ExecContext(ctx, s.fitnessQuery("UPDATE fitness_group SET title = ? WHERE id = ? AND owner_id = ?"), title, id, ownerID)
	if err != nil {
		return nil, fitnessMutationError(err)
	}
	return &FitnessGroup{ID: id, Title: title, Exercises: []*FitnessExercise{}}, nil
}

func (s *Store) CreateFitnessExercise(ctx context.Context, ownerID int32, groupID, title string) (*FitnessExercise, error) {
	var found string
	err := s.driver.GetDB().QueryRowContext(ctx, s.fitnessQuery("SELECT id FROM fitness_group WHERE id = ? AND owner_id = ?"), groupID, ownerID).Scan(&found)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrFitnessNotFound
	}
	if err != nil {
		return nil, err
	}
	exercise := &FitnessExercise{ID: uuid.NewString(), GroupID: groupID, Title: title}
	_, err = s.driver.GetDB().ExecContext(ctx, s.fitnessQuery("INSERT INTO fitness_exercise (id, owner_id, group_id, title) VALUES (?, ?, ?, ?)"), exercise.ID, ownerID, groupID, title)
	if err != nil {
		return nil, fitnessMutationError(err)
	}
	return exercise, nil
}

func (s *Store) UpdateFitnessExercise(ctx context.Context, ownerID int32, id, title string) (*FitnessExercise, error) {
	var exercise FitnessExercise
	err := s.driver.GetDB().QueryRowContext(ctx, s.fitnessQuery("SELECT id, group_id FROM fitness_exercise WHERE id = ? AND owner_id = ?"), id, ownerID).Scan(&exercise.ID, &exercise.GroupID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrFitnessNotFound
	}
	if err != nil {
		return nil, err
	}
	_, err = s.driver.GetDB().ExecContext(ctx, s.fitnessQuery("UPDATE fitness_exercise SET title = ? WHERE id = ? AND owner_id = ?"), title, id, ownerID)
	if err != nil {
		return nil, fitnessMutationError(err)
	}
	exercise.Title = title
	return &exercise, nil
}
