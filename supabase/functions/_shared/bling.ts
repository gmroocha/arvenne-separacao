// Lógica pura da integração com o Bling (API v3) da LR. Sem Deno, sem Supabase, sem segredo no arquivo:
// quem chama passa o `fetch`, o relógio e as credenciais. É o que os testes de unidade exercitam com `fetch` falso.
//
// Conferido na referência oficial (developer.bling.com.br, OpenAPI, 26/11/2026):
//  - Base da API https://api.bling.com.br/Api/v3; autorizar em https://www.bling.com.br/Api/v3/oauth/authorize
//    (response_type=code, client_id, state); trocar o code (vale 30 s) e renovar em POST /oauth/token com
//    `Authorization: Basic base64(id:segredo)` e corpo x-www-form-urlencoded; o redirect_uri NÃO é exigido (vale o do cadastro).
//  - GET /produtos aceita `codigos[]` (SKUs), `criterio` (2 = ativos), `limite`; devolve data[].{id, nome, codigo, preco}.
//  - GET /contatos aceita `pesquisa` (nome, CPF/CNPJ...) e `criterio` (1 = todos); devolve data[].{id, nome, numeroDocumento, situacao}.
//  - POST /pedidos/vendas: obrigatórios contato.id, data, dataSaida, dataPrevista, itens[].{quantidade, valor, descricao};
//    responde 201 com data.id (SEM o número); o número vem de GET /pedidos/vendas/{id} (data.numero).
// Presumido (a documentação marca como obrigatório, mas não dá para testar sem a conta): `parcelas` (precisaria do id da
// forma de pagamento) NÃO é enviado; se o Bling recusar, a mensagem dele aparece na tela traduzida.
//
// Adicionar peças a um pedido que já existe (04/12/2026):
// Conferido na referência/changelog oficial (developer.bling.com.br, lido em 04/12/2026):
//  - GET /pedidos/vendas/{id} ("Obtém um pedido de venda pelo ID") e PUT /pedidos/vendas/{id} ("Altera um pedido de venda").
//  - PUT SUBSTITUI o recurso por completo: o guia "Atualização total (PUT) e parcial (PATCH)" diz que o campo omitido é
//    removido ou volta ao padrão, sem recuperação. Por isso NÃO usamos PUT.
//  - PATCH /pedidos/vendas/{id} existe desde a v358 (nov/2026): "só os campos informados são alterados; em itens e
//    parcelas, o item com id já cadastrado é atualizado, os demais permanecem, e o item sem id é incluído".
//    Mandamos só `itens`: a linha que somou inteira, com id e quantidade nova, e a linha completa (sem id) para a peça nova.
//    Assim parcelas, transporte, desconto e observações do pedido ficam como estavam.
//  - Os ids de situação são personalizáveis por conta (a doc diz isso); os da Bling "de fábrica" são 6 Em aberto,
//    9 Atendido, 12 Cancelado, 15 Em andamento, 18 Venda agenciada, 21 Em digitação, 24 Verificado.
// Presumido (não deu para abrir o OpenAPI, só o índice da documentação; não dá para testar sem a conta):
//  - o filtro `numero` em GET /pedidos/vendas (conferimos o número de cada item devolvido, então um filtro ignorado
//    não faz o app pegar o pedido errado: no pior caso diz "não achei");
//  - os nomes dos campos do GET /pedidos/vendas/{id}: situacao.id, notaFiscal.id, contato.nome, itens[].{id, codigo,
//    descricao, quantidade, valor, produto.id}, total e totalProdutos;
//  - que a situação "Em aberto" é o id 6 nesta conta (se não for, o app só recusa: nunca altera pedido que não conhece);
//  - que o PATCH aceita a linha existente com id (mandamos a linha inteira, por segurança; se recusar, a mensagem do Bling aparece traduzida).

