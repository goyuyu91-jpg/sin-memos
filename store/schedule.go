package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/google/uuid"
)

var ErrScheduleNotFound = errors.New("schedule item not found")

type ScheduleTodo struct {
	ID       string
	Title    string
	Notes    string
	Day      string
	Start    *string
	End      *string
	Done     bool
	Priority int32
}

type ScheduleEvent struct {
	ID    string
	Title string
	Notes string
	Day   string
	Start string
	End   string
}

// scheduleQuery reuses the driver-portable placeholder rewrite from fitness.
func (s *Store) scheduleQuery(query string) string {
	return s.fitnessQuery(query)
}

func (s *Store) CreateScheduleTodo(ctx context.Context, ownerID int32, todo *ScheduleTodo) (*ScheduleTodo, error) {
	todo.ID = uuid.NewString()
	_, err := s.driver.GetDB().ExecContext(ctx, s.scheduleQuery(
		"INSERT INTO schedule_todo (id, owner_id, title, notes, day, start_time, end_time, completed, priority) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"),
		todo.ID, ownerID, todo.Title, todo.Notes, todo.Day, todo.Start, todo.End, todo.Done, todo.Priority)
	if err != nil {
		return nil, err
	}
	return todo, nil
}

func (s *Store) listScheduleTodos(ctx context.Context, ownerID int32, condition string, args ...any) ([]*ScheduleTodo, error) {
	query := "SELECT id, title, notes, day, start_time, end_time, completed, priority FROM schedule_todo WHERE owner_id = ?" + condition + " ORDER BY day, created_ts, id"
	rows, err := s.driver.GetDB().QueryContext(ctx, s.scheduleQuery(query), append([]any{ownerID}, args...)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	todos := []*ScheduleTodo{}
	for rows.Next() {
		todo := &ScheduleTodo{}
		var start, end sql.NullString
		if err := rows.Scan(&todo.ID, &todo.Title, &todo.Notes, &todo.Day, &start, &end, &todo.Done, &todo.Priority); err != nil {
			return nil, err
		}
		if start.Valid {
			value := start.String
			todo.Start = &value
		}
		if end.Valid {
			value := end.String
			todo.End = &value
		}
		todos = append(todos, todo)
	}
	return todos, rows.Err()
}

// ListScheduleTodos returns a user's todos on a single day.
func (s *Store) ListScheduleTodos(ctx context.Context, ownerID int32, day string) ([]*ScheduleTodo, error) {
	return s.listScheduleTodos(ctx, ownerID, " AND day = ?", day)
}

// ListScheduleTodosBetween returns a user's todos whose days fall within [start, end] inclusive.
func (s *Store) ListScheduleTodosBetween(ctx context.Context, ownerID int32, start, end string) ([]*ScheduleTodo, error) {
	return s.listScheduleTodos(ctx, ownerID, " AND day >= ? AND day <= ?", start, end)
}

func (s *Store) UpdateScheduleTodo(ctx context.Context, ownerID int32, todo *ScheduleTodo) (*ScheduleTodo, error) {
	result, err := s.driver.GetDB().ExecContext(ctx, s.scheduleQuery(
		"UPDATE schedule_todo SET title = ?, notes = ?, day = ?, start_time = ?, end_time = ?, completed = ?, priority = ? WHERE id = ? AND owner_id = ?"),
		todo.Title, todo.Notes, todo.Day, todo.Start, todo.End, todo.Done, todo.Priority, todo.ID, ownerID)
	if err != nil {
		return nil, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if affected == 0 {
		return nil, ErrScheduleNotFound
	}
	return todo, nil
}

func (s *Store) DeleteScheduleTodo(ctx context.Context, ownerID int32, id string) error {
	result, err := s.driver.GetDB().ExecContext(ctx, s.scheduleQuery("DELETE FROM schedule_todo WHERE id = ? AND owner_id = ?"), id, ownerID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrScheduleNotFound
	}
	return nil
}

func (s *Store) CreateScheduleEvent(ctx context.Context, ownerID int32, event *ScheduleEvent) (*ScheduleEvent, error) {
	event.ID = uuid.NewString()
	_, err := s.driver.GetDB().ExecContext(ctx, s.scheduleQuery(
		"INSERT INTO schedule_event (id, owner_id, title, notes, day, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?, ?)"),
		event.ID, ownerID, event.Title, event.Notes, event.Day, event.Start, event.End)
	if err != nil {
		return nil, err
	}
	return event, nil
}

func (s *Store) listScheduleEvents(ctx context.Context, ownerID int32, condition string, args ...any) ([]*ScheduleEvent, error) {
	query := "SELECT id, title, notes, day, start_time, end_time FROM schedule_event WHERE owner_id = ?" + condition + " ORDER BY day, start_time, id"
	rows, err := s.driver.GetDB().QueryContext(ctx, s.scheduleQuery(query), append([]any{ownerID}, args...)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	events := []*ScheduleEvent{}
	for rows.Next() {
		event := &ScheduleEvent{}
		if err := rows.Scan(&event.ID, &event.Title, &event.Notes, &event.Day, &event.Start, &event.End); err != nil {
			return nil, err
		}
		events = append(events, event)
	}
	return events, rows.Err()
}

// ListScheduleEvents returns a user's events on a single day.
func (s *Store) ListScheduleEvents(ctx context.Context, ownerID int32, day string) ([]*ScheduleEvent, error) {
	return s.listScheduleEvents(ctx, ownerID, " AND day = ?", day)
}

// ListScheduleEventsBetween returns a user's events whose days fall within [start, end] inclusive.
func (s *Store) ListScheduleEventsBetween(ctx context.Context, ownerID int32, start, end string) ([]*ScheduleEvent, error) {
	return s.listScheduleEvents(ctx, ownerID, " AND day >= ? AND day <= ?", start, end)
}

func (s *Store) UpdateScheduleEvent(ctx context.Context, ownerID int32, event *ScheduleEvent) (*ScheduleEvent, error) {
	result, err := s.driver.GetDB().ExecContext(ctx, s.scheduleQuery(
		"UPDATE schedule_event SET title = ?, notes = ?, day = ?, start_time = ?, end_time = ? WHERE id = ? AND owner_id = ?"),
		event.Title, event.Notes, event.Day, event.Start, event.End, event.ID, ownerID)
	if err != nil {
		return nil, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if affected == 0 {
		return nil, ErrScheduleNotFound
	}
	return event, nil
}

func (s *Store) DeleteScheduleEvent(ctx context.Context, ownerID int32, id string) error {
	result, err := s.driver.GetDB().ExecContext(ctx, s.scheduleQuery("DELETE FROM schedule_event WHERE id = ? AND owner_id = ?"), id, ownerID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrScheduleNotFound
	}
	return nil
}
