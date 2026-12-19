import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { migrateLegacyFiles } from "@/lib/legacy-files";

/** Viagens já conferidas nesta abertura do app. */
const checked = new Set<string>();

/** Ao abrir a viagem, passa os anexos antigos desta pessoa para o formato atual. Não desenha nada. */
export function LegacyFilesMigrator({ userId, tripId }: { userId: string; tripId: string }) {
  const qc = useQueryClient();
  useEffect(() => {
    const key = `${userId}:${tripId}`;
    if (checked.has(key)) return;
    // Com folga, para não disputar a rede com a abertura da tela.
    const timer = setTimeout(() => {
      if (!navigator.onLine) return;
      checked.add(key);
      migrateLegacyFiles(userId, tripId, import.meta.env["VITE_SUPABASE_URL"] as string | undefined)
        .then(({ changed }) => changed.forEach((t) => qc.invalidateQueries({ queryKey: ["plan", t, tripId] })))
        .catch(() => checked.delete(key));
    }, 3000);
    return () => clearTimeout(timer);
  }, [qc, userId, tripId]);
  return null;
}