export const BLING_API = "https://api.bling.com.br/Api/v3"
export const BLING_AUTORIZAR = "https://www.bling.com.br/Api/v3/oauth/authorize"
export const BLING_TOKEN = `${BLING_API}/oauth/token`
export const MARGEM_RENOVAR_MS = 5 * 60 * 1000 // renova quando faltam menos de 5 min
export const LOTE_CODIGOS = 100 // o Bling lista até 100 por página
export const MAX_LINHAS = 1000 // peças (linhas) num pedido da LR; são até 10 lotes de códigos, com pausa entre eles
export const PAUSA_LOTES_MS = 400 // o Bling aceita 3 chamadas por segundo
export const LIMITE_GRAVAR_MS = 90_000 // gravação sem resposta: desiste antes de a função Edge morrer (~150 s), para o aviso chegar à tela
const ESPERA_429_MS = 1500 // o Bling pediu para esperar: uma nova tentativa depois disso

export type Linha = { sku?: string | null; codigo: string; qtd: number; valor?: number | null }
export type ProdutoBling = { id: number; codigo: string; nome: string; preco: number }
export type Conexao = {
  access_token: string | null
  refresh_token: string | null
  expira_em: string | null
}
export type Tokens = { access_token: string; refresh_token: string; expira_em: string }
export type Resposta = { ok: boolean; status: number; json: unknown }
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>
type Esperar = (ms: number) => Promise<unknown>
const dormir: Esperar = (ms) => new Promise((r) => setTimeout(r, ms))

export class ErroBling extends Error {
  status: number
  reconectar: boolean
  constructor(mensagem: string, status = 502, reconectar = false) {
    super(mensagem)
    this.status = status
    this.reconectar = reconectar
  }
}

export const REFAZER_CONEXAO = "O Bling pediu para conectar de novo. Abra a aba PDV LR e toque em Conectar ao Bling."

export function urlAutorizar(clientId: string, estado: string): string {
  const p = new URLSearchParams({ response_type: "code", client_id: clientId, state: estado })
  return `${BLING_AUTORIZAR}?${p.toString()}`
}

export const basicAuth = (id: string, segredo: string) => `Basic ${btoa(`${id}:${segredo}`)}`

// Código do produto: sem espaços nas pontas e sem caracteres invisíveis de quem copia e cola.
export const limparCodigo = (s: unknown) => String(s ?? "").replace(/[​-‍﻿]/g, "").trim()

// Aplica os códigos lembrados (SKU do app -> código no Bling). Quem já tem `codigo` preenchido e diferente do SKU
// (a pessoa editou) é respeitado; sem código, usa o lembrado ou o próprio SKU.
export function aplicarCodigos<T extends { sku?: string | null; codigo?: string | null }>(linhas: T[], mapa: Record<string, string>): (T & { codigo: string })[] {
  return linhas.map((l) => {
    const sku = limparCodigo(l.sku)
    const escrito = limparCodigo(l.codigo)
    const codigo = escrito && escrito !== sku ? escrito : (sku && mapa[sku]) || escrito || sku
    return { ...l, codigo }
  })
}

export function precisaRenovar(expiraEm: string | null | undefined, agora: number): boolean {
  if (!expiraEm) return true
  const t = Date.parse(expiraEm)
  return Number.isNaN(t) || t - agora < MARGEM_RENOVAR_MS
}

export const dataHoje = (agora: Date) => {
  // Data de São Paulo (UTC-3, sem horário de verão desde 2019), no formato AAAA-MM-DD que o Bling pede.
  const d = new Date(agora.getTime() - 3 * 3600 * 1000)
  return d.toISOString().slice(0, 10)
}

const arredondar = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

// Total do pedido (a tela não soma dinheiro): quantidade x valor de cada linha, em centavos.
export function totalDasLinhas(linhas: { qtd: number; valor: number }[]): number {
  return arredondar(linhas.reduce((s, l) => s + Math.round(l.valor * 100) * l.qtd, 0) / 100)
}

export type LinhaPedido = { produtoId: number; codigo: string; descricao: string; qtd: number; valor: number }

const itemNovo = (i: LinhaPedido) => ({ codigo: i.codigo, descricao: i.descricao, quantidade: i.qtd, valor: i.valor, produto: { id: i.produtoId } })

