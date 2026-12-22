package store

import (
	"context"
	"database/sql"

	"github.com/google/uuid"
)

type FitnessMeal struct {
	ID       string
	Date     string
	MealType string
	Title    string
	Kcal     *int32
	Notes    string
}

func (s *Store) CreateFitnessMeal(ctx context.Context, ownerID int32, meal *FitnessMeal) (*FitnessMeal, error) {
	meal.ID = uuid.NewString()
	_, err := s.driver.GetDB().ExecContext(ctx, s.fitnessQuery(
		"INSERT INTO fitness_meal (id, owner_id, meal_date, meal_type, title, kcal, notes) VALUES (?, ?, ?, ?, ?, ?, ?)"),
		meal.ID, ownerID, meal.Date, meal.MealType, meal.Title, meal.Kcal, meal.Notes)
	if err != nil {
		return nil, err
	}
	return meal, nil
}

func (s *Store) listFitnessMeals(ctx context.Context, ownerID int32, condition string, args ...any) ([]*FitnessMeal, error) {
	query := "SELECT id, meal_date, meal_type, title, kcal, notes FROM fitness_meal WHERE owner_id = ?" + condition + " ORDER BY meal_date, created_ts, id"
	rows, err := s.driver.GetDB().QueryContext(ctx, s.fitnessQuery(query), append([]any{ownerID}, args...)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	meals := []*FitnessMeal{}
	for rows.Next() {
		meal := &FitnessMeal{}
		var kcal sql.NullInt32
		if err := rows.Scan(&meal.ID, &meal.Date, &meal.MealType, &meal.Title, &kcal, &meal.Notes); err != nil {
			return nil, err
		}
		if kcal.Valid {
			value := kcal.Int32
			meal.Kcal = &value
		}
		meals = append(meals, meal)
	}
	return meals, rows.Err()
}

// ListFitnessMeals returns a user's meals on a single date.
func (s *Store) ListFitnessMeals(ctx context.Context, ownerID int32, date string) ([]*FitnessMeal, error) {
	return s.listFitnessMeals(ctx, ownerID, " AND meal_date = ?", date)
}

// ListFitnessMealsBetween returns meals whose dates fall within [start, end] inclusive.
func (s *Store) ListFitnessMealsBetween(ctx context.Context, ownerID int32, start, end string) ([]*FitnessMeal, error) {
	return s.listFitnessMeals(ctx, ownerID, " AND meal_date >= ? AND meal_date <= ?", start, end)
}

func (s *Store) UpdateFitnessMeal(ctx context.Context, ownerID int32, meal *FitnessMeal) (*FitnessMeal, error) {
	result, err := s.driver.GetDB().ExecContext(ctx, s.fitnessQuery(
		"UPDATE fitness_meal SET meal_date = ?, meal_type = ?, title = ?, kcal = ?, notes = ? WHERE id = ? AND owner_id = ?"),
		meal.Date, meal.MealType, meal.Title, meal.Kcal, meal.Notes, meal.ID, ownerID)
	if err != nil {
		return nil, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if affected == 0 {
		return nil, ErrFitnessNotFound
	}
	return meal, nil
}

func (s *Store) DeleteFitnessMeal(ctx context.Context, ownerID int32, id string) error {
	result, err := s.driver.GetDB().ExecContext(ctx, s.fitnessQuery("DELETE FROM fitness_meal WHERE id = ? AND owner_id = ?"), id, ownerID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrFitnessNotFound
	}
	return nil
}
