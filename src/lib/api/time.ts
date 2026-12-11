import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { supabase, chamarFuncao } from "@/lib/supabase"
import type { Membro, Papel, ResponsavelPadrao } from "@/lib/tipos"
import { msg, semFuncao, msgBanco, useAcao, chavePedido, aplicarNoCache } from "./comum"

// ---------------------------------------------------------------------------
// Time Arvenne: pessoas da equipe e quem faz cada etapa do pedido.
// ---------------------------------------------------------------------------

// Lista do time. Banco ainda sem a migration (tabela inexistente): lista vazia, sem quebrar a tela.
// Sem a coluna `usuario` (migration do login por nome ainda não aplicada), lê sem ela.
export function useEquipe() {
  return useQuery({
    queryKey: ["equipe"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      let r = await supabase.from("equipe").select("id, nome, email, ativo, papel, usuario").order("nome")
      if (r.error?.code === "42703" || /usuario/i.test(r.error?.message ?? "")) {
        const sem = await supabase.from("equipe").select("id, nome, email, ativo, papel").order("nome")
        r = { ...sem, data: sem.data?.map((m) => ({ ...m, usuario: null })) ?? null } as typeof r
      }
      const { data, error } = r
      if (error) {
        if (semFuncao(error)) return [] as Membro[]
        throw error
      }
      return data as Membro[]
    },
  })
}

export function useSalvarMembro() {
  return useAcao(
    async (m: { id?: string; nome: string; email: string | null; ativo?: boolean; papel?: Papel; usuario?: string | null }) => {
      const dados = { nome: m.nome.trim(), email: m.email?.trim() || null, ...(m.ativo === undefined ? {} : { ativo: m.ativo }), ...(m.papel === undefined ? {} : { papel: m.papel }) }
      // Quem tem acesso por usuário só volta a entrar depois de desbloqueada; o bloqueio vem depois de gravar (o banco
      // pode recusar, por exemplo desativar o último gestor).
      const mudaAcesso = !!m.id && m.ativo !== undefined && !!m.usuario
      if (mudaAcesso && m.ativo) await acessoDoMembro("desbloquear", m.id!)
      const { error } = m.id ? await supabase.from("equipe").update(dados).eq("id", m.id) : await supabase.from("equipe").insert(dados)
      if (error) {
        if (error.code === "23505") throw new Error("Este e-mail já está cadastrado no time")
        if (error.code === "42501") throw new Error("Só o gestor pode mexer no time")
        throw new Error(msgBanco(error))
      }
      if (mudaAcesso && !m.ativo) await acessoDoMembro("bloquear", m.id!)
    },
    [["equipe"]],
  )
}

// Acesso por usuário e senha (função Edge equipe-acesso, só gestor).
async function acessoDoMembro(acao: "criar" | "trocar_senha" | "bloquear" | "desbloquear", membro_id: string, extra: { usuario?: string; senha?: string } = {}) {
  try {
    return await chamarFuncao<{ ok: boolean; usuario?: string }>("equipe-acesso", { acao, membro_id, ...extra })
  } catch (e) {
    const texto = msg(e)
    // Função ainda não publicada: o gateway devolve "Requested function was not found" ou erro de rede.
    if (/not found|failed to send|fetch/i.test(texto)) throw new Error("O acesso por usuário ainda não está disponível. Fale com quem cuida do sistema.")
    throw new Error(texto)
  }
}

export function useCriarAcesso() {
  return useAcao((a: { membro: string; usuario: string; senha: string }) => acessoDoMembro("criar", a.membro, { usuario: a.usuario, senha: a.senha }), [["equipe"]])
}

export function useTrocarSenha() {
  return useAcao((a: { membro: string; senha: string }) => acessoDoMembro("trocar_senha", a.membro, { senha: a.senha }), [["equipe"]])
}

// Quem cuida de cada etapa quando o pedido chega nela sem responsável. Banco sem a tabela: sem padrões.
export function useResponsaveisPadrao() {
  return useQuery({
    queryKey: ["responsavel-padrao"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("responsavel_padrao").select("etapa, membro_id")
      if (error) {
        if (semFuncao(error)) return [] as ResponsavelPadrao[]
        throw error
      }
      return data as ResponsavelPadrao[]
    },
  })
}

export function useSalvarResponsavelPadrao() {
  return useAcao(
    async (a: { etapa: string; membro: string | null }) => {
      const { error } = await supabase.from("responsavel_padrao").update({ membro_id: a.membro }).eq("etapa", a.etapa)
      if (error) throw new Error(error.code === "42501" ? "Só o gestor pode mudar quem cuida das etapas" : msgBanco(error))
    },
    [["responsavel-padrao"]],
  )
}

