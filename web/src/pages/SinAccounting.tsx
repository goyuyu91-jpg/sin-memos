import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon, DownloadIcon, PlusIcon, WalletIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  formatCents,
  parseAmount,
  useAccountingCategories,
  useAccountingEntries,
  useAccountingEntriesBetween,
  useCreateAccountingCategory,
  useCreateAccountingEntry,
  useDeleteAccountingEntry,
  useUpdateAccountingCategory,
  useUpdateAccountingEntry,
} from "@/hooks/useAccounting";
import { useSinPreference } from "@/hooks/useSinPreferences";
import { ROUTES } from "@/router/routes";
import type { AccountingEntry } from "@/types/proto/api/accounting_service_pb";

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const shiftDay = (day: string, delta: number) => {
  const [year, month, date] = day.split("-").map(Number);
  return localDate(new Date(year, month - 1, date + delta));
};
const sumBy = (entries: AccountingEntry[], dir: string) =>
  entries.filter((entry) => entry.direction === dir).reduce((total, entry) => total + Number(entry.amountCents), 0);
// CSV with a BOM so Excel opens Chinese text correctly.
const entriesToCsv = (entries: AccountingEntry[]) => {
  const csvEscape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const rows = entries.map((entry) =>
    [
      entry.date,
      entry.direction === "in" ? "收入" : "支出",
      formatCents(entry.amountCents),
      csvEscape(entry.categoryTitle),
      csvEscape(entry.accountTitle),
      csvEscape(entry.notes),
    ].join(","),
  );
  return `﻿日期,方向,金额,分类,账户,备注\n${rows.join("\n")}`;
};

