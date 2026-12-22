// Test helper: builds small ZIP archives (stored or raw-deflate entries) with
// the same classic layout the Sin full-backup reader consumes in production.
export interface TestZipInput {
  name: string;
  content: Uint8Array;
  deflate?: boolean;
}

const u16 = (value: number): Uint8Array => {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
};

const u32 = (value: number): Uint8Array => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
};

export function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const writePromise = writer.write(bytes as BufferSource).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  await writePromise;
  return concatBytes(chunks);
}

export async function buildTestZip(inputs: TestZipInput[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;
  for (const input of inputs) {
    const nameBytes = encoder.encode(input.name);
    const method = input.deflate ? 8 : 0;
    const compressed = input.deflate ? await deflateRaw(input.content) : input.content;
    const local = concatBytes([
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(method),
      u16(0),
      u16(0),
      u32(0),
      u32(compressed.byteLength),
      u32(input.content.byteLength),
      u16(nameBytes.byteLength),
      u16(0),
      nameBytes,
      compressed,
    ]);
    localChunks.push(local);
    centralChunks.push(
      concatBytes([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0x0800),
        u16(method),
        u16(0),
        u16(0),
        u32(0),
        u32(compressed.byteLength),
        u32(input.content.byteLength),
        u16(nameBytes.byteLength),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        nameBytes,
      ]),
    );
    offset += local.byteLength;
  }
  const central = concatBytes(centralChunks);
  const eocd = concatBytes([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(inputs.length),
    u16(inputs.length),
    u32(central.byteLength),
    u32(offset),
    u16(0),
  ]);
  return concatBytes([...localChunks, central, eocd]);
}
