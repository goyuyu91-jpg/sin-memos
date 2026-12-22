package test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestFitnessMealLifecycleAndOwnerBoundary(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "meal-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	other, err := ts.CreateUser(ctx, &store.User{Username: "meal-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)

	kcal := int32(650)
	created, err := ts.CreateFitnessMeal(ctx, owner.ID, &store.FitnessMeal{
		Date: "2026-11-18", MealType: "lunch", Title: "鸡胸肉沙拉", Kcal: &kcal, Notes: "少酱",
	})
	require.NoError(t, err)
	require.NotNil(t, created.Kcal)
	require.Equal(t, int32(650), *created.Kcal)

	_, err = ts.CreateFitnessMeal(ctx, owner.ID, &store.FitnessMeal{
		Date: "2026-11-18", MealType: "dinner", Title: "清蒸鱼",
	})
	require.NoError(t, err)
	_, err = ts.CreateFitnessMeal(ctx, owner.ID, &store.FitnessMeal{
		Date: "2026-11-20", MealType: "breakfast", Title: "燕麦牛奶",
	})
	require.NoError(t, err)

	dayList, err := ts.ListFitnessMeals(ctx, owner.ID, "2026-11-18")
	require.NoError(t, err)
	require.Len(t, dayList, 2)
	// Same-day rows share created_ts and fall back to random UUID ordering,
	// so assert by title instead of list position.
	var dinner *store.FitnessMeal
	for _, meal := range dayList {
		if meal.Title == "清蒸鱼" {
			dinner = meal
		}
	}
	require.NotNil(t, dinner)
	require.Nil(t, dinner.Kcal, "kcal is optional and stays empty")

	rangeList, err := ts.ListFitnessMealsBetween(ctx, owner.ID, "2026-11-18", "2026-11-20")
	require.NoError(t, err)
	require.Len(t, rangeList, 3)
	require.Equal(t, "2026-11-20", rangeList[2].Date)

	newKcal := int32(700)
	updated, err := ts.UpdateFitnessMeal(ctx, owner.ID, &store.FitnessMeal{
		ID: created.ID, Date: "2026-11-18", MealType: "lunch", Title: "鸡胸肉沙拉（大份）", Kcal: &newKcal,
	})
	require.NoError(t, err)
	require.Equal(t, "鸡胸肉沙拉（大份）", updated.Title)
	require.Equal(t, int32(700), *updated.Kcal)

	otherList, err := ts.ListFitnessMealsBetween(ctx, other.ID, "2026-11-01", "2026-11-30")
	require.NoError(t, err)
	require.Empty(t, otherList)
	_, err = ts.UpdateFitnessMeal(ctx, other.ID, &store.FitnessMeal{
		ID: created.ID, Date: "2026-11-18", MealType: "lunch", Title: "越权",
	})
	require.ErrorIs(t, err, store.ErrFitnessNotFound)
	require.ErrorIs(t, ts.DeleteFitnessMeal(ctx, other.ID, created.ID), store.ErrFitnessNotFound)

	require.NoError(t, ts.DeleteFitnessMeal(ctx, owner.ID, created.ID))
	afterDelete, err := ts.ListFitnessMeals(ctx, owner.ID, "2026-11-18")
	require.NoError(t, err)
	require.Len(t, afterDelete, 1)
}
