import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { accountingServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

const accountingKey = (userName: string) => ["sin", "accounting", userName] as const;

export function useAccountingCategories() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...accountingKey(user?.name ?? ""), "categories"],
    queryFn: () => accountingServiceClient.listAccountingCategories({}),
    enabled: !!user,
  });
}

export function useCreateAccountingCategory() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; direction: string }) => accountingServiceClient.createAccountingCategory(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountingKey(user?.name ?? "") }),
  });
}

export function useUpdateAccountingCategory() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; title: string }) => accountingServiceClient.updateAccountingCategory(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountingKey(user?.name ?? "") }),
  });
}

export function useAccountingEntries(day: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...accountingKey(user?.name ?? ""), "entries", day],
    queryFn: () => accountingServiceClient.listAccountingEntries({ day }),
    enabled: !!user && !!day,
  });
}

export function useAccountingEntriesBetween(start: string, end: string) {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...accountingKey(user?.name ?? ""), "entries", "range", start, end],
    queryFn: () => accountingServiceClient.listAccountingEntries({ startDay: start, endDay: end }),
    enabled: !!user && !!start && !!end,
  });
}

export type AccountingEntryInput = {
  date: string;
  amountCents: number;
  categoryId: string;
  accountTitle: string;
  notes: string;
};

export function useCreateAccountingEntry() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountingEntryInput) =>
      accountingServiceClient.createAccountingEntry({ ...input, amountCents: BigInt(input.amountCents) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountingKey(user?.name ?? "") }),
  });
}

export function useUpdateAccountingEntry() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountingEntryInput & { id: string }) =>
      accountingServiceClient.updateAccountingEntry({ ...input, amountCents: BigInt(input.amountCents) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountingKey(user?.name ?? "") }),
  });
}

export function useDeleteAccountingEntry() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => accountingServiceClient.deleteAccountingEntry({ id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountingKey(user?.name ?? "") }),
  });
}

// formatCents renders integer cents as a plain decimal string, e.g. 3250 -> "32.50".
export function formatCents(cents: number | bigint): string {
  const value = Number(cents);
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

// parseAmount converts a user-typed decimal amount into integer cents, or null when invalid.
export function parseAmount(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const cents = Math.round(Number(trimmed) * 100);
  return cents > 0 ? cents : null;
}
