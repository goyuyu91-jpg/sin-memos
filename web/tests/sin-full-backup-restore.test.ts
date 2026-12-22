import { beforeEach, describe, expect, it, vi } from "vitest";
import { restoreSinFullBackup } from "@/sinFullBackupRestore";
import { restoreSinBackup } from "@/sinRestore";
import { buildTestZip } from "./sin-zip-test-utils";

const clients = vi.hoisted(() => ({
  listMemos: vi.fn(),
  createMemo: vi.fn(),
  updateMemo: vi.fn(),
  listAttachments: vi.fn(),
  createAttachment: vi.fn(),
  listFitnessGroups: vi.fn(),
  listFitnessWorkouts: vi.fn(),
  listFitnessMeals: vi.fn(),
  listScheduleTodos: vi.fn(),
  createScheduleTodo: vi.fn(),
  updateScheduleTodo: vi.fn(),
  listScheduleEvents: vi.fn(),
  listAccountingEntries: vi.fn(),
  listHabits: vi.fn(),
  listBodyMetrics: vi.fn(),
  listAssetAccounts: vi.fn(),
  listSinPreferences: vi.fn(),
}));

vi.mock("@/connect", () => ({
  memoServiceClient: { listMemos: clients.listMemos, createMemo: clients.createMemo, updateMemo: clients.updateMemo },
  attachmentServiceClient: { listAttachments: clients.listAttachments, createAttachment: clients.createAttachment },
  fitnessServiceClient: {
    listFitnessGroups: clients.listFitnessGroups,
    listFitnessWorkouts: clients.listFitnessWorkouts,
    listFitnessMeals: clients.listFitnessMeals,
  },
  scheduleServiceClient: {
    listScheduleTodos: clients.listScheduleTodos,
    listScheduleEvents: clients.listScheduleEvents,
    createScheduleTodo: clients.createScheduleTodo,
    updateScheduleTodo: clients.updateScheduleTodo,
  },
  accountingServiceClient: { listAccountingEntries: clients.listAccountingEntries },
  habitServiceClient: { listHabits: clients.listHabits },
  bodyServiceClient: { listBodyMetrics: clients.listBodyMetrics },
  assetServiceClient: { listAssetAccounts: clients.listAssetAccounts },
  sinPreferenceServiceClient: { listSinPreferences: clients.listSinPreferences },
}));

const encoder = new TextEncoder();
const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value));

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

interface BundleFile {
  uid: string;
  filename: string;
  path: string;
  memo_uid?: string;
  content: Uint8Array;
}

async function buildFullBackup(options: {
  memos: ({ name: string; content: string } & Record<string, unknown>)[];
  files?: BundleFile[];
  corruptDataHash?: boolean;
}) {
  const dataBytes = jsonBytes({ format: "sin-backup", memos: options.memos });
  const files = options.files ?? [];
  const manifestFiles = await Promise.all(
    files.map(async (file) => ({
      uid: file.uid,
      filename: file.filename,
      path: file.path,
      memo_uid: file.memo_uid,
      size: file.content.byteLength,
      sha256: await sha256Hex(file.content),
    })),
  );
  const bundle = {
    format: "sin-full-backup",
    version: 1,
    data_sha256: options.corruptDataHash ? "0".repeat(64) : await sha256Hex(dataBytes),
    data_bytes: dataBytes.byteLength,
    file_count: files.length,
    skipped_count: 0,
    total_bytes: files.reduce((total, file) => total + file.content.byteLength, 0),
  };
  return buildTestZip([
    { name: "bundle.json", content: jsonBytes(bundle) },
    { name: "manifest.json", content: jsonBytes({ files: manifestFiles }) },
    { name: "data.json", content: dataBytes, deflate: true },
    ...files.map((file) => ({ name: file.path, content: file.content, deflate: true })),
  ]);
}

