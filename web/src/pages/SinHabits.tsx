import { ArrowRightIcon, CheckIcon, FlameIcon, PencilIcon, PlusIcon, RepeatIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useCreateHabit, useDeleteHabit, useHabitLogs, useHabits, useToggleHabitLog, useUpdateHabit } from "@/hooks/useHabits";
import { ROUTES } from "@/router/routes";
import type { Habit } from "@/types/proto/api/habit_service_pb";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const HabitCard = ({ habit, today }: { habit: Habit; today: string }) => {
  const toggleLog = useToggleHabitLog();
  const updateHabit = useUpdateHabit();
  const deleteHabit = useDeleteHabit();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(habit.title);
  const startDay = localDate(new Date(Date.now() - 27 * 86400000));
  const logs = useHabitLogs(habit.id, startDay, today);
  const doneDays = new Set(logs.data?.dates ?? []);
  const days = Array.from({ length: 28 }, (_, index) => localDate(new Date(Date.now() - (27 - index) * 86400000)));

  return (
    <div className={`sin-habit-card${habit.archived ? " is-archived" : ""}`}>
      <div className="sin-habit-head">
        <strong>{habit.title}</strong>
        <span className="sin-habit-streak">
          <FlameIcon size={14} /> 连续 {habit.currentStreak} 天 · 近30天 {habit.doneLast30} 次
        </span>
        <button
          type="button"
          className={habit.doneToday ? "sin-habit-check is-done" : "sin-habit-check"}
          onClick={() => toggleLog.mutate({ habitId: habit.id, date: today })}
          aria-label={`${habit.doneToday ? "取消打卡" : "打卡"} ${habit.title}`}
        >
          <CheckIcon size={15} />
          {habit.doneToday ? "今日已打卡" : "今日打卡"}
        </button>
        <button
          type="button"
          aria-label={`编辑习惯 ${habit.title}`}
          onClick={() => {
            setEditing(!editing);
            setTitle(habit.title);
          }}
        >
          <PencilIcon size={14} />
        </button>
        <button
          type="button"
          aria-label={`删除习惯 ${habit.title}`}
          onClick={() => {
            if (window.confirm(`确定删除习惯「${habit.title}」及全部打卡记录吗？`)) deleteHabit.mutate(habit.id);
          }}
        >
          <Trash2Icon size={14} />
        </button>
      </div>
      {habit.notes && <p className="sin-habit-notes">{habit.notes}</p>}
      <div className="sin-habit-heatmap" aria-label={`${habit.title} 近28天打卡热图`}>
        {days.map((day) => (
          <button
            key={day}
            type="button"
            className={doneDays.has(day) ? "is-done" : ""}
            title={`${day} ${doneDays.has(day) ? "已打卡，点击取消" : "未打卡，点击补卡"}`}
            aria-label={`${day} 打卡切换`}
            onClick={() => toggleLog.mutate({ habitId: habit.id, date: day })}
          />
        ))}
      </div>
      {editing && (
        <form
          className="sin-habit-edit"
          onSubmit={(event) => {
            event.preventDefault();
            updateHabit.mutate(
              { id: habit.id, title: title.trim(), notes: habit.notes, archived: habit.archived },
              { onSuccess: () => setEditing(false) },
            );
          }}
        >
          <input value={title} onChange={(event) => setTitle(event.target.value)} aria-label="习惯名称" maxLength={80} required />
          <button type="submit">保存</button>
          <button
            type="button"
            onClick={() => {
              updateHabit.mutate(
                { id: habit.id, title: habit.title, notes: habit.notes, archived: !habit.archived },
                { onSuccess: () => setEditing(false) },
              );
            }}
          >
            {habit.archived ? "恢复" : "归档"}
          </button>
        </form>
      )}
    </div>
  );
};

const SinHabits = () => {
  const today = localDate(new Date());
  const habits = useHabits(today);
  const createHabit = useCreateHabit();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const list = habits.data?.habits ?? [];
  const active = list.filter((habit) => !habit.archived);
  const archived = list.filter((habit) => habit.archived);
  const doneToday = active.filter((habit) => habit.doneToday).length;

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
              日复一日
              <br />
              自有万钧之力。
            </span>
          </div>
          <nav className="sin-tabs" aria-label="Sin 页面">
            <Link to={ROUTES.SIN_TODAY}>01 / 今日</Link>
            <Link to={ROUTES.SIN_WEEK}>02 / 本周</Link>
            <Link to={ROUTES.HOME}>03 / 记录</Link>
            <Link to={ROUTES.SIN_FITNESS_DAY}>04 / 健身</Link>
            <Link to={ROUTES.SIN_ACCOUNTING}>05 / 记账</Link>
            <Link to={ROUTES.SIN_ASSETS}>06 / 资产</Link>
            <Link to={ROUTES.SIN_HABITS} aria-current="page">
              07 / 习惯
            </Link>
            <Link to={ROUTES.SIN_REVIEW}>08 / 复盘</Link>
            <Link to={ROUTES.SIN_BOARD}>09 / 月展</Link>
            <Link to={ROUTES.SIN_YEAR}>10 / 年览</Link>
            <Link to={ROUTES.SIN_SEARCH}>11 / 搜索</Link>
          </nav>
        </header>
        <main className="sin-workout-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> THE DAILY PRACTICE <span className="sin-kicker-line" /> N10 / 习惯打卡
          </div>
          <section className="sin-workout-hero">
            <div>
              <span className="sin-label">SMALL STEPS, EVERY DAY</span>
              <h1>
                坚持，<em>看得见。</em>
              </h1>
              <p>建立想坚持的小事，每天打卡。点击热图可以补卡或取消，连续天数自动计算。</p>
            </div>
            <div className="sin-workout-sticker" aria-hidden="true">
              <RepeatIcon size={42} />
              <span>
                DAILY
                <br />
                WINS
              </span>
            </div>
          </section>

          <section className="sin-asset-overview">
            <div className="sin-asset-total">
              <span>今日打卡进度</span>
              <strong>
                {doneToday}/{active.length}
              </strong>
              {active.length > 0 && doneToday === active.length && <small>全部完成，今天很棒</small>}
            </div>
          </section>

          {habits.isPending ? (
            <p>正在读取习惯…</p>
          ) : (
            <>
              {active.map((habit) => (
                <HabitCard key={habit.id} habit={habit} today={today} />
              ))}
              {!active.length && <p>还没有习惯，从下方创建一个，例如「喝水」「阅读 20 分钟」「早睡」。</p>}
              {archived.length > 0 && (
                <details className="sin-habit-archived">
                  <summary>已归档（{archived.length}）</summary>
                  {archived.map((habit) => (
                    <HabitCard key={habit.id} habit={habit} today={today} />
                  ))}
                </details>
              )}
            </>
          )}

          <form
            className="sin-accounting-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!title.trim()) return;
              createHabit.mutate(
                { title: title.trim(), notes: notes.trim() },
                {
                  onSuccess: () => {
                    setTitle("");
                    setNotes("");
                  },
                },
              );
            }}
          >
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="新习惯，如 阅读 20 分钟"
              aria-label="新习惯名称"
              maxLength={80}
              required
            />
            <input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="备注（可选）"
              aria-label="习惯备注"
              maxLength={500}
            />
            <button type="submit" disabled={createHabit.isPending}>
              <PlusIcon size={15} /> 新建习惯
            </button>
          </form>

          <Link className="sin-card-link" to={ROUTES.SIN_TODAY}>
            回到今日 <ArrowRightIcon size={15} />
          </Link>
        </main>
      </div>
    </div>
  );
};

export default SinHabits;
