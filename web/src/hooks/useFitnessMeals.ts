import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fitnessServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

const mealKey = (userName: string) => ["sin", "fitness-meals", userName] as const;

export function useFitnessMeals(date: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...mealKey(user?.name ?? ""), date],
    queryFn: () => fitnessServiceClient.listFitnessMeals({ date }),
    enabled: !!user && !!date,
  });
}

export function useFitnessMealsBetween(start: string, end: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...mealKey(user?.name ?? ""), "range", start, end],
    queryFn: () => fitnessServiceClient.listFitnessMeals({ startDate: start, endDate: end }),
    enabled: !!user && !!start && !!end,
  });
}

export type FitnessMealInput = {
  date: string;
  mealType: string;
  title: string;
  kcal?: number;
  notes: string;
};

export function useCreateFitnessMeal() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FitnessMealInput) => fitnessServiceClient.createFitnessMeal(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mealKey(user?.name ?? "") }),
  });
}

export function useUpdateFitnessMeal() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FitnessMealInput & { id: string }) => fitnessServiceClient.updateFitnessMeal(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mealKey(user?.name ?? "") }),
  });
}

export function useDeleteFitnessMeal() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fitnessServiceClient.deleteFitnessMeal({ id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mealKey(user?.name ?? "") }),
  });
}

export const MEAL_TYPES = [
  { value: "breakfast", label: "早餐" },
  { value: "lunch", label: "午餐" },
  { value: "dinner", label: "晚餐" },
  { value: "snack", label: "加餐" },
] as const;

export function mealTypeLabel(value: string): string {
  return MEAL_TYPES.find((type) => type.value === value)?.label ?? value;
}
