import { describe, expect, it } from "vitest";
import { emptySinSearchFilters } from "@/sinSearch";
import {
  builtinSinSearchViews,
  createSinSearchView,
  DEFAULT_SIN_SEARCH_VIEW_ID,
  describeSinSearchView,
  MAX_SIN_SEARCH_VIEWS,
  moveSinSearchView,
  parseSinSearchViews,
  renameSinSearchView,
  resolveSinPinnedSearchView,
  serializeSinSearchViews,
  updateSinSearchViewConditions,
} from "@/sinSearchViews";

describe("Sin saved search views", () => {
  it("resolves built-in views against the current month", () => {
    const [todos, archivedWork] = builtinSinSearchViews(new Date(2026, 10, 22));
    expect(todos.filters).toMatchObject({ type: "待办", status: "active", start: "2026-11-01", end: "2026-11-30" });
    expect(archivedWork.filters).toMatchObject({ type: "记录", tag: "工作", status: "archived" });
  });

  it("round-trips valid views and safely rejects malformed storage", () => {
    const view = createSinSearchView("  工作记录  ", "项目", { ...emptySinSearchFilters, type: "记录", tag: "工作" }, [], new Date(100));
    expect(parseSinSearchViews(serializeSinSearchViews([view]))).toEqual([{ ...view, name: "工作记录" }]);
    expect(parseSinSearchViews("not-json")).toEqual([]);
    expect(parseSinSearchViews(JSON.stringify([{ ...view, filters: { ...view.filters, status: "invalid" } }]))).toEqual([]);
  });

  it("validates names and duplicates without overwriting", () => {
    const existing = [createSinSearchView("工作", "", emptySinSearchFilters, [], new Date(100))];
    expect(() => createSinSearchView("工作", "", emptySinSearchFilters, existing)).toThrow("同名");
    expect(() => createSinSearchView(" ".repeat(2), "", emptySinSearchFilters, [])).toThrow("名称");
    expect(() => createSinSearchView("名".repeat(21), "", emptySinSearchFilters, [])).toThrow("20");
  });

  it("enforces the view limit and avoids generated ID collisions", () => {
    const existing = Array.from({ length: MAX_SIN_SEARCH_VIEWS }, (_, index) =>
      createSinSearchView(`视图${index}`, "", emptySinSearchFilters, [], new Date(100 + index)),
    );
    expect(() => createSinSearchView("超限", "", emptySinSearchFilters, existing)).toThrow("最多");
    const first = createSinSearchView("第一个", "", emptySinSearchFilters, [], new Date(100));
    const second = createSinSearchView("第二个", "", emptySinSearchFilters, [first], new Date(100));
    expect(second.id).not.toBe(first.id);
  });

  it("renames a view without changing its ID or silently overwriting duplicates", () => {
    const work = createSinSearchView("工作", "", emptySinSearchFilters, [], new Date(100));
    const personal = createSinSearchView("个人", "", emptySinSearchFilters, [work], new Date(101));
    const views = [work, personal];
    const renamed = renameSinSearchView(views, personal.id, "  生活记录  ");
    expect(renamed[1]).toMatchObject({ id: personal.id, name: "生活记录", query: personal.query, filters: personal.filters });
    expect(views[1].name).toBe("个人");
    expect(() => renameSinSearchView(views, personal.id, "工作")).toThrow("同名");
    expect(() => renameSinSearchView(views, "missing", "新名称")).toThrow("不存在");
  });

  it("updates only the selected view conditions and validates the new filters", () => {
    const first = createSinSearchView("第一个", "旧关键词", emptySinSearchFilters, [], new Date(100));
    const second = createSinSearchView("第二个", "", emptySinSearchFilters, [first], new Date(101));
    const filters = { ...emptySinSearchFilters, type: "记录", tag: "学习", status: "archived" };
    const updated = updateSinSearchViewConditions([first, second], second.id, "  新关键词  ", filters);
    expect(updated[0]).toEqual(first);
    expect(updated[1]).toMatchObject({ id: second.id, name: second.name, query: "新关键词", filters });
    expect(() =>
      updateSinSearchViewConditions([first, second], second.id, "", { ...emptySinSearchFilters, start: "2026-11-30", end: "2026-11-01" }),
    ).toThrow("筛选");
  });

  it("persists manual ordering without mutating the source or moving beyond boundaries", () => {
    const first = createSinSearchView("第一个", "", emptySinSearchFilters, [], new Date(100));
    const second = createSinSearchView("第二个", "", emptySinSearchFilters, [first], new Date(101));
    const third = createSinSearchView("第三个", "", emptySinSearchFilters, [first, second], new Date(102));
    const views = [first, second, third];
    expect(moveSinSearchView(views, first.id, "down").map((view) => view.id)).toEqual([second.id, first.id, third.id]);
    expect(moveSinSearchView(views, third.id, "up").map((view) => view.id)).toEqual([first.id, third.id, second.id]);
    expect(moveSinSearchView(views, first.id, "up").map((view) => view.id)).toEqual([first.id, second.id, third.id]);
    expect(moveSinSearchView(views, third.id, "down").map((view) => view.id)).toEqual([first.id, second.id, third.id]);
    expect(views.map((view) => view.id)).toEqual([first.id, second.id, third.id]);
  });

  it("resolves the pinned view and safely falls back when it is missing", () => {
    const builtins = builtinSinSearchViews(new Date(2026, 10, 22));
    const custom = createSinSearchView("固定视图", "项目", emptySinSearchFilters, [], new Date(100));
    const views = [...builtins, custom];
    expect(resolveSinPinnedSearchView(views, custom.id)).toEqual(custom);
    expect(resolveSinPinnedSearchView(views, DEFAULT_SIN_SEARCH_VIEW_ID).id).toBe(DEFAULT_SIN_SEARCH_VIEW_ID);
    expect(resolveSinPinnedSearchView(views, "deleted-view").id).toBe(DEFAULT_SIN_SEARCH_VIEW_ID);
    expect(resolveSinPinnedSearchView(views, undefined).id).toBe(DEFAULT_SIN_SEARCH_VIEW_ID);
  });

  it("describes saved conditions for the today-page shortcut", () => {
    const view = createSinSearchView(
      "工作归档",
      "项目",
      { ...emptySinSearchFilters, type: "记录", tag: "工作", status: "archived", start: "2026-11-01", end: "2026-11-30" },
      [],
      new Date(100),
    );
    expect(describeSinSearchView(view)).toBe("关键词“项目” · 记录 · #工作 · 2026-11-01 至 2026-11-30 · 已归档");
    expect(describeSinSearchView(createSinSearchView("全部", "", emptySinSearchFilters, [], new Date(101)))).toBe("全部类型");
  });
});
