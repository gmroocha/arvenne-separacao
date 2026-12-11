import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { supabase, chamarFuncao } from "@/lib/supabase"
import { intervaloListas } from "@/lib/tempoReal"
import type { AcertoPedido, CreditoCliente, CreditoDisponivel, DestinoCredito, Alteracao, CategoriaCatalogo, EscolhaTroca, FiltrosSugestao, ModoSugestao, NovoItem, Sugestao, Troca, TrocaCarrinho, TrocaEscolha, TrocaOpcao, TrocaPeca, TrocaPublica, TrocaResumo, TrocaValor, ValorPago } from "@/lib/tipos"
import { msg, semFuncao, msgBanco, useAcao } from "./comum"

// ---------------------------------------------------------------------------
// Trocas de peça em falta: UMA troca por pedido, com várias peças e um link só.
// ---------------------------------------------------------------------------
const TROCAS_TUDO = [["troca"], ["alteracoes"], ["pedido"], ["pedidos"], ["repetidas"], ["acerto"]]

// Troca ativa do pedido (rascunho, enviada ou respondida) com peças, opções, valores e resumo.
// Todo dinheiro (pago, diferença, crédito) vem de v_troca_valores / v_troca_resumo.
// habilitado: só lê quando a tela precisa (peça em falta/defeito). troca_painel é a leitura mais cara do banco e rodava em
// todo pedido aberto na Separação/Conferência (lentidão de 23/11/2026).
export function useTroca(pedidoId: string | undefined, habilitado = true) {
  return useQuery({
    queryKey: ["troca", pedidoId],
    enabled: !!pedidoId && habilitado,
    queryFn: async (): Promise<Troca | null> => {
      // V39: uma viagem só (troca, peças, opções, escolhas, valores, resumo e carrinho juntos).
      const painel = await supabase.rpc("troca_painel", { p_pedido: pedidoId! })
      if (!painel.error) return ordenarPecas((painel.data as unknown as Troca | null) ?? null)
      // Banco ainda sem a função: lê pelo caminho antigo, em várias viagens.
      if (!semFuncao(painel.error)) throw painel.error
      return lerTrocaEmPartes(pedidoId!)
    },
  })
}

const ordenarPecas = (t: Troca | null): Troca | null =>
  t ? { ...t, pecas: [...t.pecas].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((p) => ({ ...p, escolhas: p.escolhas ?? [], carrinho: p.carrinho ?? null })) } : null

async function lerTrocaEmPartes(pedidoId: string): Promise<Troca | null> {
  // Duas chaves ligam troca_pecas e troca_opcoes (a opção e a escolha): nomeia a certa.
  const consulta = (comEscolhas: boolean) =>
    supabase
      .from("trocas")
      .select(`*, troca_pecas(*, troca_opcoes!troca_opcoes_troca_peca_id_fkey(*)${comEscolhas ? ", troca_escolhas!troca_escolhas_troca_peca_id_fkey(*)" : ""})`)
      .eq("pedido_id", pedidoId)
      .in("status", ["rascunho", "enviada", "respondida"])
      .maybeSingle()
  let { data: t, error } = await consulta(true)
  // Banco sem a migration do carrinho: lê sem as escolhas.
  if (error && semFuncao(error)) ({ data: t, error } = await consulta(false))
  if (error) throw error
  if (!t) return null
  const [v, r, c] = await Promise.all([
    supabase.from("v_troca_valores").select("*").eq("troca_id", t.id),
    supabase.from("v_troca_resumo").select("*").eq("troca_id", t.id).maybeSingle(),
    supabase.from("v_troca_carrinho").select("*").eq("troca_id", t.id),
  ])
  if (v.error) throw v.error
  if (r.error) throw r.error
  const valores = v.data as TrocaValor[]
  const carrinhos = c.error ? [] : (c.data as TrocaCarrinho[])
  const { troca_pecas, ...troca } = t as unknown as { troca_pecas: (Omit<TrocaPeca, "opcoes" | "valores"> & { troca_opcoes: TrocaOpcao[]; troca_escolhas?: TrocaEscolha[] })[] } & Omit<Troca, "pecas" | "resumo">
  const pecas: TrocaPeca[] = troca_pecas
    .map(({ troca_opcoes, troca_escolhas, ...p }) => ({
      ...p,
      opcoes: [...troca_opcoes].sort((a, b) => a.ordem - b.ordem),
      valores: valores.filter((x) => x.troca_peca_id === p.id),
      escolhas: troca_escolhas ?? [],
      carrinho: carrinhos.find((x) => x.troca_peca_id === p.id) ?? null,
    }))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  return { ...troca, pecas, resumo: (r.data as TrocaResumo | null) ?? null } as Troca
}

