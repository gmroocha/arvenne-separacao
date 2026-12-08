// "Base" do código de um produto: o que sobra tirando o que distingue a cor ou a variação. BRP0091, BRP0091A, BRP0091AM e
// BRP0091-CR têm a mesma base (BRP0091); BRP00910 não (o número é outro). Regra: tira tudo depois do primeiro "-" e, se ainda
// terminar em 1 a 3 letras logo depois de um número, tira as letras. É a mesma função `codigo_base()` do banco
// (supabase/migrations/20261212090000_bling_produtos.sql); os dois são testados com a mesma tabela (tests/dados/codigoBase.json).
export function codigoBase(codigo: string): string {
  const u = codigo.replace(/^ +| +$/g, "").toUpperCase()
  const i = u.indexOf("-")
  return (i > 0 ? u.slice(0, i) : u).replace(/^(.*[0-9])[A-Z]{1,3}$/, "$1")
}
