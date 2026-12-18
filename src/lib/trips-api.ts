import { fileRef } from "@/lib/safe-file";
import { supabase } from "@/integrations/supabase/client";
import type { TripStatus } from "./trip-utils";
import type { DestPlan } from "./day-city";

export type Destination = {
  id?: string;
  city: string;
  country: string | null;
  arrival_date: string | null;
  departure_date: string | null;
  timezone?: string | null;
  currency?: string | null;
};
export type Traveler = { id?: string; name: string; email: string | null };
export type Trip = {
  id: string;
  owner_id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  travelers_count: number;
  currency: string;
  budget: number | null;
  cover_url: string | null;
  status_override: TripStatus | null;
  iof_pct: number;
  card_spread_pct: number;
  public_token?: string | null;
  trip_destinations: Destination[];
  trip_travelers: Traveler[];
};
export type TripInput = Omit<Trip, "id" | "owner_id" | "public_token" | "trip_destinations" | "trip_travelers"> & {
  destinations: Destination[];
  travelers: Traveler[];
};

const SELECT =
  "*, trip_destinations(id, city, country, arrival_date, departure_date, timezone, currency, position), trip_travelers(id, name, email, position)";

function sortChildren(t: any): Trip {
  t.trip_destinations?.sort((a: any, b: any) => a.position - b.position);
  t.trip_travelers?.sort((a: any, b: any) => a.position - b.position);
  return t as Trip;
}

export async function listTrips(): Promise<Trip[]> {
  const { data, error } = await supabase
    .from("trips")
    .select(SELECT)
    .order("start_date", { ascending: true, nullsFirst: false });
  if (error) throw error;
  return (data ?? []).map(sortChildren);
}

export async function getTrip(id: string): Promise<Trip | null> {
  const { data, error } = await supabase.from("trips").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? sortChildren(data) : null;
}

/**
 * Sincroniza destinos e viajantes com o formulário SEM recriar as linhas que já existem.
 * Antes apagava tudo e inseria de novo: os ids mudavam a cada edição da viagem e o
 * ON DELETE CASCADE de traveler_documents apagava os documentos; gastos perdiam "pago por".
 * Agora só some quem foi removido no formulário.
 */
async function replaceChildren(tripId: string, input: Pick<TripInput, "destinations" | "travelers">) {
  const dests = input.destinations
    .filter((d) => d.city.trim())
    .map((d, i) => ({
      id: d.id,
      trip_id: tripId,
      city: d.city.trim(),
      country: d.country?.trim() || null,
      arrival_date: d.arrival_date || null,
      departure_date: d.departure_date || null,
      timezone: d.timezone || null,
      currency: d.currency || null,
      position: i,
    }));
  const travs = input.travelers
    .filter((t) => t.name.trim())
    .map((t, i) => ({ id: t.id, trip_id: tripId, name: t.name.trim(), email: t.email?.trim() || null, position: i }));
  await syncRows("trip_destinations", tripId, dests);
  await syncRows("trip_travelers", tripId, travs);
}

async function syncRows<T extends { id?: string | undefined }>(table: "trip_destinations" | "trip_travelers", tripId: string, rows: T[]) {
  const { data: current, error: e1 } = await supabase.from(table).select("id").eq("trip_id", tripId);
  if (e1) throw e1;
  const known = new Set((current ?? []).map((r) => r.id));
  const keep = new Set(rows.map((r) => r.id).filter((id): id is string => !!id && known.has(id)));
  const gone = [...known].filter((id) => !keep.has(id));
  if (gone.length) {
    const { error } = await supabase.from(table).delete().in("id", gone);
    if (error) throw error;
  }
  for (const r of rows.filter((r) => r.id && keep.has(r.id))) {
    const { id, ...rest } = r;
    const { error } = await supabase.from(table).update(rest as never).eq("id", id!);
    if (error) throw error;
  }
  const fresh = rows.filter((r) => !r.id || !keep.has(r.id)).map(({ id: _id, ...rest }) => rest);
  if (fresh.length) {
    const { error } = await supabase.from(table).insert(fresh as never);
    if (error) throw error;
  }
}

function tripRow(input: TripInput) {
  const { destinations: _d, travelers: _t, ...row } = input;
  // Orçamento zerado/apagado = sem orçamento-limite.
  return { ...row, budget: row.budget ? row.budget : null, start_date: row.start_date || null, end_date: row.end_date || null };
}

export async function saveTrip(input: TripInput, id?: string): Promise<string> {
  if (id) {
    const { error } = await supabase.from("trips").update(tripRow(input)).eq("id", id);
    if (error) throw error;
    await replaceChildren(id, input);
    return id;
  }
  const { data: u } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("trips")
    .insert({ ...tripRow(input), owner_id: u.user!.id })
    .select("id")
    .single();
  if (error) throw error;
  await replaceChildren(data.id, input);
  return data.id;
}

