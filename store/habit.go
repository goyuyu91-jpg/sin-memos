package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/google/uuid"
)

var ErrHabitNotFound = errors.New("habit not found")

type Habit struct {
	ID       string
	Title    string
	Notes    string
	Archived bool
}

// HabitLogEntry is a single check-in date for a habit.
type HabitLogEntry struct {
	HabitID string
	Date    string
}

func (s *Store) habitQuery(query string) string {
	return s.fitnessQuery(query)
}

func (s *Store) ListHabits(ctx context.Context, ownerID int32) ([]*Habit, error) {
	rows, err := s.driver.GetDB().QueryContext(ctx, s.habitQuery(
		"SELECT id, title, notes, archived FROM habit WHERE owner_id = ? ORDER BY created_ts, id"), ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	habits := []*Habit{}
	for rows.Next() {
		habit := &Habit{}
		if err := rows.Scan(&habit.ID, &habit.Title, &habit.Notes, &habit.Archived); err != nil {
			return nil, err
		}
		habits = append(habits, habit)
	}
	return habits, rows.Err()
}

func (s *Store) CreateHabit(ctx context.Context, ownerID int32, title, notes string) (*Habit, error) {
	habit := &Habit{ID: uuid.NewString(), Title: title, Notes: notes}
	_, err := s.driver.GetDB().ExecContext(ctx, s.habitQuery(
		"INSERT INTO habit (id, owner_id, title, notes) VALUES (?, ?, ?, ?)"),
		habit.ID, ownerID, title, notes)
	if err != nil {
		return nil, err
	}
	return habit, nil
}

func (s *Store) UpdateHabit(ctx context.Context, ownerID int32, id, title, notes string, archived bool) (*Habit, error) {
	result, err := s.driver.GetDB().ExecContext(ctx, s.habitQuery(
		"UPDATE habit SET title = ?, notes = ?, archived = ? WHERE id = ? AND owner_id = ?"),
		title, notes, archived, id, ownerID)
	if err != nil {
		return nil, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if affected == 0 {
		return nil, ErrHabitNotFound
	}
	return &Habit{ID: id, Title: title, Notes: notes, Archived: archived}, nil
}

// DeleteHabit removes the habit and all of its check-ins.
func (s *Store) DeleteHabit(ctx context.Context, ownerID int32, id string) error {
	if _, err := s.driver.GetDB().ExecContext(ctx, s.habitQuery(
		"DELETE FROM habit_log WHERE owner_id = ? AND habit_id = ?"), ownerID, id); err != nil {
		return err
	}
	result, err := s.driver.GetDB().ExecContext(ctx, s.habitQuery(
		"DELETE FROM habit WHERE id = ? AND owner_id = ?"), id, ownerID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrHabitNotFound
	}
	return nil
}

// ToggleHabitLog flips one habit-day and reports the new state.
func (s *Store) ToggleHabitLog(ctx context.Context, ownerID int32, habitID, date string) (bool, error) {
	var exists int
	if err := s.driver.GetDB().QueryRowContext(ctx, s.habitQuery(
		"SELECT COUNT(*) FROM habit WHERE id = ? AND owner_id = ?"), habitID, ownerID).Scan(&exists); err != nil {
		return false, err
	}
	if exists == 0 {
		return false, ErrHabitNotFound
	}
	var id string
	err := s.driver.GetDB().QueryRowContext(ctx, s.habitQuery(
		"SELECT id FROM habit_log WHERE owner_id = ? AND habit_id = ? AND log_date = ?"),
		ownerID, habitID, date).Scan(&id)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return false, err
	}
	if id != "" {
		_, err = s.driver.GetDB().ExecContext(ctx, s.habitQuery(
			"DELETE FROM habit_log WHERE id = ? AND owner_id = ?"), id, ownerID)
		return false, err
	}
	_, err = s.driver.GetDB().ExecContext(ctx, s.habitQuery(
		"INSERT INTO habit_log (id, owner_id, habit_id, log_date) VALUES (?, ?, ?, ?)"),
		uuid.NewString(), ownerID, habitID, date)
	return true, err
}

// ListHabitLogsByOwner returns all check-ins for streak calculations, newest first.
func (s *Store) ListHabitLogsByOwner(ctx context.Context, ownerID int32) ([]*HabitLogEntry, error) {
	rows, err := s.driver.GetDB().QueryContext(ctx, s.habitQuery(
		"SELECT habit_id, log_date FROM habit_log WHERE owner_id = ? ORDER BY log_date DESC"), ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entries := []*HabitLogEntry{}
	for rows.Next() {
		entry := &HabitLogEntry{}
		if err := rows.Scan(&entry.HabitID, &entry.Date); err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

func (s *Store) ListHabitLogs(ctx context.Context, ownerID int32, habitID, startDay, endDay string) ([]string, error) {
	var exists int
	if err := s.driver.GetDB().QueryRowContext(ctx, s.habitQuery(
		"SELECT COUNT(*) FROM habit WHERE id = ? AND owner_id = ?"), habitID, ownerID).Scan(&exists); err != nil {
		return nil, err
	}
	if exists == 0 {
		return nil, ErrHabitNotFound
	}
	rows, err := s.driver.GetDB().QueryContext(ctx, s.habitQuery(
		"SELECT log_date FROM habit_log WHERE owner_id = ? AND habit_id = ? AND log_date >= ? AND log_date <= ? ORDER BY log_date"),
		ownerID, habitID, startDay, endDay)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	dates := []string{}
	for rows.Next() {
		var date string
		if err := rows.Scan(&date); err != nil {
			return nil, err
		}
		dates = append(dates, date)
	}
	return dates, rows.Err()
}
