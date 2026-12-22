import { describe, expect, it } from "vitest";
import { checkSinBackupIntegrity, describeSinBackupIntegrity } from "@/sinBackupIntegrity";

const makeValidBackup = () => ({
  format: "sin-backup",
  version: 3,
  exportedAt: "2026-11-22T10:00:00.000Z",
  range: { start: "2000-01-01", end: "2026-11-22" },
  fitnessCatalog: [{ id: "groups/1", name: "胸部" }],
  accountingEntries: [{ id: "accounting/1" }, { id: "accounting/2" }],
  fitnessWorkouts: [{ id: "workout/1" }],
  fitnessMeals: [{ id: "meal/1" }],
  scheduleTodos: [{ id: "todo/1" }, { id: "todo/2" }, { id: "todo/3" }],
  scheduleEvents: [{ id: "event/1" }],
  habits: [{ id: "habit/1" }, { id: "habit/2" }],
  habitLogs: [[{ id: "log/1" }, { id: "log/2" }], [{ id: "log/3" }]],
  bodyMetrics: [{ id: "metric/1" }],
  assetAccounts: [{ id: "asset/1" }],
  assetSnapshots: [[{ id: "snapshot/1" }, { id: "snapshot/2" }], []],
  memos: [{ name: "memos/1" }, { name: "memos/2" }],
  sinPreferences: [{ id: "preference/1" }],
});

describe("Sin backup integrity", () => {
  it("accepts a complete backup and reports module counts", () => {
    const report = checkSinBackupIntegrity(JSON.stringify(makeValidBackup()));
    expect(report.ok).toBe(true);
    expect(report.issues).toEqual([]);
    expect(report.format).toBe("sin-backup");
    expect(report.version).toBe(3);
    expect(report.exportedAt).toBe("2026-11-22T10:00:00.000Z");
    expect(report.counts).toEqual({
      账目: 2,
      训练: 1,
      饮食: 1,
      待办: 3,
      日程: 1,
      习惯: 2,
      习惯打卡: 3,
      身体指标: 1,
      资产账户: 1,
      资产快照: 2,
      记录: 2,
      偏好: 1,
    });
    expect(describeSinBackupIntegrity(report)).toContain("备份完整");
  });

  it("rejects invalid JSON", () => {
    const report = checkSinBackupIntegrity("{ not json");
    expect(report.ok).toBe(false);
    expect(report.issues).toContain("备份内容不是有效 JSON");
    expect(report.counts.记录).toBe(0);
  });

  it("rejects a JSON array or a non-object payload", () => {
    const array = checkSinBackupIntegrity("[]");
    expect(array.ok).toBe(false);
    expect(array.issues).toContain("备份内容不是 JSON 对象");

    const scalar = checkSinBackupIntegrity("123");
    expect(scalar.ok).toBe(false);
    expect(scalar.issues).toContain("备份内容不是 JSON 对象");
  });

  it("reports the first missing required fields", () => {
    const backup: Record<string, unknown> = { ...makeValidBackup() };
    delete backup.format;
    delete backup.version;
    delete backup.memos;
    const report = checkSinBackupIntegrity(JSON.stringify(backup));
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual(
      expect.arrayContaining(["缺少正确的 format 字段", "备份版本不是 3", "缺少 format 字段", "缺少 version 字段", "缺少 memos 字段"]),
    );
    expect(report.counts.记录).toBe(0);
  });

  it("marks a different backup version as invalid", () => {
    const backup = makeValidBackup();
    backup.version = 2;
    const report = checkSinBackupIntegrity(JSON.stringify(backup));
    expect(report.ok).toBe(false);
    expect(report.issues).toContain("备份版本不是 3");
  });
});
