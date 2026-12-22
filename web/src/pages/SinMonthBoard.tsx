import { ArrowLeftIcon, ArrowRightIcon, CalendarRangeIcon, CheckIcon, DumbbellIcon, RepeatIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAccountingEntriesBetween } from "@/hooks/useAccounting";
import { useFitnessWorkoutsBetween } from "@/hooks/useFitnessWorkouts";
import { useHabitCheckinsByDay, useHabits } from "@/hooks/useHabits";
import { useScheduleTodosBetween } from "@/hooks/useSchedule";
import { ROUTES } from "@/router/routes";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const compactCents = (cents: number) => {
  const yuan = cents / 100;
  if (Math.abs(yuan) >= 10000) return `${(yuan / 10000).toFixed(1)}w`;
  return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(2);
};

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

const SinMonthBoard = () => {
  const now = new Date();
  const today = localDate(now);
  const [searchParams] = useSearchParams();
  const monthParam = searchParams.get("month");
  const [month, setMonth] = useState(
    monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)
      ? monthParam
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
  );
  const [year, mon] = month.split("-").map(Number);
  const monthStart = `${month}-01`;
  const monthEnd = localDate(new Date(year, mon, 0));
  const shiftMonth = (delta: number) => {
    const next = new Date(year, mon - 1 + delta, 1);
    setMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`);
  };

  const entries = useAccountingEntriesBetween(monthStart, monthEnd);
  const workouts = useFitnessWorkoutsBetween(monthStart, monthEnd);
  const todos = useScheduleTodosBetween(monthStart, monthEnd);
  const habits = useHabits(monthEnd);
  const habitCheckins = useHabitCheckinsByDay(
    useMemo(() => (habits.data?.habits ?? []).map((habit) => habit.id), [habits.data]),
    monthStart,
    monthEnd,
  );

  const byDay = useMemo(() => {
    const map = new Map<string, { expense: number; income: number; sets: number; volume: number; todosDone: number; todosTotal: number }>();
    const bucket = (day: string) => {
      if (!map.has(day)) map.set(day, { expense: 0, income: 0, sets: 0, volume: 0, todosDone: 0, todosTotal: 0 });
      return map.get(day)!;
    };
    for (const entry of entries.data?.entries ?? []) {
      const item = bucket(entry.date);
      if (entry.direction === "in") item.income += Number(entry.amountCents);
      else item.expense += Number(entry.amountCents);
    }
    for (const workout of workouts.data?.workouts ?? []) {
      const item = bucket(workout.date);
      for (const set of workout.sets) {
        item.sets += 1;
        item.volume += (Number(set.weightGrams ?? 0) / 1000) * (set.reps ?? 0);
      }
    }
    for (const todo of todos.data?.todos ?? []) {
      const item = bucket(todo.day);
      item.todosTotal += 1;
      if (todo.completed) item.todosDone += 1;
    }
    return map;
  }, [entries.data, workouts.data, todos.data]);

  // Monday-first grid covering the whole month.
  const cells = useMemo(() => {
    const first = new Date(year, mon - 1, 1);
    const leading = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, mon, 0).getDate();
    const result: { day: string; dateNum: number; inMonth: boolean }[] = [];
    for (let i = leading; i > 0; i--) {
      const date = new Date(year, mon - 1, 1 - i);
      result.push({ day: localDate(date), dateNum: date.getDate(), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      result.push({ day: `${month}-${String(d).padStart(2, "0")}`, dateNum: d, inMonth: true });
    }
    let trailing = 1;
    while (result.length % 7 !== 0) {
      const date = new Date(year, mon, trailing++);
      result.push({ day: localDate(date), dateNum: date.getDate(), inMonth: false });
    }
    return result;
  }, [year, mon, month]);

  const monthTotals = useMemo(() => {
    let expense = 0;
    let income = 0;
    let trainingDays = 0;
    let todosDone = 0;
    let todosTotal = 0;
    for (const [day, item] of byDay) {
      if (!day.startsWith(month)) continue;
      expense += item.expense;
      income += item.income;
      if (item.sets > 0) trainingDays += 1;
      todosDone += item.todosDone;
      todosTotal += item.todosTotal;
    }
    let habitDays = 0;
    for (const [day, count] of habitCheckins) {
      if (day.startsWith(month) && count > 0) habitDays += 1;
    }
    return { expense, income, trainingDays, todosDone, todosTotal, habitDays };
  }, [byDay, month, habitCheckins]);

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
              一个月的日子
              <br />
              摊开来看。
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
            <Link to={ROUTES.SIN_BOARD} aria-current="page">
              09 / 月展
            </Link>
            <Link to={ROUTES.SIN_YEAR}>10 / 年览</Link>
            <Link to={ROUTES.SIN_SEARCH}>11 / 搜索</Link>
          </nav>
        </header>
        <main className="sin-workout-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> THE MONTH BOARD <span className="sin-kicker-line" /> N11 / 月展板
          </div>
          <div className="sin-month-nav">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label="上一月">
              <ArrowLeftIcon size={16} />
            </button>
            <input
              type="month"
              value={month}
              onChange={(event) => event.target.value && setMonth(event.target.value)}
              aria-label="展板月份"
            />
            <button type="button" onClick={() => shiftMonth(1)} aria-label="下一月">
              <ArrowRightIcon size={16} />
            </button>
            <button type="button" onClick={() => setMonth(today.slice(0, 7))} aria-label="回到本月">
              本月
            </button>
          </div>
          <p className="sin-review-range">
            支出 {compactCents(monthTotals.expense)} · 收入 {compactCents(monthTotals.income)} · 训练 {monthTotals.trainingDays} 天 · 待办{" "}
            {monthTotals.todosDone}/{monthTotals.todosTotal} · 习惯 {monthTotals.habitDays} 天
            <span className="sin-board-hint">点日期看当日详情，点金额看当日账目</span>
          </p>

          <div className="sin-board-weekdays">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="sin-board-grid" aria-label="月历展板">
            {cells.map((cell) => {
              const item = byDay.get(cell.day);
              return (
                <div key={cell.day} className={`sin-board-cell${cell.inMonth ? "" : " is-out"}${cell.day === today ? " is-today" : ""}`}>
                  <Link className="sin-board-date" to={`${ROUTES.SIN_TODAY}?date=${cell.day}`} title={`${cell.day} 当日详情`}>
                    {cell.dateNum}
                  </Link>
                  {item?.expense ? (
                    <Link className="sin-board-expense" to={`${ROUTES.SIN_ACCOUNTING}?date=${cell.day}`} title={`${cell.day} 支出账目`}>
                      -{compactCents(item.expense)}
                    </Link>
                  ) : null}
                  {item?.income ? (
                    <Link className="sin-board-income" to={`${ROUTES.SIN_ACCOUNTING}?date=${cell.day}`} title={`${cell.day} 收入账目`}>
                      +{compactCents(item.income)}
                    </Link>
                  ) : null}
                  {item?.sets ? (
                    <Link
                      className="sin-board-training"
                      to={`${ROUTES.SIN_FITNESS_DAY}?date=${cell.day}`}
                      title={`${cell.day} 训练 ${item.sets} 组`}
                    >
                      <DumbbellIcon size={10} />
                      {item.sets}组
                    </Link>
                  ) : null}
                  {item?.todosTotal ? (
                    <span className="sin-board-todos" title={`${cell.day} 待办完成 ${item.todosDone}/${item.todosTotal}`}>
                      <CheckIcon size={10} />
                      {item.todosDone}/{item.todosTotal}
                    </span>
                  ) : null}
                  {habitCheckins.get(cell.day) ? (
                    <Link
                      className="sin-board-habits"
                      to={ROUTES.SIN_HABITS}
                      title={`${cell.day} 习惯打卡 ${habitCheckins.get(cell.day)} 次`}
                    >
                      <RepeatIcon size={10} />
                      {habitCheckins.get(cell.day)}
                    </Link>
                  ) : null}
                </div>
              );
            })}
          </div>

          <p className="sin-review-footer">
            <CalendarRangeIcon size={14} /> 每格依次为支出、收入、训练组数、待办完成/总数、习惯打卡次数；空格表示当天没有记录。
          </p>
        </main>
      </div>
    </div>
  );
};

export default SinMonthBoard;
