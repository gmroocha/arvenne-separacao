// Tabela local `bling_produtos`: cópia dos produtos ATIVOS do Bling (código, nome, preço), atualizada a cada 30 min pelo agendamento
// (ação `sincronizar` da função `bling`). Deixa a conferência do código no cadastro instantânea. Lógica pura: quem chama passa o
// `fetch`, o relógio, a espera e o banco (os testes usam os de mentira).
//
// Bling API v3: GET /produtos?pagina=N&limite=100&criterio=2 (2 = ativos, o mesmo filtro da busca ao vivo em `buscarProdutos`);
// devolve data[].{id, codigo, nome, preco, situacao, idProdutoPai?}. Limite do Bling: 3 chamadas por segundo; passou, responde 429.
// A lista acaba quando uma página vem com menos de `limite` produtos.
// Presumido (não dá para testar sem a conta): que as variações também aparecem na lista (têm idProdutoPai). Se não aparecerem, o
// cadastro só cai na busca ao vivo para esses códigos, como antes.
//
// Regras: falha NUNCA mexe na tabela (só anota o erro); nada é apagado (produto que sumiu ganha `sumiu_em`); se a lista não couber
// no tempo da função (~150 s), grava o que leu, guarda a página em que parou e a próxima chamada continua dali.

import { soAlteradas } from "./diferenca.ts"
import { BLING_API, ErroBling, limparCodigo, traduzirErro, type FetchFn } from "./bling.ts"

export const VALIDADE_COPIA = 2 * 60 * 60_000 // a tela só confia na cópia do Bling se foi sincronizada há menos que isso
export const LIMITE_PAGINA = 100
export const INTERVALO_MS = 350 // 3 chamadas por segundo no máximo
export const ORCAMENTO_MS = 100_000 // para de pedir páginas novas depois disso (a função Edge morre em ~150 s)
export const MAX_TENTATIVAS_429 = 5
const CICLO_MAXIMO_MS = 6 * 60 * 60_000 // ciclo parado há mais que isso recomeça do zero
const LOTE_GRAVACAO = 500

type Esperar = (ms: number) => Promise<unknown>
const dormir: Esperar = (ms) => new Promise((r) => setTimeout(r, ms))

export type LinhaBling = { codigo: string; codigo_original: string; nome: string; preco: number; situacao: string; id_bling: string; atualizado_em: string; sumiu_em: null }
export type EstadoSincronizacao = { pagina_proxima: number; ciclo_inicio: string | null; ciclo_total: number }
export type AtualizacaoSincronizacao = Partial<EstadoSincronizacao> & { ultima_em?: string; total?: number; duracao_ms?: number; erro?: string | null }
export type ExistenteBling = { codigo: string; codigo_original: string; nome: string; preco: number | string; situacao: string; id_bling: string; sumiu_em: string | null }
const CAMPOS_BLING = ["codigo_original", "nome", "preco", "situacao", "id_bling"] as const
// O que a sincronização precisa do banco (a Edge liga isto ao Supabase com service_role; os testes usam um de mentira).
// Ciclo de uma passada só (o normal): lê o que existe UMA vez e grava só o que é novo ou mudou; quem saiu recebe sumiu_em pelo código.
// Ciclo em partes (a lista não coube no tempo da função): cada parte grava tudo com o carimbo `atualizado_em` do ciclo e o fim marca
// sumiu_em de quem ficou sem o carimbo (`marcarSumidosAntesDe`), porque as linhas iguais das partes anteriores não seriam vistas de outro jeito.
export type BancoBling = {
  lerEstado(): Promise<EstadoSincronizacao>
  lerExistentes(): Promise<ExistenteBling[]>
  gravarLote(linhas: LinhaBling[]): Promise<void>
  marcarSumidos(codigos: string[], quando: string): Promise<void>
  marcarSumidosAntesDe(antesDe: string): Promise<void>
  gravarSincronizacao(s: AtualizacaoSincronizacao): Promise<void>
}
export type Resultado = { completo: boolean; total: number; pagina_proxima: number; paginas: number }

type ItemLista = { id?: number; codigo?: string; nome?: string; preco?: number; situacao?: string }

export const normalizarCodigo = (c: unknown) => limparCodigo(c).toUpperCase()

// Uma página da lista. 429: espera (Retry-After ou 1 s, 2 s, ...) e tenta de novo, no máximo `maxTentativas` vezes.
async function lerPagina(f: FetchFn, token: string, pagina: number, limite: number, esperar: Esperar): Promise<ItemLista[]> {
  for (let tentativa = 0; ; tentativa++) {
    const url = new URL(`${BLING_API}/produtos`)
    url.searchParams.set("pagina", String(pagina))
    url.searchParams.set("limite", String(limite))
    url.searchParams.set("criterio", "2")
    const r = await f(url.toString(), { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } })
    if (r.status === 429 && tentativa < MAX_TENTATIVAS_429) {
      const pedido = Number(r.headers.get("Retry-After"))
      await esperar(Number.isFinite(pedido) && pedido > 0 ? Math.min(pedido, 10) * 1000 : 1000 * (tentativa + 1))
      continue
    }
    const texto = await r.text().catch(() => "")
    let j: { data?: ItemLista[] } | null = null
    try { j = texto ? JSON.parse(texto) : null } catch { j = null }
    if (!r.ok) throw new ErroBling(traduzirErro(r.status, j), r.status === 401 ? 409 : 502, r.status === 401)
    if (!Array.isArray(j?.data)) throw new ErroBling("O Bling respondeu num formato que não conheço. Tente de novo em instantes.", 502)
    return j.data
  }
}

