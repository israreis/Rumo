import L from "leaflet";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mapLabel } from "./map-label";
import { localFileUrl, UnsafeFileError } from "./offline-files";
import { fileRef, isAppFile, isProjectFileUrl, refPath, safeAvatar, safeCover, sniffFileType } from "./safe-file";
import { QueryClient } from "@tanstack/react-query";
import { persistQueryCache } from "./query-persist";
import { enterAccount, leaveAccount } from "./session-data";

const PROJECT = "https://projeto.supabase.co";
const FILE = `${PROJECT}/storage/v1/object/sign/media/u/attachments/a.pdf?token=x`;
const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

describe("rótulo do mapa", () => {
  it("mostra o nome como texto, sem criar elementos", () => {
    const map = L.map(document.createElement("div")).setView([0, 0], 5);
    const marker = L.marker([0, 0]).bindTooltip(mapLabel(0, "<img src=x onerror=alert(1)>")).addTo(map).openTooltip();
    const el = marker.getTooltip()!.getElement()!;
    expect(el.querySelector("img")).toBeNull();
    expect(el.textContent).toBe("1. <img src=x onerror=alert(1)>");
  });
});

describe("isProjectFileUrl", () => {
  it("aceita só o Storage do projeto", () => {
    expect(isProjectFileUrl(FILE, `${PROJECT}/rest/v1/`)).toBe(true);
    for (const u of [
      "https://mal.example/storage/v1/object/sign/media/a.pdf",
      "https://projeto.supabase.co.mal.example/storage/v1/object/sign/a.pdf",
      "https://projeto.supabase.co@mal.example/storage/v1/object/sign/a.pdf",
      `${PROJECT}/rest/v1/trips?x=/storage/v1/object/sign/`,
      "javascript:alert(1)", "data:text/html,x", "a.pdf",
    ]) expect(isProjectFileUrl(u, PROJECT), u).toBe(false);
    expect(isProjectFileUrl(FILE, undefined)).toBe(false);
  });
});

