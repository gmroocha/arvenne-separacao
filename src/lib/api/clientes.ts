import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { supabase, chamarFuncao } from "@/lib/supabase"
import type { Database } from "@/lib/banco"
import { sincronizarEmPartes, type RespostaSync } from "@/lib/sincronizar"
import type { Cliente, ClienteShopify, Endereco } from "@/lib/tipos"
import { useAcao, TODAS } from "./comum"

export type DadosCliente = {
  nome: string
  cpf: string | null
  razao_social?: string | null
  ie?: string | null
  email: string | null
  telefone: string | null
  shopify_customer_id?: number | null
} & Partial<Endereco>

const soDigitos = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "")
const semAcento = (t: string | null | undefined) =>
  (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

// Cria ou atualiza a cliente em "clientes" (telefone, CPF e CEP só com dígitos) e devolve o id.
export async function salvarCliente(id: string | null, d: DadosCliente): Promise<string> {
  const linha = {
    nome: d.nome.trim(),
    cpf: soDigitos(d.cpf) || null,
    razao_social: d.razao_social?.trim() || null,
    ie: d.ie?.trim() || null,
    email: d.email?.trim().toLowerCase() || null,
    telefone: soDigitos(d.telefone) || null,
    cep: soDigitos(d.cep) || null,
    logradouro: d.logradouro?.trim() || null,
    numero: d.numero?.trim() || null,
    complemento: d.complemento?.trim() || null,
    bairro: d.bairro?.trim() || null,
    cidade: d.cidade?.trim() || null,
    uf: d.uf?.trim().toUpperCase() || null,
    ...(d.shopify_customer_id ? { shopify_customer_id: d.shopify_customer_id } : {}),
  }
  let alvo = id
  if (!alvo) {
    // Evita duplicar: CPF identifica a pessoa. Telefone e e-mail são compartilhados (mãe e filha, o
    // mesmo contato), então só valem se o nome também for o mesmo; senão nasce uma cliente nova.
    if (linha.cpf) {
      const { data, error } = await supabase.from("clientes").select("id").eq("cpf", linha.cpf).limit(1)
      if (error) throw error
      alvo = data?.[0]?.id ?? null
    }
    // Valores entre aspas: e-mail com vírgula ou parêntese não quebra o filtro.
    const aspas = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
    const filtros = [
      linha.email ? `email.eq.${aspas(linha.email)}` : null,
      linha.telefone ? `telefone.eq.${aspas(linha.telefone)}` : null,
    ].filter(Boolean)
    if (!alvo && filtros.length) {
      const { data, error } = await supabase.from("clientes").select("id, nome").or(filtros.join(",")).limit(20)
      if (error) throw error
      alvo = data?.find((c) => semAcento(c.nome) === semAcento(linha.nome))?.id ?? null
    }
  }
  if (alvo) {
    // Ao atualizar, campo vazio não apaga o que já está guardado no cadastro.
    const parcial: Database["public"]["Tables"]["clientes"]["Update"] = Object.fromEntries(Object.entries(linha).filter(([, v]) => v != null && v !== ""))
    const { error } = await supabase.from("clientes").update(parcial).eq("id", alvo)
    if (error) throw error
    return alvo
  }
  const { data, error } = await supabase.from("clientes").insert(linha).select("id").single()
  if (error) throw error
  return data.id as string
}

// Busca única: telefone, e-mail, nome ou CPF. Primeiro em "clientes"; a Shopify é complemento
// (sem a função publicada, a busca segue só com o cadastro daqui, sem erro na tela).
export function useBuscaClientes(termo: string) {
  const t = termo.trim().replace(/[%,()]/g, " ")
  const d = soDigitos(t)
  const local = useQuery({
    queryKey: ["clientes", t],
    enabled: t.length >= 2,
    queryFn: async () => {
      const filtros = [`nome.ilike.%${t}%`, `email.ilike.%${t}%`]
      if (d.length >= 3) filtros.push(`telefone.ilike.%${d}%`, `cpf.ilike.%${d}%`)
      const { data, error } = await supabase.from("clientes").select("*").or(filtros.join(",")).order("nome").limit(8)
      if (error) throw error
      return data as Cliente[]
    },
  })
  const shopify = useQuery({
    queryKey: ["clientes-shopify", t],
    enabled: t.length >= 3,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      try {
        return (await chamarFuncao<{ clientes: ClienteShopify[] }>("shopify-clientes", { q: t })).clientes
      } catch {
        return [] as ClienteShopify[]
      }
    },
  })
  return { local: local.data ?? [], shopify: shopify.data ?? [], carregando: local.isFetching || shopify.isFetching }
}

export function useSincronizarShopify() {
  return useAcao(
    () => sincronizarEmPartes((corpo) => chamarFuncao<RespostaSync>("shopify-sync", corpo)),
    TODAS,
    (r) => {
      toast.success(r.importados ? `${r.importados} pedidos novos` : "Nenhum pedido novo")
      if (r.incompleto) toast.warning("A Shopify tem mais pedidos para ler. Clique em Sincronizar de novo para continuar.")
      if (r.erros?.length) {
        toast.warning(`${r.erros.length} pedido(s) com erro: ${r.erros.map((e) => `${e.numero} (${e.erro})`).join("; ")}`)
      }
    },
  )
}
