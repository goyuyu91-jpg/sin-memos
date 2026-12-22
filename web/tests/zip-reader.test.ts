import { describe, expect, it } from "vitest";
import { listZipEntries } from "@/lib/zipReader";
import { buildTestZip } from "./sin-zip-test-utils";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe("listZipEntries", () => {
  it("reads stored and deflate entries, including UTF-8 names", async () => {
    const zip = await buildTestZip([
      { name: "bundle.json", content: encoder.encode('{"format":"sin-full-backup"}') },
      { name: "files/uid-1/记录 笔记.txt", content: encoder.encode("附件内容".repeat(100)), deflate: true },
    ]);
    const entries = await listZipEntries(zip);
    expect(entries.map((entry) => entry.name)).toEqual(["bundle.json", "files/uid-1/记录 笔记.txt"]);
    expect(decoder.decode(await entries[0].read())).toBe('{"format":"sin-full-backup"}');
    expect(decoder.decode(await entries[1].read())).toBe("附件内容".repeat(100));
  });

  it("rejects non-ZIP payloads", async () => {
    await expect(listZipEntries(encoder.encode("not a zip file at all"))).rejects.toThrow("不是有效的 ZIP 文件");
  });

  it("rejects entries whose inflated size does not match the directory", async () => {
    const zip = await buildTestZip([{ name: "data.json", content: encoder.encode("{}"), deflate: true }]);
    // Corrupt the declared uncompressed size in the central directory.
    const view = new DataView(zip.buffer);
    let cursor = 0;
    for (let offset = zip.byteLength - 22; offset >= 0; offset -= 1) {
      if (view.getUint32(offset, true) === 0x06054b50) {
        cursor = view.getUint32(offset + 16, true);
        break;
      }
    }
    view.setUint32(cursor + 24, 999, true);
    const [entry] = await listZipEntries(zip);
    await expect(entry.read()).rejects.toThrow("解压后大小不符");
  });
});
