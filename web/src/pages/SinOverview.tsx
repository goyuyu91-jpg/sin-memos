import { create } from "@bufbuild/protobuf";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import {
  ArrowRightIcon,
  BellIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  CircleCheckIcon,
  CircleIcon,
  DumbbellIcon,
  LandmarkIcon,
  PenLineIcon,
  PlusIcon,
  RepeatIcon,
  WalletIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SinDailyTemplateSelect from "@/components/SinDailyTemplateSelect";
import SinPinnedSearch from "@/components/SinPinnedSearch";
import { useGlobalMemoEditor } from "@/contexts/GlobalMemoEditorContext";
import { formatCents, useAccountingEntries, useAccountingEntriesBetween } from "@/hooks/useAccounting";
import { useAssetAccounts } from "@/hooks/useAssets";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useFitnessCatalog } from "@/hooks/useFitnessCatalog";
import { useFitnessMealsBetween } from "@/hooks/useFitnessMeals";
import { useFitnessWorkouts, useFitnessWorkoutsBetween } from "@/hooks/useFitnessWorkouts";
import { useHabits, useToggleHabitLog } from "@/hooks/useHabits";
import { useCreateMemo, useInfiniteMemos } from "@/hooks/useMemoQueries";
import {
  useCreateScheduleEvent,
  useCreateScheduleTodo,
  useDeleteScheduleEvent,
  useDeleteScheduleTodo,
  useScheduleEvents,
  useScheduleTodos,
  useScheduleTodosBetween,
  useUpdateScheduleEvent,
  useUpdateScheduleTodo,
} from "@/hooks/useSchedule";
import { useSinPreference } from "@/hooks/useSinPreferences";
import { useSinQuickNoteDraft } from "@/hooks/useSinQuickNoteDraft";
import { buildMemoCreatorFilter } from "@/lib/resource-names";
import { ROUTES } from "@/router/routes";
import { State } from "@/types/proto/api/common_pb";
import type { FitnessWorkout } from "@/types/proto/api/fitness_service_pb";
import type { Memo } from "@/types/proto/api/memo_service_pb";
import { MemoSchema, Visibility } from "@/types/proto/api/memo_service_pb";
import type { ScheduleEvent, ScheduleTodo } from "@/types/proto/api/schedule_service_pb";

