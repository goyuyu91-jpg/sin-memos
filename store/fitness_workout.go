package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/google/uuid"
)

type FitnessWorkoutSet struct {
	Number      int32
	WeightGrams int64
	Reps        *int32
}

type FitnessWorkout struct {
	ID            string
	Date          string
	ExerciseID    string
	GroupTitle    string
	ExerciseTitle string
	Sets          []*FitnessWorkoutSet
}

func (s *Store) fitnessExerciseSnapshot(ctx context.Context, tx *sql.Tx, ownerID int32, exerciseID string) (string, string, error) {
	var groupTitle, exerciseTitle string
	err := tx.QueryRowContext(ctx, s.fitnessQuery(`SELECT g.title, e.title FROM fitness_exercise e
		JOIN fitness_group g ON g.id = e.group_id AND g.owner_id = e.owner_id
		WHERE e.id = ? AND e.owner_id = ?`), exerciseID, ownerID).Scan(&groupTitle, &exerciseTitle)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", ErrFitnessNotFound
	}
	return groupTitle, exerciseTitle, err
}

func (s *Store) insertFitnessWorkoutSets(ctx context.Context, tx *sql.Tx, workoutID string, sets []*FitnessWorkoutSet) error {
	query := s.fitnessQuery("INSERT INTO fitness_workout_set (workout_id, set_number, weight_grams, reps) VALUES (?, ?, ?, ?)")
	for index, set := range sets {
		if _, err := tx.ExecContext(ctx, query, workoutID, index+1, set.WeightGrams, set.Reps); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) CreateFitnessWorkout(ctx context.Context, ownerID int32, workout *FitnessWorkout) (*FitnessWorkout, error) {
	tx, err := s.driver.GetDB().BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	groupTitle, exerciseTitle, err := s.fitnessExerciseSnapshot(ctx, tx, ownerID, workout.ExerciseID)
	if err != nil {
		return nil, err
	}
	workout.ID = uuid.NewString()
	workout.GroupTitle, workout.ExerciseTitle = groupTitle, exerciseTitle
	_, err = tx.ExecContext(ctx, s.fitnessQuery("INSERT INTO fitness_workout (id, owner_id, workout_date, exercise_id, group_title, exercise_title) VALUES (?, ?, ?, ?, ?, ?)"),
		workout.ID, ownerID, workout.Date, workout.ExerciseID, groupTitle, exerciseTitle)
	if err != nil {
		return nil, err
	}
	if err := s.insertFitnessWorkoutSets(ctx, tx, workout.ID, workout.Sets); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return workout, nil
}

func (s *Store) listFitnessWorkoutRows(ctx context.Context, ownerID int32, query string, args ...any) ([]*FitnessWorkout, map[string]*FitnessWorkout, error) {
	rows, err := s.driver.GetDB().QueryContext(ctx, s.fitnessQuery(query), args...)
	if err != nil {
		return nil, nil, err
	}
	workouts := []*FitnessWorkout{}
	byID := map[string]*FitnessWorkout{}
	for rows.Next() {
		workout := &FitnessWorkout{Sets: []*FitnessWorkoutSet{}}
		if err := rows.Scan(&workout.ID, &workout.Date, &workout.ExerciseID, &workout.GroupTitle, &workout.ExerciseTitle); err != nil {
			rows.Close()
			return nil, nil, err
		}
		workouts = append(workouts, workout)
		byID[workout.ID] = workout
	}
	err = rows.Err()
	rows.Close()
	return workouts, byID, err
}

func (s *Store) appendFitnessWorkoutSets(ctx context.Context, ownerID int32, byID map[string]*FitnessWorkout, query string, args ...any) error {
	rows, err := s.driver.GetDB().QueryContext(ctx, s.fitnessQuery(query), args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var workoutID string
		var reps sql.NullInt32
		set := &FitnessWorkoutSet{}
		if err := rows.Scan(&workoutID, &set.Number, &set.WeightGrams, &reps); err != nil {
			return err
		}
		if reps.Valid {
			set.Reps = &reps.Int32
		}
		if workout := byID[workoutID]; workout != nil {
			workout.Sets = append(workout.Sets, set)
		}
	}
	return rows.Err()
}

// ListFitnessWorkouts returns a user's workouts on a single date.
func (s *Store) ListFitnessWorkouts(ctx context.Context, ownerID int32, date string) ([]*FitnessWorkout, error) {
	workouts, byID, err := s.listFitnessWorkoutRows(ctx, ownerID,
		"SELECT id, workout_date, exercise_id, group_title, exercise_title FROM fitness_workout WHERE owner_id = ? AND workout_date = ? ORDER BY workout_date, created_ts, id",
		ownerID, date)
	if err != nil {
		return nil, err
	}
	if err := s.appendFitnessWorkoutSets(ctx, ownerID, byID, `SELECT ws.workout_id, ws.set_number, ws.weight_grams, ws.reps
		FROM fitness_workout_set ws JOIN fitness_workout w ON w.id = ws.workout_id
		WHERE w.owner_id = ? AND w.workout_date = ? ORDER BY ws.workout_id, ws.set_number`, ownerID, date); err != nil {
		return nil, err
	}
	return workouts, nil
}

// ListFitnessWorkoutsBetween returns a user's workouts whose dates fall within [start, end] inclusive.
func (s *Store) ListFitnessWorkoutsBetween(ctx context.Context, ownerID int32, start, end string) ([]*FitnessWorkout, error) {
	workouts, byID, err := s.listFitnessWorkoutRows(ctx, ownerID,
		"SELECT id, workout_date, exercise_id, group_title, exercise_title FROM fitness_workout WHERE owner_id = ? AND workout_date >= ? AND workout_date <= ? ORDER BY workout_date, created_ts, id",
		ownerID, start, end)
	if err != nil {
		return nil, err
	}
	if err := s.appendFitnessWorkoutSets(ctx, ownerID, byID, `SELECT ws.workout_id, ws.set_number, ws.weight_grams, ws.reps
		FROM fitness_workout_set ws JOIN fitness_workout w ON w.id = ws.workout_id
		WHERE w.owner_id = ? AND w.workout_date >= ? AND w.workout_date <= ? ORDER BY ws.workout_id, ws.set_number`, ownerID, start, end); err != nil {
		return nil, err
	}
	return workouts, nil
}

func (s *Store) UpdateFitnessWorkout(ctx context.Context, ownerID int32, workout *FitnessWorkout) (*FitnessWorkout, error) {
	tx, err := s.driver.GetDB().BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	var existingExerciseID, groupTitle, exerciseTitle string
	err = tx.QueryRowContext(ctx, s.fitnessQuery("SELECT exercise_id, group_title, exercise_title FROM fitness_workout WHERE id = ? AND owner_id = ?"), workout.ID, ownerID).
		Scan(&existingExerciseID, &groupTitle, &exerciseTitle)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrFitnessNotFound
	}
	if err != nil {
		return nil, err
	}
	if workout.ExerciseID != existingExerciseID {
		groupTitle, exerciseTitle, err = s.fitnessExerciseSnapshot(ctx, tx, ownerID, workout.ExerciseID)
		if err != nil {
			return nil, err
		}
	}
	workout.GroupTitle, workout.ExerciseTitle = groupTitle, exerciseTitle
	_, err = tx.ExecContext(ctx, s.fitnessQuery("UPDATE fitness_workout SET workout_date = ?, exercise_id = ?, group_title = ?, exercise_title = ? WHERE id = ? AND owner_id = ?"),
		workout.Date, workout.ExerciseID, groupTitle, exerciseTitle, workout.ID, ownerID)
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, s.fitnessQuery("DELETE FROM fitness_workout_set WHERE workout_id = ?"), workout.ID); err != nil {
		return nil, err
	}
	if err := s.insertFitnessWorkoutSets(ctx, tx, workout.ID, workout.Sets); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return workout, nil
}

func (s *Store) DeleteFitnessWorkout(ctx context.Context, ownerID int32, id string) error {
	tx, err := s.driver.GetDB().BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var existing string
	err = tx.QueryRowContext(ctx, s.fitnessQuery("SELECT id FROM fitness_workout WHERE id = ? AND owner_id = ?"), id, ownerID).Scan(&existing)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrFitnessNotFound
	}
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, s.fitnessQuery("DELETE FROM fitness_workout_set WHERE workout_id = ?"), id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, s.fitnessQuery("DELETE FROM fitness_workout WHERE id = ? AND owner_id = ?"), id, ownerID); err != nil {
		return err
	}
	return tx.Commit()
}