describe("sniffFileType", () => {
  it("reconhece PDF e fotos pelos bytes", () => {
    expect(sniffFileType(bytes("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffFileType(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffFileType(bytes("\x89PNG\r\n\x1a\n"))).toBe("image/png");
    expect(sniffFileType(bytes("RIFF0000WEBP"))).toBe("image/webp");
    expect(sniffFileType(bytes("\0\0\0\x18ftypheic"))).toBe("image/heic");
  });
  it("recusa HTML, SVG e vazio", () => {
    for (const s of ["<!doctype html><script>1</script>", '<svg xmlns="http://www.w3.org/2000/svg"/>', ""]) expect(sniffFileType(bytes(s))).toBeNull();
  });
});

describe("localFileUrl", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  const setup = (body: string, type: string) => {
    vi.stubEnv("VITE_SUPABASE_URL", PROJECT);
    const fetcher = vi.fn(async () => new Response(bytes(body), { headers: { "content-type": type } }));
    const blobs: Blob[] = [];
    vi.stubGlobal("fetch", fetcher);
    URL.createObjectURL = (b) => { blobs.push(b as Blob); return "blob:x"; };
    return { fetcher, blobs };
  };
  it("não baixa endereços de fora", async () => {
    const { fetcher } = setup("%PDF-1.7", "application/pdf");
    await expect(localFileUrl("https://mal.example/a.pdf")).rejects.toBeInstanceOf(UnsafeFileError);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("recusa HTML disfarçado de .pdf", async () => {
    const { blobs } = setup("<script>1</script>", "application/pdf");
    await expect(localFileUrl(FILE)).rejects.toBeInstanceOf(UnsafeFileError);
    expect(blobs).toHaveLength(0);
  });
  it("fixa o tipo pelos bytes, ignorando o servidor", async () => {
    const { blobs } = setup("%PDF-1.7 <script>", "text/html");
    expect((await localFileUrl(FILE)).type).toBe("application/pdf");
    expect(blobs[0]!.type).toBe("application/pdf");
  });
});

describe("referências de anexos", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("aceita só o formato gerado pelo app", () => {
    const path = `${id}/trips/${id}/abc.pdf`;
    expect(refPath(fileRef(path))).toBe(path);
    expect(isAppFile(fileRef(path))).toBe(true);
    for (const p of [`${id}/avatars/a.png`, `${id}/trips/${id}/../../x.pdf`, `${id}/trips/${id}/a.pdf?x`, "a.pdf"]) expect(isAppFile(fileRef(p)), p).toBe(false);
  });
});

describe("foto de perfil", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("capa só carrega do Storage do projeto", () => {
    vi.stubEnv("VITE_SUPABASE_URL", PROJECT);
    expect(safeCover(FILE)).toBe(FILE);
    for (const u of ["https://mal.example/c.jpg", "//mal.example/c.jpg", null]) expect(safeCover(u)).toBeNull();
  });
  it("só carrega do Storage do projeto ou do Google", () => {
    vi.stubEnv("VITE_SUPABASE_URL", PROJECT);
    const ok = [`${PROJECT}/storage/v1/object/sign/media/u/avatars/a.png?token=x`, "https://lh3.googleusercontent.com/a/x"];
    for (const u of ok) expect(safeAvatar(u)).toBe(u);
    for (const u of ["https://mal.example/pixel.png", "https://lh3.googleusercontent.com.mal.example/x", "http://lh3.googleusercontent.com/x", null]) expect(safeAvatar(u)).toBeUndefined();
  });
});

describe("dados por conta no aparelho", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });
  const fakeCaches = (names: string[]) => {
    const set = new Set(names);
    vi.stubGlobal("caches", { keys: async () => [...set], delete: async (n: string) => set.delete(n) });
    return set;
  };
  const DATA = ["rumo-docs", "rumo-v6-data", "rumo-v6-files", "rumo-v6-static"];

  it("apaga caches e telas salvas quando entra outra conta sem 'Sair'", async () => {
    await leaveAccount(new QueryClient());
    localStorage.clear();
    const qc = new QueryClient();
    fakeCaches([]);
    await enterAccount(qc, "ana");
    const stop = persistQueryCache(qc);
    vi.useFakeTimers();
    qc.setQueryData(["trips"], ["segredo da ana"]);
    vi.advanceTimersByTime(2000);
    vi.useRealTimers();
    expect(localStorage.getItem("rumo:query-cache")).toContain("segredo da ana");

    const set = fakeCaches(DATA);
    await enterAccount(qc, "ana");
    expect(set.size).toBe(4);
    await enterAccount(qc, "bia");
    expect([...set]).toEqual(["rumo-v6-static"]);
    expect(qc.getQueryData(["trips"])).toBeUndefined();
    expect(localStorage.getItem("rumo:query-cache") ?? "").not.toContain("segredo");
    stop();
  });

  it("recupera as telas da mesma conta ao reabrir o app", async () => {
    vi.resetModules();
    const { enterAccount: enter } = await import("./session-data");
    const { dehydrate } = await import("@tanstack/react-query");
    const old = new QueryClient();
    old.setQueryData(["trips"], ["viagem"]);
    const save = (user: string) => localStorage.setItem("rumo:query-cache", JSON.stringify({ v: 2, at: Date.now(), user, state: dehydrate(old) }));
    localStorage.setItem("rumo:device-owner", "ana");
    save("ana");
    const qc = new QueryClient();
    await enter(qc, "ana");
    expect(qc.getQueryData(["trips"])).toEqual(["viagem"]);
  });

  it("sem internet e sem dono registrado, não apaga os documentos", async () => {
    vi.resetModules();
    const { enterAccount: enter } = await import("./session-data");
    localStorage.clear();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const set = fakeCaches(DATA);
    await enter(new QueryClient(), "ana");
    expect(set.size).toBe(4);
    expect(localStorage.getItem("rumo:device-owner")).toBeNull();
  });
});

describe("sair sem internet", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  it("apaga na hora até a sessão vencida", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_SUPABASE_URL", PROJECT);
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "k");
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    localStorage.setItem("sb-projeto-auth-token", JSON.stringify({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 1, expires_at: 1, user: { id: "u" } }));
    const { signOutHere } = await import("./account");
    await signOutHere();
    expect(localStorage.getItem("sb-projeto-auth-token")).toBeNull();
  });
});
