package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
)

var (
	ErrAccountingNotFound      = errors.New("accounting item not found")
	ErrAccountingAlreadyExists = errors.New("accounting item already exists")
)

type AccountingCategory struct {
	ID        string
	Title     string
	Direction string
}

type AccountingEntry struct {
	ID            string
	Date          string
	Direction     string
	AmountCents   int64
	CategoryID    string
	CategoryTitle string
	AccountTitle  string
	Notes         string
}

func (s *Store) accountingQuery(query string) string {
	return s.fitnessQuery(query)
}

func accountingMutationError(err error) error {
	if err == nil {
		return nil
	}
	message := strings.ToLower(err.Error())
	if strings.Contains(message, "unique") || strings.Contains(message, "duplicate") {
		return ErrAccountingAlreadyExists
	}
	return err
}

var defaultAccountingCategories = []struct {
	Title     string
	Direction string
}{
	{"餐饮", "out"}, {"交通", "out"}, {"购物", "out"}, {"居家", "out"},
	{"医疗", "out"}, {"娱乐", "out"}, {"其他支出", "out"},
	{"工资", "in"}, {"奖金", "in"}, {"理财", "in"}, {"其他收入", "in"},
}

func (s *Store) seedAccountingCategories(ctx context.Context, ownerID int32) error {
	// Fast path: seeds already exist. The unique index on (owner_id, seed_key)
	// plus INSERT ... IGNORE still protects concurrent first-time seeding.
	var seeded int
	if err := s.driver.GetDB().QueryRowContext(ctx, s.accountingQuery(
		"SELECT COUNT(*) FROM accounting_category WHERE owner_id = ? AND seed_key IS NOT NULL"), ownerID).Scan(&seeded); err != nil {
		return err
	}
	if seeded > 0 {
		return nil
	}
	query := "INSERT INTO accounting_category (id, owner_id, title, direction, seed_key) VALUES (?, ?, ?, ?, ?)"
	switch s.profile.Driver {
	case "mysql":
		query = "INSERT IGNORE INTO accounting_category (id, owner_id, title, direction, seed_key) VALUES (?, ?, ?, ?, ?)"
	case "postgres":
		query += " ON CONFLICT DO NOTHING"
	default:
		query = "INSERT OR IGNORE INTO accounting_category (id, owner_id, title, direction, seed_key) VALUES (?, ?, ?, ?, ?)"
	}
	query = s.accountingQuery(query)
	for index, category := range defaultAccountingCategories {
		seedKey := fmt.Sprintf("default_%s_%d", category.Direction, index)
		if _, err := s.driver.GetDB().ExecContext(ctx, query, uuid.NewString(), ownerID, category.Title, category.Direction, seedKey); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) ListAccountingCategories(ctx context.Context, ownerID int32) ([]*AccountingCategory, error) {
	if err := s.seedAccountingCategories(ctx, ownerID); err != nil {
		return nil, err
	}
	rows, err := s.driver.GetDB().QueryContext(ctx, s.accountingQuery(
		"SELECT id, title, direction FROM accounting_category WHERE owner_id = ? ORDER BY created_ts, id"), ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	categories := []*AccountingCategory{}
	for rows.Next() {
		category := &AccountingCategory{}
		if err := rows.Scan(&category.ID, &category.Title, &category.Direction); err != nil {
			return nil, err
		}
		categories = append(categories, category)
	}
	return categories, rows.Err()
}

func (s *Store) CreateAccountingCategory(ctx context.Context, ownerID int32, title, direction string) (*AccountingCategory, error) {
	category := &AccountingCategory{ID: uuid.NewString(), Title: title, Direction: direction}
	_, err := s.driver.GetDB().ExecContext(ctx, s.accountingQuery(
		"INSERT INTO accounting_category (id, owner_id, title, direction) VALUES (?, ?, ?, ?)"),
		category.ID, ownerID, title, direction)
	if err != nil {
		return nil, accountingMutationError(err)
	}
	return category, nil
}

func (s *Store) UpdateAccountingCategory(ctx context.Context, ownerID int32, id, title string) (*AccountingCategory, error) {
	var direction string
	err := s.driver.GetDB().QueryRowContext(ctx, s.accountingQuery(
		"SELECT direction FROM accounting_category WHERE id = ? AND owner_id = ?"), id, ownerID).Scan(&direction)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrAccountingNotFound
	}
	if err != nil {
		return nil, err
	}
	_, err = s.driver.GetDB().ExecContext(ctx, s.accountingQuery(
		"UPDATE accounting_category SET title = ? WHERE id = ? AND owner_id = ?"), title, id, ownerID)
	if err != nil {
		return nil, accountingMutationError(err)
	}
	return &AccountingCategory{ID: id, Title: title, Direction: direction}, nil
}

// accountingCategorySnapshot returns the category direction and title for entry storage.
func (s *Store) accountingCategorySnapshot(ctx context.Context, ownerID int32, categoryID string) (string, string, error) {
	var direction, title string
	err := s.driver.GetDB().QueryRowContext(ctx, s.accountingQuery(
		"SELECT direction, title FROM accounting_category WHERE id = ? AND owner_id = ?"), categoryID, ownerID).Scan(&direction, &title)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", ErrAccountingNotFound
	}
	return direction, title, err
}

