import { ROUTES } from "@/router/routes";

export type SinCaptureView = "memo" | "todo" | "expense";
export type SinPaletteView = "commands" | SinCaptureView;

export interface SinCommandDefinition {
  id: string;
  label: string;
  description: string;
  group: "快速记录" | "快捷操作" | "前往页面";
  keywords: string;
  capture?: SinCaptureView;
  to?: string;
}

export const SIN_COMMAND_PALETTE_EVENT = "sin:open-command-palette";

export const SIN_COMMANDS: SinCommandDefinition[] = [
  {
    id: "capture-memo",
    label: "快速记一笔",
    description: "保存为私人记录，支持 Markdown",
    group: "快速记录",
    keywords: "memo note write 记录 笔记 灵感 想法",
    capture: "memo",
  },
  {
    id: "capture-todo",
    label: "新建待办",
    description: "设置日期、可选时间和优先级",
    group: "快速记录",
    keywords: "todo task 待办 任务 提醒",
    capture: "todo",
  },
  {
    id: "capture-expense",
    label: "记一笔支出",
    description: "选择分类，金额精确到分",
    group: "快速记录",
    keywords: "expense accounting money 支出 记账 账目 消费",
    capture: "expense",
  },
  {
    id: "search-all",
    label: "全局搜索",
    description: "查找记录、待办、账目、训练和习惯",
    group: "快捷操作",
    keywords: "search find 搜索 查找 检索",
    to: ROUTES.SIN_SEARCH,
  },
  { id: "today", label: "今日", description: "查看或补记某一天", group: "前往页面", keywords: "today 今日 今天", to: ROUTES.SIN_TODAY },
  { id: "week", label: "本周", description: "七天安排与记录", group: "前往页面", keywords: "week 本周 周览", to: ROUTES.SIN_WEEK },
  { id: "memos", label: "记录", description: "Memos 时间线与附件", group: "前往页面", keywords: "memo notes 记录 笔记", to: ROUTES.HOME },
  {
    id: "fitness",
    label: "健身饮食",
    description: "训练、饮食与身体指标",
    group: "前往页面",
    keywords: "fitness workout health 健身 训练 饮食 健康",
    to: ROUTES.SIN_FITNESS_DAY,
  },
  {
    id: "accounting",
    label: "记账",
    description: "收支明细与月报",
    group: "前往页面",
    keywords: "accounting 记账 收入 支出",
    to: ROUTES.SIN_ACCOUNTING,
  },
  {
    id: "assets",
    label: "资产",
    description: "账户估值与净资产",
    group: "前往页面",
    keywords: "assets 资产 净资产",
    to: ROUTES.SIN_ASSETS,
  },
  { id: "habits", label: "习惯", description: "打卡与连续记录", group: "前往页面", keywords: "habits 习惯 打卡", to: ROUTES.SIN_HABITS },
  {
    id: "review",
    label: "月复盘",
    description: "月度汇总与数据备份",
    group: "前往页面",
    keywords: "review month 复盘 月报",
    to: ROUTES.SIN_REVIEW,
  },
  {
    id: "week-review",
    label: "周复盘",
    description: "本周与上周对比",
    group: "前往页面",
    keywords: "week review 周复盘 周报",
    to: ROUTES.SIN_WEEK_REVIEW,
  },
  {
    id: "board",
    label: "月展",
    description: "整月生活日历",
    group: "前往页面",
    keywords: "board calendar 月展 月历",
    to: ROUTES.SIN_BOARD,
  },
  { id: "year", label: "年览", description: "全年活跃与逐月汇总", group: "前往页面", keywords: "year 年览 年度", to: ROUTES.SIN_YEAR },
];

const normalize = (value: string) => value.trim().toLocaleLowerCase();
const isSubsequence = (needle: string, haystack: string) => {
  let index = 0;
  for (const character of haystack) {
    if (character === needle[index]) index += 1;
    if (index === needle.length) return true;
  }
  return needle.length === 0;
};

/** Every space-separated token must match literally or as an ordered subsequence. */
export const matchesSinCommand = (command: SinCommandDefinition, query: string) => {
  const haystack = normalize(`${command.label} ${command.description} ${command.keywords}`);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token) || isSubsequence(token, haystack));
};

export const filterSinCommands = (query: string, commands: SinCommandDefinition[] = SIN_COMMANDS) =>
  commands.filter((command) => matchesSinCommand(command, query));
