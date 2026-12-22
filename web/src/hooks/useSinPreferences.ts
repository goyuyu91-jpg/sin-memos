import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { sinPreferenceServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

export function useSinPreferences() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: ["sin", "preferences", user?.name ?? ""],
    queryFn: () => sinPreferenceServiceClient.listSinPreferences({}),
    enabled: !!user,
  });
}

export function useUpsertSinPreference() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { key: string; value: string }) => sinPreferenceServiceClient.upsertSinPreference(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sin", "preferences", user?.name ?? ""] }),
  });
}

/**
 * Server-synced preference with one-time migration from a legacy localStorage key.
 * `value` is undefined while loading or when the key was never saved.
 */
export function useSinPreference(key: string, legacyLocalKey?: string) {
  const preferences = useSinPreferences();
  const upsert = useUpsertSinPreference();
  const value = preferences.data?.preferences.find((preference) => preference.key === key)?.value;

  useEffect(() => {
    if (!legacyLocalKey || !preferences.data || value !== undefined) return;
    const legacy = localStorage.getItem(legacyLocalKey);
    if (legacy !== null) {
      upsert.mutate({ key, value: legacy });
      localStorage.removeItem(legacyLocalKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferences.data, value, key, legacyLocalKey]);

  return { value, setValue: (next: string) => upsert.mutate({ key, value: next }), isLoading: preferences.isLoading };
}
