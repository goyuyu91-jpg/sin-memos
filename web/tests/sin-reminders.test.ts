import { beforeEach, describe, expect, it } from "vitest";
import { collectSinReminders, describeSinReminder, markRemindersShown, parseReminderTime, readRemindedKeys } from "@/sinReminders";

const DAY = "2026-11-28";
const at = (hour: number, minute: number) => new Date(2026, 10, 28, hour, minute, 0, 0);

describe("parseReminderTime", () => {
  it("parses valid day and time into a local Date", () => {
    expect(parseReminderTime(DAY, "09:30")?.getTime()).toBe(at(9, 30).getTime());
    expect(parseReminderTime(DAY, "9:05")?.getTime()).toBe(at(9, 5).getTime());
  });

  it("rejects missing or invalid values", () => {
    expect(parseReminderTime(DAY, undefined)).toBeNull();
    expect(parseReminderTime(DAY, "")).toBeNull();
    expect(parseReminderTime(DAY, "25:00")).toBeNull();
    expect(parseReminderTime(DAY, "10:75")).toBeNull();
    expect(parseReminderTime("2026/11/28", "10:00")).toBeNull();
  });
});

describe("collectSinReminders", () => {
  const todo = { id: "t1", title: "打电话", day: DAY, startTime: "10:10" };
  const event = { id: "e1", title: "周会", day: DAY, startTime: "10:10" };

  it("fires upcoming reminders only within the lead window", () => {
    const items = collectSinReminders([todo], [event], at(10, 0));
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.stage)).toEqual(["upcoming", "upcoming"]);
    expect(items[0].key).toBe("待办:t1:2026-11-28:10:10:upcoming");
    expect(collectSinReminders([todo], [event], at(9, 59))).toHaveLength(0);
  });

  it("fires due reminders within a two-minute window and stops afterwards", () => {
    expect(collectSinReminders([todo], [], at(10, 10)).map((item) => item.stage)).toEqual(["due"]);
    expect(collectSinReminders([todo], [], at(10, 11))).toHaveLength(1);
    expect(collectSinReminders([todo], [], at(10, 13))).toHaveLength(0);
  });

  it("skips completed todos and items without a valid time", () => {
    const done = { ...todo, completed: true };
    const noTime = { ...todo, id: "t2", startTime: undefined };
    const invalid = { ...event, id: "e2", startTime: "99:99" };
    expect(collectSinReminders([done, noTime], [invalid], at(10, 5))).toHaveLength(0);
  });

  it("describes reminders in friendly text", () => {
    const upcoming = collectSinReminders([todo], [], at(10, 0))[0];
    expect(describeSinReminder(upcoming)).toBe("待办提醒：打电话（10:10，约 10 分钟后）");
    const due = collectSinReminders([todo], [], at(10, 10))[0];
    expect(describeSinReminder(due)).toBe("待办到点：打电话（10:10）");
  });
});

describe("reminder de-duplication storage", () => {
  beforeEach(() => localStorage.clear());

  it("marks shown reminders and keeps them across reads", () => {
    markRemindersShown("users/1", ["a", "b"]);
    expect(readRemindedKeys("users/1").has("a")).toBe(true);
    expect(readRemindedKeys("users/2").size).toBe(0);
  });

  it("keeps only the most recent 200 keys", () => {
    markRemindersShown(
      "users/1",
      Array.from({ length: 210 }, (_, i) => `k${i}`),
    );
    const keys = readRemindedKeys("users/1");
    expect(keys.size).toBe(200);
    expect(keys.has("k0")).toBe(false);
    expect(keys.has("k209")).toBe(true);
  });

  it("tolerates corrupt stored values", () => {
    localStorage.setItem("sin-reminders:users/1", "not-json");
    expect(readRemindedKeys("users/1").size).toBe(0);
  });
});
