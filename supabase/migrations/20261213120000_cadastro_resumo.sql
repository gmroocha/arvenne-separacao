-- Números da lista /cadastro: produtos, variantes, por tipo de peça e (só gestor) por pessoa.
--  * "Variantes" = variações distintas de cada produto, SEM contar o grupo Tamanho quando a peça é um ANEL (número de anel
--    não é variante: anel com 3 pedras x 5 números = 3; anel só com números = 1). Peça sem variação vale 1.
--    Duas variações são a mesma variante quando têm os mesmos pares (grupo, valor) fora o Tamanho do anel.
--  * Produto e variação excluídos (excluido_em) não contam.
--  * security invoker: vale a RLS de quem chama em cadastro_produtos e cadastro_variacoes. Medida com o volume de tests/banco/volume.mjs.
--  * por_pessoa só vai para o gestor; funcionária recebe null. "hoje" = criados hoje no fuso de São Paulo.
create or replace function public.cadastro_resumo() returns jsonb
  language sql stable security invoker set search_path = public, pg_temp as $$
  with chaves as (
    -- Uma linha por variação ativa de produto ativo: a "chave" é o conjunto de pares grupo=valor (sem o Tamanho do anel).
    select v.produto_id, k.chave
      from public.cadastro_variacoes v
      join public.cadastro_produtos p on p.id = v.produto_id and p.excluido_em is null
      cross join lateral (
        select coalesce(string_agg((a ->> 'grupo') || '=' || (a ->> 'valor'), '|' order by a ->> 'grupo', a ->> 'valor'), '') as chave
          from jsonb_array_elements(case when jsonb_typeof(v.atributos) = 'array' then v.atributos else '[]'::jsonb end) a
         where not (p.categoria = 'ANEL' and lower(btrim(a ->> 'grupo')) = 'tamanho')) k
     where v.excluido_em is null
  ), por_produto as (
    select produto_id, count(distinct chave) as n from chaves group by produto_id
  ), prod as (
    select p.id, p.categoria, p.criado_por,
           ((p.criado_em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date) as hoje,
           greatest(coalesce(pp.n, 0), 1)::int as variantes
      from public.cadastro_produtos p
      left join por_produto pp on pp.produto_id = p.id
     where p.excluido_em is null
  )
  select jsonb_build_object(
    'produtos', (select count(*) from prod),
    'variantes', (select coalesce(sum(variantes), 0) from prod),
    'por_categoria', (select coalesce(jsonb_agg(jsonb_build_object('categoria', categoria, 'produtos', n, 'variantes', v) order by n desc, categoria), '[]'::jsonb)
                        from (select categoria, count(*) as n, sum(variantes) as v from prod group by categoria) c),
    'por_pessoa', case when (select public.sou_gestor())
      then (select coalesce(jsonb_agg(jsonb_build_object('membro_id', x.criado_por, 'nome', e.nome, 'produtos', x.n, 'variantes', x.v, 'hoje', x.h) order by x.n desc, e.nome), '[]'::jsonb)
              from (select criado_por, count(*) as n, sum(variantes) as v, count(*) filter (where hoje) as h
                      from prod where criado_por is not null group by criado_por) x
              join public.equipe e on e.id = x.criado_por)
      else null end
  );
$$;

revoke all on function public.cadastro_resumo() from public, anon;
grant execute on function public.cadastro_resumo() to authenticated, service_role;
