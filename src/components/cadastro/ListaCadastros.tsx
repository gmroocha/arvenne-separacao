import { useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { ChevronRight, ImageOff, PackagePlus, Plus } from "lucide-react"
import AvatarMembro from "@/components/AvatarMembro"
import { Chips } from "@/components/cadastro/Chips"
import { CampoBusca } from "@/components/comum/CampoBusca"
import { ErroConsulta } from "@/components/comum/ErroConsulta"
import { useSombraRolagem } from "@/hooks/use-sombra-rolagem"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { useEquipe, useSouGestor } from "@/lib/api"
import { CATEGORIAS, SITUACAO, POR_PAGINA, useListaCadastros, useMiniaturas, useRascunhos, useResumoCadastro, type ProdutoCadastro } from "@/lib/cadastro"
import { useDebounce } from "@/lib/useDebounce"

// Filtro de situação (só o gestor): o app muda a situação sozinho (ninguém marca à mão); a linha pequena explica quando. O rascunho do formulário não entra: é o bloco do alto.
const SITUACOES = [
  { valor: "todos", rotulo: "Todas", explica: null },
  { valor: "rascunho", rotulo: "Sem fotos", explica: "Salvo sem as 3 fotos (produtos antigos)" },
  { valor: "aguardando_foto", rotulo: "Cadastrado", explica: "Salvo pronto; a foto de IA vem depois" },
  { valor: "foto_pronta", rotulo: "Foto IA pronta", explica: "Falta aprovar" },
  { valor: "aprovado", rotulo: "Aprovado", explica: "Pronto para a Olist" },
  { valor: "na_olist", rotulo: "Na Olist", explica: "Já criado na Olist" },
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

const horaLocal = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

const ROTULO_CATEGORIA: Record<string, string> = Object.fromEntries(CATEGORIAS)
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

// Faixa de chips com rolagem lateral e sombra só do lado que tem mais conteúdo (a mesma dos filtros de situação e de tipo).
function FaixaChips({ children }: { children: React.ReactNode }) {
  const { aoMontar, style } = useSombraRolagem<HTMLDivElement>()
  return <div ref={aoMontar} style={style} className="sem-barra -mx-3 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:px-4 md:mx-0 md:px-0">{children}</div>
}

function Numero({ rotulo, valor, legenda }: { rotulo: string; valor: number | undefined; legenda?: string }) {
  return (
    <Card size="sm" className="flex-1" data-testid={`numero-${rotulo.toLowerCase()}`}>
      <CardContent className="flex flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">{rotulo}</span>
        {valor === undefined ? <Skeleton className="h-9 w-16" /> : <span className="text-3xl font-semibold tabular-nums">{valor}</span>}
        {legenda && <span className="text-[11px] text-muted-foreground">{legenda}</span>}
      </CardContent>
    </Card>
  )
}

// A página /cadastro: os números (produtos e variantes), quem cadastrou (toda a equipe), e a lista dos produtos (mais novos primeiro, por dia),
// com busca, filtro de tipo de peça, filtro de situação e "Ver mais". Os números são sempre do total; quem conta é o banco (`cadastro_resumo`).
// Tocar abre o produto; quem não pode editar abre só para ver. No celular o "Cadastrar produto" fica fixo no rodapé.
export default function ListaCadastros() {
  const navegar = useNavigate()
  const [busca, setBusca] = useState("")
  const [filtro, setFiltro] = useState("todos")
  const [categoria, setCategoria] = useState("todos")
  const [limite, setLimite] = useState(POR_PAGINA)
  const termo = useDebounce(busca, 300)
  const lista = useListaCadastros({ busca: termo, situacao: filtro === "todos" ? "" : filtro, categoria: categoria === "todos" ? "" : categoria, limite })
  const resumo = useResumoCadastro().data
  const gestor = useSouGestor() ?? false
  const equipe = useEquipe().data
  const rascunhos = useRascunhos().data ?? []
  const pessoas = resumo?.por_pessoa ?? []
  const tipos = useMemo(() => [
    { valor: "todos", rotulo: <>Todos <span className="tabular-nums opacity-70">{resumo?.produtos ?? ""}</span></>, nome: "Todos os tipos" },
    ...(resumo?.por_categoria ?? []).map((c) => ({ valor: c.categoria, nome: ROTULO_CATEGORIA[c.categoria] ?? c.categoria, rotulo: <>{ROTULO_CATEGORIA[c.categoria] ?? c.categoria} <span className="tabular-nums opacity-70">{c.produtos}</span></> })),
  ], [resumo])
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
  const filtrando = !!termo.trim() || filtro !== "todos" || categoria !== "todos"
  const mostrarRascunhos = rascunhos.length > 0 && !filtrando // com busca ou filtro a lista fala só dos produtos
  const vazio = !lista.isLoading && !lista.isError && itens.length === 0 && !filtrando // a tela inteira é o convite a cadastrar

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-lg font-semibold">Cadastro</h2>
        <Button type="button" size="toque" className={vazio ? "hidden" : "max-md:hidden"} onClick={novo}>
          <Plus /> Cadastrar produto
        </Button>
      </div>
      {mostrarRascunhos && (
        <section className="flex flex-col gap-2" aria-label="Rascunhos">
          <h3 className="text-xs font-semibold text-muted-foreground">Rascunhos ({rascunhos.length})</h3>
          <ul className="flex flex-col gap-2">
            {rascunhos.map((r) => {
              const dono = gestor ? equipe?.find((m) => m.id === r.criado_por)?.nome : undefined
              return (
                <li key={r.id}>
                  <Item asChild variant="outline">
                    <button type="button" className="text-left" aria-label={`Continuar rascunho ${r.codigo ?? "sem código"}`} onClick={() => navegar(`/cadastro/rascunho/${r.id}`)}>
                      <ItemMedia className="size-14 overflow-hidden rounded-lg bg-muted text-muted-foreground [&_img]:size-full [&_img]:object-cover">
                        {r.mini ? <img src={r.mini} alt="" /> : <ImageOff className="size-5" />}
                      </ItemMedia>
                      <ItemContent className="gap-0.5">
                        <ItemTitle className={r.codigo ? "font-mono text-sm font-semibold" : "text-sm font-semibold text-muted-foreground"}>{r.codigo ?? "Sem código"}</ItemTitle>
                        <ItemDescription className="truncate">{r.nome ?? "Sem nome"}</ItemDescription>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span className="tabular-nums">{rotuloDia(r.atualizado_em)}, {horaLocal(r.atualizado_em)}</span>
                          {dono && <span className="flex items-center gap-1.5"><AvatarMembro nome={dono} />{dono}</span>}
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
      )}
      <div className="flex gap-3">
        <Numero rotulo="Produtos" valor={resumo?.produtos} />
        <Numero rotulo="Variantes" valor={resumo?.variantes} legenda="sem contar número de anel" />
      </div>
      {pessoas.length > 0 && (
        <Card size="sm">
          <CardHeader><CardTitle className="text-sm font-semibold">Quem cadastrou</CardTitle></CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2.5">
              {pessoas.map((p) => (
                <li key={p.membro_id} className="flex items-center gap-2.5">
                  <AvatarMembro nome={p.nome} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{p.nome}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{plural(p.produtos, "produto", "produtos")} · {plural(p.variantes, "variante", "variantes")}</span>
                  </div>
                  {p.hoje > 0 && <Badge variant="success" className="tabular-nums">+{p.hoje} hoje</Badge>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <CampoBusca valor={busca} aoMudar={(v) => { setBusca(v); setLimite(POR_PAGINA) }} placeholder="Buscar por código ou nome" carregando={lista.isFetching && !lista.isLoading} />
      <FaixaChips>
        <Chips compacto rotulo="Tipo de peça" className="w-max flex-nowrap" opcoes={tipos} valor={categoria} aoMudar={(v) => { setCategoria((v as string) || "todos"); setLimite(POR_PAGINA) }} />
      </FaixaChips>
      {gestor && (
        <Select value={filtro} onValueChange={(v) => { setFiltro(v); setLimite(POR_PAGINA) }}>
          <SelectTrigger aria-label="Situação" className="h-11 w-full max-w-72 md:h-9">
            <SelectValue>Situação: {SITUACOES.find((x) => x.valor === filtro)?.rotulo}</SelectValue>
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            {SITUACOES.map((x) => (
              <SelectItem key={x.valor} value={x.valor}>
                <span className="flex flex-col items-start gap-0.5 py-0.5">
                  <span>{x.rotulo}</span>
                  {x.explica && <span className="text-xs font-normal text-muted-foreground">{x.explica}</span>}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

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
