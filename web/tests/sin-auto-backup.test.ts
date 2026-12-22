import { beforeEach, describe, expect, it } from "vitest";
import { readSinAutoBackupStatus, shouldRunSinAutoBackup, writeSinAutoBackupStatus } from "@/sinAutoBackup";

describe("Sin automatic backup scheduling", () => {
  beforeEach(() => localStorage.clear());

  it("runs once per interval and retries failures after a delay", () => {
    const now = Date.parse("2026-11-22T08:00:00Z");
    expect(shouldRunSinAutoBackup({}, now)).toBe(true);
    expect(shouldRunSinAutoBackup({ lastSuccessAt: new Date(now - 60_000).toISOString() }, now)).toBe(false);
    expect(shouldRunSinAutoBackup({ lastAttemptAt: new Date(now - 60_000).toISOString() }, now)).toBe(false);
    expect(shouldRunSinAutoBackup({ lastAttemptAt: new Date(now - 11 * 60_000).toISOString(), lastError: "failed" }, now)).toBe(true);
  });

  it("does not postpone backups when the device clock moves backwards", () => {
    const now = Date.parse("2026-11-22T08:00:00Z");
    expect(shouldRunSinAutoBackup({ lastSuccessAt: "2026-11-23T08:00:00Z" }, now)).toBe(true);
    expect(shouldRunSinAutoBackup({ lastAttemptAt: "2026-11-23T08:00:00Z" }, now)).toBe(true);
  });

  it("isolates status by user and emits refresh events", () => {
    let eventUser = "";
    window.addEventListener(
      "sin-backup-status",
      (event) => {
        eventUser = (event as CustomEvent<{ userName: string }>).detail.userName;
      },
      { once: true },
    );
    writeSinAutoBackupStatus("users/1", { lastSuccessAt: "2026-11-22T08:00:00Z" });
    expect(readSinAutoBackupStatus("users/1").lastSuccessAt).toBe("2026-11-22T08:00:00Z");
    expect(readSinAutoBackupStatus("users/2")).toEqual({});
    expect(eventUser).toBe("users/1");
  });
});