// Lê a lista do Bling e atualiza a tabela. Se o Bling falhar, NADA muda na tabela (só o erro fica anotado).
export async function sincronizarProdutos(
  f: FetchFn, token: string, banco: BancoBling,
  opcoes: { esperar?: Esperar; agora?: () => number; orcamentoMs?: number; intervaloMs?: number; limite?: number } = {},
): Promise<Resultado> {
  const esperar = opcoes.esperar ?? dormir
  const agora = opcoes.agora ?? Date.now
  const orcamento = opcoes.orcamentoMs ?? ORCAMENTO_MS
  const intervalo = opcoes.intervaloMs ?? INTERVALO_MS
  const limite = opcoes.limite ?? LIMITE_PAGINA
  const t0 = agora()

  const estado = await banco.lerEstado()
  const continua = estado.pagina_proxima > 1 && !!estado.ciclo_inicio && t0 - new Date(estado.ciclo_inicio).getTime() < CICLO_MAXIMO_MS
  const inicio = continua ? estado.ciclo_inicio! : new Date(t0).toISOString()
  let pagina = continua ? estado.pagina_proxima : 1
  let jaGravados = continua ? estado.ciclo_total : 0

  const unicos = new Map<string, LinhaBling>()
  let completo = false
  let paginas = 0
  try {
    while (true) {
      if (paginas > 0) await esperar(intervalo)
      const itens = await lerPagina(f, token, pagina, limite, esperar)
      paginas++
      for (const p of itens) {
        const c = normalizarCodigo(p.codigo)
        if (!c) continue
        const preco = Number(p.preco ?? 0)
        unicos.set(c, { codigo: c, codigo_original: limparCodigo(p.codigo), nome: p.nome ?? "", preco: Number.isFinite(preco) ? preco : 0, situacao: p.situacao ?? "", id_bling: String(p.id ?? ""), atualizado_em: inicio, sumiu_em: null })
      }
      pagina++
      if (itens.length < limite) { completo = true; break }
      if (agora() - t0 >= orcamento) break
    }
    // Lista vazia de verdade não existe numa conta com produtos: trata como erro para nunca marcar tudo como sumido.
    if (completo && jaGravados + unicos.size === 0) throw new ErroBling("O Bling devolveu a lista de produtos vazia. Nada foi alterado.", 502)
  } catch (e) {
    await banco.gravarSincronizacao({ erro: (e instanceof Error ? e.message : String(e)).slice(0, 300) })
    throw e
  }

  const linhas = [...unicos.values()]
  // Passada única e completa = diferencial. Parte de um ciclo em partes = grava tudo com o carimbo do ciclo (modo antigo).
  const diferencial = completo && !continua
  let gravar = linhas
  let existentes = new Map<string, ExistenteBling>()
  if (diferencial) {
    try {
      existentes = new Map((await banco.lerExistentes()).map((e) => [e.codigo, e]))
    } catch (e) {
      await banco.gravarSincronizacao({ erro: (e instanceof Error ? e.message : String(e)).slice(0, 300) })
      throw e
    }
    gravar = soAlteradas(linhas, (l) => existentes.get(l.codigo), CAMPOS_BLING, (e) => e.sumiu_em !== null)
  }
  for (let i = 0; i < gravar.length; i += LOTE_GRAVACAO) await banco.gravarLote(gravar.slice(i, i + LOTE_GRAVACAO))
  jaGravados += linhas.length // (código repetido entre as partes pode contar duas vezes; o total final vem do que ficou na tabela)
  if (!completo) {
    await banco.gravarSincronizacao({ pagina_proxima: pagina, ciclo_inicio: inicio, ciclo_total: jaGravados, erro: null })
    return { completo: false, total: jaGravados, pagina_proxima: pagina, paginas }
  }
  // Quem não veio neste ciclo saiu do Bling: sumiu_em, nunca delete.
  if (diferencial) {
    const sumiram = [...existentes.values()].filter((e) => e.sumiu_em === null && !unicos.has(e.codigo)).map((e) => e.codigo)
    if (sumiram.length) await banco.marcarSumidos(sumiram, inicio)
  } else await banco.marcarSumidosAntesDe(inicio)
  await banco.gravarSincronizacao({ ultima_em: new Date(agora()).toISOString(), total: jaGravados, duracao_ms: Math.max(0, agora() - new Date(inicio).getTime()), erro: null, pagina_proxima: 1, ciclo_inicio: null, ciclo_total: 0 })
  return { completo: true, total: jaGravados, pagina_proxima: 1, paginas }
}
