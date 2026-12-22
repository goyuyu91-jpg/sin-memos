package store

import (
	"context"
)

type SinPreference struct {
	Key   string
	Value string
}

func (s *Store) preferenceQuery(query string) string {
	return s.fitnessQuery(query)
}

// ListSinPreferences returns every key-value preference of one user.
func (s *Store) ListSinPreferences(ctx context.Context, ownerID int32) ([]*SinPreference, error) {
	rows, err := s.driver.GetDB().QueryContext(ctx, s.preferenceQuery(
		"SELECT pref_key, pref_value FROM sin_preference WHERE owner_id = ? ORDER BY pref_key"), ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	preferences := []*SinPreference{}
	for rows.Next() {
		preference := &SinPreference{}
		if err := rows.Scan(&preference.Key, &preference.Value); err != nil {
			return nil, err
		}
		preferences = append(preferences, preference)
	}
	return preferences, rows.Err()
}

// UpsertSinPreference inserts or overwrites one preference key.
func (s *Store) UpsertSinPreference(ctx context.Context, ownerID int32, key, value string) (*SinPreference, error) {
	query := "INSERT INTO sin_preference (owner_id, pref_key, pref_value) VALUES (?, ?, ?)"
	if s.profile.Driver == "mysql" {
		query += " ON DUPLICATE KEY UPDATE pref_value = VALUES(pref_value), updated_ts = VALUES(updated_ts)"
	} else {
		query += " ON CONFLICT(owner_id, pref_key) DO UPDATE SET pref_value = excluded.pref_value, updated_ts = excluded.updated_ts"
	}
	_, err := s.driver.GetDB().ExecContext(ctx, s.preferenceQuery(query), ownerID, key, value)
	if err != nil {
		return nil, err
	}
	return &SinPreference{Key: key, Value: value}, nil
}

// DeleteSinPreference removes one preference key; missing keys are a no-op.
func (s *Store) DeleteSinPreference(ctx context.Context, ownerID int32, key string) error {
	_, err := s.driver.GetDB().ExecContext(ctx, s.preferenceQuery(
		"DELETE FROM sin_preference WHERE owner_id = ? AND pref_key = ?"), ownerID, key)
	return err
}
