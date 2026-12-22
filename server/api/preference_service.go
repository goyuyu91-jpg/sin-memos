package api

import (
	"context"
	"regexp"
	"unicode/utf8"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"

	apipb "github.com/usememos/memos/proto/gen/api"
)

var sinPreferenceKeyPattern = regexp.MustCompile(`^[a-zA-Z0-9._-]{1,100}$`)

func validateSinPreference(key, value string) error {
	if !sinPreferenceKeyPattern.MatchString(key) {
		return status.Error(codes.InvalidArgument, "preference key must be 1-100 chars of letters, digits, dot, dash or underscore")
	}
	if utf8.RuneCountInString(value) > 8000 {
		return status.Error(codes.InvalidArgument, "preference value must be at most 8000 characters")
	}
	return nil
}

func (s *APIService) ListSinPreferences(ctx context.Context, _ *apipb.ListSinPreferencesRequest) (*apipb.ListSinPreferencesResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	preferences, err := s.Store.ListSinPreferences(ctx, user.ID)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list preferences: %v", err)
	}
	response := &apipb.ListSinPreferencesResponse{Preferences: []*apipb.SinPreference{}}
	for _, preference := range preferences {
		response.Preferences = append(response.Preferences, &apipb.SinPreference{Key: preference.Key, Value: preference.Value})
	}
	return response, nil
}

func (s *APIService) UpsertSinPreference(ctx context.Context, request *apipb.UpsertSinPreferenceRequest) (*apipb.SinPreference, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if err := validateSinPreference(request.GetKey(), request.GetValue()); err != nil {
		return nil, err
	}
	preference, err := s.Store.UpsertSinPreference(ctx, user.ID, request.GetKey(), request.GetValue())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to save preference: %v", err)
	}
	return &apipb.SinPreference{Key: preference.Key, Value: preference.Value}, nil
}

func (s *APIService) DeleteSinPreference(ctx context.Context, request *apipb.DeleteSinPreferenceRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if !sinPreferenceKeyPattern.MatchString(request.GetKey()) {
		return nil, status.Error(codes.InvalidArgument, "invalid preference key")
	}
	if err := s.Store.DeleteSinPreference(ctx, user.ID, request.GetKey()); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to delete preference: %v", err)
	}
	return &emptypb.Empty{}, nil
}
