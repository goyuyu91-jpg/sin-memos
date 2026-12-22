import { emptySinSearchFilters, type SinSearchFilters, sinSearchStatusOptions, sinSearchTypes } from "@/sinSearch";

export const SIN_SEARCH_VIEWS_PREFERENCE_KEY = "search_views_v1";
export const SIN_SEARCH_PINNED_VIEW_PREFERENCE_KEY = "search_pinned_view_v1";
export const DEFAULT_SIN_SEARCH_VIEW_ID = "builtin-month-open-todos";
export const MAX_SIN_SEARCH_VIEWS = 10;

export type SinSearchView = {
  id: string;
  name: string;
  query: string;
  filters: SinSearchFilters;
};

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function builtinSinSearchViews(today = new Date()): SinSearchView[] {
  return [
    {
      id: "builtin-month-open-todos",
      name: "本月未完成待办",
      query: "",
      filters: {
        ...emptySinSearchFilters,
        type: "待办",
        status: "active",
        start: localDate(new Date(today.getFullYear(), today.getMonth(), 1)),
        end: localDate(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
      },
    },
    {
      id: "builtin-archived-work",
      name: "工作标签归档记录",
      query: "",
      filters: { ...emptySinSearchFilters, type: "记录", tag: "工作", status: "archived" },
    },
  ];
}

export function resolveSinPinnedSearchView(views: SinSearchView[], pinnedId: string | undefined) {
  const pinned = views.find((view) => view.id === pinnedId?.trim());
  const fallback = views.find((view) => view.id === DEFAULT_SIN_SEARCH_VIEW_ID) ?? views[0];
  if (!fallback) throw new Error("没有可用的搜索视图");
  return pinned ?? fallback;
}

export function describeSinSearchView(view: SinSearchView) {
  const parts: string[] = [];
  if (view.query.trim()) parts.push(`关键词“${view.query.trim()}”`);
  if (view.filters.type) parts.push(view.filters.type);
  if (view.filters.tag) parts.push(`#${view.filters.tag}`);
  if (view.filters.start || view.filters.end) parts.push(`${view.filters.start || "不限"} 至 ${view.filters.end || "不限"}`);
  if (view.filters.status) {
    const label = sinSearchStatusOptions[view.filters.type]?.find((option) => option.value === view.filters.status)?.label;
    if (label) parts.push(label);
  }
  return parts.join(" · ") || "全部类型";
}

function sanitizeFilters(value: unknown): SinSearchFilters | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  const filters: SinSearchFilters = {
    type: typeof candidate.type === "string" ? candidate.type : "",
    start: typeof candidate.start === "string" ? candidate.start : "",
    end: typeof candidate.end === "string" ? candidate.end : "",
    tag: typeof candidate.tag === "string" ? candidate.tag : "",
    status: typeof candidate.status === "string" ? candidate.status : "",
  };
  if (filters.type && !sinSearchTypes.includes(filters.type)) return null;
  if (filters.status && !(sinSearchStatusOptions[filters.type] ?? []).some((option) => option.value === filters.status)) return null;
  if (filters.tag && filters.type !== "记录") return null;
  for (const date of [filters.start, filters.end]) {
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  }
  if (filters.start && filters.end && filters.start > filters.end) return null;
  return filters;
}

export function parseSinSearchViews(json: string | undefined): SinSearchView[] {
  if (!json) return [];
  try {
    const value = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    return value
      .flatMap((candidate): SinSearchView[] => {
        if (!candidate || typeof candidate !== "object") return [];
        const item = candidate as Record<string, unknown>;
        if (typeof item.id !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(item.id)) return [];
        if (typeof item.name !== "string" || !item.name.trim() || item.name.trim().length > 20) return [];
        if (typeof item.query !== "string" || item.query.length > 200) return [];
        const filters = sanitizeFilters(item.filters);
        if (!filters) return [];
        return [{ id: item.id, name: item.name.trim(), query: item.query, filters }];
      })
      .slice(0, MAX_SIN_SEARCH_VIEWS);
  } catch {
    return [];
  }
}

export function serializeSinSearchViews(views: SinSearchView[]) {
  return JSON.stringify(views.slice(0, MAX_SIN_SEARCH_VIEWS));
}

function validatedViewName(name: string, existing: SinSearchView[], excludeId?: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("请输入视图名称");
  if (trimmed.length > 20) throw new Error("视图名称不能超过 20 个字");
  if (existing.some((view) => view.id !== excludeId && view.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error("已有同名视图，请换一个名称");
  }
  return trimmed;
}

export function createSinSearchView(name: string, query: string, filters: SinSearchFilters, existing: SinSearchView[], now = new Date()) {
  const trimmed = validatedViewName(name, existing);
  if (query.length > 200) throw new Error("关键词过长，无法保存视图");
  if (!sanitizeFilters(filters)) throw new Error("当前筛选条件不完整，请调整后保存");
  if (existing.length >= MAX_SIN_SEARCH_VIEWS) throw new Error("最多保存 10 个视图，请先删除不再使用的视图");
  let id = `custom-${now.getTime()}`;
  if (existing.some((view) => view.id === id)) id += `-${existing.length + 1}`;
  return { id, name: trimmed, query: query.trim(), filters: { ...filters } };
}

export function renameSinSearchView(views: SinSearchView[], id: string, name: string) {
  if (!views.some((view) => view.id === id)) throw new Error("视图不存在，请刷新后重试");
  const trimmed = validatedViewName(name, views, id);
  return views.map((view) => (view.id === id ? { ...view, name: trimmed } : view));
}

export function updateSinSearchViewConditions(views: SinSearchView[], id: string, query: string, filters: SinSearchFilters) {
  if (!views.some((view) => view.id === id)) throw new Error("视图不存在，请刷新后重试");
  if (query.length > 200) throw new Error("关键词过长，无法更新视图");
  if (!sanitizeFilters(filters)) throw new Error("当前筛选条件不完整，请调整后更新");
  return views.map((view) => (view.id === id ? { ...view, query: query.trim(), filters: { ...filters } } : view));
}

export function moveSinSearchView(views: SinSearchView[], id: string, direction: "up" | "down") {
  const index = views.findIndex((view) => view.id === id);
  const target = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= views.length) return [...views];
  const next = [...views];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
