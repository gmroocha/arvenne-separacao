-- Conferência do código no cadastro instantânea também no Bling: cópia local dos produtos do Bling (código, nome, preço), atualizada
-- a cada 30 minutos pela função Edge `bling` (ação `sincronizar`, chamada pelo pg_cron com o CRON_SECRET do Vault, como a da Olist).
--  * `bling_produtos`: uma linha por código (normalizado: sem espaços nas pontas, maiúsculas). Produto que some da lista do Bling
--    ganha `sumiu_em` (nada é apagado); se voltar, `sumiu_em` volta a nulo.
--  * `bling_sincronizacao`: uma linha só (última sincronização completa, quantos produtos, tempo, último erro e, quando a lista
--    não coube numa chamada só, em que página parou: `pagina_proxima` e `ciclo_inicio`).
--  * `codigo_base(codigo)`: a "base" do código (BRP0091A, BRP0091AM, BRP0091-CR -> BRP0091). Regra repetida em
--    `src/lib/codigoBase.ts`; os dois são testados com a mesma tabela de casos (tests/dados/codigoBase.json).
--  * `cadastro_codigo_info(codigo)`: UMA chamada com tudo que a tela do cadastro precisa ao digitar o código: o produto no Bling
--    (cópia), a Olist (exato + família "XXX-", cópia) e os "irmãos" do Bling (outros códigos da mesma base).
-- Escrita só pela função Edge (service_role); a equipe só lê. GRANT explícito, anon nada.

create table public.bling_produtos (
  codigo          text primary key check (codigo = upper(btrim(codigo)) and codigo <> ''),
  codigo_original text not null,
  nome            text not null default '',
  preco           numeric(12,2) not null default 0,
  situacao        text not null default '',
  id_bling        text not null default '',
  atualizado_em   timestamptz not null default now(),
  sumiu_em        timestamptz
);
-- Prefixo "XXX%" usa este índice (LIKE com a coleção "C" do text_pattern_ops): é como os irmãos de uma base são achados.
create index bling_produtos_prefixo on public.bling_produtos (codigo text_pattern_ops);

create table public.bling_sincronizacao (
  id            boolean primary key default true check (id),
  ultima_em     timestamptz,
  total         int not null default 0,
  duracao_ms    int,
  erro          text,
  pagina_proxima int not null default 1,
  ciclo_inicio  timestamptz,
  ciclo_total   int not null default 0
);
insert into public.bling_sincronizacao (id) values (true);

alter table public.bling_produtos enable row level security;
alter table public.bling_sincronizacao enable row level security;
create policy equipe_le on public.bling_produtos for select to authenticated
  using ((select public.membro_atual()) is not null or (select public.sou_sistema()));
create policy equipe_le on public.bling_sincronizacao for select to authenticated
  using ((select public.membro_atual()) is not null or (select public.sou_sistema()));
-- A função Edge grava com service_role (no Supabase ele ignora a RLS; a política deixa isso explícito e testável). Para o app, só leitura.
create policy servico_tudo on public.bling_produtos for all to service_role using (true) with check (true);
create policy servico_tudo on public.bling_sincronizacao for all to service_role using (true) with check (true);
revoke all on public.bling_produtos, public.bling_sincronizacao from public, anon, authenticated, service_role;
grant select on public.bling_produtos, public.bling_sincronizacao to authenticated;
grant select, insert, update on public.bling_produtos, public.bling_sincronizacao to service_role;
-- Sem DELETE: produto que sai do Bling fica com sumiu_em.

-- Base do código: tira o que vem depois do primeiro "-" e, se ainda terminar em 1 a 3 letras logo depois de um número, tira as letras.
-- BRP0091 / BRP0091A / BRP0091AM / BRP0091-CR -> BRP0091; BRP00910 (outro número) -> BRP00910; BR1 -> BR1; BRP0091ABCD (4 letras) fica como está.
create function public.codigo_base(codigo text) returns text
language sql immutable parallel safe set search_path = public, pg_temp as $$
  select regexp_replace(
    case when strpos(u, '-') > 1 then substr(u, 1, strpos(u, '-') - 1) else u end,
    '^(.*[0-9])[A-Z]{1,3}$', '\1')
    from (select upper(btrim(coalesce(codigo, ''))) as u) t
$$;
revoke all on function public.codigo_base(text) from public, anon;
grant execute on function public.codigo_base(text) to authenticated, service_role;

create function public.cadastro_codigo_info(codigo text) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_c text := upper(btrim(coalesce(codigo, '')));
  v_base text;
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
  v_base := public.codigo_base(v_c);
  select coalesce(jsonb_agg(jsonb_build_object('codigo', x.codigo_original, 'nome', x.nome) order by x.codigo), '[]'::jsonb)
    into v_irmaos
    from (select p.codigo, p.codigo_original, p.nome
            from public.bling_produtos p
           where p.sumiu_em is null
             and p.codigo like replace(replace(replace(v_base, '\', '\\'), '%', '\%'), '_', '\_') || '%'
             and p.codigo <> v_c
             and public.codigo_base(p.codigo) = v_base
           order by p.codigo
           limit 30) x;

  v_olist := public.cadastro_olist_conferir(array[v_c], array[v_c]);

  return jsonb_build_object('bling', v_bling, 'bling_sincronizado_em', v_em, 'olist', v_olist, 'irmaos_bling', v_irmaos);
end $$;
revoke all on function public.cadastro_codigo_info(text) from public, anon;
grant execute on function public.cadastro_codigo_info(text) to authenticated, service_role;

-- Agendamento: de 30 em 30 minutos o banco chama a função Edge bling (ação sincronizar). Segredo lido do Vault (`cron_secret`);
-- sem ele não chama nada e deixa um aviso no log. Quando a lista não cabe numa chamada, a função guarda a página em que parou e a
-- próxima chamada continua dali.
create function public.sincronizar_bling_agendado() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_segredo text; v_pedido bigint;
begin
  select ds.decrypted_secret into v_segredo from vault.decrypted_secrets ds where ds.name = 'cron_secret' limit 1;
  if v_segredo is null or v_segredo = '' then
    raise warning 'bling sincronizar agendada: falta o segredo cron_secret no Vault; nada foi chamado';
    return null;
  end if;
  select net.http_post(
    url := 'https://fdcjpqnwkdzqipkikocl.supabase.co/functions/v1/bling',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_segredo),
    body := '{"acao":"sincronizar"}'::jsonb,
    timeout_milliseconds := 150000
  ) into v_pedido;
  return v_pedido;
end $$;
revoke all on function public.sincronizar_bling_agendado() from public, anon, authenticated, service_role;

select cron.schedule('bling-sincronizar', '*/30 * * * *', 'select public.sincronizar_bling_agendado();');
