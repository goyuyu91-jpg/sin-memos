import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SinAutoBackup from "@/components/SinAutoBackup";
import { writeSinAutoBackupStatus } from "@/sinAutoBackup";
import { uploadSinBackup } from "@/sinBackup";

vi.mock("@/hooks/useCurrentUser", () => ({
  default: () => ({ name: "users/1" }),
}));

vi.mock("@/sinBackup", () => ({
  uploadSinBackup: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
  default: { error: vi.fn() },
}));

const CHECK_INTERVAL = 15 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

describe("SinAutoBackup scheduling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-24T12:00:00Z"));
    vi.mocked(uploadSinBackup).mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it("does not re-upload while the last success is still fresh", async () => {
    writeSinAutoBackupStatus("users/1", { lastSuccessAt: new Date(Date.now() - HOUR).toISOString() });
    render(<SinAutoBackup />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_INTERVAL * 4);
    });
    expect(uploadSinBackup).not.toHaveBeenCalled();
  });

  it("uploads once when due and stays idempotent on later checks", async () => {
    writeSinAutoBackupStatus("users/1", { lastSuccessAt: new Date(Date.now() - 21 * HOUR).toISOString() });
    vi.mocked(uploadSinBackup).mockResolvedValue({ backup: { name: "sin-auto-backup-test.json" }, created: true } as never);
    render(<SinAutoBackup />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(uploadSinBackup).toHaveBeenCalledTimes(1);
    expect(uploadSinBackup).toHaveBeenCalledWith("users/1", true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_INTERVAL * 4);
    });
    expect(uploadSinBackup).toHaveBeenCalledTimes(1);
  });

  it("does not start a second upload while one is in flight", async () => {
    writeSinAutoBackupStatus("users/1", { lastSuccessAt: new Date(Date.now() - 21 * HOUR).toISOString() });
    vi.mocked(uploadSinBackup).mockReturnValue(new Promise(() => {}) as never);
    render(<SinAutoBackup />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_INTERVAL * 3);
    });
    expect(uploadSinBackup).toHaveBeenCalledTimes(1);
  });

  it("backs up without a reload once the interval elapses in a long-lived tab", async () => {
    writeSinAutoBackupStatus("users/1", { lastSuccessAt: new Date(Date.now() - 19 * HOUR).toISOString() });
    vi.mocked(uploadSinBackup).mockResolvedValue({ backup: { name: "sin-auto-backup-test.json" }, created: true } as never);
    render(<SinAutoBackup />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(uploadSinBackup).not.toHaveBeenCalled();
    // Two hours later the 20h interval has elapsed; the periodic check must pick it up.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * HOUR);
    });
    expect(uploadSinBackup).toHaveBeenCalledTimes(1);
  });
});
