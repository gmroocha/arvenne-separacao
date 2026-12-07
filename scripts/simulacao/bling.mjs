// Função Edge `bling` de mentira para a simulação e os testes e2e: nenhuma chamada ao Bling, ao Supabase real ou a segredo.
// Responde no mesmo formato da função de verdade (supabase/functions/bling), com um "Bling" fictício em memória
// (`estado.produtos`: código -> { id, nome, preco }) e grava só no banco em memória da simulação.
// `estado.pedidos` são pedidos de venda que já existem no Bling de mentira: número -> { id, situacao (6 = Em aberto),
// contato: { id, nome }, notaFiscal, itens: [{ codigo, descricao, qtd, valor }] }. As ações ver_pedido/adicionar espelham a
// regra da função de verdade (só "Em aberto" e sem nota; peça igual com o mesmo valor soma; valor diferente vira linha nova).
// O que cada ação recebe fica em `estado.chamadas`, para o teste conferir o que a tela enviou.

export function criarEstadoBling() {
  return { produtos: {}, pedidos: {}, chamadas: [], contatos: [], proximoNumero: 5001, erro: null, papel: undefined }
}

const total = (linhas) => Math.round(linhas.reduce((s, l) => s + Math.round(l.valor * 100) * l.qtd, 0)) / 100
const NOMES_SITUACAO = { 6: "Em aberto", 9: "Atendido", 12: "Cancelado", 15: "Em andamento" }
const nomeSituacao = (id) => NOMES_SITUACAO[id] ?? `situação ${id}`

function motivo(p) {
  if (p.notaFiscal) return "Este pedido já tem nota fiscal no Bling e não pode mais receber peças."
  if (p.situacao !== 6) return `Este pedido está como "${nomeSituacao(p.situacao)}" no Bling. Só pedido "Em aberto" pode receber peças.`
  return null
}

// Mesma regra de juntarItens: mesmo código (sem diferenciar maiúsculas) e mesmo valor soma; senão, linha nova.
function juntar(existentes, novas) {
  const lista = existentes.map((i) => ({ ...i, antes: i.qtd }))
  for (const n of novas) {
    const igual = lista.find((i) => i.codigo.toLowerCase() === n.codigo.toLowerCase() && Math.round(i.valor * 100) === Math.round(n.valor * 100))
    if (igual) igual.qtd += n.qtd
    else lista.push({ codigo: n.codigo, descricao: n.descricao, qtd: n.qtd, valor: n.valor, antes: null })
  }
  return lista
}

