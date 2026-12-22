import { useQueryClient } from "@tanstack/react-query";
import {
  ActivityIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  BookOpenIcon,
  ClipboardListIcon,
  DumbbellIcon,
  LandmarkIcon,
  PrinterIcon,
  RepeatIcon,
  WalletIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import SinServerBackups from "@/components/SinServerBackups";
import { formatCents, useAccountingEntriesBetween } from "@/hooks/useAccounting";
import { useAllAssetSnapshots, useAssetAccounts } from "@/hooks/useAssets";
import { useBodyMetrics } from "@/hooks/useBody";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useFitnessWorkoutsBetween } from "@/hooks/useFitnessWorkouts";
import { useHabitLogs, useHabits } from "@/hooks/useHabits";
import { useScheduleTodosBetween } from "@/hooks/useSchedule";
import { useSinPreference } from "@/hooks/useSinPreferences";
import { ROUTES } from "@/router/routes";
import { exportSinBackup } from "@/sinBackup";
import { buildRestoreConfirmMessage, previewSinBackupText, previewSinFullBackupZip } from "@/sinBackupPreview";
import { restoreSinFullBackup } from "@/sinFullBackupRestore";
import { describeRestoreResult, restoreSinBackup } from "@/sinRestore";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const monthRange = (month: string) => {
  const [year, mon] = month.split("-").map(Number);
  const start = `${year}-${String(mon).padStart(2, "0")}-01`;
  const end = localDate(new Date(year, mon, 0));
  return { start, end };
};

const HabitMonthStat = ({ habitId, start, end }: { habitId: string; start: string; end: string }) => {
  const logs = useHabitLogs(habitId, start, end);
  const days = Number(end.slice(8, 10));
  const count = logs.data?.dates.length ?? 0;
  return (
    <span>
      {count}/{days} 天 · {days ? Math.round((count / days) * 100) : 0}%
    </span>
  );
};

// N25 month-over-month delta text; positive is rendered with an explicit sign.
const deltaText = (value: number) => `较上月 ${value > 0 ? "+" : ""}${value}`;
const moneyDelta = (value: number, format: (cents: number) => string) =>
  `较上月 ${value > 0 ? "+" : value < 0 ? "−" : ""}${format(Math.abs(value))}`;