type Period = "today" | "week";

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const isoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const memoDate = (memo: Memo) => (memo.createTime ? timestampDate(memo.createTime) : undefined);
const memoDayKey = (memo: Memo) => {
  const date = memoDate(memo);
  return date ? dayKey(date) : undefined;
};
const preview = (content: string) =>
  content
    .replace(/[#*>`_[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "附件记录";
const workoutSummary = (workout: FitnessWorkout) =>
  `${workout.sets.length} 组 · ${workout.sets.map((set) => `${Number(set.weightGrams) / 1000} kg`).join(" / ")}`;
const todoTime = (todo: ScheduleTodo) =>
  todo.startTime ? (todo.endTime ? `${todo.startTime}–${todo.endTime}` : `${todo.startTime} 起`) : "全天";
// N22 higher priority first, then by start time; completed items sink within the same priority.
const sortTodos = (todos: ScheduleTodo[]) =>
  [...todos].sort(
    (a, b) =>
      b.priority - a.priority ||
      Number(a.completed) - Number(b.completed) ||
      (a.startTime || "99:99").localeCompare(b.startTime || "99:99"),
  );

export const priorityBadge = (priority: number) => (priority === 2 ? "!!" : priority === 1 ? "!" : "");

const todoBadge = (todo: ScheduleTodo) =>
  todo.priority > 0 ? (
    <span className={`sin-todo-priority is-p${todo.priority}`} title={todo.priority === 2 ? "紧急" : "重要"}>
      {priorityBadge(todo.priority)}
    </span>
  ) : null;

const SinOverview = ({ period }: { period: Period }) => {
  const user = useCurrentUser();
  const { canOpen, openEditor } = useGlobalMemoEditor();
  const [selectedDay, setSelectedDay] = useState<string>();
  // N13 quick note + N32 shared local draft and optional daily templates.
  const quickNoteDraft = useSinQuickNoteDraft(user?.name ?? "");
  const quickNote = quickNoteDraft.content;
  const [quickNoteSaved, setQuickNoteSaved] = useState(false);
  const createMemo = useCreateMemo();
  const saveQuickNote = async () => {
    const content = quickNote.trim();
    if (!content || createMemo.isPending) return;
    try {
      await createMemo.mutateAsync({ memo: create(MemoSchema, { content, visibility: Visibility.PRIVATE }) });
      quickNoteDraft.clearDraft();
      setQuickNoteSaved(true);
      window.setTimeout(() => setQuickNoteSaved(false), 2500);
    } catch {
      window.alert("保存失败，请稍后重试。");
    }
  };
  const now = new Date();
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7);
  const weekDays = Array.from(
    { length: 7 },
    (_, index) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + index),
  );
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteMemos(
    { filter: buildMemoCreatorFilter(user?.name || ""), state: State.NORMAL, orderBy: "create_time desc", pageSize: 100 },
    { enabled: !!user },
  );
  // N27 the today page doubles as a day-detail view via ?date=YYYY-MM-DD (e.g. from the month board).
  const [searchParams] = useSearchParams();
  const dateParam = searchParams.get("date");
  const realToday = isoDate(now);
  const today = period === "today" && /^\d{4}-\d{2}-\d{2}$/.test(dateParam ?? "") ? (dateParam as string) : realToday;
  const todayKey = dayKey(new Date(`${today}T00:00:00`));
  const todayWorkouts = useFitnessWorkouts(today);
  const weekWorkouts = useFitnessWorkoutsBetween(isoDate(weekDays[0]), isoDate(weekDays[6]));
  const todayTodos = useScheduleTodos(today);
  // Desktop reminders fire only while this page is open; the switch syncs across devices (N16).
  const reminderPreference = useSinPreference("todo-reminders", "sin-todo-reminders");
  const remindersOn = reminderPreference.value === "1";
  const toggleReminders = async () => {
    if (remindersOn) {
      reminderPreference.setValue("0");
      return;
    }
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      reminderPreference.setValue("1");
    }
  };
  // Fire a desktop notification when a todo's start time arrives (page must stay open).
  const reminderTodos = todayTodos.data?.todos ?? [];
  useEffect(() => {
    if (!remindersOn || period !== "today" || today !== realToday || !("Notification" in window) || Notification.permission !== "granted")
      return;
    const check = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      for (const todo of reminderTodos) {
        if (todo.completed || !todo.startTime) continue;
        const dueKey = `sin-reminded-${todo.id}-${today}-${todo.startTime}`;
        if (sessionStorage.getItem(dueKey)) continue;
        if (todo.startTime <= hhmm) {
          sessionStorage.setItem(dueKey, "1");
          new Notification("Sin 待办提醒", { body: `${todo.startTime} ${todo.title}` });
        }
      }
    };
    check();
    const timer = window.setInterval(check, 30000);
    return () => window.clearInterval(timer);
  }, [remindersOn, period, reminderTodos, today]);
  const todayEvents = useScheduleEvents(today);
  const weekTodos = useScheduleTodosBetween(isoDate(weekDays[0]), isoDate(weekDays[6]));
  const todayEntries = useAccountingEntries(today);
  // N14 month-to-date spending vs the per-device budget from the accounting page.
  const monthEntries = useAccountingEntriesBetween(`${realToday.slice(0, 7)}-01`, realToday);
  const budget = useSinPreference("monthly-budget-cents", "sin-monthly-budget-cents");
  const budgetCents = Number(budget.value ?? 0);
  const monthExpense = (monthEntries.data?.entries ?? [])
    .filter((entry) => entry.direction === "out")
    .reduce((sum, entry) => sum + Number(entry.amountCents), 0);
  const assetAccounts = useAssetAccounts();
  const todayHabits = useHabits(today);
  const toggleHabit = useToggleHabitLog();
  const activeHabits = (todayHabits.data?.habits ?? []).filter((habit) => !habit.archived);
  const habitsDone = activeHabits.filter((habit) => habit.doneToday).length;
  const assetTotal = (assetAccounts.data?.accounts ?? []).reduce(
    (total, account) => total + (account.latestAmountCents !== undefined ? Number(account.latestAmountCents) : 0),
    0,
  );
  const assetValuedCount = (assetAccounts.data?.accounts ?? []).filter((account) => account.latestAmountCents !== undefined).length;
  const weekEntries = useAccountingEntriesBetween(isoDate(weekDays[0]), isoDate(weekDays[6]));
  const weekMeals = useFitnessMealsBetween(isoDate(weekDays[0]), isoDate(weekDays[6]));
  const sumBy = (entries: { direction: string; amountCents: bigint }[], dir: string) =>
    entries.filter((entry) => entry.direction === dir).reduce((total, entry) => total + Number(entry.amountCents), 0);
  // Overdue = unfinished todos from the previous 30 days, shown on the today page.
  const overdueStart = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30));
  const yesterday = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const overdueQuery = useScheduleTodosBetween(overdueStart, yesterday);
  // N28 todo filter shared by the today list and the week day columns.
  const [todoFilter, setTodoFilter] = useState<"all" | "open" | "done" | "priority">("all");
  const visibleTodos = (list: ScheduleTodo[]) =>
    sortTodos(list).filter((todo) =>
      todoFilter === "all" ? true : todoFilter === "open" ? !todo.completed : todoFilter === "done" ? todo.completed : todo.priority > 0,
    );
  const filterChips = (
    <div className="sin-todo-filters" role="group" aria-label="待办筛选">
      {(
        [
          ["all", "全部"],
          ["open", "未完成"],
          ["done", "已完成"],
          ["priority", "紧急重要"],
        ] as const
      ).map(([key, label]) => (
        <button key={key} type="button" className={todoFilter === key ? "is-active" : ""} onClick={() => setTodoFilter(key)}>
          {label}
        </button>
      ))}
    </div>
  );
  const overdueTodos = sortTodos((overdueQuery.data?.todos ?? []).filter((todo) => !todo.completed));
  // N30 map each exercise to its muscle group so the week table can show what was trained.
  const catalog = useFitnessCatalog();
  const groupByExercise = new Map<string, string>();
  for (const group of catalog.data?.groups ?? []) {
    for (const exercise of group.exercises) groupByExercise.set(exercise.id, group.title);
  }
  const weekTable = weekDays.map((day) => {
    const iso = isoDate(day);
    const entries = (weekEntries.data?.entries ?? []).filter((entry) => entry.date === iso);
    const todos = (weekTodos.data?.todos ?? []).filter((todo) => todo.day === iso);
    const dayWorkouts = (weekWorkouts.data?.workouts ?? []).filter((workout) => workout.date === iso);
    const groups = [...new Set(dayWorkouts.map((workout) => groupByExercise.get(workout.exerciseId) ?? "其他"))];
    return {
      iso,
      label: `${day.getMonth() + 1}/${day.getDate()}`,
      weekday: "一二三四五六日"[weekDays.indexOf(day)],
      expense: sumBy(entries, "out"),
      income: sumBy(entries, "in"),
      sets: dayWorkouts.reduce((total, workout) => total + workout.sets.length, 0),
      groups,
      titles: dayWorkouts.map((workout) => `${workout.exerciseTitle} ${workout.sets.length}组`).join("、"),
      meals: (weekMeals.data?.meals ?? []).filter((meal) => meal.date === iso).length,
      todoDone: todos.filter((todo) => todo.completed).length,
      todoTotal: todos.length,
    };
  });
  const weekStats = {
    income: sumBy(weekEntries.data?.entries ?? [], "in"),
    expense: sumBy(weekEntries.data?.entries ?? [], "out"),
    trainingDays: new Set((weekWorkouts.data?.workouts ?? []).map((workout) => workout.date)).size,
    totalSets: (weekWorkouts.data?.workouts ?? []).reduce((total, workout) => total + workout.sets.length, 0),
    mealCount: (weekMeals.data?.meals ?? []).length,
  };
  const [todoDraft, setTodoDraft] = useState("");
  const [todoDraftTime, setTodoDraftTime] = useState("");
  const [todoDraftPriority, setTodoDraftPriority] = useState(0);
  const [editingTodoId, setEditingTodoId] = useState<string>();
  const [editTitle, setEditTitle] = useState("");
  const [editDay, setEditDay] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editPriority, setEditPriority] = useState(0);
  const [eventDraft, setEventDraft] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventEnd, setEventEnd] = useState("");
  const createTodo = useCreateScheduleTodo();
  const updateTodo = useUpdateScheduleTodo();
  const deleteTodo = useDeleteScheduleTodo();
  const createEvent = useCreateScheduleEvent();
  const deleteEvent = useDeleteScheduleEvent();
  const updateEvent = useUpdateScheduleEvent();
  const [editingEventId, setEditingEventId] = useState<string>();
  const [editEventTitle, setEditEventTitle] = useState("");
  const [editEventStart, setEditEventStart] = useState("");
  const [editEventEnd, setEditEventEnd] = useState("");
  const startEditEvent = (event: ScheduleEvent) => {
    setEditingEventId(event.id);
    setEditEventTitle(event.title);
    setEditEventStart(event.startTime);
    setEditEventEnd(event.endTime);
  };
  const saveEditEvent = (event: ScheduleEvent) => {
    const title = editEventTitle.trim();
    if (!title || !editEventStart || !editEventEnd || updateEvent.isPending) return;
    updateEvent.mutate(
      { id: event.id, title, notes: event.notes, day: event.day, startTime: editEventStart, endTime: editEventEnd },
      { onSuccess: () => setEditingEventId(undefined) },
    );
  };
  const rescheduleTodo = (todo: ScheduleTodo) =>
    updateTodo.mutate({
      id: todo.id,
      title: todo.title,
      notes: todo.notes,
      day: today,
      startTime: todo.startTime || undefined,
      endTime: todo.endTime || undefined,
      completed: todo.completed,
      priority: todo.priority,
    });
  const confirmRemove = (label: string) => window.confirm(`确定删除「${label}」吗？此操作不可撤销。`);
  const startEditTodo = (todo: ScheduleTodo) => {
    setEditingTodoId(todo.id);
    setEditTitle(todo.title);
    setEditDay(todo.day);
    setEditStart(todo.startTime);
    setEditEnd(todo.endTime);
    setEditPriority(todo.priority);
  };
  const saveEditTodo = (todo: ScheduleTodo) => {
    const title = editTitle.trim();
    if (!title || !editDay) return;
    updateTodo.mutate(
      {
        id: todo.id,
        title,
        notes: todo.notes,
        day: editDay,
        startTime: editStart.trim() || undefined,
        endTime: editEnd.trim() || undefined,
        completed: todo.completed,
        priority: editPriority,
      },
      { onSuccess: () => setEditingTodoId(undefined) },
    );
  };
  const addEvent = () => {
    const title = eventDraft.trim();
    if (!title || !eventStart || !eventEnd || createEvent.isPending) return;
    createEvent.mutate(
      { title, notes: "", day: today, startTime: eventStart, endTime: eventEnd },
      {
        onSuccess: () => {
          setEventDraft("");
          setEventStart("");
          setEventEnd("");
        },
      },
    );
  };
  const toggleTodo = (todo: ScheduleTodo) =>
    updateTodo.mutate({
      id: todo.id,
      title: todo.title,
      notes: todo.notes,
      day: todo.day,
      startTime: todo.startTime || undefined,
      endTime: todo.endTime || undefined,
      completed: !todo.completed,
      priority: todo.priority,
    });
  const addTodo = () => {
    const title = todoDraft.trim();
    if (!title || createTodo.isPending) return;
    createTodo.mutate(
      { title, notes: "", day: today, startTime: todoDraftTime.trim() || undefined, priority: todoDraftPriority },
      {
        onSuccess: () => {
          setTodoDraft("");
          setTodoDraftTime("");
          setTodoDraftPriority(0);
        },
      },
    );
  };
  const workoutsByDate = new Map<string, FitnessWorkout[]>();
  for (const workout of weekWorkouts.data?.workouts ?? []) {
    const list = workoutsByDate.get(workout.date) ?? [];
    list.push(workout);
    workoutsByDate.set(workout.date, list);
  }
  const memos = data?.pages.flatMap((page) => page.memos) || [];
  const periodMemos = memos.filter((memo) => {
    const date = memoDate(memo);
    if (!date) return false;
    return period === "today" ? dayKey(date) === todayKey : date.getTime() >= weekStart.getTime() && date.getTime() < weekEnd.getTime();
  });
  const visibleMemos = period === "week" && selectedDay ? periodMemos.filter((memo) => memoDayKey(memo) === selectedDay) : periodMemos;
  const selectedDate = weekDays.find((day) => dayKey(day) === selectedDay);
  const title = period === "today" ? "今天，值得被收藏。" : "这一周，正在发生。";
  const dateLabel = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(
    period === "today" ? new Date(`${today}T00:00:00`) : now,
  );

  return (
    <div className="sin-page">
      <div className="sin-sheet">
        <header className="sin-masthead">
          <div className="sin-masthead-top">
            <span>PERSONAL FIELD NOTES</span>
            <span>VOL. 01 / SIN</span>
          </div>
          <div className="sin-masthead-main">
            <span className="sin-wordmark">
              Sin<span className="sin-wordmark-dot">.</span>
            </span>
            <span className="sin-masthead-note">
              生活的碎片
              <br />
              也值得被认真收藏。
            </span>
          </div>
          <nav className="sin-tabs" aria-label="Sin 页面">
            <Link to={ROUTES.SIN_TODAY} aria-current={period === "today" ? "page" : undefined}>
              01 / 今日
            </Link>
            <Link to={ROUTES.SIN_WEEK} aria-current={period === "week" ? "page" : undefined}>
              02 / 本周
            </Link>
            <Link to={ROUTES.HOME}>03 / 记录</Link>
            <Link to={ROUTES.SIN_FITNESS_DAY}>04 / 健身</Link>
            <Link to={ROUTES.SIN_ACCOUNTING}>05 / 记账</Link>
            <Link to={ROUTES.SIN_ASSETS}>06 / 资产</Link>
            <Link to={ROUTES.SIN_HABITS}>07 / 习惯</Link>
            <Link to={ROUTES.SIN_REVIEW}>08 / 复盘</Link>
            <Link to={ROUTES.SIN_BOARD}>09 / 月展</Link>
            <Link to={ROUTES.SIN_YEAR}>10 / 年览</Link>
            <Link to={ROUTES.SIN_SEARCH}>11 / 搜索</Link>
          </nav>
        </header>

        <div className="sin-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> {period === "today" ? "TODAY'S PAGE" : "THE WEEKLY EDITION"}{" "}
            <span className="sin-kicker-line" /> {dateLabel}
          </div>
          <section className="sin-hero">
            <div>
              <span className="sin-label">A LITTLE SPACE FOR YOUR LIFE</span>
              <h1>{title}</h1>
              <p>笔记在这里汇合。接下来，待办和日程也会进入同一份生活记录。</p>
            </div>
            <div className="sin-hero-stamp" aria-hidden="true">
              <span>SIN</span>
              <small>
                COLLECT
                <br />
                YOUR DAYS
              </small>
            </div>
          </section>

          {period === "today" && <SinPinnedSearch />}

          <div className="sin-grid">
            <section className="sin-card sin-card-calendar">
              <div className="sin-card-heading">
                <span>01 / 时间切片</span>
                <CalendarDaysIcon size={18} />
              </div>
              <h2>
                {period === "today"
                  ? today === realToday
                    ? "今天"
                    : `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日`
                  : "本周日历"}
              </h2>
              {period === "today" ? (
                <div className="sin-date-display">
                  <strong>{String(now.getDate()).padStart(2, "0")}</strong>
                  <span>{new Intl.DateTimeFormat("zh-CN", { month: "long", weekday: "long" }).format(now)}</span>
                </div>
              ) : (
                <div className="sin-week-grid">
                  {weekDays.map((day, index) => (
                    <button
                      key={dayKey(day)}
                      type="button"
                      onClick={() => setSelectedDay(selectedDay === dayKey(day) ? undefined : dayKey(day))}
                      aria-label={`查看${day.getMonth() + 1}月${day.getDate()}日记录`}
                      aria-pressed={selectedDay === dayKey(day)}
                      className={`sin-week-day${dayKey(day) === todayKey ? " is-today" : ""}${selectedDay === dayKey(day) ? " is-selected" : ""}`}
                    >
                      <span>{["一", "二", "三", "四", "五", "六", "日"][index]}</span>
                      <strong>{day.getDate()}</strong>
                      {periodMemos.some((memo) => memoDayKey(memo) === dayKey(day)) && (
                        <i className="sin-day-note-dot" aria-hidden="true" />
                      )}
                      {(workoutsByDate.get(isoDate(day))?.length ?? 0) > 0 && <i className="sin-day-fit-dot" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              )}
              {period === "week" &&
                weekDays
                  .filter((day) => (workoutsByDate.get(isoDate(day))?.length ?? 0) > 0)
                  .map((day) => {
                    const workouts = workoutsByDate.get(isoDate(day)) ?? [];
                    return (
                      <Link key={dayKey(day)} to={`${ROUTES.SIN_FITNESS_DAY}?date=${isoDate(day)}`} className="sin-day-fit-summary">
                        <strong>
                          {day.getMonth() + 1}月{day.getDate()}日 · {workouts.length} 个动作
                        </strong>
                        <span>{workouts.map((workout) => workout.exerciseTitle).join("、")}</span>
                        <ArrowRightIcon size={14} />
                      </Link>
                    );
                  })}
              {period === "today" && (
                <div className="sin-today-training">
                  <div className="sin-card-heading">
                    <span>当日训练</span>
                    <DumbbellIcon size={18} />
                  </div>
                  {todayWorkouts.isPending ? (
                    <p>正在读取训练…</p>
                  ) : (todayWorkouts.data?.workouts?.length ?? 0) > 0 ? (
                    <div className="sin-note-list">
                      {todayWorkouts.data?.workouts.map((workout) => (
                        <Link key={workout.id} to={ROUTES.SIN_FITNESS_DAY} className="sin-note">
                          <strong>{workout.exerciseTitle}</strong>
                          <span>{workoutSummary(workout)}</span>
                          <ArrowRightIcon size={14} />
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p>今天还没有训练记录。</p>
                  )}
                  <Link className="sin-card-link" to={ROUTES.SIN_FITNESS_DAY}>
                    打开训练日记 <ArrowRightIcon size={15} />
                  </Link>
                </div>
              )}
              {period === "today" && (
                <div className="sin-today-training">
                  <div className="sin-card-heading">
                    <span>当日收支</span>
                    <WalletIcon size={18} />
                  </div>
                  {todayEntries.isPending ? (
                    <p>正在读取账目…</p>
                  ) : (todayEntries.data?.entries ?? []).length ? (
                    <p className="sin-today-money">
                      支出 <strong>−{formatCents(sumBy(todayEntries.data?.entries ?? [], "out"))}</strong>
                      {" · "}收入 <strong className="is-income">+{formatCents(sumBy(todayEntries.data?.entries ?? [], "in"))}</strong>
                      {" · "}
                      {(todayEntries.data?.entries ?? []).length} 笔
                    </p>
                  ) : (
                    <p>今天还没有记账。</p>
                  )}
                  {budgetCents > 0 && (
                    <p className={`sin-budget-warning${monthExpense > budgetCents ? " is-over" : ""}`}>
                      本月支出 {formatCents(monthExpense)} / 预算 {formatCents(budgetCents)}
                      {monthExpense > budgetCents
                        ? `，已超支 ${formatCents(monthExpense - budgetCents)}`
                        : `，还可花 ${formatCents(budgetCents - monthExpense)}`}
                    </p>
                  )}
                  <Link className="sin-card-link" to={ROUTES.SIN_ACCOUNTING}>
                    打开记账 <ArrowRightIcon size={15} />
                  </Link>
                </div>
              )}
              {period === "today" && assetValuedCount > 0 && (
                <div className="sin-today-training">
                  <div className="sin-card-heading">
                    <span>总资产</span>
                    <LandmarkIcon size={18} />
                  </div>
                  <p className="sin-today-money">
                    <strong className={assetTotal < 0 ? "" : "is-income"}>{formatCents(assetTotal)}</strong>
                    {" · "}
                    {assetValuedCount} 个账户已估值
                  </p>
                  <Link className="sin-card-link" to={ROUTES.SIN_ASSETS}>
                    资产配置 <ArrowRightIcon size={15} />
                  </Link>
                </div>
              )}
              {period === "today" && activeHabits.length > 0 && (
                <div className="sin-today-training">
                  <div className="sin-card-heading">
                    <span>
                      习惯打卡 {habitsDone}/{activeHabits.length}
                    </span>
                    <RepeatIcon size={18} />
                  </div>
                  <div className="sin-today-habits">
                    {activeHabits.map((habit) => (
                      <button
                        key={habit.id}
                        type="button"
                        className={habit.doneToday ? "sin-today-habit is-done" : "sin-today-habit"}
                        onClick={() => toggleHabit.mutate({ habitId: habit.id, date: today })}
                        aria-label={`打卡 ${habit.title}`}
                      >
                        {habit.doneToday ? <CircleCheckIcon size={14} /> : <CircleIcon size={14} />}
                        {habit.title}
                        {habit.currentStreak > 0 && <small>{habit.currentStreak}天</small>}
                      </button>
                    ))}
                  </div>
                  <Link className="sin-card-link" to={ROUTES.SIN_HABITS}>
                    习惯管理 <ArrowRightIcon size={15} />
                  </Link>
                </div>
              )}
              {period === "today" && (
                <div className="sin-today-agenda">
                  <div className="sin-card-heading">
                    <span>当日待办与日程</span>
                    {period === "today" && "Notification" in window && (
                      <button
                        type="button"
                        className={remindersOn ? "sin-reminder-btn is-on" : "sin-reminder-btn"}
                        onClick={toggleReminders}
                        title={remindersOn ? "关闭待办桌面提醒（仅本页面打开时生效）" : "开启待办桌面提醒（仅本页面打开时生效）"}
                        aria-label={remindersOn ? "关闭提醒" : "开启提醒"}
                      >
                        <BellIcon size={14} />
                        {remindersOn ? "提醒中" : "提醒"}
                      </button>
                    )}
                    <CalendarDaysIcon size={18} />
                  </div>
                  {todayTodos.isPending || todayEvents.isPending ? (
                    <p>正在读取安排…</p>
                  ) : (
                    <>
                      {filterChips}
                      <div className="sin-todo-list">
                        {visibleTodos(todayTodos.data?.todos ?? []).map((todo) =>
                          editingTodoId === todo.id ? (
                            <form
                              key={todo.id}
                              className="sin-todo-edit"
                              onSubmit={(e) => {
                                e.preventDefault();
                                saveEditTodo(todo);
                              }}
                            >
                              <input
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                aria-label="待办标题"
                                maxLength={160}
                                required
                              />
                              <input
                                type="date"
                                value={editDay}
                                onChange={(e) => setEditDay(e.target.value)}
                                aria-label="待办日期"
                                required
                              />
                              <input
                                value={editStart}
                                onChange={(e) => setEditStart(e.target.value)}
                                placeholder="开始 HH:MM"
                                aria-label="开始时间"
                                className="sin-todo-form-time"
                              />
                              <input
                                value={editEnd}
                                onChange={(e) => setEditEnd(e.target.value)}
                                placeholder="结束 HH:MM"
                                aria-label="结束时间"
                                className="sin-todo-form-time"
                              />
                              <select
                                value={editPriority}
                                onChange={(e) => setEditPriority(Number(e.target.value))}
                                aria-label="待办优先级"
                              >
                                <option value={0}>普通</option>
                                <option value={1}>重要</option>
                                <option value={2}>紧急</option>
                              </select>
                              <button type="submit" disabled={updateTodo.isPending}>
                                保存
                              </button>
                              <button type="button" onClick={() => setEditingTodoId(undefined)}>
                                取消
                              </button>
                            </form>
                          ) : (
                            <div key={todo.id} className={`sin-todo${todo.completed ? " is-done" : ""}`}>
                              <button
                                type="button"
                                className="sin-todo-check"
                                aria-label={todo.completed ? "标记未完成" : "标记完成"}
                                onClick={() => toggleTodo(todo)}
                              >
                                {todo.completed ? <CircleCheckIcon size={18} /> : <CircleIcon size={18} />}
                              </button>
                              <span className="sin-todo-time">{todoTime(todo)}</span>
                              <button
                                type="button"
                                className="sin-todo-title sin-todo-edit-open"
                                onClick={() => startEditTodo(todo)}
                                title="点击编辑"
                              >
                                {todoBadge(todo)}
                                {todo.title}
                              </button>
                              <button
                                type="button"
                                className="sin-todo-remove"
                                aria-label="删除待办"
                                onClick={() => {
                                  if (confirmRemove(todo.title)) deleteTodo.mutate(todo.id);
                                }}
                              >
                                <XIcon size={14} />
                              </button>
                            </div>
                          ),
                        )}
                        {!todayTodos.data?.todos.length && <p className="sin-todo-empty">今天还没有待办。</p>}
                      </div>
                      <div className="sin-event-list">
                        {(todayEvents.data?.events ?? []).map((event) =>
                          editingEventId === event.id ? (
                            <form
                              key={event.id}
                              className="sin-todo-edit"
                              onSubmit={(e) => {
                                e.preventDefault();
                                saveEditEvent(event);
                              }}
                            >
                              <input
                                value={editEventTitle}
                                onChange={(e) => setEditEventTitle(e.target.value)}
                                aria-label="日程标题"
                                maxLength={160}
                                required
                              />
                              <input
                                value={editEventStart}
                                onChange={(e) => setEditEventStart(e.target.value)}
                                aria-label="日程开始时间"
                                placeholder="开始 HH:MM"
                                className="sin-todo-form-time"
                                required
                              />
                              <input
                                value={editEventEnd}
                                onChange={(e) => setEditEventEnd(e.target.value)}
                                aria-label="日程结束时间"
                                placeholder="结束 HH:MM"
                                className="sin-todo-form-time"
                                required
                              />
                              <button type="submit" disabled={updateEvent.isPending}>
                                保存
                              </button>
                              <button type="button" onClick={() => setEditingEventId(undefined)}>
                                取消
                              </button>
                            </form>
                          ) : (
                            <div key={event.id} className="sin-event">
                              <span className="sin-event-time">
                                {event.startTime}–{event.endTime}
                              </span>
                              <button
                                type="button"
                                className="sin-event-title sin-todo-edit-open"
                                onClick={() => startEditEvent(event)}
                                title="点击编辑"
                              >
                                {event.title}
                              </button>
                              <button
                                type="button"
                                className="sin-todo-remove"
                                aria-label="删除日程"
                                onClick={() => {
                                  if (confirmRemove(event.title)) deleteEvent.mutate(event.id);
                                }}
                              >
                                <XIcon size={14} />
                              </button>
                            </div>
                          ),
                        )}
                        {!todayEvents.data?.events.length && <p className="sin-todo-empty">今天没有日程安排。</p>}
                      </div>
                      {overdueTodos.length > 0 && (
                        <div className="sin-overdue">
                          <div className="sin-overdue-heading">此前未完成（{overdueTodos.length}）</div>
                          {overdueTodos.map((todo) =>
                            editingTodoId === todo.id ? (
                              <form
                                key={todo.id}
                                className="sin-todo-edit"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  saveEditTodo(todo);
                                }}
                              >
                                <input
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  aria-label="待办标题"
                                  maxLength={160}
                                  required
                                />
                                <input
                                  type="date"
                                  value={editDay}
                                  onChange={(e) => setEditDay(e.target.value)}
                                  aria-label="待办日期"
                                  required
                                />
                                <input
                                  value={editStart}
                                  onChange={(e) => setEditStart(e.target.value)}
                                  placeholder="开始 HH:MM"
                                  aria-label="开始时间"
                                  className="sin-todo-form-time"
                                />
                                <input
                                  value={editEnd}
                                  onChange={(e) => setEditEnd(e.target.value)}
                                  placeholder="结束 HH:MM"
                                  aria-label="结束时间"
                                  className="sin-todo-form-time"
                                />
                                <select
                                  value={editPriority}
                                  onChange={(e) => setEditPriority(Number(e.target.value))}
                                  aria-label="待办优先级"
                                >
                                  <option value={0}>普通</option>
                                  <option value={1}>重要</option>
                                  <option value={2}>紧急</option>
                                </select>
                                <button type="submit" disabled={updateTodo.isPending}>
                                  保存
                                </button>
                                <button type="button" onClick={() => setEditingTodoId(undefined)}>
                                  取消
                                </button>
                              </form>
                            ) : (
                              <div key={todo.id} className="sin-todo sin-overdue-item">
                                <button
                                  type="button"
                                  className="sin-todo-check"
                                  aria-label={`完成逾期待办 ${todo.title}`}
                                  onClick={() => toggleTodo(todo)}
                                >
                                  <CircleIcon size={18} />
                                </button>
                                <span className="sin-overdue-day">{todo.day.slice(5).replace("-", "/")}</span>
                                <button
                                  type="button"
                                  className="sin-todo-title sin-todo-edit-open"
                                  onClick={() => startEditTodo(todo)}
                                  title="点击编辑"
                                >
                                  {todoBadge(todo)}
                                  {todo.title}
                                </button>
                                <button type="button" className="sin-overdue-move" onClick={() => rescheduleTodo(todo)}>
                                  改期今天
                                </button>
                              </div>
                            ),
                          )}
                        </div>
                      )}
                      <form
                        className="sin-todo-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          addEvent();
                        }}
                      >
                        <input
                          value={eventDraft}
                          onChange={(e) => setEventDraft(e.target.value)}
                          placeholder="添加日程…"
                          aria-label="新日程标题"
                          maxLength={160}
                        />
                        <input
                          value={eventStart}
                          onChange={(e) => setEventStart(e.target.value)}
                          placeholder="开始 HH:MM"
                          aria-label="日程开始时间"
                          className="sin-todo-form-time"
                        />
                        <input
                          value={eventEnd}
                          onChange={(e) => setEventEnd(e.target.value)}
                          placeholder="结束 HH:MM"
                          aria-label="日程结束时间"
                          className="sin-todo-form-time"
                        />
                        <button
                          type="submit"
                          disabled={!eventDraft.trim() || !eventStart || !eventEnd || createEvent.isPending}
                          aria-label="添加日程"
                        >
                          <PlusIcon size={16} />
                          日程
                        </button>
                      </form>
                      <form
                        className="sin-todo-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          addTodo();
                        }}
                      >
                        <input
                          value={todoDraft}
                          onChange={(e) => setTodoDraft(e.target.value)}
                          placeholder="添加一条待办…"
                          aria-label="新待办标题"
                          maxLength={160}
                        />
                        <input
                          value={todoDraftTime}
                          onChange={(e) => setTodoDraftTime(e.target.value)}
                          placeholder="时间 可选"
                          aria-label="新待办时间，格式 HH:MM"
                          className="sin-todo-form-time"
                        />
                        <select
                          value={todoDraftPriority}
                          onChange={(e) => setTodoDraftPriority(Number(e.target.value))}
                          aria-label="新待办优先级"
                        >
                          <option value={0}>普通</option>
                          <option value={1}>重要</option>
                          <option value={2}>紧急</option>
                        </select>
                        <button type="submit" disabled={!todoDraft.trim() || createTodo.isPending} aria-label="添加待办">
                          <PlusIcon size={16} />
                          添加
                        </button>
                      </form>
                    </>
                  )}
                </div>
              )}
              {period === "week" && (
                <div className="sin-week-summary">
                  <div className="sin-week-summary-block">
                    <strong>本周收支</strong>
                    <span>
                      支出 −{formatCents(weekStats.expense)} · 收入 +{formatCents(weekStats.income)}
                    </span>
                    <Link to={ROUTES.SIN_ACCOUNTING}>
                      记账与月报 <ArrowRightIcon size={13} />
                    </Link>
                  </div>
                  <div className="sin-week-summary-block">
                    <strong>本周健康</strong>
                    <span>
                      训练 {weekStats.trainingDays} 天 · {weekStats.totalSets} 组 · 饮食打卡 {weekStats.mealCount} 次
                    </span>
                    <Link to={ROUTES.SIN_FITNESS_DAY}>
                      训练与饮食日记 <ArrowRightIcon size={13} />
                    </Link>
                  </div>
                  <div className="sin-week-summary-block">
                    <strong>周复盘</strong>
                    <span>对比上周，看看这一周的变化</span>
                    <Link to={ROUTES.SIN_WEEK_REVIEW}>
                      打开周复盘 <ArrowRightIcon size={13} />
                    </Link>
                  </div>
                </div>
              )}
              {period === "week" && (
                <div className="sin-week-table" role="table" aria-label="本周每日一览">
                  <div className="sin-week-table-row is-header" role="row">
                    <span role="columnheader">日期</span>
                    <span role="columnheader">支出</span>
                    <span role="columnheader">收入</span>
                    <span role="columnheader">训练</span>
                    <span role="columnheader">饮食</span>
                    <span role="columnheader">待办</span>
                  </div>
                  {weekTable.map((row) => (
                    <div key={row.iso} className={`sin-week-table-row${row.iso === today ? " is-today" : ""}`} role="row">
                      <span role="cell">
                        周{row.weekday} {row.label}
                      </span>
                      <span role="cell" className="is-num">
                        {row.expense ? `−${formatCents(row.expense)}` : "—"}
                      </span>
                      <span role="cell" className="is-num is-income">
                        {row.income ? `+${formatCents(row.income)}` : "—"}
                      </span>
                      <span role="cell" className="is-num" title={row.titles || undefined}>
                        {row.sets ? `${row.groups.join("/")} ${row.sets}组` : "—"}
                      </span>
                      <span role="cell" className="is-num">
                        {row.meals ? `${row.meals} 餐` : "—"}
                      </span>
                      <span role="cell" className="is-num">
                        {row.todoTotal ? `${row.todoDone}/${row.todoTotal}` : "—"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {period === "week" && (
                <div className="sin-week-agenda">
                  {filterChips}
                  {weekTodos.isPending ? (
                    <p>正在读取本周安排…</p>
                  ) : (
                    weekDays
                      .filter((day) => {
                        if (selectedDay) return dayKey(day) === selectedDay;
                        const iso = isoDate(day);
                        return (weekTodos.data?.todos ?? []).some((todo) => todo.day === iso);
                      })
                      .map((day) => {
                        const iso = isoDate(day);
                        const dayTodos = visibleTodos((weekTodos.data?.todos ?? []).filter((todo) => todo.day === iso));
                        const done = dayTodos.filter((todo) => todo.completed).length;
                        if (!dayTodos.length) return null;
                        return (
                          <div key={iso} className="sin-week-agenda-day">
                            <strong>
                              {day.getMonth() + 1}月{day.getDate()}日 · 待办 {dayTodos.length}
                              {done > 0 ? `（已完成 ${done}）` : ""}
                            </strong>
                            <div className="sin-week-agenda-items">
                              {dayTodos.map((todo) => (
                                <span key={todo.id} className={todo.completed ? "is-done" : undefined}>
                                  <button
                                    type="button"
                                    className="sin-agenda-check"
                                    aria-label={`${todo.completed ? "标记未完成" : "标记完成"} ${todo.title}`}
                                    onClick={() => toggleTodo(todo)}
                                  >
                                    {todo.completed ? <CircleCheckIcon size={14} /> : <CircleIcon size={14} />}
                                  </button>
                                  {todoBadge(todo)}
                                  {todo.title}
                                  {todo.startTime ? `（${todoTime(todo)}）` : ""}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })
                  )}
                  {!weekTodos.isPending && !(weekTodos.data?.todos ?? []).length && <p className="sin-todo-empty">这一周还没有待办。</p>}
                </div>
              )}
            </section>

            <section className="sin-card sin-card-notes">
              <div className="sin-card-heading">
                <span>02 / 随手收藏</span>
                <BookOpenIcon size={18} />
              </div>
              <div className="sin-notes-title">
                <h2>
                  {period === "today"
                    ? "今日记录"
                    : selectedDate
                      ? `${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日记录`
                      : "本周记录"}
                </h2>
                {period === "week" && selectedDay && (
                  <button type="button" onClick={() => setSelectedDay(undefined)}>
                    查看整周
                  </button>
                )}
              </div>
              <div className="sin-quick-note">
                <div className="sin-quick-note-toolbar">
                  <SinDailyTemplateSelect content={quickNote} onInsert={quickNoteDraft.updateContent} />
                  {quickNoteDraft.restored && <span className="sin-draft-note">已恢复未保存草稿</span>}
                </div>
                <textarea
                  value={quickNote}
                  onChange={(event) => quickNoteDraft.updateContent(event.target.value)}
                  onKeyDown={(event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") saveQuickNote();
                  }}
                  placeholder="快速记一笔：此刻的想法、小事、灵感…"
                  rows={3}
                  aria-label="快速记一笔"
                />
                <div className="sin-quick-note-actions">
                  {quickNoteSaved ? (
                    <span className="sin-quick-note-saved">已存入记录 ✓</span>
                  ) : quickNote.trim() ? (
                    <span>{quickNoteDraft.syncLabel}</span>
                  ) : (
                    <span>Ctrl + Enter 保存</span>
                  )}
                  <button type="button" onClick={saveQuickNote} disabled={!quickNote.trim() || createMemo.isPending}>
                    {createMemo.isPending ? "保存中…" : "存入记录"}
                  </button>
                </div>
              </div>
              {isPending ? (
                <p>正在读取记录…</p>
              ) : isError ? (
                <p>记录暂时无法读取，请刷新重试。</p>
              ) : visibleMemos.length ? (
                <div className="sin-note-list">
                  {visibleMemos.slice(0, 5).map((memo) => (
                    <Link key={memo.name} to={`/${memo.name}`} className="sin-note">
                      <span>{memoDate(memo)?.toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" })}</span>
                      <strong>{preview(memo.content)}</strong>
                      <ArrowRightIcon size={14} />
                    </Link>
                  ))}
                </div>
              ) : (
                <p>这段时间还没有记录。点下方「{period === "week" ? "写今日记录" : "写一条记录"}」开始收藏。</p>
              )}
              {hasNextPage && (
                <button type="button" className="sin-more" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                  {isFetchingNextPage ? "加载中…" : "继续查找更早的记录"}
                </button>
              )}
              <Link className="sin-card-link" to={ROUTES.HOME}>
                打开全部记录 <ArrowRightIcon size={15} />
              </Link>
            </section>
          </div>

          <footer className="sin-footer">
            <span>KEEP THE ORDINARY CLOSE.</span>
            <button
              type="button"
              onClick={() => {
                setSelectedDay(undefined);
                openEditor();
              }}
              disabled={!canOpen}
            >
              <PenLineIcon size={16} /> {period === "week" ? "写今日记录" : "写一条记录"}
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
};

export default SinOverview;
