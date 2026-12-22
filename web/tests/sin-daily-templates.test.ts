import { describe, expect, it } from "vitest";
import { insertSinDailyTemplate, SIN_DAILY_TEMPLATES } from "@/sinDailyTemplates";

describe("Sin daily templates", () => {
  it("inserts a template into an empty note", () => {
    expect(insertSinDailyTemplate("", "morning")).toBe(SIN_DAILY_TEMPLATES[0].content);
  });

  it("appends without overwriting existing writing", () => {
    const result = insertSinDailyTemplate("先有的一段记录\n", "evening");
    expect(result.startsWith("先有的一段记录\n\n---\n\n")).toBe(true);
    expect(result).toContain("## 今天值得记住的事");
  });

  it("leaves the note unchanged for an unknown template", () => {
    expect(insertSinDailyTemplate("保留原文", "unknown")).toBe("保留原文");
  });
});
