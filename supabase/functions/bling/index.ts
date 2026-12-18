// Pedido de venda da LR direto no Bling (API v3). O navegador nunca vê token do Bling: tudo passa por aqui.
//
// Entrada (POST, só quem está logado): { acao, ... }
//   conectar_inicio  (gestor)                       → { url } do Bling para autorizar o aplicativo
//   conectar_fim     (gestor) code, state           → troca o code por tokens e grava
//   contatos         (gestor) busca                 → contatos do Bling da LR (para escolher a Arvenne)
//   definir_contato  (gestor) id, nome              → grava qual contato é a Arvenne
//   salvar_codigo    (gestor) sku, codigo           → lembra "SKU do app → código no Bling"
//   apagar_codigo    (gestor) sku
//   preparar         pedido_id?, itens[{sku?,codigo?,qtd,valor?}]   → confere no Bling: código, nome, preço, total
//   gerar            pedido_id?, itens[{sku?,codigo,qtd,valor?}], lembrar[{sku,codigo}], confirmar_repetido?
//   ver_pedido       numero | bling_id, itens[...], pedido_id?  → o pedido de venda que já existe no Bling, com as peças
//                    atuais, as de depois de adicionar e se pode mudar (só "Em aberto" e sem nota fiscal). Não grava nada.
//   adicionar        numero | bling_id, itens[...], lembrar[...], pedido_id?, confirmar_repetido?  → relê o pedido no
//                    Bling, soma as peças (PATCH só de itens), relê e devolve o total do Bling.
//   buscar_produto  (qualquer pessoa da equipe) codigo → { ok, encontrado, nome?, preco? }: acha o produto no Bling pelo código
//                    exato (cadastro de produtos: avisa se o código já existe). Não grava nada.
//   sincronizar     (só o agendamento, com x-cron-secret igual ao CRON_SECRET, ou o gestor) → lê todos os produtos ativos do Bling e
//                    atualiza a cópia `bling_produtos` (produto que sumiu ganha sumiu_em; nada é apagado). Se o Bling falhar, a
//                    tabela fica como estava. Lista grande: guarda a página em que parou e a próxima chamada continua.
// Com pedido_id, vale quem VÊ o pedido (RLS, com o login de quem chamou); sem ele, só o gestor.
// Saída: { ok: true, ... } ou { erro } em português simples, com status 4xx/5xx.
// Segredos (só no painel do Supabase): BLING_CLIENT_ID e BLING_CLIENT_SECRET.

import { admin, comoUsuario, cors, json } from "../_shared/http.ts"
import {
  alterarItens, aplicarCodigos, buscarContatos, buscarPedido, buscarPedidoPorNumero, buscarProdutos, cabeNoPedido, corpoAtualizacao, corpoPedido, criarPedido,
  dataHoje, ErroBling, juntarItens, limparCodigo, linhasDoJunto, LOTE_CODIGOS, MAX_LINHAS, nomeSituacao, observacaoPedido, podeAlterar, precisaRenovar,
  renovarToken, totalDasLinhas, totalDoJunto, trocarCodigo, urlAutorizar, type Conexao, type FetchFn, type PedidoBling, type ProdutoBling,
} from "../_shared/bling.ts"
import { sincronizarProdutos, type BancoBling, type ExistenteBling } from "../_shared/bling-tabela.ts"

type Item = { sku?: unknown; codigo?: unknown; qtd?: unknown; valor?: unknown }
type Corpo = {
  acao?: string; code?: string; state?: string; busca?: string; id?: unknown; nome?: unknown; sku?: unknown; codigo?: unknown
  pedido_id?: string; itens?: Item[]; lembrar?: { sku?: unknown; codigo?: unknown }[]; confirmar_repetido?: boolean
  numero?: unknown; bling_id?: unknown
}
type Cliente = ReturnType<typeof comoUsuario>
type Admin = ReturnType<typeof admin>
type PedidoApp = { id: string; numero: string | null; cliente_nome: string | null; pedido_fornecedor_em: string | null }
type Anterior = { bling_numero: string | null; bling_id: number; criado_em: string }
type LinhaOk = { sku: string | null; codigo: string; qtd: number; valor: number | null }

