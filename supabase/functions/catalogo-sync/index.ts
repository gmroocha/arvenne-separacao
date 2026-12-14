// Mantém a tabela catalogo_site (cache do catálogo) alimentada direto pela Admin API da Shopify.
// Três modos, todos pelo mesmo endereço:
//   {}                       sincronização completa (catálogo vazio ou pedido explícito);
//                            ao final apaga do cache o que não existe mais na Shopify.
//   { desde: "ISO-8601" }    só variantes alteradas desde essa data (botão "Atualizar da Shopify" e telas de busca);
//                            se mudaram produtos demais, vira a sincronização completa.
//   { variantIds: [...] }    só essas variantes, na hora (carrinho colado). Preço e foto sempre atuais.
// A Shopify é a fonte; o Supabase guarda uma cópia para a busca ser instantânea.

import { admin, cors, exigirEquipe, json } from "../_shared/http.ts";
import { soAlteradas } from "../_shared/diferenca.ts";
import { consulta } from "../_shared/shopify.ts";

const CAMPOS = `
  legacyResourceId
  sku
  title
  price
  inventoryPolicy
  image { url }
  product { legacyResourceId title status featuredMedia { preview { image { url } } } }
`;

type Variante = {
  legacyResourceId: string;
  sku: string | null;
  title: string;
  price: string;
  inventoryPolicy: string;
  image: { url: string } | null;
  product: {
    legacyResourceId: string;
    title: string;
    status: string;
    featuredMedia: { preview: { image: { url: string } | null } | null } | null;
  };
};

function linha(v: Variante, agora: string) {
  return {
    variant_id: Number(v.legacyResourceId),
    produto_id: Number(v.product.legacyResourceId),
    sku: v.sku || null,
    produto: v.product.title,
    variante: v.title === "Default Title" ? null : v.title,
    preco: Number(v.price),
    // CONTINUE = a Shopify deixa vender sem estoque; DENY = não vende
    vende_sem_estoque: v.inventoryPolicy === "CONTINUE",
    foto_url: v.image?.url ?? v.product.featuredMedia?.preview?.image?.url ?? null,
    status: v.product.status,
    atualizado_em: agora,
  };
}

const CAMPOS_VARIANTE = "legacyResourceId sku title price inventoryPolicy image { url }";
type Pagina = { hasNextPage: boolean; endCursor: string | null };
type Produto = {
  id: string; legacyResourceId: string; title: string; status: string;
  featuredMedia: Variante["product"]["featuredMedia"];
  variants: { pageInfo: Pagina; nodes: Omit<Variante, "product">[] };
};

export async function completarVariantes(p: Produto, limite = Date.now() + 90_000) {
  let pagina = p.variants.pageInfo;
  const cursores = new Set<string>();
  while (pagina?.hasNextPage) {
    if (!pagina.endCursor || cursores.has(pagina.endCursor)) throw new Error("A paginação das variantes não avançou. Tente atualizar o catálogo novamente.");
    if (Date.now() >= limite) throw new Error("O tempo para ler todas as variantes acabou. Tente atualizar o catálogo novamente.");
    cursores.add(pagina.endCursor);
    const data: { product: { variants: { pageInfo: Pagina; nodes: Omit<Variante, "product">[] } } | null } = await consulta(
      `query($id: ID!, $cursor: String) {
         product(id: $id) { variants(first: 100, after: $cursor) { pageInfo { hasNextPage endCursor } nodes { ${CAMPOS_VARIANTE} } } }
       }`,
      { id: p.id, cursor: pagina.endCursor },
      { limite },
    );
    if (!data.product) throw new Error("Não foi possível ler todas as variantes do produto. Tente atualizar o catálogo novamente.");
    p.variants.nodes.push(...data.product.variants.nodes);
    pagina = data.product.variants.pageInfo;
  }
}

