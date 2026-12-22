import { ArrowRightIcon, LandmarkIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatCents } from "@/hooks/useAccounting";
import {
  ASSET_KINDS,
  assetKindLabel,
  parseSignedAmount,
  useAllAssetSnapshots,
  useAssetAccounts,
  useAssetSnapshots,
  useCreateAssetAccount,
  useDeleteAssetAccount,
  useDeleteAssetSnapshot,
  useUpdateAssetAccount,
  useUpsertAssetSnapshot,
} from "@/hooks/useAssets";
import { ROUTES } from "@/router/routes";
import type { AssetAccount } from "@/types/proto/api/asset_service_pb";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

// NetWorthChart replays each account's latest snapshot on or before each day.
const NetWorthChart = ({ accounts }: { accounts: AssetAccount[] }) => {
  const ids = accounts.map((account) => account.id);
  const queries = useAllAssetSnapshots(ids);
  const series = useMemo(() => {
    const perAccount = new Map<string, { date: string; cents: number }[]>();
    queries.forEach((query, index) => {
      if (!ids[index]) return;
      const snapshots = (query.data?.snapshots ?? [])
        .map((snapshot) => ({ date: snapshot.date, cents: Number(snapshot.amountCents) }))
        .sort((a, b) => a.date.localeCompare(b.date));
      perAccount.set(ids[index], snapshots);
    });
    const points: { day: string; cents: number }[] = [];
    for (let i = 89; i >= 0; i--) {
      const day = localDate(new Date(Date.now() - i * 86400000));
      let total = 0;
      let valued = 0;
      for (const snapshots of perAccount.values()) {
        let latest: { date: string; cents: number } | undefined;
        for (const snapshot of snapshots) {
          if (snapshot.date <= day) latest = snapshot;
          else break;
        }
        if (latest) {
          total += latest.cents;
          valued += 1;
        }
      }
      if (valued > 0) points.push({ day, cents: total });
    }
    return points;
  }, [queries, ids]);

  if (series.length < 2) return null;
  const values = series.map((point) => point.cents);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const width = 600;
  const height = 150;
  const coords = series.map((point, index) => {
    const x = (index / (series.length - 1)) * width;
    const y = height - ((point.cents - min) / range) * (height - 20) - 10;
    return { x, y, point };
  });
  const path = coords.map((coord, index) => `${index === 0 ? "M" : "L"}${coord.x.toFixed(1)},${coord.y.toFixed(1)}`).join(" ");
  const first = series[0];
  const last = series[series.length - 1];
  const delta = last.cents - first.cents;

  return (
    <section className="sin-networth" aria-label="净资产走势">
      <div className="sin-card-heading">
        <span>近 90 天净资产走势</span>
        <span className="sin-networth-range">
          {first.day.slice(5)} → {last.day.slice(5)}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="sin-networth-svg" role="img" aria-label="净资产折线图">
        <path d={path} fill="none" stroke="#2f6b3a" strokeWidth="2.5" />
        {coords.map((coord) => (
          <circle key={coord.point.day} cx={coord.x} cy={coord.y} r="3" fill="#2f6b3a">
            <title>{`${coord.point.day}：${formatCents(coord.point.cents)}`}</title>
          </circle>
        ))}
      </svg>
      <p className="sin-networth-note">
        期初 {formatCents(first.cents)} → 最新 {formatCents(last.cents)}，变化
        <strong className={delta < 0 ? "is-negative" : ""}>
          {delta >= 0 ? "+" : ""}
          {formatCents(delta)}
        </strong>
        （按各账户当日或之前最近估值合成）
      </p>
    </section>
  );
};

