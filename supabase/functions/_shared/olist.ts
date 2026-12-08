// Olist ERP (antigo Tiny), API v2 (https://api.tiny.com.br/api2). Só LEITURA aqui: conferir se um código já existe, para o
// cadastro de produtos nunca duplicar uma peça que já está no estoque. Nada é criado nem alterado na Olist.
//
// Conferido na documentação e na conta em 08/12/2026:
//  * `produtos.pesquisa.php` busca por nome ou código (ou parte); a resposta traz pais (P), variações (V) e simples (N), ativos
//    e inativos. Por isso o código é comparado EXATAMENTE aqui (sem diferenciar maiúsculas e espaços nas pontas), e todas as
//    páginas do resultado são lidas (até MAX_PAGINAS).
//  * Sem resultado, a API responde status "Erro" com "A consulta não retornou registros": isso é "não existe".
//  * Limite da conta: 60 requisições por minuto (cabeçalho x-limit-api). Passou do limite: HTTP 429 (ou erro de "API bloqueada"):
//    espera e tenta de novo (até 4 vezes). Qualquer outra falha deixa o código em `falhas` — NUNCA como "não existe".
//  * Conferido na conta real em 08/12/2026: a pesquisa pelo CÓDIGO é exata ("BRP0094" não acha "BRP0094-AMA"; "BRP009" não acha
//    nada). Muitos produtos da Olist têm o pai como "XXX-PAI" e as variações "XXX-COR", então o código "XXX" sozinho não aparece.
//    Por isso a FAMÍLIA (`familias`: o código do produto) é conferida no catálogo inteiro (pesquisa vazia, ~23 páginas de 100):
//    existe se algum código é igual a XXX ou começa com "XXX-". O catálogo fica guardado 10 min na memória da função.

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>
// `familia`: preenchido quando o produto foi achado por ser da família de um código pedido (XXX-PAI, XXX-AMA para XXX).
export type ProdutoOlist = { codigo: string; nome: string; situacao: string; tipo: string; id: string; familia?: string }
export type Conferencia = { encontrados: ProdutoOlist[]; falhas: string[] }

export const URL_PESQUISA = "https://api.tiny.com.br/api2/produtos.pesquisa.php"
export const MAX_PAGINAS = 5
export const MAX_PAGINAS_CATALOGO = 80 // 8.000 produtos; hoje são ~2.250
export const VALIDADE_CATALOGO = 10 * 60_000
export const MAX_FAMILIA = 30 // quantos códigos da família voltam para a tela
const TENTATIVAS = 4
const SIMULTANEAS = 3

export class ErroOlist extends Error {
  status: number
  constructor(msg: string, status = 502) { super(msg); this.status = status }
}

export const normalizar = (c: unknown) => String(c ?? "").trim().toUpperCase()

type Retorno = {
  status?: string
  status_processamento?: number | string
  codigo_erro?: number | string
  erros?: { erro?: string }[]
  numero_paginas?: number | string
  produtos?: { produto?: { id?: unknown; codigo?: unknown; nome?: unknown; situacao?: unknown; tipoVariacao?: unknown } }[]
}

const semRegistro = (r: Retorno) => (r.erros ?? []).some((e) => /não retornou registros/i.test(e.erro ?? ""))
const bloqueado = (r: Retorno) => String(r.codigo_erro ?? "") === "6" || (r.erros ?? []).some((e) => /bloquead|limite|excedid/i.test(e.erro ?? ""))

// Uma página da pesquisa. Devolve o retorno da API ou lança ErroOlist (limite estourado vira "tentar de novo").
async function pagina(f: FetchFn, token: string, codigo: string, n: number): Promise<Retorno | "limite"> {
  const corpo = new URLSearchParams({ token, formato: "json", pesquisa: codigo, pagina: String(n) })
  const r = await f(URL_PESQUISA, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: corpo.toString() })
  if (r.status === 429) return "limite"
  if (!r.ok) throw new ErroOlist(`A Olist respondeu ${r.status}.`)
  const dados = (await r.json().catch(() => null)) as { retorno?: Retorno } | null
  if (!dados?.retorno) throw new ErroOlist("A Olist respondeu fora do formato esperado.")
  if (dados.retorno.status !== "OK" && bloqueado(dados.retorno)) return "limite"
  return dados.retorno
}

const comoProduto = (p: { id?: unknown; codigo?: unknown; nome?: unknown; situacao?: unknown; tipoVariacao?: unknown }): ProdutoOlist =>
  ({ codigo: String(p.codigo ?? "").trim(), nome: String(p.nome ?? "").trim(), situacao: String(p.situacao ?? ""), tipo: String(p.tipoVariacao ?? ""), id: String(p.id ?? "") })

type Esperar = (ms: number) => Promise<unknown>
const dormir: Esperar = (ms) => new Promise((ok) => setTimeout(ok, ms))

// Uma página com as novas tentativas do limite. Lança se não deu.
async function paginaComTentativas(f: FetchFn, token: string, pesquisa: string, n: number, esperar: Esperar): Promise<Retorno> {
  for (let t = 0; t < TENTATIVAS; t++) {
    const r = await pagina(f, token, pesquisa, n)
    if (r !== "limite") return r
    await esperar(1500 * 2 ** t)
  }
  throw new ErroOlist("A Olist está recebendo pedidos demais agora. Tente de novo em 1 minuto.", 429)
}

