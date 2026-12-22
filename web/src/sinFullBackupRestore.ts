import { create } from "@bufbuild/protobuf";
import { FieldMaskSchema } from "@bufbuild/protobuf/wkt";
import { attachmentServiceClient, memoServiceClient } from "@/connect";
import { buildMemoCreatorFilter } from "@/lib/resource-names";
import { listZipEntries, type ZipEntry } from "@/lib/zipReader";
import { pushRestoreError, type RestoreResult, type RestoreStat, restoreSinBackup } from "@/sinRestore";
import { MemoSchema } from "@/types/proto/api/memo_service_pb";

export interface SinFullBackupRestoreOutcome {
  result: RestoreResult;
  attachments: RestoreStat;
}

interface SinAttachmentManifestEntry {
  uid: string;
  filename: string;
  path: string;
  memo_uid?: string;
  sha256?: string;
}

const newStat = (): RestoreStat => ({ restored: 0, skipped: 0, failed: 0 });
const textDecoder = new TextDecoder();

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readJsonEntry(entries: Map<string, ZipEntry>, name: string): Promise<unknown> {
  const entry = entries.get(name);
  if (!entry) return undefined;
  return JSON.parse(textDecoder.decode(await entry.read()));
}

/** Restores attachments from a full-backup bundle, relinking them to restored memos. */
async function restoreBundleAttachments(
  manifestFiles: SinAttachmentManifestEntry[],
  entries: Map<string, ZipEntry>,
  memoNameMap: Map<string, string>,
  userName: string,
  onProgress?: (stage: string) => void,
  attachmentUidMap?: Map<string, string>,
): Promise<RestoreStat> {
  const stat = newStat();
  if (manifestFiles.length === 0) return stat;

  const existingKeys = new Set<string>();
  let pageToken = "";
  do {
    const response = await attachmentServiceClient.listAttachments({
      filter: `creator == ${JSON.stringify(userName)}`,
      pageSize: 200,
      pageToken,
    });
    for (const attachment of response.attachments) existingKeys.add(`${attachment.memo ?? ""}|${attachment.filename}`);
    pageToken = response.nextPageToken;
  } while (pageToken);

  let fileIndex = 0;
  for (const file of manifestFiles) {
    fileIndex += 1;
    onProgress?.(`附件 ${fileIndex}/${manifestFiles.length}`);
    const entry = entries.get(file.path);
    if (!entry) {
      stat.failed += 1;
      pushRestoreError(stat, file.path, "包内缺少文件：");
      continue;
    }
    const newMemoName = file.memo_uid ? memoNameMap.get(`memos/${file.memo_uid}`) : undefined;
    if (file.memo_uid && !newMemoName) {
      // The owning memo is missing or failed to restore; avoid orphan attachments.
      stat.failed += 1;
      pushRestoreError(stat, file.filename, "所属记录不存在或恢复失败：");
      continue;
    }
    const key = `${newMemoName ?? ""}|${file.filename}`;
    if (existingKeys.has(key)) {
      stat.skipped += 1;
      continue;
    }
    try {
      const content = await entry.read();
      if (file.sha256 && (await sha256Hex(content)) !== file.sha256) {
        stat.failed += 1;
        pushRestoreError(stat, file.filename, "校验和不一致：");
        continue;
      }
      const created = await attachmentServiceClient.createAttachment({
        attachment: {
          filename: file.filename,
          content,
          memo: newMemoName,
        },
      });
      const newUid = created.name?.startsWith("attachments/") ? created.name.slice("attachments/".length) : undefined;
      if (newUid) attachmentUidMap?.set(file.uid, newUid);
      existingKeys.add(key);
      stat.restored += 1;
    } catch (error) {
      stat.failed += 1;
      pushRestoreError(stat, error, `${file.filename}：`);
    }
  }
  return stat;
}

/** Rewrites old attachment UIDs in the given memo contents and persists the changes. */
async function rewriteMemoAttachmentReferences(
  targets: { name: string; content: string }[],
  attachmentUidMap: Map<string, string>,
  stat: RestoreStat,
) {
  for (const target of targets) {
    if (!target.content) continue;
    let updated = target.content;
    for (const [oldUid, newUid] of attachmentUidMap) {
      if (updated.includes(oldUid)) updated = updated.split(oldUid).join(newUid);
    }
    if (updated === target.content) continue;
    try {
      await memoServiceClient.updateMemo({
        memo: create(MemoSchema, { name: target.name, content: updated }),
        updateMask: create(FieldMaskSchema, { paths: ["content"] }),
      });
    } catch (error) {
      pushRestoreError(stat, error, "正文引用更新：");
    }
  }
}

/**
 * Rewrites attachment UIDs inside newly created memo contents so inline
 * `/file/attachments/<uid>/...` references point at the restored attachments.
 * Memos that already existed are never modified.
 */
