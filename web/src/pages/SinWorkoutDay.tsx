import { Code, ConnectError } from "@connectrpc/connect";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalendarDaysIcon,
  CheckIcon,
  DumbbellIcon,
  PencilIcon,
  Trash2Icon,
  TrophyIcon,
  UtensilsIcon,
  XIcon,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SinBodyPanel from "@/components/SinBodyPanel";
import { useFitnessCatalog } from "@/hooks/useFitnessCatalog";
import {
  MEAL_TYPES,
  mealTypeLabel,
  useCreateFitnessMeal,
  useDeleteFitnessMeal,
  useFitnessMeals,
  useUpdateFitnessMeal,
} from "@/hooks/useFitnessMeals";
import {
  type FitnessWorkoutInput,
  useFitnessWorkoutActions,
  useFitnessWorkouts,
  useFitnessWorkoutsBetween,
} from "@/hooks/useFitnessWorkouts";
import { ROUTES } from "@/router/routes";
import type { FitnessMeal, FitnessWorkout } from "@/types/proto/api/fitness_service_pb";

type SetDraft = { weightKg: string; reps: string };
const emptySet = (): SetDraft => ({ weightKg: "", reps: "" });
const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const isDate = (value: string | null): value is string => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return localDate(new Date(year, month - 1, day)) === value;
};
const dateObject = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};
const workoutError = (error: unknown) => {
  if (error instanceof ConnectError) {
    if (error.code === Code.NotFound) return "动作或训练记录找不到了，请刷新后重试。";
    if (error.code === Code.InvalidArgument) return "日期、组数或训练数据有误，请检查后重试。";
  }
  return "保存失败，请稍后重试。";
};