func (s *Store) CreateAccountingEntry(ctx context.Context, ownerID int32, entry *AccountingEntry) (*AccountingEntry, error) {
	direction, title, err := s.accountingCategorySnapshot(ctx, ownerID, entry.CategoryID)
	if err != nil {
		return nil, err
	}
	entry.ID = uuid.NewString()
	entry.Direction = direction
	entry.CategoryTitle = title
	_, err = s.driver.GetDB().ExecContext(ctx, s.accountingQuery(
		"INSERT INTO accounting_entry (id, owner_id, entry_date, direction, amount_cents, category_id, category_title, account_title, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"),
		entry.ID, ownerID, entry.Date, entry.Direction, entry.AmountCents, entry.CategoryID, entry.CategoryTitle, entry.AccountTitle, entry.Notes)
	if err != nil {
		return nil, err
	}
	return entry, nil
}

func (s *Store) listAccountingEntries(ctx context.Context, ownerID int32, condition string, args ...any) ([]*AccountingEntry, error) {
	query := "SELECT id, entry_date, direction, amount_cents, category_id, category_title, account_title, notes FROM accounting_entry WHERE owner_id = ?" + condition + " ORDER BY entry_date, created_ts, id"
	rows, err := s.driver.GetDB().QueryContext(ctx, s.accountingQuery(query), append([]any{ownerID}, args...)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entries := []*AccountingEntry{}
	for rows.Next() {
		entry := &AccountingEntry{}
		if err := rows.Scan(&entry.ID, &entry.Date, &entry.Direction, &entry.AmountCents, &entry.CategoryID, &entry.CategoryTitle, &entry.AccountTitle, &entry.Notes); err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

// ListAccountingEntries returns a user's entries on a single day.
func (s *Store) ListAccountingEntries(ctx context.Context, ownerID int32, day string) ([]*AccountingEntry, error) {
	return s.listAccountingEntries(ctx, ownerID, " AND entry_date = ?", day)
}

// ListAccountingEntriesBetween returns entries whose dates fall within [start, end] inclusive.
func (s *Store) ListAccountingEntriesBetween(ctx context.Context, ownerID int32, start, end string) ([]*AccountingEntry, error) {
	return s.listAccountingEntries(ctx, ownerID, " AND entry_date >= ? AND entry_date <= ?", start, end)
}

func (s *Store) UpdateAccountingEntry(ctx context.Context, ownerID int32, entry *AccountingEntry) (*AccountingEntry, error) {
	direction, title, err := s.accountingCategorySnapshot(ctx, ownerID, entry.CategoryID)
	if err != nil {
		return nil, err
	}
	entry.Direction = direction
	entry.CategoryTitle = title
	result, err := s.driver.GetDB().ExecContext(ctx, s.accountingQuery(
		"UPDATE accounting_entry SET entry_date = ?, direction = ?, amount_cents = ?, category_id = ?, category_title = ?, account_title = ?, notes = ? WHERE id = ? AND owner_id = ?"),
		entry.Date, entry.Direction, entry.AmountCents, entry.CategoryID, entry.CategoryTitle, entry.AccountTitle, entry.Notes, entry.ID, ownerID)
	if err != nil {
		return nil, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if affected == 0 {
		return nil, ErrAccountingNotFound
	}
	return entry, nil
}

func (s *Store) DeleteAccountingEntry(ctx context.Context, ownerID int32, id string) error {
	result, err := s.driver.GetDB().ExecContext(ctx, s.accountingQuery("DELETE FROM accounting_entry WHERE id = ? AND owner_id = ?"), id, ownerID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrAccountingNotFound
	}
	return nil
}