// Alterações do pedido depois do pagamento (trocas, créditos, peças tiradas pela cliente e quantidades
// reduzidas), com o dinheiro pronto do banco (v_pedido_alteracoes). Só leitura.
export function useAlteracoes(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ["alteracoes", pedidoId],
    enabled: !!pedidoId,
    queryFn: async (): Promise<Alteracao[]> => {
      const { data, error } = await supabase.from("v_pedido_alteracoes").select("*").eq("pedido_id", pedidoId!).order("em", { ascending: false })
      if (error) {
        if (semFuncao(error)) return [] // banco ainda sem a view
        throw error
      }
      return data as unknown as Alteracao[]
    },
  })
}

// Quanto a loja cobre da diferença da troca (0 = não cobre). O banco recusa depois de concluída.
export function useCobrirTroca() {
  return useAcao(
    async ({ trocaId, valor }: { trocaId: string; valor: number }) => {
      const { error } = await supabase.from("trocas").update({ cobrir_ate: valor }).eq("id", trocaId)
      if (error) throw error
    },
    TROCAS_TUDO,
  )
}

// Sugestões de troca. Só consulta quando `ativo` (aba aberta); preços e diferença vêm prontos do banco.
// Quantas variantes do catálogo já têm a marca "vender sem estoque" (null = catálogo nunca atualizado com ela).
async function contarMarcados() {
  const r = await supabase.from("catalogo_site").select("variant_id", { count: "exact", head: true }).not("vende_sem_estoque", "is", null)
  return r.error ? -1 : (r.count ?? 0)
}

// Carga completa em segundo plano (catálogo sem a marca "vender sem estoque"): uma só por sessão, sem travar a tela.
let atualizandoCatalogo: Promise<unknown> | null = null
function atualizarCatalogoUmaVez() {
  atualizandoCatalogo ??= chamarFuncao("catalogo-sync", {})
  return atualizandoCatalogo
}

