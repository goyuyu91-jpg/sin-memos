import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fitnessServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

export type FitnessWorkoutInput = {
  date: string;
  exerciseId: string;
  sets: { number: number; weightGrams: bigint; reps?: number }[];
};

const workoutKey = (userName: string) => ["sin", "fitness-workouts", userName] as const;

export function useFitnessWorkouts(date: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...workoutKey(user?.name ?? ""), date],
    queryFn: () => fitnessServiceClient.listFitnessWorkouts({ date }),
    enabled: !!user && !!date,
  });
}

export function useFitnessWorkoutsBetween(start: string, end: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...workoutKey(user?.name ?? ""), "range", start, end],
    queryFn: () => fitnessServiceClient.listFitnessWorkouts({ startDate: start, endDate: end }),
    enabled: !!user && !!start && !!end,
  });
}

export function useFitnessWorkoutActions() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: workoutKey(user?.name ?? "") });
  const createWorkout = useMutation({
    mutationFn: (input: FitnessWorkoutInput) => fitnessServiceClient.createFitnessWorkout(input),
    onSuccess: refresh,
  });
  const updateWorkout = useMutation({
    mutationFn: (input: FitnessWorkoutInput & { id: string }) => fitnessServiceClient.updateFitnessWorkout(input),
    onSuccess: refresh,
  });
  const deleteWorkout = useMutation({ mutationFn: (id: string) => fitnessServiceClient.deleteFitnessWorkout({ id }), onSuccess: refresh });
  return { createWorkout, updateWorkout, deleteWorkout };
}
