import { describe, expect, it } from "vitest";
import { filterSinCommands, matchesSinCommand, SIN_COMMANDS } from "@/sinCommandPalette";

describe("Sin command palette", () => {
  it("returns every command for an empty query", () => {
    expect(filterSinCommands("  ")).toHaveLength(SIN_COMMANDS.length);
  });

  it("matches Chinese labels and English keywords", () => {
    expect(filterSinCommands("待办").map((command) => command.id)).toContain("capture-todo");
    expect(filterSinCommands("expense").map((command) => command.id)).toEqual(["capture-expense"]);
  });

  it("supports ordered fuzzy matching and multiple tokens", () => {
    const memoCommand = SIN_COMMANDS.find((command) => command.id === "capture-memo");
    expect(memoCommand).toBeDefined();
    expect(matchesSinCommand(memoCommand!, "快笔")).toBe(true);
    expect(matchesSinCommand(memoCommand!, "memo 记录")).toBe(true);
    expect(matchesSinCommand(memoCommand!, "不存在的命令")).toBe(false);
  });

  it("keeps week review reachable from the command list", () => {
    expect(filterSinCommands("周复盘").map((command) => command.id)).toContain("week-review");
  });
});