export function useSugestoes(itemId: string | undefined, modo: ModoSugestao, filtros: FiltrosSugestao = {}, ativo = true, incluirPedido = false, soSemEstoque = false) {
  const qc = useQueryClient()
  const categoria = filtros.categoria ?? null
  const faixa = modo === "preco" ? (filtros.faixa === undefined ? 0.2 : filtros.faixa) : 0.2
  return useQuery({
    queryKey: ["sugestoes", itemId, modo, modo === "preco" ? categoria : null, modo === "preco" ? faixa : null, incluirPedido, soSemEstoque],
    enabled: !!itemId && ativo,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const base = {
        p_item: itemId!,
        p_modo: modo,
        p_categoria: modo === "preco" ? categoria : null,
        p_faixa: faixa,
        p_busca: null,
        p_incluir_pedido: incluirPedido,
      }
      // Catálogo ainda sem a marca "vender sem estoque": filtrar esconderia tudo, então busca sem o filtro e avisa.
      // A carga completa roda em segundo plano (sem travar o clique) e, ao terminar, refaz a consulta já filtrando.
      let usarFiltro = soSemEstoque
      let catalogoSemMarca = false
      if (soSemEstoque && (await contarMarcados()) === 0) {
        usarFiltro = false
        catalogoSemMarca = true
        void atualizarCatalogoUmaVez()
          .then(() => qc.invalidateQueries({ queryKey: ["sugestoes"] }))
          .catch(() => {})
      }
      const filtrada = supabase.rpc("sugerir_troca", usarFiltro ? { ...base, p_so_sem_estoque: true } : base)
      // Incluir peças do pedido + só vender sem estoque: o banco combina os dois filtros e esconderia a peça que já
      // está no pedido sem a marca. Busca também sem o filtro e junta só as que estão no pedido.
      const extra = usarFiltro && incluirPedido ? supabase.rpc("sugerir_troca", base) : null
      let [r, rExtra] = await Promise.all([filtrada, extra])
      let filtroIndisponivel = catalogoSemMarca
      // Banco ainda sem a migration do filtro: tenta de novo sem o parâmetro e avisa na tela.
      if (r.error && usarFiltro && /could not find the function|does not exist|p_so_sem_estoque/i.test(`${r.error.message} ${r.error.details ?? ""}`)) {
        filtroIndisponivel = true
        r = await supabase.rpc("sugerir_troca", base)
        rExtra = null
      }
      if (r.error) throw r.error
      let linhas = (r.data ?? []) as Sugestao[]
      if (rExtra && !rExtra.error) {
        const ja = new Set(linhas.map((l) => l.variant_id))
        const dopedido = ((rExtra.data ?? []) as Sugestao[]).filter((l) => l.no_pedido === true && !ja.has(l.variant_id))
        linhas = [...linhas, ...dopedido]
      }
      return { linhas, filtroIndisponivel, catalogoSemMarca }
    },
  })
}

// Quanto a cliente pagou pela peça (total e por unidade), para o cabeçalho da troca.
export function useValorPago(itemId: string | undefined) {
  return useQuery({
    queryKey: ["troca-valor-pago", itemId],
    enabled: !!itemId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("troca_valor_pago", { p_item: itemId! })
      if (error) throw error
      return ((data ?? [])[0] ?? null) as ValorPago | null
    },
  })
}

export function useCategorias(ativo = true) {
  return useQuery({
    queryKey: ["categorias-catalogo"],
    enabled: ativo,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("categorias_catalogo")
      if (error) throw error
      return (data ?? []) as CategoriaCatalogo[]
    },
  })
}

// Garante a troca do pedido e uma peça para cada item em falta (cria o rascunho, ou acrescenta peças
// à troca que já existe) numa transação (função garantir_troca). Devolve o id da troca.
export function useCriarTroca() {
  return useAcao(
    async ({ pedidoId, itemIds }: { pedidoId: string; itemIds: string[] }) => {
      const { data, error } = await supabase.rpc("garantir_troca", { p_pedido: pedidoId, p_itens: itemIds })
      if (error) throw error
      return data as string
    },
    [["troca"]],
  )
}

