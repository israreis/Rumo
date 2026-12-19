import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PageBackdrop } from "@/components/PageBackdrop";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PassportMark, Splash } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { signOutHere } from "@/lib/account";
import { InviteCard } from "@/components/trips/InviteCard";
import { acceptInvite, pendingInvitesQuery, type PendingInvite } from "@/lib/sharing-api";

export const Route = createFileRoute("/convite/$token")({
  ssr: false,
  head: () => ({ meta: [{ title: "Convite de viagem — Rumo Trip" }, { name: "robots", content: "noindex" }] }),
  component: AcceptInvite,
});

const ERRORS: Record<string, string> = {
  invite_email_mismatch: "Este convite foi enviado para outro e-mail. Entre com o e-mail que recebeu o convite.",
  invite_not_found: "Convite não encontrado. Ele pode ter sido cancelado pelo dono da viagem.",
  invite_already_used: "Este convite já foi usado. Peça um novo convite ao dono da viagem.",
};

function AcceptInvite() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState<PendingInvite | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        navigate({ to: "/auth", search: { redirect: `/convite/${token}` }, replace: true });
        return;
      }
      setEmail(data.user.email ?? null);
      try {
        const pending = (await qc.fetchQuery(pendingInvitesQuery)).find((i) => i.token === token);
        if (cancelled) return;
        if (pending) { setInvite(pending); return; }
        // Não está pendente: ou já foi aceito (leva à viagem), ou o banco diz o que houve.
        const tripId = await acceptInvite(token);
        if (cancelled) return;
        await qc.invalidateQueries({ queryKey: ["trips"] });
        navigate({ to: "/trips/$tripId", params: { tripId }, replace: true });
      } catch (e) {
        const msg = String((e as Error)?.message ?? e);
        const key = Object.keys(ERRORS).find((k) => msg.includes(k));
        setError(key ? ERRORS[key] ?? msg : `Não foi possível aceitar o convite: ${msg}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, navigate, qc]);

  if (invite)
    return (
      <div className="grid min-h-dvh place-items-center px-4">
        <PageBackdrop />
        <div className="w-full max-w-xl text-center">
          <PassportMark className="mx-auto size-20" />
          <h1 className="mb-6 mt-6 text-3xl">Convite de viagem</h1>
          <InviteCard invite={invite}
            onAccepted={(tripId) => navigate({ to: "/trips/$tripId", params: { tripId }, replace: true })}
            onDeclined={() => navigate({ to: "/trips", replace: true })} />
        </div>
      </div>
    );
  if (!error) return <Splash label="Abrindo o convite…" />;

  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <PageBackdrop />
      <div className="max-w-sm text-center">
        <PassportMark className="mx-auto size-20" />
        <h1 className="mt-6 text-3xl">Convite de viagem</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error}</p>
        {email && <p className="mt-1 text-xs text-muted-foreground">Você entrou como {email}.</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              await signOutHere();
              navigate({ to: "/auth", search: { redirect: `/convite/${token}` } });
            }}
          >
            Entrar com outro e-mail
          </Button>
          <Button asChild><Link to="/trips">Minhas viagens</Link></Button>
        </div>
      </div>
    </div>
  );
}
