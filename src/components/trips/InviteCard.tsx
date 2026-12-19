import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { acceptInvite, declineInvite, ROLE_LABEL, type PendingInvite } from "@/lib/sharing-api";
import { formatDate } from "@/lib/trip-utils";

/** Convite recebido: a pessoa só entra na viagem se aceitar. */
export function InviteCard({ invite, onAccepted, onDeclined }: {
  invite: PendingInvite;
  onAccepted?: (tripId: string) => void;
  onDeclined?: () => void;
}) {
  const qc = useQueryClient();
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["pending-invites"] }),
    qc.invalidateQueries({ queryKey: ["trips"] }),
  ]);
  const onError = () => { toast.error("Não deu certo. O convite pode ter sido cancelado."); void refresh(); };
  const accept = useMutation({ mutationFn: () => acceptInvite(invite.token), onSuccess: async (id) => { await refresh(); onAccepted?.(id); }, onError });
  const decline = useMutation({ mutationFn: () => declineInvite(invite.token), onSuccess: async () => { await refresh(); onDeclined?.(); }, onError });
  const busy = accept.isPending || decline.isPending;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4 text-left sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 break-words">
        <p className="text-sm text-muted-foreground">
          {invite.owner_name ? `${invite.owner_name} (${invite.owner_email})` : invite.owner_email} convidou você para
        </p>
        <p className="font-display text-lg font-semibold">{invite.trip_name}</p>
        <p className="text-sm text-muted-foreground">
          {invite.start_date && `${formatDate(invite.start_date)} – ${formatDate(invite.end_date)} · `}{ROLE_LABEL[invite.role]}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Se aceitar, os membros da viagem verão seu nome, e-mail e foto.</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button disabled={busy} onClick={() => accept.mutate()}>{accept.isPending ? "Aceitando…" : "Aceitar"}</Button>
        <Button variant="outline" disabled={busy} onClick={() => decline.mutate()}>Recusar</Button>
      </div>
    </div>
  );
}