// Adicionar e remover opções de uma peça da troca, com cache otimista (a marcação responde na hora).
export function useOpcaoTroca(pedidoId: string) {
  const qc = useQueryClient()
  const chave = ["troca", pedidoId]
  const aoErro = (e: unknown) => toast.error(msg(e))
  // Só recarrega quando é a última gravação em andamento: um recarregamento no meio apagaria a marcação
  // otimista das outras e a opção piscava (ou parecia sumir).
  const aoFinal = () => {
    if (qc.isMutating({ mutationKey: ["troca-opcao", pedidoId] }) <= 1) qc.invalidateQueries({ queryKey: chave })
  }
  const mapearPecas = (old: Troca | null | undefined, f: (p: TrocaPeca) => TrocaPeca) =>
    old ? { ...old, pecas: old.pecas.map(f) } : old

  const adicionar = useMutation({
    mutationKey: ["troca-opcao", pedidoId],
    mutationFn: async ({ trocaPecaId, opcao, motivo, ordem }: { trocaPecaId: string; opcao: NovoItem; motivo: TrocaOpcao["motivo"]; ordem?: number }) => {
      const { error } = await supabase.from("troca_opcoes").insert({
        troca_peca_id: trocaPecaId,
        origem: opcao.origem === "clube" ? "clube" : "site",
        shopify_variant_id: opcao.shopify_variant_id,
        peca_clube_id: opcao.peca_clube_id,
        sku: opcao.sku,
        nome: opcao.nome,
        variante: opcao.variante,
        foto_url: opcao.foto_url,
        preco: opcao.preco,
        motivo,
        ordem: ordem ?? Date.now() % 2_000_000_000,
      })
      if (error) throw error
    },
    onMutate: async ({ trocaPecaId, opcao, motivo, ordem }) => {
      await qc.cancelQueries({ queryKey: chave })
      const antes = qc.getQueryData<Troca | null>(chave)
      qc.setQueryData<Troca | null>(chave, (old) =>
        mapearPecas(old, (p) =>
          p.id === trocaPecaId
            ? {
                ...p,
                opcoes: [
                  ...p.opcoes,
                  {
                    id: `tmp-${opcao.chave}`,
                    created_at: new Date().toISOString(),
                    troca_peca_id: trocaPecaId,
                    origem: opcao.origem === "clube" ? "clube" : "site",
                    shopify_variant_id: opcao.shopify_variant_id,
                    peca_clube_id: opcao.peca_clube_id,
                    sku: opcao.sku,
                    nome: opcao.nome,
                    variante: opcao.variante,
                    foto_url: opcao.foto_url,
                    preco: opcao.preco,
                    motivo,
                    ordem: ordem ?? 0,
                  },
                ],
              }
            : p,
        ),
      )
      return { antes }
    },
    onError: (e, _a, ctx) => {
      if (ctx) qc.setQueryData(chave, ctx.antes)
      aoErro(e)
    },
    onSettled: aoFinal,
  })

  const remover = useMutation({
    mutationKey: ["troca-opcao", pedidoId],
    mutationFn: async ({ opcaoId }: { opcaoId: string }) => {
      const { error } = await supabase.from("troca_opcoes").delete().eq("id", opcaoId)
      if (error) throw error
    },
    onMutate: async ({ opcaoId }) => {
      await qc.cancelQueries({ queryKey: chave })
      const antes = qc.getQueryData<Troca | null>(chave)
      qc.setQueryData<Troca | null>(chave, (old) => mapearPecas(old, (p) => ({ ...p, opcoes: p.opcoes.filter((o) => o.id !== opcaoId) })))
      return { antes }
    },
    onError: (e, _a, ctx) => {
      if (ctx) qc.setQueryData(chave, ctx.antes)
      aoErro(e)
    },
    onSettled: aoFinal,
  })

  return { adicionar, remover }
}

// Marca a troca como enviada (a cliente já pode abrir o link). O pedido NÃO muda de etapa aqui: ele só vai para
// "Aguardando cliente" no botão "Cliente avisada". O evento "troca_enviada" é gravado pelo banco (gatilho).
// Reenviar não muda nada.
export function useEnviarTroca() {
  return useAcao(
    async ({ troca }: { troca: Troca }) => {
      const { error } = await supabase.rpc("enviar_troca", { p_troca: troca.id })
      if (error) throw error
    },
    TROCAS_TUDO,
  )
}

// Fecha UMA peça da troca: a peça nova entra no pedido (opção) ou fica só o crédito; a antiga sai como
// removida. Com todas as peças fechadas, a troca fica concluída. Resolvidos os problemas, o pedido volta
// para "Separação" (igual a useAcoesItem).
// Reembolso ou crédito escolhido junto com a peça: se o acerto do pedido ficou pendente com saldo a favor da
// cliente (troca toda resolvida), registra o destino na hora (registrar_credito, valor do banco). Senão o
// destino fica para o cartão "Acerto do pedido" (outras peças da troca ainda abertas). true = registrou.
async function registrarDestinoSePuder(pedidoId: string, destino: DestinoCredito | undefined): Promise<boolean> {
  if (!destino) return false
  const { data, error } = await supabase.from("v_pedido_acerto").select("*").eq("pedido_id", pedidoId).maybeSingle()
  if (error) throw error
  const a = data as AcertoPedido | null
  if (!a?.troca_id || a.acerto_status !== "pendente" || !(a.saldo < 0) || a.bloqueio) return false
  const { error: e2 } = await supabase.rpc("registrar_credito", { p_troca: a.troca_id, p_destino: destino })
  if (e2) throw e2
  return true
}

