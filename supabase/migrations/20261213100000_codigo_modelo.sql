-- Cadastro: irmãos do Bling pelo MODELO do código (pedido do Gustavo em 08/12/2026, print do 32T2-07J).
--  * O fornecedor numera a peça dentro de um lote: 32T2-07J = modelo 32T2-07, cor J. A base (`codigo_base`) corta no primeiro "-"
--    e dava 32T2: o card listava 21 produtos do lote (32T2-02 pingente coração, 32T2-03 colar lua...) como se fossem cores da peça.
--  * `codigo_modelo(codigo)`: como a base, mas trecho depois do "-" que começa com número fica (32T2-07J -> 32T2-07; 32T2-05-P ->
--    32T2-05; BRP0091-CR -> BRP0091; AN340-SF-4MM-14 -> AN340). Regra repetida em `src/lib/codigoBase.ts` (`codigoModelo`); os dois
--    são testados com a mesma tabela (tests/dados/codigoModelo.json).
--  * `cadastro_codigo_info`: a busca continua pela base (nada some da lista), mas os do MESMO MODELO vêm primeiro (antes do corte de
--    30), para o card separar "desta peça" do resto do lote. Corpo de 20261212090000_bling_produtos.sql; só muda a ordem.
-- GRANT explícito, anon nada.

create function public.codigo_modelo(codigo text) returns text
language plpgsql immutable parallel safe set search_path = public, pg_temp as $$
declare
  u text := upper(btrim(coalesce(codigo, '')));
  partes text[];
  fim int := 1;
begin
  if u = '' then return u; end if;
  partes := string_to_array(u, '-');
  if partes[1] = '' then return u; end if;
  while fim < cardinality(partes) and partes[fim + 1] ~ '^[0-9]' loop
    fim := fim + 1;
  end loop;
  return regexp_replace(array_to_string(partes[1:fim], '-'), '^(.*[0-9])[A-Z]{1,3}$', '\1');
end $$;
revoke all on function public.codigo_modelo(text) from public, anon;
grant execute on function public.codigo_modelo(text) to authenticated, service_role;

create or replace function public.cadastro_codigo_info(codigo text) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_c text := upper(btrim(coalesce(codigo, '')));
  v_base text;
  v_modelo text;
  v_bling jsonb;
  v_irmaos jsonb := '[]'::jsonb;
  v_olist jsonb;
  v_em timestamptz;
begin
  select s.ultima_em into v_em from public.bling_sincronizacao s where s.id;

  if v_c = '' then
    return jsonb_build_object('bling', null, 'bling_sincronizado_em', v_em,
      'olist', jsonb_build_object('encontrados', '[]'::jsonb, 'sincronizado_em', (select o.ultima_em from public.olist_sincronizacao o where o.id)),
      'irmaos_bling', '[]'::jsonb);
  end if;

  select jsonb_build_object('codigo', p.codigo_original, 'nome', p.nome, 'preco', p.preco)
    into v_bling
    from public.bling_produtos p
   where p.codigo = v_c and p.sumiu_em is null;

  -- Irmãos: outros códigos da mesma base (BRP0091 = BRP0091A, BRP0091AM, BRP0091-CR; BRP00910 não). O prefixo estreita pelo índice.
  -- Os do mesmo modelo (32T2-07J -> 32T2-07, 32T2-07Q) vêm antes do resto do lote (32T2-02, 32T2-03L).
  v_base := public.codigo_base(v_c);
  v_modelo := public.codigo_modelo(v_c);
  select coalesce(jsonb_agg(jsonb_build_object('codigo', x.codigo_original, 'nome', x.nome) order by x.mesmo desc, x.codigo), '[]'::jsonb)
    into v_irmaos
    from (select p.codigo, p.codigo_original, p.nome, public.codigo_modelo(p.codigo) = v_modelo as mesmo
            from public.bling_produtos p
           where p.sumiu_em is null
             and p.codigo like replace(replace(replace(v_base, '\', '\\'), '%', '\%'), '_', '\_') || '%'
             and p.codigo <> v_c
             and public.codigo_base(p.codigo) = v_base
           order by public.codigo_modelo(p.codigo) = v_modelo desc, p.codigo
           limit 30) x;

  v_olist := public.cadastro_olist_conferir(array[v_c], array[v_c]);

  return jsonb_build_object('bling', v_bling, 'bling_sincronizado_em', v_em, 'olist', v_olist, 'irmaos_bling', v_irmaos);
end $$;
revoke all on function public.cadastro_codigo_info(text) from public, anon;
grant execute on function public.cadastro_codigo_info(text) to authenticated, service_role;
