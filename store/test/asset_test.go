package test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestAssetLifecycleAndOwnerBoundary(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "asset-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	other, err := ts.CreateUser(ctx, &store.User{Username: "asset-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)

	cash, err := ts.CreateAssetAccount(ctx, owner.ID, "现金", "cash", "钱包")
	require.NoError(t, err)
	require.Equal(t, "cash", cash.Kind)
	require.Nil(t, cash.LatestAmountCents, "no snapshot yet")
	broker, err := ts.CreateAssetAccount(ctx, owner.ID, "股票账户", "invest", "")
	require.NoError(t, err)

	// Record valuations, including a negative liability.
	_, err = ts.UpsertAssetSnapshot(ctx, owner.ID, &store.AssetSnapshot{AccountID: cash.ID, Date: "2026-11-01", AmountCents: 100000})
	require.NoError(t, err)
	_, err = ts.UpsertAssetSnapshot(ctx, owner.ID, &store.AssetSnapshot{AccountID: cash.ID, Date: "2026-11-18", AmountCents: 125050})
	require.NoError(t, err)
	_, err = ts.UpsertAssetSnapshot(ctx, owner.ID, &store.AssetSnapshot{AccountID: broker.ID, Date: "2026-11-18", AmountCents: -50000})
	require.NoError(t, err)

	// Same account-day upserts instead of duplicating.
	updated, err := ts.UpsertAssetSnapshot(ctx, owner.ID, &store.AssetSnapshot{AccountID: cash.ID, Date: "2026-11-18", AmountCents: 130000})
	require.NoError(t, err)
	require.Equal(t, int64(130000), updated.AmountCents)

	accounts, err := ts.ListAssetAccounts(ctx, owner.ID)
	require.NoError(t, err)
	require.Len(t, accounts, 2)
	var latestCash, latestBroker *store.AssetAccount
	for _, account := range accounts {
		switch account.ID {
		case cash.ID:
			latestCash = account
		case broker.ID:
			latestBroker = account
		}
	}
	require.NotNil(t, latestCash)
	require.Equal(t, int64(130000), *latestCash.LatestAmountCents, "latest snapshot wins after upsert")
	require.Equal(t, "2026-11-18", *latestCash.LatestDate)
	require.NotNil(t, latestBroker)
	require.Equal(t, int64(-50000), *latestBroker.LatestAmountCents, "liabilities stay negative")

	snapshots, err := ts.ListAssetSnapshots(ctx, owner.ID, cash.ID)
	require.NoError(t, err)
	require.Len(t, snapshots, 2, "upsert keeps one row per account-day")
	require.Equal(t, "2026-11-18", snapshots[0].Date, "newest first")

	// Another user cannot read or write the owner's accounts or snapshots.
	_, err = ts.ListAssetSnapshots(ctx, other.ID, cash.ID)
	require.ErrorIs(t, err, store.ErrAssetNotFound)
	_, err = ts.UpsertAssetSnapshot(ctx, other.ID, &store.AssetSnapshot{AccountID: cash.ID, Date: "2026-11-18", AmountCents: 1})
	require.ErrorIs(t, err, store.ErrAssetNotFound)
	otherAccounts, err := ts.ListAssetAccounts(ctx, other.ID)
	require.NoError(t, err)
	require.Empty(t, otherAccounts)

	// Rename and delete cascade.
	_, err = ts.UpdateAssetAccount(ctx, owner.ID, cash.ID, "现金（钱包+备用）", "cash", "")
	require.NoError(t, err)
	require.NoError(t, ts.DeleteAssetSnapshot(ctx, owner.ID, snapshots[1].ID))
	remaining, err := ts.ListAssetSnapshots(ctx, owner.ID, cash.ID)
	require.NoError(t, err)
	require.Len(t, remaining, 1)

	require.NoError(t, ts.DeleteAssetAccount(ctx, owner.ID, cash.ID))
	_, err = ts.ListAssetSnapshots(ctx, owner.ID, cash.ID)
	require.ErrorIs(t, err, store.ErrAssetNotFound)
	accounts, err = ts.ListAssetAccounts(ctx, owner.ID)
	require.NoError(t, err)
	require.Len(t, accounts, 1)
	require.ErrorIs(t, ts.DeleteAssetAccount(ctx, owner.ID, cash.ID), store.ErrAssetNotFound)
}
