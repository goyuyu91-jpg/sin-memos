import { describe, expect, it } from "vitest";
import {
  emptySinSearchFilters,
  extractSinMemoTags,
  filterSinSearchGroups,
  hasSinSearchFilters,
  isSinSearchFilterValid,
  type SinSearchGroup,
  type SinSearchItem,
} from "@/sinSearch";

const item = (id: string, date: string, status?: SinSearchItem["status"], tags?: string[]): SinSearchItem => ({
  id,
  title: id,
  sub: date,
  href: `/${id}`,
  date,
  status,
  tags,
});

const groups: SinSearchGroup[] = [
  {
    type: "记录",
    items: [item("工作记录", "2026-11-20", "normal", ["工作"]), item("归档记录", "2026-11-10", "archived", ["工作流"])],
  },
  {
    type: "待办",
    items: [item("待完成任务", "2026-11-21", "active"), item("已完成任务", "2026-11-10", "completed")],
  },
  { type: "账目", items: [item("工资", "2026-11-20", "in"), item("午餐", "2026-11-20", "out")] },
  { type: "习惯", items: [item("阅读", "", "active")] },
];

describe("Sin combined search filters", () => {
  it("combines type and type-specific status", () => {
    const result = filterSinSearchGroups(groups, { ...emptySinSearchFilters, type: "待办", status: "active" });
    expect(result).toHaveLength(1);
    expect(result[0].items.map((entry) => entry.id)).toEqual(["待完成任务"]);
  });

  it("filters ISO dates and excludes undated items", () => {
    const result = filterSinSearchGroups(groups, { ...emptySinSearchFilters, start: "2026-11-20", end: "2026-11-21" });
    expect(result.flatMap((group) => group.items).map((entry) => entry.id)).toEqual(["工作记录", "待完成任务", "工资", "午餐"]);
  });

  it("uses exact normalized Memo tags rather than substring matches", () => {
    const result = filterSinSearchGroups(groups, { ...emptySinSearchFilters, tag: "#工作" });
    expect(result).toHaveLength(1);
    expect(result[0].items.map((entry) => entry.id)).toEqual(["工作记录"]);
  });

  it("supports accounting direction and rejects reversed dates", () => {
    const expenses = filterSinSearchGroups(groups, { ...emptySinSearchFilters, type: "账目", status: "out" });
    expect(expenses[0].items.map((entry) => entry.id)).toEqual(["午餐"]);
    const invalid = { ...emptySinSearchFilters, start: "2026-11-22", end: "2026-11-01" };
    expect(isSinSearchFilterValid(invalid)).toBe(false);
    expect(filterSinSearchGroups(groups, invalid)).toEqual([]);
  });

  it("extracts server tags and Markdown hashtags", () => {
    expect(
      extractSinMemoTags({ content: "今天 #复盘 和 #工作\n#复盘", tags: ["工作"] } as Parameters<typeof extractSinMemoTags>[0]),
    ).toEqual(["工作", "复盘"]);
    expect(hasSinSearchFilters(emptySinSearchFilters)).toBe(false);
    expect(hasSinSearchFilters({ ...emptySinSearchFilters, tag: "复盘" })).toBe(true);
  });
});
