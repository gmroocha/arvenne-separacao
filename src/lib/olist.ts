import { useQuery } from "@tanstack/react-query"
import { chamarFuncao, supabase } from "@/lib/supabase"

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
const VALIDADE_TABELA = 30 * 60_000 // a cópia local da Olist (olist_produtos, atualizada de 10 em 10 min) vale se tem menos que isso

type RespostaOlist = { encontrados: ProdutoOlist[]; falhas: string[] }

// Guarda na memória o que a Olist respondeu: o de cada código pedido (exato) e o de cada família (exato do código + "XXX-...").
function guardar(r: RespostaOlist, pedido: string[], pedidoFam: string[]) {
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

// Resposta da cópia local (função do banco `cadastro_olist_conferir` ou o pedaço `olist` de `cadastro_codigo_info`): só vale se a
// cópia está fresca. Devolve true quando guardou (não precisa perguntar à Olist ao vivo).
export function guardarDaCopia(t: { encontrados: ProdutoOlist[]; sincronizado_em: string | null } | null | undefined, pedido: string[], pedidoFam: string[]): boolean {
  if (!t || !t.sincronizado_em || Date.now() - new Date(t.sincronizado_em).getTime() >= VALIDADE_TABELA) return false
  guardar({ encontrados: t.encontrados, falhas: [] }, pedido, pedidoFam)
  return true
}

// Pergunta à cópia local (uma chamada ao banco, ~50 ms). Qualquer erro (banco sem a migration, rede) = não vale: vai ao vivo.
async function daCopiaLocal(pedido: string[], pedidoFam: string[]): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("cadastro_olist_conferir", { codigos: [...new Set([...pedido, ...pedidoFam])], familias: pedidoFam })
    if (error) return false
    return guardarDaCopia(data as unknown as { encontrados: ProdutoOlist[]; sincronizado_em: string | null }, pedido, pedidoFam)
  } catch {
    return false
  }
}

// `familias`: códigos de produto cuja família inteira (XXX, XXX-...) não pode existir na Olist.
// `aoSalvar` (última conferência antes de gravar): ignora a memória de 10 min e a cópia do app, mas NÃO força tudo ao vivo: a função Edge
// responde as variações pela tabela `olist_produtos` (quando fresca, < 30 min) e só pergunta à Olist o código do produto (1 chamada). Tabela
// velha ou ausente: a função confere tudo ao vivo, como antes. `aoVivo` (raro): manda conferir tudo direto na Olist, sem tabela.
export async function conferirNaOlist(codigos: string[], familias: string[] = [], opcoes: { aoVivo?: boolean; aoSalvar?: boolean } = {}): Promise<ConferenciaOlist> {
  const { aoVivo = false, aoSalvar = false } = opcoes
  const semMemoria = aoVivo || aoSalvar
  const lista = [...new Set(codigos.map(normalizar).filter(Boolean))]
  const fams = [...new Set(familias.map(normalizar).filter(Boolean))]
  const agora = Date.now()
  const velho = (k: string) => { const m = memoria.get(k); return semMemoria || !m || agora - m.em > VALIDADE }
  let faltam = lista.filter(velho)
  let famFaltam = fams.filter((f) => velho("F:" + f))
  // Cópia local fresca responde sem nenhuma chamada à Olist (ao salvar, a cópia do app não vale: o produto vai ao vivo na função).
  if (!semMemoria && (faltam.length || famFaltam.length) && (await daCopiaLocal(faltam, famFaltam))) { faltam = []; famFaltam = [] }
  // Lotes de até 100 códigos; as famílias vão no primeiro (a função exige ao menos um código: sem nenhum, vão as próprias famílias).
  const lotes: string[][] = []
  for (let i = 0; i < faltam.length; i += LOTE) lotes.push(faltam.slice(i, i + LOTE))
  if (!lotes.length && famFaltam.length) lotes.push([])
  for (const [n, pedido] of lotes.entries()) {
    const pedidoFam = n === 0 ? famFaltam : []
    const r = await chamarFuncao<{ ok: true } & ConferenciaOlist>("olist", { acao: "conferir_codigos", codigos: pedido.length ? pedido : pedidoFam, familias: pedidoFam, ...(aoVivo ? { ao_vivo: true } : {}) })
    guardar(r, pedido, pedidoFam)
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