describe("restoreSinFullBackup", () => {
  beforeEach(() => {
    clients.listMemos.mockResolvedValue({ memos: [], nextPageToken: "" });
    clients.createMemo.mockImplementation(async ({ memo }: { memo: { content: string } }) => ({
      name: "memos/new-uid",
      content: memo.content,
    }));
    clients.listAttachments.mockResolvedValue({ attachments: [], nextPageToken: "" });
    clients.createAttachment.mockResolvedValue({ name: "attachments/new-att-uid" });
    clients.updateMemo.mockResolvedValue({});
    clients.listFitnessGroups.mockResolvedValue({ groups: [], nextPageToken: "" });
    clients.listFitnessWorkouts.mockResolvedValue({ workouts: [], nextPageToken: "" });
    clients.listFitnessMeals.mockResolvedValue({ meals: [], nextPageToken: "" });
    clients.listScheduleTodos.mockResolvedValue({ todos: [], nextPageToken: "" });
    clients.createScheduleTodo.mockImplementation(async ({ title }: { title: string }) => ({ id: "todo-1", title }));
    clients.updateScheduleTodo.mockResolvedValue({});
    clients.listScheduleEvents.mockResolvedValue({ events: [], nextPageToken: "" });
    clients.listAccountingEntries.mockResolvedValue({ entries: [], nextPageToken: "" });
    clients.listHabits.mockResolvedValue({ habits: [], nextPageToken: "" });
    clients.listBodyMetrics.mockResolvedValue({ metrics: [], nextPageToken: "" });
    clients.listAssetAccounts.mockResolvedValue({ accounts: [], nextPageToken: "" });
    clients.listSinPreferences.mockResolvedValue({ preferences: [], nextPageToken: "" });
  });

  it("restores memos and relinks attachments to the new memo names", async () => {
    const zip = await buildFullBackup({
      memos: [{ name: "memos/old-uid", content: "备份记录" }],
      files: [
        { uid: "att-1", filename: "note.txt", path: "files/att-1/note.txt", memo_uid: "old-uid", content: encoder.encode("附件文本") },
      ],
    });
    const outcome = await restoreSinFullBackup(zip, "users/example");
    expect(clients.createMemo).toHaveBeenCalledTimes(1);
    expect(outcome.result["记录"]).toEqual({ restored: 1, skipped: 0, failed: 0 });
    expect(outcome.attachments).toEqual({ restored: 1, skipped: 0, failed: 0 });
    const request = clients.createAttachment.mock.calls[0][0] as { attachment: { memo?: string; filename: string; content: Uint8Array } };
    expect(request.attachment.memo).toBe("memos/new-uid");
    expect(request.attachment.filename).toBe("note.txt");
    expect(new TextDecoder().decode(request.attachment.content)).toBe("附件文本");
  });

  it("skips existing memos and attachments on repeated imports", async () => {
    clients.listMemos.mockResolvedValue({ memos: [{ name: "memos/existing-uid", content: "备份记录" }], nextPageToken: "" });
    clients.listAttachments.mockResolvedValue({
      attachments: [{ filename: "note.txt", memo: "memos/existing-uid" }],
      nextPageToken: "",
    });
    const zip = await buildFullBackup({
      memos: [{ name: "memos/old-uid", content: "备份记录" }],
      files: [
        { uid: "att-1", filename: "note.txt", path: "files/att-1/note.txt", memo_uid: "old-uid", content: encoder.encode("附件文本") },
      ],
    });
    const outcome = await restoreSinFullBackup(zip, "users/example");
    expect(clients.createMemo).not.toHaveBeenCalled();
    expect(clients.createAttachment).not.toHaveBeenCalled();
    expect(outcome.result["记录"]).toEqual({ restored: 0, skipped: 1, failed: 0 });
    expect(outcome.attachments).toEqual({ restored: 0, skipped: 1, failed: 0 });
  });

  it("restores a bundle without attachments", async () => {
    const zip = await buildFullBackup({ memos: [{ name: "memos/old-uid", content: "只有文本" }] });
    const outcome = await restoreSinFullBackup(zip, "users/example");
    expect(outcome.result["记录"]).toEqual({ restored: 1, skipped: 0, failed: 0 });
    expect(outcome.attachments).toEqual({ restored: 0, skipped: 0, failed: 0 });
    expect(clients.createAttachment).not.toHaveBeenCalled();
  });

  it("rejects a bundle whose data checksum does not match", async () => {
    const zip = await buildFullBackup({ memos: [{ name: "memos/old-uid", content: "备份记录" }], corruptDataHash: true });
    await expect(restoreSinFullBackup(zip, "users/example")).rejects.toThrow("数据校验和不一致");
    expect(clients.createMemo).not.toHaveBeenCalled();
  });

  it("rejects archives without bundle metadata", async () => {
    const zip = await buildTestZip([{ name: "data.json", content: jsonBytes({ memos: [] }) }]);
    await expect(restoreSinFullBackup(zip, "users/example")).rejects.toThrow("不是有效的完整备份包");
  });

  it("restores a N41 attachments-only ZIP by linking files to existing memos", async () => {
    clients.listMemos.mockResolvedValue({ memos: [{ name: "memos/existing-uid", content: "已有记录" }], nextPageToken: "" });
    const content = encoder.encode("附件文本");
    const zip = await buildTestZip([
      {
        name: "manifest.json",
        content: jsonBytes({
          files: [
            {
              uid: "att-1",
              filename: "note.txt",
              path: "files/att-1/note.txt",
              memo_uid: "existing-uid",
              size: content.byteLength,
              sha256: await sha256Hex(content),
            },
          ],
        }),
      },
      { name: "files/att-1/note.txt", content, deflate: true },
    ]);
    const outcome = await restoreSinFullBackup(zip, "users/example");
    expect(outcome.result).toEqual({});
    expect(outcome.attachments).toEqual({ restored: 1, skipped: 0, failed: 0 });
    expect(clients.createMemo).not.toHaveBeenCalled();
    const request = clients.createAttachment.mock.calls[0][0] as { attachment: { memo?: string } };
    expect(request.attachment.memo).toBe("memos/existing-uid");
  });

  it("rewrites old attachment UIDs in existing memos for N41 packages", async () => {
    clients.listMemos.mockResolvedValue({
      memos: [{ name: "memos/existing-uid", content: "看图 ![](http://127.0.0.1:5230/file/attachments/att-1/note.txt)" }],
      nextPageToken: "",
    });
    const content = encoder.encode("附件文本");
    const zip = await buildTestZip([
      {
        name: "manifest.json",
        content: jsonBytes({
          files: [
            {
              uid: "att-1",
              filename: "note.txt",
              path: "files/att-1/note.txt",
              memo_uid: "existing-uid",
              sha256: await sha256Hex(content),
            },
          ],
        }),
      },
      { name: "files/att-1/note.txt", content, deflate: true },
    ]);
    const outcome = await restoreSinFullBackup(zip, "users/example");
    expect(outcome.attachments.restored).toBe(1);
    expect(clients.updateMemo).toHaveBeenCalledTimes(1);
    const request = clients.updateMemo.mock.calls[0][0] as { memo: { name: string; content: string } };
    expect(request.memo.name).toBe("memos/existing-uid");
    expect(request.memo.content).toContain("/file/attachments/new-att-uid/note.txt");
    expect(request.memo.content).not.toContain("att-1");
  });

  it("leaves existing memos untouched when they never referenced the old UID", async () => {
    clients.listMemos.mockResolvedValue({ memos: [{ name: "memos/existing-uid", content: "已有记录" }], nextPageToken: "" });
    const content = encoder.encode("附件文本");
    const zip = await buildTestZip([
      {
        name: "manifest.json",
        content: jsonBytes({
          files: [
            {
              uid: "att-1",
              filename: "note.txt",
              path: "files/att-1/note.txt",
              memo_uid: "existing-uid",
              sha256: await sha256Hex(content),
            },
          ],
        }),
      },
      { name: "files/att-1/note.txt", content, deflate: true },
    ]);
    await restoreSinFullBackup(zip, "users/example");
    expect(clients.updateMemo).not.toHaveBeenCalled();
  });

  it("reports a reason when a N41 attachment's memo no longer exists", async () => {
    const content = encoder.encode("附件文本");
    const zip = await buildTestZip([
      {
        name: "manifest.json",
        content: jsonBytes({
          files: [
            { uid: "att-1", filename: "note.txt", path: "files/att-1/note.txt", memo_uid: "missing-uid", sha256: await sha256Hex(content) },
          ],
        }),
      },
      { name: "files/att-1/note.txt", content },
    ]);
    const outcome = await restoreSinFullBackup(zip, "users/example");
    expect(outcome.attachments.failed).toBe(1);
    expect(outcome.attachments.errors?.[0]).toContain("所属记录不存在或恢复失败");
    expect(clients.createAttachment).not.toHaveBeenCalled();
  });

  it("accepts an empty N41 attachments-only ZIP", async () => {
    const zip = await buildTestZip([{ name: "manifest.json", content: jsonBytes({ files: [] }) }]);
    const outcome = await restoreSinFullBackup(zip, "users/example");
    expect(outcome.attachments).toEqual({ restored: 0, skipped: 0, failed: 0 });
  });

  it("reports live progress for bundle parsing, modules and attachments", async () => {
    const zip = await buildFullBackup({
      memos: [{ name: "memos/old-uid", content: "备份记录" }],
      files: [
        { uid: "att-1", filename: "note.txt", path: "files/att-1/note.txt", memo_uid: "old-uid", content: encoder.encode("附件文本") },
      ],
    });
    const stages: string[] = [];
    await restoreSinFullBackup(zip, "users/example", (stage) => stages.push(stage));
    expect(stages[0]).toBe("解析备份包");
    expect(stages).toContain("动作库");
    expect(stages).toContain("记录");
    expect(stages).toContain("偏好");
    expect(stages).toContain("附件 1/1");
    expect(stages.at(-1)).toBe("正文引用");
  });

  it("restores original timestamps, pinned and archived state", async () => {
    const zip = await buildFullBackup({
      memos: [
        {
          name: "memos/old-uid",
          content: "历史记录",
          createTime: { seconds: "1700000000", nanos: 0 },
          updateTime: { seconds: "1700000100", nanos: 0 },
          pinned: true,
          state: 2,
        },
      ],
    });
    await restoreSinFullBackup(zip, "users/example");
    expect(clients.updateMemo).toHaveBeenCalledTimes(1);
    const request = clients.updateMemo.mock.calls[0][0] as {
      memo: { createTime: { seconds: bigint }; updateTime: { seconds: bigint }; pinned: boolean; state: number };
      updateMask: { paths: string[] };
    };
    expect(request.memo.createTime.seconds).toBe(1700000000n);
    expect(request.memo.updateTime.seconds).toBe(1700000100n);
    expect(request.memo.pinned).toBe(true);
    expect(request.memo.state).toBe(2);
    expect(request.updateMask.paths).toEqual(["create_time", "update_time", "pinned", "state"]);
  });

  it("rewrites attachment UIDs in newly created memo contents", async () => {
    const zip = await buildFullBackup({
      memos: [
        {
          name: "memos/old-uid",
          content: "看图 ![](http://127.0.0.1:5230/file/attachments/att-1/note.txt) 与 ![[attachments/att-1]]",
        },
      ],
      files: [
        { uid: "att-1", filename: "note.txt", path: "files/att-1/note.txt", memo_uid: "old-uid", content: encoder.encode("附件文本") },
      ],
    });
    await restoreSinFullBackup(zip, "users/example");
    expect(clients.updateMemo).toHaveBeenCalledTimes(1);
    const request = clients.updateMemo.mock.calls[0][0] as { memo: { name: string; content: string } };
    expect(request.memo.name).toBe("memos/new-uid");
    expect(request.memo.content).not.toContain("att-1");
    expect(request.memo.content).toContain("/file/attachments/new-att-uid/note.txt");
    expect(request.memo.content).toContain("![[attachments/new-att-uid]]");
  });

  it("never rewrites contents of memos that already existed", async () => {
    const content = "看图 ![](http://127.0.0.1:5230/file/attachments/att-1/note.txt)";
    clients.listMemos.mockResolvedValue({ memos: [{ name: "memos/existing-uid", content }], nextPageToken: "" });
    const zip = await buildFullBackup({
      memos: [{ name: "memos/old-uid", content }],
      files: [
        { uid: "att-1", filename: "note.txt", path: "files/att-1/note.txt", memo_uid: "old-uid", content: encoder.encode("附件文本") },
      ],
    });
    const outcome = await restoreSinFullBackup(zip, "users/example");
    // The attachment is restored onto the existing memo, but its text stays untouched.
    expect(outcome.attachments.restored).toBe(1);
    expect(clients.updateMemo).not.toHaveBeenCalled();
  });

  it("collects memo failure reasons and attachment checksum failures", async () => {
    clients.createMemo.mockRejectedValue(new Error("[invalid_argument] invalid visibility"));
    const zip = await buildFullBackup({
      memos: [{ name: "memos/old-uid", content: "备份记录" }],
      files: [
        { uid: "att-1", filename: "note.txt", path: "files/att-1/note.txt", memo_uid: "old-uid", content: encoder.encode("附件文本") },
      ],
    });
    const outcome = await restoreSinFullBackup(zip, "users/example");
    expect(outcome.result["记录"].failed).toBe(1);
    expect(outcome.result["记录"].errors?.[0]).toContain("invalid visibility");
    expect(outcome.attachments.failed).toBe(1);
    expect(outcome.attachments.errors?.[0]).toContain("所属记录不存在或恢复失败");
  });

  it("restores memos with corrupt timestamps without breaking attachment relinking", async () => {
    const zip = await buildFullBackup({
      memos: [{ name: "memos/old-uid", content: "损坏时间戳", createTime: { seconds: "not-a-number" } }],
      files: [
        { uid: "att-1", filename: "note.txt", path: "files/att-1/note.txt", memo_uid: "old-uid", content: encoder.encode("附件文本") },
      ],
    });
    const outcome = await restoreSinFullBackup(zip, "users/example");
    // The memo itself is valid: it must still count as restored, stay mapped for
    // attachments, and only the corrupt timestamp is reported and skipped.
    expect(outcome.result["记录"].restored).toBe(1);
    expect(outcome.result["记录"].failed).toBe(0);
    expect(outcome.result["记录"].errors?.[0]).toContain("时间戳无效已跳过");
    expect(outcome.attachments.restored).toBe(1);
    expect(clients.updateMemo).not.toHaveBeenCalled();
  });

  it("keeps repeated imports idempotent when a timestamp is corrupt", async () => {
    const zip = await buildFullBackup({
      memos: [{ name: "memos/old-uid", content: "损坏时间戳", createTime: { seconds: "bad" } }],
    });
    await restoreSinFullBackup(zip, "users/example");
    expect(clients.createMemo).toHaveBeenCalledTimes(1);
    // The second import sees the restored memo and must skip it instead of duplicating.
    clients.listMemos.mockResolvedValue({ memos: [{ name: "memos/new-uid", content: "损坏时间戳" }], nextPageToken: "" });
    const second = await restoreSinFullBackup(zip, "users/example");
    expect(second.result["记录"].skipped).toBe(1);
    expect(second.result["记录"].restored).toBe(0);
    expect(clients.createMemo).toHaveBeenCalledTimes(1);
  });

  it("rejects backups from a newer version before writing anything", async () => {
    await expect(
      restoreSinBackup({ format: "sin-backup", version: 99, memos: [{ name: "memos/1", content: "x" }] }, "users/example"),
    ).rejects.toThrow("备份由更新版本导出");
    expect(clients.createMemo).not.toHaveBeenCalled();
  });

  it("restores the completed flag on todos", async () => {
    const payload = { format: "sin-backup", scheduleTodos: [{ title: "背单词", day: "2026-11-01", completed: true }] };
    const result = await restoreSinBackup(payload, "users/example");
    expect(clients.createScheduleTodo).toHaveBeenCalledTimes(1);
    expect(clients.updateScheduleTodo).toHaveBeenCalledWith({ id: "todo-1", completed: true });
    expect(result["待办"]).toEqual({ restored: 1, skipped: 0, failed: 0 });
  });

  it("keeps todo restores idempotent when the completion update fails", async () => {
    clients.updateScheduleTodo.mockRejectedValue(new Error("boom"));
    const payload = { format: "sin-backup", scheduleTodos: [{ title: "背单词", day: "2026-11-01", completed: true }] };
    const result = await restoreSinBackup(payload, "users/example");
    // The todo exists: only the completion flag failed, and re-import must skip it.
    expect(result["待办"].restored).toBe(1);
    expect(result["待办"].failed).toBe(0);
    expect(result["待办"].errors?.[0]).toContain("完成状态还原");
    clients.listScheduleTodos.mockResolvedValue({ todos: [{ day: "2026-11-01", title: "背单词" }], nextPageToken: "" });
    const second = await restoreSinBackup(payload, "users/example");
    expect(second["待办"].skipped).toBe(1);
    expect(second["待办"].restored).toBe(0);
    expect(clients.createScheduleTodo).toHaveBeenCalledTimes(1);
  });
});
