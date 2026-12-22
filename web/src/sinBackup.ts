import {
  accountingServiceClient,
  assetServiceClient,
  bodyServiceClient,
  fitnessServiceClient,
  habitServiceClient,
  memoServiceClient,
  scheduleServiceClient,
  sinPreferenceServiceClient,
} from "@/connect";
import { buildMemoCreatorFilter } from "@/lib/resource-names";
import { SIN_BACKUP_FORMAT, SIN_BACKUP_VERSION } from "@/sinBackupFormat";
import type { Memo } from "@/types/proto/api/memo_service_pb";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Builds the complete, restorable Sin payload without triggering a download. */
export async function buildSinBackup(
  userName = "",
  onProgress?: (stage: string) => void,
): Promise<{ json: string; counts: Record<string, number> }> {
  const end = localDate(new Date());
  const start = "2000-01-01";
  onProgress?.("各模块数据");
  const [accounting, workouts, meals, todos, events, habits, body, accounts, catalog] = await Promise.all([
    accountingServiceClient.listAccountingEntries({ startDay: start, endDay: end }),
    fitnessServiceClient.listFitnessWorkouts({ startDate: start, endDate: end }),
    fitnessServiceClient.listFitnessMeals({ startDate: start, endDate: end }),
    scheduleServiceClient.listScheduleTodos({ startDay: start, endDay: end }),
    scheduleServiceClient.listScheduleEvents({ startDay: start, endDay: end }),
    habitServiceClient.listHabits({ day: end }),
    bodyServiceClient.listBodyMetrics({ startDay: start, endDay: end }),
    assetServiceClient.listAssetAccounts({}),
    fitnessServiceClient.listFitnessGroups({}),
  ]);
  onProgress?.("打卡与快照");
  const habitLogs = await Promise.all(
    habits.habits.map((habit) => habitServiceClient.listHabitLogs({ habitId: habit.id, startDay: start, endDay: end })),
  );
  const snapshots = await Promise.all(accounts.accounts.map((account) => assetServiceClient.listAssetSnapshots({ accountId: account.id })));
  const creator = buildMemoCreatorFilter(userName);
  const memos: Memo[] = [];
  let pageToken = "";
  onProgress?.("记录");
  do {
    const response = await memoServiceClient.listMemos({ filter: creator, pageSize: 200, pageToken });
    memos.push(...response.memos);
    pageToken = response.nextPageToken;
  } while (pageToken);
  onProgress?.("偏好");
  const preferences = await sinPreferenceServiceClient.listSinPreferences({});

  const payload = {
    format: SIN_BACKUP_FORMAT,
    version: SIN_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    range: { start, end },
    fitnessCatalog: catalog.groups,
    accountingEntries: accounting.entries,
    fitnessWorkouts: workouts.workouts,
    fitnessMeals: meals.meals,
    scheduleTodos: todos.todos,
    scheduleEvents: events.events,
    habits: habits.habits,
    habitLogs,
    bodyMetrics: body.metrics,
    assetAccounts: accounts.accounts,
    assetSnapshots: snapshots,
    memos,
    sinPreferences: preferences.preferences,
  };
  const counts = {
    账目: accounting.entries.length,
    训练: workouts.workouts.length,
    饮食: meals.meals.length,
    待办: todos.todos.length,
    日程: events.events.length,
    习惯: habits.habits.length,
    身体指标: body.metrics.length,
    资产账户: accounts.accounts.length,
    记录: memos.length,
    偏好: preferences.preferences.length,
  };
  const json = JSON.stringify(payload, (_key, value) => (typeof value === "bigint" ? value.toString() : value), 2);
  return { json, counts };
}

export function downloadSinBackupBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function downloadSinBackupJson(filename: string, json: string) {
  downloadSinBackupBlob(filename, new Blob([json], { type: "application/json" }));
}

/** Exports every Sin module's data plus native memos and preferences as a JSON download. */
export async function exportSinBackup(
  userName = "",
  onProgress?: (stage: string) => void,
): Promise<{ filename: string; counts: Record<string, number> }> {
  const { json, counts } = await buildSinBackup(userName, onProgress);
  const filename = `sin-backup-${localDate(new Date())}.json`;
  downloadSinBackupJson(filename, json);
  return { filename, counts };
}

/** Uploads the same restorable JSON to the authenticated user's server-side snapshot directory. */
export async function uploadSinBackup(userName = "", automatic = false) {
  const { json, counts } = await buildSinBackup(userName);
  const backup = await sinPreferenceServiceClient.createSinBackup({ content: json, automatic });
  return { backup, counts };
}

/** Builds one verified ZIP containing the JSON data and every attachment. */
export async function exportSinFullBackup(userName = "", onProgress?: (stage: string) => void) {
  const { json } = await buildSinBackup(userName, onProgress);
  onProgress?.("服务端打包校验");
  const response = await sinPreferenceServiceClient.exportSinFullBackup({ content: json });
  const bytes = new Uint8Array(response.content);
  downloadSinBackupBlob(response.filename, new Blob([bytes.buffer], { type: "application/zip" }));
  return {
    filename: response.filename,
    dataBytes: response.dataBytes,
    fileCount: response.fileCount,
    totalBytes: response.totalBytes,
    skippedCount: response.skippedCount,
  };
}
