package api

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	apipb "github.com/usememos/memos/proto/gen/api"
	"github.com/usememos/memos/store"
)

func (s *APIService) currentFitnessUser(ctx context.Context) (*store.User, error) {
	user, err := s.fetchCurrentUser(ctx)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to get current user: %v", err)
	}
	if user == nil {
		return nil, status.Error(codes.Unauthenticated, "sign in to manage fitness catalog")
	}
	return user, nil
}

func fitnessTitle(title string) (string, error) {
	title = strings.TrimSpace(title)
	if title == "" || utf8.RuneCountInString(title) > 80 {
		return "", status.Error(codes.InvalidArgument, "title must contain 1 to 80 characters")
	}
	return title, nil
}

func mapFitnessError(err error) error {
	switch {
	case errors.Is(err, store.ErrFitnessNotFound):
		return status.Error(codes.NotFound, "fitness item not found")
	case errors.Is(err, store.ErrFitnessAlreadyExists):
		return status.Error(codes.AlreadyExists, "this name already exists")
	default:
		return status.Errorf(codes.Internal, "fitness catalog operation failed: %v", err)
	}
}

func fitnessGroupFromStore(group *store.FitnessGroup) *apipb.FitnessGroup {
	result := &apipb.FitnessGroup{Id: group.ID, Title: group.Title, Exercises: []*apipb.FitnessExercise{}}
	for _, exercise := range group.Exercises {
		result.Exercises = append(result.Exercises, fitnessExerciseFromStore(exercise))
	}
	return result
}

func fitnessExerciseFromStore(exercise *store.FitnessExercise) *apipb.FitnessExercise {
	return &apipb.FitnessExercise{Id: exercise.ID, GroupId: exercise.GroupID, Title: exercise.Title}
}

func (s *APIService) ListFitnessGroups(ctx context.Context, _ *apipb.ListFitnessGroupsRequest) (*apipb.ListFitnessGroupsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	groups, err := s.Store.ListFitnessGroups(ctx, user.ID)
	if err != nil {
		return nil, mapFitnessError(err)
	}
	result := &apipb.ListFitnessGroupsResponse{Groups: make([]*apipb.FitnessGroup, 0, len(groups))}
	for _, group := range groups {
		result.Groups = append(result.Groups, fitnessGroupFromStore(group))
	}
	return result, nil
}

func (s *APIService) CreateFitnessGroup(ctx context.Context, request *apipb.CreateFitnessGroupRequest) (*apipb.FitnessGroup, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	title, err := fitnessTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	group, err := s.Store.CreateFitnessGroup(ctx, user.ID, title)
	if err != nil {
		return nil, mapFitnessError(err)
	}
	return fitnessGroupFromStore(group), nil
}

func (s *APIService) UpdateFitnessGroup(ctx context.Context, request *apipb.UpdateFitnessGroupRequest) (*apipb.FitnessGroup, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "group id is required")
	}
	title, err := fitnessTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	group, err := s.Store.UpdateFitnessGroup(ctx, user.ID, request.Id, title)
	if err != nil {
		return nil, mapFitnessError(err)
	}
	return fitnessGroupFromStore(group), nil
}

func (s *APIService) CreateFitnessExercise(ctx context.Context, request *apipb.CreateFitnessExerciseRequest) (*apipb.FitnessExercise, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetGroupId() == "" {
		return nil, status.Error(codes.InvalidArgument, "group id is required")
	}
	title, err := fitnessTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	exercise, err := s.Store.CreateFitnessExercise(ctx, user.ID, request.GroupId, title)
	if err != nil {
		return nil, mapFitnessError(err)
	}
	return fitnessExerciseFromStore(exercise), nil
}

func (s *APIService) UpdateFitnessExercise(ctx context.Context, request *apipb.UpdateFitnessExerciseRequest) (*apipb.FitnessExercise, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "exercise id is required")
	}
	title, err := fitnessTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	exercise, err := s.Store.UpdateFitnessExercise(ctx, user.ID, request.Id, title)
	if err != nil {
		return nil, mapFitnessError(err)
	}
	return fitnessExerciseFromStore(exercise), nil
}
