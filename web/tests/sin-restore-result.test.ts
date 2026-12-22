import { describe, expect, it } from "vitest";
import { describeRestoreResult } from "@/sinRestore";

describe("describeRestoreResult", () => {
  it("summarizes module stats with attachment stats and failure reasons", () => {
    const text = describeRestoreResult(
      {
        动作库: { restored: 0, skipped: 5, failed: 0 },
        记录: { restored: 1, skipped: 2, failed: 1, errors: ["invalid visibility"] },
        偏好: { restored: 0, skipped: 0, failed: 0 },
      },
      { restored: 1, skipped: 0, failed: 1, errors: ["所属记录不存在或恢复失败：note.txt"] },
    );
    expect(text).toBe(
      "动作库 新增0/跳过5；记录 新增1/跳过2/失败1；附件 新增1/跳过0/失败1。失败原因：记录：invalid visibility；附件：所属记录不存在或恢复失败：note.txt",
    );
  });

  it("reports no changes for an empty result", () => {
    expect(describeRestoreResult({})).toBe("无新增数据");
    expect(describeRestoreResult({ 记录: { restored: 0, skipped: 0, failed: 0 } })).toBe("无新增数据");
  });

  it("caps failure reasons at three entries", () => {
    const text = describeRestoreResult({
      记录: { restored: 0, skipped: 0, failed: 4, errors: ["e1", "e2", "e3"] },
      偏好: { restored: 0, skipped: 0, failed: 1, errors: ["e4"] },
    });
    expect(text).toContain("失败原因：记录：e1；记录：e2；记录：e3");
    expect(text).not.toContain("e4");
  });
});
