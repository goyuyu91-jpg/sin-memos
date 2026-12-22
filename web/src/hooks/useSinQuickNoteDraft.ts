import { useCallback, useEffect, useRef, useState } from "react";
import { cacheService } from "@/components/MemoEditor/edit/services/cacheService";
import { useSinPreferences, useUpsertSinPreference } from "@/hooks/useSinPreferences";
import {
  isSinQuickNoteDraftSyncable,
  nextSinQuickNoteTimestamp,
  parseSinQuickNoteDraft,
  SIN_QUICK_NOTE_DEVICE_KEY,
  SIN_QUICK_NOTE_DRAFT_PREFERENCE_KEY,
  SIN_QUICK_NOTE_SYNC_DELAY,
  type SinQuickNoteDraftVersion,
  type SinQuickNoteSyncStatus,
  serializeSinQuickNoteDraft,
  sinQuickNoteMetaKey,
  sinQuickNoteSyncLabel,
} from "@/sinQuickNoteSync";

const DRAFT_ID = "sin-quick-note";
const DRAFT_EVENT = "sin:quick-note-draft-changed";
const EMPTY_DRAFT: SinQuickNoteDraftVersion = { content: "", updatedAt: 0, deviceId: "" };

const publishDraft = (draftKey: string, draft: SinQuickNoteDraftVersion, restored: boolean) => {
  window.dispatchEvent(new CustomEvent(DRAFT_EVENT, { detail: { draftKey, draft, restored } }));
};

