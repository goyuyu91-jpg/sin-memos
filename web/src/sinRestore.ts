import { create } from "@bufbuild/protobuf";
import { FieldMaskSchema } from "@bufbuild/protobuf/wkt";
import {
  accountingServiceClient,
  assetServiceClient,
  bodyServiceClient,
  fitnessServiceClient,
  habitServiceClient,
  memoServiceClient,
  scheduleServiceClient,
  sinPreferenceServiceClient,
} from "@/connect";
import { buildMemoCreatorFilter } from "@/lib/resource-names";
import { assertSinBackupSupported } from "@/sinBackupFormat";
import { State } from "@/types/proto/api/common_pb";
import { MemoSchema } from "@/types/proto/api/memo_service_pb";

export type RestoreStat = { restored: number; skipped: number; failed: number; errors?: string[] };
export type RestoreResult = Record<string, RestoreStat>;

/** Optional outputs collected during a restore (e.g. for attachment relinking). */
export interface RestoreOutputs {
  /** Maps each backed-up memo resource name to its name after restore. */
  memoNameMap?: Map<string, string>;
  /** Names of memos actually created by this restore (existing memos are excluded). */
  createdMemoNames?: Set<string>;
  /** Reports the module label currently being restored, for live progress display. */
  onProgress?: (stage: string) => void;
}

const newStat = (): RestoreStat => ({ restored: 0, skipped: 0, failed: 0 });

/** Records a human-readable failure reason (capped) so imports can explain what failed. */
export function pushRestoreError(stat: RestoreStat, error: unknown, prefix = "") {
  const message = error instanceof Error ? error.message : String(error);
  const text = `${prefix}${message}`.slice(0, 120);
  stat.errors = [...(stat.errors ?? []), text].slice(0, 3);
}

/** Formats restore statistics (and optional attachment stats) for display, including failure reasons. */
export function describeRestoreResult(result: RestoreResult, attachments?: RestoreStat): string {
  const stats = Object.entries(result);
  const parts = stats
    .filter(([, stat]) => stat.restored + stat.skipped + stat.failed > 0)
    .map(([label, stat]) => `${label} 新增${stat.restored}/跳过${stat.skipped}${stat.failed ? `/失败${stat.failed}` : ""}`);
  if (attachments && attachments.restored + attachments.skipped + attachments.failed > 0) {
    parts.push(`附件 新增${attachments.restored}/跳过${attachments.skipped}${attachments.failed ? `/失败${attachments.failed}` : ""}`);
  }
  const failureReasons = stats.flatMap(([label, stat]) => (stat.errors ?? []).map((reason) => `${label}：${reason}`));
  if (attachments?.errors) failureReasons.push(...attachments.errors.map((reason) => `附件：${reason}`));
  return `${parts.join("；") || "无新增数据"}${failureReasons.length ? `。失败原因：${failureReasons.slice(0, 3).join("；")}` : ""}`;
}

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * Parses a proto JSON timestamp ({seconds, nanos}) without throwing on corrupt backup data.
 * A malformed timestamp must never abort a memo restore: the memo itself stays valid.
 */
function parseMemoTimestamp(value: any): { seconds: bigint; nanos: number } | undefined {
  const seconds = value?.seconds;
  if (seconds == null || seconds === "") return undefined;
  try {
    return { seconds: BigInt(seconds), nanos: Number(value?.nanos ?? 0) || 0 };
  } catch {
    return undefined;
  }
}

/** Runs a restore step, counting created / already-existing / failed records. */
async function each(items: any[], stat: RestoreStat, exists: (item: any) => boolean, create: (item: any) => Promise<void>) {
  for (const item of items ?? []) {
    if (exists(item)) {
      stat.skipped += 1;
      continue;
    }
    try {
      await create(item);
      stat.restored += 1;
    } catch (error) {
      stat.failed += 1;
      pushRestoreError(stat, error);
    }
  }
}

/**
 * Restores a sin-backup JSON payload. Import is additive and idempotent:
 * records matching an existing one are skipped, nothing is overwritten or deleted.
 */
