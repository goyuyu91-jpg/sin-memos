import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useScheduleEventsBetween, useScheduleTodosBetween } from "@/hooks/useSchedule";
import { collectSinReminders, describeSinReminder, markRemindersShown, readRemindedKeys } from "@/sinReminders";

const POLL_INTERVAL = 30 * 1000;
const REFRESH_INTERVAL = 60 * 1000;

const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * Global to-time reminders for today's todos and schedule events.
 * Shows an in-app toast, and a system notification only when the user has already
 * granted notification permission (never prompts for it unprompted).
 */
const SinReminders = () => {
  const user = useCurrentUser();
  const userName = user?.name ?? "";
  const [today, setToday] = useState(() => localDay(new Date()));
  const todos = useScheduleTodosBetween(today, today);
  const events = useScheduleEventsBetween(today, today);
  const lastRefresh = useRef(0);

  useEffect(() => {
    if (!userName) return;
    const check = () => {
      const now = new Date();
      const day = localDay(now);
      if (day !== today) {
        // Roll the queries over to the new day; reminders run on the next pass.
        setToday(day);
        return;
      }
      if (now.getTime() - lastRefresh.current > REFRESH_INTERVAL) {
        lastRefresh.current = now.getTime();
        void todos.refetch();
        void events.refetch();
      }
      const items = collectSinReminders(todos.data?.todos ?? [], events.data?.events ?? [], now);
      const shown = readRemindedKeys(userName);
      const fresh = items.filter((item) => !shown.has(item.key));
      if (fresh.length === 0) return;
      for (const item of fresh) {
        const text = describeSinReminder(item);
        toast(text, { duration: 8000, icon: "⏰" });
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification("Sin 到点提醒", { body: text });
          } catch {
            // Some platforms only allow notifications from a service worker; toast remains.
          }
        }
      }
      markRemindersShown(
        userName,
        fresh.map((item) => item.key),
      );
    };
    check();
    const timer = window.setInterval(check, POLL_INTERVAL);
    return () => window.clearInterval(timer);
    // Refetch functions are stable; only re-arm the timer when data or day changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userName, today, todos.data, events.data]);

  return null;
};

export default SinReminders;