async function relinkMemoAttachmentReferences(
  payload: { memos?: { name: string; content?: string }[] },
  memoNameMap: Map<string, string>,
  createdMemoNames: Set<string>,
  attachmentUidMap: Map<string, string>,
  stat: RestoreStat,
) {
  const targets = (payload.memos ?? []).flatMap((memo) => {
    const newName = memoNameMap.get(memo.name);
    return newName && createdMemoNames.has(newName) && memo.content ? [{ name: newName, content: memo.content }] : [];
  });
  await rewriteMemoAttachmentReferences(targets, attachmentUidMap, stat);
}

/** Restores a N41 attachments-only ZIP by linking files to existing memos by UID. */
async function restoreSinAttachmentBackup(
  entries: Map<string, ZipEntry>,
  userName: string,
  onProgress?: (stage: string) => void,
): Promise<RestoreStat> {
  const manifest = ((await readJsonEntry(entries, "manifest.json")) ?? {}) as { files?: SinAttachmentManifestEntry[] };
  const files = manifest.files ?? [];
  const memoNameMap = new Map<string, string>();
  const memoContents = new Map<string, string>();
  if (files.some((file) => file.memo_uid)) {
    const existingMemoNames = new Set<string>();
    let pageToken = "";
    do {
      const response = await memoServiceClient.listMemos({ filter: buildMemoCreatorFilter(userName), pageSize: 200, pageToken });
      for (const memo of response.memos) {
        existingMemoNames.add(memo.name);
        memoContents.set(memo.name, memo.content);
      }
      pageToken = response.nextPageToken;
    } while (pageToken);
    for (const file of files) {
      const name = `memos/${file.memo_uid}`;
      if (file.memo_uid && existingMemoNames.has(name)) memoNameMap.set(name, name);
    }
  }
  const attachmentUidMap = new Map<string, string>();
  const stat = await restoreBundleAttachments(files, entries, memoNameMap, userName, onProgress, attachmentUidMap);
  // Restored attachments receive new UIDs, so memos referencing the old UIDs would show
  // broken images. Unlike the full-backup flow these memos already existed, but rewriting
  // exactly those old UIDs is the point of restoring an attachments-only package.
  if (attachmentUidMap.size > 0) {
    onProgress?.("正文引用");
    const targets = [...new Set(memoNameMap.values())].map((name) => ({ name, content: memoContents.get(name) ?? "" }));
    await rewriteMemoAttachmentReferences(targets, attachmentUidMap, stat);
  }
  return stat;
}

/**
 * Restores a N42 full-backup ZIP: verifies bundle metadata and the data SHA256,
 * restores every JSON module through the shared sin-backup restore flow, then
 * restores attachments and relinks them to the restored memos.
 * A N41 attachments-only ZIP (manifest.json + files/, no data.json) is also accepted.
 */
export async function restoreSinFullBackup(
  zipBytes: Uint8Array,
  userName = "",
  onProgress?: (stage: string) => void,
): Promise<SinFullBackupRestoreOutcome> {
  onProgress?.("解析备份包");
  const zipEntries = await listZipEntries(zipBytes);
  const entries = new Map(zipEntries.map((entry) => [entry.name, entry]));
  const bundleEntry = entries.get("bundle.json");
  const dataEntry = entries.get("data.json");
  if (!bundleEntry || !dataEntry) {
    if (entries.has("manifest.json")) {
      const attachments = await restoreSinAttachmentBackup(entries, userName, onProgress);
      return { result: {}, attachments };
    }
    throw new Error("不是有效的完整备份包（缺少 bundle.json 或 data.json）");
  }
  const bundle = JSON.parse(textDecoder.decode(await bundleEntry.read()));
  if (bundle?.format !== "sin-full-backup") {
    throw new Error("不是有效的完整备份包");
  }
  const dataBytes = await dataEntry.read();
  if (bundle.data_bytes != null && bundle.data_bytes !== dataBytes.byteLength) {
    throw new Error("数据大小与清单不一致，备份包可能已损坏");
  }
  if (bundle.data_sha256 && (await sha256Hex(dataBytes)) !== bundle.data_sha256) {
    throw new Error("数据校验和不一致，备份包可能已损坏");
  }

  const payload = JSON.parse(textDecoder.decode(dataBytes));
  const memoNameMap = new Map<string, string>();
  const createdMemoNames = new Set<string>();
  const result = await restoreSinBackup(payload, userName, { memoNameMap, createdMemoNames, onProgress });
  const manifest = ((await readJsonEntry(entries, "manifest.json")) ?? {}) as { files?: SinAttachmentManifestEntry[] };
  const attachmentUidMap = new Map<string, string>();
  const attachments = await restoreBundleAttachments(manifest.files ?? [], entries, memoNameMap, userName, onProgress, attachmentUidMap);
  if (attachmentUidMap.size > 0) {
    onProgress?.("正文引用");
    await relinkMemoAttachmentReferences(payload, memoNameMap, createdMemoNames, attachmentUidMap, attachments);
  }
  return { result, attachments };
}
