import { useState, type ComponentType } from "react"
import { Baby, ChevronLeft, ChevronRight, Gem, MoveHorizontal, Minus, Palette, PenLine, Pencil, Plus, Ruler, Trash2, X } from "lucide-react"
import { Chips } from "@/components/cadastro/Chips"
import RespDialog from "@/components/RespDialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Label } from "@/components/ui/label"
import {
  alternarValor, ehTipoCor, EXPLICACAO_TIPO, nomeDaMedida, opcoesDe, tiposQueCabem, valoresOrdenados,
  type CorLista, type Grade, type Tipo, type TipoCor, type TipoMedida,
} from "@/lib/cadastro"

const ICONES: Record<Tipo, ComponentType> = { Tamanho: Ruler, Comprimento: MoveHorizontal, Espessura: Minus, Cor: Palette, Pedra: Gem, Criança: Baby, Personalizada: PenLine }

const vazia = (g: Grade): Grade => ({
  ...g,
  cor: g.cor && g.cor.itens.length === 0 ? null : g.cor,
  medida: g.medida && (g.medida.valores.length === 0 || (g.medida.tipo === "Personalizada" && !g.medida.nome.trim())) ? null : g.medida,
})

type Gaveta = { passo: 1 | 2; tipo?: Tipo; novo: boolean }

// Passo 4 da tela: as variações da peça. Sem nenhuma, a peça é única. "Adicionar variação" abre uma gaveta em 2 passos
// (que variação? depois os valores); cada grupo escolhido vira um cartão. No máximo uma variação de COR (Cor ou Pedra) e uma de
// MEDIDA (Tamanho, Comprimento, Espessura, Criança ou Personalizada). O código sugerido de cada cor vem do banco (`sugerido`).
export default function VariacoesEditor({ categoria, grade, aoMudar, cores, sugerido }: {
  categoria: string
  grade: Grade
  aoMudar: (g: Grade) => void
  cores: CorLista[]
  sugerido: (cor: string) => string | null
}) {
  const [gaveta, setGaveta] = useState<Gaveta | null>(null)
  const cabem = tiposQueCabem(categoria, grade)
  const temGrupo = !!(grade.cor || grade.medida)

  function fechar() {
    aoMudar(vazia(grade))
    setGaveta(null)
  }
  function escolherTipo(tipo: Tipo) {
    if (ehTipoCor(tipo)) aoMudar({ ...grade, cor: { tipo, itens: [] } })
    else aoMudar({ ...grade, medida: { tipo, nome: "", valores: [] } })
    setGaveta({ passo: 2, tipo, novo: true })
  }
  function voltar() {
    aoMudar(vazia(grade))
    setGaveta({ passo: 1, novo: true })
  }
  const tirarGrupo = (qual: "cor" | "medida") => aoMudar({ ...grade, [qual]: null, removidas: [] })

  const grupos: { qual: "cor" | "medida"; tipo: Tipo; titulo: string; valores: string[] }[] = [
    ...(grade.cor ? [{ qual: "cor" as const, tipo: grade.cor.tipo as Tipo, titulo: grade.cor.tipo, valores: grade.cor.itens.map((c) => c.cor || c.codigo_cor) }] : []),
    ...(grade.medida ? [{ qual: "medida" as const, tipo: grade.medida.tipo as Tipo, titulo: nomeDaMedida(grade.medida), valores: valoresOrdenados(grade.medida.valores, grade.medida.tipo === "Personalizada" ? [] : opcoesDe(categoria, grade.medida.tipo).todos) }] : []),
  ]

  return (
    <div className="flex flex-col gap-3">
      {!temGrupo && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">Peça única, sem variação.</p>
          <Button type="button" variant="outline" size="toque" disabled={cabem.length === 0} onClick={() => setGaveta({ passo: 1, novo: true })}>
            <Plus /> Adicionar variação
          </Button>
          {cabem.length === 0 && <p className="text-xs text-muted-foreground">Escolha o tipo de peça primeiro.</p>}
        </div>
      )}
      {grupos.map((g) => {
        const Icone = ICONES[g.tipo]
        return (
          <Card key={g.qual} size="sm" role="group" aria-label={`Variação ${g.titulo}`}>
            <CardHeader className="flex flex-row items-center gap-2">
              <Icone />
              <CardTitle className="flex min-w-0 flex-1 items-baseline gap-1.5 text-sm">
                {g.titulo} <span className="font-normal text-muted-foreground tabular-nums">({g.valores.length})</span>
              </CardTitle>
              <Button type="button" variant="ghost" size="icon-toque" aria-label={`Editar ${g.titulo}`} onClick={() => setGaveta({ passo: 2, tipo: g.tipo, novo: false })}>
                <Pencil />
              </Button>
              <Button type="button" variant="ghost" size="icon-toque" aria-label={`Tirar ${g.titulo}`} onClick={() => tirarGrupo(g.qual)}>
                <Trash2 />
              </Button>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {g.valores.map((v) => <Badge key={v} variant="secondary">{v}</Badge>)}
            </CardContent>
          </Card>
        )
      })}
      {temGrupo && cabem.length > 0 && (
        <Button type="button" variant="ghost" size="toque" className="self-start" onClick={() => setGaveta({ passo: 1, novo: true })}>
          <Plus /> Adicionar outra variação
        </Button>
      )}

      <RespDialog
        aberto={!!gaveta}
        aoMudar={(a) => !a && fechar()}
        teclado
        titulo={gaveta?.passo === 2 && gaveta.tipo ? (gaveta.tipo === "Personalizada" ? "Variação personalizada" : gaveta.tipo === "Cor" ? "Cores" : gaveta.tipo === "Pedra" ? "Pedras" : gaveta.tipo) : "Que variação?"}
        descricao={gaveta?.passo === 2 ? "Marque tudo o que a peça tem." : "Escolha o que muda de uma peça para outra."}
      >
        {gaveta?.passo === 1 && (
          <div className="flex flex-col gap-2 pb-2">
            {cabem.map((t) => {
              const Icone = ICONES[t]
              return (
                <Item key={t} asChild variant="outline">
                  <button type="button" className="text-left" onClick={() => escolherTipo(t)}>
                    <ItemMedia variant="icon"><Icone /></ItemMedia>
                    <ItemContent>
                      <ItemTitle>{t}</ItemTitle>
                      <ItemDescription>{EXPLICACAO_TIPO[t]}</ItemDescription>
                    </ItemContent>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                </Item>
              )
            })}
          </div>
        )}
        {gaveta?.passo === 2 && gaveta.tipo && (
          <div className="flex flex-col gap-4">
            {gaveta.novo && (
              <Button type="button" variant="ghost" size="toque" className="-mt-1 self-start" onClick={voltar}>
                <ChevronLeft /> Voltar
              </Button>
            )}
            {ehTipoCor(gaveta.tipo) ? (
              <PassoCor tipo={gaveta.tipo} grade={grade} aoMudar={aoMudar} cores={cores} sugerido={sugerido} />
            ) : (
              <PassoMedida tipo={gaveta.tipo} categoria={categoria} grade={grade} aoMudar={aoMudar} />
            )}
            <PassoRodape grade={grade} tipo={gaveta.tipo} aoPronto={fechar} />
          </div>
        )}
      </RespDialog>
    </div>
  )
}

