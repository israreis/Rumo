import { destinationForDay } from "./itinerary";
import type { Destination } from "./trips-api";

/** A cidade que o usuário escolheu para um dia: uma já existente na viagem ou uma nova. */
export type CityChoice = { city: string; country: string | null; timezone: string | null; currency: string | null };

type Row = { city: string; country: string | null; timezone: string | null; currency: string | null; arrival_date: string; departure_date: string; position: number };
export type DestPlan = {
  updates: (Row & { id: string })[];
  inserts: Row[];
  deletes: string[];
};

const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
export const cityKey = (c: { city: string; country: string | null }) => `${norm(c.city)}|${norm(c.country)}`;


/**
 * Troca a cidade de um dia do roteiro e recalcula as datas dos destinos da viagem.
 *
 * Cada dia pertence à cidade que `destinationForDay` aponta. O dia escolhido passa para a nova
 * cidade e os dias são reagrupados em trechos seguidos da mesma cidade. Cada trecho vira um destino:
 * chegada no primeiro dia e saída no dia em que o próximo trecho começa (o dia de deslocamento,
 * como a viagem já usa), ou no último dia, se não houver próximo. Linhas existentes são reaproveitadas
 * pela ordem; trechos a mais viram destinos novos; cidades que ficaram sem dias saem da viagem.
 * Destinos sem data e dias sem cidade ficam como estão.
 */
export function planDayCity(days: string[], dests: Destination[], day: string, choice: CityChoice): DestPlan {
  const byKey = new Map<string, CityChoice>();
  for (const d of dests) if (!byKey.has(cityKey(d))) byKey.set(cityKey(d), { city: d.city, country: d.country ?? null, timezone: d.timezone ?? null, currency: d.currency ?? null });
  const target = cityKey(choice);
  if (!byKey.has(target)) byKey.set(target, choice);

  const assign = days.map((d) => (d === day ? target : (() => { const x = destinationForDay(d, dests); return x ? cityKey(x) : null; })()));

  // trechos seguidos da mesma cidade
  const runs: { key: string; start: number; end: number }[] = [];
  assign.forEach((k, i) => {
    if (!k) return;
    const last = runs[runs.length - 1];
    if (last && last.key === k && last.end === i - 1) last.end = i;
    else runs.push({ key: k, start: i, end: i });
  });

  const pool = new Map<string, Destination[]>();
  const dated = dests.filter((d) => d.arrival_date);
  for (const d of [...dated].sort((a, b) => (a.arrival_date! < b.arrival_date! ? -1 : 1))) {
    const k = cityKey(d);
    pool.set(k, [...(pool.get(k) ?? []), d]);
  }

  const plan: DestPlan = { updates: [], inserts: [], deletes: [] };
  runs.forEach((r, i) => {
    const info = byKey.get(r.key)!;
    const next = runs[i + 1];
    const arrival = days[r.start]!;
    const departure = next && next.start === r.end + 1 ? days[next.start]! : days[r.end]!;
    const row: Row = { city: info.city, country: info.country, timezone: info.timezone, currency: info.currency, arrival_date: arrival, departure_date: departure, position: i };
    const reuse = pool.get(r.key)?.shift();
    if (reuse?.id) plan.updates.push({ ...row, city: reuse.city, country: reuse.country ?? null, timezone: reuse.timezone ?? null, currency: reuse.currency ?? null, id: reuse.id });
    else plan.inserts.push(row);
  });
  for (const left of pool.values()) for (const d of left) if (d.id) plan.deletes.push(d.id);
  return plan;
}

