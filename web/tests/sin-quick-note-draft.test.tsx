import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheService } from "@/components/MemoEditor/edit/services/cacheService";
import { useSinQuickNoteDraft } from "@/hooks/useSinQuickNoteDraft";
import { parseSinQuickNoteDraft, SIN_QUICK_NOTE_DRAFT_PREFERENCE_KEY, serializeSinQuickNoteDraft } from "@/sinQuickNoteSync";

const mockPreferenceState = vi.hoisted(() => ({
  preferences: [] as { key: string; value: string }[],
  isError: false,
}));
const mockUpsert = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useSinPreferences", () => ({
  useSinPreferences: () => ({ data: mockPreferenceState, isError: mockPreferenceState.isError }),
  useUpsertSinPreference: () => ({ mutateAsync: mockUpsert }),
}));

const keyFor = (username: string) => cacheService.key(username, "sin-quick-note");

describe("useSinQuickNoteDraft", () => {
  beforeEach(() => {
    localStorage.clear();
    cacheService.clearAll();
    vi.useFakeTimers();
    mockPreferenceState.preferences = [];
    mockPreferenceState.isError = false;
    mockUpsert.mockReset();
    mockUpsert.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cacheService.clearAll();
    localStorage.clear();
    vi.useRealTimers();
  });

  it("restores an unfinished local draft and keeps the legacy cache untouched", () => {
    cacheService.saveNow(keyFor("users/a"), { content: "尚未保存的记录", attachments: [] });
    const { result } = renderHook(() => useSinQuickNoteDraft("users/a"));
    expect(result.current.content).toBe("尚未保存的记录");
    expect(result.current.restored).toBe(true);
    expect(result.current.syncStatus).not.toBe("error");
  });

  it("schedules a server sync for local edits and serializes a valid version", async () => {
    const { result } = renderHook(() => useSinQuickNoteDraft("users/a"));
    act(() => result.current.updateContent("新的草稿"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(result.current.syncStatus).toBe("synced");
    const input = mockUpsert.mock.calls[0][0] as { key: string; value: string };
    expect(input.key).toBe(SIN_QUICK_NOTE_DRAFT_PREFERENCE_KEY);
    expect(parseSinQuickNoteDraft(input.value)?.content).toBe("新的草稿");
    expect(parseSinQuickNoteDraft(input.value)?.deviceId).toBeTruthy();
    expect(parseSinQuickNoteDraft(input.value)?.updatedAt).toBeGreaterThanOrEqual(1);
  });

  it("clears the draft locally and on the server after a successful save", async () => {
    const { result } = renderHook(() => useSinQuickNoteDraft("users/a"));
    act(() => result.current.updateContent("同步草稿"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    act(() => result.current.clearDraft());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    expect(result.current.content).toBe("");
    expect(cacheService.load(keyFor("users/a"))).toBe("");
    expect(mockUpsert).toHaveBeenCalledTimes(2);
    const cleared = parseSinQuickNoteDraft((mockUpsert.mock.calls[1][0] as { value: string }).value);
    expect(cleared?.content).toBe("");
    expect(cleared?.updatedAt).toBeGreaterThan(0);
  });

  it("restores a newer remote draft without overwriting it with the local version", async () => {
    const remote = { content: "来自另一台设备", updatedAt: Date.now(), deviceId: "device-remote" };
    mockPreferenceState.preferences = [{ key: SIN_QUICK_NOTE_DRAFT_PREFERENCE_KEY, value: serializeSinQuickNoteDraft(remote) }];
    const { result } = renderHook(() => useSinQuickNoteDraft("users/a"));
    expect(result.current.content).toBe("来自另一台设备");
    expect(result.current.restored).toBe(true);
    expect(result.current.syncStatus).toBe("synced");
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("keeps accounts isolated while syncing only the active draft", async () => {
    cacheService.saveNow(keyFor("users/a"), { content: "A 的草稿", attachments: [] });
    const { result, unmount } = renderHook(() => useSinQuickNoteDraft("users/b"));
    expect(result.current.content).toBe("");
    act(() => result.current.updateContent("B 的草稿"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    expect(cacheService.load(keyFor("users/a"))).toBe("A 的草稿");
    expect(cacheService.load(keyFor("users/b"))).toBe("B 的草稿");
    unmount();
  });

  it("synchronizes the overview and palette, including save cleanup", async () => {
    const { result, unmount } = renderHook(() => ({
      overview: useSinQuickNoteDraft("users/a"),
      palette: useSinQuickNoteDraft("users/a"),
    }));
    act(() => result.current.palette.updateContent("同步草稿"));
    expect(result.current.overview.content).toBe("同步草稿");

    act(() => result.current.palette.clearDraft());
    expect(result.current.overview.content).toBe("");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    expect(cacheService.load(keyFor("users/a"))).toBe("");
    unmount();
  });
});