function PassoRodape({ grade, tipo, aoPronto }: { grade: Grade; tipo: Tipo; aoPronto: () => void }) {
  const n = ehTipoCor(tipo) ? (grade.cor?.itens.length ?? 0) : (grade.medida?.valores.length ?? 0)
  const semNome = tipo === "Personalizada" && !grade.medida?.nome.trim()
  return (
    <Button type="button" size="xl" disabled={n === 0 || semNome} onClick={aoPronto}>
      Pronto ({n})
    </Button>
  )
}

function PassoCor({ tipo, grade, aoMudar, cores, sugerido }: { tipo: TipoCor; grade: Grade; aoMudar: (g: Grade) => void; cores: CorLista[]; sugerido: (cor: string) => string | null }) {
  const lista = cores.filter((c) => c.pedra === (tipo === "Pedra"))
  const itens = grade.cor?.itens ?? []
  const nomes = itens.map((i) => i.cor)
  const noBanco = new Set(lista.map((c) => c.nome))
  const fora = nomes.filter((n) => !noBanco.has(n)) // cor de um produto antigo, que não está na lista
  const mudar = (novos: typeof itens) => aoMudar({ ...grade, cor: { tipo, itens: novos } })
  const marcar = (v: string[]) => mudar([...itens.filter((i) => v.includes(i.cor)), ...v.filter((n) => !nomes.includes(n)).map((cor) => ({ cor, codigo_cor: "" }))])
  const ordem = [...lista.map((c) => c.nome), ...fora]
  const ordenados = [...itens].sort((a, b) => ordem.indexOf(a.cor) - ordem.indexOf(b.cor))
  return (
    <div className="flex flex-col gap-4">
      <Chips rotulo={tipo === "Pedra" ? "Pedras" : "Cores"} opcoes={ordem.map((n) => ({ valor: n }))} valor={nomes} aoMudar={(v) => marcar(v as string[])} />
      {ordenados.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">Código de cada {tipo === "Pedra" ? "pedra" : "cor"}: já vem sugerido. Mude só se a etiqueta tiver outro.</p>
          {ordenados.map((c) => {
            const sug = sugerido(c.cor)
            return (
              <div key={c.cor} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-2">
                <Label htmlFor={`cor-cod-${c.cor}`} className="truncate text-sm">{c.cor} <span className="text-muted-foreground">— código</span></Label>
                <div className="flex items-center gap-1">
                  <Input
                    id={`cor-cod-${c.cor}`}
                    className="h-11 min-w-0 font-mono text-xs uppercase lg:h-9"
                    aria-label={`Código de ${c.cor}`}
                    autoComplete="off"
                    placeholder={sug ? undefined : "Código da cor"}
                    value={c.codigo_cor || sug || ""}
                    onChange={(e) => mudar(itens.map((i) => (i.cor === c.cor ? { ...i, codigo_cor: e.target.value.toUpperCase() } : i)))}
                  />
                  {c.codigo_cor && c.codigo_cor !== sug && sug && (
                    <Button type="button" variant="ghost" size="icon-toque" aria-label={`Voltar ao código sugerido de ${c.cor}`} onClick={() => mudar(itens.map((i) => (i.cor === c.cor ? { ...i, codigo_cor: "" } : i)))}>
                      <X />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PassoMedida({ tipo, categoria, grade, aoMudar }: { tipo: TipoMedida; categoria: string; grade: Grade; aoMudar: (g: Grade) => void }) {
  const m = grade.medida
  const o = tipo === "Personalizada" ? { todos: [], destaque: [] } : opcoesDe(categoria, tipo)
  const valores = m?.valores ?? []
  const [outro, setOutro] = useState("")
  const [maisAberto, setMaisAberto] = useState(false)
  const mais = o.todos.filter((t) => !o.destaque.includes(t))
  const verMais = maisAberto || mais.some((t) => valores.includes(t))
  const visiveis = verMais ? o.todos : o.destaque
  const livres = valores.filter((v) => !o.todos.includes(v))
  const mudar = (v: string[], nome = m?.nome ?? "") => aoMudar({ ...grade, medida: { tipo, nome, valores: v } })
  const adicionar = () => {
    const t = outro.trim()
    if (!t) return
    if (!valores.includes(t)) mudar([...valores, t])
    setOutro("")
  }
  return (
    <div className="flex flex-col gap-4">
      {tipo === "Personalizada" && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="var-nome">Nome da variação</Label>
          <Input id="var-nome" className="h-11 lg:h-9" maxLength={30} placeholder="Ex.: Formato" autoComplete="off" value={m?.nome ?? ""} onChange={(e) => mudar(valores, e.target.value)} />
        </div>
      )}
      {visiveis.length > 0 && (
        <Chips rotulo={tipo} opcoes={visiveis.map((v) => ({ valor: v }))} valor={valores.filter((v) => o.todos.includes(v))} aoMudar={(v) => mudar([...(v as string[]), ...livres].sort((a, b) => (o.todos.indexOf(a) === -1 ? 999 : o.todos.indexOf(a)) - (o.todos.indexOf(b) === -1 ? 999 : o.todos.indexOf(b))))} />
      )}
      {mais.length > 0 && !verMais && (
        <Button type="button" variant="outline" size="toque" className="self-start" onClick={() => setMaisAberto(true)}>
          Mais tamanhos
        </Button>
      )}
      {livres.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Valores escritos à mão">
          {livres.map((v) => (
            <Button key={v} type="button" size="toque" aria-label={`Tirar ${v}`} onClick={() => mudar(alternarValor(valores, v))}>
              {v} <X />
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="var-outro">Outro valor</Label>
        <div className="flex gap-2">
          <Input id="var-outro" className="h-11 lg:h-9" autoComplete="off" placeholder="Ex.: 12 ao 14, Único" value={outro} onChange={(e) => setOutro(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar() } }} />
          <Button type="button" variant="secondary" size="toque" onClick={adicionar}>Adicionar</Button>
        </div>
      </div>
    </div>
  )
}
