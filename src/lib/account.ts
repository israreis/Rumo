import { supabase } from "@/integrations/supabase/client";

/** Sai da conta neste aparelho, mesmo sem internet. */
export async function signOutHere() {
  // Sem internet e com o token vencido, o auth-js tenta renovar por ~25s antes de apagar a sessão.
  if (!navigator.onLine) localStorage.removeItem(supabase.auth["storageKey"]);
  await supabase.auth.signOut({ scope: "local" });
}

/** Lista recursivamente os arquivos de uma pasta do bucket (o Storage não lista subpastas sozinho). */
async function listFiles(bucket: string, prefix: string, depth = 0): Promise<string[]> {
  if (depth > 4) return [];
  const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error || !data) return [];
  const out: string[] = [];
  for (const item of data) {
    const path = `${prefix}/${item.name}`;
    // Pastas vêm sem id
    if (item.id) out.push(path);
    else out.push(...(await listFiles(bucket, path, depth + 1)));
  }
  return out;
}

/** Envia um código de confirmação para o e-mail da conta (modelo "Magic link or OTP" do Supabase). */
export async function sendAccountCode(email: string) {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) {
    const m = error.message.toLowerCase();
    throw new Error(m.includes("rate") || m.includes("seconds") ? "Muitos envios seguidos. Espere um pouco e tente de novo." : "Não foi possível enviar o código.");
  }
}

/** Confere o código recebido por e-mail. */
export async function verifyAccountCode(email: string, code: string) {
  const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "email" });
  if (error) throw new Error("Código inválido ou expirado.");
}

/**
 * Apaga a conta: arquivos do usuário no Storage, depois as viagens e a conta no banco
 * (função delete_my_account), e por fim a sessão local.
 */
export async function deleteMyAccount(userId: string) {
  // O banco também exige o código recente; confere antes para não apagar arquivos à toa.
  const { data: verified, error: e1 } = await supabase.rpc("recently_verified_by_code");
  if (e1) throw new Error("Não foi possível excluir a conta. Tente novamente.");
  if (!verified) throw new Error("O código expirou. Feche esta janela e peça um novo.");
  const files = await listFiles("media", userId);
  for (let i = 0; i < files.length; i += 100) {
    await supabase.storage.from("media").remove(files.slice(i, i + 100));
  }
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw new Error("Não foi possível excluir a conta. Tente novamente.");
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
}