export function useConcluirTroca() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ troca, peca, tipo, destino }: { troca: Troca; peca: TrocaPeca; tipo: "opcao" | "credito"; destino?: DestinoCredito }) => {
      // Uma transação no banco: repetir após uma falha de rede não duplica a peça.
      // A escolha esperada evita confirmar uma opção que a cliente acabou de mudar.
      const { error } = await supabase.rpc("troca_concluir_peca", {
        p_troca: troca.id,
        p_peca: peca.id,
        p_tipo: tipo,
        p_opcao: peca.escolha_opcao_id,
        p_escolha_tipo: peca.escolha_tipo,
        // Versão da escolha vista na tela: o banco recusa se a cliente mexeu no carrinho depois.
        ...(peca.respondida_em ? { p_versao: peca.respondida_em } : {}),
      })
      if (error) throw error
      return tipo === "credito" ? registrarDestinoSePuder(troca.pedido_id, destino) : false
    },
    // Recarrega também se a cliente mudou a escolha ou se a resposta da rede se perdeu.
    onSettled: () => Promise.all([...TROCAS_TUDO, ["creditos"]].map((queryKey) => qc.invalidateQueries({ queryKey }))),
    onError: (e) => toast.error(msgBanco(e)),
  })
}

// A equipe aprova a escolha de uma peça (a cliente respondeu no WhatsApp) e a troca já é feita, numa
// transação só (função troca_aprovar). Funciona em troca em rascunho ou enviada.
export function useAprovarTroca() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ troca, peca, tipo, opcaoId, destino }: { troca: Troca; peca: TrocaPeca; tipo: "opcao" | "credito"; opcaoId?: string | null; destino?: DestinoCredito }) => {
      const { error } = await supabase.rpc("troca_aprovar", {
        p_troca: troca.id,
        p_peca: peca.id,
        p_tipo: tipo,
        p_opcao: tipo === "opcao" ? (opcaoId ?? null) : null,
      })
      if (error) throw error
      return tipo === "credito" ? registrarDestinoSePuder(troca.pedido_id, destino) : false
    },
    onSettled: () => Promise.all([...TROCAS_TUDO, ["acerto"], ["creditos"]].map((queryKey) => qc.invalidateQueries({ queryKey }))),
    onError: (e) => toast.error(msg(e)),
  })
}

// A equipe aprova o carrinho que a cliente montou (troca_aprovar_carrinho): uma transação, como troca_aprovar.
export function useAprovarCarrinho() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ troca, peca }: { troca: Troca; peca: TrocaPeca }) => {
      const { error } = await supabase.rpc("troca_aprovar_carrinho", { p_troca: troca.id, p_peca: peca.id })
      if (error) throw error
    },
    onSettled: () => Promise.all([...TROCAS_TUDO, ["acerto"]].map((queryKey) => qc.invalidateQueries({ queryKey }))),
    onError: (e) => toast.error(msgBanco(e)),
  })
}

// Acerto do pedido (v_pedido_acerto): o que foi pago, cada peça trocada, o saldo e o status. Nulo = sem troca feita.
export function useAcerto(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ["acerto", pedidoId],
    enabled: !!pedidoId,
    queryFn: async () => {
      const { data, error } = await supabase.from("v_pedido_acerto").select("*").eq("pedido_id", pedidoId!).maybeSingle()
      if (error) throw error
      return (data as AcertoPedido | null) ?? null
    },
  })
}

