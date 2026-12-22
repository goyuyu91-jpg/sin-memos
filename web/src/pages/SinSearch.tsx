import {
  ArrowRightIcon,
  BookmarkPlusIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PencilIcon,
  PinIcon,
  RefreshCwIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useSinPreferences, useUpsertSinPreference } from "@/hooks/useSinPreferences";
import { ROUTES } from "@/router/routes";
import {
  emptySinSearchFilters,
  filterSinSearchGroups,
  hasSinSearchFilters,
  isSinSearchFilterValid,
  type SinSearchFilters,
  type SinSearchGroup,
  searchSinAll,
  sinSearchStatusOptions,
  sinSearchTypes,
} from "@/sinSearch";
import {
  builtinSinSearchViews,
  createSinSearchView,
  MAX_SIN_SEARCH_VIEWS,
  moveSinSearchView,
  parseSinSearchViews,
  renameSinSearchView,
  SIN_SEARCH_PINNED_VIEW_PREFERENCE_KEY,
  SIN_SEARCH_VIEWS_PREFERENCE_KEY,
  type SinSearchView,
  serializeSinSearchViews,
  updateSinSearchViewConditions,
} from "@/sinSearchViews";

const SinSearch = () => {
  const user = useCurrentUser();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedViewId = searchParams.get("view") ?? "";
  const handledViewRequest = useRef("");
  const initialQuery = searchParams.get("q") ?? "";
  const [input, setInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [filters, setFilters] = useState<SinSearchFilters>({
    type: searchParams.get("type") ?? "",
    start: searchParams.get("start") ?? "",
    end: searchParams.get("end") ?? "",
    tag: searchParams.get("tag") ?? "",
    status: searchParams.get("status") ?? "",
  });
  const [groups, setGroups] = useState<SinSearchGroup[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [viewName, setViewName] = useState("");
  const [viewMessage, setViewMessage] = useState("");
  const [viewPending, setViewPending] = useState(false);
  const [activeViewId, setActiveViewId] = useState("");
  const [renamingViewId, setRenamingViewId] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const preferences = useSinPreferences();
  const upsertPreference = useUpsertSinPreference();
  const savedViews = useMemo(
    () => parseSinSearchViews(preferences.data?.preferences.find((item) => item.key === SIN_SEARCH_VIEWS_PREFERENCE_KEY)?.value),
    [preferences.data],
  );
  const builtinViews = useMemo(() => builtinSinSearchViews(), []);
  const pinnedViewId = preferences.data?.preferences.find((item) => item.key === SIN_SEARCH_PINNED_VIEW_PREFERENCE_KEY)?.value.trim() ?? "";
  const activeView = savedViews.find((view) => view.id === activeViewId);
  const renamingView = savedViews.find((view) => view.id === renamingViewId);

  const runSearch = async (keyword: string, nextFilters: SinSearchFilters = filters) => {
    const trimmed = keyword.trim();
    if (pending || !isSinSearchFilterValid(nextFilters)) return;
    setPending(true);
    setError("");
    setQuery(trimmed);
    const params = new URLSearchParams();
    if (trimmed) params.set("q", trimmed);
    for (const [key, value] of Object.entries(nextFilters)) {
      if (value.trim()) params.set(key, value.trim());
    }
    setSearchParams(params, { replace: true });
    try {
      const result = await searchSinAll(trimmed, user?.name ?? "");
      setGroups(result);
      setSearched(true);
    } catch {
      setError("搜索失败，请稍后重试。");
    } finally {
      setPending(false);
    }
  };

  const filteredGroups = useMemo(() => filterSinSearchGroups(groups, filters), [groups, filters]);
  const total = filteredGroups.reduce((sum, group) => sum + group.items.length, 0);
  const statusOptions = sinSearchStatusOptions[filters.type] ?? [];
  const valid = isSinSearchFilterValid(filters);

  const updateType = (type: string) => {
    setFilters((previous) => ({
      ...previous,
      type,
      status: "",
      tag: type && type !== "记录" ? "" : previous.tag,
    }));
  };

  const clearFilters = () => {
    setFilters(emptySinSearchFilters);
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    setSearchParams(params, { replace: true });
  };

  const applyView = (view: SinSearchView) => {
    if (pending) return;
    const isBuiltin = builtinViews.some((item) => item.id === view.id);
    setActiveViewId(isBuiltin ? "" : view.id);
    setRenamingViewId("");
    setInput(view.query);
    setFilters({ ...view.filters });
    setViewMessage(isBuiltin ? `已应用“${view.name}”` : `已应用“${view.name}”，修改条件后可更新此视图`);
    runSearch(view.query, view.filters);
  };

  useEffect(() => {
    if (!requestedViewId) {
      handledViewRequest.current = "";
      return;
    }
    if (handledViewRequest.current === requestedViewId || !user?.name || pending) return;
    const view = [...builtinViews, ...savedViews].find((item) => item.id === requestedViewId);
    if (!view) {
      if (!preferences.data) return;
      handledViewRequest.current = requestedViewId;
      setViewMessage("快捷视图不存在或已删除，已保留当前搜索条件");
      return;
    }
    handledViewRequest.current = requestedViewId;
    applyView(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedViewId, savedViews, builtinViews, preferences.data, pending, user?.name]);

  const saveView = async () => {
    if (viewPending) return;
    if (!preferences.data) {
      setViewMessage(preferences.isError ? "视图列表加载失败，请刷新后重试" : "视图列表正在加载，请稍后保存");
      return;
    }
    if (!input.trim() && !hasSinSearchFilters(filters)) {
      setViewMessage("请先输入关键词或设置筛选条件");
      return;
    }
    setViewPending(true);
    setViewMessage("");
    try {
      const view = createSinSearchView(viewName, input, filters, savedViews);
      await upsertPreference.mutateAsync({ key: SIN_SEARCH_VIEWS_PREFERENCE_KEY, value: serializeSinSearchViews([...savedViews, view]) });
      setActiveViewId(view.id);
      setViewName("");
      setViewMessage(`已保存“${view.name}”，可在其他设备使用`);
    } catch (error) {
      setViewMessage(error instanceof Error ? error.message : "视图保存失败，请稍后重试");
    } finally {
      setViewPending(false);
    }
  };

  const updateActiveView = async () => {
    if (viewPending || !activeView) return;
    if (!input.trim() && !hasSinSearchFilters(filters)) {
      setViewMessage("请先输入关键词或设置筛选条件，再更新视图");
      return;
    }
    setViewPending(true);
    setViewMessage("");
    try {
      const next = updateSinSearchViewConditions(savedViews, activeView.id, input, filters);
      await upsertPreference.mutateAsync({ key: SIN_SEARCH_VIEWS_PREFERENCE_KEY, value: serializeSinSearchViews(next) });
      setViewMessage(`已用当前条件更新“${activeView.name}”`);
    } catch (error) {
      setViewMessage(error instanceof Error ? error.message : "视图更新失败，请稍后重试");
    } finally {
      setViewPending(false);
    }
  };

  const renameView = async () => {
    if (viewPending || !renamingView) return;
    setViewPending(true);
    setViewMessage("");
    try {
      const nextName = renameValue.trim();
      const next = renameSinSearchView(savedViews, renamingView.id, nextName);
      await upsertPreference.mutateAsync({ key: SIN_SEARCH_VIEWS_PREFERENCE_KEY, value: serializeSinSearchViews(next) });
      setViewMessage(`已将“${renamingView.name}”重命名为“${nextName}”`);
      setRenamingViewId("");
      setRenameValue("");
    } catch (error) {
      setViewMessage(error instanceof Error ? error.message : "视图重命名失败，请稍后重试");
    } finally {
      setViewPending(false);
    }
  };

  const moveView = async (view: SinSearchView, direction: "up" | "down") => {
    if (viewPending) return;
    setViewPending(true);
    setViewMessage("");
    try {
      const next = moveSinSearchView(savedViews, view.id, direction);
      await upsertPreference.mutateAsync({ key: SIN_SEARCH_VIEWS_PREFERENCE_KEY, value: serializeSinSearchViews(next) });
      setViewMessage(`已调整“${view.name}”的位置`);
    } catch {
      setViewMessage("视图排序失败，请稍后重试");
    } finally {
      setViewPending(false);
    }
  };

  const togglePinnedView = async (view: SinSearchView) => {
    if (viewPending || !preferences.data) return;
    setViewPending(true);
    setViewMessage("");
    const next = pinnedViewId === view.id ? "" : view.id;
    try {
      await upsertPreference.mutateAsync({ key: SIN_SEARCH_PINNED_VIEW_PREFERENCE_KEY, value: next });
      setViewMessage(next ? `已将“${view.name}”固定到今日页` : `已取消固定“${view.name}”，今日页恢复默认视图`);
    } catch {
      setViewMessage("首页快捷视图设置失败，请稍后重试");
    } finally {
      setViewPending(false);
    }
  };

  const deleteView = async (view: SinSearchView) => {
    if (viewPending) return;
    setViewPending(true);
    setViewMessage("");
    try {
      const next = savedViews.filter((item) => item.id !== view.id);
      await upsertPreference.mutateAsync({ key: SIN_SEARCH_VIEWS_PREFERENCE_KEY, value: serializeSinSearchViews(next) });
      if (activeViewId === view.id) setActiveViewId("");
      if (renamingViewId === view.id) {
        setRenamingViewId("");
        setRenameValue("");
      }
      setViewMessage(`已删除“${view.name}”${pinnedViewId === view.id ? "，今日页已恢复默认视图" : ""}`);
    } catch {
      setViewMessage("视图删除失败，请稍后重试");
    } finally {
      setViewPending(false);
    }
  };

  const renderPinButton = (view: SinSearchView) => {
    const isPinned = pinnedViewId === view.id;
    return (
      <button
        type="button"
        className={`sin-search-view-pin${isPinned ? " is-pinned" : ""}`}
        onClick={() => togglePinnedView(view)}
        disabled={viewPending || !preferences.data}
        aria-label={`${isPinned ? "取消固定" : "固定到今日页"} ${view.name}`}
        aria-pressed={isPinned}
        title={isPinned ? "取消今日页固定" : "固定到今日页"}
      >
        <PinIcon size={12} />
      </button>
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
              找得到的
              <br />
              才算真正记下。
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
            <Link to={ROUTES.SIN_SEARCH} aria-current="page">
              11 / 搜索
            </Link>
          </nav>
        </header>
        <main className="sin-workout-content">
          <div className="sin-kicker">
            <span className="sin-red-dot" /> SEARCH EVERYTHING <span className="sin-kicker-line" /> N38 / 首页快捷
          </div>
          <form
            className="sin-search-bar"
            onSubmit={(event) => {
              event.preventDefault();
              runSearch(input);
            }}
          >
            <SearchIcon size={18} />
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="输入关键词，或直接用下方条件筛选…"
              aria-label="全局搜索关键词"
              autoFocus
            />
            <button type="submit" disabled={pending || !valid}>
              {pending ? "搜索中…" : "搜索"}
            </button>
          </form>
          <div className="sin-search-filters" aria-label="搜索筛选条件">
            <label>
              <span>数据类型</span>
              <select value={filters.type} onChange={(event) => updateType(event.target.value)} aria-label="筛选数据类型">
                <option value="">全部类型</option>
                {sinSearchTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>开始日期</span>
              <input type="date" value={filters.start} onChange={(event) => setFilters({ ...filters, start: event.target.value })} />
            </label>
            <label>
              <span>结束日期</span>
              <input type="date" value={filters.end} onChange={(event) => setFilters({ ...filters, end: event.target.value })} />
            </label>
            <label>
              <span>记录标签</span>
              <input
                value={filters.tag}
                onChange={(event) =>
                  setFilters({ ...filters, tag: event.target.value, type: event.target.value ? "记录" : filters.type, status: "" })
                }
                placeholder="如：工作"
                aria-label="按记录标签筛选"
              />
            </label>
            {statusOptions.length > 0 && (
              <label>
                <span>状态</span>
                <select
                  value={filters.status}
                  onChange={(event) => setFilters({ ...filters, status: event.target.value })}
                  aria-label="筛选状态"
                >
                  <option value="">全部状态</option>
                  {statusOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="button" className="sin-search-clear" onClick={clearFilters} disabled={!hasSinSearchFilters(filters)}>
              清空筛选
            </button>
          </div>
          <section className="sin-search-views" aria-label="常用搜索视图">
            <div className="sin-search-views-heading">
              <span>常用视图 · 跨设备保存</span>
              <span>
                {savedViews.length}/{MAX_SIN_SEARCH_VIEWS}
              </span>
            </div>
            <div className="sin-search-view-list">
              {builtinViews.map((view) => (
                <div key={view.id} className="sin-search-view-chip is-builtin">
                  <button type="button" onClick={() => applyView(view)} disabled={pending || viewPending}>
                    {view.name}
                  </button>
                  {renderPinButton(view)}
                </div>
              ))}
              {savedViews.map((view, index) => (
                <div key={view.id} className={`sin-search-view-chip${activeViewId === view.id ? " is-active" : ""}`}>
                  <button
                    type="button"
                    onClick={() => applyView(view)}
                    disabled={pending || viewPending}
                    aria-label={`应用视图 ${view.name}`}
                    aria-pressed={activeViewId === view.id}
                  >
                    {view.name}
                  </button>
                  {renderPinButton(view)}
                  <button
                    type="button"
                    onClick={() => moveView(view, "up")}
                    disabled={viewPending || index === 0}
                    aria-label={`上移视图 ${view.name}`}
                    title="上移"
                  >
                    <ChevronUpIcon size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveView(view, "down")}
                    disabled={viewPending || index === savedViews.length - 1}
                    aria-label={`下移视图 ${view.name}`}
                    title="下移"
                  >
                    <ChevronDownIcon size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingViewId(view.id);
                      setRenameValue(view.name);
                      setViewMessage("");
                    }}
                    disabled={viewPending}
                    aria-label={`重命名视图 ${view.name}`}
                    title="重命名"
                  >
                    <PencilIcon size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteView(view)}
                    disabled={viewPending}
                    aria-label={`删除视图 ${view.name}`}
                    title="删除"
                  >
                    <Trash2Icon size={12} />
                  </button>
                </div>
              ))}
            </div>
            {renamingView && (
              <form
                className="sin-search-view-save is-rename"
                onSubmit={(event) => {
                  event.preventDefault();
                  renameView();
                }}
              >
                <input
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  maxLength={20}
                  placeholder="输入新的视图名称"
                  aria-label="新视图名称"
                  disabled={viewPending}
                  autoFocus
                />
                <button type="submit" disabled={viewPending || !renameValue.trim()}>
                  <PencilIcon size={13} /> {viewPending ? "处理中…" : "保存名称"}
                </button>
                <button
                  type="button"
                  className="is-cancel"
                  onClick={() => {
                    setRenamingViewId("");
                    setRenameValue("");
                  }}
                  disabled={viewPending}
                  aria-label="取消重命名"
                >
                  <XIcon size={13} />
                </button>
              </form>
            )}
            {activeView && (
              <button
                type="button"
                className="sin-search-view-update"
                onClick={updateActiveView}
                disabled={viewPending || !preferences.data}
              >
                <RefreshCwIcon size={13} />
                {viewPending ? "处理中…" : `用当前条件更新“${activeView.name}”`}
              </button>
            )}
            <form
              className="sin-search-view-save"
              onSubmit={(event) => {
                event.preventDefault();
                saveView();
              }}
            >
              <input
                value={viewName}
                onChange={(event) => setViewName(event.target.value)}
                maxLength={20}
                placeholder="视图名称，如：本周工作"
                aria-label="视图名称"
              />
              <button type="submit" disabled={viewPending || !preferences.data || !viewName.trim()}>
                <BookmarkPlusIcon size={13} /> {viewPending ? "处理中…" : "保存当前"}
              </button>
            </form>
            {viewMessage && <p className="sin-search-view-message">{viewMessage}</p>}
          </section>
          {!valid && <p className="sin-budget-warning is-over">开始日期不能晚于结束日期。</p>}
          <p className="sin-board-hint">业务数据覆盖最近一年，记录按全文分页检索；关键词可留空，日期、标签和状态可组合使用。</p>
          {error && <p className="sin-budget-warning is-over">{error}</p>}
          {searched && !pending && (
            <p className="sin-review-range">
              {query ? `“${query}”` : "当前条件"} 共 {total} 条结果{total === 0 ? "，请调整关键词或筛选条件" : ""}
            </p>
          )}
          {filteredGroups.map((group) => (
            <section key={group.type} className="sin-review-card sin-search-group">
              <div className="sin-card-heading">
                <span>
                  {group.type}（{group.items.length}）
                </span>
                <SearchIcon size={14} />
              </div>
              {group.items.map((item) => (
                <Link key={item.id} to={item.href} className="sin-note">
                  <span>{item.sub}</span>
                  <strong>{item.title}</strong>
                  <ArrowRightIcon size={14} />
                </Link>
              ))}
            </section>
          ))}
        </main>
      </div>
    </div>
  );
};

export default SinSearch;
