package test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestAccountingEntryLifecycleSnapshotAndOwnerBoundary(t *testing.T) {
	ctx := context.Background()
	ts := NewTestingStore(ctx, t)
	defer ts.Close()
	owner, err := ts.CreateUser(ctx, &store.User{Username: "acct-owner", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)
	other, err := ts.CreateUser(ctx, &store.User{Username: "acct-other", Role: store.RoleUser, PasswordHash: "hash"})
	require.NoError(t, err)

	categories, err := ts.ListAccountingCategories(ctx, owner.ID)
	require.NoError(t, err)
	require.GreaterOrEqual(t, len(categories), 11, "default income and expense categories are seeded")
	var dining *store.AccountingCategory
	for _, category := range categories {
		if category.Title == "餐饮" {
			dining = category
		}
	}
	require.NotNil(t, dining)
	require.Equal(t, "out", dining.Direction)

	created, err := ts.CreateAccountingEntry(ctx, owner.ID, &store.AccountingEntry{
		Date: "2026-11-18", AmountCents: 3250, CategoryID: dining.ID, AccountTitle: "现金", Notes: "午餐",
	})
	require.NoError(t, err)
	require.Equal(t, int64(3250), created.AmountCents)
	require.Equal(t, "out", created.Direction)
	require.Equal(t, "餐饮", created.CategoryTitle)

	income, err := ts.CreateAccountingCategory(ctx, owner.ID, "兼职", "in")
	require.NoError(t, err)
	_, err = ts.CreateAccountingEntry(ctx, owner.ID, &store.AccountingEntry{
		Date: "2026-11-20", AmountCents: 100, CategoryID: income.ID, Notes: "最小金额 0.01",
	})
	require.NoError(t, err)

	// Renaming the category must not rewrite history.
	_, err = ts.UpdateAccountingCategory(ctx, owner.ID, dining.ID, "外食")
	require.NoError(t, err)
	dayList, err := ts.ListAccountingEntries(ctx, owner.ID, "2026-11-18")
	require.NoError(t, err)
	require.Len(t, dayList, 1)
	require.Equal(t, "餐饮", dayList[0].CategoryTitle, "history keeps the category name recorded at entry")

	rangeList, err := ts.ListAccountingEntriesBetween(ctx, owner.ID, "2026-11-18", "2026-11-20")
	require.NoError(t, err)
	require.Len(t, rangeList, 2)
	require.Equal(t, "2026-11-20", rangeList[1].Date)
	require.Equal(t, int64(100), rangeList[1].AmountCents)

	updated, err := ts.UpdateAccountingEntry(ctx, owner.ID, &store.AccountingEntry{
		ID: created.ID, Date: "2026-11-19", AmountCents: 4000, CategoryID: dining.ID, AccountTitle: "招行", Notes: "改金额",
	})
	require.NoError(t, err)
	require.Equal(t, int64(4000), updated.AmountCents)
	require.Equal(t, "外食", updated.CategoryTitle, "re-saving uses the current category name")

	otherList, err := ts.ListAccountingEntriesBetween(ctx, other.ID, "2026-11-01", "2026-11-30")
	require.NoError(t, err)
	require.Empty(t, otherList)
	_, err = ts.CreateAccountingEntry(ctx, other.ID, &store.AccountingEntry{
		Date: "2026-11-18", AmountCents: 500, CategoryID: dining.ID,
	})
	require.ErrorIs(t, err, store.ErrAccountingNotFound, "another user's category cannot be referenced")
	_, err = ts.UpdateAccountingEntry(ctx, other.ID, &store.AccountingEntry{
		ID: created.ID, Date: "2026-11-19", AmountCents: 1, CategoryID: dining.ID,
	})
	require.ErrorIs(t, err, store.ErrAccountingNotFound)
	require.ErrorIs(t, ts.DeleteAccountingEntry(ctx, other.ID, created.ID), store.ErrAccountingNotFound)

	require.NoError(t, ts.DeleteAccountingEntry(ctx, owner.ID, created.ID))
	afterDelete, err := ts.ListAccountingEntries(ctx, owner.ID, "2026-11-19")
	require.NoError(t, err)
	require.Empty(t, afterDelete)
}