export function corpoPedido(a: { contatoId: number; hoje: string; itens: LinhaPedido[]; observacoes: string }) {
  return {
    contato: { id: a.contatoId },
    data: a.hoje,
    dataSaida: a.hoje,
    dataPrevista: a.hoje,
    observacoes: a.observacoes,
    itens: a.itens.map(itemNovo),
  }
}

export const observacaoPedido = (a: { numeroPedido?: string | null; cliente?: string | null }) =>
  ["Arvenne", a.numeroPedido ? `pedido nº ${a.numeroPedido}` : null, a.cliente ? `cliente ${a.cliente}` : null].filter(Boolean).join(" – ")

type CorpoErro = { error?: { type?: string; message?: string; description?: string; fields?: { msg?: string; element?: string }[] } }

// Erro do Bling em português simples (o gestor lê isto na tela).
export function traduzirErro(status: number, corpo: unknown): string {
  const e = (corpo as CorpoErro | null)?.error
  const campos = (e?.fields ?? []).map((f) => [f.element, f.msg].filter(Boolean).join(": ")).filter(Boolean)
  if (status === 401 || e?.type === "UNAUTHORIZED" || e?.type === "invalid_token") return REFAZER_CONEXAO
  if (status === 403 || e?.type === "FORBIDDEN") return "O Bling não deixou fazer isso. Confira as permissões do aplicativo no Bling da LR."
  if (status === 429 || e?.type === "TOO_MANY_REQUESTS") return "O Bling pediu para esperar um pouco (muitas chamadas seguidas). Tente de novo em instantes."
  if (status === 404 || e?.type === "RESOURCE_NOT_FOUND") return "O Bling não encontrou o que foi pedido."
  if (status >= 500) return "O Bling está com problema agora. Tente de novo em instantes."
  if (campos.length) return `O Bling recusou o pedido: ${campos.join("; ")}`
  const texto = e?.description || e?.message
  return texto ? `O Bling recusou: ${texto}` : "O Bling recusou o pedido."
}

async function lerJson(r: Response): Promise<unknown> {
  const t = await r.text().catch(() => "")
  try {
    return t ? JSON.parse(t) : null
  } catch {
    return null
  }
}

async function pedirToken(f: FetchFn, id: string, segredo: string, corpo: Record<string, string>, agora: number): Promise<Tokens> {
  const r = await f(BLING_TOKEN, {
    method: "POST",
    headers: { Authorization: basicAuth(id, segredo), "Content-Type": "application/x-www-form-urlencoded", Accept: "1.0" },
    body: new URLSearchParams(corpo).toString(),
  })
  const j = (await lerJson(r)) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: { type?: string; description?: string } } | null
  if (!r.ok || !j?.access_token || !j.refresh_token) {
    const tipo = j?.error?.type
    if (tipo === "invalid_grant" || tipo === "invalid_request") throw new ErroBling(REFAZER_CONEXAO, 409, true)
    if (tipo === "invalid_client") throw new ErroBling("As credenciais do aplicativo Bling (BLING_CLIENT_ID e BLING_CLIENT_SECRET) não conferem. Confira os segredos no Supabase.", 502)
    throw new ErroBling(traduzirErro(r.status || 502, j), 502)
  }
  return { access_token: j.access_token, refresh_token: j.refresh_token, expira_em: new Date(agora + (j.expires_in ?? 21600) * 1000).toISOString() }
}

export const trocarCodigo = (f: FetchFn, id: string, segredo: string, code: string, agora: number) =>
  pedirToken(f, id, segredo, { grant_type: "authorization_code", code }, agora)
export const renovarToken = (f: FetchFn, id: string, segredo: string, refresh: string, agora: number) =>
  pedirToken(f, id, segredo, { grant_type: "refresh_token", refresh_token: refresh }, agora)

export async function chamar(f: FetchFn, token: string, metodo: "GET" | "POST" | "PUT" | "PATCH", caminho: string, opcoes: { consulta?: [string, string][]; corpo?: unknown; limiteMs?: number } = {}): Promise<Resposta> {
  const url = new URL(`${BLING_API}${caminho}`)
  for (const [k, v] of opcoes.consulta ?? []) url.searchParams.append(k, v)
  const r = await f(url.toString(), {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(opcoes.corpo ? { "Content-Type": "application/json" } : {}) },
    body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined,
    ...(opcoes.limiteMs ? { signal: AbortSignal.timeout(opcoes.limiteMs) } : {}),
  })
  return { ok: r.ok, status: r.status, json: await lerJson(r) }
}

