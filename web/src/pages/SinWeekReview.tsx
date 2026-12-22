import { ArrowLeftIcon, ArrowRightIcon, CalendarRangeIcon, ChevronLeftIcon, ChevronRightIcon, PrinterIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAccountingEntriesBetween } from "@/hooks/useAccounting";
import { useFitnessWorkoutsBetween } from "@/hooks/useFitnessWorkouts";
import { useHabitCheckinsByDay, useHabits } from "@/hooks/useHabits";
import { useScheduleTodosBetween } from "@/hooks/useSchedule";
import { ROUTES } from "@/router/routes";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const addDays = (day: string, delta: number) => {
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + delta);
  return localDate(date);
};
const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;

type Summary = {
  expense: number;
  income: number;
  days: number;
  sets: number;
  volume: number;
  done: number;
  total: number;
  checkins: number;
};

const SinWeekReview = () => {
  const [offset, setOffset] = useState(0);
  const today = localDate(new Date());
  const thisMonday = addDays(today, -((new Date().getDay() + 6) % 7));
  const weekStart = addDays(thisMonday, offset * 7);
  const weekEnd = addDays(weekStart, 6);
  const prevStart = addDays(weekStart, -7);
  const rangeStart = prevStart;
  const rangeEnd = offset === 0 ? today : weekEnd;
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

  const entries = useAccountingEntriesBetween(rangeStart, rangeEnd);
  const workouts = useFitnessWorkoutsBetween(rangeStart, rangeEnd);
  const todos = useScheduleTodosBetween(rangeStart, rangeEnd);
  const habits = useHabits(today);
  const habitIds = (habits.data?.habits ?? []).map((habit) => habit.id);
  const checkins = useHabitCheckinsByDay(habitIds, rangeStart, rangeEnd);

  const summarize = (start: string, end: string): Summary => {
    const entryList = (entries.data?.entries ?? []).filter((entry) => entry.date >= start && entry.date <= end);
    const workoutList = (workouts.data?.workouts ?? []).filter((workout) => workout.date >= start && workout.date <= end);
    const todoList = (todos.data?.todos ?? []).filter((todo) => todo.day >= start && todo.day <= end);
    let expense = 0;
    let income = 0;
    for (const entry of entryList) {
      if (entry.direction === "in") income += Number(entry.amountCents);
      else expense += Number(entry.amountCents);
    }
    let sets = 0;
    let volume = 0;
    for (const workout of workoutList) {
      sets += workout.sets.length;
      for (const set of workout.sets) volume += (Number(set.weightGrams) / 1000) * (set.reps ?? 0);
    }
    let checkinCount = 0;
    for (const [date, count] of checkins) {
      if (date >= start && date <= end) checkinCount += count;
    }
    return {
      expense,
      income,
      days: new Set(workoutList.map((workout) => workout.date)).size,
      sets,
      volume: Math.round(volume),
      done: todoList.filter((todo) => todo.completed).length,
      total: todoList.length,
      checkins: checkinCount,
    };
  };

  const current = useMemo(() => summarize(weekStart, rangeEnd), [entries.data, workouts.data, todos.data, checkins, weekStart, rangeEnd]);
  const previous = useMemo(
    () => summarize(prevStart, addDays(prevStart, 6)),
    [entries.data, workouts.data, todos.data, checkins, prevStart],
  );

  const delta = (value: number, prev: number, format: (v: number) => string) => {
    const diff = value - prev;
    if (diff === 0) return "与上周持平";
    return `较上周 ${diff > 0 ? "+" : ""}${format(diff)}`;
  };

  const cards = [
    {
      title: "本周支出",
      value: money(current.expense),
      sub: `收入 ${money(current.income)} · ${delta(current.expense, previous.expense, (v) => money(Math.abs(v)))}`,
    },
    {
      title: "训练",
      value: `${current.days} 天 · ${current.sets} 组`,
      sub: `容量 ${current.volume}kg · 较上周 ${current.sets - previous.sets >= 0 ? "+" : ""}${current.sets - previous.sets} 组`,
    },
    {
      title: "习惯打卡",
      value: `${current.checkins} 次`,
      sub: `${habitIds.length} 个习惯 · ${delta(current.checkins, previous.checkins, (v) => `${Math.abs(v)} 次`)}`,
    },
    {
      title: "待办完成",
      value: `${current.done}/${current.total}`,
      sub: `上周 ${previous.done}/${previous.total}`,
    },
  ];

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
              一周一会，
              <br />
              温故而知新。
            </span>
          </div>
          <nav className="sin-tabs" aria-label="Sin 页面">
            <Link to={ROUTES.SIN_TODAY}>01 / 今日</Link>
            <Link to={ROUTES.SIN_WEEK}>02 / 本周</Link>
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
        <main className="sin-workout-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> WEEK IN REVIEW <span className="sin-kicker-line" /> N20 / 周复盘
          </div>
          <button type="button" className="sin-print-button" onClick={() => window.print()}>
            <PrinterIcon size={14} /> 打印 / 导出 PDF
          </button>
          <div className="sin-board-toolbar">
            <button type="button" onClick={() => setOffset(offset - 1)} aria-label="上一周">
              <ChevronLeftIcon size={16} /> 上一周
            </button>
            <h1>
              {weekStart.slice(5)} ~ {weekEnd.slice(5)}
              {offset === 0 ? "（本周）" : ""}
            </h1>
            <button type="button" onClick={() => setOffset(offset + 1)} disabled={offset >= 0} aria-label="下一周">
              下一周 <ChevronRightIcon size={16} />
            </button>
          </div>
          {offset !== 0 && (
            <button type="button" className="sin-backup-button" onClick={() => setOffset(0)}>
              回到本周
            </button>
          )}
          <div className="sin-review-grid">
            {cards.map((card) => (
              <section key={card.title} className="sin-review-card">
                <div className="sin-card-heading">
                  <span>{card.title}</span>
                  <CalendarRangeIcon size={15} />
                </div>
                <strong className="sin-review-number">{card.value}</strong>
                <p>{card.sub}</p>
              </section>
            ))}
          </div>
          <section className="sin-review-card">
            <div className="sin-card-heading">
              <span>每日明细</span>
              <span>支出 / 训练 / 打卡 / 待办</span>
            </div>
            <div className="sin-weekreview-table" role="table" aria-label="本周每日明细">
              {days.map((day) => {
                const summary = summarize(day, day);
                return (
                  <div key={day} className={`sin-weekreview-row${day === today ? " is-today" : ""}`} role="row">
                    <strong>
                      <Link to={`${ROUTES.SIN_TODAY}?date=${day}`} title={`${day} 当日详情`}>
                        {day.slice(5)}
                      </Link>
                    </strong>
                    <span>{summary.expense ? money(summary.expense) : "—"}</span>
                    <span>{summary.sets ? `${summary.sets} 组` : "—"}</span>
                    <span>{summary.checkins ? `${summary.checkins} 次` : "—"}</span>
                    <span>{summary.total ? `${summary.done}/${summary.total}` : "—"}</span>
                  </div>
                );
              })}
            </div>
          </section>
          <div className="sin-body-links">
            <Link className="sin-card-link" to={ROUTES.SIN_WEEK}>
              <ArrowLeftIcon size={15} /> 本周安排
            </Link>
            <Link className="sin-card-link" to={ROUTES.SIN_REVIEW}>
              月度复盘 <ArrowRightIcon size={15} />
            </Link>
          </div>
        </main>
      </div>
    </div>
  );
};

export default SinWeekReview;
