import { useQuery, type QueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type { ProdutoOlist } from "@/lib/olist"

// Conferência instantânea do código no cadastro: UMA chamada ao banco (`cadastro_codigo_info`) lê as cópias locais do Bling
// (`bling_produtos`, atualizada de 30 em 30 min) e da Olist (`olist_produtos`, de 10 em 10 min) e devolve tudo que a tela precisa.
// Cópia velha ou que não tem o código não vale como "não existe": a tela confere ao vivo, como antes (produto recém-criado).
// O banco só devolve dados; a tela decide se a cópia está fresca (`copiaFresca`).

export type ProdutoBlingCopia = { codigo: string; nome: string; preco: number }
export type IrmaoBling = { codigo: string; nome: string }
export type CodigoInfo = {
  bling: ProdutoBlingCopia | null
  bling_sincronizado_em: string | null
  olist: { encontrados: ProdutoOlist[]; sincronizado_em: string | null }
  // Outros códigos do Bling da MESMA BASE (BRP0091 = BRP0091A, BRP0091AM, BRP0091-CR; BRP00910 não), no máximo 30, sem os que sumiram.
  irmaos_bling: IrmaoBling[]
}

export const VALIDADE_COPIA_BLING = 2 * 60 * 60_000 // cópia do Bling com mais de 2 h: confere ao vivo
export const VALIDADE_COPIA_OLIST = 30 * 60_000 // cópia da Olist com mais de 30 min: confere ao vivo

export const copiaFresca = (sincronizadoEm: string | null | undefined, validade: number, agora = Date.now()) =>
  !!sincronizadoEm && agora - new Date(sincronizadoEm).getTime() < validade

// null = não deu para ler a cópia (banco sem a migration, sem rede...): quem chama segue como antes, ao vivo.
export async function buscarCodigoInfo(codigo: string): Promise<CodigoInfo | null> {
  const c = codigo.trim().toUpperCase()
  if (!c) return null
  try {
    const { data, error } = await supabase.rpc("cadastro_codigo_info", { codigo: c })
    if (error || !data || typeof data !== "object" || Array.isArray(data)) return null
    return data as unknown as CodigoInfo
  } catch {
    return null
  }
}

const chaveInfo = (c: string) => ["codigo-info", c] as const

// Igual a `buscarCodigoInfo`, mas guarda no cache do app (um minuto): `useCodigoInfo` do mesmo código lê dali, sem outra chamada.
// `refazer`: ignora o que está guardado (botão Enviar, "Tentar de novo").
export async function consultarCodigoInfo(qc: QueryClient, codigo: string, refazer = false): Promise<CodigoInfo | null> {
  const c = codigo.trim().toUpperCase()
  if (!c) return null
  return (await qc.fetchQuery({ queryKey: chaveInfo(c), queryFn: () => buscarCodigoInfo(c), staleTime: refazer ? 0 : 60_000 })) ?? null
}

// Para o próximo passo do cadastro (sugerir irmãos e cores da mesma base). `irmaos_bling` vem em `data?.irmaos_bling`.
export function useCodigoInfo(codigo: string, ativo = true) {
  const c = codigo.trim().toUpperCase()
  return useQuery({
    queryKey: chaveInfo(c),
    queryFn: () => buscarCodigoInfo(c),
    enabled: ativo && !!c,
    staleTime: 60_000,
    retry: 0,
  })
}
