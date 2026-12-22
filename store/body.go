package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/google/uuid"
)

var ErrBodyMetricNotFound = errors.New("body metric not found")

type BodyMetric struct {
	ID          string
	Date        string
	WeightGrams *int32
	BodyFatX10  *int32
	SleepMinute *int32
	Steps       *int32
	Notes       string
}

func (s *Store) bodyQuery(query string) string {
	return s.fitnessQuery(query)
}

// ListBodyMetrics returns entries in ascending date order within [startDay, endDay].
func (s *Store) ListBodyMetrics(ctx context.Context, ownerID int32, startDay, endDay string) ([]*BodyMetric, error) {
	rows, err := s.driver.GetDB().QueryContext(ctx, s.bodyQuery(`
SELECT id, metric_date, weight_grams, body_fat_x10, sleep_minutes, steps, notes
FROM body_metric WHERE owner_id = ? AND metric_date >= ? AND metric_date <= ? ORDER BY metric_date`), ownerID, startDay, endDay)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	metrics := []*BodyMetric{}
	for rows.Next() {
		metric := &BodyMetric{}
		var weight, fat, sleep, steps sql.NullInt64
		if err := rows.Scan(&metric.ID, &metric.Date, &weight, &fat, &sleep, &steps, &metric.Notes); err != nil {
			return nil, err
		}
		if weight.Valid {
			value := int32(weight.Int64)
			metric.WeightGrams = &value
		}
		if fat.Valid {
			value := int32(fat.Int64)
			metric.BodyFatX10 = &value
		}
		if sleep.Valid {
			value := int32(sleep.Int64)
			metric.SleepMinute = &value
		}
		if steps.Valid {
			value := int32(steps.Int64)
			metric.Steps = &value
		}
		metrics = append(metrics, metric)
	}
	return metrics, rows.Err()
}

// UpsertBodyMetric inserts or overwrites the entry for one day.
func (s *Store) UpsertBodyMetric(ctx context.Context, ownerID int32, metric *BodyMetric) (*BodyMetric, error) {
	var id string
	err := s.driver.GetDB().QueryRowContext(ctx, s.bodyQuery(
		"SELECT id FROM body_metric WHERE owner_id = ? AND metric_date = ?"), ownerID, metric.Date).Scan(&id)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if id == "" {
		metric.ID = uuid.NewString()
		_, err = s.driver.GetDB().ExecContext(ctx, s.bodyQuery(
			"INSERT INTO body_metric (id, owner_id, metric_date, weight_grams, body_fat_x10, sleep_minutes, steps, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"),
			metric.ID, ownerID, metric.Date, metric.WeightGrams, metric.BodyFatX10, metric.SleepMinute, metric.Steps, metric.Notes)
	} else {
		metric.ID = id
		_, err = s.driver.GetDB().ExecContext(ctx, s.bodyQuery(
			"UPDATE body_metric SET weight_grams = ?, body_fat_x10 = ?, sleep_minutes = ?, steps = ?, notes = ? WHERE id = ? AND owner_id = ?"),
			metric.WeightGrams, metric.BodyFatX10, metric.SleepMinute, metric.Steps, metric.Notes, id, ownerID)
	}
	if err != nil {
		return nil, err
	}
	return metric, nil
}

func (s *Store) DeleteBodyMetric(ctx context.Context, ownerID int32, id string) error {
	result, err := s.driver.GetDB().ExecContext(ctx, s.bodyQuery(
		"DELETE FROM body_metric WHERE id = ? AND owner_id = ?"), id, ownerID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrBodyMetricNotFound
	}
	return nil
}
