package test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestFitnessWorkoutKeepsHistoricalNamesAndOwnerBoundary(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "workout-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	other, err := ts.CreateUser(ctx, &store.User{Username: "workout-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	group, err := ts.CreateFitnessGroup(ctx, owner.ID, "胸")
	require.NoError(t, err)
	exercise, err := ts.CreateFitnessExercise(ctx, owner.ID, group.ID, "杠铃卧推")
	require.NoError(t, err)
	reps := int32(8)
	created, err := ts.CreateFitnessWorkout(ctx, owner.ID, &store.FitnessWorkout{
		Date: "2026-11-04", ExerciseID: exercise.ID,
		Sets: []*store.FitnessWorkoutSet{{WeightGrams: 40_000, Reps: &reps}, {WeightGrams: 42_500}, {WeightGrams: 0}},
	})
	require.NoError(t, err)
	require.Equal(t, "胸", created.GroupTitle)
	require.Equal(t, "杠铃卧推", created.ExerciseTitle)
	_, err = ts.UpdateFitnessGroup(ctx, owner.ID, group.ID, "胸部")
	require.NoError(t, err)
	_, err = ts.UpdateFitnessExercise(ctx, owner.ID, exercise.ID, "平板杠铃卧推")
	require.NoError(t, err)
	listed, err := ts.ListFitnessWorkouts(ctx, owner.ID, "2026-11-04")
	require.NoError(t, err)
	require.Len(t, listed, 1)
	require.Equal(t, "胸", listed[0].GroupTitle)
	require.Equal(t, "杠铃卧推", listed[0].ExerciseTitle)
	require.Equal(t, []int64{40_000, 42_500, 0}, []int64{listed[0].Sets[0].WeightGrams, listed[0].Sets[1].WeightGrams, listed[0].Sets[2].WeightGrams})
	require.Nil(t, listed[0].Sets[1].Reps)

	updated, err := ts.UpdateFitnessWorkout(ctx, owner.ID, &store.FitnessWorkout{
		ID: created.ID, Date: "2026-11-04", ExerciseID: exercise.ID,
		Sets: []*store.FitnessWorkoutSet{{WeightGrams: 45_000}},
	})
	require.NoError(t, err)
	require.Equal(t, "胸", updated.GroupTitle, "editing sets must preserve the original name snapshot")
	require.Equal(t, "杠铃卧推", updated.ExerciseTitle)
	_, err = ts.CreateFitnessWorkout(ctx, other.ID, &store.FitnessWorkout{
		Date: "2026-11-04", ExerciseID: exercise.ID, Sets: []*store.FitnessWorkoutSet{{WeightGrams: 0}},
	})
	require.ErrorIs(t, err, store.ErrFitnessNotFound)
	otherList, err := ts.ListFitnessWorkouts(ctx, other.ID, "2026-11-04")
	require.NoError(t, err)
	require.Empty(t, otherList)
	_, err = ts.UpdateFitnessWorkout(ctx, other.ID, &store.FitnessWorkout{
		ID: created.ID, Date: "2026-11-04", ExerciseID: exercise.ID, Sets: []*store.FitnessWorkoutSet{{WeightGrams: 0}},
	})
	require.ErrorIs(t, err, store.ErrFitnessNotFound)
	require.ErrorIs(t, ts.DeleteFitnessWorkout(ctx, other.ID, created.ID), store.ErrFitnessNotFound)
	require.NoError(t, ts.DeleteFitnessWorkout(ctx, owner.ID, created.ID))
	listed, err = ts.ListFitnessWorkouts(ctx, owner.ID, "2026-11-04")
	require.NoError(t, err)
	require.Empty(t, listed)
}

func TestFitnessWorkoutsBetweenFiltersByDateRangeAndOwner(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "workout-range-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	group, err := ts.CreateFitnessGroup(ctx, owner.ID, "胸")
	require.NoError(t, err)
	exercise, err := ts.CreateFitnessExercise(ctx, owner.ID, group.ID, "杠铃卧推")
	require.NoError(t, err)
	for _, date := range []string{"2026-11-16", "2026-11-18", "2026-11-19", "2026-11-22"} {
		_, err = ts.CreateFitnessWorkout(ctx, owner.ID, &store.FitnessWorkout{
			Date: date, ExerciseID: exercise.ID, Sets: []*store.FitnessWorkoutSet{{WeightGrams: 50_000}},
		})
		require.NoError(t, err)
	}
	week, err := ts.ListFitnessWorkoutsBetween(ctx, owner.ID, "2026-11-16", "2026-11-22")
	require.NoError(t, err)
	dates := make([]string, 0, len(week))
	for _, workout := range week {
		dates = append(dates, workout.Date)
		require.Len(t, workout.Sets, 1, "range results must include set details")
	}
	require.Equal(t, []string{"2026-11-16", "2026-11-18", "2026-11-19", "2026-11-22"}, dates)
	sameDay, err := ts.ListFitnessWorkoutsBetween(ctx, owner.ID, "2026-11-18", "2026-11-18")
	require.NoError(t, err)
	require.Len(t, sameDay, 1)
	require.Equal(t, "2026-11-18", sameDay[0].Date)
	outside, err := ts.ListFitnessWorkoutsBetween(ctx, owner.ID, "2026-11-23", "2026-11-30")
	require.NoError(t, err)
	require.Empty(t, outside)
	other, err := ts.CreateUser(ctx, &store.User{Username: "workout-range-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	otherRange, err := ts.ListFitnessWorkoutsBetween(ctx, other.ID, "2026-11-16", "2026-11-22")
	require.NoError(t, err)
	require.Empty(t, otherRange)
}
