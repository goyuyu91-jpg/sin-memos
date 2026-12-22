import { accountingServiceClient, fitnessServiceClient, habitServiceClient, memoServiceClient, scheduleServiceClient } from "@/connect";
import { buildMemoCreatorFilter } from "@/lib/resource-names";
import { ROUTES } from "@/router/routes";
import { State } from "@/types/proto/api/common_pb";
import type { Memo } from "@/types/proto/api/memo_service_pb";

export type SinSearchItem = {
  id: string;
  title: string;
  sub: string;
  href: string;
  date: string;
  tags?: string[];
  status?: "active" | "completed" | "archived" | "normal" | "in" | "out";
};
export type SinSearchGroup = { type: string; items: SinSearchItem[] };
export type SinSearchFilters = { type: string; start: string; end: string; tag: string; status: string };

export const emptySinSearchFilters: SinSearchFilters = { type: "", start: "", end: "", tag: "", status: "" };
export const sinSearchTypes = ["记录", "待办", "日程", "账目", "训练", "习惯"];
export const sinSearchStatusOptions: Record<string, { value: string; label: string }[]> = {
  记录: [
    { value: "normal", label: "正常记录" },
    { value: "archived", label: "已归档" },
  ],
  待办: [
    { value: "active", label: "未完成" },
    { value: "completed", label: "已完成" },
  ],
  账目: [
    { value: "in", label: "收入" },
    { value: "out", label: "支出" },
  ],
  习惯: [
    { value: "active", label: "进行中" },
    { value: "archived", label: "已归档" },
  ],
};

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const includes = (keyword: string, ...fields: (string | undefined)[]) =>
  fields.some((field) => (field ?? "").toLowerCase().includes(keyword));

export const normalizeSinSearchTag = (tag: string) => tag.trim().replace(/^#+/, "").toLowerCase();

export function extractSinMemoTags(memo: Pick<Memo, "content" | "tags">) {
  const tags = new Set(memo.tags.map(normalizeSinSearchTag).filter(Boolean));
  for (const match of memo.content.matchAll(/(?:^|\s)#([^\s#]+)/g)) {
    tags.add(normalizeSinSearchTag(match[1]));
  }
  return [...tags];
}

export function hasSinSearchFilters(filters: SinSearchFilters) {
  return Boolean(filters.type || filters.start || filters.end || filters.tag.trim() || filters.status);
}

export function isSinSearchFilterValid(filters: SinSearchFilters) {
  return !filters.start || !filters.end || filters.start <= filters.end;
}

/** Applies composable type, ISO-date, exact Memo-tag and type-specific status filters. */
export function filterSinSearchGroups(groups: SinSearchGroup[], filters: SinSearchFilters): SinSearchGroup[] {
  if (!isSinSearchFilterValid(filters)) return [];
  const tag = normalizeSinSearchTag(filters.tag);
  return groups
    .filter((group) => !filters.type || group.type === filters.type)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if ((filters.start || filters.end) && !item.date) return false;
        if (filters.start && item.date < filters.start) return false;
        if (filters.end && item.date > filters.end) return false;
        if (tag && !(item.tags ?? []).includes(tag)) return false;
        if (filters.status && item.status !== filters.status) return false;
        return true;
      }),
    }))
    .filter((group) => group.items.length > 0);
}

async function listSearchMemosByState(filter: string, state: State) {
  const memos: Memo[] = [];
  let pageToken = "";
  do {
    const response = await memoServiceClient.listMemos({ filter, pageSize: 200, pageToken, state }).catch(() => ({
      memos: [] as Memo[],
      nextPageToken: "",
    }));
    memos.push(...response.memos);
    pageToken = response.nextPageToken;
  } while (pageToken);
  return memos;
}

async function listSearchMemos(filter: string) {
  const [normal, archived] = await Promise.all([
    listSearchMemosByState(filter, State.NORMAL),
    listSearchMemosByState(filter, State.ARCHIVED),
  ]);
  return [...normal, ...archived].sort((a, b) => Number(b.createTime?.seconds ?? 0) - Number(a.createTime?.seconds ?? 0));
}

