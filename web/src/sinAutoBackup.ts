export type SinAutoBackupStatus = {
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
};

const AUTO_BACKUP_INTERVAL = 20 * 60 * 60 * 1000;
const AUTO_BACKUP_RETRY_DELAY = 10 * 60 * 1000;
const statusKey = (userName: string) => `sin-auto-backup-status:${userName || "anonymous"}`;

export function readSinAutoBackupStatus(userName: string): SinAutoBackupStatus {
  try {
    const value = localStorage.getItem(statusKey(userName));
    return value ? (JSON.parse(value) as SinAutoBackupStatus) : {};
  } catch {
    return {};
  }
}

export function writeSinAutoBackupStatus(userName: string, status: SinAutoBackupStatus) {
  try {
    localStorage.setItem(statusKey(userName), JSON.stringify(status));
  } catch {
    // Server snapshots still work when browser storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent("sin-backup-status", { detail: { userName } }));
}

export function shouldRunSinAutoBackup(status: SinAutoBackupStatus, now = Date.now()) {
  const succeededAt = status.lastSuccessAt ? Date.parse(status.lastSuccessAt) : 0;
  if (succeededAt && now >= succeededAt && now - succeededAt < AUTO_BACKUP_INTERVAL) return false;
  const attemptedAt = status.lastAttemptAt ? Date.parse(status.lastAttemptAt) : 0;
  return !attemptedAt || now < attemptedAt || now - attemptedAt >= AUTO_BACKUP_RETRY_DELAY;
}