export function exigir(r: Resposta): unknown {
  if (!r.ok) throw new ErroBling(traduzirErro(r.status, r.json), r.status === 401 ? 409 : 502, r.status === 401)
  return r.json
}

type ListaProdutos = { data?: { id?: number; codigo?: string; nome?: string; preco?: number }[] }

// Busca os produtos pelos códigos, em lotes de 100 com pausa entre eles. Devolve por código (minúsculo) o que o Bling tem.
// Só leitura, por isso pode repetir: se o Bling pedir para esperar (429), tenta cada lote mais uma vez.
export async function buscarProdutos(f: FetchFn, token: string, codigos: string[], esperar: Esperar = dormir): Promise<Map<string, ProdutoBling>> {
  const unicos = [...new Set(codigos.map(limparCodigo).filter(Boolean))]
  if (unicos.length > MAX_LINHAS) throw new ErroBling(`O pedido tem peças demais para uma vez só (máximo ${MAX_LINHAS} códigos diferentes).`, 400)
  const achados = new Map<string, ProdutoBling>()
  for (let i = 0; i < unicos.length; i += LOTE_CODIGOS) {
    const lote = unicos.slice(i, i + LOTE_CODIGOS)
    const consulta: [string, string][] = [["limite", String(LOTE_CODIGOS)], ["criterio", "2"], ...lote.map((c) => ["codigos[]", c] as [string, string])]
    if (i > 0) await esperar(PAUSA_LOTES_MS)
    let r = await chamar(f, token, "GET", "/produtos", { consulta })
    if (r.status === 429) {
      await esperar(ESPERA_429_MS)
      r = await chamar(f, token, "GET", "/produtos", { consulta })
    }
    const j = exigir(r) as ListaProdutos | null
    for (const p of j?.data ?? []) {
      if (typeof p.id !== "number" || !p.codigo) continue
      achados.set(limparCodigo(p.codigo).toLowerCase(), { id: p.id, codigo: limparCodigo(p.codigo), nome: p.nome ?? p.codigo, preco: Number(p.preco ?? 0) })
    }
  }
  // Quem chama costuma falar com o Bling logo em seguida (criar ou ler o pedido): deixa a conta de chamadas zerar.
  if (unicos.length > LOTE_CODIGOS) await esperar(1000)
  return achados
}

export async function buscarContatos(f: FetchFn, token: string, pesquisa: string) {
  const j = exigir(await chamar(f, token, "GET", "/contatos", { consulta: [["pesquisa", pesquisa], ["criterio", "1"], ["limite", "20"]] })) as {
    data?: { id?: number; nome?: string; numeroDocumento?: string; situacao?: string }[]
  } | null
  return (j?.data ?? [])
    .filter((c) => typeof c.id === "number" && c.situacao !== "E")
    .map((c) => ({ id: c.id as number, nome: c.nome ?? "", documento: c.numeroDocumento ?? "" }))
}

// Gravação sem resposta clara (conexão caiu ou erro 5xx): o Bling pode ter gravado mesmo assim. Nunca repete sozinho e não
// convida a tentar de novo, porque repetir pode duplicar; a pessoa confere no Bling antes.
async function gravar(f: FetchFn, token: string, metodo: "POST" | "PATCH", caminho: string, corpo: unknown, seIncerto: string, limiteMs = LIMITE_GRAVAR_MS): Promise<unknown> {
  let r: Resposta
  try {
    r = await chamar(f, token, metodo, caminho, { corpo, limiteMs })
  } catch (e) {
    console.error("bling gravar", e instanceof Error ? e.message : e)
    throw new ErroBling(seIncerto, 502)
  }
  if (r.status >= 500) throw new ErroBling(seIncerto, 502)
  return exigir(r)
}