// Põe o responsável padrão nos pedidos que já estão na esteira sem ninguém na etapa atual. Devolve quantos mudaram.
export function usePreencherResponsaveisPadrao() {
  return useAcao(
    async () => {
      const { data, error } = await supabase.rpc("preencher_responsaveis_padrao")
      if (error) throw new Error(msgBanco(error))
      return Number(data ?? 0)
    },
    [["pedidos"], ["pedido"]],
  )
}

// Metas de tempo por etapa (horas úteis): o termômetro dos cartões compara o tempo na etapa com elas (conta feita no banco).
export type MetaEtapa = { etapa: string; meta_horas_uteis: number }
export function useMetasEtapa() {
  return useQuery({
    queryKey: ["metas"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("metas_etapa").select("etapa, meta_horas_uteis")
      if (error) {
        if (semFuncao(error)) return [] as MetaEtapa[] // banco ainda sem a migration: sem metas, sem termômetro
        throw error
      }
      return data as MetaEtapa[]
    },
  })
}

export function useSalvarMeta() {
  return useAcao(
    async (m: { etapa: string; horas: number }) => {
      const { error } = await supabase.from("metas_etapa").update({ meta_horas_uteis: m.horas }).eq("etapa", m.etapa)
      if (error) throw new Error(error.code === "42501" ? "Sem permissão para mudar as metas" : msgBanco(error))
    },
    [["metas"], ["pedidos"]],
  )
}

// Excluir de verdade: a pessoa sai do Time e dos pedidos em que era responsável. Pedidos e histórico ficam.
export function useExcluirMembro() {
  return useAcao(
    async (m: { id: string; usuario?: string | null }) => {
      // Antes de sumir do Time, tira a permissão de entrar (depois não dá mais para achar o login). Sem o bloqueio, a pessoa
      // até entra, mas não vê nenhum pedido: o banco só mostra pedidos a quem está no Time.
      if (m.usuario) await acessoDoMembro("bloquear", m.id).catch(() => undefined)
      const { error } = await supabase.rpc("excluir_membro", { p_membro: m.id })
      if (error) throw new Error(msgBanco(error))
    },
    [["equipe"], ["pedido"], ["pedidos"]],
  )
}

// E-mail de quem está logado (minúsculo), lido uma vez.
function useEmailLogado() {
  return useQuery({
    queryKey: ["login", "email"],
    staleTime: Infinity,
    queryFn: async () => ((await supabase.auth.getUser()).data.user?.email ?? "").trim().toLowerCase(),
  })
}

// Id da pessoa do Time que está logada (banco: membro_atual()). `undefined` = ainda carregando ou banco sem a função.
function useMembroAtualId() {
  return useQuery({
    queryKey: ["login", "membro"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("membro_atual")
      if (error) {
        if (semFuncao(error)) return undefined
        throw error
      }
      return (data as string | null) ?? null
    },
  })
}

// A pessoa do time que está logada: pelo login por usuário ou pelo e-mail (banco: membro_atual()). Sem a função no banco
// (migration ainda não aplicada), vale o e-mail do login. Nada se não houver cadastro.
export function useMeuMembro(): Membro | null {
  const id = useMembroAtualId().data
  const email = useEmailLogado().data
  const equipe = useEquipe().data
  if (id) return equipe?.find((m) => m.id === id) ?? null
  if (id === null || !email) return null
  return equipe?.find((m) => m.ativo && m.email?.trim().toLowerCase() === email) ?? null
}

// Sou gestor? `undefined` enquanto carrega. A RLS do banco é quem manda; a tela só esconde o que a pessoa não pode usar.
// Banco sem a função, ou erro ao perguntar: vale como gestor (o banco recusa o que não puder).
export function useSouGestor(): boolean | undefined {
  const { data } = useQuery({
    queryKey: ["login", "gestor"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("sou_gestor")
      if (error) return true
      return data !== false
    },
  })
  return data
}

// Designa (ou tira, com membro nulo) quem faz uma etapa do pedido. A tela muda na hora e volta atrás se falhar.
export function useDesignar(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ["designar", pedidoId],
    mutationFn: async ({ etapa, membro }: { etapa: string; membro: string | null }) => {
      const { error } = await supabase.rpc("designar", { p_pedido: pedidoId, p_etapa: etapa, p_membro: membro })
      if (error) throw new Error(msgBanco(error))
    },
    onMutate: async ({ etapa, membro }) => {
      await qc.cancelQueries({ queryKey: chavePedido(pedidoId) })
      return {
        anterior: aplicarNoCache(qc, pedidoId, (p) => {
          const r = { ...(p.responsaveis ?? {}) }
          if (membro) r[etapa] = membro
          else delete r[etapa]
          return { ...p, responsaveis: r }
        }),
      }
    },
    onError: (e, _a, ctx) => {
      if (ctx?.anterior) qc.setQueryData(chavePedido(pedidoId), ctx.anterior)
      toast.error(msg(e))
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: chavePedido(pedidoId) })
      qc.invalidateQueries({ queryKey: ["pedidos"] })
    },
  })
}
