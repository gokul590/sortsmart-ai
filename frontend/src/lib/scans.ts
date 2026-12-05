"use client";

import { useCallback, useEffect, useState } from "react";

export type WasteCategory = "recyclable" | "organic" | "general";

export type ScanRecord = {
  id: string;
  category: WasteCategory;
  confidence: number;
  guidance: string;
  createdAt: string;
  filename: string;
  source: "model";
};

const HISTORY_KEY = "sortsmart.history.v1";
const CLIENT_KEY = "sortsmart.client.v1";
const EVENT_NAME = "sortsmart:history-updated";

export function readHistory(): ScanRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed as ScanRecord[] : [];
  } catch {
    return [];
  }
}

export function getClientId(): string {
  if (typeof window === "undefined") return "";
  let id = window.localStorage.getItem(CLIENT_KEY);
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(CLIENT_KEY, id);
  }
  return id;
}

export function addHistory(record: ScanRecord): void {
  if (typeof window === "undefined") return;
  const current = readHistory();
  window.localStorage.setItem(HISTORY_KEY, JSON.stringify([record, ...current].slice(0, 250)));
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function clearHistory(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(HISTORY_KEY);
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function useScanHistory() {
  const [records, setRecords] = useState<ScanRecord[]>([]);
  const refresh = useCallback(() => setRecords(readHistory()), []);

  useEffect(() => {
    refresh();
    window.addEventListener(EVENT_NAME, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(EVENT_NAME, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);

  return { records, refresh };
}
