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

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>
export type ProdutoOlist = { codigo: string; nome: string; situacao: string; tipo: string; id: string }
export type Conferencia = { encontrados: ProdutoOlist[]; falhas: string[] }

export const URL_PESQUISA = "https://api.tiny.com.br/api2/produtos.pesquisa.php"
export const MAX_PAGINAS = 5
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

// Procura UM código (exato). null = não existe; lança se não deu para conferir.
export async function buscarCodigo(f: FetchFn, token: string, codigo: string, esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms))): Promise<ProdutoOlist | null> {
  const alvo = normalizar(codigo)
  if (!alvo) return null
  let total = 1
  for (let n = 1; n <= Math.min(total, MAX_PAGINAS); n++) {
    let r: Retorno | "limite" = "limite"
    for (let t = 0; t < TENTATIVAS; t++) {
      r = await pagina(f, token, alvo, n)
      if (r !== "limite") break
      await esperar(1500 * 2 ** t)
    }
    if (r === "limite") throw new ErroOlist("A Olist está recebendo pedidos demais agora. Tente de novo em 1 minuto.", 429)
    if (r.status !== "OK") {
      if (semRegistro(r)) return null
      throw new ErroOlist(`A Olist recusou a consulta: ${(r.erros ?? []).map((e) => e.erro).filter(Boolean).join("; ") || "erro sem descrição"}.`)
    }
    total = Number(r.numero_paginas ?? 1) || 1
    for (const item of r.produtos ?? []) {
      const p = item.produto ?? {}
      if (normalizar(p.codigo) === alvo) {
        return { codigo: String(p.codigo).trim(), nome: String(p.nome ?? "").trim(), situacao: String(p.situacao ?? ""), tipo: String(p.tipoVariacao ?? ""), id: String(p.id ?? "") }
      }
    }
  }
  // Mais páginas que o limite e nada exato nelas: não dá para garantir que não existe.
  if (total > MAX_PAGINAS) throw new ErroOlist(`Resultado grande demais na Olist para ${alvo}.`)
  return null
}

// Confere vários códigos (sem repetir), no máximo 3 ao mesmo tempo. Cada código que falhou vai para `falhas`.
export async function conferirCodigos(f: FetchFn, token: string, codigos: unknown[], esperar?: (ms: number) => Promise<unknown>): Promise<Conferencia> {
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
  const ordem = (c: string) => lista.indexOf(normalizar(c))
  return { encontrados: encontrados.sort((a, b) => ordem(a.codigo) - ordem(b.codigo)), falhas: falhas.sort((a, b) => ordem(a) - ordem(b)) }
}