// Marca o acerto de uma troca concluída: 'recebido', 'credito_registrado' ou 'pendente' (desfazer).
export function useMarcarAcerto() {
  return useAcao(
    async ({ trocaId, status }: { trocaId: string; status: "pendente" | "recebido" | "credito_registrado" }) => {
      const { error } = await supabase.rpc("troca_acerto", { p_troca: trocaId, p_status: status })
      if (error) throw error
    },
    [["acerto"], ["pedido"], ["pedidos"]],
  )
}

// Créditos da cliente registrados neste pedido (reembolso ou próximo pedido), com a situação pronta do banco.
export function useCreditosPedido(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ["creditos", "pedido", pedidoId],
    enabled: !!pedidoId,
    queryFn: async () => {
      const { data, error } = await supabase.from("v_creditos_cliente").select("*").eq("pedido_id", pedidoId!).order("registrado_em")
      if (error) throw error
      return data as CreditoCliente[]
    },
  })
}

// Pedidos com reembolso ainda não feito: só para o selo nos cartões (não traz valores).
export function useReembolsosPendentes() {
  return useQuery({
    queryKey: ["creditos", "reembolsos"],
    refetchInterval: intervaloListas,
    queryFn: async () => {
      const { data, error } = await supabase.from("v_creditos_cliente").select("pedido_id").eq("situacao", "reembolso_pendente")
      if (error) throw error
      return new Set((data ?? []).flatMap((c) => (c.pedido_id ? [c.pedido_id] : [])))
    },
  })
}

// Créditos guardados de outros pedidos da mesma cliente (e os já usados neste pedido).
export function useCreditosDisponiveis(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ["creditos", "disponiveis", pedidoId],
    enabled: !!pedidoId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("creditos_do_pedido", { p_pedido: pedidoId! })
      if (error) throw error
      return (data ?? []) as CreditoDisponivel[]
    },
  })
}

const CREDITOS = [["creditos"], ["acerto"], ["pedido"], ["pedidos"]]

// Registra o saldo a favor da cliente com o destino: reembolso (fica pendente) ou crédito para o próximo pedido.
export function useRegistrarCredito() {
  return useAcao(
    async ({ trocaId, destino }: { trocaId: string; destino: DestinoCredito }) => {
      const { error } = await supabase.rpc("registrar_credito", { p_troca: trocaId, p_destino: destino })
      if (error) throw error
    },
    CREDITOS,
    (_, a) => toast.success(a.destino === "reembolso" ? "Reembolso pendente registrado" : "Crédito guardado para o próximo pedido"),
  )
}

// Reembolso feito (ou desfeito).
export function useMarcarReembolsado() {
  return useAcao(
    async ({ creditoId, desfazer }: { creditoId: string; desfazer?: boolean }) => {
      const { error } = await supabase.rpc("marcar_reembolsado", { p_credito: creditoId, p_desfazer: !!desfazer })
      if (error) throw error
    },
    CREDITOS,
    (_, a) => toast.success(a.desfazer ? "Reembolso desfeito" : "Reembolso registrado"),
  )
}

// Usa o crédito guardado neste pedido da mesma cliente (ou desfaz).
export function useUsarCredito() {
  return useAcao(
    async ({ creditoId, pedidoId, desfazer }: { creditoId: string; pedidoId: string; desfazer?: boolean }) => {
      const { error } = await supabase.rpc("usar_credito", { p_credito: creditoId, p_pedido: pedidoId, p_desfazer: !!desfazer })
      if (error) throw error
    },
    CREDITOS,
    (_, a) => toast.success(a.desfazer ? "Uso do crédito desfeito" : "Crédito marcado como usado"),
  )
}