// V117: o incremental lê de 3 em 3 produtos (limite de custo, V46). Depois de uma mudança em massa na Shopify isso
// passa dos 90 s, o marcador não avança e toda tentativa seguinte falha igual. O catálogo inteiro, lido de 100 em
// 100 variantes, é mais rápido acima deste número. Medido em 14/12/2026: completo 19 páginas em 8 s; incremental 0,35 s
// por página de 3 produtos (60 produtos = 7 s; 783 = mais de 90 s).
const MAX_PRODUTOS_INCREMENTAL = 60;
async function mudouDemais(dataDesde: string, limite: number): Promise<boolean> {
  const data = await consulta<{ productsCount: { count: number } | null }>(
    `query($q: String) { productsCount(query: $q) { count } }`,
    { q: `updated_at:>='${dataDesde}'` },
    { limite },
  );
  return (data.productsCount?.count ?? 0) > MAX_PRODUTOS_INCREMENTAL;
}

const CAMPOS_COMPARADOS = ["produto_id", "sku", "produto", "variante", "preco", "vende_sem_estoque", "foto_url", "status"] as const;
type Existente = { variant_id: number } & Record<(typeof CAMPOS_COMPARADOS)[number], unknown>;

// Só grava o que é novo ou mudou (uma leitura por lote, pela chave): regravar o catálogo inteiro a cada sincronização
// gerava milhares de versões de linha à toa. `atualizado_em` passa a ser "quando a variante mudou de verdade".
async function gravar(linhas: ReturnType<typeof linha>[], vistos?: Set<number>) {
  const db = admin();
  for (let i = 0; i < linhas.length; i += 500) {
    const lote = linhas.slice(i, i + 500);
    for (const l of lote) vistos?.add(l.variant_id);
    const { data, error: erroLeitura } = await db.from("catalogo_site")
      .select(`variant_id, ${CAMPOS_COMPARADOS.join(", ")}`).in("variant_id", lote.map((l) => l.variant_id));
    if (erroLeitura) throw new Error(erroLeitura.message);
    const existentes = new Map(((data ?? []) as unknown as Existente[]).map((e) => [e.variant_id, e]));
    const mudadas = soAlteradas(lote, (l) => existentes.get(l.variant_id), CAMPOS_COMPARADOS);
    if (!mudadas.length) continue;
    const { error } = await db.from("catalogo_site").upsert(mudadas, { onConflict: "variant_id" });
    if (error) throw new Error(error.message);
  }
}

