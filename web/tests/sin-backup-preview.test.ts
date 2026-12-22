import { describe, expect, it } from "vitest";
import {
  buildRestoreConfirmMessage,
  describeSinBackupPreview,
  previewSinBackup,
  previewSinBackupText,
  previewSinFullBackupZip,
} from "@/sinBackupPreview";
import { buildTestZip } from "./sin-zip-test-utils";

const encoder = new TextEncoder();
const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value));

describe("previewSinBackup", () => {
  it("counts every module, including nested check-in and snapshot responses", () => {
    const preview = previewSinBackup({
      format: "sin-backup",
      exportedAt: "2026-11-24T02:00:00.000Z",
      fitnessCatalog: [{ id: "g1" }],
      memos: [{ name: "memos/1" }, { name: "memos/2" }],
      habits: [{ id: "h1" }],
      habitLogs: [{ dates: ["2026-11-01", "2026-11-02"] }, { dates: [] }, null],
      assetAccounts: [{ id: "a1" }],
      assetSnapshots: [{ snapshots: [{ id: "s1" }] }],
      accountingEntries: [],
    });
    expect(preview.items).toEqual([
      { label: "动作库分组", count: 1 },
      { label: "习惯", count: 1 },
      { label: "打卡", count: 2 },
      { label: "资产账户", count: 1 },
      { label: "资产快照", count: 1 },
      { label: "记录", count: 2 },
    ]);
    expect(preview.total).toBe(8);
    expect(preview.exportedAt).toBe("2026-11-24T02:00:00.000Z");
  });

  it("rejects non Sin backups", () => {
    expect(() => previewSinBackup({ format: "other" })).toThrow("不是有效的 Sin 备份文件");
    expect(() => previewSinBackup(null)).toThrow("不是有效的 Sin 备份文件");
  });

  it("rejects backups written by a newer version but accepts legacy payloads", () => {
    expect(() => previewSinBackup({ format: "sin-backup", version: 99 })).toThrow("备份由更新版本导出");
    expect(previewSinBackup({ format: "sin-backup", version: 3, memos: [{ name: "memos/1" }] }).total).toBe(1);
    expect(previewSinBackup({ format: "sin-backup" }).total).toBe(0);
  });

  it("describes contents with attachment count and export time", () => {
    const preview = previewSinBackup({ format: "sin-backup", exportedAt: "2026-11-24T02:00:00.000Z", memos: [{ name: "memos/1" }] });
    const text = describeSinBackupPreview(preview, 3);
    expect(text).toContain("备份包含：记录 1、附件 3");
    expect(text).toContain("导出时间");
    expect(describeSinBackupPreview(previewSinBackup({ format: "sin-backup" }))).toBe("备份包含：无数据");
  });
});

describe("restore confirmation message", () => {
  it("builds preview text in one step", () => {
    expect(previewSinBackupText({ format: "sin-backup", memos: [{ name: "memos/1" }] })).toBe("备份包含：记录 1");
  });

  it("prefixes the shared confirmation with the preview when available", () => {
    expect(buildRestoreConfirmMessage("备份包含：记录 1")).toBe(
      "备份包含：记录 1\n导入只会新增缺失的数据，已存在的记录会跳过，不会覆盖或删除任何内容。继续？",
    );
    expect(buildRestoreConfirmMessage()).toBe("导入只会新增缺失的数据，已存在的记录会跳过，不会覆盖或删除任何内容。继续？");
  });
});

describe("previewSinFullBackupZip", () => {
  it("previews a full bundle without restoring", async () => {
    const zip = await buildTestZip([
      { name: "bundle.json", content: jsonBytes({ format: "sin-full-backup" }) },
      {
        name: "data.json",
        content: jsonBytes({ format: "sin-backup", memos: [{ name: "memos/1" }], fitnessWorkouts: [{ id: "w1" }] }),
        deflate: true,
      },
      { name: "manifest.json", content: jsonBytes({ files: [{ uid: "u1", filename: "a.txt", path: "files/u1/a.txt" }] }) },
    ]);
    const text = await previewSinFullBackupZip(zip);
    expect(text).toContain("训练 1");
    expect(text).toContain("记录 1");
    expect(text).toContain("附件 1");
  });

  it("previews an attachments-only zip", async () => {
    const zip = await buildTestZip([{ name: "manifest.json", content: jsonBytes({ files: [{ uid: "u1" }, { uid: "u2" }] }) }]);
    expect(await previewSinFullBackupZip(zip)).toBe("附件备份包：附件 2");
  });

  it("throws for a zip without backup metadata", async () => {
    const zip = await buildTestZip([{ name: "readme.txt", content: encoder.encode("hi") }]);
    await expect(previewSinFullBackupZip(zip)).rejects.toThrow("不是有效的完整备份包");
  });
});