export async function duplicateTrip(trip: Trip): Promise<string> {
  return saveTrip({
    name: `${trip.name} (cópia)`,
    start_date: trip.start_date,
    end_date: trip.end_date,
    travelers_count: trip.travelers_count,
    currency: trip.currency,
    budget: trip.budget,
    cover_url: trip.cover_url,
    status_override: null,
    iof_pct: trip.iof_pct,
    card_spread_pct: trip.card_spread_pct,
    destinations: trip.trip_destinations.map(({ id: _i, ...d }) => d),
    travelers: trip.trip_travelers.map(({ id: _i, ...t }) => t),
  });
}

export async function deleteTrip(id: string) {
  const { error } = await supabase.from("trips").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Anexo de viagem (documento, passagem, recibo). Fica em {userId}/trips/{tripId}/ e devolve só a
 * referência: quem abre pede um link curto, liberado apenas para quem ainda é membro da viagem.
 */
export async function uploadTripFile(file: File, tripId: string): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  const ext = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1]?.toLowerCase() ?? "bin";
  const path = `${u.user!.id}/trips/${tripId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("media").upload(path, file, { contentType: file.type });
  if (error) throw error;
  return fileRef(path);
}

/** Capas e fotos de perfil: pasta do usuário, com link de longa duração (aparecem no link público). */
export async function uploadImage(file: File, folder: string): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  const ext = file.name.split(".").pop() || "jpg";
  const path = `${u.user!.id}/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("media").upload(path, file, { contentType: file.type });
  if (error) throw error;
  const { data, error: e2 } = await supabase.storage
    .from("media")
    .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
  if (e2) throw e2;
  return data.signedUrl;
}

const shiftDay = (d: string, n: number) => {
  const [y = 1970, m = 1, day = 1] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
};

/**
 * Acrescenta (+1) ou tira (-1) um dia no início ou no fim da viagem, direto do roteiro.
 * Os destinos acompanham: o primeiro/último que tocava a borda passa a cobrir o novo dia,
 * e nenhum destino fica com datas fora da viagem.
 */
export async function changeTripDays(trip: Trip, edge: "start" | "end", delta: 1 | -1) {
  if (!trip.start_date || !trip.end_date) return;
  const start = edge === "start" ? shiftDay(trip.start_date, -delta) : trip.start_date;
  const end = edge === "end" ? shiftDay(trip.end_date, delta) : trip.end_date;
  if (start > end) return;
  const { error } = await supabase.from("trips").update({ start_date: start, end_date: end }).eq("id", trip.id);
  if (error) throw error;
  await Promise.all(trip.trip_destinations.map(async (d) => {
    if (!d.id) return;
    let a = d.arrival_date, dep = d.departure_date;
    if (edge === "start" && delta === 1 && a === trip.start_date) a = start;
    if (edge === "end" && delta === 1 && dep === trip.end_date) dep = end;
    if (a && a < start) a = start;
    if (dep && dep > end) dep = end;
    if (a && a > end) a = end;
    if (dep && dep < start) dep = start;
    if (a === d.arrival_date && dep === d.departure_date) return;
    const { error: e } = await supabase.from("trip_destinations").update({ arrival_date: a, departure_date: dep }).eq("id", d.id);
    if (e) throw e;
  }));
}

/**
 * Grava o resultado de `planDayCity` (src/lib/day-city.ts): atualiza, cria e remove destinos.
 * Tudo vai em paralelo (uma ida à rede no lugar de uma por destino); só linhas que mudaram são enviadas.
 */
export async function applyDestPlan(tripId: string, plan: DestPlan, before: Destination[] = []) {
  const same = (u: DestPlan["updates"][number]) => {
    const b = before.find((d) => d.id === u.id) as (Destination & { position?: number }) | undefined;
    return !!b && b.arrival_date === u.arrival_date && b.departure_date === u.departure_date && (b.position ?? -1) === u.position;
  };
  const jobs: PromiseLike<{ error: unknown }>[] = [];
  for (const u of plan.updates) {
    if (same(u)) continue;
    const { id, ...rest } = u;
    jobs.push(supabase.from("trip_destinations").update(rest).eq("id", id).eq("trip_id", tripId));
  }
  if (plan.inserts.length) jobs.push(supabase.from("trip_destinations").insert(plan.inserts.map((r) => ({ ...r, trip_id: tripId }))));
  if (plan.deletes.length) jobs.push(supabase.from("trip_destinations").delete().in("id", plan.deletes).eq("trip_id", tripId));
  const results = await Promise.all(jobs);
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;
}

/** Como a lista de destinos fica depois do plano — para mostrar na tela antes de o servidor responder. */
export function destinationsAfter(dests: Destination[], plan: DestPlan): Destination[] {
  const touched = new Set([...plan.updates.map((u) => u.id), ...plan.deletes]);
  const undated = dests.filter((d) => !d.id || !touched.has(d.id));
  const rows = [...plan.updates, ...plan.inserts.map((r, i) => ({ ...r, id: `tmp-${i}` }))].sort((a, b) => a.position - b.position);
  return [...rows, ...undated.filter((d) => !d.arrival_date)];
}