const SinAssets = () => {
  const today = localDate(new Date());
  const accounts = useAssetAccounts();
  const list = accounts.data?.accounts ?? [];

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("bank");
  const [notes, setNotes] = useState("");
  const [editingId, setEditingId] = useState<string>();
  const [snapAccountId, setSnapAccountId] = useState("");
  const [snapDate, setSnapDate] = useState(today);
  const [snapAmount, setSnapAmount] = useState("");
  const [historyAccountId, setHistoryAccountId] = useState("");
  const [formError, setFormError] = useState("");

  const createAccount = useCreateAssetAccount();
  const updateAccount = useUpdateAssetAccount();
  const deleteAccount = useDeleteAssetAccount();
  const upsertSnapshot = useUpsertAssetSnapshot();
  const deleteSnapshot = useDeleteAssetSnapshot();

  const effectiveSnapAccount = list.some((account) => account.id === snapAccountId) ? snapAccountId : (list[0]?.id ?? "");
  const effectiveHistoryAccount = list.some((account) => account.id === historyAccountId) ? historyAccountId : (list[0]?.id ?? "");
  const snapshots = useAssetSnapshots(effectiveHistoryAccount);

  const overview = useMemo(() => {
    let total = 0;
    const byKind = new Map<string, number>();
    let stale = 0;
    for (const account of list) {
      if (account.latestAmountCents === undefined) continue;
      const cents = Number(account.latestAmountCents);
      total += cents;
      byKind.set(account.kind, (byKind.get(account.kind) ?? 0) + cents);
      if (account.latestDate) {
        const ageDays = (Date.parse(today) - Date.parse(account.latestDate)) / 86400000;
        if (ageDays > 30) stale += 1;
      }
    }
    const kinds = [...byKind.entries()].sort((a, b) => b[1] - a[1]);
    return { total, kinds, stale, valued: list.filter((account) => account.latestAmountCents !== undefined).length };
  }, [list, today]);

  const resetForm = () => {
    setTitle("");
    setKind("bank");
    setNotes("");
    setEditingId(undefined);
    setFormError("");
  };

  const submitAccount = () => {
    if (!title.trim()) {
      setFormError("账户名称不能为空");
      return;
    }
    setFormError("");
    const input = { title: title.trim(), kind, notes: notes.trim() };
    if (editingId) {
      updateAccount.mutate({ ...input, id: editingId }, { onSuccess: resetForm });
    } else {
      createAccount.mutate(input, { onSuccess: resetForm });
    }
  };

  const startEdit = (account: AssetAccount) => {
    setEditingId(account.id);
    setTitle(account.title);
    setKind(account.kind);
    setNotes(account.notes);
  };

  const submitSnapshot = () => {
    const cents = parseSignedAmount(snapAmount);
    if (cents === null) {
      setFormError("估值需为最多两位小数的数字，可用负号表示负债，如 -5000.00");
      return;
    }
    if (!effectiveSnapAccount) return;
    setFormError("");
    upsertSnapshot.mutate(
      { accountId: effectiveSnapAccount, date: snapDate, amountCents: cents },
      {
        onSuccess: () => {
          setSnapAmount("");
          setHistoryAccountId(effectiveSnapAccount);
        },
      },
    );
  };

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
              看清自己的底气
              <br />
              才能走得更远。
            </span>
          </div>
          <nav className="sin-tabs" aria-label="Sin 页面">
            <Link to={ROUTES.SIN_TODAY}>01 / 今日</Link>
            <Link to={ROUTES.SIN_WEEK}>02 / 本周</Link>
            <Link to={ROUTES.HOME}>03 / 记录</Link>
            <Link to={ROUTES.SIN_FITNESS_DAY}>04 / 健身</Link>
            <Link to={ROUTES.SIN_ACCOUNTING}>05 / 记账</Link>
            <Link to={ROUTES.SIN_ASSETS} aria-current="page">
              06 / 资产
            </Link>
            <Link to={ROUTES.SIN_HABITS}>07 / 习惯</Link>
            <Link to={ROUTES.SIN_REVIEW}>08 / 复盘</Link>
            <Link to={ROUTES.SIN_BOARD}>09 / 月展</Link>
            <Link to={ROUTES.SIN_YEAR}>10 / 年览</Link>
            <Link to={ROUTES.SIN_SEARCH}>11 / 搜索</Link>
          </nav>
        </header>
        <main className="sin-workout-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> THE ASSET LEDGER <span className="sin-kicker-line" /> N08 / 资产配置
          </div>
          <section className="sin-workout-hero">
            <div>
              <span className="sin-label">KNOW YOUR NUMBERS</span>
              <h1>
                现在，<em>有多少底气？</em>
              </h1>
              <p>为每个账户定期记一次估值，同一天重复记录会覆盖。负数表示负债。金额单位为人民币元。</p>
            </div>
            <div className="sin-workout-sticker" aria-hidden="true">
              <LandmarkIcon size={42} />
              <span>
                NET
                <br />
                WORTH
              </span>
            </div>
          </section>

          <section className="sin-asset-overview" aria-label="资产总览">
            <div className="sin-asset-total">
              <span>
                最新总资产（{overview.valued}/{list.length} 个账户已估值）
              </span>
              <strong className={overview.total < 0 ? "is-negative" : ""}>{formatCents(overview.total)}</strong>
              {overview.stale > 0 && <small>{overview.stale} 个账户超过 30 天未更新估值</small>}
            </div>
            {overview.kinds.length > 0 && (
              <div className="sin-accounting-bars">
                {overview.kinds.map(([kindName, cents]) => (
                  <div key={kindName} className="sin-accounting-bar-row">
                    <span>{assetKindLabel(kindName)}</span>
                    <div className="sin-accounting-bar-track">
                      <i
                        className="sin-asset-bar"
                        style={{
                          width: `${Math.max(3, Math.round((Math.abs(cents) / Math.max(...overview.kinds.map(([, value]) => Math.abs(value)), 1)) * 100))}%`,
                        }}
                      />
                    </div>
                    <strong>{formatCents(cents)}</strong>
                  </div>
                ))}
              </div>
            )}
          </section>

          <NetWorthChart accounts={list} />

          <section className="sin-asset-accounts" aria-label="账户列表">
            <h2>我的账户</h2>
            {accounts.isPending ? (
              <p>正在读取账户…</p>
            ) : list.length ? (
              list.map((account) => (
                <div key={account.id} className="sin-asset-account">
                  <strong>{account.title}</strong>
                  <span className="sin-asset-kind">{assetKindLabel(account.kind)}</span>
                  <span className="sin-accounting-meta">{account.notes || "—"}</span>
                  <span className="sin-asset-latest">
                    {account.latestAmountCents !== undefined ? (
                      <>
                        <strong className={Number(account.latestAmountCents) < 0 ? "is-negative" : ""}>
                          {formatCents(account.latestAmountCents)}
                        </strong>
                        <small>{account.latestDate}</small>
                      </>
                    ) : (
                      <small>未估值</small>
                    )}
                  </span>
                  <button type="button" aria-label={`编辑账户 ${account.title}`} onClick={() => startEdit(account)}>
                    <PencilIcon size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`删除账户 ${account.title}`}
                    onClick={() => {
                      if (window.confirm(`确定删除账户「${account.title}」及其全部估值历史吗？`)) deleteAccount.mutate(account.id);
                    }}
                  >
                    <Trash2Icon size={14} />
                  </button>
                </div>
              ))
            ) : (
              <p>还没有账户，从下方新建一个，例如「招行储蓄卡」「股票账户」「现金」。</p>
            )}
          </section>

          <form
            className="sin-accounting-form"
            onSubmit={(event) => {
              event.preventDefault();
              submitAccount();
            }}
          >
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="账户名称，如 招行储蓄卡"
              aria-label="账户名称"
              maxLength={80}
              required
            />
            <select value={kind} onChange={(event) => setKind(event.target.value)} aria-label="账户类型">
              {ASSET_KINDS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="备注（可选）"
              aria-label="账户备注"
              maxLength={500}
            />
            <button type="submit" disabled={createAccount.isPending || updateAccount.isPending}>
              <PlusIcon size={15} />
              {editingId ? "保存账户" : "新建账户"}
            </button>
            {editingId && (
              <button type="button" onClick={resetForm}>
                取消编辑
              </button>
            )}
          </form>

          <form
            className="sin-accounting-form sin-asset-snapform"
            onSubmit={(event) => {
              event.preventDefault();
              submitSnapshot();
            }}
          >
            <select
              value={effectiveSnapAccount}
              onChange={(event) => setSnapAccountId(event.target.value)}
              aria-label="估值账户"
              disabled={!list.length}
            >
              {list.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.title}
                </option>
              ))}
            </select>
            <input type="date" value={snapDate} onChange={(event) => setSnapDate(event.target.value)} aria-label="估值日期" required />
            <input
              value={snapAmount}
              onChange={(event) => setSnapAmount(event.target.value)}
              placeholder="当前估值，如 12500.00"
              aria-label="估值金额"
              inputMode="decimal"
              required
              disabled={!list.length}
            />
            <button type="submit" disabled={!list.length || upsertSnapshot.isPending}>
              记录估值
            </button>
            {formError && <p className="sin-accounting-error">{formError}</p>}
          </form>

          {effectiveHistoryAccount && (
            <section className="sin-asset-history" aria-label="估值历史">
              <div className="sin-asset-history-head">
                <h2>估值历史</h2>
                <select value={effectiveHistoryAccount} onChange={(event) => setHistoryAccountId(event.target.value)} aria-label="历史账户">
                  {list.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.title}
                    </option>
                  ))}
                </select>
              </div>
              {(snapshots.data?.snapshots ?? []).length ? (
                (snapshots.data?.snapshots ?? []).map((snapshot) => (
                  <div key={snapshot.id} className="sin-accounting-entry">
                    <span className="sin-asset-snapdate">{snapshot.date}</span>
                    <span className={`sin-accounting-amount${Number(snapshot.amountCents) < 0 ? " is-negative" : ""}`}>
                      {formatCents(snapshot.amountCents)}
                    </span>
                    <button
                      type="button"
                      aria-label="删除估值"
                      onClick={() => {
                        if (window.confirm(`确定删除 ${snapshot.date} 这条估值吗？`)) deleteSnapshot.mutate(snapshot.id);
                      }}
                    >
                      <XIcon size={14} />
                    </button>
                  </div>
                ))
              ) : (
                <p>这个账户还没有估值记录。</p>
              )}
            </section>
          )}

          <Link className="sin-card-link" to={ROUTES.SIN_ACCOUNTING}>
            查看日常记账 <ArrowRightIcon size={15} />
          </Link>
        </main>
      </div>
    </div>
  );
};

export default SinAssets;
