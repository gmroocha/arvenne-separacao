import { useQuery } from "@tanstack/react-query"
import { chamarFuncao } from "@/lib/supabase"

// Conferência na Olist (função Edge `olist`, só leitura): quais códigos JÁ EXISTEM lá. O cadastro bloqueia o salvar se o código
// do produto ou de alguma variação já existe, ou se algum não pôde ser conferido. Nunca vale "não sei" como "não existe".

// `familia`: achado por ser da família do código do produto (na Olist o pai costuma ser XXX-PAI e as variações XXX-COR).
export type ProdutoOlist = { codigo: string; nome: string; situacao: string; tipo: string; id: string; familia?: string }
export type ConferenciaOlist = { encontrados: ProdutoOlist[]; falhas: string[] }

const VALIDADE = 10 * 60_000 // um código conferido vale 10 min nesta tela (não repete a pergunta a cada digitação)
const LOTE = 100
// Chave: o código (conferência exata) ou "F:" + código (família). Valor: o que existe na Olist ([] = nada).
const memoria = new Map<string, { existe: ProdutoOlist[]; em: number }>()
export const esquecerConferenciasOlist = () => memoria.clear()

const normalizar = (c: string) => c.trim().toUpperCase()

// `familias`: códigos de produto cuja família inteira (XXX, XXX-...) não pode existir na Olist.
// `aoVivo` (usado ao salvar): ignora a memória de 10 min e manda a função conferir tudo direto na Olist.
export async function conferirNaOlist(codigos: string[], familias: string[] = [], aoVivo = false): Promise<ConferenciaOlist> {
  const lista = [...new Set(codigos.map(normalizar).filter(Boolean))]
  const fams = [...new Set(familias.map(normalizar).filter(Boolean))]
  const agora = Date.now()
  const velho = (k: string) => { const m = memoria.get(k); return aoVivo || !m || agora - m.em > VALIDADE }
  const faltam = lista.filter(velho)
  const famFaltam = fams.filter((f) => velho("F:" + f))
  // Lotes de até 100 códigos; as famílias vão no primeiro (a função exige ao menos um código: sem nenhum, vão as próprias famílias).
  const lotes: string[][] = []
  for (let i = 0; i < faltam.length; i += LOTE) lotes.push(faltam.slice(i, i + LOTE))
  if (!lotes.length && famFaltam.length) lotes.push([])
  for (const [n, pedido] of lotes.entries()) {
    const pedidoFam = n === 0 ? famFaltam : []
    const r = await chamarFuncao<{ ok: true } & ConferenciaOlist>("olist", { acao: "conferir_codigos", codigos: pedido.length ? pedido : pedidoFam, familias: pedidoFam, ...(aoVivo ? { ao_vivo: true } : {}) })
    const falhou = new Set(r.falhas.map(normalizar))
    const exatos = (c: string) => r.encontrados.filter((p) => !p.familia && normalizar(p.codigo) === c)
    for (const c of pedido) {
      if (falhou.has(c)) memoria.delete(c)
      else memoria.set(c, { existe: exatos(c), em: Date.now() })
    }
    for (const f of pedidoFam) {
      if (falhou.has(f)) memoria.delete("F:" + f)
      else memoria.set("F:" + f, { existe: [...exatos(f), ...r.encontrados.filter((p) => p.familia && normalizar(p.familia) === f)], em: Date.now() })
    }
  }
  const encontrados: ProdutoOlist[] = []
  const falhas: string[] = []
  const vistos = new Set<string>()
  for (const k of [...lista, ...fams.map((f) => "F:" + f)]) {
    const m = memoria.get(k)
    if (!m) { falhas.push(k.replace(/^F:/, "")); continue }
    for (const p of m.existe) if (!vistos.has(normalizar(p.codigo))) { vistos.add(normalizar(p.codigo)); encontrados.push(p) }
  }
  return { encontrados, falhas: [...new Set(falhas)] }
}

// `codigos` já na forma final (pai e variações); `familias`: o código do produto. Desligado sem códigos ou para produto que já
// está na Olist.
export function useConferenciaOlist(codigos: string[], familias: string[], ativo: boolean) {
  const lista = [...new Set(codigos.map(normalizar).filter(Boolean))].sort()
  const fams = [...new Set(familias.map(normalizar).filter(Boolean))].sort()
  return useQuery({
    queryKey: ["olist", "conferir", lista, fams],
    queryFn: () => conferirNaOlist(lista, fams),
    enabled: ativo && lista.length > 0,
    staleTime: 60_000,
    retry: 1,
  })
}