const f: FetchFn = (url, init) => fetch(url, init)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function credenciais() {
  const id = Deno.env.get("BLING_CLIENT_ID"), segredo = Deno.env.get("BLING_CLIENT_SECRET")
  if (!id || !segredo) throw new ErroBling("Faltam os segredos BLING_CLIENT_ID e BLING_CLIENT_SECRET no painel do Supabase (Edge Functions > Secrets).", 500)
  return { id, segredo }
}

// Token do Bling pronto para usar. Renova sozinho quando faltam menos de 5 min. O refresh_token do Bling vale uma vez só:
// se duas chamadas renovam juntas, quem perde a corrida usa o par que a vencedora gravou.
async function tokenValido(sb: ReturnType<typeof admin>): Promise<string> {
  const ler = async () => ((await sb.from("bling_conexao").select("*").eq("id", true).maybeSingle()).data ?? null) as Conexao | null
  const c = await ler()
  if (!c?.refresh_token) throw new ErroBling("O Bling ainda não está conectado. Abra a aba PDV LR e toque em Conectar ao Bling.", 409, true)
  if (c.access_token && !precisaRenovar(c.expira_em, Date.now())) return c.access_token
  const { id, segredo } = credenciais()
  try {
    const novo = await renovarToken(f, id, segredo, c.refresh_token, Date.now())
    const { data } = await sb.from("bling_conexao").update(novo).eq("id", true).eq("refresh_token", c.refresh_token).select("id")
    if (data?.length) return novo.access_token
    const atual = await ler() // outra chamada renovou antes
    if (atual?.access_token) return atual.access_token
    return novo.access_token
  } catch (e) {
    if (e instanceof ErroBling && e.reconectar) {
      const atual = await ler()
      if (atual?.refresh_token && atual.refresh_token !== c.refresh_token && atual.access_token) return atual.access_token // outra chamada já renovou
      await sb.from("bling_conexao").update({ access_token: null, refresh_token: null, expira_em: null }).eq("id", true).eq("refresh_token", c.refresh_token)
    }
    throw e
  }
}

async function nomeDeQuem(req: Request, sb: ReturnType<typeof admin>): Promise<string | null> {
  const { data: membro } = await comoUsuario(req).rpc("membro_atual")
  if (!membro) return null
  const { data } = await sb.from("equipe").select("nome").eq("id", membro as string).maybeSingle()
  return (data as { nome?: string } | null)?.nome ?? null
}

// Valida as linhas que chegam do navegador. Nada de confiar no que veio: quantidade inteira, valor número, código texto.
function linhasDe(itens: Item[] | undefined): LinhaOk[] {
  if (!Array.isArray(itens) || itens.length === 0) throw new ErroBling("Coloque pelo menos uma peça no pedido.", 400)
  if (itens.length > MAX_LINHAS) throw new ErroBling(`Peças demais para uma vez só (máximo ${MAX_LINHAS} linhas).`, 400)
  return itens.map((i, n) => {
    const qtd = Number(i.qtd)
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 9999) throw new ErroBling(`A quantidade da linha ${n + 1} precisa ser um número inteiro de 1 a 9999.`, 400)
    const valor = i.valor == null || i.valor === "" ? null : Number(i.valor)
    if (valor != null && (!Number.isFinite(valor) || valor < 0 || valor > 1_000_000)) throw new ErroBling(`O preço da linha ${n + 1} não é válido.`, 400)
    const sku = limparCodigo(i.sku) || null
    return { sku, codigo: limparCodigo(i.codigo) || sku || "", qtd, valor: valor == null ? null : Math.round(valor * 100) / 100 }
  })
}

