import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, MapPin, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { COUNTRY_NAMES, countryInfo } from "@/lib/countries";
import { cityKey, planDayCity, type CityChoice, type DestPlan } from "@/lib/day-city";
import { applyDestPlan, type Destination, type Trip } from "@/lib/trips-api";
import { cn } from "@/lib/utils";

/**
 * Cidade do dia no cabeçalho do Roteiro. Quem pode editar troca a cidade ali mesmo;
 * as datas dos destinos da viagem são recalculadas (src/lib/day-city.ts).
 */
export function DayCityPicker({ trip, day, days, current, canEdit }: {
  trip: Trip; day: string; days: string[]; current: Destination | null; canEdit: boolean;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ plan: DestPlan; choice: CityChoice; removed: string[] } | null>(null);

  const label = current ? current.city : "Definir cidade";
  if (!canEdit) {
    return current ? <span className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="size-3.5" />{current.city}</span> : null;
  }

  const dests = trip.trip_destinations;
  const cities: CityChoice[] = [];
  for (const d of dests) if (!cities.some((c) => cityKey(c) === cityKey(d))) cities.push({ city: d.city, country: d.country ?? null, timezone: d.timezone ?? null, currency: d.currency ?? null });

  function reset() { setAdding(false); setCity(""); setCountry(""); setPending(null); }

  function choose(choice: CityChoice) {
    if (current && cityKey(current) === cityKey(choice)) { setOpen(false); return; }
    const plan = planDayCity(days, dests, day, choice);
    const removed = dests.filter((d) => d.id && plan.deletes.includes(d.id)).map((d) => d.city);
    const kept = new Set([...plan.updates.map((u) => cityKey(u)), ...plan.inserts.map((i) => cityKey(i))]);
    const gone = [...new Set(removed)].filter((c) => !dests.some((d) => d.city === c && kept.has(cityKey(d))));
    if (gone.length) { setPending({ plan, choice, removed: gone }); return; }
    void apply(plan, choice);
  }

  async function apply(plan: DestPlan, choice: CityChoice) {
    setBusy(true);
    try {
      await applyDestPlan(trip.id, plan);
      await Promise.all([qc.invalidateQueries({ queryKey: ["trips", trip.id] }), qc.invalidateQueries({ queryKey: ["trips"], exact: true })]);
      toast.success(`Dia passou para ${choice.city}`);
      setOpen(false);
      reset();
    } catch {
      toast.error("Não foi possível trocar a cidade.");
    } finally {
      setBusy(false);
    }
  }

  function addNew() {
    const c = city.trim();
    if (!c) return;
    const info = countryInfo(country);
    choose({ city: c, country: country.trim() || null, timezone: info?.tz ?? current?.timezone ?? null, currency: info?.currency ?? null });
  }

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Cidade do dia: ${label}. Trocar`}
          className={cn("flex items-center gap-1 rounded-full px-2 py-0.5 text-sm transition-colors hover:bg-accent hover:text-foreground", current ? "text-muted-foreground" : "border border-dashed text-muted-foreground")}>
          <MapPin className="size-3.5" />{label}<ChevronDown className="size-3 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        {pending ? (
          <div className="space-y-3 p-1 text-sm">
            <p><b>{pending.removed.join(", ")}</b> {pending.removed.length > 1 ? "ficam" : "fica"} sem nenhum dia e {pending.removed.length > 1 ? "saem" : "sai"} da viagem.</p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setPending(null)} disabled={busy}>Voltar</Button>
              <Button size="sm" onClick={() => apply(pending.plan, pending.choice)} disabled={busy}>Trocar mesmo assim</Button>
            </div>
          </div>
        ) : (
          <>
            <p className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cidade neste dia</p>
            <ul>
              {cities.map((c) => {
                const on = !!current && cityKey(current) === cityKey(c);
                return (
                  <li key={cityKey(c)}>
                    <button type="button" disabled={busy} onClick={() => choose(c)}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent disabled:opacity-50">
                      <Check className={cn("size-4 shrink-0", on ? "text-primary" : "invisible")} />
                      <span className="min-w-0 flex-1 truncate">{c.city}{c.country && <span className="text-muted-foreground"> · {c.country}</span>}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {adding ? (
              <form className="mt-2 space-y-2 border-t p-2" onSubmit={(e) => { e.preventDefault(); addNew(); }}>
                <Input autoFocus placeholder="Cidade" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Nova cidade" />
                <Input placeholder="País (opcional)" list="day-city-countries" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="País" />
                <datalist id="day-city-countries">{COUNTRY_NAMES.map((n) => <option key={n} value={n} />)}</datalist>
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>Cancelar</Button>
                  <Button type="submit" size="sm" disabled={busy || !city.trim()}>Usar esta cidade</Button>
                </div>
              </form>
            ) : (
              <button type="button" onClick={() => setAdding(true)}
                className="mt-1 flex w-full items-center gap-2 rounded-md border-t px-2 pb-1.5 pt-2.5 text-left text-sm text-primary hover:bg-accent">
                <Plus className="size-4" /> Outra cidade
              </button>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
