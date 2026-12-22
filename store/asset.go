package store

import (
	"context"
	"database/sql"
	"errors"

	"github.com/google/uuid"
)

var ErrAssetNotFound = errors.New("asset item not found")

type AssetAccount struct {
	ID                string
	Title             string
	Kind              string
	Notes             string
	LatestAmountCents *int64
	LatestDate        *string
}

type AssetSnapshot struct {
	ID          string
	AccountID   string
	Date        string
	AmountCents int64
}

func (s *Store) assetQuery(query string) string {
	return s.fitnessQuery(query)
}

// ListAssetAccounts returns accounts with their latest valuation inlined, so the
// overview is a single query. The latest snapshot is resolved with a correlated
// subquery on snap_date plus id as the tiebreaker.
func (s *Store) ListAssetAccounts(ctx context.Context, ownerID int32) ([]*AssetAccount, error) {
	rows, err := s.driver.GetDB().QueryContext(ctx, s.assetQuery(`
SELECT a.id, a.title, a.kind, a.notes, s.amount_cents, s.snap_date
FROM asset_account a
LEFT JOIN asset_snapshot s ON s.id = (
  SELECT s2.id FROM asset_snapshot s2
  WHERE s2.owner_id = a.owner_id AND s2.account_id = a.id
  ORDER BY s2.snap_date DESC, s2.id DESC LIMIT 1
)
WHERE a.owner_id = ?
ORDER BY a.created_ts, a.id`), ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	accounts := []*AssetAccount{}
	for rows.Next() {
		account := &AssetAccount{}
		var amount sql.NullInt64
		var date sql.NullString
		if err := rows.Scan(&account.ID, &account.Title, &account.Kind, &account.Notes, &amount, &date); err != nil {
			return nil, err
		}
		if amount.Valid {
			account.LatestAmountCents = &amount.Int64
		}
		if date.Valid {
			account.LatestDate = &date.String
		}
		accounts = append(accounts, account)
	}
	return accounts, rows.Err()
}

func (s *Store) CreateAssetAccount(ctx context.Context, ownerID int32, title, kind, notes string) (*AssetAccount, error) {
	account := &AssetAccount{ID: uuid.NewString(), Title: title, Kind: kind, Notes: notes}
	_, err := s.driver.GetDB().ExecContext(ctx, s.assetQuery(
		"INSERT INTO asset_account (id, owner_id, title, kind, notes) VALUES (?, ?, ?, ?, ?)"),
		account.ID, ownerID, title, kind, notes)
	if err != nil {
		return nil, err
	}
	return account, nil
}

func (s *Store) UpdateAssetAccount(ctx context.Context, ownerID int32, id, title, kind, notes string) (*AssetAccount, error) {
	result, err := s.driver.GetDB().ExecContext(ctx, s.assetQuery(
		"UPDATE asset_account SET title = ?, kind = ?, notes = ? WHERE id = ? AND owner_id = ?"),
		title, kind, notes, id, ownerID)
	if err != nil {
		return nil, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if affected == 0 {
		return nil, ErrAssetNotFound
	}
	return &AssetAccount{ID: id, Title: title, Kind: kind, Notes: notes}, nil
}

// DeleteAssetAccount removes the account and all of its snapshots.
func (s *Store) DeleteAssetAccount(ctx context.Context, ownerID int32, id string) error {
	if _, err := s.driver.GetDB().ExecContext(ctx, s.assetQuery(
		"DELETE FROM asset_snapshot WHERE owner_id = ? AND account_id = ?"), ownerID, id); err != nil {
		return err
	}
	result, err := s.driver.GetDB().ExecContext(ctx, s.assetQuery(
		"DELETE FROM asset_account WHERE id = ? AND owner_id = ?"), id, ownerID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrAssetNotFound
	}
	return nil
}

func (s *Store) ListAssetSnapshots(ctx context.Context, ownerID int32, accountID string) ([]*AssetSnapshot, error) {
	// Ownership check keeps cross-account probing from leaking existence.
	var exists int
	if err := s.driver.GetDB().QueryRowContext(ctx, s.assetQuery(
		"SELECT COUNT(*) FROM asset_account WHERE id = ? AND owner_id = ?"), accountID, ownerID).Scan(&exists); err != nil {
		return nil, err
	}
	if exists == 0 {
		return nil, ErrAssetNotFound
	}
	rows, err := s.driver.GetDB().QueryContext(ctx, s.assetQuery(
		"SELECT id, account_id, snap_date, amount_cents FROM asset_snapshot WHERE owner_id = ? AND account_id = ? ORDER BY snap_date DESC, id DESC LIMIT 60"),
		ownerID, accountID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	snapshots := []*AssetSnapshot{}
	for rows.Next() {
		snapshot := &AssetSnapshot{}
		if err := rows.Scan(&snapshot.ID, &snapshot.AccountID, &snapshot.Date, &snapshot.AmountCents); err != nil {
			return nil, err
		}
		snapshots = append(snapshots, snapshot)
	}
	return snapshots, rows.Err()
}

// UpsertAssetSnapshot inserts or overwrites the valuation for one account-day.
func (s *Store) UpsertAssetSnapshot(ctx context.Context, ownerID int32, snapshot *AssetSnapshot) (*AssetSnapshot, error) {
	var exists int
	if err := s.driver.GetDB().QueryRowContext(ctx, s.assetQuery(
		"SELECT COUNT(*) FROM asset_account WHERE id = ? AND owner_id = ?"), snapshot.AccountID, ownerID).Scan(&exists); err != nil {
		return nil, err
	}
	if exists == 0 {
		return nil, ErrAssetNotFound
	}
	var id string
	err := s.driver.GetDB().QueryRowContext(ctx, s.assetQuery(
		"SELECT id FROM asset_snapshot WHERE owner_id = ? AND account_id = ? AND snap_date = ?"),
		ownerID, snapshot.AccountID, snapshot.Date).Scan(&id)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if id == "" {
		snapshot.ID = uuid.NewString()
		_, err = s.driver.GetDB().ExecContext(ctx, s.assetQuery(
			"INSERT INTO asset_snapshot (id, owner_id, account_id, snap_date, amount_cents) VALUES (?, ?, ?, ?, ?)"),
			snapshot.ID, ownerID, snapshot.AccountID, snapshot.Date, snapshot.AmountCents)
	} else {
		snapshot.ID = id
		_, err = s.driver.GetDB().ExecContext(ctx, s.assetQuery(
			"UPDATE asset_snapshot SET amount_cents = ? WHERE id = ? AND owner_id = ?"),
			snapshot.AmountCents, id, ownerID)
	}
	if err != nil {
		return nil, err
	}
	return snapshot, nil
}

func (s *Store) DeleteAssetSnapshot(ctx context.Context, ownerID int32, id string) error {
	result, err := s.driver.GetDB().ExecContext(ctx, s.assetQuery(
		"DELETE FROM asset_snapshot WHERE id = ? AND owner_id = ?"), id, ownerID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrAssetNotFound
	}
	return nil
}
