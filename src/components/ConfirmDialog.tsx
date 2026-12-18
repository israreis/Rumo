import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Confirmação no visual do app, no lugar do `window.confirm` do navegador.
 *
 *   if (!(await confirmDialog({ title: "Excluir este item?" }))) return;
 *
 * O `<ConfirmHost />` fica montado uma vez na raiz (src/routes/__root.tsx).
 */
export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Ação que apaga ou remove algo: botão vermelho e ícone de alerta. Padrão: true. */
  destructive?: boolean;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };
let show: ((p: Pending) => void) | null = null;

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    // Sem o host montado (não deveria acontecer), cai no confirm do navegador para não perder a ação.
    if (!show) { resolve(typeof window !== "undefined" && window.confirm(opts.title)); return; }
    show({ ...opts, resolve });
  });
}

export function ConfirmHost() {
  const [p, setP] = useState<Pending | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    show = (next) => { setP(next); setOpen(true); };
    return () => { show = null; };
  }, []);

  const finish = (ok: boolean) => { p?.resolve(ok); setOpen(false); };
  const destructive = p?.destructive ?? true;

  return (
    <AlertDialog open={open} onOpenChange={(v) => { if (!v) finish(false); }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl">
        <AlertDialogHeader className="items-center text-center sm:items-center sm:text-center">
          {destructive && (
            <span className="mb-1 grid size-12 place-items-center rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="size-6" />
            </span>
          )}
          <AlertDialogTitle className="font-display text-xl">{p?.title}</AlertDialogTitle>
          {p?.description && <AlertDialogDescription>{p.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:justify-center sm:gap-2">
          <AlertDialogCancel className="mt-0 sm:min-w-28" onClick={() => finish(false)}>{p?.cancelLabel ?? "Cancelar"}</AlertDialogCancel>
          <AlertDialogAction autoFocus
            className={cn(destructive && buttonVariants({ variant: "destructive" }), "sm:min-w-28")}
            onClick={() => finish(true)}>
            {p?.confirmLabel ?? (destructive ? "Excluir" : "Confirmar")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
