/**
 * Expenses entered without internet wait here (localStorage) and are sent when the
 * connection comes back. Each entry carries what is needed to price it later:
 * the trip currency and the card fees in force when it was typed.
 * Each entry belongs to the account that typed it: only that account sees and sends it.
 */
import { deviceOwner, onDeviceOwnerChange } from "./device-owner";

export type PendingExpense = {
  id: string;
  userId: string;
  tripId: string;
  tripCurrency: string;
  iofPct: number;
  spreadPct: number;
  row: Record<string, unknown>;
  createdAt: number;
};

const KEY = "rumo:pending-expenses";
const listeners = new Set<() => void>();

function safeRead(): PendingExpense[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as PendingExpense[]) : [];
  } catch {
    return [];
  }
}

function write(items: PendingExpense[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage full or blocked: nothing else we can do offline */
  }
  listeners.forEach((l) => l());
}

export function pendingExpenses(tripId?: string): PendingExpense[] {
  const user = deviceOwner();
  const all = safeRead().filter((p) => !!user && p.userId === user);
  return tripId ? all.filter((p) => p.tripId === tripId) : all;
}

export function enqueueExpense(entry: Omit<PendingExpense, "id" | "userId" | "createdAt">) {
  const userId = deviceOwner();
  if (!userId) throw new Error("entre na sua conta de novo");
  const item: PendingExpense = { ...entry, userId, id: crypto.randomUUID(), createdAt: Date.now() };
  write([...safeRead(), item]);
  return item;
}

export function removePending(id: string) {
  write(safeRead().filter((p) => p.id !== id));
}

/** Gastos lançados numa versão antiga do app, sem dono, ficam com a conta que está entrando. */
export function adoptUnownedExpenses(userId: string) {
  const all = safeRead();
  if (all.some((p) => !p.userId)) write(all.map((p) => (p.userId ? p : { ...p, userId })));
}

export function subscribePending(listener: () => void) {
  listeners.add(listener);
  const offOwner = onDeviceOwnerChange(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    offOwner();
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

/** Fetch failures that mean "no connection" rather than a real server error. */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = String((err as { message?: unknown } | null)?.message ?? err ?? "");
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg);
}