// "A devolver": reembolso de peças tiradas depois do pagamento. Marca como devolvido (ou desfaz) no banco.
export function useMarcarDevolvido() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ pedidoId, desfazer }: { pedidoId: string; desfazer?: boolean }) => {
      const { error } = await supabase.rpc("marcar_devolvido", { p_pedido: pedidoId, p_desfazer: !!desfazer })
      if (error) throw error
    },
    onSuccess: (_, a) => {
      if (a.desfazer) return
      toast.success("Devolução registrada", {
        action: { label: "Desfazer", onClick: () => marcarOutraVez(a.pedidoId) },
      })
    },
    onError: (e) => toast.error(msg(e)),
    onSettled: () => TROCAS_TUDO.forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  })

  function marcarOutraVez(pedidoId: string) {
    void supabase.rpc("marcar_devolvido", { p_pedido: pedidoId, p_desfazer: true }).then(({ error }) => {
      if (error) toast.error(msg(error))
      else TROCAS_TUDO.forEach((queryKey) => qc.invalidateQueries({ queryKey }))
    })
  }
}

// Página da cliente (sem login).
export function useTrocaPublica(token: string | undefined) {
  return useQuery({
    queryKey: ["troca-publica", token],
    enabled: !!token,
    refetchInterval: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("troca_publica", { p_token: token! })
      if (error) throw error
      return (data as TrocaPublica | null) ?? null
    },
  })
}

// A cliente escolhe por peça; cada toque já grava (o banco marca "respondida" quando todas têm escolha).
export function useEscolherTroca(token: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ itemId, tipo, opcaoId }: { itemId: string; tipo: EscolhaTroca; opcaoId?: string | null }) => {
      const { error } = await supabase.rpc("troca_escolher", { p_token: token!, p_item: itemId!, p_tipo: tipo, p_opcao: opcaoId ?? null })
      if (error) throw error
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["troca-publica", token] }),
    onError: (e) => toast.error(msgBanco(e)),
  })
}

// Carrinho da cliente: define quantas unidades de uma opção ela quer (0 tira). O número muda na tela na
// hora; totais e valores continuam vindo do banco (recarrega quando a fila esvazia).
export function useCarrinhoTroca(token: string | undefined) {
  const qc = useQueryClient()
  const chave = ["troca-publica", token]
  return useMutation({
    mutationKey: ["troca-carrinho", token],
    scope: { id: `troca-carrinho-${token}` },
    mutationFn: async ({ itemId, opcaoId, qtd }: { itemId: string; opcaoId: string; qtd: number }) => {
      const { error } = await supabase.rpc("troca_carrinho", { p_token: token!, p_item: itemId!, p_opcao: opcaoId, p_qtd: qtd })
      if (error) throw error
    },
    onMutate: async ({ itemId, opcaoId, qtd }) => {
      await qc.cancelQueries({ queryKey: chave })
      const antes = qc.getQueryData<TrocaPublica | null>(chave)
      qc.setQueryData<TrocaPublica | null>(chave, (old) =>
        old
          ? {
              ...old,
              pecas: old.pecas.map((p) => {
                if (p.item_id !== itemId) return p
                const base = carrinhoDaPeca(p).filter((c) => c.opcao_id !== opcaoId)
                const carrinho = qtd > 0 ? [...base, { opcao_id: opcaoId, qtd }] : base
                return { ...p, carrinho, unidades: carrinho.reduce((n, c) => n + c.qtd, 0), escolha_tipo: carrinho.length > 0 ? ("opcao" as const) : null }
              }),
            }
          : old,
      )
      return { antes }
    },
    onError: (e, _a, ctx) => {
      if (ctx) qc.setQueryData(chave, ctx.antes)
      toast.error(msgBanco(e))
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ["troca-carrinho", token] }) <= 1) qc.invalidateQueries({ queryKey: chave })
    },
  })
}

// Carrinho de uma peça na página da cliente. Banco antigo (sem carrinho): a opção escolhida vale a quantidade da peça.
export function carrinhoDaPeca(p: TrocaPublica["pecas"][number]): { opcao_id: string; qtd: number }[] {
  if (p.carrinho) return p.carrinho
  return p.escolha_tipo === "opcao" && p.escolha_opcao_id ? [{ opcao_id: p.escolha_opcao_id, qtd: p.qtd }] : []
}
