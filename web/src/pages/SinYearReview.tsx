import { ArrowLeftIcon, ArrowRightIcon, CalendarRangeIcon, PrinterIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatCents, useAccountingEntriesBetween } from "@/hooks/useAccounting";
import { useBodyMetrics } from "@/hooks/useBody";
import { useFitnessWorkoutsBetween } from "@/hooks/useFitnessWorkouts";
import { useHabitCheckinsByDay, useHabits } from "@/hooks/useHabits";
import { useScheduleTodosBetween } from "@/hooks/useSchedule";
import { ROUTES } from "@/router/routes";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const SinYearReview = () => {
  const now = new Date();
  const today = localDate(now);
  const [year, setYear] = useState(now.getFullYear());
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;

  const entries = useAccountingEntriesBetween(start, end);
  const workouts = useFitnessWorkoutsBetween(start, end);
  const todos = useScheduleTodosBetween(start, end);
  const habits = useHabits(end);
  const habitCheckins = useHabitCheckinsByDay(
    useMemo(() => (habits.data?.habits ?? []).map((habit) => habit.id), [habits.data]),
    start,
    end,
  );
  const body = useBodyMetrics(start, end);

  const months = useMemo(() => {
    const list = Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      expense: 0,
      income: 0,
      trainingDays: new Set<string>(),
    }));
    for (const entry of entries.data?.entries ?? []) {
      const month = Number(entry.date.slice(5, 7)) - 1;
      if (entry.direction === "in") list[month].income += Number(entry.amountCents);
      else list[month].expense += Number(entry.amountCents);
    }
    for (const workout of workouts.data?.workouts ?? []) {
      list[Number(workout.date.slice(5, 7)) - 1].trainingDays.add(workout.date);
    }
    return list;
  }, [entries.data, workouts.data]);

  const training = useMemo(() => {
    const days = new Set<string>();
    let sets = 0;
    let volume = 0;
    for (const workout of workouts.data?.workouts ?? []) {
      days.add(workout.date);
      for (const set of workout.sets) {
        sets += 1;
        volume += (Number(set.weightGrams ?? 0) / 1000) * (set.reps ?? 0);
      }
    }
    return { days: days.size, sets, volume: Math.round(volume) };
  }, [workouts.data]);

  const todoStats = useMemo(() => {
    const list = todos.data?.todos ?? [];
    const done = list.filter((todo) => todo.completed).length;
    return { total: list.length, done, rate: list.length ? Math.round((done / list.length) * 100) : 0 };
  }, [todos.data]);

  const bodyStats = useMemo(() => {
    const weights = (body.data?.metrics ?? []).filter((metric) => metric.weightGrams !== undefined);
    const first = weights.length ? Number(weights[0].weightGrams) / 1000 : undefined;
    const last = weights.length ? Number(weights[weights.length - 1].weightGrams) / 1000 : undefined;
    return { first, last, delta: first !== undefined && last !== undefined ? Math.round((last - first) * 100) / 100 : undefined };
  }, [body.data]);

  const money = useMemo(() => {
    const expense = months.reduce((sum, month) => sum + month.expense, 0);
    const income = months.reduce((sum, month) => sum + month.income, 0);
    return { expense, income, net: income - expense };
  }, [months]);

  // GitHub-style heatmap: Monday-first rows, one column per week covering the year.
  const heatmap = useMemo(() => {
    const activity = new Map<string, { sets: number; habits: number }>();
    for (const workout of workouts.data?.workouts ?? []) {
      const item = activity.get(workout.date) ?? { sets: 0, habits: 0 };
      item.sets += workout.sets.length;
      activity.set(workout.date, item);
    }
    for (const [day, count] of habitCheckins) {
      const item = activity.get(day) ?? { sets: 0, habits: 0 };
      item.habits += count;
      activity.set(day, item);
    }
    const firstDay = new Date(year, 0, 1);
    const gridStart = new Date(firstDay);
    gridStart.setDate(gridStart.getDate() - ((firstDay.getDay() + 6) % 7));
    const weeks: { day: string; inYear: boolean; level: number; sets: number; habits: number }[][] = [];
    const cursor = new Date(gridStart);
    const lastDay = new Date(year, 11, 31);
    while (cursor <= lastDay || weeks.length === 0 || weeks[weeks.length - 1].length < 7) {
      const week: { day: string; inYear: boolean; level: number; sets: number; habits: number }[] = [];
      for (let d = 0; d < 7; d++) {
        const key = localDate(cursor);
        const item = activity.get(key);
        const total = (item?.sets ?? 0) + (item?.habits ?? 0);
        week.push({
          day: key,
          inYear: cursor.getFullYear() === year,
          level: total === 0 ? 0 : total <= 2 ? 1 : total <= 5 ? 2 : total <= 9 ? 3 : 4,
          sets: item?.sets ?? 0,
          habits: item?.habits ?? 0,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(week);
      if (cursor > lastDay && cursor.getDay() === 1) break;
    }
    const activeDays = [...activity.entries()].filter(([day, item]) => day.startsWith(String(year)) && item.sets + item.habits > 0).length;
    return { weeks, activeDays };
  }, [year, workouts.data, habitCheckins]);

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
              一整年的坚持
              <br />
              都有迹可循。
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
            <Link to={ROUTES.SIN_YEAR} aria-current="page">
              10 / 年览
            </Link>
            <Link to={ROUTES.SIN_SEARCH}>11 / 搜索</Link>
          </nav>
        </header>
        <main className="sin-workout-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> THE YEAR AT A GLANCE <span className="sin-kicker-line" /> N15 / 年览
          </div>
          <button type="button" className="sin-print-button" onClick={() => window.print()}>
            <PrinterIcon size={14} /> 打印 / 导出 PDF
          </button>
          <div className="sin-month-nav">
            <button type="button" onClick={() => setYear(year - 1)} aria-label="上一年">
              <ArrowLeftIcon size={16} />
            </button>
            <strong className="sin-year-label">{year} 年</strong>
            <button type="button" onClick={() => setYear(year + 1)} aria-label="下一年">
              <ArrowRightIcon size={16} />
            </button>
            <button type="button" onClick={() => setYear(now.getFullYear())} aria-label="回到今年">
              今年
            </button>
          </div>

          <div className="sin-review-grid">
            <section className="sin-review-card">
              <span>全年收支</span>
              <p className="sin-review-big">{formatCents(money.expense)}</p>
              <p>
                收入 {formatCents(money.income)} · 净额 {money.net >= 0 ? "+" : ""}
                {formatCents(money.net)}
              </p>
            </section>
            <section className="sin-review-card">
              <span>全年训练</span>
              <p className="sin-review-big">{training.days} 天</p>
              <p>
                {training.sets} 组 · 总容量 {training.volume} kg
              </p>
            </section>
            <section className="sin-review-card">
              <span>待办完成</span>
              <p className="sin-review-big">{todoStats.rate}%</p>
              <p>
                {todoStats.done}/{todoStats.total} 项
              </p>
            </section>
            <section className="sin-review-card">
              <span>身体变化</span>
              {bodyStats.delta !== undefined ? (
                <>
                  <p className="sin-review-big">
                    {bodyStats.delta >= 0 ? "+" : ""}
                    {bodyStats.delta} kg
                  </p>
                  <p>
                    {bodyStats.first} kg → {bodyStats.last} kg
                  </p>
                </>
              ) : (
                <p>今年还没有体重记录。</p>
              )}
            </section>
          </div>

          <section className="sin-review-card sin-year-heatmap-card">
            <div className="sin-card-heading">
              <span>全年活跃热力图（训练 + 习惯打卡）</span>
              <CalendarRangeIcon size={16} />
            </div>
            <p>
              共 <strong>{heatmap.activeDays}</strong> 个活跃天，颜色越深活动越多
            </p>
            <div className="sin-year-heatmap" role="img" aria-label={`${year} 年活跃热力图`}>
              {heatmap.weeks.map((week, index) => (
                <div key={index} className="sin-year-week">
                  {week.map((cell) => (
                    <span
                      key={cell.day}
                      className={`sin-year-cell lv${cell.level}${cell.inYear ? "" : " is-out"}${cell.day === today ? " is-today" : ""}`}
                      title={cell.inYear ? `${cell.day}：训练 ${cell.sets} 组 · 习惯 ${cell.habits} 次` : cell.day}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="sin-year-legend">
              <span>少</span>
              <i className="sin-year-cell lv0" />
              <i className="sin-year-cell lv1" />
              <i className="sin-year-cell lv2" />
              <i className="sin-year-cell lv3" />
              <i className="sin-year-cell lv4" />
              <span>多</span>
            </div>
          </section>

          <section className="sin-review-card">
            <div className="sin-card-heading">
              <span>逐月汇总</span>
              <CalendarRangeIcon size={16} />
            </div>
            <table className="sin-year-table">
              <thead>
                <tr>
                  <th>月份</th>
                  <th>支出</th>
                  <th>收入</th>
                  <th>净额</th>
                  <th>训练</th>
                </tr>
              </thead>
              <tbody>
                {months.map((month) => (
                  <tr key={month.month} className={year === now.getFullYear() && month.month === now.getMonth() + 1 ? "is-current" : ""}>
                    <td>
                      <Link
                        to={`${ROUTES.SIN_BOARD}?month=${year}-${String(month.month).padStart(2, "0")}`}
                        title={`查看 ${year} 年 ${month.month} 月月展板`}
                      >
                        {month.month} 月
                      </Link>
                    </td>
                    <td>{month.expense ? formatCents(month.expense) : "—"}</td>
                    <td>{month.income ? formatCents(month.income) : "—"}</td>
                    <td className={month.income - month.expense < 0 ? "is-negative" : "is-positive"}>
                      {month.expense || month.income
                        ? `${month.income - month.expense >= 0 ? "+" : ""}${formatCents(month.income - month.expense)}`
                        : "—"}
                    </td>
                    <td>{month.trainingDays.size ? `${month.trainingDays.size} 天` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <p className="sin-review-footer">
            <CalendarRangeIcon size={14} /> 月展板看细节，年览看趋势；点月份前的数字可以回到月展板逐日查看。
          </p>
        </main>
      </div>
    </div>
  );
};

export default SinYearReview;