const SinReview = () => {
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const { start, end } = monthRange(month);
  const shiftMonth = (delta: number) => {
    const [year, mon] = month.split("-").map(Number);
    const next = new Date(year, mon - 1 + delta, 1);
    setMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`);
  };

  const entries = useAccountingEntriesBetween(start, end);
  // N25 previous-month comparison queries.
  const prevMonth = useMemo(() => {
    const [year, mon] = month.split("-").map(Number);
    const date = new Date(year, mon - 2, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }, [month]);
  const prev = monthRange(prevMonth);
  const prevEntries = useAccountingEntriesBetween(prev.start, prev.end);
  const prevWorkouts = useFitnessWorkoutsBetween(prev.start, prev.end);
  const prevTodos = useScheduleTodosBetween(prev.start, prev.end);
  const prevStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const entry of prevEntries.data?.entries ?? []) {
      if (entry.direction === "in") income += Number(entry.amountCents);
      else expense += Number(entry.amountCents);
    }
    const days = new Set((prevWorkouts.data?.workouts ?? []).map((workout) => workout.date));
    const done = (prevTodos.data?.todos ?? []).filter((todo) => todo.completed).length;
    return { income, expense, trainingDays: days.size, todoDone: done };
  }, [prevEntries.data, prevWorkouts.data, prevTodos.data]);
  // N16 monthly note syncs across devices; legacy local values migrate once.
  const notePreference = useSinPreference(`review-note-${month}`, `sin-review-note-${month}`);
  const [note, setNote] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);
  const [backupPending, setBackupPending] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const [backupProgress, setBackupProgress] = useState("");
  const [restorePending, setRestorePending] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState("");
  const [restoreProgress, setRestoreProgress] = useState("");
  const restoreInput = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const runRestore = async (file: File) => {
    if (restorePending) return;
    const isZip = /\.zip$/i.test(file.name) || file.type === "application/zip";
    let payload: unknown;
    let zipBytes: Uint8Array | undefined;
    if (isZip) {
      zipBytes = new Uint8Array(await file.arrayBuffer());
    } else {
      try {
        payload = JSON.parse(await file.text());
      } catch {
        setRestoreMessage("文件不是有效的 JSON。");
        return;
      }
    }
    // Previewing is best-effort: malformed files still fall through to the restore flow,
    // which reports the detailed validation error.
    let previewText = "";
    try {
      previewText = zipBytes ? await previewSinFullBackupZip(zipBytes) : previewSinBackupText(payload);
    } catch {
      previewText = "";
    }
    if (!window.confirm(buildRestoreConfirmMessage(previewText))) {
      // Reset the input so picking the same file again still triggers a change event.
      if (restoreInput.current) restoreInput.current.value = "";
      return;
    }
    setRestorePending(true);
    setRestoreMessage("");
    setRestoreProgress("");
    try {
      const result = zipBytes
        ? await restoreSinFullBackup(zipBytes, user?.name ?? "", setRestoreProgress)
        : { result: await restoreSinBackup(payload, user?.name ?? "", { onProgress: setRestoreProgress }) };
      setRestoreMessage(`导入完成：${describeRestoreResult(result.result, "attachments" in result ? result.attachments : undefined)}`);
      await queryClient.invalidateQueries();
    } catch (error) {
      setRestoreMessage(`导入失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setRestorePending(false);
      setRestoreProgress("");
      if (restoreInput.current) restoreInput.current.value = "";
    }
  };
  const runBackup = async () => {
    if (backupPending) return;
    setBackupPending(true);
    setBackupMessage("");
    setBackupProgress("");
    try {
      const { filename, counts } = await exportSinBackup(user?.name ?? "", setBackupProgress);
      const summary = Object.entries(counts)
        .map(([label, count]) => `${label} ${count}`)
        .join(" · ");
      setBackupMessage(`已导出 ${filename}（${summary}）`);
    } catch {
      setBackupMessage("导出失败，请稍后重试。");
    } finally {
      setBackupPending(false);
      setBackupProgress("");
    }
  };
  useEffect(() => {
    setNote(notePreference.value ?? "");
    setNoteSaved(false);
  }, [notePreference.value, month]);
  const noteTimer = useRef<number>(0);
  const updateNote = (value: string) => {
    setNote(value);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => {
      notePreference.setValue(value);
      setNoteSaved(true);
    }, 600);
  };
  const workouts = useFitnessWorkoutsBetween(start, end);
  const todos = useScheduleTodosBetween(start, end);
  const body = useBodyMetrics(start, end);
  const accounts = useAssetAccounts();
  const habits = useHabits(end);
  const assetSnapshots = useAllAssetSnapshots((accounts.data?.accounts ?? []).map((account) => account.id));

  const money = useMemo(() => {
    let income = 0;
    let expense = 0;
    const byCategory = new Map<string, number>();
    for (const entry of entries.data?.entries ?? []) {
      const cents = Number(entry.amountCents);
      if (entry.direction === "in") income += cents;
      else {
        expense += cents;
        byCategory.set(entry.categoryTitle, (byCategory.get(entry.categoryTitle) ?? 0) + cents);
      }
    }
    const top = [...byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { income, expense, top, count: (entries.data?.entries ?? []).length };
  }, [entries.data]);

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
    const list = body.data?.metrics ?? [];
    const weights = list.filter((metric) => metric.weightGrams !== undefined);
    const sleeps = list.filter((metric) => metric.sleepMinutes !== undefined);
    const first = weights.length ? Number(weights[0].weightGrams) / 1000 : undefined;
    const last = weights.length ? Number(weights[weights.length - 1].weightGrams) / 1000 : undefined;
    const avgSleep = sleeps.length
      ? Math.round(sleeps.reduce((sum, metric) => sum + (metric.sleepMinutes ?? 0), 0) / sleeps.length)
      : undefined;
    return { first, last, delta: first !== undefined && last !== undefined ? Math.round((last - first) * 100) / 100 : undefined, avgSleep };
  }, [body.data]);

  const assetStats = useMemo(() => {
    const worthAt = (day: string) => {
      let total = 0;
      let valued = 0;
      for (const query of assetSnapshots) {
        const snapshots = (query.data?.snapshots ?? []).filter((snapshot) => snapshot.date <= day);
        if (!snapshots.length) continue;
        const latest = snapshots.reduce((a, b) => (a.date > b.date || (a.date === b.date && a.id > b.id) ? a : b));
        total += Number(latest.amountCents);
        valued += 1;
      }
      return valued ? total : undefined;
    };
    const startWorth = worthAt(start);
    const endWorth = worthAt(end);
    return { startWorth, endWorth, delta: startWorth !== undefined && endWorth !== undefined ? endWorth - startWorth : undefined };
  }, [assetSnapshots, start, end]);

  const habitList = (habits.data?.habits ?? []).filter((habit) => !habit.archived);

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
              每月回望一次
              <br />
              看清自己的轨迹。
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
            <Link to={ROUTES.SIN_REVIEW} aria-current="page">
              08 / 复盘
            </Link>
            <Link to={ROUTES.SIN_BOARD}>09 / 月展</Link>
            <Link to={ROUTES.SIN_YEAR}>10 / 年览</Link>
            <Link to={ROUTES.SIN_SEARCH}>11 / 搜索</Link>
          </nav>
        </header>
        <main className="sin-workout-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> THE MONTHLY REVIEW <span className="sin-kicker-line" /> N10 / 月度复盘
          </div>
          <button type="button" className="sin-print-button" onClick={() => window.print()}>
            <PrinterIcon size={14} /> 打印 / 导出 PDF
          </button>
          <div className="sin-month-nav">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label="上一月">
              <ArrowLeftIcon size={16} />
            </button>
            <input
              type="month"
              value={month}
              onChange={(event) => event.target.value && setMonth(event.target.value)}
              aria-label="复盘月份"
            />
            <button type="button" onClick={() => shiftMonth(1)} aria-label="下一月">
              <ArrowRightIcon size={16} />
            </button>
          </div>
          <p className="sin-review-range">
            {start} 至 {end} · 各模块数据自动汇总
          </p>

          <div className="sin-review-grid">
            <section className="sin-review-card">
              <div className="sin-card-heading">
                <span>收支</span>
                <WalletIcon size={16} />
              </div>
              <p className="sin-review-big">{formatCents(money.income - money.expense)}</p>
              <p>
                结余（收入 {formatCents(money.income)} − 支出 {formatCents(money.expense)}）
              </p>
              <p>
                {money.count} 笔账目
                {money.top.length ? ` · 支出前三：${money.top.map(([title, cents]) => `${title} ${formatCents(cents)}`).join("、")}` : ""}
              </p>
              <p className="sin-review-delta">
                支出{moneyDelta(money.expense - prevStats.expense, formatCents)} · 收入
                {moneyDelta(money.income - prevStats.income, formatCents)}
              </p>
              <Link className="sin-card-link" to={ROUTES.SIN_ACCOUNTING}>
                记账明细 <ArrowRightIcon size={14} />
              </Link>
            </section>

            <section className="sin-review-card">
              <div className="sin-card-heading">
                <span>训练</span>
                <DumbbellIcon size={16} />
              </div>
              <p className="sin-review-big">{training.days} 天</p>
              <p>
                本月训练打卡 · 共 {training.sets} 组 · 总容量 {training.volume} kg
              </p>
              <p className="sin-review-delta">训练天数{deltaText(training.days - prevStats.trainingDays)} 天</p>
              <Link className="sin-card-link" to={ROUTES.SIN_FITNESS_DAY}>
                训练日记 <ArrowRightIcon size={14} />
              </Link>
            </section>

            <section className="sin-review-card">
              <div className="sin-card-heading">
                <span>待办</span>
                <ClipboardListIcon size={16} />
              </div>
              <p className="sin-review-big">{todoStats.rate}%</p>
              <p>
                完成率 · {todoStats.done}/{todoStats.total} 项已完成
              </p>
              <p className="sin-review-delta">完成{deltaText(todoStats.done - prevStats.todoDone)} 项</p>
              <Link className="sin-card-link" to={ROUTES.SIN_WEEK}>
                本周安排 <ArrowRightIcon size={14} />
              </Link>
            </section>

            <section className="sin-review-card">
              <div className="sin-card-heading">
                <span>身体</span>
                <ActivityIcon size={16} />
              </div>
              {bodyStats.first !== undefined ? (
                <>
                  <p className="sin-review-big">
                    {bodyStats.last} kg
                    {bodyStats.delta !== undefined && bodyStats.delta !== 0 && (
                      <small className={bodyStats.delta > 0 ? "is-up" : "is-down"}>
                        {bodyStats.delta > 0 ? "+" : ""}
                        {bodyStats.delta}
                      </small>
                    )}
                  </p>
                  <p>
                    期初 {bodyStats.first} kg → 期末 {bodyStats.last} kg
                    {bodyStats.avgSleep !== undefined
                      ? ` · 平均睡眠 ${Math.floor(bodyStats.avgSleep / 60)}h${bodyStats.avgSleep % 60 ? `${bodyStats.avgSleep % 60}m` : ""}`
                      : ""}
                  </p>
                </>
              ) : (
                <p>本月还没有体重记录，去健身页的身体指标区记一条。</p>
              )}
              <Link className="sin-card-link" to={ROUTES.SIN_FITNESS_DAY}>
                身体指标 <ArrowRightIcon size={14} />
              </Link>
            </section>

            <section className="sin-review-card">
              <div className="sin-card-heading">
                <span>净资产</span>
                <LandmarkIcon size={16} />
              </div>
              {assetStats.endWorth !== undefined ? (
                <>
                  <p className="sin-review-big">{formatCents(assetStats.endWorth)}</p>
                  <p>
                    月末估值{assetStats.startWorth !== undefined ? ` · 月初 ${formatCents(assetStats.startWorth)}` : " · 月初无估值"}
                    {assetStats.delta !== undefined && ` · 变化 ${assetStats.delta >= 0 ? "+" : ""}${formatCents(assetStats.delta)}`}
                  </p>
                </>
              ) : (
                <p>本月还没有资产估值，去资产页记一次。</p>
              )}
              <Link className="sin-card-link" to={ROUTES.SIN_ASSETS}>
                资产配置 <ArrowRightIcon size={14} />
              </Link>
            </section>

            <section className="sin-review-card">
              <div className="sin-card-heading">
                <span>习惯</span>
                <RepeatIcon size={16} />
              </div>
              {habitList.length ? (
                <div className="sin-review-habits">
                  {habitList.map((habit) => (
                    <div key={habit.id} className="sin-review-habit-row">
                      <span>{habit.title}</span>
                      <HabitMonthStat habitId={habit.id} start={start} end={end} />
                      <small>连续 {habit.currentStreak} 天</small>
                    </div>
                  ))}
                </div>
              ) : (
                <p>还没有习惯，去习惯页创建一个。</p>
              )}
              <Link className="sin-card-link" to={ROUTES.SIN_HABITS}>
                习惯打卡 <ArrowRightIcon size={14} />
              </Link>
            </section>
          </div>

          <section className="sin-review-card sin-review-note-card">
            <div className="sin-card-heading">
              <span>本月寄语</span>
              <BookOpenIcon size={16} />
            </div>
            <textarea
              value={note}
              onChange={(event) => updateNote(event.target.value)}
              placeholder="写下这个月的收获、遗憾与下个月想坚持的一件小事…"
              aria-label="本月寄语"
            />
            <div className="sin-review-note-meta">
              <span>跨设备同步，随月份自动归档</span>
              {noteSaved && <span className="saved">已保存 ✓</span>}
            </div>
          </section>

          <section className="sin-review-card sin-review-note-card">
            <div className="sin-card-heading">
              <span>数据备份</span>
              <LandmarkIcon size={16} />
            </div>
            <p>导出记录、记账、训练、饮食、待办、日程、习惯、身体指标、资产和偏好设置等结构化数据与 Memo 文本；附件文件本体请另行备份。</p>
            <button type="button" className="sin-backup-button" onClick={runBackup} disabled={backupPending}>
              {backupPending ? "正在导出…" : "导出全部数据（JSON）"}
            </button>
            {backupPending && backupProgress && <p className="sin-board-hint">正在导出：{backupProgress}</p>}
            {backupMessage && <p className="sin-backup-message">{backupMessage}</p>}
            <SinServerBackups />
            <button
              type="button"
              className="sin-backup-button is-restore"
              onClick={() => restoreInput.current?.click()}
              disabled={restorePending}
            >
              {restorePending ? "正在导入…" : "导入备份恢复数据"}
            </button>
            <input
              ref={restoreInput}
              type="file"
              accept="application/json,.json,application/zip,.zip"
              style={{ display: "none" }}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) runRestore(file);
              }}
            />
            <p className="sin-board-hint">
              支持 JSON 备份、完整备份包与附件备份包（ZIP）。只新增缺失数据，已存在的记录自动跳过，可重复导入。
            </p>
            {restorePending && restoreProgress && <p className="sin-board-hint">正在导入：{restoreProgress}</p>}
            {restoreMessage && <p className="sin-backup-message">{restoreMessage}</p>}
          </section>

          <p className="sin-review-footer">
            <BookOpenIcon size={14} /> 复盘建议：看看哪张卡最让你意外，下个月只改一件事。
          </p>
          <Link className="sin-card-link" to={ROUTES.SIN_WEEK_REVIEW}>
            查看周复盘 <ArrowRightIcon size={15} />
          </Link>
        </main>
      </div>
    </div>
  );
};

export default SinReview;
