import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, string | null>;
const st = vi.hoisted(() => ({
  rows: {} as Record<string, Record<string, string | null>[]>,
  files: {} as Record<string, number>,
  fail: { upload: false, update: false, select: false, beforeUpdate: undefined as undefined | (() => void) },
}));

vi.mock("@/integrations/supabase/client", () => {
  const from = (t: string) => {
    const f: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    const q = {
      select: () => q, limit: () => q,
      update: (p: Row) => { patch = p; return q; },
      eq: (k: string, v: string) => { f.push((r) => r[k] === v); return q; },
      like: (k: string, v: string) => { const s = v.replace(/%/g, ""); f.push((r) => v.startsWith("%") ? !!r[k]?.includes(s) : !!r[k]?.startsWith(s)); return q; },
      then: (ok: (v: unknown) => void) => {
        if (patch && st.fail.beforeUpdate) st.fail.beforeUpdate();
        if (patch ? st.fail.update : st.fail.select) return ok({ data: null, error: { message: "x" } });
        const hit = (st.rows[t] ?? []).filter((r) => f.every((x) => x(r)));
        if (patch) hit.forEach((r) => Object.assign(r, patch));
        ok({ data: hit.map((r) => ({ ...r })), error: null });
      },
    };
    return q;
  };
  const bucket = {
    upload: async (p: string) => {
      if (st.fail.upload) return { error: { message: "falhou" } };
      if (st.files[p]) return { error: { message: "The resource already exists" } };
      st.files[p] = Date.now();
      return { error: null };
    },
    list: async (dir: string) => ({ error: null, data: Object.entries(st.files).filter(([p]) => p.startsWith(`${dir}/`)).map(([p, at]) => ({ id: p, name: p.slice(dir.length + 1), created_at: new Date(at).toISOString() })) }),
    remove: async (ps: string[]) => { ps.forEach((p) => delete st.files[p]); return { error: null }; },
  };
  return { supabase: { from, storage: { from: () => bucket } } };
});

import { GRACE_MS, legacyPath, migrateLegacyFiles } from "./legacy-files";

const P = "https://projeto.supabase.co";
const ANA = "aaaaaaaa-0000-4000-8000-000000000000", BIA = "bbbbbbbb-0000-4000-8000-000000000000";
const T = "cccccccc-0000-4000-8000-000000000000", F = "11111111-1111-4111-8111-111111111111";
const link = (user: string, folder = "attachments", ext = "pdf") => `${P}/storage/v1/object/sign/media/${user}/${folder}/${F}.${ext}?token=x`;
const OLD = `${ANA}/attachments/${F}.pdf`, NEW = `${ANA}/trips/${T}/${F}.pdf`, REF = `storage://media/${NEW}`;
const run = (now?: number) => migrateLegacyFiles(ANA, T, P, now);
const later = () => Date.now() + GRACE_MS + 60_000;
const url = () => st.rows["transports"]![0]!["attachment_url"];

beforeEach(() => {
  st.rows = { transports: [{ id: "1", trip_id: T, attachment_url: link(ANA) }] };
  st.files = { [OLD]: 1 };
  st.fail = { upload: false, update: false, select: false, beforeUpdate: undefined };
  vi.stubGlobal("fetch", vi.fn(async () => new Response("%PDF-1.7")));
});
afterEach(() => vi.unstubAllGlobals());

describe("legacyPath", () => {
  it("só reconhece anexos e recibos do próprio usuário neste projeto", () => {
    expect(legacyPath(link(ANA), ANA, P)).toEqual({ id: F, ext: "pdf" });
    expect(legacyPath(link(ANA, "receipts", "JPG"), ANA, P)).toEqual({ id: F, ext: "jpg" });
    for (const u of [link(BIA), link(ANA, "avatars"), link(ANA, "covers"), REF, link(ANA).replace(P, "https://mal.example"), null]) expect(legacyPath(u, ANA, P)).toBeNull();
  });
});

describe("migrateLegacyFiles", () => {
  it("copia, troca a referência e guarda o original durante a espera", async () => {
    expect(await run()).toEqual({ changed: ["transports"], removed: 0 });
    expect(url()).toBe(REF);
    expect(Object.keys(st.files).sort()).toEqual([OLD, NEW].sort());
  });

  it("apaga o original depois de uma semana, e só ele", async () => {
    const outro = `${ANA}/attachments/22222222-2222-4222-8222-222222222222.pdf`;
    st.files[outro] = 1;
    await run();
    expect((await run(later())).removed).toBe(1);
    expect(Object.keys(st.files).sort()).toEqual([NEW, outro].sort());
  });

  it("não toca em nada se a cópia ou o download falhar", async () => {
    st.fail.upload = true;
    await run(later());
    expect(url()).toBe(link(ANA));
    st.fail.upload = false;
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 400 })));
    await run(later());
    expect(url()).toBe(link(ANA));
    expect(Object.keys(st.files)).toEqual([OLD]);
  });

  it("se a viagem não puder ser atualizada, mantém o original e conclui na próxima vez", async () => {
    st.fail.update = true;
    await run();
    expect((await run(later())).removed).toBe(0);
    expect(url()).toBe(link(ANA));
    expect(st.files[OLD]).toBeTruthy();
    st.fail.update = false;
    await run();
    expect(url()).toBe(REF);
  });

  it("não desfaz uma troca de arquivo feita no meio", async () => {
    st.fail.beforeUpdate = () => { st.rows["transports"]![0]!["attachment_url"] = "storage://novo"; };
    expect((await run()).changed).toEqual([]);
    expect(url()).toBe("storage://novo");
  });

  it("se uma tela antiga gravar o endereço antigo de volta, migra de novo sem perder o arquivo", async () => {
    await run();
    st.rows["transports"]![0]!["attachment_url"] = link(ANA);
    st.fail.update = true;
    expect((await run(later())).removed).toBe(0);
    st.fail.update = false;
    await run();
    expect(url()).toBe(REF);
  });

  it("não apaga o original usado em outra viagem, nem quando não consegue conferir", async () => {
    st.rows["expenses"] = [{ id: "9", trip_id: "outra", receipt_url: link(ANA) }];
    await run();
    expect((await run(later())).removed).toBe(0);
    st.rows["expenses"] = [];
    st.fail.select = true;
    expect((await run(later())).removed).toBe(0);
    expect(st.files[OLD]).toBeTruthy();
  });

  it("deixa os arquivos de outras pessoas para elas", async () => {
    st.rows["transports"]![0]!["attachment_url"] = link(BIA);
    expect(await run(later())).toEqual({ changed: [], removed: 0 });
    expect(url()).toBe(link(BIA));
  });
});
