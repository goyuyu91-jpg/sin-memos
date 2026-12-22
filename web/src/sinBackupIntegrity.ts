export type SinBackupIntegrityReport = {
  ok: boolean;
  format: string;
  version: number;
  exportedAt?: string;
  counts: {
    账目: number;
    训练: number;
    饮食: number;
    待办: number;
    日程: number;
    习惯: number;
    习惯打卡: number;
    身体指标: number;
    资产账户: number;
    资产快照: number;
    记录: number;
    偏好: number;
  };
  issues: string[];
};

const requiredKeys = [
  "format",
  "version",
  "exportedAt",
  "range",
  "fitnessCatalog",
  "accountingEntries",
  "fitnessWorkouts",
  "fitnessMeals",
  "scheduleTodos",
  "scheduleEvents",
  "habits",
  "habitLogs",
  "bodyMetrics",
  "assetAccounts",
  "assetSnapshots",
  "memos",
  "sinPreferences",
] as const;

type SinBackupPayload = Record<string, unknown>;

const countArray = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

const countNestedArrays = (value: unknown): number =>
  Array.isArray(value) ? value.reduce<number>((total, item) => total + (Array.isArray(item) ? item.length : 0), 0) : 0;

export function checkSinBackupIntegrity(content: string): SinBackupIntegrityReport {
  const report: SinBackupIntegrityReport = {
    ok: false,
    format: "",
    version: 0,
    counts: {
      账目: 0,
      训练: 0,
      饮食: 0,
      待办: 0,
      日程: 0,
      习惯: 0,
      习惯打卡: 0,
      身体指标: 0,
      资产账户: 0,
      资产快照: 0,
      记录: 0,
      偏好: 0,
    },
    issues: [],
  };

  let payload: SinBackupPayload;
  try {
    const parsed: unknown = JSON.parse(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      report.issues.push("备份内容不是 JSON 对象");
      return report;
    }
    payload = parsed as SinBackupPayload;
  } catch {
    report.issues.push("备份内容不是有效 JSON");
    return report;
  }

  report.format = typeof payload.format === "string" ? payload.format : "";
  report.version = typeof payload.version === "number" ? payload.version : 0;
  if (typeof payload.exportedAt === "string") report.exportedAt = payload.exportedAt;

  if (report.format !== "sin-backup") report.issues.push("缺少正确的 format 字段");
  if (report.version !== 3) report.issues.push("备份版本不是 3");

  for (const key of requiredKeys) {
    if (!(key in payload)) report.issues.push(`缺少 ${key} 字段`);
  }

  report.counts = {
    账目: countArray(payload.accountingEntries),
    训练: countArray(payload.fitnessWorkouts),
    饮食: countArray(payload.fitnessMeals),
    待办: countArray(payload.scheduleTodos),
    日程: countArray(payload.scheduleEvents),
    习惯: countArray(payload.habits),
    习惯打卡: countNestedArrays(payload.habitLogs),
    身体指标: countArray(payload.bodyMetrics),
    资产账户: countArray(payload.assetAccounts),
    资产快照: countNestedArrays(payload.assetSnapshots),
    记录: countArray(payload.memos),
    偏好: countArray(payload.sinPreferences),
  };

  report.ok = report.format === "sin-backup" && report.version === 3 && requiredKeys.every((key) => key in payload);
  return report;
}

export function describeSinBackupIntegrity(report: SinBackupIntegrityReport): string {
  if (!report.ok) {
    return `备份校验未通过：${report.issues.slice(0, 3).join("；")}`;
  }
  const { counts } = report;
  return `备份完整：${counts.记录} 条记录、${counts.账目} 条账目、${counts.训练} 次训练、${counts.待办} 条待办、${counts.偏好} 条偏好`;
}
