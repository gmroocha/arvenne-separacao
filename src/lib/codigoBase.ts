// "Base" do código de um produto: o que sobra tirando o que distingue a cor ou a variação. BRP0091, BRP0091A, BRP0091AM e
// BRP0091-CR têm a mesma base (BRP0091); BRP00910 não (o número é outro). Regra: tira tudo depois do primeiro "-" e, se ainda
// terminar em 1 a 3 letras logo depois de um número, tira as letras. É a mesma função `codigo_base()` do banco
// (supabase/migrations/20261212090000_bling_produtos.sql); os dois são testados com a mesma tabela (tests/dados/codigoBase.json).
export function codigoBase(codigo: string): string {
  const u = codigo.replace(/^ +| +$/g, "").toUpperCase()
  const i = u.indexOf("-")
  return (i > 0 ? u.slice(0, i) : u).replace(/^(.*[0-9])[A-Z]{1,3}$/, "$1")
}

// "Modelo" do código: como a base, mas um trecho depois do "-" que começa com número faz parte do modelo (fornecedor que numera a peça
// dentro de um lote: 32T2-07J = modelo 32T2-07, cor J; 32T2-03L é outro produto que só começa igual). Trechos que começam com letra
// ("-CR", "-SF") são cor ou variação e saem. Por fim tira 1 a 3 letras coladas num número, como na base. O banco tem a mesma regra em
// `codigo_modelo()` (supabase/migrations/20261213100000_codigo_modelo.sql); os dois usam tests/dados/codigoModelo.json.
export function codigoModelo(codigo: string): string {
  const u = codigo.replace(/^ +| +$/g, "").toUpperCase()
  const partes = u.split("-")
  if (!partes[0]) return u
  let fim = 1
  while (fim < partes.length && /^[0-9]/.test(partes[fim])) fim++
  return partes.slice(0, fim).join("-").replace(/^(.*[0-9])[A-Z]{1,3}$/, "$1")
}
