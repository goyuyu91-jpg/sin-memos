package test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestHabitLifecycleAndStreak(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "habit-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	other, err := ts.CreateUser(ctx, &store.User{Username: "habit-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)

	habit, err := ts.CreateHabit(ctx, owner.ID, "喝水", "每天八杯")
	require.NoError(t, err)

	// Toggle on, then duplicate-day toggle off, then on again.
	done, err := ts.ToggleHabitLog(ctx, owner.ID, habit.ID, "2026-11-17")
	require.NoError(t, err)
	require.True(t, done)
	done, err = ts.ToggleHabitLog(ctx, owner.ID, habit.ID, "2026-11-17")
	require.NoError(t, err)
	require.False(t, done, "second toggle removes the check-in")
	done, err = ts.ToggleHabitLog(ctx, owner.ID, habit.ID, "2026-11-17")
	require.NoError(t, err)
	require.True(t, done)

	_, err = ts.ToggleHabitLog(ctx, owner.ID, habit.ID, "2026-11-18")
	require.NoError(t, err)
	_, err = ts.ToggleHabitLog(ctx, owner.ID, habit.ID, "2026-11-19")
	require.NoError(t, err)

	logs, err := ts.ListHabitLogs(ctx, owner.ID, habit.ID, "2026-11-01", "2026-11-30")
	require.NoError(t, err)
	require.Equal(t, []string{"2026-11-17", "2026-11-18", "2026-11-19"}, logs)

	// Cross-account access is rejected.
	_, err = ts.ToggleHabitLog(ctx, other.ID, habit.ID, "2026-11-19")
	require.ErrorIs(t, err, store.ErrHabitNotFound)
	_, err = ts.ListHabitLogs(ctx, other.ID, habit.ID, "2026-11-01", "2026-11-30")
	require.ErrorIs(t, err, store.ErrHabitNotFound)

	// Rename, archive and delete cascade.
	_, err = ts.UpdateHabit(ctx, owner.ID, habit.ID, "喝水八杯", "", false)
	require.NoError(t, err)
	archived, err := ts.UpdateHabit(ctx, owner.ID, habit.ID, "喝水八杯", "", true)
	require.NoError(t, err)
	require.True(t, archived.Archived)

	require.NoError(t, ts.DeleteHabit(ctx, owner.ID, habit.ID))
	all, err := ts.ListHabitLogsByOwner(ctx, owner.ID)
	require.NoError(t, err)
	require.Empty(t, all, "delete cascades check-ins")
	require.ErrorIs(t, ts.DeleteHabit(ctx, owner.ID, habit.ID), store.ErrHabitNotFound)
}

func TestBodyMetricUpsertAndRange(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "body-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)

	weight := int32(70500)
	sleep := int32(420)
	steps := int32(8000)
	_, err = ts.UpsertBodyMetric(ctx, owner.ID, &store.BodyMetric{Date: "2026-11-18", WeightGrams: &weight, SleepMinute: &sleep, Steps: &steps, Notes: "正常"})
	require.NoError(t, err)

	// Same-day upsert overwrites and clears fields left unset.
	newWeight := int32(70200)
	_, err = ts.UpsertBodyMetric(ctx, owner.ID, &store.BodyMetric{Date: "2026-11-18", WeightGrams: &newWeight})
	require.NoError(t, err)

	metrics, err := ts.ListBodyMetrics(ctx, owner.ID, "2026-11-01", "2026-11-30")
	require.NoError(t, err)
	require.Len(t, metrics, 1)
	require.Equal(t, int32(70200), *metrics[0].WeightGrams)
	require.Nil(t, metrics[0].SleepMinute, "unset fields are cleared on upsert")
	require.Nil(t, metrics[0].Steps)

	// Range filter and delete.
	empty, err := ts.ListBodyMetrics(ctx, owner.ID, "2026-10-01", "2026-10-31")
	require.NoError(t, err)
	require.Empty(t, empty)
	require.NoError(t, ts.DeleteBodyMetric(ctx, owner.ID, metrics[0].ID))
	require.ErrorIs(t, ts.DeleteBodyMetric(ctx, owner.ID, metrics[0].ID), store.ErrBodyMetricNotFound)
}
