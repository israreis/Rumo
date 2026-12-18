import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { enterAccount, leaveAccount } from "./session-data";
import { enqueueExpense, isNetworkError, pendingExpenses, removePending, subscribePending } from "./offline-queue";

describe("offline expense queue", () => {
  const qc = new QueryClient();
  beforeEach(async () => { await leaveAccount(qc); localStorage.clear(); await enterAccount(qc, "ana"); });

  it("stores, filters by trip, notifies and removes", () => {
    const seen = vi.fn();
    const off = subscribePending(seen);
    const a = enqueueExpense({ tripId: "t1", tripCurrency: "BRL", iofPct: 3.5, spreadPct: 4, row: { amount: 10, currency: "EUR" } });
    enqueueExpense({ tripId: "t2", tripCurrency: "BRL", iofPct: 0, spreadPct: 0, row: { amount: 5 } });
    expect(pendingExpenses()).toHaveLength(2);
    expect(pendingExpenses("t1").map((p) => p.id)).toEqual([a.id]);
    removePending(a.id);
    expect(pendingExpenses("t1")).toHaveLength(0);
    expect(seen).toHaveBeenCalledTimes(3);
    off();
  });

  it("shows and sends only what the signed-in account typed, and keeps the rest for its owner", async () => {
    const e = { tripId: "t1", tripCurrency: "BRL", iofPct: 0, spreadPct: 0, row: { amount: 1 } };
    const a = enqueueExpense(e);
    await enterAccount(qc, "bia");
    expect(pendingExpenses()).toHaveLength(0);
    enqueueExpense(e);
    await leaveAccount(qc);
    expect(pendingExpenses()).toHaveLength(0);
    expect(() => enqueueExpense(e)).toThrow();
    await enterAccount(qc, "ana");
    expect(pendingExpenses().map((p) => p.id)).toEqual([a.id]);
  });

  it("gives expenses from an older app version to the account signing in", async () => {
    await leaveAccount(qc);
    localStorage.setItem("rumo:pending-expenses", JSON.stringify([{ id: "x", tripId: "t1", row: {} }]));
    await enterAccount(qc, "ana");
    expect(pendingExpenses()[0]?.userId).toBe("ana");
  });

  it("recognises connection failures", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError({ message: "Load failed" })).toBe(true);
    expect(isNetworkError(new Error("duplicate key value"))).toBe(false);
  });
});
