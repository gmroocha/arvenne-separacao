import { useRef } from "react"
import { Camera, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { enviarReferencia } from "@/lib/cadastro"

export type FotoRef = { url: string; caminho: string | null; enviando: boolean }

// 3 quadros que abrem a câmera de trás. A foto sobe sozinha (sem compressão) para o bucket "referencias"; "Refazer"
// manda um arquivo novo (o bucket não aceita sobrescrever).
export default function FotosReferencia({ produtoId, fotos, aoMudar }: { produtoId: string; fotos: (FotoRef | null)[]; aoMudar: (fotos: (FotoRef | null)[]) => void }) {
  const lista = useRef(fotos)
  lista.current = fotos
  const trocar = (i: number, f: FotoRef | null) => {
    lista.current = lista.current.map((x, n) => (n === i ? f : x))
    aoMudar(lista.current)
  }

  async function escolher(i: number, arquivo: File | undefined) {
    if (!arquivo) return
    const anterior = lista.current[i]
    if (anterior?.url.startsWith("blob:")) URL.revokeObjectURL(anterior.url)
    const url = URL.createObjectURL(arquivo)
    trocar(i, { url, caminho: null, enviando: true })
    try {
      const caminho = await enviarReferencia(produtoId, arquivo)
      trocar(i, { url, caminho, enviando: false })
    } catch (e) {
      trocar(i, null)
      toast.error(`Não consegui enviar a foto ${i + 1}: ${e instanceof Error ? e.message : "erro desconhecido"}`)
    }
  }

  return (
    <div className="grid grid-cols-3 gap-2">
      {fotos.map((f, i) => (
        <Quadro key={i} n={i + 1} foto={f} aoEscolher={(a) => escolher(i, a)} />
      ))}
    </div>
  )
}

function Quadro({ n, foto, aoEscolher }: { n: number; foto: FotoRef | null; aoEscolher: (a: File | undefined) => void }) {
  const campo = useRef<HTMLInputElement>(null)
  const abrir = () => campo.current?.click()
  return (
    <div className="relative aspect-3/4 overflow-hidden rounded-lg border border-dashed bg-muted/40">
      <input
        ref={campo}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-label={`Arquivo da foto ${n}`}
        onChange={(e) => {
          aoEscolher(e.target.files?.[0])
          e.target.value = ""
        }}
      />
      {foto ? (
        <>
          <img src={foto.url} alt={`Foto ${n} de referência`} className="size-full object-cover" />
          {foto.enviando && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/60" role="status" aria-label={`Enviando a foto ${n}`}>
              <Spinner className="size-5" />
            </div>
          )}
          <Button type="button" variant="secondary" size="xs" className="absolute right-1 bottom-1 left-1" aria-label={`Refazer foto ${n}`} disabled={foto.enviando} onClick={abrir}>
            <RefreshCw /> Refazer
          </Button>
        </>
      ) : (
        <button type="button" className="flex size-full flex-col items-center justify-center gap-1 text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Tirar foto ${n}`} onClick={abrir}>
          <Camera className="size-6" />
          <span className="text-xs">Foto {n}</span>
        </button>
      )}
    </div>
  )
}