const SinAccounting = () => {
  const today = localDate(new Date());
  const [searchParams] = useSearchParams();
  const dateParam = searchParams.get("date");
  const [date, setDate] = useState(dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today);
  const [direction, setDirection] = useState<"in" | "out">("out");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [account, setAccount] = useState("");
  const [notes, setNotes] = useState("");
  const [editingId, setEditingId] = useState<string>();
  const [newCategory, setNewCategory] = useState("");
  const [formError, setFormError] = useState("");
  // Monthly expense budget syncs across devices via SinPreferenceService (N16).
  const budget = useSinPreference("monthly-budget-cents", "sin-monthly-budget-cents");
  const budgetCents = Number(budget.value ?? 0);
  const editBudget = () => {
    const input = window.prompt("设置每月支出预算（元），输入 0 取消预算（跨设备同步）", budgetCents ? String(budgetCents / 100) : "");
    if (input === null) return;
    const value = Number(input);
    if (!Number.isFinite(value) || value < 0) return;
    budget.setValue(String(Math.round(value * 100)));
  };

  const [monthOffset, setMonthOffset] = useState(0);

  const categories = useAccountingCategories();
  const entries = useAccountingEntries(date);
  const monthDate = new Date();
  monthDate.setDate(1);
  monthDate.setMonth(monthDate.getMonth() + monthOffset);
  const monthStart = localDate(monthDate);
  const monthEnd = localDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0));
  const monthEntries = useAccountingEntriesBetween(monthStart, monthEnd);

  const createEntry = useCreateAccountingEntry();
  const updateEntry = useUpdateAccountingEntry();
  const deleteEntry = useDeleteAccountingEntry();
  const createCategory = useCreateAccountingCategory();
  const updateCategory = useUpdateAccountingCategory();

  const directionCategories = (categories.data?.categories ?? []).filter((category) => category.direction === direction);
  const effectiveCategoryId = directionCategories.some((category) => category.id === categoryId)
    ? categoryId
    : (directionCategories[0]?.id ?? "");

  const monthSummary = useMemo(() => {
    const list = monthEntries.data?.entries ?? [];
    let income = 0;
    let expense = 0;
    const byCategory = new Map<string, number>();
    const byIncomeCategory = new Map<string, number>();
    const byDay = new Map<string, number>();
    for (const entry of list) {
      const cents = Number(entry.amountCents);
      if (entry.direction === "in") {
        income += cents;
        byIncomeCategory.set(entry.categoryTitle, (byIncomeCategory.get(entry.categoryTitle) ?? 0) + cents);
      } else {
        expense += cents;
        byCategory.set(entry.categoryTitle, (byCategory.get(entry.categoryTitle) ?? 0) + cents);
        byDay.set(entry.date, (byDay.get(entry.date) ?? 0) + cents);
      }
    }
    const top = [...byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const topIncome = [...byIncomeCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const daysInMonth = Number(monthEnd.slice(8, 10));
    const daily = Array.from({ length: daysInMonth }, (_, index) => {
      const day = `${monthStart.slice(0, 8)}${String(index + 1).padStart(2, "0")}`;
      return { day, cents: byDay.get(day) ?? 0 };
    });
    const maxDaily = Math.max(...daily.map((item) => item.cents), 1);
    return { income, expense, top, topIncome, count: list.length, daily, maxDaily };
  }, [monthEntries.data, monthStart, monthEnd]);

  // N29 filter the day list by account title; totals follow the active filter.
  const [accountFilter, setAccountFilter] = useState("all");
  const allDayList = entries.data?.entries ?? [];
  const accountOptions = [...new Set(allDayList.map((entry) => entry.accountTitle).filter(Boolean))];
  const dayList = accountFilter === "all" ? allDayList : allDayList.filter((entry) => entry.accountTitle === accountFilter);
  const exportCsv = () => {
    const list = monthEntries.data?.entries ?? [];
    if (!list.length) return;
    const blob = new Blob([entriesToCsv(list)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `sin-账目-${monthStart.slice(0, 7)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const resetForm = () => {
    setAmount("");
    setAccount("");
    setNotes("");
    setEditingId(undefined);
    setFormError("");
  };

  const submit = () => {
    const cents = parseAmount(amount);
    if (cents === null) {
      setFormError("金额需为最多两位小数的正数，例如 32.50");
      return;
    }
    if (!effectiveCategoryId) {
      setFormError("请先创建一个分类");
      return;
    }
    setFormError("");
    const input = {
      date,
      amountCents: cents,
      categoryId: effectiveCategoryId,
      accountTitle: account.trim(),
      notes: notes.trim(),
    };
    if (editingId) {
      updateEntry.mutate({ ...input, id: editingId }, { onSuccess: resetForm });
    } else {
      createEntry.mutate(input, { onSuccess: resetForm });
    }
  };

  const startEdit = (entry: AccountingEntry) => {
    setEditingId(entry.id);
    setDirection(entry.direction === "in" ? "in" : "out");
    setAmount(formatCents(entry.amountCents));
    setCategoryId(entry.categoryId);
    setAccount(entry.accountTitle);
    setNotes(entry.notes);
    setDate(entry.date);
  };

  const addCategory = () => {
    const title = newCategory.trim();
    if (!title || createCategory.isPending) return;
    createCategory.mutate({ title, direction }, { onSuccess: () => setNewCategory("") });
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
              每一笔进出
              <br />
              都是生活的坐标。
            </span>
          </div>
          <nav className="sin-tabs" aria-label="Sin 页面">
            <Link to={ROUTES.SIN_TODAY}>01 / 今日</Link>
            <Link to={ROUTES.SIN_WEEK}>02 / 本周</Link>
            <Link to={ROUTES.HOME}>03 / 记录</Link>
            <Link to={ROUTES.SIN_FITNESS_DAY}>04 / 健身</Link>
            <Link to={ROUTES.SIN_ACCOUNTING} aria-current="page">
              05 / 记账
            </Link>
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
            <span className="sin-red-dot" /> THE MONEY LOG <span className="sin-kicker-line" /> N06 / 记账
          </div>
          <section className="sin-workout-hero">
            <div>
              <span className="sin-label">KEEP THE NUMBERS HONEST</span>
              <h1>
                今天，<em>花了多少？</em>
              </h1>
              <p>选好日期、方向和分类，金额精确到分。分类改名不会影响历史账目。</p>
            </div>
            <div className="sin-workout-sticker" aria-hidden="true">
              <WalletIcon size={42} />
              <span>
                EVERY
                <br />
                CENT
              </span>
            </div>
          </section>

          <section className="sin-accounting-datebar" aria-label="账目日期">
            <button type="button" className="sin-day-step" onClick={() => setDate(shiftDay(date, -1))} aria-label="前一天">
              <ChevronLeftIcon size={16} />
            </button>
            <label>
              日期 <input type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="账目日期" />
            </label>
            <button type="button" className="sin-day-step" onClick={() => setDate(shiftDay(date, 1))} aria-label="后一天">
              <ChevronRightIcon size={16} />
            </button>
            {date !== today && (
              <button type="button" onClick={() => setDate(today)}>
                回到今天
              </button>
            )}
          </section>

          <form
            className="sin-accounting-form"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="sin-accounting-direction" role="group" aria-label="收支方向">
              <button type="button" className={direction === "out" ? "is-active" : undefined} onClick={() => setDirection("out")}>
                支出
              </button>
              <button type="button" className={direction === "in" ? "is-active" : undefined} onClick={() => setDirection("in")}>
                收入
              </button>
            </div>
            <input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="金额，如 32.50"
              aria-label="金额"
              inputMode="decimal"
              required
            />
            <select value={effectiveCategoryId} onChange={(event) => setCategoryId(event.target.value)} aria-label="分类">
              {directionCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.title}
                </option>
              ))}
            </select>
            <input
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              placeholder="账户（可选）"
              aria-label="账户"
              maxLength={80}
            />
            <input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="备注（可选）"
              aria-label="备注"
              maxLength={2000}
            />
            <button type="submit" disabled={createEntry.isPending || updateEntry.isPending}>
              <PlusIcon size={15} />
              {editingId ? "保存修改" : "记一笔"}
            </button>
            {editingId && (
              <button type="button" onClick={resetForm}>
                取消编辑
              </button>
            )}
            {formError && <p className="sin-accounting-error">{formError}</p>}
          </form>
          <div className="sin-accounting-newcat">
            <input
              value={newCategory}
              onChange={(event) => setNewCategory(event.target.value)}
              placeholder={`新建${direction === "out" ? "支出" : "收入"}分类…`}
              aria-label="新分类名称"
              maxLength={80}
            />
            <button type="button" onClick={addCategory} disabled={!newCategory.trim() || createCategory.isPending}>
              添加分类
            </button>
            <button
              type="button"
              disabled={!effectiveCategoryId || updateCategory.isPending}
              onClick={() => {
                const current = directionCategories.find((category) => category.id === effectiveCategoryId);
                const next = window.prompt("重命名分类（历史账目保留旧名快照）", current?.title ?? "");
                if (next?.trim() && next.trim() !== current?.title) {
                  updateCategory.mutate({ id: effectiveCategoryId, title: next.trim() });
                }
              }}
            >
              重命名当前分类
            </button>
          </div>

          <section className="sin-accounting-list" aria-label="当日账目">
            <h2>{date === today ? "今日账目" : `${date} 账目`}</h2>
            {accountOptions.length > 0 && (
              <select aria-label="按账户筛选" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)}>
                <option value="all">全部账户</option>
                {accountOptions.map((title) => (
                  <option key={title} value={title}>
                    {title}
                  </option>
                ))}
              </select>
            )}
            {entries.isPending ? (
              <p>正在读取账目…</p>
            ) : dayList.length ? (
              <>
                {dayList.map((entry) => (
                  <div key={entry.id} className={`sin-accounting-entry${entry.direction === "in" ? " is-income" : ""}`}>
                    <span className="sin-accounting-amount">
                      {entry.direction === "in" ? "+" : "−"}
                      {formatCents(entry.amountCents)}
                    </span>
                    <strong>{entry.categoryTitle}</strong>
                    <span className="sin-accounting-meta">{[entry.accountTitle, entry.notes].filter(Boolean).join(" · ") || "—"}</span>
                    <button type="button" onClick={() => startEdit(entry)}>
                      编辑
                    </button>
                    <button
                      type="button"
                      aria-label="删除账目"
                      onClick={() => {
                        if (window.confirm(`确定删除这条 ${formatCents(entry.amountCents)} 的${entry.categoryTitle}记录吗？`))
                          deleteEntry.mutate(entry.id);
                      }}
                    >
                      <XIcon size={14} />
                    </button>
                  </div>
                ))}
                <p className="sin-accounting-daysum">
                  当日合计：支出 <strong>−{formatCents(sumBy(dayList, "out"))}</strong> · 收入{" "}
                  <strong className="is-income">+{formatCents(sumBy(dayList, "in"))}</strong> · {dayList.length} 笔
                </p>
              </>
            ) : (
              <p>这一天还没有账目，从上方「记一笔」开始。</p>
            )}
          </section>

          <section className="sin-accounting-month" aria-label="月度汇总">
            <div className="sin-month-header">
              <button type="button" className="sin-day-step" onClick={() => setMonthOffset((value) => value - 1)} aria-label="上一月">
                <ChevronLeftIcon size={16} />
              </button>
              <h2>
                {monthDate.getFullYear()} 年 {monthDate.getMonth() + 1} 月汇总 <small>{monthSummary.count} 笔</small>
              </h2>
              <button type="button" className="sin-day-step" onClick={() => setMonthOffset((value) => value + 1)} aria-label="下一月">
                <ChevronRightIcon size={16} />
              </button>
              {monthOffset !== 0 && (
                <button type="button" className="sin-month-reset" onClick={() => setMonthOffset(0)}>
                  回到本月
                </button>
              )}
              <button type="button" className="sin-csv-export" onClick={exportCsv} disabled={!monthSummary.count} title="导出本月账目 CSV">
                <DownloadIcon size={14} /> 导出 CSV
              </button>
              <button type="button" className="sin-csv-export" onClick={editBudget} title="设置月度支出预算（跨设备同步）">
                {budgetCents > 0 ? `预算 ${formatCents(budgetCents)}` : "设预算"}
              </button>
            </div>
            {budgetCents > 0 && (
              <div className="sin-budget">
                <div className="sin-budget-track">
                  <i
                    className={monthSummary.expense > budgetCents ? "is-over" : ""}
                    style={{ width: `${Math.min(100, Math.round((monthSummary.expense / budgetCents) * 100))}%` }}
                  />
                </div>
                <span>
                  本月支出 {formatCents(monthSummary.expense)} / 预算 {formatCents(budgetCents)}（
                  {Math.round((monthSummary.expense / budgetCents) * 100)}%）
                  {monthSummary.expense > budgetCents ? " · 已超支" : ""}
                </span>
              </div>
            )}
            <div className="sin-accounting-totals">
              <div>
                <span>收入</span>
                <strong className="is-income">+{formatCents(monthSummary.income)}</strong>
              </div>
              <div>
                <span>支出</span>
                <strong>−{formatCents(monthSummary.expense)}</strong>
              </div>
              <div>
                <span>结余</span>
                <strong className={monthSummary.income - monthSummary.expense >= 0 ? "is-income" : ""}>
                  {formatCents(monthSummary.income - monthSummary.expense)}
                </strong>
              </div>
            </div>
            {monthSummary.daily.some((item) => item.cents > 0) && (
              <div className="sin-daily-trend" aria-label="每日支出趋势">
                <h3>每日支出</h3>
                <div className="sin-daily-trend-chart">
                  {monthSummary.daily.map((item) => (
                    <div
                      key={item.day}
                      className={`sin-daily-trend-col${item.day === date ? " is-selected" : ""}`}
                      title={`${item.day}：${formatCents(item.cents)}`}
                      onClick={() => setDate(item.day)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") setDate(item.day);
                      }}
                      aria-label={`${item.day} 支出 ${formatCents(item.cents)}`}
                    >
                      <i style={{ height: `${Math.round((item.cents / monthSummary.maxDaily) * 100)}%` }} />
                      <span>{Number(item.day.slice(8, 10))}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {monthSummary.top.length > 0 && (
              <div className="sin-accounting-bars">
                {monthSummary.top.map(([title, cents]) => (
                  <div key={title} className="sin-accounting-bar-row">
                    <span>{title}</span>
                    <div className="sin-accounting-bar-track">
                      <i style={{ width: `${Math.max(4, Math.round((cents / monthSummary.top[0][1]) * 100))}%` }} />
                    </div>
                    <strong>{formatCents(cents)}</strong>
                  </div>
                ))}
              </div>
            )}
            {monthSummary.topIncome.length > 0 && (
              <div className="sin-accounting-bars sin-income-bars">
                <h3>收入分类</h3>
                {monthSummary.topIncome.map(([title, cents]) => (
                  <div key={title} className="sin-accounting-bar-row">
                    <span>{title}</span>
                    <div className="sin-accounting-bar-track">
                      <i
                        className="sin-asset-bar"
                        style={{ width: `${Math.max(4, Math.round((cents / monthSummary.topIncome[0][1]) * 100))}%` }}
                      />
                    </div>
                    <strong>{formatCents(cents)}</strong>
                  </div>
                ))}
              </div>
            )}
            <Link className="sin-card-link" to={ROUTES.SIN_WEEK}>
              回看本周总览 <ArrowRightIcon size={15} />
            </Link>
          </section>
        </main>
      </div>
    </div>
  );
};

export default SinAccounting;
