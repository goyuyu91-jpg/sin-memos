/** Pure helpers for the Sin full backup bundle; safe to unit-test without clients. */

export type SinFullBackupExport = {
  filename: string;
  dataBytes: bigint;
  fileCount: number;
  totalBytes: bigint;
  skippedCount: number;
};

export const formatSinSize = (bytes: bigint) => {
  const size = Number(bytes);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
};

export const describeSinFullBackup = (result: SinFullBackupExport) =>
  `完整备份包已生成并通过校验：数据 ${formatSinSize(result.dataBytes)}、附件 ${result.fileCount} 个文件 ${formatSinSize(result.totalBytes)}${
    result.skippedCount > 0 ? `；${result.skippedCount} 条外部链接仅记录在清单中` : ""
  }`;
