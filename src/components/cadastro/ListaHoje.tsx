import { ChevronRight, ImageOff } from "lucide-react"
import { ErroConsulta } from "@/components/comum/ErroConsulta"
import { TituloSecao } from "@/components/comum/TituloSecao"
import { Vazio } from "@/components/comum/Vazio"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { useMeuMembro, useSouGestor } from "@/lib/api"
import { podeEditarProduto, SITUACAO, useCadastradasHoje, useMiniaturas } from "@/lib/cadastro"

// "Cadastradas hoje": toda a equipe vê; toca para editar quem cadastrou (antes de aprovar) e o gestor.
export default function ListaHoje({ aberto, aoAbrir }: { aberto: string | null; aoAbrir: (id: string) => void }) {
  const hoje = useCadastradasHoje()
  const gestor = useSouGestor() ?? false
  const eu = useMeuMembro()
  const produtos = hoje.data ?? []
  const minis = useMiniaturas(produtos.map((p) => p.id)).data ?? {}

  return (
    <section className="flex flex-col gap-3" aria-label="Cadastradas hoje">
      <TituloSecao contagem={hoje.data ? produtos.length : undefined}>Cadastradas hoje</TituloSecao>
      {hoje.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : hoje.isError ? (
        <ErroConsulta aoTentar={() => hoje.refetch()} carregando={hoje.isFetching} comDados={!!hoje.data} />
      ) : produtos.length === 0 ? (
        <Vazio>Nenhuma peça cadastrada hoje ainda.</Vazio>
      ) : (
        <ul className="flex flex-col gap-2">
          {produtos.map((p) => {
            const pode = podeEditarProduto(p, gestor, eu?.id)
            const s = SITUACAO[p.situacao] ?? { texto: p.situacao, variante: "secondary" as const }
            const conteudo = (
              <>
                <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
                  {minis[p.id] ? <img src={minis[p.id]} alt="" className="size-full object-cover" /> : <ImageOff className="size-5" />}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                  <span className="truncate text-sm font-semibold">{p.codigo}</span>
                  <span className="truncate text-sm text-muted-foreground">{p.nome}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <Badge variant={s.variante}>{s.texto}</Badge>
                    {p.qtd_variacoes} {p.qtd_variacoes === 1 ? "variação" : "variações"}
                    {p.criado_por_nome && <span className="w-full truncate">Por {p.criado_por_nome}</span>}
                  </span>
                </div>
                {pode && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
              </>
            )
            const classe = "flex w-full items-center gap-3 rounded-lg border p-2 outline-none"
            return (
              <li key={p.id}>
                {pode ? (
                  <button type="button" aria-label={`Abrir ${p.codigo}`} aria-current={aberto === p.id} className={`${classe} hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=true]:border-ring`} onClick={() => aoAbrir(p.id)}>
                    {conteudo}
                  </button>
                ) : (
                  <div className={classe}>{conteudo}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
