import L from "leaflet";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mapLabel } from "./map-label";
import { localFileUrl, UnsafeFileError } from "./offline-files";
import { isProjectFileUrl, sniffFileType } from "./safe-file";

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
