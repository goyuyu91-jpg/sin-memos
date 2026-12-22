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

func mapBodyError(err error) error {
	switch {
	case errors.Is(err, store.ErrBodyMetricNotFound):
		return status.Error(codes.NotFound, "body metric not found")
	default:
		return status.Errorf(codes.Internal, "body metric operation failed: %v", err)
	}
}

func bodyMetricFromStore(metric *store.BodyMetric) *apipb.BodyMetric {
	result := &apipb.BodyMetric{Id: metric.ID, Date: metric.Date, Notes: metric.Notes}
	if metric.WeightGrams != nil {
		result.WeightGrams = metric.WeightGrams
	}
	if metric.BodyFatX10 != nil {
		result.BodyFatX10 = metric.BodyFatX10
	}
	if metric.SleepMinute != nil {
		result.SleepMinutes = metric.SleepMinute
	}
	if metric.Steps != nil {
		result.Steps = metric.Steps
	}
	return result
}

func validateBodyMetricInput(weightGrams, bodyFatX10, sleepMinutes, steps *int32, notes string) error {
	if weightGrams != nil && (*weightGrams < 1000 || *weightGrams > 500000) {
		return status.Error(codes.InvalidArgument, "weight must be between 1 and 500 kg")
	}
	if bodyFatX10 != nil && (*bodyFatX10 < 0 || *bodyFatX10 > 800) {
		return status.Error(codes.InvalidArgument, "body fat must be between 0 and 80 percent")
	}
	if sleepMinutes != nil && (*sleepMinutes < 0 || *sleepMinutes > 1440) {
		return status.Error(codes.InvalidArgument, "sleep must be between 0 and 1440 minutes")
	}
	if steps != nil && (*steps < 0 || *steps > 200000) {
		return status.Error(codes.InvalidArgument, "steps must be between 0 and 200000")
	}
	if utf8.RuneCountInString(strings.TrimSpace(notes)) > 500 {
		return status.Error(codes.InvalidArgument, "notes must be at most 500 characters")
	}
	return nil
}

func (s *APIService) ListBodyMetrics(ctx context.Context, request *apipb.ListBodyMetricsRequest) (*apipb.ListBodyMetricsResponse, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	start := request.GetStartDay()
	end := request.GetEndDay()
	if start == "" {
		start = time.Now().AddDate(0, 0, -89).Format("2006-01-02")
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
	metrics, err := s.Store.ListBodyMetrics(ctx, user.ID, start, end)
	if err != nil {
		return nil, mapBodyError(err)
	}
	response := &apipb.ListBodyMetricsResponse{Metrics: []*apipb.BodyMetric{}}
	for _, metric := range metrics {
		response.Metrics = append(response.Metrics, bodyMetricFromStore(metric))
	}
	return response, nil
}

func (s *APIService) UpsertBodyMetric(ctx context.Context, request *apipb.UpsertBodyMetricRequest) (*apipb.BodyMetric, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if err := validateScheduleDay(request.GetDate()); err != nil {
		return nil, err
	}
	if err := validateBodyMetricInput(request.WeightGrams, request.BodyFatX10, request.SleepMinutes, request.Steps, request.GetNotes()); err != nil {
		return nil, err
	}
	metric, err := s.Store.UpsertBodyMetric(ctx, user.ID, &store.BodyMetric{
		Date:        request.GetDate(),
		WeightGrams: request.WeightGrams,
		BodyFatX10:  request.BodyFatX10,
		SleepMinute: request.SleepMinutes,
		Steps:       request.Steps,
		Notes:       strings.TrimSpace(request.GetNotes()),
	})
	if err != nil {
		return nil, mapBodyError(err)
	}
	return bodyMetricFromStore(metric), nil
}

func (s *APIService) DeleteBodyMetric(ctx context.Context, request *apipb.DeleteBodyMetricRequest) (*emptypb.Empty, error) {
	user, err := s.currentFitnessUser(ctx)
	if err != nil {
		return nil, err
	}
	if request.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "id is required")
	}
	if err := s.Store.DeleteBodyMetric(ctx, user.ID, request.GetId()); err != nil {
		return nil, mapBodyError(err)
	}
	return &emptypb.Empty{}, nil
}
