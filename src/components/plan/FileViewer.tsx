import { Download, Eye, Loader2, Paperclip } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { localFileUrl, UnsafeFileError } from "@/lib/offline-files";

/**
 * Mostra o anexo. O arquivo é lido do aparelho quando já está salvo (funciona sem internet)
 * e exibido como blob local, inclusive PDFs. Com `link`, o gatilho é um texto discreto em vez de
 * botão (um <a>, que segue funcionando nos formulários somente leitura).
 */
export function FileViewer({ url, title, link }: { url: string | null; title: string; link?: string }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<{ src: string; type: string } | null>(null);
  const [failed, setFailed] = useState<"unsafe" | "offline" | null>(null);

  useEffect(() => {
    if (!open || !url) return;
    let alive = true, made: string | null = null;
    setFailed(null);
    localFileUrl(url)
      .then((f) => { made = f.src; if (alive) setFile(f); else URL.revokeObjectURL(f.src); })
      .catch((e) => alive && setFailed(e instanceof UnsafeFileError ? "unsafe" : "offline"));
    return () => { alive = false; setFile(null); if (made) URL.revokeObjectURL(made); };
  }, [open, url]);

  if (!url) return null;
  const pdf = file?.type === "application/pdf";
  const ext = pdf ? "pdf" : (file?.type.split("/")[1] ?? "jpg");
  return (
    <>
      {link ? (
        <a href="#anexo" role="button" className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}><Paperclip className="size-3" /> {link}</a>
      ) : (
        <Button type="button" size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setOpen(true); }}><Eye /> Ver arquivo</Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%-1rem)] grid-cols-[minmax(0,1fr)] rounded-2xl sm:max-w-3xl" onClick={(e) => e.stopPropagation()}>
          <DialogHeader><DialogTitle className="pr-6 text-left">{title}</DialogTitle></DialogHeader>
          {failed ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{failed === "unsafe"
              ? "Por segurança, o app só abre PDFs e fotos enviados por ele. Envie o arquivo de novo em um desses formatos."
              : "Não foi possível abrir: o arquivo ainda não foi salvo neste aparelho e você está sem internet."}</p>
          ) : !file ? (
            <div className="grid h-60 place-items-center text-muted-foreground"><Loader2 className="size-6 animate-spin" /></div>
          ) : pdf ? (
            <iframe src={file.src} title={title} className="h-[70vh] w-full rounded-lg border" />
          ) : (
            <img src={file.src} alt={title} className="max-h-[70vh] w-full rounded-lg object-contain" />
          )}
          {file && (
            <a href={file.src} download={`${title.replace(/[\\/:*?"<>|]/g, "-")}.${ext}`} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              <Download className="size-4" /> Abrir ou salvar o arquivo
            </a>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Miniatura de uma foto guardada no app (recibos). Enquanto carrega, ou se não abrir, mostra `fallback`. */
export function StoredImage({ url, alt, className, fallback = null }: { url: string; alt: string; className?: string; fallback?: ReactNode }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true, made: string | null = null;
    localFileUrl(url)
      .then((f) => { made = f.src; if (alive && f.type.startsWith("image/")) setSrc(f.src); else URL.revokeObjectURL(f.src); })
      .catch(() => undefined);
    return () => { alive = false; setSrc(null); if (made) URL.revokeObjectURL(made); };
  }, [url]);
  return src ? <img src={src} alt={alt} className={className} /> : <>{fallback}</>;
}
