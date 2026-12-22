package api

import (
	"context"
	"time"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"

	apipb "github.com/usememos/memos/proto/gen/api"
	"github.com/usememos/memos/store"
)

func validateFitnessDate(date string) error {
	parsed, err := time.Parse("2006-01-02", date)
	if err != nil || parsed.Format("2006-01-02") != date {
		return status.Error(codes.InvalidArgument, "date must use YYYY-MM-DD")
	}
	return nil
}

func fitnessSetsFromAPI(sets []*apipb.FitnessWorkoutSet) ([]*store.FitnessWorkoutSet, error) {
	if len(sets) < 1 || len(sets) > 30 {
		return nil, status.Error(codes.InvalidArgument, "set count must be between 1 and 30")
	}
	result := make([]*store.FitnessWorkoutSet, 0, len(sets))
	for index, set := range sets {
		if set == nil || set.WeightGrams == nil || set.GetWeightGrams() < 0 || set.GetWeightGrams() > 1_000_000 {
			return nil, status.Errorf(codes.InvalidArgument, "set %d needs a weight from 0 to 1000 kg", index+1)
		}
		if set.Reps != nil && (set.GetReps() < 1 || set.GetReps() > 10_000) {
			return nil, status.Errorf(codes.InvalidArgument, "set %d repetitions must be positive", index+1)
		}
		result = append(result, &store.FitnessWorkoutSet{Number: int32(index + 1), WeightGrams: set.GetWeightGrams(), Reps: set.Reps})
	}
	return result, nil
}

func fitnessWorkoutFromStore(workout *store.FitnessWorkout) *apipb.FitnessWorkout {
	result := &apipb.FitnessWorkout{
		Id: workout.ID, Date: workout.Date, ExerciseId: workout.ExerciseID,
		GroupTitle: workout.GroupTitle, ExerciseTitle: workout.ExerciseTitle,
		Sets: make([]*apipb.FitnessWorkoutSet, 0, len(workout.Sets)),
	}
	for _, set := range workout.Sets {
		weight := set.WeightGrams
		result.Sets = append(result.Sets, &apipb.FitnessWorkoutSet{Number: set.Number, WeightGrams: &weight, Reps: set.Reps})
	}
	return result
}

func (s *APIService) ListFitnessWorkouts(ctx context.Context, request *apipb.ListFitnessWorkoutsRequest) (*apipb.ListFitnessWorkoutsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	var workouts []*store.FitnessWorkout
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
		workouts, err = s.Store.ListFitnessWorkoutsBetween(ctx, user.ID, start, end)
	} else {
		if err := validateFitnessDate(request.GetDate()); err != nil {
			return nil, err
		}
		workouts, err = s.Store.ListFitnessWorkouts(ctx, user.ID, request.Date)
	}
	if err != nil {
		return nil, mapFitnessError(err)
	}
	result := &apipb.ListFitnessWorkoutsResponse{Workouts: make([]*apipb.FitnessWorkout, 0, len(workouts))}
	for _, workout := range workouts {
		result.Workouts = append(result.Workouts, fitnessWorkoutFromStore(workout))
	}
	return result, nil
}

func (s *APIService) CreateFitnessWorkout(ctx context.Context, request *apipb.CreateFitnessWorkoutRequest) (*apipb.FitnessWorkout, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if err := validateFitnessDate(request.GetDate()); err != nil {
		return nil, err
	}
	if request.GetExerciseId() == "" {
		return nil, status.Error(codes.InvalidArgument, "exercise id is required")
	}
	sets, err := fitnessSetsFromAPI(request.GetSets())
	if err != nil {
		return nil, err
	}
	workout, err := s.Store.CreateFitnessWorkout(ctx, user.ID, &store.FitnessWorkout{Date: request.Date, ExerciseID: request.ExerciseId, Sets: sets})
	if err != nil {
		return nil, mapFitnessError(err)
	}
	return fitnessWorkoutFromStore(workout), nil
}

func (s *APIService) UpdateFitnessWorkout(ctx context.Context, request *apipb.UpdateFitnessWorkoutRequest) (*apipb.FitnessWorkout, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" || request.GetExerciseId() == "" {
		return nil, status.Error(codes.InvalidArgument, "workout and exercise ids are required")
	}
	if err := validateFitnessDate(request.GetDate()); err != nil {
		return nil, err
	}
	sets, err := fitnessSetsFromAPI(request.GetSets())
	if err != nil {
		return nil, err
	}
	workout, err := s.Store.UpdateFitnessWorkout(ctx, user.ID, &store.FitnessWorkout{ID: request.Id, Date: request.Date, ExerciseID: request.ExerciseId, Sets: sets})
	if err != nil {
		return nil, mapFitnessError(err)
	}
	return fitnessWorkoutFromStore(workout), nil
}

func (s *APIService) DeleteFitnessWorkout(ctx context.Context, request *apipb.DeleteFitnessWorkoutRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "workout id is required")
	}
	if err := s.Store.DeleteFitnessWorkout(ctx, user.ID, request.Id); err != nil {
		return nil, mapFitnessError(err)
	}
	return &emptypb.Empty{}, nil
}
