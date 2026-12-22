export const SIN_DAILY_TEMPLATES = [
  {
    id: "morning",
    label: "晨间日记",
    description: "期待、安排和此刻的想法",
    content: "## 今天期待的事\n\n\n\n## 重要安排\n\n\n\n## 此刻的想法\n\n",
  },
  {
    id: "evening",
    label: "晚间复盘",
    description: "值得记住的事与明天的改进",
    content: "## 今天值得记住的事\n\n\n\n## 学到或想到的事\n\n\n\n## 明天可以做好的事\n\n",
  },
  {
    id: "gratitude",
    label: "感恩记录",
    description: "记下三件值得感谢的小事",
    content: "## 今天值得感谢的三件事\n\n1. \n2. \n3. \n\n## 此刻的感受\n\n",
  },
] as const;

export type SinDailyTemplateId = (typeof SIN_DAILY_TEMPLATES)[number]["id"];

/** Never overwrite existing writing: templates are inserted below it with a divider. */
export const insertSinDailyTemplate = (content: string, templateId: string) => {
  const template = SIN_DAILY_TEMPLATES.find((item) => item.id === templateId);
  if (!template) return content;
  if (!content.trim()) return template.content;
  return `${content.trimEnd()}\n\n---\n\n${template.content}`;
};
