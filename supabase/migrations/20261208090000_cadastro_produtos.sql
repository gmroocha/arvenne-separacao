-- Cadastro de produtos de joia pelas meninas, no celular (área /cadastro).
-- Fluxo: cadastra o pai e as variações (cor x tamanho) com fotos de referência -> foto de IA -> aprova -> Olist.
-- Aqui só a base: tabelas, preço e código calculados NO BANCO (a tela só mostra), funções de salvar/excluir e o bucket
-- privado das referências. A tela, a geração da foto e o envio à Olist vêm depois.
--
-- Regras desta migration:
--  * Catálogo não é dado de cliente: toda a equipe logada VÊ tudo que não está excluído (as meninas aprovam as fotos umas
--    das outras). Escrever direto nas tabelas é só do gestor; as meninas escrevem pelas funções cadastro_salvar/excluir.
--  * Nada é apagado: "excluir" marca excluido_em (produto e filhos). Nenhum GRANT de DELETE.
--  * RLS sempre com (select fn()) para virar initPlan (uma vez por consulta).

-- ---------------------------------------------------------------------------
-- Preço e código: regras puras (immutable). A tela mostra a prévia chamando estas funções.
-- ---------------------------------------------------------------------------

-- Preço a partir do multiplicador do produto. venda = m x 4,75; custo = m x 4,52 / 2,1 (arredondados ao centavo).
create or replace function public.cadastro_preco(multiplicador numeric)
returns table (venda numeric, custo numeric)
language sql immutable set search_path = public, pg_temp as $$
  select round(multiplicador * 4.75, 2), round(multiplicador * 4.52 / 2.1, 2)
$$;
revoke all on function public.cadastro_preco(numeric) from public, anon;
grant execute on function public.cadastro_preco(numeric) to authenticated, service_role;

-- Código da variação (regra aprovada em 01/12/2026, a mesma do plano de códigos da Olist):
--   base = código da COR (maiúsculo) se houver cor, senão o código do pai;
--   sem tamanho -> a base; com tamanho -> base || '-' || tamanho normalizado.
-- Tamanho: 'N°14' / 'Nº14' / 'n 14' -> '14'; PEQUENO/MEDIO/MÉDIO/GRANDE -> P/M/G; '12 AO 14' -> '12-14';
-- o resto fica em maiúsculo, sem acento, com os espaços virando '-'.
create or replace function public.cadastro_codigo_filho(codigo_pai text, codigo_cor text, tamanho text)
returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  base text := case when btrim(coalesce(codigo_cor, '')) <> '' then upper(btrim(codigo_cor)) else upper(btrim(coalesce(codigo_pai, ''))) end;
  t text := upper(btrim(coalesce(tamanho, '')));
