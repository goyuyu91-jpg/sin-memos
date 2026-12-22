package api

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"

	apipb "github.com/usememos/memos/proto/gen/api"
	"github.com/usememos/memos/store"
)

func mapAccountingError(err error) error {
	switch {
	case errors.Is(err, store.ErrAccountingNotFound):
		return status.Error(codes.NotFound, "accounting item not found")
	case errors.Is(err, store.ErrAccountingAlreadyExists):
		return status.Error(codes.AlreadyExists, "this name already exists")
	default:
		return status.Errorf(codes.Internal, "accounting operation failed: %v", err)
	}
}

func validateAccountingDirection(direction string) error {
	if direction != "in" && direction != "out" {
		return status.Error(codes.InvalidArgument, "direction must be in or out")
	}
	return nil
}

func validateAccountingAmount(cents int64) error {
	// 1 cent to 10 million base units, e.g. CNY 0.01 to 10,000,000.00.
	if cents < 1 || cents > 1_000_000_000 {
		return status.Error(codes.InvalidArgument, "amount must be positive and within range")
	}
	return nil
}

func accountingCategoryFromStore(category *store.AccountingCategory) *apipb.AccountingCategory {
	return &apipb.AccountingCategory{Id: category.ID, Title: category.Title, Direction: category.Direction}
}

func accountingEntryFromStore(entry *store.AccountingEntry) *apipb.AccountingEntry {
	return &apipb.AccountingEntry{
		Id: entry.ID, Date: entry.Date, Direction: entry.Direction, AmountCents: entry.AmountCents,
		CategoryId: entry.CategoryID, CategoryTitle: entry.CategoryTitle,
		AccountTitle: entry.AccountTitle, Notes: entry.Notes,
	}
}

func (s *APIService) ListAccountingCategories(ctx context.Context, _ *apipb.ListAccountingCategoriesRequest) (*apipb.ListAccountingCategoriesResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	categories, err := s.Store.ListAccountingCategories(ctx, user.ID)
	if err != nil {
		return nil, mapAccountingError(err)
	}
	result := &apipb.ListAccountingCategoriesResponse{Categories: make([]*apipb.AccountingCategory, 0, len(categories))}
	for _, category := range categories {
		result.Categories = append(result.Categories, accountingCategoryFromStore(category))
	}
	return result, nil
}

func (s *APIService) CreateAccountingCategory(ctx context.Context, request *apipb.CreateAccountingCategoryRequest) (*apipb.AccountingCategory, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	title, err := fitnessTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	if err := validateAccountingDirection(request.GetDirection()); err != nil {
		return nil, err
	}
	category, err := s.Store.CreateAccountingCategory(ctx, user.ID, title, request.GetDirection())
	if err != nil {
		return nil, mapAccountingError(err)
	}
	return accountingCategoryFromStore(category), nil
}

func (s *APIService) UpdateAccountingCategory(ctx context.Context, request *apipb.UpdateAccountingCategoryRequest) (*apipb.AccountingCategory, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "category id is required")
	}
	title, err := fitnessTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	category, err := s.Store.UpdateAccountingCategory(ctx, user.ID, request.GetId(), title)
	if err != nil {
		return nil, mapAccountingError(err)
	}
	return accountingCategoryFromStore(category), nil
}

func (s *APIService) ListAccountingEntries(ctx context.Context, request *apipb.ListAccountingEntriesRequest) (*apipb.ListAccountingEntriesResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	day, start, end, err := scheduleRangeOrDay(request.GetDay(), request.GetStartDay(), request.GetEndDay())
	if err != nil {
		return nil, err
	}
	var entries []*store.AccountingEntry
	if start != "" {
		entries, err = s.Store.ListAccountingEntriesBetween(ctx, user.ID, start, end)
	} else {
		entries, err = s.Store.ListAccountingEntries(ctx, user.ID, day)
	}
	if err != nil {
		return nil, mapAccountingError(err)
	}
	result := &apipb.ListAccountingEntriesResponse{Entries: make([]*apipb.AccountingEntry, 0, len(entries))}
	for _, entry := range entries {
		result.Entries = append(result.Entries, accountingEntryFromStore(entry))
	}
	return result, nil
}

func (s *APIService) accountingEntryInput(ctx context.Context, userID int32, id, date string, amountCents int64, categoryID, accountTitle, notes string) (*store.AccountingEntry, error) {
	_ = ctx
	_ = userID
	if err := validateScheduleDay(date); err != nil {
		return nil, err
	}
	if err := validateAccountingAmount(amountCents); err != nil {
		return nil, err
	}
	if categoryID == "" {
		return nil, status.Error(codes.InvalidArgument, "category id is required")
	}
	accountTitle = strings.TrimSpace(accountTitle)
	if utf8.RuneCountInString(accountTitle) > 80 {
		return nil, status.Error(codes.InvalidArgument, "account title must be at most 80 characters")
	}
	notes, err := scheduleText(notes, 2000)
	if err != nil {
		return nil, err
	}
	return &store.AccountingEntry{
		ID: id, Date: date, AmountCents: amountCents, CategoryID: categoryID,
		AccountTitle: accountTitle, Notes: notes,
	}, nil
}

func (s *APIService) CreateAccountingEntry(ctx context.Context, request *apipb.CreateAccountingEntryRequest) (*apipb.AccountingEntry, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	input, err := s.accountingEntryInput(ctx, user.ID, "", request.GetDate(), request.GetAmountCents(), request.GetCategoryId(), request.GetAccountTitle(), request.GetNotes())
	if err != nil {
		return nil, err
	}
	entry, err := s.Store.CreateAccountingEntry(ctx, user.ID, input)
	if err != nil {
		return nil, mapAccountingError(err)
	}
	return accountingEntryFromStore(entry), nil
}

func (s *APIService) UpdateAccountingEntry(ctx context.Context, request *apipb.UpdateAccountingEntryRequest) (*apipb.AccountingEntry, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "entry id is required")
	}
	input, err := s.accountingEntryInput(ctx, user.ID, request.GetId(), request.GetDate(), request.GetAmountCents(), request.GetCategoryId(), request.GetAccountTitle(), request.GetNotes())
	if err != nil {
		return nil, err
	}
	entry, err := s.Store.UpdateAccountingEntry(ctx, user.ID, input)
	if err != nil {
		return nil, mapAccountingError(err)
	}
	return accountingEntryFromStore(entry), nil
}

func (s *APIService) DeleteAccountingEntry(ctx context.Context, request *apipb.DeleteAccountingEntryRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "entry id is required")
	}
	if err := s.Store.DeleteAccountingEntry(ctx, user.ID, request.GetId()); err != nil {
		return nil, mapAccountingError(err)
	}
	return &emptypb.Empty{}, nil
}
