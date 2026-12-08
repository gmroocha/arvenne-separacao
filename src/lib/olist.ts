import { useQuery } from "@tanstack/react-query"
import { chamarFuncao } from "@/lib/supabase"

// Conferência na Olist (função Edge `olist`, só leitura): quais códigos JÁ EXISTEM lá. O cadastro bloqueia o salvar se o código
// do produto ou de alguma variação já existe, ou se algum não pôde ser conferido. Nunca vale "não sei" como "não existe".

export type ProdutoOlist = { codigo: string; nome: string; situacao: string; tipo: string; id: string }
export type ConferenciaOlist = { encontrados: ProdutoOlist[]; falhas: string[] }

const VALIDADE = 10 * 60_000 // um código conferido vale 10 min nesta tela (não repete a pergunta a cada digitação)
const LOTE = 100
const memoria = new Map<string, { existe: ProdutoOlist | null; em: number }>()
export const esquecerConferenciasOlist = () => memoria.clear()

const normalizar = (c: string) => c.trim().toUpperCase()

export async function conferirNaOlist(codigos: string[]): Promise<ConferenciaOlist> {
  const lista = [...new Set(codigos.map(normalizar).filter(Boolean))]
  const agora = Date.now()
  const faltam = lista.filter((c) => { const m = memoria.get(c); return !m || agora - m.em > VALIDADE })
  for (let i = 0; i < faltam.length; i += LOTE) {
    const pedido = faltam.slice(i, i + LOTE)
    const r = await chamarFuncao<{ ok: true } & ConferenciaOlist>("olist", { acao: "conferir_codigos", codigos: pedido })
    const achados = new Map(r.encontrados.map((p) => [normalizar(p.codigo), p]))
    const falhou = new Set(r.falhas.map(normalizar))
    for (const c of pedido) {
      if (falhou.has(c)) memoria.delete(c)
      else memoria.set(c, { existe: achados.get(c) ?? null, em: Date.now() })
    }
  }
  const encontrados: ProdutoOlist[] = []
  const falhas: string[] = []
  for (const c of lista) {
    const m = memoria.get(c)
    if (!m) falhas.push(c)
    else if (m.existe) encontrados.push(m.existe)
  }
  return { encontrados, falhas }
}

// `codigos` já na forma final (pai e variações). Desligado sem códigos ou para produto que já está na Olist.
export function useConferenciaOlist(codigos: string[], ativo: boolean) {
  const lista = [...new Set(codigos.map(normalizar).filter(Boolean))].sort()
  return useQuery({
    queryKey: ["olist", "conferir", lista],
    queryFn: () => conferirNaOlist(lista),
    enabled: ativo && lista.length > 0,
    staleTime: 60_000,
    retry: 1,
  })
}