// Pedido do app (com o login de quem chamou: a RLS responde se a pessoa o vê).
async function pedidoDoApp(eu: Cliente, pedidoId: string): Promise<PedidoApp> {
  if (!UUID.test(pedidoId)) throw new ErroBling("Pedido inválido.", 400)
  const { data, error } = await eu.from("pedidos").select("id, numero, cliente_nome, pedido_fornecedor_em").eq("id", pedidoId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new ErroBling("Você não tem acesso a este pedido.", 403)
  return data as PedidoApp
}

async function ultimoGerado(sb: Admin, pedido: PedidoApp | null): Promise<Anterior | null> {
  if (!pedido) return null
  return ((await sb.from("bling_pedidos").select("bling_numero, bling_id, criado_em").eq("pedido_id", pedido.id).order("criado_em", { ascending: false }).limit(1)).data?.[0] ?? null) as Anterior | null
}

// Confere as linhas no Bling. `usarMapa`: no preparar o código editado vence o lembrado; no gerar/adicionar o código já veio
// conferido, então só confirmamos.
async function resolverLinhas(sb: Admin, token: string, linhas: LinhaOk[], usarMapa: boolean) {
  const skus = [...new Set(linhas.map((l) => l.sku).filter((s): s is string => !!s))]
  const mapa: Record<string, string> = {}
  // Em partes: a lista vai no endereço da consulta, e 1000 SKUs de uma vez não caberiam. Falha para tudo: seguir sem os
  // códigos lembrados poderia pôr a peça errada no pedido.
  for (let i = 0; i < skus.length; i += LOTE_CODIGOS) {
    const { data, error } = await sb.from("bling_codigos").select("sku, codigo_bling").in("sku", skus.slice(i, i + LOTE_CODIGOS))
    if (error) throw new Error(error.message)
    for (const r of (data ?? []) as { sku: string; codigo_bling: string }[]) mapa[r.sku] = r.codigo_bling
  }
  const comCodigo = aplicarCodigos(linhas, usarMapa ? mapa : {})
  const vistas = comCodigo.map((l) => ({ ...l, lembrado: !!(l.sku && mapa[l.sku] && l.codigo === mapa[l.sku]) }))
  const produtos = await buscarProdutos(f, token, vistas.map((l) => l.codigo))
  return vistas.map((l) => {
    const p = produtos.get(l.codigo.toLowerCase())
    return { ...l, produto: p ?? null, valor_final: l.valor ?? p?.preco ?? 0 }
  })
}

// Lembra "SKU do app → código do Bling" que a pessoa trocou na tela.
async function lembrarCodigos(sb: Admin, lista: Corpo["lembrar"], quem: string | null, avisos: string[]) {
  const lembrar = (Array.isArray(lista) ? lista : [])
    .map((l) => ({ sku: limparCodigo(l.sku), codigo: limparCodigo(l.codigo) })).filter((l) => l.sku && l.codigo && l.sku !== l.codigo).slice(0, MAX_LINHAS)
  if (!lembrar.length) return
  const { error } = await sb.from("bling_codigos").upsert(lembrar.map((l) => ({ sku: l.sku, codigo_bling: l.codigo, atualizado_por: quem, atualizado_em: new Date().toISOString() })))
  if (error) { console.error("bling codigos", error.message); avisos.push("Não consegui lembrar os códigos trocados.") }
}

// Marca o passo "Pedido LR" no pedido do app. Com o login da pessoa: vale a RLS, o histórico (pedido_lr) e o avanço
// automático da etapa no gatilho do banco.
async function marcarPedidoDoApp(eu: Cliente, pedido: PedidoApp | null, numero: string, avisos: string[], feito: string) {
  if (!pedido) return
  const campos: Record<string, string> = { pedido_fornecedor_numero: numero }
  if (!pedido.pedido_fornecedor_em) campos.pedido_fornecedor_em = new Date().toISOString()
  const { error } = await eu.from("pedidos").update(campos).eq("id", pedido.id)
  if (error) { console.error("bling pedido", error.message); avisos.push(`${feito}, mas não consegui marcar o passo como feito. Marque à mão.`) }
}

// Identifica o pedido de venda no Bling: pelo id (veio da lista do app) ou pelo número que a pessoa escreveu.
function alvoDoPedido(corpo: Corpo): { blingId: number } | { numero: string } {
  if (corpo.bling_id != null && corpo.bling_id !== "") {
    const id = Number(corpo.bling_id)
    if (!Number.isInteger(id) || id <= 0) throw new ErroBling("Pedido do Bling inválido.", 400)
    return { blingId: id }
  }
  const numero = limparCodigo(corpo.numero)
  if (!/^[0-9]{1,12}$/.test(numero)) throw new ErroBling("Informe o número do pedido no Bling (só números).", 400)
  return { numero }
}

// Registro em `bling_pedidos` (sem migration): atualiza a linha do pedido se já existe (gerado pelo app), senão cria (pedido
// que nasceu direto no Bling).
async function registrarAdicao(sb: Admin, a: { pedidoId: string | null; bling: PedidoBling; itens: unknown[]; total: number; quem: string | null }) {
  const { data } = await sb.from("bling_pedidos").select("id, pedido_id").eq("bling_id", a.bling.id)
  const linha = ((data ?? []) as { id: string; pedido_id: string | null }[]).find((r) => (a.pedidoId ? r.pedido_id === a.pedidoId : true))
  if (linha) return (await sb.from("bling_pedidos").update({ itens: a.itens, total: a.total }).eq("id", linha.id)).error
  return (await sb.from("bling_pedidos").insert({ pedido_id: a.pedidoId, bling_id: a.bling.id, bling_numero: a.bling.numero, itens: a.itens, total: a.total, criado_por: a.quem })).error
}

// Escrita na cópia local: só aqui, com service_role (o app não grava).
function bancoBling(sb: Admin): BancoBling {
  const ok = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message) }
  return {
    lerEstado: async () => {
      const { data, error } = await sb.from("bling_sincronizacao").select("pagina_proxima, ciclo_inicio, ciclo_total").eq("id", true).maybeSingle()
      if (error) throw new Error(error.message)
      return (data ?? { pagina_proxima: 1, ciclo_inicio: null, ciclo_total: 0 }) as { pagina_proxima: number; ciclo_inicio: string | null; ciclo_total: number }
    },
    lerExistentes: async () => {
      const todas: ExistenteBling[] = []
      for (let de = 0; ; de += 1000) {
        const r = await sb.from("bling_produtos").select("codigo, codigo_original, nome, preco, situacao, id_bling, sumiu_em").order("codigo").range(de, de + 999)
        if (r.error) throw new Error(r.error.message)
        todas.push(...(r.data as ExistenteBling[]))
        if (r.data.length < 1000) return todas
      }
    },
    gravarLote: async (linhas) => ok(await sb.from("bling_produtos").upsert(linhas, { onConflict: "codigo" })),
    marcarSumidos: async (codigos, quando) => {
      for (let i = 0; i < codigos.length; i += 200) ok(await sb.from("bling_produtos").update({ sumiu_em: quando }).is("sumiu_em", null).in("codigo", codigos.slice(i, i + 200)))
    },
    marcarSumidosAntesDe: async (antesDe) => ok(await sb.from("bling_produtos").update({ sumiu_em: new Date().toISOString() }).is("sumiu_em", null).lt("atualizado_em", antesDe)),
    gravarSincronizacao: async (s) => ok(await sb.from("bling_sincronizacao").update(s).eq("id", true)),
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405)

  // O agendamento (pg_cron) chega sem login, com o CRON_SECRET; ele só pode pedir `sincronizar`.
  const segredo = Deno.env.get("CRON_SECRET")
  const doAgendamento = !!segredo && req.headers.get("x-cron-secret") === segredo
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "")
  if (!jwt && !doAgendamento) return json({ erro: "Entre no app para fazer isso." }, 401)
  const eu = comoUsuario(req)
  const { data: gestor, error: erroGestor } = doAgendamento ? { data: true, error: null } : await eu.rpc("sou_gestor")
  if (erroGestor) return json({ erro: "Entre no app para fazer isso." }, 401)
  const ehGestor = gestor === true

  try {
    const corpo = (await req.json().catch(() => ({}))) as Corpo
    const acao = corpo.acao ?? ""
    const sb = admin()
    const soGestor = () => { if (!ehGestor) throw new ErroBling("Só o gestor pode fazer isso.", 403) }
    if (doAgendamento && acao !== "sincronizar") return json({ erro: "O agendamento só pode sincronizar." }, 403)

    if (acao === "sincronizar") {
      soGestor()
      return json({ ok: true, ...(await sincronizarProdutos(f, await tokenValido(sb), bancoBling(sb))) })
    }

    if (acao === "conectar_inicio") {
      soGestor()
      const { id } = credenciais()
      const estado = crypto.randomUUID()
      const { error } = await sb.from("bling_conexao").upsert({ id: true, estado_oauth: estado, estado_expira: new Date(Date.now() + 10 * 60_000).toISOString() })
      if (error) throw new Error(error.message)
      return json({ ok: true, url: urlAutorizar(id, estado) })
    }

    if (acao === "conectar_fim") {
      soGestor()
      const code = limparCodigo(corpo.code), state = limparCodigo(corpo.state)
      if (!code || !state) return json({ erro: "O Bling não devolveu o código de autorização. Toque em Conectar ao Bling de novo." }, 400)
      // O estado vale uma vez só: o primeiro que o apaga é quem segue (evita refazer com o mesmo retorno).
      const { data: usado } = await sb.from("bling_conexao").update({ estado_oauth: null, estado_expira: null })
        .eq("id", true).eq("estado_oauth", state).gt("estado_expira", new Date().toISOString()).select("id")
      if (!usado?.length) return json({ erro: "A conexão expirou ou já foi usada. Toque em Conectar ao Bling de novo." }, 409)
      const { id, segredo } = credenciais()
      const tokens = await trocarCodigo(f, id, segredo, code, Date.now())
      const { error } = await sb.from("bling_conexao").update({ ...tokens, conectado_por: await nomeDeQuem(req, sb), conectado_em: new Date().toISOString() }).eq("id", true)
      if (error) throw new Error(error.message)
      return json({ ok: true })
    }

    if (acao === "contatos") {
      soGestor()
      const busca = limparCodigo(corpo.busca)
      if (busca.length < 2) return json({ erro: "Digite pelo menos 2 letras do nome ou o CNPJ." }, 400)
      return json({ ok: true, contatos: await buscarContatos(f, await tokenValido(sb), busca) })
    }

    if (acao === "definir_contato") {
      soGestor()
      const id = Number(corpo.id), nome = limparCodigo(corpo.nome)
      if (!Number.isInteger(id) || id <= 0 || !nome) return json({ erro: "Escolha um contato da lista." }, 400)
      const { error } = await sb.from("bling_conexao").update({ contato_id: id, contato_nome: nome.slice(0, 200) }).eq("id", true)
      if (error) throw new Error(error.message)
      return json({ ok: true })
    }

    if (acao === "salvar_codigo" || acao === "apagar_codigo") {
      soGestor()
      const sku = limparCodigo(corpo.sku)
      if (!sku) return json({ erro: "Informe o código do app." }, 400)
      if (acao === "apagar_codigo") {
        const { error } = await sb.from("bling_codigos").delete().eq("sku", sku)
        if (error) throw new Error(error.message)
        return json({ ok: true })
      }
      const codigo = limparCodigo(corpo.codigo)
      if (!codigo) return json({ erro: "Informe o código do Bling." }, 400)
      const { error } = await sb.from("bling_codigos").upsert({ sku, codigo_bling: codigo, atualizado_por: await nomeDeQuem(req, sb), atualizado_em: new Date().toISOString() })
      if (error) throw new Error(error.message)
      return json({ ok: true })
    }

    if (acao === "buscar_produto") {
      // Aberta a toda a equipe (não só o gestor), mas só a quem é da equipe: login sem cadastro no Time não passa.
      if (!ehGestor) {
        const { data: membro } = await eu.rpc("membro_atual")
        if (!membro) throw new ErroBling("Só a equipe pode fazer isso.", 403)
      }
      const codigo = limparCodigo(corpo.codigo)
      if (!codigo) return json({ erro: "Informe o código do produto." }, 400)
      if (codigo.length > 100) return json({ erro: "Código grande demais." }, 400)
      // Só produto ATIVO (buscarProdutos usa criterio=2): inativo no Bling conta como "não encontrado". Erro do Bling já vem em
      // português; falha de rede (Bling fora do ar) também.
      let achado: ProdutoBling | undefined
      try {
        achado = (await buscarProdutos(f, await tokenValido(sb), [codigo])).get(codigo.toLowerCase())
      } catch (e) {
        if (e instanceof ErroBling) throw e
        console.error("bling buscar_produto", e instanceof Error ? e.message : e)
        throw new ErroBling("Não consegui falar com o Bling agora. Tente de novo em instantes.", 502)
      }
      return json(achado ? { ok: true, encontrado: true, nome: achado.nome, preco: achado.preco } : { ok: true, encontrado: false })
    }

    if (acao === "preparar" || acao === "gerar") {
      // Quem pode: com pedido, quem vê o pedido (a RLS responde pela própria pessoa); sem pedido, o gestor.
      let pedido: PedidoApp | null = null
      if (corpo.pedido_id != null) pedido = await pedidoDoApp(eu, corpo.pedido_id)
      else soGestor()

      const linhas = linhasDe(corpo.itens)
      const anterior = await ultimoGerado(sb, pedido)

      const token = await tokenValido(sb)
      const resolvidas = await resolverLinhas(sb, token, linhas, acao === "preparar")

      if (acao === "preparar") {
        return json({
          ok: true,
          ja_gerado: anterior ? { numero: anterior.bling_numero, bling_id: anterior.bling_id, criado_em: anterior.criado_em } : null,
          linhas: resolvidas.map((l) => ({
            sku: l.sku, codigo: l.codigo, qtd: l.qtd, lembrado: l.lembrado, achou: !!l.produto,
            descricao: l.produto?.nome ?? null, valor: l.produto ? l.valor_final : null, valor_bling: l.produto?.preco ?? null,
          })),
          total: totalDasLinhas(resolvidas.filter((l) => l.produto).map((l) => ({ qtd: l.qtd, valor: l.valor_final }))),
        })
      }

      // gerar
      if (anterior && corpo.confirmar_repetido !== true) {
        return json({ erro: `Este pedido já foi gerado no Bling (nº ${anterior.bling_numero ?? anterior.bling_id}). Confirme para gerar outro.` }, 409)
      }
      const faltam = resolvidas.filter((l) => !l.produto).map((l) => l.codigo)
      if (faltam.length) return json({ erro: `Não achei no Bling: ${faltam.join(", ")}. Corrija o código e confira de novo.` }, 400)
      const { data: con } = await sb.from("bling_conexao").select("contato_id").eq("id", true).maybeSingle()
      const contatoId = (con as { contato_id?: number | null } | null)?.contato_id
      if (!contatoId) return json({ erro: "Escolha o cliente Arvenne na aba PDV LR antes de gerar pedidos." }, 409)

      const itens = resolvidas.map((l) => ({ produtoId: l.produto!.id, codigo: l.produto!.codigo, descricao: l.produto!.nome, qtd: l.qtd, valor: l.valor_final }))
      const total = totalDasLinhas(itens)
      const criado = await criarPedido(f, token, corpoPedido({
        contatoId, hoje: dataHoje(new Date()), itens, observacoes: observacaoPedido({ numeroPedido: pedido?.numero, cliente: pedido?.cliente_nome }),
      }))
      const numero = criado.numero ?? String(criado.id)
      const quem = await nomeDeQuem(req, sb)
      const avisos: string[] = []

      const { error: erroRegistro } = await sb.from("bling_pedidos").insert({
        pedido_id: pedido?.id ?? null, bling_id: criado.id, bling_numero: criado.numero, total, criado_por: quem,
        itens: resolvidas.map((l) => ({ sku: l.sku, codigo: l.codigo, descricao: l.produto!.nome, qtd: l.qtd, valor: l.valor_final })),
      })
      if (erroRegistro) { console.error("bling registro", erroRegistro.message); avisos.push("O pedido foi criado no Bling, mas não ficou no histórico do app.") }

      await lembrarCodigos(sb, corpo.lembrar, quem, avisos)
      await marcarPedidoDoApp(eu, pedido, numero, avisos, "O pedido foi criado no Bling")
      return json({ ok: true, bling_id: criado.id, numero, total, avisos })
    }

    if (acao === "ver_pedido" || acao === "adicionar") {
      // Mesma permissão do gerar: com pedido, quem o vê; sem pedido, o gestor.
      let pedido: PedidoApp | null = null
      if (corpo.pedido_id != null) pedido = await pedidoDoApp(eu, corpo.pedido_id)
      else soGestor()

      const alvo = alvoDoPedido(corpo)
      const linhas = linhasDe(corpo.itens)
      const anterior = acao === "adicionar" ? await ultimoGerado(sb, pedido) : null
      if (anterior && corpo.confirmar_repetido !== true) {
        return json({ erro: `Este pedido já foi gerado no Bling (nº ${anterior.bling_numero ?? anterior.bling_id}). Confirme para adicionar mesmo assim.` }, 409)
      }

      const token = await tokenValido(sb)
      const resolvidas = await resolverLinhas(sb, token, linhas, false)
      const faltam = resolvidas.filter((l) => !l.produto).map((l) => l.codigo)
      if (faltam.length) return json({ erro: `Não achei no Bling: ${faltam.join(", ")}. Corrija o código e confira de novo.` }, 400)
      const novas = resolvidas.map((l) => ({ produtoId: l.produto!.id, codigo: l.produto!.codigo, descricao: l.produto!.nome, qtd: l.qtd, valor: l.valor_final }))

      // Sempre o estado de agora no Bling (não o que a tela viu): o pedido pode ter sido atendido ou faturado nesse meio tempo.
      const bling = "blingId" in alvo ? await buscarPedido(f, token, alvo.blingId) : await buscarPedidoPorNumero(f, token, alvo.numero)
      const junto = juntarItens(bling.itens, novas)
      const situacao = podeAlterar(bling)
      const permissao = situacao.pode ? cabeNoPedido(junto.length) : situacao

      if (acao === "ver_pedido") {
        const { data: con } = await sb.from("bling_conexao").select("contato_id").eq("id", true).maybeSingle()
        const contatoApp = (con as { contato_id?: number | null } | null)?.contato_id ?? null
        return json({
          ok: true, bling_id: bling.id, numero: bling.numero, contato_nome: bling.contatoNome,
          cliente_diferente: contatoApp != null && bling.contatoId != null && bling.contatoId !== contatoApp,
          situacao: nomeSituacao(bling.situacaoId), pode_alterar: permissao.pode, motivo: permissao.motivo,
          itens_atuais: linhasDoJunto(bling.itens.map((item) => ({ item, antes: item.quantidade }))).map(({ antes: _antes, ...l }) => l),
          itens_depois: linhasDoJunto(junto), total_atual: bling.total, total_depois: totalDoJunto(junto),
        })
      }

      // adicionar
      if (!permissao.pode) throw new ErroBling(permissao.motivo ?? "Este pedido não pode mais receber peças.", 409)
      await alterarItens(f, token, bling.id, corpoAtualizacao(junto))
      const avisos: string[] = []
      let depois: PedidoBling | null = null
      try { depois = await buscarPedido(f, token, bling.id) } catch { avisos.push("As peças foram adicionadas, mas não consegui reler o pedido no Bling para conferir o total. Confira no Bling.") }
      const total = depois?.total ?? totalDoJunto(junto)
      const quem = await nomeDeQuem(req, sb)
      const skuPorCodigo = new Map(resolvidas.map((l) => [l.produto!.codigo.toLowerCase(), l.sku]))
      const itensRegistro = (depois?.itens ?? junto.map((j) => j.item)).map((i) => ({
        sku: skuPorCodigo.get((i.codigo ?? "").toLowerCase()) ?? null, codigo: i.codigo ?? "", descricao: i.descricao ?? "", qtd: i.quantidade, valor: i.valor,
      }))
      const erroRegistro = await registrarAdicao(sb, { pedidoId: pedido?.id ?? null, bling, itens: itensRegistro, total, quem })
      if (erroRegistro) { console.error("bling registro", erroRegistro.message); avisos.push("As peças foram adicionadas no Bling, mas o histórico do app não foi atualizado.") }

      await lembrarCodigos(sb, corpo.lembrar, quem, avisos)
      await marcarPedidoDoApp(eu, pedido, bling.numero, avisos, "As peças foram adicionadas no Bling")
      return json({ ok: true, bling_id: bling.id, numero: bling.numero, total, avisos })
    }

    return json({ erro: "Ação desconhecida." }, 400)
  } catch (e) {
    if (e instanceof ErroBling) return json({ erro: e.message, reconectar: e.reconectar || undefined }, e.status)
    console.error("bling", e instanceof Error ? e.message : e)
    return json({ erro: "Não foi possível concluir agora. Tente de novo em instantes." }, 500)
  }
})
