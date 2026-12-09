import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { ChevronRight, ImageOff, PackagePlus, Plus } from "lucide-react"
import { Chips } from "@/components/cadastro/Chips"
import { CampoBusca } from "@/components/comum/CampoBusca"
import { ErroConsulta } from "@/components/comum/ErroConsulta"
import { useSombraRolagem } from "@/hooks/use-sombra-rolagem"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { SITUACAO, POR_PAGINA, useListaCadastros, useMiniaturas, type ProdutoCadastro } from "@/lib/cadastro"
import { useDebounce } from "@/lib/useDebounce"

const FILTROS = [
  { valor: "todos", rotulo: "Todos" }, { valor: "rascunho", rotulo: "Rascunho" }, { valor: "aguardando_foto", rotulo: "Aguardando foto" },
  { valor: "foto_pronta", rotulo: "Foto pronta" }, { valor: "aprovado", rotulo: "Aprovado" }, { valor: "na_olist", rotulo: "Na Olist" },
]

const diaLocal = (d: Date) => d.toLocaleDateString("sv-SE")
function rotuloDia(iso: string): string {
  const d = new Date(iso)
  const hoje = new Date()
  const ontem = new Date()
  ontem.setDate(hoje.getDate() - 1)
  if (diaLocal(d) === diaLocal(hoje)) return "Hoje"
  if (diaLocal(d) === diaLocal(ontem)) return "Ontem"
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
}

// A página /cadastro: a lista dos produtos cadastrados (mais novos primeiro, por dia), com busca, filtro de situação e "Ver mais".
// Tocar abre o produto; quem não pode editar abre só para ver. No celular o "Cadastrar produto" fica fixo no rodapé.
export default function ListaCadastros() {
  const { aoMontar: montarFiltros, style: sombraFiltros } = useSombraRolagem<HTMLDivElement>()
  const navegar = useNavigate()
  const [busca, setBusca] = useState("")
  const [filtro, setFiltro] = useState("todos")
  const [limite, setLimite] = useState(POR_PAGINA)
  const termo = useDebounce(busca, 300)
  const lista = useListaCadastros({ busca: termo, situacao: filtro === "todos" ? "" : filtro, limite })
  const itens = useMemo(() => lista.data?.itens ?? [], [lista.data])
  const minis = useMiniaturas(itens.map((p) => p.id)).data ?? {}
  const grupos = useMemo(() => {
    const mapa = new Map<string, ProdutoCadastro[]>()
    for (const p of itens) {
      const r = rotuloDia(p.criado_em)
      mapa.set(r, [...(mapa.get(r) ?? []), p])
    }
    return [...mapa]
  }, [itens])
  const novo = () => navegar("/cadastro/novo")
  const filtrando = !!termo.trim() || filtro !== "todos"
  const vazio = !lista.isLoading && !lista.isError && itens.length === 0 && !filtrando // a tela inteira é o convite a cadastrar

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-lg font-semibold">Cadastro</h2>
        <Button type="button" size="toque" className={vazio ? "hidden" : "max-md:hidden"} onClick={novo}>
          <Plus /> Cadastrar produto
        </Button>
      </div>
      <CampoBusca valor={busca} aoMudar={(v) => { setBusca(v); setLimite(POR_PAGINA) }} placeholder="Buscar por código ou nome" carregando={lista.isFetching && !lista.isLoading} />
      <div ref={montarFiltros} style={sombraFiltros} className="sem-barra -mx-3 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:px-4 md:mx-0 md:px-0">
        <Chips compacto rotulo="Situação" className="w-max flex-nowrap" opcoes={FILTROS} valor={filtro} aoMudar={(v) => { setFiltro((v as string) || "todos"); setLimite(POR_PAGINA) }} />
      </div>

      {lista.isLoading ? (
        <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[72px] w-full" />)}</div>
      ) : lista.isError ? (
        <ErroConsulta aoTentar={() => lista.refetch()} carregando={lista.isFetching} comDados={!!lista.data} />
      ) : itens.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><PackagePlus /></EmptyMedia>
            <EmptyTitle>{filtrando ? "Nada encontrado" : "Nenhum produto ainda"}</EmptyTitle>
            <EmptyDescription>{filtrando ? "Tente outra busca ou outro filtro." : "Os produtos que você cadastrar aparecem aqui."}</EmptyDescription>
          </EmptyHeader>
          {!filtrando && (
            <EmptyContent>
              <Button type="button" size="toque" onClick={novo}><Plus /> Cadastrar produto</Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <div className="flex flex-col gap-5">
          {grupos.map(([dia, produtos]) => (
            <section key={dia} className="flex flex-col gap-2" aria-label={dia}>
              <h3 className="text-xs font-semibold text-muted-foreground">{dia}</h3>
              <ul className="flex flex-col gap-2">
                {produtos.map((p) => {
                  const s = SITUACAO[p.situacao] ?? { texto: p.situacao, variante: "secondary" as const }
                  return (
                    <li key={p.id}>
                      <Item asChild variant="outline">
                        <button type="button" className="text-left" aria-label={`Abrir ${p.codigo}`} onClick={() => navegar(`/cadastro/${p.id}`)}>
                          <ItemMedia className="size-14 overflow-hidden rounded-lg bg-muted text-muted-foreground [&_img]:size-full [&_img]:object-cover">
                            {minis[p.id] ? <img src={minis[p.id]} alt="" /> : <ImageOff className="size-5" />}
                          </ItemMedia>
                          <ItemContent className="gap-0.5">
                            <ItemTitle className="font-mono text-sm font-semibold">{p.codigo}</ItemTitle>
                            <ItemDescription className="truncate">{p.nome}</ItemDescription>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <Badge variant={s.variante}>{s.texto}</Badge>
                              <span className="tabular-nums">{p.qtd_variacoes} {p.qtd_variacoes === 1 ? "variação" : "variações"}</span>
                              {p.localizacao && <Badge variant="outline" className="font-mono" aria-label={`Localização ${p.localizacao}`}>{p.localizacao}</Badge>}
                            </span>
                          </ItemContent>
                          <ItemActions><ChevronRight className="size-4 text-muted-foreground" /></ItemActions>
                        </button>
                      </Item>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {lista.data?.temMais && (
            <Button type="button" variant="outline" size="toque" className="self-center" disabled={lista.isFetching} onClick={() => setLimite((l) => l + POR_PAGINA)}>
              {lista.isFetching && <Spinner />} Ver mais
            </Button>
          )}
        </div>
      )}

      <div className={`sticky bottom-0 z-10 -mx-3 -mb-3 border-t bg-background px-3 py-3 sm:-mx-4 sm:-mb-4 sm:px-4 md:hidden ${vazio ? "hidden" : ""}`}>
        <Button type="button" size="xl" className="w-full" onClick={novo}>
          <Plus /> Cadastrar produto
        </Button>
      </div>
    </div>
  )
}
