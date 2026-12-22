import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { assetServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

const assetKey = (userName: string) => ["sin", "assets", userName] as const;

export const ASSET_KINDS = [
  { value: "cash", label: "现金" },
  { value: "bank", label: "银行" },
  { value: "invest", label: "投资" },
  { value: "property", label: "房产" },
  { value: "other", label: "其他" },
] as const;

export const assetKindLabel = (kind: string) => ASSET_KINDS.find((item) => item.value === kind)?.label ?? kind;

export function useAssetAccounts() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...assetKey(user?.name ?? ""), "accounts"],
    queryFn: () => assetServiceClient.listAssetAccounts({}),
    enabled: !!user,
  });
}

function useAssetMutation() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: assetKey(user?.name ?? "") });
  return { refresh };
}

export function useCreateAssetAccount() {
  const { refresh } = useAssetMutation();
  return useMutation({
    mutationFn: (input: { title: string; kind: string; notes: string }) => assetServiceClient.createAssetAccount(input),
    onSuccess: refresh,
  });
}

export function useUpdateAssetAccount() {
  const { refresh } = useAssetMutation();
  return useMutation({
    mutationFn: (input: { id: string; title: string; kind: string; notes: string }) => assetServiceClient.updateAssetAccount(input),
    onSuccess: refresh,
  });
}

export function useDeleteAssetAccount() {
  const { refresh } = useAssetMutation();
  return useMutation({
    mutationFn: (id: string) => assetServiceClient.deleteAssetAccount({ id }),
    onSuccess: refresh,
  });
}

export function useAssetSnapshots(accountId: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...assetKey(user?.name ?? ""), "snapshots", accountId],
    queryFn: () => assetServiceClient.listAssetSnapshots({ accountId }),
    enabled: !!user && !!accountId,
  });
}

export function useUpsertAssetSnapshot() {
  const { refresh } = useAssetMutation();
  return useMutation({
    mutationFn: (input: { accountId: string; date: string; amountCents: bigint }) => assetServiceClient.upsertAssetSnapshot(input),
    onSuccess: refresh,
  });
}

export function useDeleteAssetSnapshot() {
  const { refresh } = useAssetMutation();
  return useMutation({
    mutationFn: (id: string) => assetServiceClient.deleteAssetSnapshot({ id }),
    onSuccess: refresh,
  });
}

// Fetch snapshot history for every account to build the net-worth curve.
export function useAllAssetSnapshots(accountIds: string[]) {
  const user = useCurrentUser();
  return useQueries({
    queries: accountIds.map((accountId) => ({
      queryKey: [...assetKey(user?.name ?? ""), "snapshots", accountId],
      queryFn: () => assetServiceClient.listAssetSnapshots({ accountId }),
      enabled: !!user && !!accountId,
    })),
  });
}

// parseSignedAmount accepts optional leading '-' for liabilities, two decimals max.
export function parseSignedAmount(text: string): bigint | null {
  const trimmed = text.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const negative = trimmed.startsWith("-");
  const cents = Math.round(Number(trimmed.replace("-", "")) * 100);
  return BigInt(negative ? -cents : cents);
}