const SinWorkoutDay = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const today = localDate(new Date());
  const date = isDate(searchParams.get("date")) ? (searchParams.get("date") as string) : today;
  const catalog = useFitnessCatalog();
  const workouts = useFitnessWorkouts(date);
  const { createWorkout, updateWorkout, deleteWorkout } = useFitnessWorkoutActions();
  const [groupId, setGroupId] = useState("");
  const [exerciseId, setExerciseId] = useState("");
  const [setCount, setSetCount] = useState("1");
  const [sets, setSets] = useState<SetDraft[]>([emptySet()]);
  const [editingId, setEditingId] = useState<string>();
  const [deletingId, setDeletingId] = useState<string>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const groups = catalog.data?.groups ?? [];
  const selectedGroup = groups.find((group) => group.id === groupId);
  // Last-90-day history powers the "last time" reference for the chosen exercise.
  const historyStart = localDate(new Date(dateObject(date).getTime() - 90 * 86400000));
  const historyEnd = localDate(new Date(dateObject(date).getTime() - 86400000));
  const history = useFitnessWorkoutsBetween(historyStart, historyEnd);
  const lastSame = useMemo(() => {
    if (!exerciseId) return undefined;
    return (history.data?.workouts ?? [])
      .filter((workout) => workout.exerciseId === exerciseId)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
  }, [history.data, exerciseId]);
  const dayTotals = useMemo(() => {
    let setTotal = 0;
    let volume = 0;
    for (const workout of workouts.data?.workouts ?? []) {
      for (const set of workout.sets) {
        setTotal += 1;
        volume += (Number(set.weightGrams ?? 0) / 1000) * (set.reps ?? 0);
      }
    }
    return { setTotal, volume: Math.round(volume * 10) / 10 };
  }, [workouts.data]);
  // N14 copy the most recent training day (within 90 days) onto the selected date.
  const lastTrainingDay = useMemo(() => {
    const days = [...new Set((history.data?.workouts ?? []).map((workout) => workout.date))].sort();
    return days[days.length - 1];
  }, [history.data]);
  const [copyPending, setCopyPending] = useState(false);
  const copyLastTraining = async () => {
    if (!lastTrainingDay || copyPending) {
      if (!lastTrainingDay) setError("近 90 天没有可复制的训练记录。");
      return;
    }
    const source = (history.data?.workouts ?? []).filter((workout) => workout.date === lastTrainingDay);
    if (!window.confirm(`把 ${lastTrainingDay} 的 ${source.length} 个动作复制到 ${date}？`)) return;
    setCopyPending(true);
    setError("");
    try {
      for (const workout of source) {
        await createWorkout.mutateAsync({
          date,
          exerciseId: workout.exerciseId,
          sets: workout.sets.map((set) => ({ number: set.number, weightGrams: set.weightGrams ?? BigInt(0), reps: set.reps })),
        });
      }
      setMessage(`已复制 ${lastTrainingDay} 的 ${source.length} 个动作。`);
    } catch (copyError) {
      setError(workoutError(copyError));
    } finally {
      setCopyPending(false);
    }
  };
  // 30-day volume trend includes the selected day itself plus history before it.
  const trend = useMemo(() => {
    const days = Array.from({ length: 30 }, (_, index) => {
      const day = localDate(new Date(dateObject(date).getTime() - (29 - index) * 86400000));
      return { day, volume: 0, sets: 0 };
    });
    const byDay = new Map(days.map((item) => [item.day, item]));
    const accumulate = (list: FitnessWorkout[] | undefined) => {
      for (const workout of list ?? []) {
        const bucket = byDay.get(workout.date);
        if (!bucket) continue;
        for (const set of workout.sets) {
          bucket.sets += 1;
          bucket.volume += (Number(set.weightGrams ?? 0) / 1000) * (set.reps ?? 0);
        }
      }
    };
    accumulate(history.data?.workouts);
    accumulate(workouts.data?.workouts);
    const max = Math.max(...days.map((item) => item.volume), 1);
    const activeDays = days.filter((item) => item.sets > 0).length;
    const totalSets = days.reduce((sum, item) => sum + item.sets, 0);
    const totalVolume = Math.round(days.reduce((sum, item) => sum + item.volume, 0));
    return { days, max, activeDays, totalSets, totalVolume };
  }, [history.data, workouts.data, date]);
  // N24 personal records: best set per exercise over the visible 90-day window plus the selected day.
  const personalRecords = useMemo(() => {
    const best = new Map<string, { title: string; weightKg: number; reps: number; date: string }>();
    const all = [...(history.data?.workouts ?? []), ...(workouts.data?.workouts ?? [])];
    for (const workout of all) {
      for (const set of workout.sets) {
        const weightKg = Number(set.weightGrams ?? 0) / 1000;
        const reps = set.reps ?? 0;
        if (weightKg <= 0 && reps <= 0) continue;
        const previous = best.get(workout.exerciseTitle);
        const better = !previous || weightKg > previous.weightKg || (weightKg === previous.weightKg && reps > previous.reps);
        if (better) best.set(workout.exerciseTitle, { title: workout.exerciseTitle, weightKg, reps, date: workout.date });
      }
    }
    return [...best.values()].sort((a, b) => b.weightKg * b.reps - a.weightKg * a.reps).slice(0, 5);
  }, [history.data, workouts.data]);
  const dateLabel = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(
    dateObject(date),
  );

  const resetForm = () => {
    setEditingId(undefined);
    setGroupId("");
    setExerciseId("");
    setSetCount("1");
    setSets([emptySet()]);
    setError("");
  };
  const chooseDate = (nextDate: string) => {
    if (!isDate(nextDate)) return;
    setSearchParams(nextDate === today ? {} : { date: nextDate });
    resetForm();
    setMessage("");
    setDeletingId(undefined);
  };
  const changeSetCount = (value: string) => {
    setSetCount(value);
    const count = Number(value);
    if (Number.isInteger(count) && count >= 1 && count <= 30) {
      setSets((previous) => Array.from({ length: count }, (_, index) => previous[index] ?? emptySet()));
    }
  };
  const changeSet = (index: number, field: keyof SetDraft, value: string) => {
    setSets((previous) => previous.map((set, position) => (position === index ? { ...set, [field]: value } : set)));
  };
  const startEdit = (workout: FitnessWorkout) => {
    const group = groups.find((item) => item.exercises.some((exercise) => exercise.id === workout.exerciseId));
    setGroupId(group?.id ?? "");
    setExerciseId(workout.exerciseId);
    setSetCount(String(workout.sets.length));
    setSets(workout.sets.map((set) => ({ weightKg: String(Number(set.weightGrams ?? 0n) / 1000), reps: set.reps?.toString() ?? "" })));
    setEditingId(workout.id);
    setError("");
    setMessage("");
    document.getElementById("sin-workout-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const buildInput = (): FitnessWorkoutInput | undefined => {
    if (!exerciseId) {
      setError("请先选择动作。没有动作时，可到动作清单添加。");
      return;
    }
    const count = Number(setCount);
    if (!Number.isInteger(count) || count < 1 || count > 30 || sets.length !== count) {
      setError("组数请填写 1 至 30 的整数。");
      return;
    }
    const parsedSets: FitnessWorkoutInput["sets"] = [];
    for (const [index, set] of sets.entries()) {
      const weight = set.weightKg.trim();
      if (!/^\d+(?:\.\d{1,3})?$/.test(weight) || Number(weight) > 1000) {
        setError(`第 ${index + 1} 组请填写 0 至 1000 kg 的重量，最多三位小数；自重填 0。`);
        return;
      }
      const reps = set.reps.trim();
      if (reps && (!/^\d+$/.test(reps) || Number(reps) < 1 || Number(reps) > 10000)) {
        setError(`第 ${index + 1} 组次数请填正整数，或留空。`);
        return;
      }
      parsedSets.push({ number: index + 1, weightGrams: BigInt(Math.round(Number(weight) * 1000)), reps: reps ? Number(reps) : undefined });
    }
    return { date, exerciseId, sets: parsedSets };
  };
  const saveWorkout = async (event: FormEvent) => {
    event.preventDefault();
    const input = buildInput();
    if (!input) return;
    try {
      if (editingId) await updateWorkout.mutateAsync({ ...input, id: editingId });
      else await createWorkout.mutateAsync(input);
      setMessage(editingId ? "训练记录已更新。" : "训练记录已保存。");
      resetForm();
    } catch (cause) {
      setError(workoutError(cause));
    }
  };
  const confirmDelete = async (id: string) => {
    try {
      await deleteWorkout.mutateAsync(id);
      if (editingId === id) resetForm();
      setDeletingId(undefined);
      setMessage("训练记录已删除。");
    } catch (cause) {
      setError(workoutError(cause));
    }
  };
  const isSaving = createWorkout.isPending || updateWorkout.isPending;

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
              把每一组
              <br />
              留在今天。
            </span>
          </div>
          <nav className="sin-tabs" aria-label="Sin 页面">
            <Link to={ROUTES.SIN_TODAY}>01 / 今日</Link>
            <Link to={ROUTES.SIN_WEEK}>02 / 本周</Link>
            <Link to={ROUTES.HOME}>03 / 记录</Link>
            <Link to={ROUTES.SIN_FITNESS_DAY} aria-current="page">
              04 / 健身
            </Link>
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
            <span className="sin-red-dot" /> THE TRAINING LOG <span className="sin-kicker-line" /> F02 / 每日健身
          </div>
          <section className="sin-workout-hero">
            <div>
              <span className="sin-label">ONE DAY / ONE REP AT A TIME</span>
              <h1>
                今天，<em>练了什么？</em>
              </h1>
              <p>选好日期和动作，逐组记下重量。次数可以留空，自重动作填 0 kg。</p>
            </div>
            <div className="sin-workout-sticker" aria-hidden="true">
              <DumbbellIcon size={42} />
              <span>
                STRONG
                <br />
                DAYS
              </span>
            </div>
          </section>
          <nav className="sin-workout-subnav" aria-label="健身页面">
            <Link to={ROUTES.SIN_FITNESS_DAY} aria-current="page">
              训练日记
            </Link>
            <Link to={ROUTES.SIN_FITNESS}>
              动作清单 <ArrowRightIcon size={15} />
            </Link>
          </nav>
          <section className="sin-workout-datebar" aria-label="训练日期">
            <div>
              <CalendarDaysIcon size={19} />
              <strong>{dateLabel}</strong>
              <small>{date === today ? "今天" : "补记 / 回看"}</small>
            </div>
            <div className="sin-workout-date-controls">
              <button
                type="button"
                aria-label="前一天"
                onClick={() => {
                  const day = dateObject(date);
                  day.setDate(day.getDate() - 1);
                  chooseDate(localDate(day));
                }}
              >
                <ArrowLeftIcon size={17} />
              </button>
              <input type="date" aria-label="选择训练日期" value={date} onChange={(event) => chooseDate(event.target.value)} />
              <button
                type="button"
                aria-label="后一天"
                onClick={() => {
                  const day = dateObject(date);
                  day.setDate(day.getDate() + 1);
                  chooseDate(localDate(day));
                }}
              >
                <ArrowRightIcon size={17} />
              </button>
              {date !== today && (
                <button type="button" className="sin-workout-today" onClick={() => chooseDate(today)}>
                  回到今天
                </button>
              )}
              <button
                type="button"
                className="sin-workout-today"
                onClick={copyLastTraining}
                disabled={copyPending}
                title={lastTrainingDay ? `复制 ${lastTrainingDay} 的训练到当天` : "近 90 天暂无历史训练"}
              >
                {copyPending ? "复制中…" : "复制上次训练"}
              </button>
            </div>
          </section>

          <div className="sin-workout-layout">
            <section className="sin-workout-form-card" id="sin-workout-form">
              <div className="sin-workout-section-top">
                <span>01 / WRITE IT DOWN</span>
                <span>{editingId ? "修改记录" : "添加动作记录"}</span>
              </div>
              <h2>{editingId ? "调整这一组记录。" : "开始记一组。"}</h2>
              {catalog.isError && (
                <p role="alert" className="sin-fitness-error">
                  动作清单加载失败，请刷新页面。
                </p>
              )}
              <form onSubmit={saveWorkout}>
                <div className="sin-workout-fields">
                  <label>
                    动作分组
                    <select
                      aria-label="动作分组"
                      value={groupId}
                      onChange={(event) => {
                        setGroupId(event.target.value);
                        setExerciseId("");
                      }}
                    >
                      <option value="">选择分组</option>
                      {groups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    训练动作
                    <select
                      aria-label="训练动作"
                      value={exerciseId}
                      onChange={(event) => setExerciseId(event.target.value)}
                      disabled={!groupId}
                    >
                      <option value="">选择动作</option>
                      {selectedGroup?.exercises.map((exercise) => (
                        <option key={exercise.id} value={exercise.id}>
                          {exercise.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    组数
                    <input
                      type="number"
                      aria-label="组数"
                      min="1"
                      max="30"
                      step="1"
                      value={setCount}
                      onChange={(event) => changeSetCount(event.target.value)}
                    />
                  </label>
                </div>
                {exerciseId && lastSame && (
                  <p className="sin-workout-last">
                    上次 {lastSame.date}：
                    {lastSame.sets.map((set) => `${Number(set.weightGrams ?? 0) / 1000}kg${set.reps ? `×${set.reps}` : ""}`).join(" / ")}
                  </p>
                )}
                {exerciseId && !lastSame && !history.isPending && (
                  <p className="sin-workout-last">近 90 天没有这个动作的记录，这是第一次。</p>
                )}
                {groupId && selectedGroup?.exercises.length === 0 && (
                  <p className="sin-workout-hint">
                    {" "}
                    这个分组还没有动作。<Link to={ROUTES.SIN_FITNESS}>去添加动作</Link>
                  </p>
                )}
                <div className="sin-workout-set-list">
                  <div className="sin-workout-set-head">
                    <span>训练组</span>
                    <span>
                      重量 / kg <b>必填</b>
                    </span>
                    <span>
                      次数 <b>可空</b>
                    </span>
                  </div>
                  {sets.map((set, index) => (
                    <div className="sin-workout-set-row" key={index}>
                      <strong>{String(index + 1).padStart(2, "0")}</strong>
                      <input
                        type="number"
                        aria-label={`第 ${index + 1} 组重量 kg`}
                        min="0"
                        max="1000"
                        step="0.001"
                        placeholder="如 40；自重填 0"
                        value={set.weightKg}
                        onChange={(event) => changeSet(index, "weightKg", event.target.value)}
                      />
                      <input
                        type="number"
                        aria-label={`第 ${index + 1} 组次数`}
                        min="1"
                        step="1"
                        placeholder="可不填"
                        value={set.reps}
                        onChange={(event) => changeSet(index, "reps", event.target.value)}
                      />
                    </div>
                  ))}
                </div>
                {error && (
                  <p className="sin-fitness-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="sin-workout-form-actions">
                  <button type="submit" disabled={isSaving || catalog.isPending}>
                    {isSaving ? "正在保存…" : editingId ? "保存修改" : "保存训练"} <CheckIcon size={17} />
                  </button>
                  {editingId && (
                    <button type="button" onClick={resetForm}>
                      取消编辑 <XIcon size={16} />
                    </button>
                  )}
                </div>
              </form>
            </section>
            <section className="sin-workout-records" aria-label="当天训练记录">
              <div className="sin-workout-section-top">
                <span>02 / THE DAY'S WORK</span>
                <span>{workouts.data?.workouts.length ?? 0} 个动作</span>
              </div>
              <h2>这一天的训练。</h2>
              {dayTotals.setTotal > 0 && (
                <p className="sin-workout-totals">
                  共 {dayTotals.setTotal} 组 · 总容量 {dayTotals.volume} kg
                </p>
              )}
              {message && (
                <p className="sin-workout-success" role="status">
                  {message}
                </p>
              )}
              {workouts.isPending && <p className="sin-workout-hint">正在读取训练记录…</p>}
              {workouts.isError && (
                <p className="sin-fitness-error" role="alert">
                  读取失败。
                  <button type="button" onClick={() => workouts.refetch()}>
                    重试
                  </button>
                </p>
              )}
              {workouts.data?.workouts.length === 0 && (
                <div className="sin-workout-empty">
                  <DumbbellIcon size={29} />
                  <strong>这一天还没有训练记录。</strong>
                  <span>从左边选择动作，记下第一组。</span>
                </div>
              )}
              <div className="sin-workout-record-list">
                {workouts.data?.workouts.map((workout, index) => (
                  <article className="sin-workout-record" key={workout.id}>
                    <div className="sin-workout-record-head">
                      <span>
                        {String(index + 1).padStart(2, "0")} / {workout.groupTitle}
                      </span>
                      <strong>{workout.exerciseTitle}</strong>
                    </div>
                    <div className="sin-workout-record-sets">
                      {workout.sets.map((set) => (
                        <div key={set.number}>
                          <span>第 {set.number} 组</span>
                          <strong>{Number(set.weightGrams ?? 0n) / 1000} kg</strong>
                          <small>{set.reps === undefined ? "次数未记" : `${set.reps} 次`}</small>
                        </div>
                      ))}
                    </div>
                    <div className="sin-workout-record-actions">
                      {deletingId === workout.id ? (
                        <>
                          <span>确定删除这条记录？</span>
                          <button type="button" onClick={() => setDeletingId(undefined)}>
                            取消
                          </button>
                          <button type="button" onClick={() => confirmDelete(workout.id)} disabled={deleteWorkout.isPending}>
                            确认删除
                          </button>
                        </>
                      ) : (
                        <>
                          <button type="button" onClick={() => startEdit(workout)}>
                            <PencilIcon size={15} /> 编辑
                          </button>
                          <button type="button" onClick={() => setDeletingId(workout.id)}>
                            <Trash2Icon size={15} /> 删除
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </div>
          {trend.days.some((item) => item.sets > 0) && (
            <section className="sin-fitness-trend" aria-label="近30天训练趋势">
              <div className="sin-card-heading">
                <span>近 30 天训练容量（kg）</span>
                <DumbbellIcon size={16} />
              </div>
              <p className="sin-fitness-streak">
                打卡 <strong>{trend.activeDays}</strong> 天 · 共 <strong>{trend.totalSets}</strong> 组 · 总容量{" "}
                <strong>{trend.totalVolume}</strong> kg
                {trend.activeDays >= 12 ? " · 保持得很稳" : trend.activeDays > 0 ? " · 继续积累" : ""}
              </p>
              <div className="sin-daily-trend-chart">
                {trend.days.map((item) => (
                  <div
                    key={item.day}
                    className={`sin-daily-trend-col${item.day === date ? " is-selected" : ""}`}
                    title={`${item.day}：${Math.round(item.volume)} kg · ${item.sets} 组`}
                    role="button"
                    tabIndex={0}
                    onClick={() => chooseDate(item.day)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") chooseDate(item.day);
                    }}
                    aria-label={`${item.day} 容量 ${Math.round(item.volume)} kg`}
                  >
                    <i style={{ height: `${Math.round((item.volume / trend.max) * 100)}%` }} />
                    <span>{Number(item.day.slice(8, 10))}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
          {personalRecords.length > 0 && (
            <section className="sin-fitness-trend" aria-label="个人纪录">
              <div className="sin-card-heading">
                <span>个人纪录 · 各动作最佳组</span>
                <TrophyIcon size={16} />
              </div>
              <div className="sin-pr-list">
                {personalRecords.map((record) => (
                  <div key={record.title} className={`sin-pr-row${record.date === date ? " is-record" : ""}`}>
                    <strong>{record.title}</strong>
                    <span>
                      {record.weightKg > 0 ? `${record.weightKg}kg` : "自重"}×{record.reps} 次
                    </span>
                    <span className="sin-pr-date">
                      {record.date.slice(5)}
                      {record.date === date ? " · 当日最佳" : ""}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
          <p className="sin-fitness-footnote">SIN / PRIVATE COLLECTION · 历史记录保留录入时的动作名称</p>
          <SinBodyPanel date={date} />
          <SinMealPanel date={date} />
        </main>
      </div>
    </div>
  );
};

const SinMealPanel = ({ date }: { date: string }) => {
  const meals = useFitnessMeals(date);
  const createMeal = useCreateFitnessMeal();
  const updateMeal = useUpdateFitnessMeal();
  const deleteMeal = useDeleteFitnessMeal();
  const totalKcal = (meals.data?.meals ?? []).reduce((sum, meal) => sum + (meal.kcal ?? 0), 0);
  const mealKcal = MEAL_TYPES.map((type) => ({
    type,
    kcal: (meals.data?.meals ?? []).filter((meal) => meal.mealType === type.value).reduce((sum, meal) => sum + (meal.kcal ?? 0), 0),
  })).filter((item) => item.kcal > 0);
  const [mealType, setMealType] = useState("breakfast");
  const [title, setTitle] = useState("");
  const [kcal, setKcal] = useState("");
  const [notes, setNotes] = useState("");
  const [editingMealId, setEditingMealId] = useState<string>();
  const [mealError, setMealError] = useState("");

  const resetMealForm = () => {
    setEditingMealId(undefined);
    setTitle("");
    setKcal("");
    setNotes("");
    setMealError("");
  };

  const submitMeal = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    let kcalValue: number | undefined;
    if (kcal.trim()) {
      const parsed = Number(kcal.trim());
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 20000) {
        setMealError("热量需为 0–20000 的整数千卡，可留空。");
        return;
      }
      kcalValue = parsed;
    }
    setMealError("");
    const input = { date, mealType, title: title.trim(), kcal: kcalValue, notes: notes.trim() };
    if (editingMealId) {
      updateMeal.mutate({ ...input, id: editingMealId }, { onSuccess: resetMealForm });
    } else {
      createMeal.mutate(input, { onSuccess: resetMealForm });
    }
  };

  const startEditMeal = (meal: FitnessMeal) => {
    setEditingMealId(meal.id);
    setMealType(meal.mealType);
    setTitle(meal.title);
    setKcal(meal.kcal === undefined ? "" : String(meal.kcal));
    setNotes(meal.notes);
  };

  return (
    <section className="sin-meal-panel" aria-label="当日饮食">
      <div className="sin-card-heading">
        <span>当日饮食</span>
        <UtensilsIcon size={18} />
      </div>
      <p className="sin-meal-hint">饮食与训练记在同一本日记里。热量可留空。</p>
      {meals.isPending ? (
        <p>正在读取饮食…</p>
      ) : (
        <div className="sin-meal-list">
          {(meals.data?.meals ?? []).map((meal) => (
            <div key={meal.id} className="sin-meal-item">
              <span className="sin-meal-type">{mealTypeLabel(meal.mealType)}</span>
              <strong>{meal.title}</strong>
              <span className="sin-meal-meta">
                {[meal.kcal !== undefined ? `${meal.kcal} kcal` : "", meal.notes].filter(Boolean).join(" · ")}
              </span>
              <button type="button" onClick={() => startEditMeal(meal)} aria-label="编辑饮食">
                <PencilIcon size={14} />
              </button>
              <button
                type="button"
                aria-label="删除饮食"
                onClick={() => {
                  if (window.confirm(`确定删除这条${mealTypeLabel(meal.mealType)}记录「${meal.title}」吗？`)) deleteMeal.mutate(meal.id);
                }}
              >
                <Trash2Icon size={14} />
              </button>
            </div>
          ))}
          {!(meals.data?.meals ?? []).length && <p className="sin-todo-empty">这一天还没有饮食记录。</p>}
        </div>
      )}
      {totalKcal > 0 && (
        <p className="sin-meal-total">
          当日热量合计约 {totalKcal} kcal（未填热量的不计入）
          {mealKcal.length > 1 && ` · ${mealKcal.map((item) => `${item.type.label} ${item.kcal}`).join(" / ")}`}
        </p>
      )}
      <form className="sin-meal-form" onSubmit={submitMeal}>
        <select value={mealType} onChange={(event) => setMealType(event.target.value)} aria-label="餐次">
          {MEAL_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="吃了什么…"
          aria-label="食物名称"
          maxLength={160}
          required
        />
        <input
          value={kcal}
          onChange={(event) => setKcal(event.target.value)}
          placeholder="kcal 可选"
          aria-label="热量千卡"
          className="sin-meal-kcal"
          inputMode="numeric"
        />
        <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="备注 可选" aria-label="饮食备注" />
        <button type="submit" disabled={createMeal.isPending || updateMeal.isPending || !title.trim()}>
          {editingMealId ? "保存" : "记录"}
        </button>
        {editingMealId && (
          <button type="button" onClick={resetMealForm}>
            取消
          </button>
        )}
      </form>
      {mealError && <p className="sin-accounting-error">{mealError}</p>}
    </section>
  );
};

export default SinWorkoutDay;
