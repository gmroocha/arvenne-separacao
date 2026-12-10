import { useEffect, useRef, useState } from "react"
import { Camera, Images, RefreshCw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import RespDialog from "@/components/RespDialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { enviarReferencia } from "@/lib/cadastro"
import { criarListaFotos } from "@/lib/listaFotos"
import { enviarOriginal } from "@/lib/originais"

// `arquivo` (o File intacto) fica em memória só enquanto a tela está aberta, para "Tentar de novo" mandar a original ao R2.
export type FotoRef = { url: string; caminho: string | null; enviando: boolean; arquivo?: File; originalFalhou?: boolean }

// 3 quadros 3:4. Tocar num quadro vazio abre a câmera nativa do celular (input capture); "Galeria" aceita várias de uma vez e
// preenche os quadros vazios. Tocar numa foto abre a grande, com "Refazer" (câmera nativa de novo) e "Excluir". A foto sobe sozinha: a versão leve para o bucket "referencias" e a original para o R2; refazer
// manda um arquivo novo (não sobrescreve).
export default function FotosReferencia({ produtoId, fotos, aoMudar }: { produtoId: string; fotos: (FotoRef | null)[]; aoMudar: (fotos: (FotoRef | null)[]) => void }) {
  const [lista] = useState(() => criarListaFotos(fotos))
  useEffect(() => lista.receber(fotos), [lista, fotos])
  const camera = useRef<HTMLInputElement>(null)
  const vaga = useRef(0) // o quadro que o toque escolheu
  const [aberta, setAberta] = useState<number | null>(null)
  const trocar = (i: number, f: FotoRef | null) => {
    aoMudar(lista.trocar(i, f))
  }

  async function enviar(i: number, arquivo: File) {
    const anterior = lista.atual()[i]
    if (anterior?.url.startsWith("blob:")) URL.revokeObjectURL(anterior.url)
    const url = URL.createObjectURL(arquivo)
    trocar(i, { url, caminho: null, enviando: true })
    try {
      const { caminho, original } = await enviarReferencia(produtoId, arquivo)
      trocar(i, { url, caminho, enviando: false, arquivo })
      void original.then((r) => marcarOriginal(url, r === "falhou"))
    } catch (e) {
      trocar(i, null)
      toast.error(`Não consegui enviar a foto ${i + 1}: ${e instanceof Error ? e.message : "erro desconhecido"}`)
    }
  }
  // A foto pode ter mudado de quadro ou sido refeita enquanto a original subia: acha pelo url.
  function marcarOriginal(url: string, falhou: boolean) {
    const i = lista.atual().findIndex((f) => f?.url === url)
    if (i < 0) return
    trocar(i, { ...lista.atual()[i]!, originalFalhou: falhou, arquivo: falhou ? lista.atual()[i]!.arquivo : undefined })
  }
  async function tentarOriginal(i: number) {
    const f = lista.atual()[i]
    if (!f?.arquivo || !f.caminho) return
    trocar(i, { ...f, originalFalhou: false })
    const r = await enviarOriginal(f.caminho, f.arquivo)
    marcarOriginal(f.url, r === "falhou")
  }
  // Preenche as vagas vazias, na ordem; o que passar de 3 fica de fora.
  function adicionar(arquivos: File[]) {
    const vagas = lista.atual().flatMap((f, i) => (f ? [] : [i]))
    arquivos.slice(0, vagas.length).forEach((a, k) => void enviar(vagas[k], a))
    if (arquivos.length > vagas.length) toast.info("A peça leva no máximo 3 fotos.")
  }

  const vazias = fotos.filter((f) => !f).length
  const grande = aberta != null ? fotos[aberta] : null

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        {fotos.map((f, i) => (
          <div key={i} className="relative aspect-3/4 overflow-hidden rounded-lg border bg-muted/40">
            {f ? (
              <>
                <button type="button" className="size-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Abrir foto ${i + 1}`} onClick={() => setAberta(i)}>
                  <img src={f.url} alt={`Foto ${i + 1} de referência`} className="size-full object-cover" />
                </button>
                {f.originalFalhou && (
                  <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-0.5 bg-background/90 px-1 py-1 text-center text-[11px] leading-tight">
                    <span>Original não salva</span>
                    <button type="button" className="font-semibold text-primary underline underline-offset-2" onClick={() => void tentarOriginal(i)}>Tentar de novo</button>
                  </div>
                )}
                {f.enviando && (
                  <div className="absolute inset-0 flex items-center justify-center bg-background/60" role="status" aria-label={`Enviando a foto ${i + 1}`}>
                    <Spinner className="size-5" />
                  </div>
                )}
              </>
            ) : (
              <button type="button" className="flex size-full flex-col items-center justify-center gap-1 text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Foto ${i + 1} vazia`} onClick={() => { vaga.current = i; camera.current?.click() }}>
                <Camera className="size-5" />
                <span className="text-xs tabular-nums">Foto {i + 1}</span>
              </button>
            )}
          </div>
        ))}
      </div>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-label="Câmera para a foto"
        onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) void enviar(vaga.current, a) }}
      />
      {vazias > 0 ? (
        <div className="flex flex-col items-center gap-1">
          <p className="text-center text-xs text-muted-foreground">Toque num quadro para tirar a foto.</p>
          <Button type="button" variant="outline" size="toque" asChild>
            <label className="cursor-pointer">
              <Images /> Galeria
              <input type="file" accept="image/*" multiple className="sr-only" aria-label="Escolher fotos da galeria" onChange={(e) => { adicionar([...(e.target.files ?? [])]); e.target.value = "" }} />
            </label>
          </Button>
        </div>
      ) : (
        <p className="text-center text-xs text-muted-foreground">As 3 fotos estão prontas. Toque numa para refazer ou excluir.</p>
      )}

      <RespDialog aberto={aberta != null && !!grande} aoMudar={(a) => !a && setAberta(null)} titulo={`Foto ${(aberta ?? 0) + 1}`} descricao="Foto de referência da peça">
        {grande && aberta != null && (
          <div className="flex flex-col gap-3">
            <img src={grande.url} alt={`Foto ${aberta + 1} em tamanho grande`} className="max-h-[60svh] w-full rounded-lg bg-muted object-contain" />
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="xl" className="flex-1" asChild disabled={grande.enviando}>
                <label className="cursor-pointer">
                  <RefreshCw /> Refazer
                  <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Arquivo para refazer a foto" onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) { void enviar(aberta, a); setAberta(null) } }} />
                </label>
              </Button>
              <Button type="button" variant="outline" size="xl" className="flex-1 text-destructive" disabled={grande.enviando} onClick={() => { trocar(aberta, null); setAberta(null) }}>
                <Trash2 /> Excluir
              </Button>
            </div>
          </div>
        )}
      </RespDialog>
    </div>
  )
}