// Cria o pedido e lê o número (a criação só devolve o id).
export async function criarPedido(f: FetchFn, token: string, corpo: unknown, limiteMs?: number): Promise<{ id: number; numero: string | null }> {
  const j = (await gravar(f, token, "POST", "/pedidos/vendas", corpo,
    "O Bling não respondeu a tempo e o pedido pode ter sido criado. Confira no Bling da LR antes de tentar de novo.", limiteMs)) as { data?: { id?: number } } | null
  const id = j?.data?.id
  if (typeof id !== "number") throw new ErroBling("O Bling não devolveu o número do pedido. Confira no Bling da LR antes de tentar de novo.", 502)
  let numero: string | null = null
  try {
    const d = exigir(await chamar(f, token, "GET", `/pedidos/vendas/${id}`)) as { data?: { numero?: number | string } } | null
    if (d?.data?.numero != null) numero = String(d.data.numero)
  } catch {
    // O pedido já existe no Bling; sem o número, guardamos o id e a tela avisa.
  }
  return { id, numero }
}

// ---- Adicionar peças a um pedido de venda que já existe ---------------------------------------------------------

export type ItemBling = { id?: number; codigo?: string; descricao?: string; quantidade: number; valor: number; produto?: { id?: number } | null }
export type PedidoBling = {
  id: number
  numero: string
  contatoId: number | null
  contatoNome: string
  situacaoId: number | null
  notaFiscalId: number | null
  itens: ItemBling[]
  total: number | null
}

export const SITUACAO_EM_ABERTO = 6
const NOMES_SITUACAO: Record<number, string> = { 6: "Em aberto", 9: "Atendido", 12: "Cancelado", 15: "Em andamento", 18: "Venda agenciada", 21: "Em digitação", 24: "Verificado" }
export const nomeSituacao = (id: number | null) => (id == null ? "sem situação" : (NOMES_SITUACAO[id] ?? `situação ${id}`))

const numeroOuNulo = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null)

type DadosPedido = {
  id?: number; numero?: number | string; situacao?: { id?: number } | null; notaFiscal?: { id?: number } | null
  contato?: { id?: number; nome?: string } | null; total?: number | string; totalProdutos?: number | string
  itens?: { id?: number; codigo?: string; descricao?: string; quantidade?: number | string; valor?: number | string; produto?: { id?: number } | null }[]
}

function lerPedido(d: DadosPedido | undefined | null): PedidoBling {
  if (!d || typeof d.id !== "number") throw new ErroBling("O Bling não devolveu o pedido. Confira o número e tente de novo.", 502)
  return {
    id: d.id,
    numero: d.numero != null ? String(d.numero) : String(d.id),
    contatoId: d.contato?.id ?? null,
    contatoNome: d.contato?.nome ?? "",
    situacaoId: d.situacao?.id ?? null,
    notaFiscalId: d.notaFiscal?.id || null,
    total: numeroOuNulo(d.total) ?? numeroOuNulo(d.totalProdutos),
    itens: (d.itens ?? []).map((i) => ({
      ...(typeof i.id === "number" ? { id: i.id } : {}),
      codigo: i.codigo ?? "",
      descricao: i.descricao ?? "",
      quantidade: numeroOuNulo(i.quantidade) ?? 0,
      valor: numeroOuNulo(i.valor) ?? 0,
      produto: i.produto ?? null,
    })),
  }
}

export async function buscarPedido(f: FetchFn, token: string, id: number): Promise<PedidoBling> {
  const j = exigir(await chamar(f, token, "GET", `/pedidos/vendas/${id}`)) as { data?: DadosPedido } | null
  return lerPedido(j?.data)
}

// Pelo número que a pessoa vê no Bling. Confere o número de cada item da lista (não confia no filtro).
export async function buscarPedidoPorNumero(f: FetchFn, token: string, numero: string): Promise<PedidoBling> {
  const j = exigir(await chamar(f, token, "GET", "/pedidos/vendas", { consulta: [["numero", numero], ["limite", "10"]] })) as { data?: { id?: number; numero?: number | string }[] } | null
  const achado = (j?.data ?? []).find((p) => typeof p.id === "number" && String(p.numero) === numero)
  if (!achado) throw new ErroBling(`Não achei o pedido nº ${numero} no Bling da LR. Confira o número.`, 404)
  return buscarPedido(f, token, achado.id as number)
}