// Sincronização completa: o que está no cache e não veio da Shopify não existe mais lá. Sai do cache (só desta cópia).
async function apagarOQueSumiu(vistos: Set<number>): Promise<number> {
  const db = admin();
  const sumiram: number[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await db.from("catalogo_site").select("variant_id").order("variant_id").range(de, de + 999);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { variant_id: number }[]) if (!vistos.has(r.variant_id)) sumiram.push(r.variant_id);
    if ((data ?? []).length < 1000) break;
  }
  for (let i = 0; i < sumiram.length; i += 200) {
    const { error } = await db.from("catalogo_site").delete().in("variant_id", sumiram.slice(i, i + 200));
    if (error) throw new Error(error.message);
  }
  return sumiram.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const negado = await exigirEquipe(req);
  if (negado) return negado;

  try {
    const { variantIds, desde } = (await req.json().catch(() => ({}))) as {
      variantIds?: (string | number)[];
      desde?: string;
    };
    const agora = new Date().toISOString();
    const limite = Date.now() + 90_000;
    const consultar = <T>(q: string, v: Record<string, unknown>) => consulta<T>(q, v, { limite });

    if (variantIds?.length) {
      let total = 0;
      let removidas = 0;
      for (let i = 0; i < variantIds.length; i += 100) {
        if (Date.now() >= limite) throw new Error("O tempo para ler as variantes acabou. Tente novamente.");
        const lote = variantIds.slice(i, i + 100).map((id) => `gid://shopify/ProductVariant/${id}`);
        const data = await consultar<{ nodes: (Variante | null)[] }>(
          `query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { ${CAMPOS} } } }`,
          { ids: lote },
        );
        const linhas = data.nodes.filter((n): n is Variante => !!n?.legacyResourceId).map((n) => linha(n, agora));
        await gravar(linhas);
        total += linhas.length;
        // V24: a Shopify devolve null para variante que não existe mais (a consulta deu certo; erro da API
        // cai no catch). Sai do cache para o carrinho não usar preço e foto velhos.
        const inexistentes = variantIds.slice(i, i + 100).filter((_, n) => data.nodes[n] == null).map(Number)
          .filter((id) => Number.isSafeInteger(id) && id > 0);
        if (inexistentes.length) {
          const { error } = await admin().from("catalogo_site").delete().in("variant_id", inexistentes);
          if (error) throw new Error(error.message);
          removidas += inexistentes.length;
        }
      }
      return json({ modo: "variantes", variantes: total, removidas });
    }

    const dataDesde = desde ? desde.replace(/'/g, "") : null;
    const completo = !dataDesde || await mudouDemais(dataDesde, limite);
    // Variantes alteradas desde a data. A Shopify só marca a variante como alterada quando ela mesma muda:
    // mudar o título, a foto ou o status do produto altera o produto, não a variante. Por isso o incremental
    // também consulta os produtos alterados e regrava todas as variantes deles.
    const filtros: { consulta: string; produtos: boolean }[] = completo
      ? [{ consulta: "", produtos: false }]
      : [
        { consulta: `updated_at:>='${dataDesde}'`, produtos: false },
        { consulta: `updated_at:>='${dataDesde}'`, produtos: true },
      ];
    let total = 0;
    const vistos = new Set<number>();
    for (const f of filtros) {
      let cursor: string | null = null;
      const cursores = new Set<string>();
      do {
        if (Date.now() >= limite) throw new Error("O tempo para ler o catálogo acabou. Tente atualizar novamente.");
        let variantes: Variante[];
        let pagina: { hasNextPage: boolean; endCursor: string | null };
        if (f.produtos) {
          const data: { products: { pageInfo: Pagina; nodes: Produto[] } } =
            await consultar(
              `query($cursor: String, $q: String) {
                 products(first: 3, after: $cursor, query: $q) {
                   pageInfo { hasNextPage endCursor }
                   nodes {
                     id legacyResourceId title status featuredMedia { preview { image { url } } }
                     variants(first: 100) { pageInfo { hasNextPage endCursor } nodes { ${CAMPOS_VARIANTE} } }
                   }
                 }
               }`,
              { cursor, q: f.consulta },
            );
          // V26: produto com mais de 100 variantes: busca as páginas seguintes dessas variantes.
          for (const p of data.products.nodes) await completarVariantes(p, limite);
          variantes = data.products.nodes.flatMap((p) =>
            p.variants.nodes.map((v) => ({
              ...v,
              product: { legacyResourceId: p.legacyResourceId, title: p.title, status: p.status, featuredMedia: p.featuredMedia },
            }))
          );
          pagina = data.products.pageInfo;
        } else {
          const data: { productVariants: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Variante[] } } =
            await consultar(
              `query($cursor: String, $q: String) {
                 productVariants(first: 100, after: $cursor, query: $q) {
                   pageInfo { hasNextPage endCursor }
                   nodes { ${CAMPOS} }
                 }
               }`,
              { cursor, q: f.consulta || null },
            );
          variantes = data.productVariants.nodes;
          pagina = data.productVariants.pageInfo;
        }
        const linhas = variantes.map((n) => linha(n, agora));
        await gravar(linhas, vistos);
        total += linhas.length;
        if (pagina.hasNextPage && (!pagina.endCursor || cursores.has(pagina.endCursor))) {
          throw new Error("A paginação do catálogo não avançou. Tente atualizar novamente.");
        }
        cursor = pagina.hasNextPage ? pagina.endCursor : null;
        if (cursor) cursores.add(cursor);
      } while (cursor);
    }

    // Sincronização completa e sem erro: o que não foi tocado não existe mais na Shopify.
    let removidas = 0;
    if (completo) {
      removidas = await apagarOQueSumiu(vistos);
    }
    // V23: marca até onde o catálogo inteiro está em dia (início desta leitura), só depois de ler todas
    // as páginas. Leitura avulsa de variantes do carrinho não mexe nesse marcador.
    const { error: erroMarca } = await admin().from("catalogo_sincronizacao").upsert(
      { modo: completo ? "completo" : "incremental", iniciado_em: agora, concluido_em: new Date().toISOString(), variantes: total },
      { onConflict: "modo" },
    );
    if (erroMarca) throw new Error(erroMarca.message);
    return json({ modo: completo ? "completo" : "incremental", variantes: total, removidas });
  } catch (e) {
    return json({ erro: (e as Error).message }, 500);
  }
});