begin
  if t = '' then return base; end if;
  t := translate(t, 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN');
  t := regexp_replace(t, '\s+', ' ', 'g');
  t := regexp_replace(t, '\mN[^A-Z0-9]*(?=[0-9])', '');   -- N°14, Nº14, N 14 -> 14
  t := btrim(replace(t, ' AO ', '-'));                      -- 12 AO 14 -> 12-14
  t := case t when 'PEQUENO' then 'P' when 'MEDIO' then 'M' when 'GRANDE' then 'G' else t end;
  t := regexp_replace(t, '\s+', '-', 'g');
  if t = '' then return base; end if;
  return base || '-' || t;
end
$$;
revoke all on function public.cadastro_codigo_filho(text, text, text) from public, anon;
grant execute on function public.cadastro_codigo_filho(text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table public.cadastro_produtos (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null check (btrim(codigo) <> ''),     -- código do pai, maiúsculo e sem espaço nas pontas
  nome          text not null check (btrim(nome) <> ''),
  categoria     text not null check (categoria in ('ANEL','BRINCO','COLAR','CORRENTE','PULSEIRA','PINGENTE','TORNOZELEIRA','CONJUNTO','OUTRO')),
  multiplicador numeric(10,2) not null check (multiplicador > 0),
  situacao      text not null default 'rascunho' check (situacao in ('rascunho','aguardando_foto','foto_pronta','aprovado','na_olist')),
  criado_por    uuid references public.equipe(id) default public.membro_atual(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  excluido_em   timestamptz,
  olist_id      text,
  erro          text,
  observacao    text
);
create unique index cadastro_produtos_codigo on public.cadastro_produtos (upper(codigo)) where excluido_em is null;
create index cadastro_produtos_situacao on public.cadastro_produtos (situacao) where excluido_em is null;
create index cadastro_produtos_criado_por on public.cadastro_produtos (criado_por);

create table public.cadastro_variacoes (
  id                  uuid primary key default gen_random_uuid(),
  produto_id          uuid not null references public.cadastro_produtos(id),
  cor                 text,
  codigo_cor          text,
  tamanho             text,
  codigo              text not null check (btrim(codigo) <> ''),  -- calculado por cadastro_codigo_filho, nunca vem da tela
  preco_venda_proprio numeric(10,2) check (preco_venda_proprio > 0),
  ordem               int not null default 0,
  excluido_em         timestamptz
);
create unique index cadastro_variacoes_codigo on public.cadastro_variacoes (upper(codigo)) where excluido_em is null;
create index cadastro_variacoes_produto on public.cadastro_variacoes (produto_id);

create table public.cadastro_fotos (
  id         uuid primary key default gen_random_uuid(),
  produto_id uuid not null references public.cadastro_produtos(id),
  tipo       text not null check (tipo in ('referencia','ia')),
  caminho    text not null check (btrim(caminho) <> ''),          -- caminho no Storage
  ordem      int not null default 0,
  modelo     text,
  creditos   int,
  situacao   text not null default 'pronta' check (situacao in ('pendente','gerando','pronta','erro','aprovada','recusada')),
  tentativas int not null default 0,
  erro       text,
  criado_em  timestamptz not null default now(),
  excluido_em timestamptz
);
create index cadastro_fotos_produto on public.cadastro_fotos (produto_id, tipo);

-- Uma linha só: como o gestor quer a foto de IA (modelo, prompt, resolução, formato) e quantas por noite.
create table public.cadastro_config (
  id         boolean primary key default true check (id),
  modelo     text not null default 'imagen-nano-banana-2-1',
  prompt     text not null default '',
  resolucao  text not null default '2k',
  formato    text not null default '3:4',
  lote_noite int  not null default 100 check (lote_noite >= 0)
);
insert into public.cadastro_config (id) values (true);

-- ---------------------------------------------------------------------------
-- Permissões e RLS
-- ---------------------------------------------------------------------------
alter table public.cadastro_produtos enable row level security;
alter table public.cadastro_variacoes enable row level security;
alter table public.cadastro_fotos enable row level security;
alter table public.cadastro_config enable row level security;

-- Ver: toda a equipe logada vê o que não está excluído. Escrever direto: só o gestor (sou_gestor() já passa para o sistema).
create policy equipe_le on public.cadastro_produtos for select to authenticated
  using (excluido_em is null and ((select public.membro_atual()) is not null or (select public.sou_sistema())));
create policy gestor_cria on public.cadastro_produtos for insert to authenticated with check ((select public.sou_gestor()));
create policy gestor_edita on public.cadastro_produtos for update to authenticated
  using ((select public.sou_gestor())) with check ((select public.sou_gestor()));

create policy equipe_le on public.cadastro_variacoes for select to authenticated
  using (excluido_em is null and ((select public.membro_atual()) is not null or (select public.sou_sistema())));
create policy gestor_cria on public.cadastro_variacoes for insert to authenticated with check ((select public.sou_gestor()));
create policy gestor_edita on public.cadastro_variacoes for update to authenticated
  using ((select public.sou_gestor())) with check ((select public.sou_gestor()));

create policy equipe_le on public.cadastro_fotos for select to authenticated
  using (excluido_em is null and ((select public.membro_atual()) is not null or (select public.sou_sistema())));
create policy gestor_cria on public.cadastro_fotos for insert to authenticated with check ((select public.sou_gestor()));
create policy gestor_edita on public.cadastro_fotos for update to authenticated
  using ((select public.sou_gestor())) with check ((select public.sou_gestor()));

-- Configuração: só o gestor lê e edita (a função de gerar fotos usa service_role).
create policy gestor_le on public.cadastro_config for select to authenticated using ((select public.sou_gestor()));
create policy gestor_cria on public.cadastro_config for insert to authenticated with check ((select public.sou_gestor()));
create policy gestor_edita on public.cadastro_config for update to authenticated
  using ((select public.sou_gestor())) with check ((select public.sou_gestor()));

revoke all on public.cadastro_produtos, public.cadastro_variacoes, public.cadastro_fotos, public.cadastro_config from public, anon, authenticated;
grant select, insert, update on public.cadastro_produtos, public.cadastro_variacoes, public.cadastro_fotos, public.cadastro_config to authenticated;
grant select, insert, update on public.cadastro_produtos, public.cadastro_variacoes, public.cadastro_fotos, public.cadastro_config to service_role;
-- Sem DELETE em nenhuma: nada é apagado, só marcado como excluído.

-- ---------------------------------------------------------------------------
-- Views (security_invoker: valem a RLS de quem consulta). O preço vem do banco.
-- ---------------------------------------------------------------------------
create view public.v_cadastro_variacoes with (security_invoker = true) as
select v.id, v.produto_id, v.codigo, v.cor, v.codigo_cor, v.tamanho, v.ordem,
       coalesce(v.preco_venda_proprio, pr.venda) as preco_venda,
       pr.custo as preco_custo,
       v.preco_venda_proprio is not null as preco_proprio
  from public.cadastro_variacoes v
  join public.cadastro_produtos p on p.id = v.produto_id and p.excluido_em is null
 cross join lateral public.cadastro_preco(p.multiplicador) pr
 where v.excluido_em is null;

create view public.v_cadastro_produtos with (security_invoker = true) as
select p.id, p.codigo, p.nome, p.categoria, p.multiplicador, p.situacao, p.criado_por, p.criado_em, p.atualizado_em,
       p.olist_id, p.erro, p.observacao,
       (select count(*) from public.cadastro_variacoes v where v.produto_id = p.id and v.excluido_em is null)::int as qtd_variacoes,
       (select count(*) from public.cadastro_fotos f where f.produto_id = p.id and f.tipo = 'referencia' and f.excluido_em is null)::int as qtd_referencias,
       -- Última foto de IA que já existe no Storage (pronta ou aprovada); pendente, gerando, erro e recusada não aparecem.
       (select f.caminho from public.cadastro_fotos f
         where f.produto_id = p.id and f.tipo = 'ia' and f.excluido_em is null and f.situacao in ('pronta','aprovada')
         order by f.criado_em desc, f.ordem desc limit 1) as foto_ia,
       e.nome as criado_por_nome,
       pr.venda as preco_venda,
       pr.custo as preco_custo
  from public.cadastro_produtos p
  left join public.equipe e on e.id = p.criado_por
 cross join lateral public.cadastro_preco(p.multiplicador) pr
 where p.excluido_em is null;

revoke all on public.v_cadastro_variacoes, public.v_cadastro_produtos from public, anon, authenticated;
grant select on public.v_cadastro_variacoes, public.v_cadastro_produtos to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Funções que as meninas usam para escrever (security definer; conferem quem chamou).
-- ---------------------------------------------------------------------------

-- Salva um produto inteiro (cria ou edita). dados:
--   { id?, codigo, nome, categoria, multiplicador, observacao?,
--     variacoes: [ { cor?, codigo_cor?, tamanho?, preco_venda_proprio? } ],
--     referencias: [ 'cadastro/<id do produto>/<arquivo>', ... ] }
-- Produto novo: a tela pode mandar o `id` que ela mesma gerou (as fotos já foram enviadas para cadastro/<id>/...); sem `id` o
-- banco sorteia um; como as referências ficam em cadastro/<id>/, quem manda referências manda também o id.
-- O código de cada variação é calculado aqui. Tudo ou nada: qualquer erro desfaz tudo. Devolve o id do produto.
-- Editar: a variação que continua com o mesmo código mantém o id (só atualiza cor, preço próprio e ordem); as que sumiram
-- ficam com excluido_em e as novas entram. As referências seguem a mesma ideia, pelo caminho.
create or replace function public.cadastro_salvar(dados jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_eu        uuid := public.membro_atual();
  v_gestor    boolean := public.sou_gestor();
  v_id        uuid;
  v_existe    boolean := false;
  v_p         public.cadastro_produtos%rowtype;
  v_txt       text;
  v_codigo    text;
  v_nome      text;
  v_cat       text;
  v_mult      numeric;
  v_obs       text;
  v_vars      jsonb;
  v_refs      text[];
  v_refs_ant  text[];
  v_mudou     boolean;
  v_sit       text;
  v_cod       text;
  v_vistos    text[] := '{}';
  v_outro     text;
  v_preco     numeric;
  v_vid       uuid;
  e           record;
begin
  if v_eu is null and not public.sou_sistema() then
    raise exception 'Só a equipe pode cadastrar produtos.';
  end if;
  if jsonb_typeof(dados) is distinct from 'object' then
    raise exception 'Dados do produto inválidos.';
  end if;

  v_txt := nullif(btrim(coalesce(dados ->> 'id', '')), '');
  if v_txt is not null then
    if v_txt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Produto inválido.'; end if;
    v_id := lower(v_txt)::uuid;
  end if;

  v_codigo := upper(btrim(coalesce(dados ->> 'codigo', '')));
  v_nome := btrim(coalesce(dados ->> 'nome', ''));
  v_cat := upper(btrim(coalesce(dados ->> 'categoria', '')));
  v_obs := nullif(btrim(coalesce(dados ->> 'observacao', '')), '');
  if v_codigo = '' then raise exception 'Informe o código do produto.'; end if;
  if v_nome = '' then raise exception 'Informe o nome do produto.'; end if;
  if v_cat not in ('ANEL','BRINCO','COLAR','CORRENTE','PULSEIRA','PINGENTE','TORNOZELEIRA','CONJUNTO','OUTRO') then
    raise exception 'Escolha a categoria do produto.';
  end if;
  v_txt := btrim(coalesce(dados ->> 'multiplicador', ''));
  if v_txt !~ '^[0-9]{1,8}(\.[0-9]+)?$' then
    raise exception 'O multiplicador precisa ser um número maior que zero.';
  end if;
  v_mult := v_txt::numeric;
  if v_mult <> round(v_mult, 2) then
    raise exception 'O multiplicador aceita no máximo 2 casas decimais (por exemplo 7.5 ou 10.25).';
  end if;
  if v_mult <= 0 then raise exception 'O multiplicador precisa ser um número maior que zero.'; end if;

  v_vars := dados -> 'variacoes';
  if jsonb_typeof(v_vars) is distinct from 'array' or jsonb_array_length(v_vars) = 0 then
    raise exception 'Coloque pelo menos uma variação (se o produto não tem cor nem tamanho, uma linha em branco).';
  end if;

  -- Produto: com `id`, edita se já existe (excluído conta como não encontrado) e cria com esse id se ainda não existe.
  if v_id is not null then
    select * into v_p from public.cadastro_produtos where id = v_id for update;
    v_existe := found;
    if v_existe and v_p.excluido_em is not null then raise exception 'Produto não encontrado.'; end if;
  else
    v_id := gen_random_uuid();
  end if;

  -- Referências: caminho dentro da pasta do produto (cadastro/<id>/...), sem repetir e sem subir de pasta.
  if coalesce(jsonb_typeof(dados -> 'referencias'), 'array') <> 'array' then raise exception 'Fotos de referência inválidas.'; end if;
  select coalesce(array_agg(btrim(x) order by n), '{}') into v_refs
    from jsonb_array_elements_text(coalesce(dados -> 'referencias', '[]'::jsonb)) with ordinality as t(x, n);
  if exists (select 1 from unnest(v_refs) r where r = '') then raise exception 'Foto de referência inválida.'; end if;
  if exists (select 1 from unnest(v_refs) r where left(r, length('cadastro/' || v_id::text || '/')) <> 'cadastro/' || v_id::text || '/'
                                              or r like '%..%' or length(r) = length('cadastro/' || v_id::text || '/')) then
    raise exception 'O caminho da foto de referência precisa começar por cadastro/<id do produto>/.';
  end if;
  if (select count(distinct r) from unnest(v_refs) r) <> cardinality(v_refs) then raise exception 'Foto de referência repetida.'; end if;

  -- Quem pode: criar, qualquer pessoa da equipe; editar, o gestor ou quem criou (enquanto não aprovado).
  if v_existe then
    if not v_gestor and not (v_p.criado_por is not distinct from v_eu and v_p.criado_por is not null
                             and v_p.olist_id is null and v_p.situacao in ('rascunho','aguardando_foto','foto_pronta')) then
      raise exception 'Só quem cadastrou o produto pode editar, e só antes de ele ser aprovado.';
    end if;
    -- Já na Olist, o código é o que a Olist tem: não muda aqui (nome, preço e variações o gestor ainda ajusta).
    if v_p.olist_id is not null and upper(v_p.codigo) <> v_codigo then
      raise exception 'O produto já está na Olist com o código %. O código não pode mudar.', v_p.codigo;
    end if;
  end if;

  -- Código do pai: nenhum outro produto pode ter o mesmo código, nem uma variação de outro produto.
  select p.nome into v_outro from public.cadastro_produtos p
   where p.excluido_em is null and upper(p.codigo) = v_codigo and p.id is distinct from v_id limit 1;
  if found then raise exception 'O código % já está cadastrado no produto "%".', v_codigo, v_outro; end if;
  select p.nome into v_outro from public.cadastro_variacoes x join public.cadastro_produtos p on p.id = x.produto_id
   where x.excluido_em is null and p.excluido_em is null and upper(x.codigo) = v_codigo and p.id is distinct from v_id limit 1;
  if found then raise exception 'O código % já é de uma variação do produto "%".', v_codigo, v_outro; end if;

  -- Variações: confere cada uma e o código que sai dela.
  for e in select value as v, ordinality as n from jsonb_array_elements(v_vars) with ordinality loop
    if jsonb_typeof(e.v) is distinct from 'object' then raise exception 'Variação % inválida.', e.n; end if;
    if nullif(btrim(coalesce(e.v ->> 'cor', '')), '') is not null and nullif(btrim(coalesce(e.v ->> 'codigo_cor', '')), '') is null then
      raise exception 'A cor "%" precisa do código da cor.', btrim(e.v ->> 'cor');
    end if;
    v_txt := nullif(btrim(coalesce(e.v ->> 'preco_venda_proprio', '')), '');
    if v_txt is not null then
      if v_txt !~ '^[0-9]{1,8}(\.[0-9]+)?$' or v_txt::numeric <= 0 then
        raise exception 'O preço próprio da variação % precisa ser um número maior que zero.', e.n;
      end if;
      if v_txt::numeric <> round(v_txt::numeric, 2) then
        raise exception 'O preço próprio da variação % aceita no máximo 2 casas decimais.', e.n;
      end if;
    end if;
    v_cod := public.cadastro_codigo_filho(v_codigo, e.v ->> 'codigo_cor', e.v ->> 'tamanho');
    if v_cod = any (v_vistos) then
      raise exception 'O código % aparece mais de uma vez neste produto. Confira as cores e os tamanhos.', v_cod;
    end if;
    v_vistos := v_vistos || v_cod;
    select p.nome into v_outro from public.cadastro_variacoes x join public.cadastro_produtos p on p.id = x.produto_id
     where x.excluido_em is null and p.excluido_em is null and upper(x.codigo) = v_cod and p.id is distinct from v_id limit 1;
    if found then raise exception 'O código % já está cadastrado no produto "%".', v_cod, v_outro; end if;
    select p.nome into v_outro from public.cadastro_produtos p
     where p.excluido_em is null and upper(p.codigo) = v_cod and p.id is distinct from v_id limit 1;
    if found then raise exception 'O código % já é de outro produto ("%").', v_cod, v_outro; end if;
  end loop;

  -- Situação: com 3 ou mais fotos de referência o produto espera a foto de IA. Aprovado e na Olist não voltam atrás; foto pronta
  -- só se mantém com as mesmas referências (a ordem não conta).
  if v_existe then
    select coalesce(array_agg(caminho order by caminho), '{}') into v_refs_ant
      from public.cadastro_fotos where produto_id = v_id and tipo = 'referencia' and excluido_em is null;
  else
    v_refs_ant := '{}';
  end if;
  v_mudou := (not v_existe) or (select coalesce(array_agg(r order by r), '{}') from unnest(v_refs) r) is distinct from v_refs_ant;
  if v_existe and (v_p.situacao in ('aprovado','na_olist') or (v_p.situacao = 'foto_pronta' and not v_mudou)) then
    v_sit := v_p.situacao;
  else
    v_sit := case when cardinality(v_refs) >= 3 then 'aguardando_foto' else 'rascunho' end;
  end if;

  if v_existe then
    update public.cadastro_produtos
       set codigo = v_codigo, nome = v_nome, categoria = v_cat, multiplicador = v_mult, observacao = v_obs,
           situacao = v_sit, atualizado_em = now()
     where id = v_id;
  else
    insert into public.cadastro_produtos (id, codigo, nome, categoria, multiplicador, observacao, situacao, criado_por)
    values (v_id, v_codigo, v_nome, v_cat, v_mult, v_obs, v_sit, v_eu);
  end if;

  -- Variações: as que sumiram ficam excluídas; as que continuam (mesmo código) mantêm o id; as novas entram na ordem da tela.
  update public.cadastro_variacoes set excluido_em = now()
   where produto_id = v_id and excluido_em is null and not (upper(codigo) = any (v_vistos));
  for e in select value as v, ordinality as n from jsonb_array_elements(v_vars) with ordinality loop
    v_txt := nullif(btrim(coalesce(e.v ->> 'preco_venda_proprio', '')), '');
    v_preco := case when v_txt is null then null else v_txt::numeric end;
    v_cod := public.cadastro_codigo_filho(v_codigo, e.v ->> 'codigo_cor', e.v ->> 'tamanho');
    select x.id into v_vid from public.cadastro_variacoes x where x.produto_id = v_id and x.excluido_em is null and upper(x.codigo) = v_cod;
    if found then
      update public.cadastro_variacoes
         set cor = nullif(btrim(coalesce(e.v ->> 'cor', '')), ''), codigo_cor = nullif(upper(btrim(coalesce(e.v ->> 'codigo_cor', ''))), ''),
             tamanho = nullif(btrim(coalesce(e.v ->> 'tamanho', '')), ''), preco_venda_proprio = v_preco, ordem = (e.n - 1)::int
       where id = v_vid;
    else
      insert into public.cadastro_variacoes (produto_id, cor, codigo_cor, tamanho, codigo, preco_venda_proprio, ordem)
      values (v_id, nullif(btrim(coalesce(e.v ->> 'cor', '')), ''), nullif(upper(btrim(coalesce(e.v ->> 'codigo_cor', ''))), ''),
              nullif(btrim(coalesce(e.v ->> 'tamanho', '')), ''), v_cod, v_preco, (e.n - 1)::int);
    end if;
  end loop;

  -- Referências: as que sumiram ficam excluídas; as que continuam (mesmo caminho) mantêm a linha e só ajustam a ordem.
  update public.cadastro_fotos set excluido_em = now()
   where produto_id = v_id and tipo = 'referencia' and excluido_em is null and not (caminho = any (v_refs));
  update public.cadastro_fotos f set ordem = (r.n - 1)::int
    from unnest(v_refs) with ordinality as r(c, n)
   where f.produto_id = v_id and f.tipo = 'referencia' and f.excluido_em is null and f.caminho = r.c and f.ordem <> (r.n - 1)::int;
  insert into public.cadastro_fotos (produto_id, tipo, caminho, ordem)
  select v_id, 'referencia', r.c, (r.n - 1)::int from unnest(v_refs) with ordinality as r(c, n)
   where not exists (select 1 from public.cadastro_fotos f
                      where f.produto_id = v_id and f.tipo = 'referencia' and f.excluido_em is null and f.caminho = r.c);

  return v_id;
end
$$;
revoke all on function public.cadastro_salvar(jsonb) from public, anon;
grant execute on function public.cadastro_salvar(jsonb) to authenticated, service_role;

-- Exclui (marca excluido_em no produto, nas variações e nas fotos). Gestor sempre; quem cadastrou, enquanto rascunho ou
-- aguardando foto. Produto que já está na Olist não se exclui por aqui, nem o gestor.
create or replace function public.cadastro_excluir(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_eu uuid := public.membro_atual();
  v_p  public.cadastro_produtos%rowtype;
begin
  if v_eu is null and not public.sou_sistema() then
    raise exception 'Só a equipe pode excluir produtos.';
  end if;
  select * into v_p from public.cadastro_produtos where id = p_id and excluido_em is null for update;
  if not found then raise exception 'Produto não encontrado.'; end if;
  if v_p.situacao = 'na_olist' or v_p.olist_id is not null then
    raise exception 'Este produto já está na Olist e não pode ser excluído por aqui. Exclua primeiro na Olist.';
  end if;
  if not public.sou_gestor() and not (v_p.criado_por is not null and v_p.criado_por = v_eu and v_p.situacao in ('rascunho','aguardando_foto')) then
    raise exception 'Só quem cadastrou o produto pode excluir, e só enquanto ele não tem foto pronta. Peça ao gestor.';
  end if;
  update public.cadastro_produtos set excluido_em = now(), atualizado_em = now() where id = p_id;
  update public.cadastro_variacoes set excluido_em = now() where produto_id = p_id and excluido_em is null;
  update public.cadastro_fotos set excluido_em = now() where produto_id = p_id and excluido_em is null;
end
$$;
revoke all on function public.cadastro_excluir(uuid) from public, anon;
grant execute on function public.cadastro_excluir(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Storage: bucket privado das fotos de referência (as de IA ficam em outro lugar). Só a equipe envia e lê; nada de
-- atualizar nem apagar (como o bucket "fotos", mas sem leitura pública). Até 20 MB por arquivo, só imagem.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('referencias', 'referencias', false, 20971520, array['image/*'])
on conflict (id) do update
  set public = false, file_size_limit = 20971520, allowed_mime_types = array['image/*'];

create policy referencias_equipe_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'referencias' and (select public.membro_atual()) is not null);
create policy referencias_equipe_le on storage.objects for select to authenticated
  using (bucket_id = 'referencias' and (select public.membro_atual()) is not null);