// Catálogo inteiro (todos os códigos, ativos e inativos). Guardado VALIDADE_CATALOGO na memória; falha nunca vira catálogo vazio.
let catalogo: { produtos: ProdutoOlist[]; em: number; token: string } | null = null
let carregando: Promise<ProdutoOlist[]> | null = null
export const esquecerCatalogo = () => { catalogo = null; carregando = null }

export async function carregarCatalogo(f: FetchFn, token: string, esperar: Esperar = dormir, agora = Date.now()): Promise<ProdutoOlist[]> {
  if (catalogo && catalogo.token === token && agora - catalogo.em < VALIDADE_CATALOGO) return catalogo.produtos
  if (carregando) return carregando
  carregando = (async () => {
    const ler = async (n: number) => {
      const r = await paginaComTentativas(f, token, "", n, esperar)
      if (r.status !== "OK") throw new ErroOlist(`A Olist recusou a lista de produtos: ${(r.erros ?? []).map((e) => e.erro).filter(Boolean).join("; ") || "erro sem descrição"}.`)
      return r
    }
    const primeira = await ler(1)
    const total = Number(primeira.numero_paginas ?? 1) || 1
    if (total > MAX_PAGINAS_CATALOGO) throw new ErroOlist("Catálogo da Olist grande demais para conferir.")
    const paginas: Retorno[] = [primeira]
    let proxima = 2
    const trabalhador = async () => { while (proxima <= total) { const n = proxima++; paginas[n - 1] = await ler(n) } }
    await Promise.all(Array.from({ length: SIMULTANEAS }, trabalhador))
    const produtos = paginas.flatMap((r) => (r.produtos ?? []).map((i) => comoProduto(i.produto ?? {}))).filter((p) => p.codigo)
    if (!produtos.length) throw new ErroOlist("A Olist devolveu o catálogo vazio.")
    catalogo = { produtos, em: Date.now(), token }
    return produtos
  })()
  try { return await carregando } finally { carregando = null }
}

// Códigos do catálogo que são da família de `codigo`: igual a ele ou começando com "codigo-" (XXX-PAI, XXX-AMA).
export function daFamilia(produtos: ProdutoOlist[], codigo: string): ProdutoOlist[] {
  const alvo = normalizar(codigo)
  if (!alvo) return []
  return produtos.filter((p) => { const c = normalizar(p.codigo); return c === alvo || c.startsWith(alvo + "-") })
}

// Procura UM código (exato). null = não existe; lança se não deu para conferir.
export async function buscarCodigo(f: FetchFn, token: string, codigo: string, esperar: Esperar = dormir): Promise<ProdutoOlist | null> {
  const alvo = normalizar(codigo)
  if (!alvo) return null
  let total = 1
  for (let n = 1; n <= Math.min(total, MAX_PAGINAS); n++) {
    const r = await paginaComTentativas(f, token, alvo, n, esperar)
    if (r.status !== "OK") {
      if (semRegistro(r)) return null
      throw new ErroOlist(`A Olist recusou a consulta: ${(r.erros ?? []).map((e) => e.erro).filter(Boolean).join("; ") || "erro sem descrição"}.`)
    }
    total = Number(r.numero_paginas ?? 1) || 1
    for (const item of r.produtos ?? []) {
      const p = item.produto ?? {}
      if (normalizar(p.codigo) === alvo) {
        return comoProduto(p)
      }
    }
  }
  // Mais páginas que o limite e nada exato nelas: não dá para garantir que não existe.
  if (total > MAX_PAGINAS) throw new ErroOlist(`Resultado grande demais na Olist para ${alvo}.`)
  return null
}

// Confere vários códigos (sem repetir), no máximo 3 ao mesmo tempo. Cada código que falhou vai para `falhas`.
// `familias` (o código do produto): além do exato, procura no catálogo os códigos "XXX-..." (devolvidos com `familia: XXX`);
// se o catálogo não carregar, a família vai para `falhas`.
export async function conferirCodigos(f: FetchFn, token: string, codigos: unknown[], esperar?: Esperar, familias: unknown[] = []): Promise<Conferencia> {
  const lista = [...new Set(codigos.map(normalizar).filter(Boolean))]
  const encontrados: ProdutoOlist[] = []
  const falhas: string[] = []
  let proximo = 0
  async function trabalhador() {
    while (proximo < lista.length) {
      const c = lista[proximo++]
      try {
        const p = await buscarCodigo(f, token, c, esperar as never)
        if (p) encontrados.push(p)
      } catch (e) {
        console.error("olist conferir", c, e instanceof Error ? e.message : e)
        falhas.push(c)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SIMULTANEAS, lista.length) }, trabalhador))
  const fams = [...new Set(familias.map(normalizar).filter(Boolean))]
  if (fams.length) {
    try {
      const todos = await carregarCatalogo(f, token, esperar)
      for (const fam of fams) {
        const ja = new Set(encontrados.map((p) => normalizar(p.codigo)))
        for (const p of daFamilia(todos, fam).slice(0, MAX_FAMILIA)) if (!ja.has(normalizar(p.codigo))) encontrados.push({ ...p, familia: fam })
      }
    } catch (e) {
      console.error("olist catálogo", e instanceof Error ? e.message : e)
      for (const fam of fams) if (!falhas.includes(fam)) falhas.push(fam)
    }
  }
  const ordem = (c: string) => { const i = lista.indexOf(normalizar(c)); return i < 0 ? lista.length : i } // família depois, na ordem do catálogo
  return { encontrados: encontrados.sort((a, b) => ordem(a.codigo) - ordem(b.codigo)), falhas: falhas.sort((a, b) => ordem(a) - ordem(b)) }
}
