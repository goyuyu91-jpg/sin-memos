package test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestSinPreferenceUpsertAndIsolation(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "pref-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	other, err := ts.CreateUser(ctx, &store.User{Username: "pref-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)

	_, err = ts.UpsertSinPreference(ctx, owner.ID, "monthly-budget-cents", "10000")
	require.NoError(t, err)
	_, err = ts.UpsertSinPreference(ctx, owner.ID, "review-note-2026-11", "十一月寄语")
	require.NoError(t, err)

	// Upsert overwrites the same key instead of duplicating it.
	_, err = ts.UpsertSinPreference(ctx, owner.ID, "monthly-budget-cents", "20000")
	require.NoError(t, err)

	preferences, err := ts.ListSinPreferences(ctx, owner.ID)
	require.NoError(t, err)
	require.Len(t, preferences, 2)
	require.Equal(t, "monthly-budget-cents", preferences[0].Key)
	require.Equal(t, "20000", preferences[0].Value)
	require.Equal(t, "十一月寄语", preferences[1].Value)

	// Keys are isolated per account.
	otherPreferences, err := ts.ListSinPreferences(ctx, other.ID)
	require.NoError(t, err)
	require.Empty(t, otherPreferences)

	require.NoError(t, ts.DeleteSinPreference(ctx, owner.ID, "monthly-budget-cents"))
	preferences, err = ts.ListSinPreferences(ctx, owner.ID)
	require.NoError(t, err)
	require.Len(t, preferences, 1)
	// Deleting a missing key is a no-op.
	require.NoError(t, ts.DeleteSinPreference(ctx, owner.ID, "monthly-budget-cents"))
}
