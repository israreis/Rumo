import { supabase } from "@/integrations/supabase/client";
import { fileRef, isProjectFileUrl, sniffFileType } from "./safe-file";

/**
 * Migra anexos e recibos antigos (link de 10 anos gravado no banco) para o formato atual
 * ({userId}/trips/{tripId}/, link curto). Cada pessoa migra só os arquivos que ela enviou, ao
 * abrir a viagem, porque só ela pode ler, gravar e apagar na própria pasta.
 *
 * Nada se perde no caminho: copia, troca a referência na viagem e só apaga o original depois
 * de uma semana, quando ninguém mais aponta para ele. A espera cobre quem estava com uma tela
 * antiga aberta e salvou o endereço antigo de volta (a próxima abertura migra de novo).
 * A cópia mantém o nome (uuid) do original; é assim que a limpeza sabe que ela existe.
 */
export const LEGACY_SOURCES = [
  ["traveler_documents", "attachment_url"],
  ["transports", "attachment_url"],
  ["lodgings", "attachment_url"],
  ["activities", "attachment_url"],
  ["expenses", "receipt_url"],
] as const;
export const GRACE_MS = 7 * 24 * 3600_000;
const FOLDERS = ["attachments", "receipts"] as const;
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";

/** Caminho do arquivo antigo, se for deste projeto e da pasta deste usuário. */
export function legacyPath(url: string | null, userId: string, projectUrl: string | undefined) {
  if (!url || !isProjectFileUrl(url, projectUrl)) return null;
  let path: string;
  try { path = decodeURIComponent(new URL(url).pathname); } catch { return null; }
  const m = new RegExp(`/object/sign/media/(${UUID})/(?:attachments|receipts)/(${UUID})\\.([^/]+)$`).exec(path);
  if (!m || m[1] !== userId) return null;
  const ext = m[3]!.toLowerCase();
  return { id: m[2]!, ext: /^[a-z0-9]{1,5}$/.test(ext) ? ext : "bin" };
}

// As tabelas variam em tempo de execução; os tipos gerados não cobrem esse uso.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => supabase.from(name as never) as any;
const media = () => supabase.storage.from("media");

/** Copia um arquivo antigo e troca a referência. Devolve true se a linha mudou. */
async function migrateOne(t: string, col: string, row: { id: string; url: string }, userId: string, tripId: string, file: { id: string; ext: string }) {
  // Baixa pelo link gravado (e não pelo caminho): um endereço forjado por outra pessoa, sem
  // assinatura válida, não faz o app copiar um arquivo seu para a viagem dela.
  const r = await fetch(row.url, { credentials: "omit" });
  if (!r.ok) return false;
  const bytes = await r.arrayBuffer();
  if (!bytes.byteLength) return false;
  const type = sniffFileType(new Uint8Array(bytes)) ?? "application/octet-stream";
  const path = `${userId}/trips/${tripId}/${file.id}.${file.ext}`;
  const { error } = await media().upload(path, new Blob([bytes], { type }), { contentType: type });
  // Já existe: cópia de uma tentativa anterior ou de outro aparelho.
  if (error && !/exists|duplicate/i.test(error.message)) return false;
  const { data, error: e2 } = await table(t).update({ [col]: fileRef(path) }).eq("id", row.id).eq(col, row.url).select("id");
  return !e2 && data?.length === 1;
}

/** Nenhuma linha que a pessoa enxerga aponta para o arquivo antigo? Na dúvida (erro), responde que não. */
async function unreferenced(path: string) {
  const found = await Promise.all(LEGACY_SOURCES.map(([t, col]) => table(t).select("id").like(col, `%${path}%`).limit(1)));
  return found.every((f) => !f.error && Array.isArray(f.data) && f.data.length === 0);
}

/** Apaga originais que já têm cópia nesta viagem há mais de uma semana e que ninguém mais usa. */
async function sweep(userId: string, tripId: string, now: number) {
  const { data: copies, error } = await media().list(`${userId}/trips/${tripId}`, { limit: 1000 });
  if (error || !copies?.length) return 0;
  const ready = new Set(copies.filter((c) => c.created_at && now - Date.parse(c.created_at) > GRACE_MS).map((c) => c.name.split(".")[0]));
  if (!ready.size) return 0;
  let removed = 0;
  for (const folder of FOLDERS) {
    const { data: old } = await media().list(`${userId}/${folder}`, { limit: 1000 });
    for (const f of old ?? []) {
      const id = f.name.split(".")[0]!;
      if (!f.id || !ready.has(id) || !(await unreferenced(`${userId}/${folder}/${id}`))) continue;
      const { error: e } = await media().remove([`${userId}/${folder}/${f.name}`]);
      if (!e) removed++;
    }
  }
  return removed;
}

/** Migra os arquivos desta pessoa nesta viagem. Devolve as tabelas alteradas e quantos originais apagou. */
export async function migrateLegacyFiles(userId: string, tripId: string, projectUrl: string | undefined, now = Date.now()) {
  const changed = new Set<string>();
  for (const [t, col] of LEGACY_SOURCES) {
    const { data, error } = await table(t).select(`id, ${col}`).eq("trip_id", tripId).like(col, "http%");
    if (error) continue;
    for (const r of (data ?? []) as Record<string, string>[]) {
      const url = r[col]!;
      const file = legacyPath(url, userId, projectUrl);
      if (!file) continue;
      try { if (await migrateOne(t, col, { id: r["id"]!, url }, userId, tripId, file)) changed.add(t); } catch { /* tenta de novo na próxima abertura */ }
    }
  }
  let removed = 0;
  try { removed = await sweep(userId, tripId, now); } catch { /* idem */ }
  return { changed: [...changed], removed };
}
