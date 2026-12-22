export const SIN_QUICK_NOTE_DRAFT_PREFERENCE_KEY = "quick_note_draft_v1";
export const SIN_QUICK_NOTE_DEVICE_KEY = "sin-quick-note-device-v1";
export const MAX_SIN_QUICK_NOTE_SYNC_LENGTH = 100_000;
export const SIN_QUICK_NOTE_SYNC_DELAY = 1200;

export interface SinQuickNoteDraftVersion {
  content: string;
  updatedAt: number;
  deviceId: string;
}

export type SinQuickNoteSyncStatus = "local" | "loading" | "syncing" | "synced" | "error" | "too-large";

export const sinQuickNoteMetaKey = (draftKey: string) => `${draftKey}-sync-v1`;

export function parseSinQuickNoteDraft(value: string | undefined): SinQuickNoteDraftVersion | undefined {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value) as { version?: unknown; content?: unknown; updatedAt?: unknown; deviceId?: unknown };
    if (
      parsed.version !== 1 ||
      typeof parsed.content !== "string" ||
      typeof parsed.updatedAt !== "number" ||
      !Number.isInteger(parsed.updatedAt) ||
      parsed.updatedAt < 0 ||
      typeof parsed.deviceId !== "string" ||
      !parsed.deviceId.trim() ||
      parsed.deviceId.length > 128
    ) {
      return undefined;
    }
    return { content: parsed.content, updatedAt: parsed.updatedAt, deviceId: parsed.deviceId };
  } catch {
    return undefined;
  }
}

export function serializeSinQuickNoteDraft(draft: SinQuickNoteDraftVersion) {
  return JSON.stringify({ version: 1, content: draft.content, updatedAt: draft.updatedAt, deviceId: draft.deviceId });
}

export function nextSinQuickNoteTimestamp(previous: number, now = Date.now()) {
  return Math.max(now, previous + 1);
}

export function isSinQuickNoteDraftSyncable(content: string) {
  return content.length <= MAX_SIN_QUICK_NOTE_SYNC_LENGTH;
}

export function sinQuickNoteSyncLabel(status: SinQuickNoteSyncStatus) {
  switch (status) {
    case "loading":
      return "本机已暂存 · 正在读取同步草稿";
    case "syncing":
      return "正在同步草稿…";
    case "synced":
      return "草稿已跨设备同步";
    case "error":
      return "同步失败 · 已保留本机草稿";
    case "too-large":
      return "草稿超过 10 万字 · 仅暂存本机";
    default:
      return "草稿自动暂存于本机";
  }
}
