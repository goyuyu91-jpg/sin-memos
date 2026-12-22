import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fitnessServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

const fitnessCatalogKey = (userName: string) => ["sin", "fitness-catalog", userName] as const;

export function useFitnessCatalog() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: fitnessCatalogKey(user?.name ?? ""),
    queryFn: () => fitnessServiceClient.listFitnessGroups({}),
    enabled: !!user,
  });
}

export function useFitnessCatalogActions() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: fitnessCatalogKey(user?.name ?? "") });
  const createGroup = useMutation({
    mutationFn: (title: string) => fitnessServiceClient.createFitnessGroup({ title }),
    onSuccess: refresh,
  });
  const updateGroup = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => fitnessServiceClient.updateFitnessGroup({ id, title }),
    onSuccess: refresh,
  });
  const createExercise = useMutation({
    mutationFn: ({ groupId, title }: { groupId: string; title: string }) => fitnessServiceClient.createFitnessExercise({ groupId, title }),
    onSuccess: refresh,
  });
  const updateExercise = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => fitnessServiceClient.updateFitnessExercise({ id, title }),
    onSuccess: refresh,
  });
  return { createGroup, updateGroup, createExercise, updateExercise };
}
