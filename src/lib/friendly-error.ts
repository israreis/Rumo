/**
 * Mensagem para a tela quando algo falha. Nunca mostra o texto cru do banco ou da API
 * (nomes de tabelas, políticas, restrições): esse detalhe vai só para o console.
 */
export function friendlyError(err: unknown, action = "concluir"): string {
  console.error(err);
  const raw = err instanceof Error ? err.message : typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : String(err ?? "");
  const m = raw.toLowerCase();
  if (/failed to fetch|networkerror|network request failed|load failed|offline/.test(m)) return `Sem conexão. Não foi possível ${action}.`;
  if (/row-level security|permission denied|not authorized|forbidden|jwt|401|403/.test(m)) return `Você não tem permissão para ${action}.`;
  if (/check constraint|violates|invalid input|out of range|too long/.test(m)) return `Algum dado está fora do permitido. Confira e tente de novo.`;
  if (/payload too large|413|exceeded the maximum/.test(m)) return "Arquivo grande demais (máximo 20 MB).";
  if (/duplicate key|already exists/.test(m)) return "Isso já existe.";
  return `Não foi possível ${action}. Tente de novo.`;
}

/** Mensagens do login e dos códigos por e-mail, em português e sem detalhe técnico. */
export function authErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : String(err ?? "");
  const m = raw.toLowerCase();
  console.error(err);
  if (/invalid login|invalid credentials/.test(m)) return "E-mail ou senha incorretos.";
  if (/rate limit|too many|security purposes|only request this after/.test(m)) return "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.";
  if (/token has expired|otp.*expired|invalid.*(otp|token)|expired or is invalid/.test(m)) return "Código inválido ou expirado. Peça um novo.";
  if (/email not confirmed/.test(m)) return "Confirme seu e-mail antes de entrar.";
  if (/user not found|no user/.test(m)) return "Não encontramos uma conta com esse e-mail.";
  if (/already registered|already been registered/.test(m)) return "Já existe uma conta com esse e-mail.";
  if (/password should be|weak password|at least/.test(m)) return "Senha fraca: use pelo menos 8 caracteres, misturando letras e números.";
  // Mensagens que o próprio app escreveu em português passam direto.
  if (/^(o código|código|não foi possível)/.test(m)) return raw;
  if (/reauthentication_required/.test(m)) return "Confirme o código enviado por e-mail antes de continuar.";
  return friendlyError(err);
}
