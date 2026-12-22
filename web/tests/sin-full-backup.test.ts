import { describe, expect, it } from "vitest";
import { describeSinFullBackup, formatSinSize } from "@/sinFullBackup";

describe("Sin full backup bundle messaging", () => {
  it("describes a verified full backup bundle", () => {
    expect(
      describeSinFullBackup({
        filename: "sin-full-backup-20261122.zip",
        dataBytes: 2048n,
        fileCount: 3,
        totalBytes: 1024n,
        skippedCount: 0,
      }),
    ).toBe("完整备份包已生成并通过校验：数据 2.0 KB、附件 3 个文件 1.0 KB");
  });

  it("mentions external links when some were only documented in the manifest", () => {
    expect(
      describeSinFullBackup({
        filename: "sin-full-backup-20261122.zip",
        dataBytes: 512n,
        fileCount: 0,
        totalBytes: 0n,
        skippedCount: 2,
      }),
    ).toBe("完整备份包已生成并通过校验：数据 512 B、附件 0 个文件 0 B；2 条外部链接仅记录在清单中");
  });

  it("formats byte sizes for B, KB and MB", () => {
    expect(formatSinSize(512n)).toBe("512 B");
    expect(formatSinSize(2048n)).toBe("2.0 KB");
    expect(formatSinSize(3145728n)).toBe("3.0 MB");
  });
});