export async function responderBling(dados, { banco, estado, cors }) {
  estado.chamadas.push(dados)
  const resp = (status, json) => ({ status, json, headers: cors })
  const ok = (extra = {}) => resp(200, { ok: true, ...extra })
  if (estado.erro) return resp(estado.erro.status ?? 502, { erro: estado.erro.mensagem })
  const gestor = estado.papel !== "funcionaria"
  const gestorSo = ["conectar_inicio", "conectar_fim", "contatos", "definir_contato", "salvar_codigo", "apagar_codigo"]
  if ((gestorSo.includes(dados.acao) || (["preparar", "gerar", "ver_pedido", "adicionar"].includes(dados.acao) && !dados.pedido_id)) && !gestor)
    return resp(403, { erro: "Só o gestor pode fazer isso." })

  if (dados.acao === "conectar_inicio") return ok({ url: "https://www.bling.com.br/Api/v3/oauth/authorize?response_type=code&client_id=ficticio&state=ficticio" })
  if (dados.acao === "conectar_fim") {
    await banco.query(`insert into bling_conexao(id, access_token, refresh_token, expira_em, conectado_em) values (true,'t','r', now() + interval '6 hours', now())
      on conflict (id) do update set access_token='t', refresh_token='r', expira_em=now() + interval '6 hours', conectado_em=now()`)
    return ok()
  }
  if (dados.acao === "contatos") return ok({ contatos: estado.contatos })
  if (dados.acao === "definir_contato") {
    await banco.query("update bling_conexao set contato_id=$1, contato_nome=$2 where id", [dados.id, dados.nome])
    return ok()
  }
  if (dados.acao === "salvar_codigo") {
    await banco.query("insert into bling_codigos(sku, codigo_bling) values ($1,$2) on conflict (sku) do update set codigo_bling=excluded.codigo_bling", [dados.sku, dados.codigo])
    return ok()
  }
  if (dados.acao === "apagar_codigo") {
    await banco.query("delete from bling_codigos where sku=$1", [dados.sku])
    return ok()
  }

  // Cadastro de produtos: qualquer pessoa da equipe (funcionária também) pergunta se o código já existe no Bling.
  if (dados.acao === "buscar_produto") {
    const codigo = String(dados.codigo ?? "").trim()
    if (!codigo) return resp(400, { erro: "Informe o código do produto." })
    const achou = Object.entries(estado.produtos).find(([c]) => c.toLowerCase() === codigo.toLowerCase())?.[1]
    return ok(achou ? { encontrado: true, nome: achou.nome, preco: achou.preco } : { encontrado: false })
  }

  if (dados.acao === "preparar" || dados.acao === "gerar") {
    const mapa = Object.fromEntries((await banco.query("select sku, codigo_bling from bling_codigos")).rows.map((r) => [r.sku, r.codigo_bling]))
    const linhas = (dados.itens ?? []).map((i) => {
      const sku = i.sku ?? null
      const escrito = (i.codigo ?? "").trim()
      const codigo = dados.acao === "preparar" ? (escrito && escrito !== sku ? escrito : (sku && mapa[sku]) || escrito || sku || "") : escrito
      const p = estado.produtos[codigo]
      return { sku, codigo, qtd: i.qtd, p, valor: i.valor ?? p?.preco ?? null, lembrado: !!(sku && mapa[sku] && codigo === mapa[sku]) }
    })
    const anterior = dados.pedido_id
      ? (await banco.query("select bling_numero, bling_id, criado_em from bling_pedidos where pedido_id=$1 order by criado_em desc limit 1", [dados.pedido_id])).rows[0]
      : null
    const soma = total(linhas.filter((l) => l.p).map((l) => ({ qtd: l.qtd, valor: l.valor })))
    if (dados.acao === "preparar") {
      return ok({
        ja_gerado: anterior ? { numero: anterior.bling_numero, bling_id: Number(anterior.bling_id), criado_em: anterior.criado_em } : null,
        linhas: linhas.map((l) => ({ sku: l.sku, codigo: l.codigo, qtd: l.qtd, lembrado: l.lembrado, achou: !!l.p, descricao: l.p?.nome ?? null, valor: l.p ? l.valor : null, valor_bling: l.p?.preco ?? null })),
        total: soma,
      })
    }
    if (anterior && dados.confirmar_repetido !== true) return resp(409, { erro: `Este pedido já foi gerado no Bling (nº ${anterior.bling_numero}). Confirme para gerar outro.` })
    const faltam = linhas.filter((l) => !l.p).map((l) => l.codigo)
    if (faltam.length) return resp(400, { erro: `Não achei no Bling: ${faltam.join(", ")}. Corrija o código e confira de novo.` })
    const numero = String(estado.proximoNumero++)
    await banco.query("insert into bling_pedidos(pedido_id, bling_id, bling_numero, itens, total, criado_por) values ($1,$2,$3,$4,$5,'Teste')",
      [dados.pedido_id ?? null, 90000 + estado.proximoNumero, numero, JSON.stringify(linhas.map((l) => ({ sku: l.sku, codigo: l.codigo, descricao: l.p.nome, qtd: l.qtd, valor: l.valor }))), soma])
    for (const l of dados.lembrar ?? [])
      await banco.query("insert into bling_codigos(sku, codigo_bling) values ($1,$2) on conflict (sku) do update set codigo_bling=excluded.codigo_bling", [l.sku, l.codigo])
    if (dados.pedido_id) await banco.query("update pedidos set pedido_fornecedor_numero=$2, pedido_fornecedor_em=coalesce(pedido_fornecedor_em, now()) where id=$1", [dados.pedido_id, numero])
    return ok({ bling_id: 90000 + estado.proximoNumero, numero, total: soma, avisos: [] })
  }
  if (dados.acao === "ver_pedido" || dados.acao === "adicionar") {
    const anterior = dados.acao === "adicionar" && dados.pedido_id
      ? (await banco.query("select bling_numero from bling_pedidos where pedido_id=$1 order by criado_em desc limit 1", [dados.pedido_id])).rows[0]
      : null
    if (anterior && dados.confirmar_repetido !== true) return resp(409, { erro: `Este pedido já foi gerado no Bling (nº ${anterior.bling_numero}). Confirme para adicionar mesmo assim.` })
    const numero = dados.bling_id != null ? Object.keys(estado.pedidos).find((n) => estado.pedidos[n].id === Number(dados.bling_id)) : String(dados.numero ?? "").trim()
    const faltam = (dados.itens ?? []).filter((i) => !estado.produtos[(i.codigo ?? "").trim()]).map((i) => i.codigo)
    if (faltam.length) return resp(400, { erro: `Não achei no Bling: ${faltam.join(", ")}. Corrija o código e confira de novo.` })
    const alvo = numero ? estado.pedidos[numero] : null
    if (!alvo) return resp(404, { erro: `Não achei o pedido nº ${numero ?? dados.bling_id} no Bling da LR. Confira o número.` })
    const novas = (dados.itens ?? []).map((i) => {
      const codigo = i.codigo.trim()
      const p = estado.produtos[codigo]
      return { codigo, descricao: p.nome, qtd: i.qtd, valor: i.valor ?? p.preco }
    })
    const junto = juntar(alvo.itens, novas)
    const motivoRecusa = motivo(alvo)
    if (dados.acao === "ver_pedido") {
      const { contato_id: contatoApp } = (await banco.query("select contato_id from bling_conexao where id")).rows[0] ?? {}
      return ok({
        bling_id: alvo.id, numero, contato_nome: alvo.contato.nome, cliente_diferente: contatoApp != null && alvo.contato.id !== Number(contatoApp),
        situacao: nomeSituacao(alvo.situacao), pode_alterar: !motivoRecusa, motivo: motivoRecusa,
        itens_atuais: alvo.itens.map((i) => ({ codigo: i.codigo, descricao: i.descricao, qtd: i.qtd, valor: i.valor })),
        itens_depois: junto.map(({ codigo, descricao, qtd, valor, antes }) => ({ codigo, descricao, qtd, valor, antes })),
        total_atual: total(alvo.itens), total_depois: total(junto),
      })
    }
    if (motivoRecusa) return resp(409, { erro: motivoRecusa })
    alvo.itens = junto.map(({ antes: _antes, ...i }) => i)
    const soma = total(alvo.itens)
    const registro = (await banco.query("select id from bling_pedidos where bling_id=$1 and ($2::uuid is null or pedido_id=$2) limit 1", [alvo.id, dados.pedido_id ?? null])).rows[0]
    const itensRegistro = JSON.stringify(alvo.itens.map((i) => ({ sku: null, codigo: i.codigo, descricao: i.descricao, qtd: i.qtd, valor: i.valor })))
    if (registro) await banco.query("update bling_pedidos set itens=$2, total=$3 where id=$1", [registro.id, itensRegistro, soma])
    else await banco.query("insert into bling_pedidos(pedido_id, bling_id, bling_numero, itens, total, criado_por) values ($1,$2,$3,$4,$5,'Teste')", [dados.pedido_id ?? null, alvo.id, numero, itensRegistro, soma])
    for (const l of dados.lembrar ?? [])
      await banco.query("insert into bling_codigos(sku, codigo_bling) values ($1,$2) on conflict (sku) do update set codigo_bling=excluded.codigo_bling", [l.sku, l.codigo])
    if (dados.pedido_id) await banco.query("update pedidos set pedido_fornecedor_numero=$2, pedido_fornecedor_em=coalesce(pedido_fornecedor_em, now()) where id=$1", [dados.pedido_id, numero])
    return ok({ bling_id: alvo.id, numero, total: soma, avisos: [] })
  }
  return resp(400, { erro: "Ação desconhecida." })
}