/** Local-first quick-note draft with timestamped, per-account server synchronization. */
export const useSinQuickNoteDraft = (username: string) => {
  const draftKey = username ? cacheService.key(username, DRAFT_ID) : "";
  const [content, setContent] = useState("");
  const [restored, setRestored] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SinQuickNoteSyncStatus>("local");
  const contentRef = useRef("");
  const localVersionRef = useRef<SinQuickNoteDraftVersion>(EMPTY_DRAFT);
  const deviceIdRef = useRef("");
  const syncTimerRef = useRef<number | undefined>(undefined);
  const pendingSyncRef = useRef<SinQuickNoteDraftVersion | undefined>(undefined);
  const preferences = useSinPreferences();
  const upsertPreference = useUpsertSinPreference();

  const resolveDeviceId = useCallback(() => {
    if (deviceIdRef.current) return deviceIdRef.current;
    const existing = localStorage.getItem(SIN_QUICK_NOTE_DEVICE_KEY)?.trim();
    const generated = `device-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
    const deviceId = existing || generated;
    localStorage.setItem(SIN_QUICK_NOTE_DEVICE_KEY, deviceId);
    deviceIdRef.current = deviceId;
    return deviceId;
  }, []);

  const applyLocalDraft = useCallback(
    (draft: SinQuickNoteDraftVersion, isRestored: boolean) => {
      localVersionRef.current = draft;
      contentRef.current = draft.content;
      setContent(draft.content);
      setRestored(isRestored && !!draft.content.trim());
      if (!draftKey) return;
      localStorage.setItem(sinQuickNoteMetaKey(draftKey), serializeSinQuickNoteDraft(draft));
      if (draft.content.trim()) cacheService.saveNow(draftKey, { content: draft.content, attachments: [] });
      else cacheService.clear(draftKey);
    },
    [draftKey],
  );

  const flushSync = useCallback(
    async (draft: SinQuickNoteDraftVersion) => {
      if (!draftKey || !isSinQuickNoteDraftSyncable(draft.content)) {
        setSyncStatus(draft.content ? "too-large" : "local");
        return;
      }
      setSyncStatus("syncing");
      try {
        await upsertPreference.mutateAsync({ key: SIN_QUICK_NOTE_DRAFT_PREFERENCE_KEY, value: serializeSinQuickNoteDraft(draft) });
        if (localVersionRef.current.updatedAt === draft.updatedAt) setSyncStatus("synced");
      } catch {
        if (localVersionRef.current.updatedAt === draft.updatedAt) setSyncStatus("error");
      }
    },
    [draftKey, upsertPreference.mutateAsync],
  );

  const scheduleSync = useCallback(
    (draft: SinQuickNoteDraftVersion) => {
      if (!draftKey) return;
      pendingSyncRef.current = draft;
      if (!isSinQuickNoteDraftSyncable(draft.content)) {
        if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
        setSyncStatus("too-large");
        return;
      }
      setSyncStatus("syncing");
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        const next = pendingSyncRef.current;
        if (next) void flushSync(next);
      }, SIN_QUICK_NOTE_SYNC_DELAY);
    },
    [draftKey, flushSync],
  );

  useEffect(() => {
    if (!draftKey) {
      localVersionRef.current = EMPTY_DRAFT;
      contentRef.current = "";
      setContent("");
      setRestored(false);
      setSyncStatus("local");
      return;
    }
    const raw = cacheService.load(draftKey);
    const stored = parseSinQuickNoteDraft(localStorage.getItem(sinQuickNoteMetaKey(draftKey)) ?? undefined);
    const initial = stored ?? {
      content: raw,
      updatedAt: raw.trim() ? Date.now() : 0,
      deviceId: resolveDeviceId(),
    };
    applyLocalDraft(initial, true);
    setSyncStatus("loading");
  }, [draftKey, applyLocalDraft, resolveDeviceId]);

  useEffect(() => {
    if (!draftKey) return;
    const synchronize = (event: Event) => {
      const detail = (event as CustomEvent<{ draftKey: string; draft: SinQuickNoteDraftVersion; restored: boolean }>).detail;
      if (detail.draftKey !== draftKey) return;
      const current = localVersionRef.current;
      if (detail.draft.updatedAt < current.updatedAt) return;
      if (
        detail.draft.updatedAt === current.updatedAt &&
        detail.draft.content === current.content &&
        detail.draft.deviceId === current.deviceId
      ) {
        return;
      }
      applyLocalDraft(detail.draft, detail.restored);
      if (detail.draft.updatedAt > current.updatedAt) setSyncStatus("synced");
    };
    window.addEventListener(DRAFT_EVENT, synchronize);
    return () => window.removeEventListener(DRAFT_EVENT, synchronize);
  }, [draftKey, applyLocalDraft]);

  useEffect(() => {
    if (!draftKey) return;
    const flush = () => cacheService.saveNow(draftKey, { content: contentRef.current, attachments: [] });
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [draftKey]);

  useEffect(() => {
    if (!draftKey) return;
    if (preferences.isError) {
      setSyncStatus("error");
      return;
    }
    if (!preferences.data) {
      setSyncStatus("loading");
      return;
    }
    const raw = preferences.data.preferences.find((item) => item.key === SIN_QUICK_NOTE_DRAFT_PREFERENCE_KEY)?.value;
    const remote = parseSinQuickNoteDraft(raw);
    if (raw && !remote) {
      setSyncStatus("error");
      return;
    }
    const local = localVersionRef.current;
    if (remote && remote.updatedAt > local.updatedAt) {
      applyLocalDraft(remote, true);
      publishDraft(draftKey, remote, true);
      setSyncStatus("synced");
      return;
    }
    if (remote && remote.updatedAt === local.updatedAt && remote.content === local.content) {
      setSyncStatus("synced");
      return;
    }
    if (local.updatedAt > 0 || local.content.trim()) scheduleSync(local);
    else setSyncStatus("local");
  }, [draftKey, preferences.data, preferences.isError, applyLocalDraft, scheduleSync]);

  const updateContent = (next: string) => {
    if (next === contentRef.current) return;
    const version = {
      content: next,
      updatedAt: nextSinQuickNoteTimestamp(localVersionRef.current.updatedAt),
      deviceId: resolveDeviceId(),
    };
    applyLocalDraft(version, false);
    if (draftKey) publishDraft(draftKey, version, false);
    scheduleSync(version);
  };

  const clearDraft = () => {
    const version = {
      content: "",
      updatedAt: nextSinQuickNoteTimestamp(localVersionRef.current.updatedAt),
      deviceId: resolveDeviceId(),
    };
    applyLocalDraft(version, false);
    if (draftKey) publishDraft(draftKey, version, false);
    scheduleSync(version);
  };

  const retrySync = () => scheduleSync(localVersionRef.current);
  return { content, updateContent, clearDraft, restored, syncStatus, syncLabel: sinQuickNoteSyncLabel(syncStatus), retrySync };
};
