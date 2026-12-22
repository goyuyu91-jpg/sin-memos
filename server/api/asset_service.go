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

var assetKinds = map[string]bool{"cash": true, "bank": true, "invest": true, "property": true, "other": true}

func mapAssetError(err error) error {
	switch {
	case errors.Is(err, store.ErrAssetNotFound):
		return status.Error(codes.NotFound, "asset item not found")
	default:
		return status.Errorf(codes.Internal, "asset operation failed: %v", err)
	}
}

func assetAccountFromStore(account *store.AssetAccount) *apipb.AssetAccount {
	result := &apipb.AssetAccount{Id: account.ID, Title: account.Title, Kind: account.Kind, Notes: account.Notes}
	if account.LatestAmountCents != nil {
		result.LatestAmountCents = account.LatestAmountCents
	}
	if account.LatestDate != nil {
		result.LatestDate = account.LatestDate
	}
	return result
}

func assetSnapshotFromStore(snapshot *store.AssetSnapshot) *apipb.AssetSnapshot {
	return &apipb.AssetSnapshot{Id: snapshot.ID, AccountId: snapshot.AccountID, Date: snapshot.Date, AmountCents: snapshot.AmountCents}
}

func validateAssetInput(title, kind, notes string) error {
	if _, err := fitnessTitle(title); err != nil {
		return err
	}
	if !assetKinds[kind] {
		return status.Error(codes.InvalidArgument, "kind must be cash, bank, invest, property or other")
	}
	if utf8.RuneCountInString(strings.TrimSpace(notes)) > 500 {
		return status.Error(codes.InvalidArgument, "notes must be at most 500 characters")
	}
	return nil
}

func (s *APIService) ListAssetAccounts(ctx context.Context, _ *apipb.ListAssetAccountsRequest) (*apipb.ListAssetAccountsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	accounts, err := s.Store.ListAssetAccounts(ctx, user.ID)
	if err != nil {
		return nil, mapAssetError(err)
	}
	result := &apipb.ListAssetAccountsResponse{Accounts: make([]*apipb.AssetAccount, 0, len(accounts))}
	for _, account := range accounts {
		result.Accounts = append(result.Accounts, assetAccountFromStore(account))
	}
	return result, nil
}

func (s *APIService) CreateAssetAccount(ctx context.Context, request *apipb.CreateAssetAccountRequest) (*apipb.AssetAccount, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if err := validateAssetInput(request.GetTitle(), request.GetKind(), request.GetNotes()); err != nil {
		return nil, err
	}
	account, err := s.Store.CreateAssetAccount(ctx, user.ID, strings.TrimSpace(request.GetTitle()), request.GetKind(), strings.TrimSpace(request.GetNotes()))
	if err != nil {
		return nil, mapAssetError(err)
	}
	return assetAccountFromStore(account), nil
}

func (s *APIService) UpdateAssetAccount(ctx context.Context, request *apipb.UpdateAssetAccountRequest) (*apipb.AssetAccount, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "account id is required")
	}
	if err := validateAssetInput(request.GetTitle(), request.GetKind(), request.GetNotes()); err != nil {
		return nil, err
	}
	account, err := s.Store.UpdateAssetAccount(ctx, user.ID, request.GetId(), strings.TrimSpace(request.GetTitle()), request.GetKind(), strings.TrimSpace(request.GetNotes()))
	if err != nil {
		return nil, mapAssetError(err)
	}
	return assetAccountFromStore(account), nil
}

func (s *APIService) DeleteAssetAccount(ctx context.Context, request *apipb.DeleteAssetAccountRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "account id is required")
	}
	if err := s.Store.DeleteAssetAccount(ctx, user.ID, request.GetId()); err != nil {
		return nil, mapAssetError(err)
	}
	return &emptypb.Empty{}, nil
}

func (s *APIService) ListAssetSnapshots(ctx context.Context, request *apipb.ListAssetSnapshotsRequest) (*apipb.ListAssetSnapshotsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetAccountId() == "" {
		return nil, status.Error(codes.InvalidArgument, "account id is required")
	}
	snapshots, err := s.Store.ListAssetSnapshots(ctx, user.ID, request.GetAccountId())
	if err != nil {
		return nil, mapAssetError(err)
	}
	result := &apipb.ListAssetSnapshotsResponse{Snapshots: make([]*apipb.AssetSnapshot, 0, len(snapshots))}
	for _, snapshot := range snapshots {
		result.Snapshots = append(result.Snapshots, assetSnapshotFromStore(snapshot))
	}
	return result, nil
}

func (s *APIService) UpsertAssetSnapshot(ctx context.Context, request *apipb.UpsertAssetSnapshotRequest) (*apipb.AssetSnapshot, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetAccountId() == "" {
		return nil, status.Error(codes.InvalidArgument, "account id is required")
	}
	if err := validateScheduleDay(request.GetDate()); err != nil {
		return nil, err
	}
	// Valuations may be negative (liabilities); cap at ±10 billion base units.
	if request.GetAmountCents() > 1_000_000_000_000 || request.GetAmountCents() < -1_000_000_000_000 {
		return nil, status.Error(codes.InvalidArgument, "amount is out of range")
	}
	snapshot, err := s.Store.UpsertAssetSnapshot(ctx, user.ID, &store.AssetSnapshot{
		AccountID: request.GetAccountId(), Date: request.GetDate(), AmountCents: request.GetAmountCents(),
	})
	if err != nil {
		return nil, mapAssetError(err)
	}
	return assetSnapshotFromStore(snapshot), nil
}

func (s *APIService) DeleteAssetSnapshot(ctx context.Context, request *apipb.DeleteAssetSnapshotRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "snapshot id is required")
	}
	if err := s.Store.DeleteAssetSnapshot(ctx, user.ID, request.GetId()); err != nil {
		return nil, mapAssetError(err)
	}
	return &emptypb.Empty{}, nil
}
