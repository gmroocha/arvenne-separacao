// Exporta o frete de cada pedido para o app financeiro (outro projeto Supabase), que puxa todo dia.
//
//   GET /functions/v1/exportar-pedidos?de=AAAA-MM-DD&ate=AAAA-MM-DD
//   Cabeçalho x-chave-exportacao = segredo EXPORTAR_PEDIDOS_CHAVE (comparado em tempo constante).
//
// SÓ LEITURA, sem dado pessoal. Não passa pelo login do app (verify_jwt = false no config.toml): a proteção é a chave.
// Regras, contrato e as colunas lidas: logica.ts. Quem publica e grava o segredo é o Gustavo (docs/ESTADO-ATUAL.md).

import { admin } from "../_shared/http.ts";
import { COLUNAS, PAGINA, resposta, tratar, type LinhaPedido, type Periodo } from "./logica.ts";

// Uma consulta por página de 1.000 linhas (limite do PostgREST), colunas enxutas e filtro por data; a ordem
// (pedido_em, id) é fixa para a paginação não repetir nem pular linha.
async function buscar(periodo: Periodo): Promise<LinhaPedido[]> {
  const sb = admin();
  const todas: LinhaPedido[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await sb
      .from("pedidos")
      .select(COLUNAS)
      .gte("pedido_em", periodo.inicio)
      .lt("pedido_em", periodo.fim)
      .order("pedido_em", { ascending: true })
      .order("id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    const linhas = (data ?? []) as unknown as LinhaPedido[];
    todas.push(...linhas);
    if (linhas.length < PAGINA) return todas;
  }
}

Deno.serve(async (req) => {
  try {
    return await tratar(req, { chave: Deno.env.get("EXPORTAR_PEDIDOS_CHAVE"), buscar });
  } catch (e) {
    console.error("exportar-pedidos:", e instanceof Error ? e.message : e);
    return resposta({ erro: "Não foi possível ler os pedidos agora. Tente de novo." }, 500);
  }
});
