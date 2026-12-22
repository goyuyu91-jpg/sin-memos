package api

import (
	"context"
	"errors"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"

	apipb "github.com/usememos/memos/proto/gen/api"
	"github.com/usememos/memos/store"
)

func mapHabitError(err error) error {
	switch {
	case errors.Is(err, store.ErrHabitNotFound):
		return status.Error(codes.NotFound, "habit not found")
	default:
		return status.Errorf(codes.Internal, "habit operation failed: %v", err)
	}
}

func validateHabitInput(title, notes string) error {
	if _, err := fitnessTitle(title); err != nil {
		return err
	}
	if utf8.RuneCountInString(strings.TrimSpace(notes)) > 500 {
		return status.Error(codes.InvalidArgument, "notes must be at most 500 characters")
	}
	return nil
}

func (s *APIService) ListHabits(ctx context.Context, request *apipb.ListHabitsRequest) (*apipb.ListHabitsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	day := request.GetDay()
	if day == "" {
		day = time.Now().Format("2006-01-02")
	}
	if err := validateScheduleDay(day); err != nil {
		return nil, err
	}
	habits, err := s.Store.ListHabits(ctx, user.ID)
	if err != nil {
		return nil, mapHabitError(err)
	}
	logs, err := s.Store.ListHabitLogsByOwner(ctx, user.ID)
	if err != nil {
		return nil, mapHabitError(err)
	}
	byHabit := map[string]map[string]bool{}
	for _, entry := range logs {
		if byHabit[entry.HabitID] == nil {
			byHabit[entry.HabitID] = map[string]bool{}
		}
		byHabit[entry.HabitID][entry.Date] = true
	}
	dayTime, _ := time.Parse("2006-01-02", day)
	thirtyDaysAgo := dayTime.AddDate(0, 0, -29).Format("2006-01-02")
	response := &apipb.ListHabitsResponse{Habits: []*apipb.Habit{}}
	for _, habit := range habits {
		dates := byHabit[habit.ID]
		done30 := 0
		for date := range dates {
			if date >= thirtyDaysAgo && date <= day {
				done30++
			}
		}
		// Streak counts backwards from today, or from yesterday when today is not done yet.
		streak := 0
		cursor := dayTime
		if !dates[day] {
			cursor = cursor.AddDate(0, 0, -1)
		}
		for dates[cursor.Format("2006-01-02")] {
			streak++
			cursor = cursor.AddDate(0, 0, -1)
		}
		response.Habits = append(response.Habits, &apipb.Habit{
			Id:            habit.ID,
			Title:         habit.Title,
			Notes:         habit.Notes,
			Archived:      habit.Archived,
			DoneToday:     dates[day],
			CurrentStreak: int32(streak),
			DoneLast_30:   int32(done30),
		})
	}
	return response, nil
}

func (s *APIService) CreateHabit(ctx context.Context, request *apipb.CreateHabitRequest) (*apipb.Habit, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	title := strings.TrimSpace(request.GetTitle())
	notes := strings.TrimSpace(request.GetNotes())
	if err := validateHabitInput(title, notes); err != nil {
		return nil, err
	}
	habit, err := s.Store.CreateHabit(ctx, user.ID, title, notes)
	if err != nil {
		return nil, mapHabitError(err)
	}
	return &apipb.Habit{Id: habit.ID, Title: habit.Title, Notes: habit.Notes}, nil
}

func (s *APIService) UpdateHabit(ctx context.Context, request *apipb.UpdateHabitRequest) (*apipb.Habit, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "id is required")
	}
	title := strings.TrimSpace(request.GetTitle())
	notes := strings.TrimSpace(request.GetNotes())
	if err := validateHabitInput(title, notes); err != nil {
		return nil, err
	}
	habit, err := s.Store.UpdateHabit(ctx, user.ID, request.GetId(), title, notes, request.GetArchived())
	if err != nil {
		return nil, mapHabitError(err)
	}
	return &apipb.Habit{Id: habit.ID, Title: habit.Title, Notes: habit.Notes, Archived: habit.Archived}, nil
}

func (s *APIService) DeleteHabit(ctx context.Context, request *apipb.DeleteHabitRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "id is required")
	}
	if err := s.Store.DeleteHabit(ctx, user.ID, request.GetId()); err != nil {
		return nil, mapHabitError(err)
	}
	return &emptypb.Empty{}, nil
}

func (s *APIService) ToggleHabitLog(ctx context.Context, request *apipb.ToggleHabitLogRequest) (*apipb.HabitLog, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetHabitId() == "" {
		return nil, status.Error(codes.InvalidArgument, "habit_id is required")
	}
	if err := validateScheduleDay(request.GetDate()); err != nil {
		return nil, err
	}
	done, err := s.Store.ToggleHabitLog(ctx, user.ID, request.GetHabitId(), request.GetDate())
	if err != nil {
		return nil, mapHabitError(err)
	}
	return &apipb.HabitLog{HabitId: request.GetHabitId(), Date: request.GetDate(), Done: done}, nil
}

func (s *APIService) ListHabitLogs(ctx context.Context, request *apipb.ListHabitLogsRequest) (*apipb.ListHabitLogsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetHabitId() == "" {
		return nil, status.Error(codes.InvalidArgument, "habit_id is required")
	}
	start := request.GetStartDay()
	end := request.GetEndDay()
	if start == "" {
		start = "2000-01-01"
	}
	if end == "" {
		end = time.Now().Format("2006-01-02")
	}
	if err := validateScheduleDay(start); err != nil {
		return nil, err
	}
	if err := validateScheduleDay(end); err != nil {
		return nil, err
	}
	dates, err := s.Store.ListHabitLogs(ctx, user.ID, request.GetHabitId(), start, end)
	if err != nil {
		return nil, mapHabitError(err)
	}
	sort.Strings(dates)
	return &apipb.ListHabitLogsResponse{Dates: dates}, nil
}
