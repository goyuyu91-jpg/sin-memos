/**
 * Minimal ZIP reader for Sin full-backup bundles.
 *
 * The full-backup ZIP is produced by the server's archive/zip writer, so this
 * reader only needs the classic (non-Zip64) layout with stored or raw-deflate
 * entries. Decompression uses the browser's native DecompressionStream, which
 * keeps the feature dependency-free.
 */

export interface ZipEntryMeta {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
}

export interface ZipEntry extends ZipEntryMeta {
  read: () => Promise<Uint8Array>;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const MAX_ENTRIES = 512;
const MAX_ENTRY_BYTES = 128 * 1024 * 1024;

const readU16 = (view: DataView, offset: number) => view.getUint16(offset, true);
const readU32 = (view: DataView, offset: number) => view.getUint32(offset, true);

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const writePromise = writer.write(bytes as BufferSource).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = stream.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await writePromise;
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function findEndOfCentralDirectory(view: DataView): number {
  const minOffset = Math.max(0, view.byteLength - 22 - 65535);
  for (let offset = view.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (readU32(view, offset) === EOCD_SIGNATURE) return offset;
  }
  throw new Error("不是有效的 ZIP 文件");
}

/** Lists every entry in a ZIP archive; entry content is read on demand. */
export async function listZipEntries(data: Uint8Array): Promise<ZipEntry[]> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const eocd = findEndOfCentralDirectory(view);
  const entryCount = readU16(view, eocd + 10);
  const centralOffset = readU32(view, eocd + 16);
  if (entryCount === 0xffff || centralOffset === 0xffffffff) {
    throw new Error("暂不支持 Zip64 备份包");
  }
  if (entryCount > MAX_ENTRIES) {
    throw new Error("备份包内文件过多");
  }

  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let cursor = centralOffset;
  for (let i = 0; i < entryCount; i += 1) {
    if (cursor + 46 > view.byteLength || readU32(view, cursor) !== CENTRAL_SIGNATURE) {
      throw new Error("ZIP 中央目录损坏");
    }
    const method = readU16(view, cursor + 10);
    const compressedSize = readU32(view, cursor + 20);
    const uncompressedSize = readU32(view, cursor + 24);
    const nameLength = readU16(view, cursor + 28);
    const extraLength = readU16(view, cursor + 30);
    const commentLength = readU16(view, cursor + 32);
    const localOffset = readU32(view, cursor + 42);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error("暂不支持 Zip64 备份包");
    }
    if (uncompressedSize > MAX_ENTRY_BYTES) {
      throw new Error("备份包内单个文件过大");
    }
    const name = decoder.decode(data.subarray(cursor + 46, cursor + 46 + nameLength));
    if (method !== 0 && method !== 8) {
      throw new Error(`不支持的压缩方式：${method}`);
    }
    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      read: async () => {
        if (localOffset + 30 > view.byteLength || readU32(view, localOffset) !== LOCAL_SIGNATURE) {
          throw new Error(`文件 ${name} 的本地头损坏`);
        }
        const localNameLength = readU16(view, localOffset + 26);
        const localExtraLength = readU16(view, localOffset + 28);
        const start = localOffset + 30 + localNameLength + localExtraLength;
        const end = start + compressedSize;
        if (end > view.byteLength) throw new Error(`文件 ${name} 数据不完整`);
        const raw = data.subarray(start, end);
        const content = method === 0 ? raw.slice() : await inflateRaw(raw);
        if (content.byteLength !== uncompressedSize) {
          throw new Error(`文件 ${name} 解压后大小不符`);
        }
        return content;
      },
    });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
