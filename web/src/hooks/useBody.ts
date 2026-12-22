import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { bodyServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

const bodyKey = (userName: string) => ["sin", "body", userName] as const;

export function useBodyMetrics(startDay: string, endDay: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...bodyKey(user?.name ?? ""), startDay, endDay],
    queryFn: () => bodyServiceClient.listBodyMetrics({ startDay, endDay }),
    enabled: !!user,
  });
}

function useBodyRefresh() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: bodyKey(user?.name ?? "") });
}

export function useUpsertBodyMetric() {
  const refresh = useBodyRefresh();
  return useMutation({
    mutationFn: (input: {
      date: string;
      weightGrams?: number;
      bodyFatX10?: number;
      sleepMinutes?: number;
      steps?: number;
      notes: string;
    }) => bodyServiceClient.upsertBodyMetric(input),
    onSuccess: refresh,
  });
}

export function useDeleteBodyMetric() {
  const refresh = useBodyRefresh();
  return useMutation({
    mutationFn: (id: string) => bodyServiceClient.deleteBodyMetric({ id }),
    onSuccess: refresh,
  });
}

export const formatSleep = (minutes: number) => `${Math.floor(minutes / 60)}h${minutes % 60 ? `${minutes % 60}m` : ""}`;
