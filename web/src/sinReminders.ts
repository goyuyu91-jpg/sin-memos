/** Sin 到点提醒的纯逻辑：时间计算、筛选与去重存储（无 React / 无网络依赖）。 */

export type SinReminderStage = "upcoming" | "due";

export type SinReminderItem = {
  key: string;
  kind: "待办" | "日程";
  id: string;
  title: string;
  day: string;
  time: string;
  stage: SinReminderStage;
  /** Minutes from now to the scheduled time; negative means it has passed. */
  diffMinutes: number;
};

type ReminderTodo = { id: string; title: string; day: string; startTime?: string; completed?: boolean };
type ReminderEvent = { id: string; title: string; day: string; startTime?: string };

export const SIN_REMINDER_LEAD_MINUTES = 10;

const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

/** Parses "HH:MM" on a YYYY-MM-DD day into a local Date; returns null for invalid input. */
export function parseReminderTime(day: string, time?: string): Date | null {
  if (!time) return null;
  const dayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const timeMatch = TIME_PATTERN.exec(time);
  if (!dayMatch || !timeMatch) return null;
  const [, year, month, date] = dayMatch;
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour > 23 || minute > 59) return null;
  const value = new Date(Number(year), Number(month) - 1, Number(date), hour, minute, 0, 0);
  return Number.isNaN(value.getTime()) ? null : value;
}

/**
 * Collects reminders that should fire now:
 * - "upcoming" while the item is within leadMinutes before its time;
 * - "due" inside a two-minute window after the time (a 30s poll never misses it).
 * Completed todos and items without a valid time never produce reminders.
 */
export function collectSinReminders(
  todos: ReminderTodo[],
  events: ReminderEvent[],
  now: Date,
  leadMinutes = SIN_REMINDER_LEAD_MINUTES,
): SinReminderItem[] {
  const items: SinReminderItem[] = [];
  const consider = (kind: SinReminderItem["kind"], entry: { id: string; title: string; day: string; startTime?: string }) => {
    const at = parseReminderTime(entry.day, entry.startTime);
    if (!at) return;
    const diffMinutes = (at.getTime() - now.getTime()) / 60000;
    const time = entry.startTime ?? "";
    const base = { kind, id: entry.id, title: entry.title, day: entry.day, time, diffMinutes };
    if (diffMinutes > 0 && diffMinutes <= leadMinutes) {
      items.push({ ...base, stage: "upcoming", key: `${kind}:${entry.id}:${entry.day}:${time}:upcoming` });
    }
    if (diffMinutes <= 0 && diffMinutes >= -2) {
      items.push({ ...base, stage: "due", key: `${kind}:${entry.id}:${entry.day}:${time}:due` });
    }
  };
  for (const todo of todos) {
    if (todo.completed) continue;
    consider("待办", todo);
  }
  for (const event of events) consider("日程", event);
  return items;
}

/** Human-readable text for one reminder. */
export function describeSinReminder(item: SinReminderItem): string {
  if (item.stage === "due") return `${item.kind}到点：${item.title}（${item.time}）`;
  const minutes = Math.max(1, Math.ceil(item.diffMinutes));
  return `${item.kind}提醒：${item.title}（${item.time}，约 ${minutes} 分钟后）`;
}

const storageKey = (userName: string) => `sin-reminders:${userName || "anonymous"}`;
const MAX_REMINDED_KEYS = 200;

/** Reads the set of reminder keys already shown to this user. */
export function readRemindedKeys(userName: string): Set<string> {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(userName)) ?? "[]");
    return new Set(Array.isArray(value) ? value.filter((key) => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}

/** Marks reminders as shown, keeping only the most recent keys so storage stays bounded. */
export function markRemindersShown(userName: string, keys: string[]): Set<string> {
  const next = [...readRemindedKeys(userName), ...keys].slice(-MAX_REMINDED_KEYS);
  try {
    localStorage.setItem(storageKey(userName), JSON.stringify(next));
  } catch {
    // Reminders still show when storage is unavailable; they may repeat next session.
  }
  return new Set(next);
}
