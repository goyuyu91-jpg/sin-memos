/** Read-only preview of a Sin backup payload, shown before the user confirms an import. */
import { listZipEntries } from "@/lib/zipReader";
import { assertSinBackupSupported } from "@/sinBackupFormat";

export type SinBackupPreviewItem = { label: string; count: number };

export type SinBackupPreview = {
  exportedAt: string;
  items: SinBackupPreviewItem[];
  total: number;
};

const countOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

type ListGroup = { dates?: unknown[]; snapshots?: unknown[] } | null;

/** Structural view of the exported JSON; only the fields needed for counting. */
type SinBackupPayload = {
  format?: string;
  version?: number;
  exportedAt?: unknown;
  fitnessCatalog?: unknown[];
  fitnessWorkouts?: unknown[];
  fitnessMeals?: unknown[];
  scheduleTodos?: unknown[];
  scheduleEvents?: unknown[];
  accountingEntries?: unknown[];
  habits?: unknown[];
  habitLogs?: ListGroup[];
  bodyMetrics?: unknown[];
  assetAccounts?: unknown[];
  assetSnapshots?: ListGroup[];
  memos?: unknown[];
  sinPreferences?: unknown[];
};

/** Summarizes the payload without contacting the server or modifying any data. */
export function previewSinBackup(payload: unknown): SinBackupPreview {
  const data = payload as SinBackupPayload | null;
  if (!data) throw new Error("不是有效的 Sin 备份文件");
  assertSinBackupSupported(data);
  // habitLogs / assetSnapshots are per-habit / per-account list responses, not flat arrays.
  const checkIns = (data.habitLogs ?? []).reduce((sum: number, group) => sum + countOf(group?.dates), 0);
  const snapshots = (data.assetSnapshots ?? []).reduce((sum: number, group) => sum + countOf(group?.snapshots), 0);
  const items = [
    { label: "动作库分组", count: countOf(data.fitnessCatalog) },
    { label: "训练", count: countOf(data.fitnessWorkouts) },
    { label: "饮食", count: countOf(data.fitnessMeals) },
    { label: "待办", count: countOf(data.scheduleTodos) },
    { label: "日程", count: countOf(data.scheduleEvents) },
    { label: "账目", count: countOf(data.accountingEntries) },
    { label: "习惯", count: countOf(data.habits) },
    { label: "打卡", count: checkIns },
    { label: "身体指标", count: countOf(data.bodyMetrics) },
    { label: "资产账户", count: countOf(data.assetAccounts) },
    { label: "资产快照", count: snapshots },
    { label: "记录", count: countOf(data.memos) },
    { label: "偏好", count: countOf(data.sinPreferences) },
  ].filter((item) => item.count > 0);
  return {
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : "",
    items,
    total: items.reduce((sum, item) => sum + item.count, 0),
  };
}

/** Formats the preview as a single line for the import confirmation area. */
export function describeSinBackupPreview(preview: SinBackupPreview, attachments = 0): string {
  const parts = preview.items.map((item) => `${item.label} ${item.count}`);
  if (attachments > 0) parts.push(`附件 ${attachments}`);
  const exportedAt =
    preview.exportedAt && !Number.isNaN(Date.parse(preview.exportedAt)) ? new Date(preview.exportedAt).toLocaleString() : "";
  return `备份包含：${parts.join("、") || "无数据"}${exportedAt ? `；导出时间 ${exportedAt}` : ""}`;
}

/** One-step helper: payload to human-readable preview text. */
export function previewSinBackupText(payload: unknown): string {
  return describeSinBackupPreview(previewSinBackup(payload));
}

/**
 * Shared restore confirmation message for file imports and server-snapshot restores.
 * The preview line is optional; failures to build a preview never block restoring.
 */
export function buildRestoreConfirmMessage(previewText = ""): string {
  return `${previewText ? `${previewText}\n` : ""}导入只会新增缺失的数据，已存在的记录会跳过，不会覆盖或删除任何内容。继续？`;
}

/**
 * Previews a full-backup (or attachments-only) ZIP without restoring anything.
 * Throws on malformed bundles; callers should treat preview failures as non-blocking
 * and let the restore flow report the detailed error.
 */
export async function previewSinFullBackupZip(zipBytes: Uint8Array): Promise<string> {
  const zipEntries = await listZipEntries(zipBytes);
  const entries = new Map(zipEntries.map((entry) => [entry.name, entry]));
  const textDecoder = new TextDecoder();
  const readJson = async (name: string) => {
    const entry = entries.get(name);
    return entry ? JSON.parse(textDecoder.decode(await entry.read())) : undefined;
  };
  const manifest = ((await readJson("manifest.json")) ?? {}) as { files?: unknown[] };
  const attachmentCount = Array.isArray(manifest.files) ? manifest.files.length : 0;
  const dataEntry = entries.get("data.json");
  if (!dataEntry) {
    if (entries.has("manifest.json")) return `附件备份包：附件 ${attachmentCount}`;
    throw new Error("不是有效的完整备份包");
  }
  const payload = JSON.parse(textDecoder.decode(await dataEntry.read()));
  return describeSinBackupPreview(previewSinBackup(payload), attachmentCount);
}
