import { Progress } from "@/components/ui/progress";
import { formatMoney } from "@/lib/trip-utils";
import type { Trip } from "@/lib/trips-api";
import { cn } from "@/lib/utils";
import { sum, useBudget, type Line } from "./useBudget";

/**
 * "PASSAGENS · R$ 13.555 / R$ 21.000" com barra do quanto já foi pago.
 * Primeiro número: já pago; segundo: total previsto (na moeda da viagem).
 */
export function PaidProgress({ label, lines, currency, className, bare }: {
  label: string; lines: Line[]; currency: string; className?: string; bare?: boolean;
}) {
  const val = (l: Line) => l.converted ?? 0;
  const total = sum(lines.map(val));
  const paid = sum(lines.filter((l) => l.paid).map(val));
  const pct = total > 0 ? Math.min(100, (paid / total) * 100) : 0;
  const done = total > 0 && Math.round(paid * 100) >= Math.round(total * 100);
  return (
    <div className={cn(!bare && "rounded-2xl border bg-card p-4 shadow-card", className)}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
        {formatMoney(paid, currency)}
        <span className="text-base font-normal text-muted-foreground"> / {formatMoney(total, currency)}</span>
      </p>
      <Progress value={pct} aria-label={`${label}: ${Math.round(pct)}% pago`} className={cn("mt-2 h-2", done && "[&>div]:bg-success")} />
      <p className="mt-1.5 text-xs text-muted-foreground">
        {done ? "Tudo pago" : `Falta pagar ${formatMoney(total - paid, currency)}`}
      </p>
    </div>
  );
}

/** Resumo pago/previsto de uma aba (transportes, hospedagens, atividades). Some quando nada tem valor. */
export function TabPaidSummary({ trip, table, label }: { trip: Trip; table: Line["table"]; label: string }) {
  const { lines } = useBudget(trip);
  const mine = lines.filter((l) => l.table === table);
  if (!mine.length) return null;
  return <PaidProgress label={label} lines={mine} currency={trip.currency} className="mb-4" />;
}
