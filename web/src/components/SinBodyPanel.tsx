import { ActivityIcon, Trash2Icon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatSleep, useBodyMetrics, useDeleteBodyMetric, useUpsertBodyMetric } from "@/hooks/useBody";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

// SinBodyPanel records daily weight/body-fat/sleep/steps beside the workout diary.
const SinBodyPanel = ({ date }: { date: string }) => {
  const startDay = localDate(new Date(Date.now() - 89 * 86400000));
  const today = localDate(new Date());
  const metrics = useBodyMetrics(startDay, today);
  const upsert = useUpsertBodyMetric();
  const deleteMetric = useDeleteBodyMetric();
  // N19 switchable 90-day trend chart for weight / body fat / sleep / steps.
  const [metricKey, setMetricKey] = useState<"weight" | "fat" | "sleep" | "steps">("weight");

  const [weight, setWeight] = useState("");
  const [bodyFat, setBodyFat] = useState("");
  const [sleepHours, setSleepHours] = useState("");
  const [steps, setSteps] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  // Reset the form when the diary date changes so values never leak across days.
  useEffect(() => {
    setWeight("");
    setBodyFat("");
    setSleepHours("");
    setSteps("");
    setNotes("");
    setError("");
  }, [date]);

  const list = useMemo(() => (metrics.data?.metrics ?? []).slice().reverse(), [metrics.data]);
  const todayEntry = (metrics.data?.metrics ?? []).find((metric) => metric.date === date);

  const METRICS = {
    weight: { label: "体重", unit: "kg", pick: (m: any) => (m.weightGrams !== undefined ? Number(m.weightGrams) / 1000 : undefined) },
    fat: { label: "体脂", unit: "%", pick: (m: any) => (m.bodyFatX10 !== undefined ? Number(m.bodyFatX10) / 10 : undefined) },
    sleep: {
      label: "睡眠",
      unit: "小时",
      pick: (m: any) => (m.sleepMinutes !== undefined ? Math.round((m.sleepMinutes / 60) * 100) / 100 : undefined),
    },
    steps: { label: "步数", unit: "步", pick: (m: any) => m.steps },
  } as const;
  const active = METRICS[metricKey];
  const series = useMemo(() => {
    const points = (metrics.data?.metrics ?? [])
      .map((metric) => ({ metric, value: active.pick(metric) }))
      .filter((item): item is { metric: any; value: number } => item.value !== undefined);
    if (points.length < 2) return null;
    const values = points.map((item) => item.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || Math.max(1, Math.abs(max) * 0.05);
    const width = 600;
    const height = 120;
    const coords = points.map((item, index) => ({
      x: (index / (points.length - 1)) * width,
      y: height - ((item.value - min) / range) * (height - 16) - 8,
      point: item.metric,
      value: item.value,
    }));
    const path = coords.map((coord, index) => `${index === 0 ? "M" : "L"}${coord.x.toFixed(1)},${coord.y.toFixed(1)}`).join(" ");
    const first = values[0];
    const last = values[values.length - 1];
    const delta = Math.round((last - first) * 100) / 100;
    return { coords, path, first, last, delta };
  }, [metrics.data, metricKey]);

  const submit = () => {
    setError("");
    const weightNum = weight.trim() ? Number(weight) : undefined;
    const fatNum = bodyFat.trim() ? Number(bodyFat) : undefined;
    const sleepNum = sleepHours.trim() ? Number(sleepHours) : undefined;
    const stepsNum = steps.trim() ? Number(steps) : undefined;
    if ([weightNum, fatNum, sleepNum, stepsNum].some((value) => value !== undefined && !Number.isFinite(value))) {
      setError("请检查数字格式");
      return;
    }
    if (weightNum === undefined && fatNum === undefined && sleepNum === undefined && stepsNum === undefined && !notes.trim()) {
      setError("至少填写一项指标或备注");
      return;
    }
    upsert.mutate(
      {
        date,
        weightGrams: weightNum !== undefined ? Math.round(weightNum * 1000) : undefined,
        bodyFatX10: fatNum !== undefined ? Math.round(fatNum * 10) : undefined,
        sleepMinutes: sleepNum !== undefined ? Math.round(sleepNum * 60) : undefined,
        steps: stepsNum !== undefined ? Math.round(stepsNum) : undefined,
        notes: notes.trim(),
      },
      { onSuccess: () => setError("") },
    );
  };

  const loadEntry = (id: string) => {
    const entry = list.find((metric) => metric.id === id);
    if (!entry) return;
    setWeight(entry.weightGrams !== undefined ? String(Number(entry.weightGrams) / 1000) : "");
    setBodyFat(entry.bodyFatX10 !== undefined ? String(Number(entry.bodyFatX10) / 10) : "");
    setSleepHours(entry.sleepMinutes !== undefined ? String(Math.round((entry.sleepMinutes / 60) * 100) / 100) : "");
    setSteps(entry.steps !== undefined ? String(entry.steps) : "");
    setNotes(entry.notes);
  };

  return (
    <section className="sin-body-panel" aria-label="身体指标">
      <div className="sin-card-heading">
        <span>身体指标 · {date.slice(5)}</span>
        <ActivityIcon size={16} />
      </div>
      <p className="sin-body-hint">体重 / 体脂 / 睡眠 / 步数，按天记录，同日重复保存会覆盖。留空的项不记录。</p>
      <form
        className="sin-body-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <input
          value={weight}
          onChange={(event) => setWeight(event.target.value)}
          placeholder="体重 kg"
          aria-label="体重千克"
          inputMode="decimal"
        />
        <input
          value={bodyFat}
          onChange={(event) => setBodyFat(event.target.value)}
          placeholder="体脂 %"
          aria-label="体脂百分比"
          inputMode="decimal"
        />
        <input
          value={sleepHours}
          onChange={(event) => setSleepHours(event.target.value)}
          placeholder="睡眠 小时"
          aria-label="睡眠小时"
          inputMode="decimal"
        />
        <input value={steps} onChange={(event) => setSteps(event.target.value)} placeholder="步数" aria-label="步数" inputMode="numeric" />
        <input
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="备注（可选）"
          aria-label="指标备注"
          maxLength={500}
        />
        <button type="submit" disabled={upsert.isPending}>
          {todayEntry ? "覆盖保存" : "保存指标"}
        </button>
      </form>
      {error && <p className="sin-accounting-error">{error}</p>}

      <div className="sin-body-weight">
        <div className="sin-card-heading">
          <span>近 90 天趋势</span>
          <div className="sin-body-metric-tabs" role="tablist" aria-label="趋势指标">
            {(Object.keys(METRICS) as (keyof typeof METRICS)[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={metricKey === key}
                className={metricKey === key ? "is-active" : ""}
                onClick={() => setMetricKey(key)}
              >
                {METRICS[key].label}
              </button>
            ))}
          </div>
        </div>
        {series ? (
          <>
            <div className="sin-body-trend-meta">
              <span>
                {series.first} → {series.last} {active.unit}
              </span>
              <span className={series.delta > 0 ? "is-up" : series.delta < 0 ? "is-down" : ""}>
                {series.delta > 0 ? "+" : ""}
                {series.delta} {active.unit}
              </span>
            </div>
            <svg viewBox="0 0 600 120" className="sin-networth-svg" role="img" aria-label={`${active.label}折线图`}>
              <path d={series.path} fill="none" stroke="#a93629" strokeWidth="2.5" />
              {series.coords.map((coord) => (
                <circle key={coord.point.id} cx={coord.x} cy={coord.y} r="3" fill="#a93629">
                  <title>{`${coord.point.date}：${coord.value} ${active.unit}`}</title>
                </circle>
              ))}
            </svg>
          </>
        ) : (
          <p className="sin-body-hint">该指标至少两条记录后显示趋势图。</p>
        )}
      </div>

      {list.length > 0 && (
        <div className="sin-body-history">
          {list.slice(0, 7).map((metric) => (
            <div key={metric.id} className="sin-body-row">
              <button type="button" className="sin-body-load" onClick={() => loadEntry(metric.id)} title="载入到表单编辑">
                {metric.date.slice(5)}
              </button>
              <span>
                {metric.weightGrams !== undefined && `${Number(metric.weightGrams) / 1000}kg `}
                {metric.bodyFatX10 !== undefined && `${Number(metric.bodyFatX10) / 10}% `}
                {metric.sleepMinutes !== undefined && `${formatSleep(metric.sleepMinutes)} `}
                {metric.steps !== undefined && `${metric.steps}步 `}
                {metric.notes}
              </span>
              <button
                type="button"
                aria-label="删除指标"
                onClick={() => {
                  if (window.confirm(`确定删除 ${metric.date} 的指标吗？`)) deleteMetric.mutate(metric.id);
                }}
              >
                <Trash2Icon size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default SinBodyPanel;
