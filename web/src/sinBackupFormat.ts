/** Sin backup format constants and compatibility checks shared by export, preview and restore. */

export const SIN_BACKUP_FORMAT = "sin-backup";
export const SIN_BACKUP_VERSION = 3;

/**
 * Validates the payload envelope. Backups written by a newer app version may contain
 * fields this version cannot restore, so they are rejected instead of silently losing data.
 * Legacy payloads without a version field remain accepted.
 */
export function assertSinBackupSupported(payload: { format?: unknown; version?: unknown } | null | undefined): void {
  if (payload?.format !== SIN_BACKUP_FORMAT) {
    throw new Error("不是有效的 Sin 备份文件");
  }
  if (typeof payload.version === "number" && payload.version > SIN_BACKUP_VERSION) {
    throw new Error(`备份由更新版本导出（v${payload.version}），请升级应用后再导入，以免数据丢失`);
  }
}
