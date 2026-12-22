import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { habitServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

const habitKey = (userName: string, day: string) => ["sin", "habits", userName, day] as const;

export function useHabits(day: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: habitKey(user?.name ?? "", day),
    queryFn: () => habitServiceClient.listHabits({ day }),
    enabled: !!user && !!day,
  });
}

export function useHabitLogs(habitId: string, startDay: string, endDay: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: ["sin", "habits", user?.name ?? "", "logs", habitId, startDay, endDay],
    queryFn: () => habitServiceClient.listHabitLogs({ habitId, startDay, endDay }),
    enabled: !!user && !!habitId,
  });
}

/** Aggregates all habits' check-ins into a per-day count map (for month board / review). */
export function useHabitCheckinsByDay(habitIds: string[], startDay: string, endDay: string) {
  const user = useCurrentUser();
  const queries = useQueries({
    queries: habitIds.map((habitId) => ({
      queryKey: ["sin", "habits", user?.name ?? "", "logs", habitId, startDay, endDay],
      queryFn: () => habitServiceClient.listHabitLogs({ habitId, startDay, endDay }),
      enabled: !!user && !!habitId,
    })),
  });
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const query of queries) {
      for (const date of query.data?.dates ?? []) map.set(date, (map.get(date) ?? 0) + 1);
    }
    return map;
  }, [queries]);
}

function useHabitRefresh() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["sin", "habits", user?.name ?? ""] });
}

export function useCreateHabit() {
  const refresh = useHabitRefresh();
  return useMutation({
    mutationFn: (input: { title: string; notes: string }) => habitServiceClient.createHabit(input),
    onSuccess: refresh,
  });
}

export function useUpdateHabit() {
  const refresh = useHabitRefresh();
  return useMutation({
    mutationFn: (input: { id: string; title: string; notes: string; archived: boolean }) => habitServiceClient.updateHabit(input),
    onSuccess: refresh,
  });
}

export function useDeleteHabit() {
  const refresh = useHabitRefresh();
  return useMutation({
    mutationFn: (id: string) => habitServiceClient.deleteHabit({ id }),
    onSuccess: refresh,
  });
}

export function useToggleHabitLog() {
  const refresh = useHabitRefresh();
  return useMutation({
    mutationFn: (input: { habitId: string; date: string }) => habitServiceClient.toggleHabitLog(input),
    onSuccess: refresh,
  });
}
