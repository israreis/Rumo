import type { QueryClient } from "@tanstack/react-query";

/**
 * De quem são os dados guardados neste aparelho (cache das telas, respostas da API no service
 * worker, anexos offline e fila de gastos). Quando outra conta entra, mesmo que a anterior não
 * tenha usado "Sair", tudo o que era dela é apagado antes de qualquer tela carregar.
 */
const KEY = "rumo:device-owner";
let owner: string | null = null;
let claiming: { id: string; done: Promise<void> } | null = null;
const listeners = new Set<() => void>();

export const deviceOwner = () => owner;

export function onDeviceOwnerChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function setOwner(id: string | null) {
  if (owner === id) return;
  owner = id;
  listeners.forEach((l) => l());
}

/** Apaga os caches do service worker que têm dados da conta (API, arquivos e documentos offline). */
async function wipeCaches() {
  if (typeof caches === "undefined") return;
  try {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n === "rumo-docs" || /^rumo-.*-(data|files)$/.test(n)).map((n) => caches.delete(n)));
  } catch { /* sem acesso ao armazenamento */ }
}

const readKey = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

/** Chamado ao abrir a área logada, antes de qualquer consulta. Repetir com a mesma conta não custa nada. */
export async function claimDevice(id: string, hooks: { qc: QueryClient; clear: () => void; restore: (id: string) => void }) {
  if (owner === id && readKey() === id) return;
  if (claiming?.id === id) return claiming.done;
  const done = (async () => {
    const saved = readKey();
    if (owner && owner !== id) hooks.qc.clear();
    // Sem dono registrado (versão antiga do app ou depois de sair): limpa também, mas só com
    // internet, para não apagar documentos de quem está viajando sem conexão.
    const wipe = saved ? saved !== id : navigator.onLine;
    if (wipe) { hooks.clear(); await wipeCaches(); }
    if (saved || wipe) { try { localStorage.setItem(KEY, id); } catch { /* sem storage */ } }
    if (owner !== id) { setOwner(id); hooks.restore(id); }
  })();
  claiming = { id, done };
  try { await done; } finally { if (claiming?.done === done) claiming = null; }
}

/** Fim da sessão (botão Sair, sessão encerrada ou conta excluída): não deixa dados para trás. */
export async function releaseDevice(hooks: { qc: QueryClient; clear: () => void }) {
  setOwner(null);
  hooks.qc.clear();
  hooks.clear();
  try { localStorage.removeItem(KEY); } catch { /* sem storage */ }
  await wipeCaches();
}
