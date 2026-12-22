package api

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"

	apipb "github.com/usememos/memos/proto/gen/api"
	"github.com/usememos/memos/store"
)

func mapScheduleError(err error) error {
	if errors.Is(err, store.ErrScheduleNotFound) {
		return status.Error(codes.NotFound, "schedule item not found")
	}
	return status.Errorf(codes.Internal, "schedule operation failed: %v", err)
}

func scheduleText(value string, max int) (string, error) {
	value = strings.TrimSpace(value)
	if utf8.RuneCountInString(value) > max {
		return "", status.Errorf(codes.InvalidArgument, "text must be at most %d characters", max)
	}
	return value, nil
}

func validateScheduleTitle(title string) (string, error) {
	title = strings.TrimSpace(title)
	if title == "" || utf8.RuneCountInString(title) > 160 {
		return "", status.Error(codes.InvalidArgument, "title must contain 1 to 160 characters")
	}
	return title, nil
}

func validateScheduleDay(day string) error {
	parsed, err := time.Parse("2006-01-02", day)
	if err != nil || parsed.Format("2006-01-02") != day {
		return status.Error(codes.InvalidArgument, "day must use YYYY-MM-DD")
	}
	return nil
}

func validateScheduleTime(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "", nil
	}
	parsed, err := time.Parse("15:04", value)
	if err != nil || parsed.Format("15:04") != value {
		return "", status.Error(codes.InvalidArgument, "time must use HH:MM")
	}
	return value, nil
}

func scheduleRangeOrDay(day, start, end string) (string, string, string, error) {
	if start != "" || end != "" {
		if start == "" || end == "" {
			return "", "", "", status.Error(codes.InvalidArgument, "range lookups need both start_day and end_day")
		}
		if err := validateScheduleDay(start); err != nil {
			return "", "", "", err
		}
		if err := validateScheduleDay(end); err != nil {
			return "", "", "", err
		}
		if start > end {
			return "", "", "", status.Error(codes.InvalidArgument, "start_day must not be after end_day")
		}
		return "", start, end, nil
	}
	if err := validateScheduleDay(day); err != nil {
		return "", "", "", err
	}
	return day, "", "", nil
}

func optionalTimeString(value string) *string {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	trimmed := strings.TrimSpace(value)
	return &trimmed
}

// schedulePriority clamps external input to the supported 0..2 range.
func schedulePriority(value int32) int32 {
	if value < 0 {
		return 0
	}
	if value > 2 {
		return 2
	}
	return value
}

func scheduleTodoFromStore(todo *store.ScheduleTodo) *apipb.ScheduleTodo {
	result := &apipb.ScheduleTodo{
		Id: todo.ID, Title: todo.Title, Notes: todo.Notes, Day: todo.Day,
		StartTime: "", EndTime: "", Completed: todo.Done, Priority: todo.Priority,
	}
	if todo.Start != nil {
		result.StartTime = *todo.Start
	}
	if todo.End != nil {
		result.EndTime = *todo.End
	}
	return result
}

func scheduleEventFromStore(event *store.ScheduleEvent) *apipb.ScheduleEvent {
	return &apipb.ScheduleEvent{
		Id: event.ID, Title: event.Title, Notes: event.Notes, Day: event.Day,
		StartTime: event.Start, EndTime: event.End,
	}
}

func (s *APIService) ListScheduleTodos(ctx context.Context, request *apipb.ListScheduleTodosRequest) (*apipb.ListScheduleTodosResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	day, start, end, err := scheduleRangeOrDay(request.GetDay(), request.GetStartDay(), request.GetEndDay())
	if err != nil {
		return nil, err
	}
	var todos []*store.ScheduleTodo
	if start != "" {
		todos, err = s.Store.ListScheduleTodosBetween(ctx, user.ID, start, end)
	} else {
		todos, err = s.Store.ListScheduleTodos(ctx, user.ID, day)
	}
	if err != nil {
		return nil, mapScheduleError(err)
	}
	result := &apipb.ListScheduleTodosResponse{Todos: make([]*apipb.ScheduleTodo, 0, len(todos))}
	for _, todo := range todos {
		result.Todos = append(result.Todos, scheduleTodoFromStore(todo))
	}
	return result, nil
}

func (s *APIService) CreateScheduleTodo(ctx context.Context, request *apipb.CreateScheduleTodoRequest) (*apipb.ScheduleTodo, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	title, err := validateScheduleTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	notes, err := scheduleText(request.GetNotes(), 2000)
	if err != nil {
		return nil, err
	}
	if err := validateScheduleDay(request.GetDay()); err != nil {
		return nil, err
	}
	start, err := validateScheduleTime(request.GetStartTime())
	if err != nil {
		return nil, err
	}
	end, err := validateScheduleTime(request.GetEndTime())
	if err != nil {
		return nil, err
	}
	if start != "" && end != "" && start > end {
		return nil, status.Error(codes.InvalidArgument, "start_time must not be after end_time")
	}
	todo, err := s.Store.CreateScheduleTodo(ctx, user.ID, &store.ScheduleTodo{
		Title: title, Notes: notes, Day: request.GetDay(),
		Start: optionalTimeString(start), End: optionalTimeString(end), Priority: schedulePriority(request.GetPriority()),
	})
	if err != nil {
		return nil, mapScheduleError(err)
	}
	return scheduleTodoFromStore(todo), nil
}

