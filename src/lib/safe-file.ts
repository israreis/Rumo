/**
 * Regras para abrir anexos com segurança. O endereço vem do banco e pode ter sido gravado por
 * qualquer editor da viagem, e o blob local roda na origem do app: por isso só abrimos arquivos
 * do Storage deste projeto, e o tipo é decidido pelos bytes, nunca pelo servidor ou pela extensão.
 */

/** Endereço de arquivo do Storage deste projeto (`projectUrl` = VITE_SUPABASE_URL). */
export function isProjectFileUrl(url: string, projectUrl: string | undefined): boolean {
  try {
    const u = new URL(url);
    return !!projectUrl && u.origin === new URL(projectUrl.trim()).origin && !u.username
      && /^\/storage\/v1\/object\/(sign|public)\//.test(u.pathname);
  } catch {
    return false;
  }
}

/** PDF ou foto, pelos primeiros bytes. SVG e HTML ficam de fora: podem executar código. */
export function sniffFileType(bytes: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(0, 1024).includes("%PDF-")) return "application/pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (/^GIF8[79]a$/.test(text(0, 6))) return "image/gif";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(4, 8) === "ftyp") {
    const brand = text(8, 12);
    if (/^avi[fs]$/.test(brand)) return "image/avif";
    if (/^(hei[cxms]|hev[cxms]|mif1|msf1)$/.test(brand)) return "image/heic";
  }
  return null;
}