// Só pedido "Em aberto" e sem nota fiscal pode receber peça. O motivo vai para a tela em português.
export function podeAlterar(p: Pick<PedidoBling, "situacaoId" | "notaFiscalId">): { pode: boolean; motivo: string | null } {
  if (p.notaFiscalId) return { pode: false, motivo: "Este pedido já tem nota fiscal no Bling e não pode mais receber peças." }
  if (p.situacaoId !== SITUACAO_EM_ABERTO)
    return { pode: false, motivo: `Este pedido está como "${nomeSituacao(p.situacaoId)}" no Bling. Só pedido "Em aberto" pode receber peças.` }
  return { pode: true, motivo: null }
}

// O pedido que já existe mais as peças novas também respeita o limite de linhas.
export function cabeNoPedido(linhas: number): { pode: boolean; motivo: string | null } {
  if (linhas <= MAX_LINHAS) return { pode: true, motivo: null }
  return { pode: false, motivo: `Com estas peças o pedido ficaria com ${linhas} linhas. O máximo é ${MAX_LINHAS}. Gere um pedido novo com o restante.` }
}

// Linha depois de juntar: `antes` é a quantidade que já estava no pedido (null = linha nova).
export type ItemJunto = { item: ItemBling; antes: number | null }

const centavos = (n: number) => Math.round(n * 100)

// Peça igual (mesmo produto, ou mesmo código sem diferenciar maiúsculas) E mesmo valor soma a quantidade, mantendo o id da
// linha; valor diferente vira linha nova. Linhas que não casam seguem como vieram.
export function juntarItens(existentes: ItemBling[], novos: LinhaPedido[]): ItemJunto[] {
  const lista: ItemJunto[] = existentes.map((item) => ({ item: { ...item }, antes: item.quantidade }))
  for (const n of novos) {
    const igual = lista.find(({ item }) =>
      centavos(item.valor) === centavos(n.valor) &&
      ((item.produto?.id != null && item.produto.id === n.produtoId) || (!!item.codigo && item.codigo.toLowerCase() === n.codigo.toLowerCase())))
    if (igual) igual.item.quantidade += n.qtd
    else lista.push({ item: { codigo: n.codigo, descricao: n.descricao, quantidade: n.qtd, valor: n.valor, produto: { id: n.produtoId } }, antes: null })
  }
  return lista
}

// Corpo do PATCH: só `itens`. Linha que já existia e mudou vai inteira, com o id e a quantidade nova (se o Bling tratar
// a linha como substituição, o preço e o produto continuam lá); linha nova vai completa e sem id; o que
// não mudou nem entra (o Bling mantém). O resto do pedido (parcelas, transporte, observações...) nem é mencionado.
export function corpoAtualizacao(junto: ItemJunto[]) {
  const itens: Record<string, unknown>[] = []
  for (const { item, antes } of junto) {
    if (antes === null) {
      const { id: _id, ...semId } = item
      itens.push(semId)
    } else if (item.quantidade !== antes) {
      if (item.id == null) throw new ErroBling("O Bling não deu o código de uma linha do pedido. Some a quantidade direto no Bling.", 502)
      itens.push({ ...item }) // a linha inteira (código, descrição, valor, produto) com o id e a quantidade nova
    }
  }
  return { itens }
}

export const linhasDoJunto = (junto: ItemJunto[]) => junto.map(({ item, antes }) => ({
  codigo: item.codigo ?? "", descricao: item.descricao ?? "", qtd: item.quantidade, valor: item.valor, antes,
}))

export const totalDoJunto = (junto: ItemJunto[]) => totalDasLinhas(junto.map(({ item }) => ({ qtd: item.quantidade, valor: item.valor })))

export async function alterarItens(f: FetchFn, token: string, id: number, corpo: unknown, limiteMs?: number): Promise<void> {
  await gravar(f, token, "PATCH", `/pedidos/vendas/${id}`, corpo,
    "O Bling não respondeu a tempo e as peças podem ter sido adicionadas. Confira o pedido no Bling da LR antes de tentar de novo.", limiteMs)
}
