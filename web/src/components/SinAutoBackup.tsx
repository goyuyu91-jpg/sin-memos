import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import useCurrentUser from "@/hooks/useCurrentUser";
import { readSinAutoBackupStatus, shouldRunSinAutoBackup, writeSinAutoBackupStatus } from "@/sinAutoBackup";
import { uploadSinBackup } from "@/sinBackup";

// Re-check periodically: a long-lived tab must still back up after the interval elapses,
// not only on the initial page load. The stored status keeps these checks cheap.
const AUTO_BACKUP_CHECK_INTERVAL = 15 * 60 * 1000;

const SinAutoBackup = () => {
  const user = useCurrentUser();
  const userName = user?.name ?? "";
  const inFlight = useRef(false);

  useEffect(() => {
    if (!userName) return;
    let active = true;
    const run = () => {
      if (inFlight.current) return;
      const status = readSinAutoBackupStatus(userName);
      if (!shouldRunSinAutoBackup(status)) return;
      inFlight.current = true;
      writeSinAutoBackupStatus(userName, { ...status, lastAttemptAt: new Date().toISOString(), lastError: undefined });
      uploadSinBackup(userName, true)
        .then(() => {
          const latest = readSinAutoBackupStatus(userName);
          writeSinAutoBackupStatus(userName, { ...latest, lastSuccessAt: new Date().toISOString(), lastError: undefined });
        })
        .catch((error: unknown) => {
          const latest = readSinAutoBackupStatus(userName);
          const message = error instanceof Error ? error.message : "未知错误";
          writeSinAutoBackupStatus(userName, { ...latest, lastError: message });
          if (active) toast.error("自动备份失败，请前往复盘页重试");
        })
        .finally(() => {
          inFlight.current = false;
        });
    };
    run();
    const timer = window.setInterval(run, AUTO_BACKUP_CHECK_INTERVAL);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [userName]);

  return null;
};

export default SinAutoBackup;
