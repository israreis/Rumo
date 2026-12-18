import type { QueryClient } from "@tanstack/react-query";
import { claimDevice, releaseDevice } from "./device-owner";
import { adoptUnownedExpenses } from "./offline-queue";
import { clearPersistedQueryCache, restoreQueryCache } from "./query-persist";

/** Prepara o aparelho para esta conta: apaga o que era de outra e recupera o que é dela. */
export const enterAccount = (qc: QueryClient, userId: string) =>
  claimDevice(userId, {
    qc,
    clear: clearPersistedQueryCache,
    restore: (id) => { restoreQueryCache(qc, id); adoptUnownedExpenses(id); },
  });

export const leaveAccount = (qc: QueryClient) => releaseDevice({ qc, clear: clearPersistedQueryCache });
