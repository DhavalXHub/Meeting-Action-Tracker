"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inOrder } from "@/lib/order";
import { todayIso } from "@/lib/tasks";
import type { NotesAccess } from "@/lib/types";
import { useApp } from "./app-context";
import type { Review } from "./review";

/** A meeting that is being written or checked. */
export type Work = {
  version: 1;
  /** The id the meeting will be saved under, so that saving twice stores it once. */
  id: string;
  title: string;
  date: string;
  notes: string;
  people: string[];
  notesAccess: NotesAccess;
  /** Null until the notes have been read. */
  review: Review | null;
};

const blank = (): Work => ({ version: 1, id: crypto.randomUUID(), title: "", date: todayIso(), notes: "", people: [], notesAccess: "admins", review: null });
const isWork = (x: unknown): x is Work => typeof x === "object" && x !== null && (x as Work).version === 1;
const isEmpty = (w: Work) => !w.notes.trim() && !w.review && !w.title.trim();
const SAVE_AFTER = 1_200;

/**
 * Keeps the unfinished meeting. This tab holds a copy, so a refresh is instant and works offline;
 * the store holds another, so work can be finished later or on another device.
 */
export function useWork() {
  const { store, me } = useApp();
  const key = `mat-work-${store.workspace.id}-${me.id}`;
  const [work, setWork] = useState<Work | null>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      return isWork(saved) ? saved : null;
    } catch {
      return null;
    }
  });
  const [stored, setStored] = useState<"saved" | "saving" | "failed" | null>(null);
  /** Saves run one after another, so an older one never lands after a newer one or after the draft was deleted. */
  const keep = useMemo(() => {
    const run = inOrder();
    return (draft: Work | null) => run(() => store.saveDraft(draft));
  }, [store]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (work) return;
    let current = true;
    store.loadDraft().then(
      (draft) => current && setWork((w) => w ?? (isWork(draft) ? draft : blank())),
      () => current && setWork((w) => w ?? blank()),
    );
    return () => {
      current = false;
    };
  }, [store, work]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const change = useCallback(
    (update: Partial<Work> | ((w: Work) => Partial<Work>)) => {
      setWork((w) => {
        const before = w ?? blank();
        const next = { ...before, ...(typeof update === "function" ? update(before) : update) };
        try {
          sessionStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Storage can be full or switched off. The copy in the store is unaffected.
        }
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          setStored("saving");
          keep(isEmpty(next) ? null : next).then(
            () => setStored("saved"),
            () => setStored("failed"),
          );
        }, SAVE_AFTER);
        return next;
      });
    },
    [key, keep],
  );
  /** Forgets the work, after it was saved as a meeting or thrown away. */
  const clear = useCallback(async () => {
    clearTimeout(timer.current);
    sessionStorage.removeItem(key);
    setStored(null);
    setWork(blank());
    await keep(null).catch(() => undefined);
  }, [key, keep]);

  return { work, change, clear, stored };
}