/** Searches memos, todos, events, accounting, workouts and habits in parallel. */
export async function searchSinAll(rawQuery: string, userName: string): Promise<SinSearchGroup[]> {
  const keyword = rawQuery.trim().toLowerCase();
  const end = localDate(new Date());
  const start = localDate(new Date(Date.now() - 365 * 86400000));
  const creator = buildMemoCreatorFilter(userName);
  const contentFilter = keyword ? `content.contains(${JSON.stringify(rawQuery.trim())})` : "";
  const memoFilter = [creator, contentFilter].filter(Boolean).join(" && ");

  const [memos, todos, events, entries, workouts, habits] = await Promise.all([
    listSearchMemos(memoFilter),
    scheduleServiceClient.listScheduleTodos({ startDay: start, endDay: end }),
    scheduleServiceClient.listScheduleEvents({ startDay: start, endDay: end }),
    accountingServiceClient.listAccountingEntries({ startDay: start, endDay: end }),
    fitnessServiceClient.listFitnessWorkouts({ startDate: start, endDate: end }),
    habitServiceClient.listHabits({ day: end }),
  ]);

  const groups: SinSearchGroup[] = [
    {
      type: "记录",
      items: memos.map((memo) => {
        const date = memo.createTime ? localDate(new Date(Number(memo.createTime.seconds) * 1000)) : "";
        return {
          id: memo.name,
          title: memo.content.slice(0, 80) || "（无文字内容）",
          sub: date,
          date,
          tags: extractSinMemoTags(memo),
          status: memo.state === State.ARCHIVED ? "archived" : "normal",
          href: `/${memo.name}`,
        };
      }),
    },
    {
      type: "待办",
      items: todos.todos
        .filter((todo) => includes(keyword, todo.title, todo.notes))
        .map((todo) => ({
          id: todo.id,
          title: `${todo.completed ? "✓ " : ""}${todo.title}`,
          sub: todo.day,
          date: todo.day,
          status: todo.completed ? "completed" : "active",
          href: `${ROUTES.SIN_TODAY}?date=${todo.day}`,
        })),
    },
    {
      type: "日程",
      items: events.events
        .filter((event) => includes(keyword, event.title, event.notes))
        .map((event) => ({
          id: event.id,
          title: event.title,
          sub: `${event.day} ${event.startTime}`,
          date: event.day,
          href: `${ROUTES.SIN_TODAY}?date=${event.day}`,
        })),
    },
    {
      type: "账目",
      items: entries.entries
        .filter((entry) => includes(keyword, entry.categoryTitle, entry.accountTitle, entry.notes))
        .map((entry) => ({
          id: entry.id,
          title: `${entry.direction === "in" ? "+" : "-"}${(Number(entry.amountCents) / 100).toFixed(2)} · ${entry.categoryTitle}`,
          sub: `${entry.date}${entry.accountTitle ? ` · ${entry.accountTitle}` : ""}${entry.notes ? ` · ${entry.notes}` : ""}`,
          date: entry.date,
          status: entry.direction === "in" ? "in" : "out",
          href: `${ROUTES.SIN_ACCOUNTING}?date=${entry.date}`,
        })),
    },
    {
      type: "训练",
      items: workouts.workouts
        .filter((workout) => includes(keyword, workout.exerciseTitle, workout.groupTitle))
        .map((workout) => ({
          id: workout.id,
          title: `${workout.exerciseTitle} · ${workout.sets.length} 组`,
          sub: workout.date,
          date: workout.date,
          href: `${ROUTES.SIN_FITNESS_DAY}?date=${workout.date}`,
        })),
    },
    {
      type: "习惯",
      items: habits.habits
        .filter((habit) => includes(keyword, habit.title, habit.notes))
        .map((habit) => ({
          id: habit.id,
          title: habit.title,
          sub: `连续 ${habit.currentStreak} 天${habit.archived ? " · 已归档" : ""}`,
          date: "",
          status: habit.archived ? "archived" : "active",
          href: ROUTES.SIN_HABITS,
        })),
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}
