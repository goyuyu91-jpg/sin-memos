package test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestFitnessCatalogBelongsToOneUser(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	first, err := ts.CreateUser(ctx, &store.User{Username: "fitness-first", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	second, err := ts.CreateUser(ctx, &store.User{Username: "fitness-second", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)

	groups, err := ts.ListFitnessGroups(ctx, first.ID)
	require.NoError(t, err)
	require.Len(t, groups, 5)
	require.Equal(t, []string{"胸", "肩", "背", "手臂", "腿"}, []string{groups[0].Title, groups[1].Title, groups[2].Title, groups[3].Title, groups[4].Title})

	group, err := ts.CreateFitnessGroup(ctx, first.ID, "核心")
	require.NoError(t, err)
	exercise, err := ts.CreateFitnessExercise(ctx, first.ID, group.ID, "卷腹")
	require.NoError(t, err)
	_, err = ts.UpdateFitnessGroup(ctx, first.ID, group.ID, "腹部")
	require.NoError(t, err)
	_, err = ts.UpdateFitnessExercise(ctx, first.ID, exercise.ID, "仰卧卷腹")
	require.NoError(t, err)
	_, err = ts.UpdateFitnessGroup(ctx, first.ID, group.ID, "腹部")
	require.NoError(t, err, "saving an unchanged group title should succeed")
	_, err = ts.UpdateFitnessExercise(ctx, first.ID, exercise.ID, "仰卧卷腹")
	require.NoError(t, err, "saving an unchanged exercise title should succeed")
	groups, err = ts.ListFitnessGroups(ctx, first.ID)
	require.NoError(t, err)
	require.Len(t, groups, 6)
	require.Equal(t, "腹部", groups[5].Title)
	require.Equal(t, "仰卧卷腹", groups[5].Exercises[0].Title)

	otherGroups, err := ts.ListFitnessGroups(ctx, second.ID)
	require.NoError(t, err)
	require.Len(t, otherGroups, 5)
	_, err = ts.UpdateFitnessGroup(ctx, second.ID, group.ID, "非法改名")
	require.ErrorIs(t, err, store.ErrFitnessNotFound)
	_, err = ts.CreateFitnessExercise(ctx, second.ID, group.ID, "非法动作")
	require.ErrorIs(t, err, store.ErrFitnessNotFound)
	_, err = ts.UpdateFitnessExercise(ctx, second.ID, exercise.ID, "非法改名")
	require.ErrorIs(t, err, store.ErrFitnessNotFound)
}
