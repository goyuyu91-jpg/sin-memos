import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { scheduleServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

const scheduleKey = (userName: string) => ["sin", "schedule", userName] as const;

export function useScheduleTodos(day: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...scheduleKey(user?.name ?? ""), "todos", day],
    queryFn: () => scheduleServiceClient.listScheduleTodos({ day }),
    enabled: !!user && !!day,
  });
}

export function useScheduleTodosBetween(start: string, end: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...scheduleKey(user?.name ?? ""), "todos", "range", start, end],
    queryFn: () => scheduleServiceClient.listScheduleTodos({ startDay: start, endDay: end }),
    enabled: !!user && !!start && !!end,
  });
}

export function useScheduleEvents(day: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...scheduleKey(user?.name ?? ""), "events", day],
    queryFn: () => scheduleServiceClient.listScheduleEvents({ day }),
    enabled: !!user && !!day,
  });
}

export function useScheduleEventsBetween(start: string, end: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...scheduleKey(user?.name ?? ""), "events", "range", start, end],
    queryFn: () => scheduleServiceClient.listScheduleEvents({ startDay: start, endDay: end }),
    enabled: !!user && !!start && !!end,
  });
}

export type ScheduleTodoInput = {
  title: string;
  notes: string;
  day: string;
  startTime?: string;
  endTime?: string;
  priority?: number;
};

export function useCreateScheduleTodo() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ScheduleTodoInput) => scheduleServiceClient.createScheduleTodo(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduleKey(user?.name ?? "") }),
  });
}

export function useUpdateScheduleTodo() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      title: string;
      notes: string;
      day: string;
      startTime?: string;
      endTime?: string;
      completed: boolean;
      priority?: number;
    }) => scheduleServiceClient.updateScheduleTodo(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduleKey(user?.name ?? "") }),
  });
}

export function useDeleteScheduleTodo() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => scheduleServiceClient.deleteScheduleTodo({ id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduleKey(user?.name ?? "") }),
  });
}

export function useCreateScheduleEvent() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; notes: string; day: string; startTime: string; endTime: string }) =>
      scheduleServiceClient.createScheduleEvent(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduleKey(user?.name ?? "") }),
  });
}

export function useUpdateScheduleEvent() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; title: string; notes: string; day: string; startTime: string; endTime: string }) =>
      scheduleServiceClient.updateScheduleEvent(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduleKey(user?.name ?? "") }),
  });
}

export function useDeleteScheduleEvent() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => scheduleServiceClient.deleteScheduleEvent({ id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduleKey(user?.name ?? "") }),
  });
}
