// Lógica pura da função exportar-pedidos (sem Deno, sem Supabase): validar chave e datas, escolher a janela de
// consulta e transformar a linha de `pedidos` no JSON do contrato. Fica separada do index.ts para ser testada.
//
// SÓ LEITURA e SEM DADO PESSOAL: a consulta pede só as colunas de COLUNAS (nada de cliente, CPF, telefone, endereço,
// e-mail ou token_publico) e `paraPedidoExportado` copia campo a campo, então coluna extra que vier por engano não passa.
//
// Data que define o período: `pedidos.pedido_em` (a data do pedido na Shopify, `createdAt`, ou a da venda criada no app;
// é obrigatória e é a que a lista do app ordena). NÃO é `data_compra` (opcional, só de venda lançada à mão) nem `pago_em`.
// O dia é o do fuso America/Sao_Paulo, com o `ate` incluído.
//
// Cancelado: `pedidos.status = 'cancelado'` (o app marca assim, em vez de apagar).
// Excluído: `pedidos.excluido_em` preenchido (função excluir_pedido; a RLS esconde da equipe, aqui a função lê com o
// service role e devolve marcado, para o app financeiro não guardar pedido que sumiu).

export const FUSO = "America/Sao_Paulo";
// Brasil não tem horário de verão desde 2019: o fuso é fixo, UTC-3.
const DESLOCAMENTO = "-03:00";
export const MAX_DIAS = 400;
export const PAGINA = 1000;

export const COLUNAS =
  "numero, shopify_order_id, pedido_em, frete_pago_por, frete_tipo, frete_cobrado, frete_custo, frete_original, desconto_frete, status, excluido_em";

export type LinhaPedido = {
  numero: string;
  shopify_order_id: number | string | null;
  pedido_em: string;
  frete_pago_por: string | null;
  frete_tipo: string | null;
  frete_cobrado: number | string | null;
  frete_custo: number | string | null;
  frete_original: number | string | null;
  desconto_frete: number | string | null;
  status: string;
  excluido_em: string | null;
};

export type PedidoExportado = {
  numero: string;
  shopify_order_id: string | null;
  data: string;
  frete_pago_por: "cliente" | "arvenne" | null;
  frete_tipo: string | null;
  frete_cobrado: string | null;
  frete_custo: string | null;
  frete_original: string | null;
  desconto_frete: string | null;
  cancelado: boolean;
  excluido: boolean;
};

export type Periodo = { de: string; ate: string; inicio: string; fim: string };

// Compara duas chaves em tempo constante: tira o SHA-256 das duas (tamanho fixo, sem vazar o comprimento) e soma as
// diferenças byte a byte, sem parar no primeiro byte diferente.
export async function chaveConfere(recebida: string | null, esperada: string): Promise<boolean> {
  const hash = async (t: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  const [a, b] = await Promise.all([hash(recebida ?? ""), hash(esperada)]);
  let dif = recebida === null ? 1 : 0;
  for (let i = 0; i < a.length; i++) dif |= a[i] ^ b[i];
  return dif === 0;
}

const DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

function paraDia(texto: string | null): number | null {
  const m = DATA.exec(texto ?? "");
  if (!m) return null;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(ano, mes - 1, dia);
  const d = new Date(t);
  // Data que não existe (2026-02-30) volta como outro dia: reprova.
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return t;
}

const DIA_MS = 86_400_000;

// Valida `de` e `ate` (AAAA-MM-DD). Devolve a janela em instantes UTC [inicio, fim) para filtrar `pedido_em`:
// 00:00 de `de` até 00:00 do dia seguinte a `ate`, no fuso de São Paulo. Aceita até MAX_DIAS dias de diferença
// entre `ate` e `de` (400 dias é permitido, 401 não).
export function validarPeriodo(de: string | null, ate: string | null): { periodo: Periodo } | { erro: string } {
  const tDe = paraDia(de);
  const tAte = paraDia(ate);
  if (tDe === null || tAte === null) return { erro: "Datas inválidas: use de=AAAA-MM-DD e ate=AAAA-MM-DD (datas que existem)." };
  if (tDe > tAte) return { erro: "A data inicial (de) não pode ser depois da final (ate)." };
  if ((tAte - tDe) / DIA_MS > MAX_DIAS) return { erro: `O período não pode passar de ${MAX_DIAS} dias.` };
  const proximo = new Date(tAte + DIA_MS).toISOString().slice(0, 10);
  return {
    periodo: {
      de: de as string,
      ate: ate as string,
      inicio: new Date(`${de}T00:00:00${DESLOCAMENTO}`).toISOString(),
      fim: new Date(`${proximo}T00:00:00${DESLOCAMENTO}`).toISOString(),
    },
  };
}

// Dinheiro em texto com 2 casas, sem float: o banco devolve numeric(10,2) (JSON number ou texto); passa por
// centavos inteiros. "12.3" e 12.3 viram "12.30"; null/vazio/ilegível viram null.
export function centavos(v: number | string | null | undefined): string | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const c = Math.round(Math.abs(n) * 100);
  const texto = `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
  return n < 0 && c > 0 ? `-${texto}` : texto;
}

const formatadorDia = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });

// Dia (AAAA-MM-DD) de um instante, no fuso de São Paulo.
export function diaSaoPaulo(instante: string): string {
  return formatadorDia.format(new Date(instante));
}

export function paraPedidoExportado(l: LinhaPedido): PedidoExportado {
  return {
    numero: l.numero,
    shopify_order_id: l.shopify_order_id === null || l.shopify_order_id === undefined ? null : String(l.shopify_order_id),
    data: diaSaoPaulo(l.pedido_em),
    frete_pago_por: l.frete_pago_por === "cliente" || l.frete_pago_por === "arvenne" ? l.frete_pago_por : null,
    frete_tipo: l.frete_tipo ?? null,
    frete_cobrado: centavos(l.frete_cobrado),
    frete_custo: centavos(l.frete_custo),
    frete_original: centavos(l.frete_original),
    desconto_frete: centavos(l.desconto_frete),
    cancelado: l.status === "cancelado",
    excluido: l.excluido_em !== null && l.excluido_em !== undefined,
  };
}

const CABECALHOS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

export function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: CABECALHOS });
}

export type Dependencias = {
  // Segredo EXPORTAR_PEDIDOS_CHAVE (vazio ou ausente = não configurado).
  chave: string | undefined;
  // Lê as linhas do período (inicio inclusive, fim exclusive, por pedido_em).
  buscar: (periodo: Periodo) => Promise<LinhaPedido[]>;
};

// Ordem das respostas: segredo faltando (500), chave errada (401), método (405), datas (400), leitura (200).
export async function tratar(req: Request, dep: Dependencias): Promise<Response> {
  if (!dep.chave) return resposta({ erro: "Chave de exportação não configurada" }, 500);
  if (!(await chaveConfere(req.headers.get("x-chave-exportacao"), dep.chave))) return resposta({ erro: "não autorizado" }, 401);
  if (req.method !== "GET") return resposta({ erro: "Use GET." }, 405);

  const url = new URL(req.url);
  const v = validarPeriodo(url.searchParams.get("de"), url.searchParams.get("ate"));
  if ("erro" in v) return resposta({ erro: v.erro }, 400);

  const linhas = await dep.buscar(v.periodo);
  return resposta({ de: v.periodo.de, ate: v.periodo.ate, pedidos: linhas.map(paraPedidoExportado) });
}
