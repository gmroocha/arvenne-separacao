import { useCallback, useEffect, useRef, useState } from "react"
import { Camera, Images, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"

type Tirada = { id: string; arquivo: File; url: string }

// Câmera do app em tela cheia: a de trás, na melhor resolução que o aparelho der, até 3 fotos seguidas (o disparo preenche a
// próxima vaga; cada miniatura tem um X). `ImageCapture.takePhoto()` quando existe (foto cheia do sensor); senão um quadro do
// vídeo na resolução real, em JPEG 0,95. Sem permissão ou sem câmera: câmera do celular (input capture) ou galeria.
export default function CameraTresFotos({ aberto, vagas, aoFechar, aoUsar }: { aberto: boolean; vagas: number; aoFechar: () => void; aoUsar: (arquivos: File[]) => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && aoFechar()}>
      <DialogContent showCloseButton={false} className="inset-0 top-0 left-0 h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 gap-0 rounded-none bg-black p-0 text-white ring-0 sm:max-w-none">
        <Camera3 vagas={vagas} aoFechar={aoFechar} aoUsar={aoUsar} />
      </DialogContent>
    </Dialog>
  )
}

function Camera3({ vagas, aoFechar, aoUsar }: { vagas: number; aoFechar: () => void; aoUsar: (arquivos: File[]) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const fluxo = useRef<MediaStream | null>(null)
  const [pronta, setPronta] = useState(false)
  const [semCamera, setSemCamera] = useState<string | null>(null)
  const [tiradas, setTiradas] = useState<Tirada[]>([])
  const [disparando, setDisparando] = useState(false)
  const lista = useRef<Tirada[]>([])
  // Falso depois que a câmera fecha: foto que termina depois disso é descartada (sem URL órfã nem estado em componente desmontado).
  const montada = useRef(true)
  useEffect(() => { lista.current = tiradas }, [tiradas])
  const total = Math.max(1, Math.min(3, vagas))

  const parar = useCallback(() => {
    fluxo.current?.getTracks().forEach((t) => t.stop())
    fluxo.current = null
  }, [])

  useEffect(() => {
    let vivo = true
    montada.current = true
    async function abrir() {
      if (!navigator.mediaDevices?.getUserMedia) return setSemCamera("Este aparelho não deixou o app abrir a câmera.")
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 4032 }, height: { ideal: 3024 } } })
        if (!vivo) return s.getTracks().forEach((t) => t.stop())
        fluxo.current = s
        if (video.current) {
          video.current.srcObject = s
          await video.current.play().catch(() => {})
        }
        setPronta(true)
      } catch {
        if (vivo) setSemCamera("Não consegui abrir a câmera. Libere a permissão do navegador ou use uma das opções abaixo.")
      }
    }
    abrir()
    return () => {
      vivo = false
      montada.current = false
      parar()
      lista.current.forEach((t) => URL.revokeObjectURL(t.url))
    }
  }, [parar])

  async function disparar() {
    const v = video.current
    const s = fluxo.current
    if (!v || !s || disparando || lista.current.length >= total) return
    setDisparando(true)
    try {
      let blob: Blob | null = null
      const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto: () => Promise<Blob> } }).ImageCapture
      if (IC) blob = await new IC(s.getVideoTracks()[0]).takePhoto().catch(() => null)
      if (!blob) {
        const c = document.createElement("canvas")
        c.width = v.videoWidth || 1280
        c.height = v.videoHeight || 720
        c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height)
        blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.95))
      }
      if (blob && montada.current) {
        const arquivo = new File([blob], `foto-${Date.now()}.jpg`, { type: blob.type || "image/jpeg" })
        setTiradas((t) => [...t, { id: crypto.randomUUID(), arquivo, url: URL.createObjectURL(arquivo) }])
      }
    } finally {
      if (montada.current) setDisparando(false)
    }
  }

  const tirar = (id: string) =>
    setTiradas((t) => {
      const x = t.find((y) => y.id === id)
      if (x) URL.revokeObjectURL(x.url)
      return t.filter((y) => y.id !== id)
    })
  const usar = () => {
    parar()
    aoUsar(tiradas.map((t) => t.arquivo))
  }
  const dosArquivos = (arquivos: FileList | null) => {
    const f = [...(arquivos ?? [])].slice(0, total)
    if (f.length) {
      parar()
      aoUsar(f)
    }
  }

  return (
    <div className="flex h-dvh flex-col bg-black">
      <DialogTitle className="sr-only">Câmera</DialogTitle>
      <DialogDescription className="sr-only">Tire até {total} fotos da peça e toque em Usar fotos.</DialogDescription>
      <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <span className="text-sm font-semibold tabular-nums" role="status">
          {tiradas.length >= total ? `${total} fotos tiradas` : `Foto ${tiradas.length + 1} de ${total}`}
        </span>
        <Button type="button" variant="ghost" size="icon" className="text-white hover:bg-white/10 hover:text-white" aria-label="Fechar câmera" onClick={aoFechar}>
          <X />
        </Button>
      </div>

      <div className="relative min-h-0 flex-1">
        <video ref={video} playsInline muted autoPlay className="size-full object-contain" aria-label="Imagem da câmera" />
        {!pronta && !semCamera && (
          <div className="absolute inset-0 flex items-center justify-center" role="status" aria-label="Abrindo a câmera"><Spinner className="size-6" /></div>
        )}
        {semCamera && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center" role="alert">
            <Camera className="size-8 text-white/70" />
            <p className="max-w-xs text-sm text-white/80">{semCamera}</p>
            <div className="flex w-full max-w-xs flex-col gap-2">
              <Button type="button" size="xl" variant="secondary" asChild>
                <label>
                  <Camera /> Abrir câmera do celular
                  <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Foto pela câmera do celular" onChange={(e) => { dosArquivos(e.target.files); e.target.value = "" }} />
                </label>
              </Button>
              <Button type="button" size="xl" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white" asChild>
                <label>
                  <Images /> Escolher da galeria
                  <input type="file" accept="image/*" multiple className="sr-only" aria-label="Fotos da galeria" onChange={(e) => { dosArquivos(e.target.files); e.target.value = "" }} />
                </label>
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <ul className="flex justify-center gap-2" aria-label="Fotos tiradas">
          {Array.from({ length: total }, (_, i) => {
            const t = tiradas[i]
            return (
              <li key={i} className="relative aspect-3/4 w-14 overflow-hidden rounded-md border border-white/25 bg-white/5">
                {t && (
                  <>
                    <img src={t.url} alt={`Foto ${i + 1} tirada`} className="size-full object-cover" />
                    <button type="button" className="absolute top-0.5 right-0.5 flex size-5 items-center justify-center rounded-full bg-black/70 text-white outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label={`Excluir foto ${i + 1}`} onClick={() => tirar(t.id)}>
                      <X className="size-3" />
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <span />
          <button
            type="button"
            className="flex size-[72px] items-center justify-center rounded-full border-4 border-white outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:opacity-40"
            aria-label="Tirar foto"
            disabled={!pronta || disparando || tiradas.length >= total}
            onClick={disparar}
          >
            <span className="size-14 rounded-full bg-white" />
          </button>
          <Button type="button" size="xl" className="justify-self-end" disabled={tiradas.length === 0} onClick={usar}>
            Usar fotos ({tiradas.length})
          </Button>
        </div>
      </div>
    </div>
  )
}
