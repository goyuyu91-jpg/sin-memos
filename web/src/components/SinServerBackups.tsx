import { useQueryClient } from "@tanstack/react-query";
import { ArchiveIcon, DownloadIcon, HardDriveIcon, HistoryIcon, PaperclipIcon, RefreshCwIcon, ShieldCheckIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { sinPreferenceServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";
import { readSinAutoBackupStatus, writeSinAutoBackupStatus } from "@/sinAutoBackup";
import { downloadSinBackupBlob, downloadSinBackupJson, exportSinFullBackup, uploadSinBackup } from "@/sinBackup";
import { checkSinBackupIntegrity, describeSinBackupIntegrity } from "@/sinBackupIntegrity";
import { buildRestoreConfirmMessage, previewSinBackupText } from "@/sinBackupPreview";
import { describeSinFullBackup, formatSinSize } from "@/sinFullBackup";
import { describeRestoreResult, restoreSinBackup } from "@/sinRestore";
import type { SinBackup } from "@/types/proto/api/preference_service_pb";

const SinServerBackups = () => {
  const user = useCurrentUser();
  const userName = user?.name ?? "";
  const [backups, setBackups] = useState<SinBackup[]>([]);
  const [pending, setPending] = useState(false);
  const [downloading, setDownloading] = useState("");
  const [attachmentPending, setAttachmentPending] = useState(false);
  const [fullPending, setFullPending] = useState(false);
  const [fullProgress, setFullProgress] = useState("");
  const [verifyPending, setVerifyPending] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [message, setMessage] = useState("");
  const [restoreName, setRestoreName] = useState("");
  const [restoreProgress, setRestoreProgress] = useState("");
  const queryClient = useQueryClient();
  const [, setStatusVersion] = useState(0);
  const status = readSinAutoBackupStatus(userName);

  const refresh = useCallback(async () => {
    if (!userName) return;
    try {
      const response = await sinPreferenceServiceClient.listSinBackups({});
      setBackups(response.backups);
    } catch {
      setMessage("暂时无法读取服务器备份状态。");
    }
  }, [userName]);

  useEffect(() => {
    refresh();
    const onStatus = (event: Event) => {
      if ((event as CustomEvent<{ userName?: string }>).detail?.userName !== userName) return;
      setStatusVersion((value) => value + 1);
      refresh();
    };
    window.addEventListener("sin-backup-status", onStatus);
    return () => window.removeEventListener("sin-backup-status", onStatus);
  }, [refresh, userName]);

  const runBackup = async () => {
    if (pending || !userName) return;
    setPending(true);
    setMessage("");
    try {
      const { backup } = await uploadSinBackup(userName, false);
      const status = readSinAutoBackupStatus(userName);
      writeSinAutoBackupStatus(userName, {
        ...status,
        lastAttemptAt: new Date().toISOString(),
        lastSuccessAt: new Date().toISOString(),
        lastError: undefined,
      });
      setMessage(`已保存服务器快照 ${backup.name}`);
      await refresh();
    } catch {
      setMessage("服务器备份失败，请检查服务状态后重试。");
    } finally {
      setPending(false);
    }
  };

  const download = async (name: string) => {
    if (downloading) return;
    setDownloading(name);
    setMessage("");
    try {
      const response = await sinPreferenceServiceClient.getSinBackup({ name });
      downloadSinBackupJson(name, response.content);
      setMessage(`已下载 ${name}`);
    } catch {
      setMessage("快照下载失败，请刷新列表后重试。");
    } finally {
      setDownloading("");
    }
  };

  const downloadAttachments = async () => {
    if (attachmentPending || !userName) return;
    setAttachmentPending(true);
    setMessage("");
    try {
      const response = await sinPreferenceServiceClient.exportSinAttachmentBackup({});
      const bytes = new Uint8Array(response.content);
      downloadSinBackupBlob(response.filename, new Blob([bytes.buffer], { type: "application/zip" }));
      setMessage(
        `附件 ZIP 已生成并通过校验：${response.fileCount} 个文件，${formatSinSize(response.totalBytes)}${
          response.skippedCount > 0 ? `；${response.skippedCount} 条外部链接仅记录在清单中` : ""
        }`,
      );
    } catch {
      setMessage("附件备份失败。文件总量需不超过 128 MiB，且所有文件必须可读取。");
    } finally {
      setAttachmentPending(false);
    }
  };

  const downloadFullBackup = async () => {
    if (fullPending || !userName) return;
    setFullPending(true);
    setMessage("");
    setFullProgress("");
    try {
      const result = await exportSinFullBackup(userName, setFullProgress);
      setMessage(describeSinFullBackup(result));
    } catch {
      setMessage("完整备份包导出失败。数据需不超过 32 MiB，附件总量不超过 128 MiB，且所有文件必须可读取。");
    } finally {
      setFullPending(false);
      setFullProgress("");
    }
  };

  const restoreBackup = async (name: string) => {
    if (restoreName || !userName) return;
    setMessage("");
    try {
      const response = await sinPreferenceServiceClient.getSinBackup({ name });
      const payload = JSON.parse(response.content);
      // Same preview as file imports; a preview failure never blocks the restore flow.
      let previewText = "";
      try {
        previewText = previewSinBackupText(payload);
      } catch {
        previewText = "";
      }
      if (!window.confirm(buildRestoreConfirmMessage(previewText))) return;
      setRestoreName(name);
      setRestoreProgress("");
      const result = await restoreSinBackup(payload, userName, { onProgress: setRestoreProgress });
      setMessage(`恢复完成：${describeRestoreResult(result)}`);
      await queryClient.invalidateQueries();
    } catch (error) {
      setMessage(`恢复失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setRestoreName("");
      setRestoreProgress("");
    }
  };

  const verifyLatestBackup = async () => {
    if (verifyPending || !userName || backups.length === 0) return;
    setVerifyPending(true);
    setVerifyResult(null);
    setMessage("");
    try {
      const latest = backups[0];
      const response = await sinPreferenceServiceClient.getSinBackup({ name: latest.name });
      const report = checkSinBackupIntegrity(response.content);
      setVerifyResult({ ok: report.ok, text: describeSinBackupIntegrity(report) });
    } catch {
      setVerifyResult({ ok: false, text: "备份校验失败，请稍后重试。" });
    } finally {
      setVerifyPending(false);
    }
  };

  return (
    <div className="sin-server-backups">
      <div className="sin-server-backups-heading">
        <span>
          <HardDriveIcon size={14} /> 服务器自动备份
        </span>
        <div className="sin-server-backup-actions">
          <button type="button" onClick={runBackup} disabled={pending || !userName}>
            <RefreshCwIcon size={13} /> {pending ? "备份中…" : "立即备份"}
          </button>
          <button type="button" onClick={verifyLatestBackup} disabled={verifyPending || !userName || backups.length === 0}>
            <ShieldCheckIcon size={13} /> {verifyPending ? "校验中…" : "校验最新备份"}
          </button>
          <button type="button" onClick={downloadAttachments} disabled={attachmentPending || !userName}>
            <PaperclipIcon size={13} /> {attachmentPending ? "打包中…" : "附件 ZIP"}
          </button>
          <button type="button" onClick={downloadFullBackup} disabled={fullPending || !userName}>
            <ArchiveIcon size={13} /> {fullPending ? "打包中…" : "完整备份包"}
          </button>
        </div>
      </div>
      <p>登录使用时每天自动检查一次；保留最近 7 份、4 个周快照和 12 个月快照。</p>
      <p>快照保存在本机数据目录，重要数据请定期下载到其他设备。</p>
      <p>附件 ZIP 包含文件本体、清单和 SHA256；单次不超过 128 MiB，可在下方直接导入恢复。</p>
      <p>完整备份包把 JSON 数据与附件合并为一个 ZIP，生成后立即校验，单次不超过 128 MiB。</p>
      {status.lastSuccessAt && <p className="sin-backup-success">最近完成：{new Date(status.lastSuccessAt).toLocaleString("zh-CN")}</p>}
      {status.lastError && <p className="sin-backup-error">自动备份失败，请使用“立即备份”重试。</p>}
      {message && <p className="sin-backup-message">{message}</p>}
      {restoreName && restoreProgress && <p className="sin-backup-message">正在恢复：{restoreProgress}</p>}
      {fullPending && fullProgress && <p className="sin-backup-message">正在导出：{fullProgress}</p>}
      {verifyResult && <p className={`sin-backup-verify ${verifyResult.ok ? "is-ok" : "is-error"}`}>{verifyResult.text}</p>}
      {backups.length > 0 && (
        <div className="sin-server-backup-list">
          {backups.slice(0, 5).map((backup) => (
            <div key={backup.name} className="sin-server-backup-item">
              <span>
                {new Date(backup.createdAt).toLocaleString("zh-CN")} · {backup.automatic ? "自动" : "手动"} ·{" "}
                {formatSinSize(backup.sizeBytes)}
              </span>
              <button
                type="button"
                onClick={() => restoreBackup(backup.name)}
                disabled={!!restoreName}
                aria-label={`恢复备份 ${backup.name}`}
              >
                <HistoryIcon size={13} /> {restoreName === backup.name ? "恢复中" : "恢复"}
              </button>
              <button type="button" onClick={() => download(backup.name)} disabled={!!downloading} aria-label={`下载备份 ${backup.name}`}>
                <DownloadIcon size={13} /> {downloading === backup.name ? "下载中" : "下载"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SinServerBackups;
