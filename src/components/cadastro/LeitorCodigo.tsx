import { useEffect, useRef, useState } from "react"
import { Check, RotateCcw, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { criarDetector } from "@/lib/leitorCodigo"

// Leitor de código de barras em tela cheia: câmera traseira, moldura no meio, detecta a cada ~100 ms e para na primeira leitura.
// Fechar (ou ler) desliga a câmera. Sem câmera ou sem permissão: avisa e fecha.
export default function LeitorCodigo({ aberto, aoFechar, aoUsar }: { aberto: boolean; aoFechar: () => void; aoUsar: (codigo: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [lido, setLido] = useState<string | null>(null)
  const [pronto, setPronto] = useState(false)
  const [rodada, setRodada] = useState(0)
  const fechar = useRef(aoFechar)
  useEffect(() => { fechar.current = aoFechar })

  useEffect(() => {
    if (!aberto || lido) return
    let vivo = true
    let fluxo: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | undefined
    const parar = () => { clearInterval(timer); fluxo?.getTracks().forEach((t) => t.stop()); fluxo = null }
    ;(async () => {
      try {
        const [detector, f] = await Promise.all([
          criarDetector(),
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } }),
        ])
        if (!vivo) { f.getTracks().forEach((t) => t.stop()); return }
        fluxo = f
        const faixa = f.getVideoTracks()[0]
        const foco = (faixa?.getCapabilities?.() as { focusMode?: string[] } | undefined)?.focusMode
        if (foco?.includes("continuous")) await faixa.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {})
        const v = video.current
        if (!v) return
        v.srcObject = f
        await v.play().catch(() => {})
        if (!vivo) return
        setPronto(true)
        let ocupado = false
        timer = setInterval(async () => {
          if (ocupado || !vivo || v.readyState < 2) return
          ocupado = true
          try {
            const achou = (await detector.detect(v))[0]?.rawValue?.trim()
            if (achou && vivo) {
              vivo = false
              navigator.vibrate?.(60)
              parar()
              setLido(achou)
            }
          } catch { /* quadro ruim: tenta o próximo */ } finally { ocupado = false }
        }, 100)
      } catch {
        if (!vivo) return
        parar()
        toast.error("Sem acesso à câmera. Digite o código.")
        fechar.current()
      }
    })()
    return () => { vivo = false; parar(); setPronto(false) }
  }, [aberto, lido, rodada])

  const fecharTudo = () => { setLido(null); aoFechar() }

  return (
    <Dialog open={aberto} onOpenChange={(a) => { if (!a) fecharTudo() }}>
      <DialogContent showCloseButton={false} className="top-0 left-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 gap-0 rounded-none bg-black p-0 text-white ring-0 sm:max-w-none">
        <DialogTitle className="sr-only">Ler código de barras</DialogTitle>
        <DialogDescription className="sr-only">Aponte a câmera para o código de barras da peça.</DialogDescription>
        <div className="relative flex h-full min-h-0 flex-col">
          <video ref={video} playsInline muted autoPlay className={`absolute inset-0 size-full object-cover ${lido ? "hidden" : ""}`} data-testid="leitor-video" />
          <Button type="button" variant="ghost" size="icon-toque" aria-label="Fechar leitor" className="absolute top-3 right-3 z-10 bg-black/40 text-white hover:bg-black/60 hover:text-white" onClick={fecharTudo}><X /></Button>
          {lido ? (
            <div className="relative z-10 m-auto flex w-full max-w-sm flex-col items-center gap-6 px-6">
              <p className="text-sm text-white/70">Código lido</p>
              <p className="max-w-full break-all text-center font-mono text-4xl font-semibold" data-testid="leitor-codigo">{lido.toUpperCase()}</p>
              <div className="flex w-full flex-col gap-2">
                <Button type="button" size="toque" className="h-12 w-full bg-white text-base text-black hover:bg-white/90" onClick={() => { const c = lido.toUpperCase(); setLido(null); aoUsar(c) }}><Check /> Usar código</Button>
                <Button type="button" variant="outline" size="toque" className="h-12 w-full border-white/30 bg-transparent text-base text-white hover:bg-white/10 hover:text-white" onClick={() => { setLido(null); setRodada((r) => r + 1) }}><RotateCcw /> Ler de novo</Button>
              </div>
            </div>
          ) : (
            <>
              <div className="pointer-events-none relative z-[1] m-auto aspect-[3/2] w-[84%] max-w-md rounded-2xl border-2 border-white/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]" aria-hidden />
              <p className="absolute inset-x-0 bottom-10 z-10 flex items-center justify-center gap-2 text-sm text-white/90" role="status">
                {pronto ? "Aponte para o código de barras" : <><Spinner className="size-4" /> Abrindo a câmera…</>}
              </p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