export async function restoreSinBackup(payload: any, userName = "", out?: RestoreOutputs): Promise<RestoreResult> {
  assertSinBackupSupported(payload);
  const start = "2000-01-01";
  const end = localDate(new Date());
  const result: RestoreResult = {};

  // 1. Fitness catalog: rebuild groups/exercises and map old ids to new ones.
  out?.onProgress?.("动作库");
  const catalogStat = newStat();
  result["动作库"] = catalogStat;
  const existingCatalog = await fitnessServiceClient.listFitnessGroups({});
  const exerciseIdMap = new Map<string, string>();
  for (const group of existingCatalog.groups) {
    for (const exercise of group.exercises) exerciseIdMap.set(exercise.id, exercise.id);
  }
  for (const group of payload.fitnessCatalog ?? []) {
    let target = existingCatalog.groups.find((g: any) => g.title === group.title);
    if (target) {
      catalogStat.skipped += 1;
    } else {
      try {
        target = await fitnessServiceClient.createFitnessGroup({ title: group.title });
        existingCatalog.groups.push(target);
        catalogStat.restored += 1;
      } catch {
        catalogStat.failed += 1;
        continue;
      }
    }
    for (const exercise of group.exercises ?? []) {
      const found = target.exercises.find((e: any) => e.title === exercise.title);
      if (found) {
        exerciseIdMap.set(exercise.id, found.id);
        catalogStat.skipped += 1;
        continue;
      }
      try {
        const created = await fitnessServiceClient.createFitnessExercise({ groupId: target.id, title: exercise.title });
        target.exercises.push(created);
        exerciseIdMap.set(exercise.id, created.id);
        catalogStat.restored += 1;
      } catch {
        catalogStat.failed += 1;
      }
    }
  }
  // Backups without a catalog can still map exercises by title.
  for (const group of existingCatalog.groups) {
    for (const exercise of group.exercises) {
      for (const old of (payload.fitnessWorkouts ?? []).filter((w: any) => w.exerciseTitle === exercise.title)) {
        if (!exerciseIdMap.has(old.exerciseId)) exerciseIdMap.set(old.exerciseId, exercise.id);
      }
    }
  }

  // 2. Workouts / meals.
  out?.onProgress?.("训练");
  const workouts = await fitnessServiceClient.listFitnessWorkouts({ startDate: start, endDate: end });
  const workoutStat = newStat();
  result["训练"] = workoutStat;
  const workoutKeys = new Set(workouts.workouts.map((w) => `${w.date}|${w.exerciseId}`));
  await each(
    payload.fitnessWorkouts,
    workoutStat,
    (w) => workoutKeys.has(`${w.date}|${exerciseIdMap.get(w.exerciseId) ?? w.exerciseId}`),
    async (w) => {
      const exerciseId = exerciseIdMap.get(w.exerciseId);
      if (!exerciseId) throw new Error("exercise missing");
      await fitnessServiceClient.createFitnessWorkout({ date: w.date, exerciseId, sets: w.sets });
      workoutKeys.add(`${w.date}|${exerciseId}`);
    },
  );
  out?.onProgress?.("饮食");
  const meals = await fitnessServiceClient.listFitnessMeals({ startDate: start, endDate: end });
  const mealStat = newStat();
  result["饮食"] = mealStat;
  const mealKeys = new Set(meals.meals.map((m) => `${m.date}|${m.mealType}|${m.title}`));
  await each(
    payload.fitnessMeals,
    mealStat,
    (m) => mealKeys.has(`${m.date}|${m.mealType}|${m.title}`),
    async (m) => {
      await fitnessServiceClient.createFitnessMeal({ date: m.date, mealType: m.mealType, title: m.title, kcal: m.kcal, notes: m.notes });
      mealKeys.add(`${m.date}|${m.mealType}|${m.title}`);
    },
  );

  // 3. Schedule todos / events.
  out?.onProgress?.("待办");
  const todos = await scheduleServiceClient.listScheduleTodos({ startDay: start, endDay: end });
  const todoStat = newStat();
  result["待办"] = todoStat;
  const todoKeys = new Set(todos.todos.map((t) => `${t.day}|${t.title}`));
  await each(
    payload.scheduleTodos,
    todoStat,
    (t) => todoKeys.has(`${t.day}|${t.title}`),
    async (t) => {
      const created = await scheduleServiceClient.createScheduleTodo({
        title: t.title,
        notes: t.notes,
        day: t.day,
        startTime: t.startTime,
        endTime: t.endTime,
        priority: t.priority,
      });
      if (t.completed) {
        try {
          await scheduleServiceClient.updateScheduleTodo({ id: created.id, completed: true });
        } catch (error) {
          // The todo itself was created; only restoring the completed flag failed.
          // The dedupe key below must still be registered so re-imports stay idempotent.
          pushRestoreError(todoStat, error, "完成状态还原：");
        }
      }
      todoKeys.add(`${t.day}|${t.title}`);
    },
  );
  out?.onProgress?.("日程");
  const events = await scheduleServiceClient.listScheduleEvents({ startDay: start, endDay: end });
  const eventStat = newStat();
  result["日程"] = eventStat;
  const eventKeys = new Set(events.events.map((e) => `${e.day}|${e.title}|${e.startTime}`));
  await each(
    payload.scheduleEvents,
    eventStat,
    (e) => eventKeys.has(`${e.day}|${e.title}|${e.startTime}`),
    async (e) => {
      await scheduleServiceClient.createScheduleEvent({
        title: e.title,
        notes: e.notes,
        day: e.day,
        startTime: e.startTime,
        endTime: e.endTime,
      });
      eventKeys.add(`${e.day}|${e.title}|${e.startTime}`);
    },
  );

  // 4. Accounting entries.
  out?.onProgress?.("账目");
  const entries = await accountingServiceClient.listAccountingEntries({ startDay: start, endDay: end });
  const entryStat = newStat();
  result["账目"] = entryStat;
  const entryKeys = new Set(entries.entries.map((e) => `${e.date}|${e.direction}|${e.amountCents}|${e.categoryTitle}|${e.notes}`));
  await each(
    payload.accountingEntries,
    entryStat,
    (e) => entryKeys.has(`${e.date}|${e.direction}|${e.amountCents}|${e.categoryTitle}|${e.notes}`),
    async (e) => {
      await accountingServiceClient.createAccountingEntry({
        date: e.date,
        direction: e.direction,
        amountCents: e.amountCents,
        categoryId: e.categoryId,
        accountTitle: e.accountTitle,
        notes: e.notes,
      });
      entryKeys.add(`${e.date}|${e.direction}|${e.amountCents}|${e.categoryTitle}|${e.notes}`);
    },
  );

  // 5. Habits and their check-in logs.
  out?.onProgress?.("习惯");
  const habits = await habitServiceClient.listHabits({ day: end });
  const habitStat = newStat();
  result["习惯"] = habitStat;
  const habitLogStat = newStat();
  result["习惯打卡"] = habitLogStat;
  const habitIdMap = new Map<string, string>();
  for (const habit of payload.habits ?? []) {
    const found = habits.habits.find((h) => h.title === habit.title);
    if (found) {
      habitIdMap.set(habit.id, found.id);
      habitStat.skipped += 1;
      continue;
    }
    try {
      const created = await habitServiceClient.createHabit({ title: habit.title, notes: habit.notes });
      habitIdMap.set(habit.id, created.id);
      habits.habits.push(created);
      habitStat.restored += 1;
    } catch {
      habitStat.failed += 1;
    }
  }
  // Exported habitLogs are ListHabitLogsResponse objects ({ dates: [...] }) per habit.
  for (let i = 0; i < (payload.habits?.length ?? 0); i += 1) {
    const habitId = habitIdMap.get(payload.habits?.[i]?.id);
    if (!habitId) continue;
    const group = payload.habitLogs?.[i];
    const logs: any[] = Array.isArray(group) ? group : (group?.dates ?? []).map((date: string) => ({ date, done: true }));
    if (!logs.length) continue;
    const existing = await habitServiceClient.listHabitLogs({ habitId, startDay: start, endDay: end });
    const doneDates = new Set(existing.dates);
    await each(
      logs,
      habitLogStat,
      (log) => !log.done || doneDates.has(log.date),
      async (log) => {
        await habitServiceClient.toggleHabitLog({ habitId, date: log.date });
        doneDates.add(log.date);
      },
    );
  }

  // 6. Body metrics (day upsert is naturally idempotent).
  out?.onProgress?.("身体指标");
  const body = await bodyServiceClient.listBodyMetrics({ startDay: start, endDay: end });
  const bodyStat = newStat();
  result["身体指标"] = bodyStat;
  const bodyDays = new Set(body.metrics.map((m) => m.date));
  await each(
    payload.bodyMetrics,
    bodyStat,
    (m) => bodyDays.has(m.date),
    async (m) => {
      await bodyServiceClient.upsertBodyMetric({
        date: m.date,
        weightGrams: m.weightGrams,
        bodyFatX10: m.bodyFatX10,
        sleepMinutes: m.sleepMinutes,
        steps: m.steps,
        notes: m.notes,
      });
      bodyDays.add(m.date);
    },
  );

  // 7. Asset accounts and snapshots.
  out?.onProgress?.("资产");
  const accounts = await assetServiceClient.listAssetAccounts({});
  const accountStat = newStat();
  result["资产账户"] = accountStat;
  const snapshotStat = newStat();
  result["资产快照"] = snapshotStat;
  const accountIdMap = new Map<string, string>();
  for (const account of payload.assetAccounts ?? []) {
    const found = accounts.accounts.find((a) => a.title === account.title);
    if (found) {
      accountIdMap.set(account.id, found.id);
      accountStat.skipped += 1;
      continue;
    }
    try {
      const created = await assetServiceClient.createAssetAccount({ title: account.title, kind: account.kind, notes: account.notes });
      accountIdMap.set(account.id, created.id);
      accounts.accounts.push(created);
      accountStat.restored += 1;
    } catch {
      accountStat.failed += 1;
    }
  }
  // Exported assetSnapshots are ListAssetSnapshotsResponse objects ({ snapshots: [...] }) per account.
  for (let i = 0; i < (payload.assetAccounts?.length ?? 0); i += 1) {
    const accountId = accountIdMap.get(payload.assetAccounts?.[i]?.id);
    if (!accountId) continue;
    const group = payload.assetSnapshots?.[i];
    const snapshots: any[] = Array.isArray(group) ? group : (group?.snapshots ?? []);
    if (!snapshots.length) continue;
    const existing = await assetServiceClient.listAssetSnapshots({ accountId });
    const days = new Set(existing.snapshots.map((s) => s.date));
    await each(
      snapshots,
      snapshotStat,
      (s) => days.has(s.date),
      async (s) => {
        await assetServiceClient.upsertAssetSnapshot({ accountId, date: s.date, amountCents: s.amountCents });
        days.add(s.date);
      },
    );
  }

  // 8. Native memos (text only) and synced preferences.
  out?.onProgress?.("记录");
  const creator = buildMemoCreatorFilter(userName);
  const existingContents = new Set<string>();
  const existingNameByContent = new Map<string, string>();
  let memoToken = "";
  do {
    const response = await memoServiceClient.listMemos({ filter: creator, pageSize: 200, pageToken: memoToken });
    for (const memo of response.memos) {
      existingContents.add(memo.content);
      if (!existingNameByContent.has(memo.content)) existingNameByContent.set(memo.content, memo.name);
    }
    memoToken = response.nextPageToken;
  } while (memoToken);
  const memoStat = newStat();
  result["记录"] = memoStat;
  await each(
    payload.memos,
    memoStat,
    (memo) => existingContents.has(memo.content),
    async (memo) => {
      const created = await memoServiceClient.createMemo({
        memo: create(MemoSchema, { content: memo.content, visibility: memo.visibility }),
      });
      // Restore the original timestamps / pinned / archived state so timelines
      // and calendars reflect when the memo was actually written, not imported.
      const patch: Record<string, unknown> = { name: created.name };
      const paths: string[] = [];
      const createTime = parseMemoTimestamp(memo.createTime);
      const updateTime = parseMemoTimestamp(memo.updateTime);
      if (memo.createTime?.seconds && !createTime) pushRestoreError(memoStat, "createTime", "时间戳无效已跳过：");
      if (memo.updateTime?.seconds && !updateTime) pushRestoreError(memoStat, "updateTime", "时间戳无效已跳过：");
      if (createTime) {
        patch.createTime = createTime;
        paths.push("create_time");
      }
      if (updateTime) {
        patch.updateTime = updateTime;
        paths.push("update_time");
      }
      if (memo.pinned === true) {
        patch.pinned = true;
        paths.push("pinned");
      }
      if (memo.state === State.ARCHIVED) {
        patch.state = State.ARCHIVED;
        paths.push("state");
      }
      if (paths.length > 0) {
        try {
          await memoServiceClient.updateMemo({
            memo: create(MemoSchema, patch),
            updateMask: create(FieldMaskSchema, { paths }),
          });
        } catch (error) {
          // The memo itself was already created; only the metadata restore failed.
          pushRestoreError(memoStat, error, "时间/状态还原：");
        }
      }
      out?.memoNameMap?.set(memo.name, created.name);
      out?.createdMemoNames?.add(created.name);
      existingContents.add(memo.content);
      if (!existingNameByContent.has(memo.content)) existingNameByContent.set(memo.content, created.name);
    },
  );
  // Memos that already existed still need a name mapping so attachments can be relinked.
  if (out?.memoNameMap) {
    for (const memo of payload.memos ?? []) {
      if (out.memoNameMap.has(memo.name)) continue;
      const existingName = existingNameByContent.get(memo.content);
      if (existingName) out.memoNameMap.set(memo.name, existingName);
    }
  }
  out?.onProgress?.("偏好");
  const preferences = await sinPreferenceServiceClient.listSinPreferences({});
  const preferenceStat = newStat();
  result["偏好"] = preferenceStat;
  const existingKeys = new Set(preferences.preferences.map((preference) => preference.key));
  await each(
    payload.sinPreferences,
    preferenceStat,
    (preference) => existingKeys.has(preference.key),
    async (preference) => {
      await sinPreferenceServiceClient.upsertSinPreference({ key: preference.key, value: preference.value });
      existingKeys.add(preference.key);
    },
  );

  return result;
}
