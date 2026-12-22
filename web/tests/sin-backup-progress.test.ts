import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSinBackup, exportSinFullBackup } from "@/sinBackup";

const clients = vi.hoisted(() => ({
  listAccountingEntries: vi.fn(),
  listFitnessWorkouts: vi.fn(),
  listFitnessMeals: vi.fn(),
  listFitnessGroups: vi.fn(),
  listScheduleTodos: vi.fn(),
  listScheduleEvents: vi.fn(),
  listHabits: vi.fn(),
  listBodyMetrics: vi.fn(),
  listAssetAccounts: vi.fn(),
  listMemos: vi.fn(),
  listSinPreferences: vi.fn(),
  exportSinFullBackup: vi.fn(),
}));

vi.mock("@/connect", () => ({
  accountingServiceClient: { listAccountingEntries: clients.listAccountingEntries },
  fitnessServiceClient: {
    listFitnessWorkouts: clients.listFitnessWorkouts,
    listFitnessMeals: clients.listFitnessMeals,
    listFitnessGroups: clients.listFitnessGroups,
  },
  scheduleServiceClient: { listScheduleTodos: clients.listScheduleTodos, listScheduleEvents: clients.listScheduleEvents },
  habitServiceClient: { listHabits: clients.listHabits },
  bodyServiceClient: { listBodyMetrics: clients.listBodyMetrics },
  assetServiceClient: { listAssetAccounts: clients.listAssetAccounts },
  memoServiceClient: { listMemos: clients.listMemos },
  sinPreferenceServiceClient: { listSinPreferences: clients.listSinPreferences, exportSinFullBackup: clients.exportSinFullBackup },
}));

describe("Sin backup export progress", () => {
  beforeEach(() => {
    clients.listAccountingEntries.mockResolvedValue({ entries: [] });
    clients.listFitnessWorkouts.mockResolvedValue({ workouts: [] });
    clients.listFitnessMeals.mockResolvedValue({ meals: [] });
    clients.listFitnessGroups.mockResolvedValue({ groups: [] });
    clients.listScheduleTodos.mockResolvedValue({ todos: [] });
    clients.listScheduleEvents.mockResolvedValue({ events: [] });
    clients.listHabits.mockResolvedValue({ habits: [] });
    clients.listBodyMetrics.mockResolvedValue({ metrics: [] });
    clients.listAssetAccounts.mockResolvedValue({ accounts: [] });
    clients.listMemos.mockResolvedValue({ memos: [], nextPageToken: "" });
    clients.listSinPreferences.mockResolvedValue({ preferences: [] });
    clients.exportSinFullBackup.mockResolvedValue({
      content: new Uint8Array(0),
      filename: "sin-full-backup-test.zip",
      dataBytes: 0n,
      fileCount: 0,
      totalBytes: 0n,
      skippedCount: 0,
    });
    URL.createObjectURL = vi.fn(() => "blob:sin-test");
    URL.revokeObjectURL = vi.fn();
  });

  it("reports each collection stage while building the payload", async () => {
    const stages: string[] = [];
    const { counts } = await buildSinBackup("users/example", (stage) => stages.push(stage));
    expect(stages).toEqual(["各模块数据", "打卡与快照", "记录", "偏好"]);
    expect(counts["记录"]).toBe(0);
  });

  it("reports the server-side packaging stage for full backups", async () => {
    const stages: string[] = [];
    const result = await exportSinFullBackup("users/example", (stage) => stages.push(stage));
    expect(stages.at(-1)).toBe("服务端打包校验");
    expect(result.filename).toBe("sin-full-backup-test.zip");
  });
});
