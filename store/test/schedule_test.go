package test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestScheduleTodoLifecycleAndOwnerBoundary(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "schedule-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	other, err := ts.CreateUser(ctx, &store.User{Username: "schedule-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	morning := "09:30"
	created, err := ts.CreateScheduleTodo(ctx, owner.ID, &store.ScheduleTodo{
		Title: "交付周报", Notes: "周五前", Day: "2026-11-20", Start: &morning,
	})
	require.NoError(t, err)
	require.Equal(t, "交付周报", created.Title)
	require.NotNil(t, created.Start)
	require.Equal(t, "09:30", *created.Start)
	require.Nil(t, created.End)
	require.False(t, created.Done)

	// Timed todo on another day and a full-day todo on the same day.
	created2, err := ts.CreateScheduleTodo(ctx, owner.ID, &store.ScheduleTodo{Title: "预约体检", Day: "2026-11-22"})
	require.NoError(t, err)

	dayList, err := ts.ListScheduleTodos(ctx, owner.ID, "2026-11-20")
	require.NoError(t, err)
	require.Len(t, dayList, 1)
	require.Equal(t, "交付周报", dayList[0].Title)

	updated, err := ts.UpdateScheduleTodo(ctx, owner.ID, &store.ScheduleTodo{
		ID: created.ID, Title: "交付周报与月报", Notes: "", Day: "2026-11-20", Done: true,
	})
	require.NoError(t, err)
	require.True(t, updated.Done)
	require.Nil(t, updated.Start, "clearing times must store NULL")

	rangeList, err := ts.ListScheduleTodosBetween(ctx, owner.ID, "2026-11-16", "2026-11-22")
	require.NoError(t, err)
	require.Len(t, rangeList, 2)
	require.Equal(t, []string{"2026-11-20", "2026-11-22"}, []string{rangeList[0].Day, rangeList[1].Day})
	require.True(t, rangeList[0].Done)

	// Owner boundary: the other user cannot see, update or delete.
	otherList, err := ts.ListScheduleTodosBetween(ctx, other.ID, "2026-11-16", "2026-11-22")
	require.NoError(t, err)
	require.Empty(t, otherList)
	_, err = ts.UpdateScheduleTodo(ctx, other.ID, &store.ScheduleTodo{ID: created.ID, Title: "越权修改", Day: "2026-11-20"})
	require.ErrorIs(t, err, store.ErrScheduleNotFound)
	require.ErrorIs(t, ts.DeleteScheduleTodo(ctx, other.ID, created.ID), store.ErrScheduleNotFound)

	require.NoError(t, ts.DeleteScheduleTodo(ctx, owner.ID, created2.ID))
	afterDelete, err := ts.ListScheduleTodos(ctx, owner.ID, "2026-11-22")
	require.NoError(t, err)
	require.Empty(t, afterDelete)
}

func TestScheduleEventLifecycleAndOwnerBoundary(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "event-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	other, err := ts.CreateUser(ctx, &store.User{Username: "event-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	created, err := ts.CreateScheduleEvent(ctx, owner.ID, &store.ScheduleEvent{
		Title: "牙医复诊", Notes: "带病历", Day: "2026-11-19", Start: "14:00", End: "15:00",
	})
	require.NoError(t, err)
	_, err = ts.CreateScheduleEvent(ctx, owner.ID, &store.ScheduleEvent{
		Title: "部门例会", Day: "2026-11-19", Start: "09:00", End: "10:00",
	})
	require.NoError(t, err)
	_, err = ts.CreateScheduleEvent(ctx, owner.ID, &store.ScheduleEvent{
		Title: "下周一同步", Day: "2026-11-23", Start: "10:00", End: "11:00",
	})
	require.NoError(t, err)

	dayList, err := ts.ListScheduleEvents(ctx, owner.ID, "2026-11-19")
	require.NoError(t, err)
	require.Len(t, dayList, 2)
	require.Equal(t, "09:00", dayList[0].Start, "events on one day sort by start time")

	rangeList, err := ts.ListScheduleEventsBetween(ctx, owner.ID, "2026-11-16", "2026-11-23")
	require.NoError(t, err)
	require.Len(t, rangeList, 3)
	require.Equal(t, []string{"2026-11-19", "2026-11-19", "2026-11-23"},
		[]string{rangeList[0].Day, rangeList[1].Day, rangeList[2].Day})

	moved, err := ts.UpdateScheduleEvent(ctx, owner.ID, &store.ScheduleEvent{
		ID: created.ID, Title: "牙医复诊（改期）", Day: "2026-11-25", Start: "16:00", End: "17:00",
	})
	require.NoError(t, err)
	require.Equal(t, "2026-11-25", moved.Day)

	otherRange, err := ts.ListScheduleEventsBetween(ctx, other.ID, "2026-11-16", "2026-11-25")
	require.NoError(t, err)
	require.Empty(t, otherRange)
	_, err = ts.UpdateScheduleEvent(ctx, other.ID, &store.ScheduleEvent{ID: created.ID, Title: "越权", Day: "2026-11-25", Start: "16:00", End: "17:00"})
	require.ErrorIs(t, err, store.ErrScheduleNotFound)
	require.ErrorIs(t, ts.DeleteScheduleEvent(ctx, other.ID, created.ID), store.ErrScheduleNotFound)

	require.NoError(t, ts.DeleteScheduleEvent(ctx, owner.ID, created.ID))
	afterDelete, err := ts.ListScheduleEvents(ctx, owner.ID, "2026-11-25")
	require.NoError(t, err)
	require.Empty(t, afterDelete)
}
