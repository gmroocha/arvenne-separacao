// Tabela local `olist_produtos`: cópia do catálogo da Olist, atualizada a cada 10 min pelo agendamento (ação `sincronizar`).
// Deixa a conferência do cadastro instantânea. A regra de "a Olist é a verdade" continua em olist.ts (ao vivo); aqui só entra a
// tabela quando está fresca. Falha NUNCA vira "não existe".

import { carregarCatalogo, conferirCodigos, esquecerCatalogo, normalizar, type Conferencia, type FetchFn, type ProdutoOlist } from "./olist.ts"

export const VALIDADE_TABELA = 30 * 60_000 // tabela sincronizada há menos que isso responde família e variações
const LOTE_GRAVACAO = 500

type Esperar = (ms: number) => Promise<unknown>

export type LinhaOlist = { codigo: string; codigo_original: string; nome: string; situacao: string; tipo: string; id_olist: string; atualizado_em: string; sumiu_em: null }
// O que a função precisa do banco (a Edge liga isto ao Supabase com service_role; os testes usam um de mentira).
export type BancoOlist = {
  gravarLote(linhas: LinhaOlist[]): Promise<void>
  marcarSumidos(antesDe: string): Promise<void>
  gravarSincronizacao(s: { ultima_em?: string; total?: number; erro: string | null }): Promise<void>
}
export type RespostaTabela = { encontrados: ProdutoOlist[]; sincronizado_em: string | null }

// Lê o catálogo inteiro na Olist e atualiza a tabela. Se o catálogo falhar NADA muda na tabela (só o erro fica anotado).
export async function sincronizarCatalogo(f: FetchFn, token: string, banco: BancoOlist, esperar?: Esperar, agora = () => new Date()): Promise<{ total: number }> {
  esquecerCatalogo()
  let produtos: ProdutoOlist[]
  try {
    produtos = await carregarCatalogo(f, token, esperar)
  } catch (e) {
    await banco.gravarSincronizacao({ erro: (e instanceof Error ? e.message : String(e)).slice(0, 300) })
    throw e
  }
  const inicio = agora().toISOString()
  const unicos = new Map<string, LinhaOlist>()
  for (const p of produtos) {
    const c = normalizar(p.codigo)
    if (c) unicos.set(c, { codigo: c, codigo_original: p.codigo, nome: p.nome, situacao: p.situacao, tipo: p.tipo, id_olist: p.id, atualizado_em: inicio, sumiu_em: null })
  }
  const linhas = [...unicos.values()]
  for (let i = 0; i < linhas.length; i += LOTE_GRAVACAO) await banco.gravarLote(linhas.slice(i, i + LOTE_GRAVACAO))
  await banco.marcarSumidos(inicio) // quem não foi atualizado agora saiu da Olist: sumiu_em, nunca delete
  await banco.gravarSincronizacao({ ultima_em: inicio, total: linhas.length, erro: null })
  return { total: linhas.length }
}

const unir = (a: ProdutoOlist[], b: ProdutoOlist[]) => {
  const vistos = new Set(a.map((p) => normalizar(p.codigo)))
  return [...a, ...b.filter((p) => !vistos.has(normalizar(p.codigo)))]
}

// Confere usando a tabela quando ela está fresca (< 30 min): família e variações vêm da tabela e só o código do pai (`familias`)
// é perguntado ao vivo (1 requisição cada). Tabela velha, ausente, erro ao lê-la ou `aoVivo`: tudo ao vivo, como antes.
export async function conferirComTabela(
  f: FetchFn, token: string, codigos: unknown[], familias: unknown[],
  tabela: (codigos: string[], familias: string[]) => Promise<RespostaTabela>,
  opcoes: { aoVivo?: boolean; esperar?: Esperar; agora?: number } = {},
): Promise<Conferencia> {
  const cods = [...new Set(codigos.map(normalizar).filter(Boolean))]
  const fams = [...new Set(familias.map(normalizar).filter(Boolean))]
  if (opcoes.aoVivo) { esquecerCatalogo(); return conferirCodigos(f, token, cods, opcoes.esperar, fams) }
  let t: RespostaTabela | null = null
  try { t = await tabela(cods, fams) } catch (e) { console.error("olist tabela", e instanceof Error ? e.message : e) }
  const agora = opcoes.agora ?? Date.now()
  const fresca = !!t?.sincronizado_em && agora - new Date(t.sincronizado_em).getTime() < VALIDADE_TABELA
  if (!t || !fresca) return conferirCodigos(f, token, cods, opcoes.esperar, fams)
  const vivo = await conferirCodigos(f, token, fams, opcoes.esperar, []) // o pai, ao vivo
  const ordem = (c: string) => { const i = cods.indexOf(normalizar(c)); return i < 0 ? cods.length : i }
  const encontrados = unir(vivo.encontrados, t.encontrados).sort((a, b) => ordem(a.codigo) - ordem(b.codigo))
  return { encontrados, falhas: vivo.falhas }
}
