package api

import (
	"context"
	"strings"
	"unicode/utf8"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"

	apipb "github.com/usememos/memos/proto/gen/api"
	"github.com/usememos/memos/store"
)

var fitnessMealTypes = map[string]bool{"breakfast": true, "lunch": true, "dinner": true, "snack": true}

func validateFitnessMealInput(date, mealType, title string, kcal *int32, notes string) (*store.FitnessMeal, error) {
	if err := validateFitnessDate(date); err != nil {
		return nil, err
	}
	if !fitnessMealTypes[mealType] {
		return nil, status.Error(codes.InvalidArgument, "meal_type must be breakfast, lunch, dinner or snack")
	}
	title = strings.TrimSpace(title)
	if title == "" || utf8.RuneCountInString(title) > 160 {
		return nil, status.Error(codes.InvalidArgument, "title must contain 1 to 160 characters")
	}
	if kcal != nil && (*kcal < 0 || *kcal > 20_000) {
		return nil, status.Error(codes.InvalidArgument, "kcal must be between 0 and 20000")
	}
	notes, err := scheduleText(notes, 2000)
	if err != nil {
		return nil, err
	}
	return &store.FitnessMeal{Date: date, MealType: mealType, Title: title, Kcal: kcal, Notes: notes}, nil
}

func fitnessMealFromStore(meal *store.FitnessMeal) *apipb.FitnessMeal {
	result := &apipb.FitnessMeal{
		Id: meal.ID, Date: meal.Date, MealType: meal.MealType, Title: meal.Title, Notes: meal.Notes,
	}
	if meal.Kcal != nil {
		value := *meal.Kcal
		result.Kcal = &value
	}
	return result
}

func (s *APIService) ListFitnessMeals(ctx context.Context, request *apipb.ListFitnessMealsRequest) (*apipb.ListFitnessMealsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	var meals []*store.FitnessMeal
	if request.GetStartDate() != "" || request.GetEndDate() != "" {
		start := request.GetStartDate()
		end := request.GetEndDate()
		if start == "" || end == "" {
			return nil, status.Error(codes.InvalidArgument, "range lookups need both start_date and end_date")
		}
		if err := validateFitnessDate(start); err != nil {
			return nil, err
		}
		if err := validateFitnessDate(end); err != nil {
			return nil, err
		}
		if start > end {
			return nil, status.Error(codes.InvalidArgument, "start_date must not be after end_date")
		}
		meals, err = s.Store.ListFitnessMealsBetween(ctx, user.ID, start, end)
	} else {
		if err := validateFitnessDate(request.GetDate()); err != nil {
			return nil, err
		}
		meals, err = s.Store.ListFitnessMeals(ctx, user.ID, request.GetDate())
	}
	if err != nil {
		return nil, mapFitnessError(err)
	}
	result := &apipb.ListFitnessMealsResponse{Meals: make([]*apipb.FitnessMeal, 0, len(meals))}
	for _, meal := range meals {
		result.Meals = append(result.Meals, fitnessMealFromStore(meal))
	}
	return result, nil
}

func (s *APIService) CreateFitnessMeal(ctx context.Context, request *apipb.CreateFitnessMealRequest) (*apipb.FitnessMeal, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	input, err := validateFitnessMealInput(request.GetDate(), request.GetMealType(), request.GetTitle(), request.Kcal, request.GetNotes())
	if err != nil {
		return nil, err
	}
	meal, err := s.Store.CreateFitnessMeal(ctx, user.ID, input)
	if err != nil {
		return nil, mapFitnessError(err)
	}
	return fitnessMealFromStore(meal), nil
}

func (s *APIService) UpdateFitnessMeal(ctx context.Context, request *apipb.UpdateFitnessMealRequest) (*apipb.FitnessMeal, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "meal id is required")
	}
	input, err := validateFitnessMealInput(request.GetDate(), request.GetMealType(), request.GetTitle(), request.Kcal, request.GetNotes())
	if err != nil {
		return nil, err
	}
	input.ID = request.GetId()
	meal, err := s.Store.UpdateFitnessMeal(ctx, user.ID, input)
	if err != nil {
		return nil, mapFitnessError(err)
	}
	return fitnessMealFromStore(meal), nil
}

func (s *APIService) DeleteFitnessMeal(ctx context.Context, request *apipb.DeleteFitnessMealRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "meal id is required")
	}
	if err := s.Store.DeleteFitnessMeal(ctx, user.ID, request.GetId()); err != nil {
		return nil, mapFitnessError(err)
	}
	return &emptypb.Empty{}, nil
}