func (s *APIService) UpdateScheduleTodo(ctx context.Context, request *apipb.UpdateScheduleTodoRequest) (*apipb.ScheduleTodo, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "todo id is required")
	}
	title, err := validateScheduleTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	notes, err := scheduleText(request.GetNotes(), 2000)
	if err != nil {
		return nil, err
	}
	if err := validateScheduleDay(request.GetDay()); err != nil {
		return nil, err
	}
	start, err := validateScheduleTime(request.GetStartTime())
	if err != nil {
		return nil, err
	}
	end, err := validateScheduleTime(request.GetEndTime())
	if err != nil {
		return nil, err
	}
	if start != "" && end != "" && start > end {
		return nil, status.Error(codes.InvalidArgument, "start_time must not be after end_time")
	}
	todo, err := s.Store.UpdateScheduleTodo(ctx, user.ID, &store.ScheduleTodo{
		ID: request.GetId(), Title: title, Notes: notes, Day: request.GetDay(),
		Start: optionalTimeString(start), End: optionalTimeString(end),
		Done: request.GetCompleted(), Priority: schedulePriority(request.GetPriority()),
	})
	if err != nil {
		return nil, mapScheduleError(err)
	}
	return scheduleTodoFromStore(todo), nil
}

func (s *APIService) DeleteScheduleTodo(ctx context.Context, request *apipb.DeleteScheduleTodoRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "todo id is required")
	}
	if err := s.Store.DeleteScheduleTodo(ctx, user.ID, request.GetId()); err != nil {
		return nil, mapScheduleError(err)
	}
	return &emptypb.Empty{}, nil
}

func (s *APIService) ListScheduleEvents(ctx context.Context, request *apipb.ListScheduleEventsRequest) (*apipb.ListScheduleEventsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	day, start, end, err := scheduleRangeOrDay(request.GetDay(), request.GetStartDay(), request.GetEndDay())
	if err != nil {
		return nil, err
	}
	var events []*store.ScheduleEvent
	if start != "" {
		events, err = s.Store.ListScheduleEventsBetween(ctx, user.ID, start, end)
	} else {
		events, err = s.Store.ListScheduleEvents(ctx, user.ID, day)
	}
	if err != nil {
		return nil, mapScheduleError(err)
	}
	result := &apipb.ListScheduleEventsResponse{Events: make([]*apipb.ScheduleEvent, 0, len(events))}
	for _, event := range events {
		result.Events = append(result.Events, scheduleEventFromStore(event))
	}
	return result, nil
}

func (s *APIService) CreateScheduleEvent(ctx context.Context, request *apipb.CreateScheduleEventRequest) (*apipb.ScheduleEvent, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	title, err := validateScheduleTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	notes, err := scheduleText(request.GetNotes(), 2000)
	if err != nil {
		return nil, err
	}
	if err := validateScheduleDay(request.GetDay()); err != nil {
		return nil, err
	}
	start, err := validateScheduleTime(request.GetStartTime())
	if err != nil {
		return nil, err
	}
	end, err := validateScheduleTime(request.GetEndTime())
	if err != nil {
		return nil, err
	}
	if start == "" || end == "" {
		return nil, status.Error(codes.InvalidArgument, "events need both start_time and end_time")
	}
	if start > end {
		return nil, status.Error(codes.InvalidArgument, "start_time must not be after end_time")
	}
	event, err := s.Store.CreateScheduleEvent(ctx, user.ID, &store.ScheduleEvent{
		Title: title, Notes: notes, Day: request.GetDay(), Start: start, End: end,
	})
	if err != nil {
		return nil, mapScheduleError(err)
	}
	return scheduleEventFromStore(event), nil
}

func (s *APIService) UpdateScheduleEvent(ctx context.Context, request *apipb.UpdateScheduleEventRequest) (*apipb.ScheduleEvent, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "event id is required")
	}
	title, err := validateScheduleTitle(request.GetTitle())
	if err != nil {
		return nil, err
	}
	notes, err := scheduleText(request.GetNotes(), 2000)
	if err != nil {
		return nil, err
	}
	if err := validateScheduleDay(request.GetDay()); err != nil {
		return nil, err
	}
	start, err := validateScheduleTime(request.GetStartTime())
	if err != nil {
		return nil, err
	}
	end, err := validateScheduleTime(request.GetEndTime())
	if err != nil {
		return nil, err
	}
	if start == "" || end == "" {
		return nil, status.Error(codes.InvalidArgument, "events need both start_time and end_time")
	}
	if start > end {
		return nil, status.Error(codes.InvalidArgument, "start_time must not be after end_time")
	}
	event, err := s.Store.UpdateScheduleEvent(ctx, user.ID, &store.ScheduleEvent{
		ID: request.GetId(), Title: title, Notes: notes, Day: request.GetDay(), Start: start, End: end,
	})
	if err != nil {
		return nil, mapScheduleError(err)
	}
	return scheduleEventFromStore(event), nil
}

func (s *APIService) DeleteScheduleEvent(ctx context.Context, request *apipb.DeleteScheduleEventRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "event id is required")
	}
	if err := s.Store.DeleteScheduleEvent(ctx, user.ID, request.GetId()); err != nil {
		return nil, mapScheduleError(err)
	}
	return &emptypb.Empty{}, nil
}
