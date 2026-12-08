-- Conferência na Olist instantânea: cópia local do catálogo da Olist (código, nome, situação), atualizada a cada 10 minutos
-- pela função Edge `olist` (ação `sincronizar`, chamada pelo pg_cron com o CRON_SECRET do Vault, igual à Shopify automática).
--  * `olist_produtos`: uma linha por código (normalizado: sem espaços nas pontas, maiúsculas). Código que some do catálogo
--    ganha `sumiu_em` (nada é apagado); se voltar, `sumiu_em` volta a nulo.
--  * `olist_sincronizacao`: uma linha só (última sincronização boa, quantos produtos, último erro).
--  * `cadastro_olist_conferir(codigos, familias)`: responde só com a tabela, usando o índice para o prefixo "XXX-".
--    O que é do pai (busca ao vivo) e a decisão de a tabela estar velha ficam na função Edge.
-- Escrita só pela função Edge (service_role); a equipe só lê. GRANT explícito, anon nada.

create table public.olist_produtos (
  codigo          text primary key check (codigo = upper(btrim(codigo)) and codigo <> ''),
  codigo_original text not null,
  nome            text not null default '',
  situacao        text not null default '',
  tipo            text not null default '',
  id_olist        text not null default '',
  atualizado_em   timestamptz not null default now(),
  sumiu_em        timestamptz
);
-- Prefixo "XXX-%" usa este índice (LIKE com a coleção "C" do text_pattern_ops).
create index olist_produtos_prefixo on public.olist_produtos (codigo text_pattern_ops);

create table public.olist_sincronizacao (
  id        boolean primary key default true check (id),
  ultima_em timestamptz,
  total     int not null default 0,
  erro      text
);
insert into public.olist_sincronizacao (id) values (true);

alter table public.olist_produtos enable row level security;
alter table public.olist_sincronizacao enable row level security;
create policy equipe_le on public.olist_produtos for select to authenticated
  using ((select public.membro_atual()) is not null or (select public.sou_sistema()));
create policy equipe_le on public.olist_sincronizacao for select to authenticated
  using ((select public.membro_atual()) is not null or (select public.sou_sistema()));
-- A função Edge grava com service_role (no Supabase ele ignora a RLS; a política deixa isso explícito e testável). Para o app, só leitura.
create policy servico_tudo on public.olist_produtos for all to service_role using (true) with check (true);
create policy servico_tudo on public.olist_sincronizacao for all to service_role using (true) with check (true);
revoke all on public.olist_produtos, public.olist_sincronizacao from public, anon, authenticated, service_role;
grant select on public.olist_produtos, public.olist_sincronizacao to authenticated;
grant select, insert, update on public.olist_produtos, public.olist_sincronizacao to service_role;
-- Sem DELETE: código que sai da Olist fica com sumiu_em.

create or replace function public.cadastro_olist_conferir(codigos text[], familias text[]) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_pedidos text[];
  v_exatos jsonb;
  v_fam jsonb;
  v_f text;
  v_fams text[];
  v_em timestamptz;
begin
  select coalesce(array_agg(distinct upper(btrim(c))), '{}') into v_pedidos from unnest(coalesce(codigos, '{}')) c where btrim(c) <> '';
  select coalesce(array_agg(distinct upper(btrim(f))), '{}') into v_fams from unnest(coalesce(familias, '{}')) f where btrim(f) <> '';

  -- Exatos: o código pedido (pai ou variação), ativo ou inativo.
  select coalesce(jsonb_agg(jsonb_build_object('codigo', p.codigo_original, 'nome', p.nome, 'situacao', p.situacao,
           'tipo', p.tipo, 'id', p.id_olist) order by p.codigo), '[]'::jsonb)
    into v_exatos
    from public.olist_produtos p
   where p.sumiu_em is null and p.codigo = any (v_pedidos);

  -- Família: o próprio código ou "XXX-..." (XXX-PAI, XXX-AMA). Escapa % e _ para o LIKE ser só prefixo; máximo 30 por família.
  -- Um LIKE por família (padrão constante em cada chamada, então usa o índice text_pattern_ops).
  v_fam := '[]'::jsonb;
  if cardinality(v_fams) > 0 then
    foreach v_f in array v_fams loop
      v_fam := v_fam || coalesce((
        select jsonb_agg(jsonb_build_object('codigo', x.codigo_original, 'nome', x.nome, 'situacao', x.situacao,
                 'tipo', x.tipo, 'id', x.id_olist, 'familia', v_f) order by x.codigo)
          from (select p.* from public.olist_produtos p
                 where p.sumiu_em is null and (p.codigo = v_f or p.codigo like
                       replace(replace(replace(v_f, '\', '\\'), '%', '\%'), '_', '\_') || '-%')
                   and p.codigo <> all (v_pedidos)
                 order by p.codigo limit 30) x
      ), '[]'::jsonb);
    end loop;
  end if;

  select s.ultima_em into v_em from public.olist_sincronizacao s where s.id;
  return jsonb_build_object('encontrados', v_exatos || v_fam, 'sincronizado_em', v_em);
end $$;
revoke all on function public.cadastro_olist_conferir(text[], text[]) from public, anon;
grant execute on function public.cadastro_olist_conferir(text[], text[]) to authenticated, service_role;

-- Agendamento: de 10 em 10 minutos o banco chama a função Edge olist (ação sincronizar). Segredo lido do Vault (`cron_secret`);
-- sem ele não chama nada e deixa um aviso no log.
create function public.sincronizar_olist_agendado() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_segredo text; v_pedido bigint;
begin
  select ds.decrypted_secret into v_segredo from vault.decrypted_secrets ds where ds.name = 'cron_secret' limit 1;
  if v_segredo is null or v_segredo = '' then
    raise warning 'olist sincronizar agendada: falta o segredo cron_secret no Vault; nada foi chamado';
    return null;
  end if;
  select net.http_post(
    url := 'https://fdcjpqnwkdzqipkikocl.supabase.co/functions/v1/olist',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_segredo),
    body := '{"acao":"sincronizar"}'::jsonb,
    timeout_milliseconds := 90000
  ) into v_pedido;
  return v_pedido;
end $$;
revoke all on function public.sincronizar_olist_agendado() from public, anon, authenticated, service_role;

select cron.schedule('olist-sincronizar', '*/10 * * * *', 'select public.sincronizar_olist_agendado();');
