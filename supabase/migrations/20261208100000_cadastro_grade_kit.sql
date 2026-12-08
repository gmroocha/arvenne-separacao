-- Cadastro de produtos: grade de tamanhos por tipo de peça e conjunto com corrente como kit (decisões de 07/12/2026).
--
--  * Cada produto passa a guardar COMO a grade varia (`nome_grade`: Tamanho, Espessura, CORRENTE ou Criança), o nome que a
--    Olist usa para a variação (CORRENTE no conjunto, Espessura na pulseira...). Vem da tela; sem ele o banco deduz pela categoria.
--  * Conjunto com corrente é KIT, como os 23 conjuntos que já estão na Olist: pai -> "Sem Corrente" (variação simples) ->
--    "V12 40CM"/"V12 45CM" (kit de "Sem Corrente" + a corrente V12). A tabela `cadastro_correntes_kit` guarda essas correntes
--    (código, id e preços na Olist). O preço do kit é a soma e é calculado AQUI (view), a tela só mostra.
--  * Código das variações do conjunto: "Sem Corrente" -> -S, "V12 40CM" -> -40, "V12 45CM" -> -45 (padrão da Olist: TS2659-S/-40/-45).
--  * Nada de DELETE; RLS com (select fn()); GRANT explícito. Não edita a migration 20261208090000 (já aplicada).

-- ---------------------------------------------------------------------------
-- Como a grade varia
-- ---------------------------------------------------------------------------
alter table public.cadastro_produtos
  add column nome_grade text not null default 'Tamanho'
  check (nome_grade in ('Tamanho', 'Espessura', 'CORRENTE', 'Criança'));
update public.cadastro_produtos set nome_grade = 'CORRENTE' where categoria = 'CONJUNTO';
update public.cadastro_produtos set nome_grade = 'Espessura' where categoria = 'PULSEIRA';

-- ---------------------------------------------------------------------------
-- Correntes que formam o kit do conjunto
-- ---------------------------------------------------------------------------
create table public.cadastro_correntes_kit (
  id          uuid primary key default gen_random_uuid(),
  tamanho     text not null check (btrim(tamanho) <> ''),     -- o texto da variação: 'V12 40CM'
  codigo      text not null check (btrim(codigo) <> ''),      -- código da corrente na Olist
  olist_id    text not null check (btrim(olist_id) <> ''),    -- id da corrente na Olist
  preco_venda numeric(10,2) not null check (preco_venda > 0),
  preco_custo numeric(10,2) not null check (preco_custo > 0),
  ativo       boolean not null default true
);
create unique index cadastro_correntes_kit_tamanho on public.cadastro_correntes_kit (lower(btrim(tamanho)));
create unique index cadastro_correntes_kit_codigo on public.cadastro_correntes_kit (lower(btrim(codigo)));
create unique index cadastro_correntes_kit_olist on public.cadastro_correntes_kit (olist_id) where olist_id is not null;

insert into public.cadastro_correntes_kit (tamanho, codigo, olist_id, preco_venda, preco_custo) values
  ('V12 40CM', 'COR-V12-40cm', '352363335', 36.90, 23.06),
  ('V12 45CM', 'COR-V12-45cm', '352363338', 37.75, 23.59);

alter table public.cadastro_correntes_kit enable row level security;
create policy equipe_le on public.cadastro_correntes_kit for select to authenticated
  using ((select public.membro_atual()) is not null or (select public.sou_sistema()));
create policy gestor_cria on public.cadastro_correntes_kit for insert to authenticated with check ((select public.sou_gestor()));
create policy gestor_edita on public.cadastro_correntes_kit for update to authenticated
  using ((select public.sou_gestor())) with check ((select public.sou_gestor()));
revoke all on public.cadastro_correntes_kit from public, anon, authenticated;
grant select, insert, update on public.cadastro_correntes_kit to authenticated, service_role;
-- Sem DELETE: corrente que sai de linha fica com ativo = false.

-- Só `cadastro_salvar` preenche: a variação do conjunto que é uma corrente do kit.
alter table public.cadastro_variacoes add column corrente_kit_id uuid references public.cadastro_correntes_kit(id);
create index cadastro_variacoes_corrente_kit on public.cadastro_variacoes (corrente_kit_id);  -- toda chave estrangeira tem índice (V48)

-- ---------------------------------------------------------------------------
-- Código da variação com a categoria (conjunto tem os sufixos -S/-40/-45); nos outros tipos chama cadastro_codigo_filho, que não muda.
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_codigo_variacao(codigo_pai text, codigo_cor text, tamanho text, categoria text)
returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  t text := upper(btrim(coalesce(tamanho, '')));
  base text := case when btrim(coalesce(codigo_cor, '')) <> '' then upper(btrim(codigo_cor)) else upper(btrim(coalesce(codigo_pai, ''))) end;
  n text;
begin
  if upper(btrim(coalesce(categoria, ''))) = 'CONJUNTO' then
    t := regexp_replace(t, '\s+', ' ', 'g');
    if t = 'SEM CORRENTE' then return base || '-S'; end if;
    n := (regexp_match(t, '^V[0-9]+ ([0-9]+) ?CM$'))[1];      -- V12 40CM -> 40
    if n is not null then return base || '-' || n; end if;
  end if;
  return public.cadastro_codigo_filho(codigo_pai, codigo_cor, tamanho);
end
$$;
revoke all on function public.cadastro_codigo_variacao(text, text, text, text) from public, anon;
grant execute on function public.cadastro_codigo_variacao(text, text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Views: o preço do kit é a soma (sem corrente da mesma cor + corrente), calculado aqui.
-- ---------------------------------------------------------------------------
create or replace view public.v_cadastro_variacoes with (security_invoker = true) as
select v.id, v.produto_id, v.codigo, v.cor, v.codigo_cor, v.tamanho, v.ordem,
       case when c.id is null then coalesce(v.preco_venda_proprio, pr.venda)
            else coalesce(v.preco_venda_proprio, coalesce(sc.preco, pr.venda) + c.preco_venda) end as preco_venda,
       case when c.id is null then pr.custo else pr.custo + c.preco_custo end as preco_custo,
       v.preco_venda_proprio is not null as preco_proprio,
       c.id is not null as kit,
       c.codigo as corrente_codigo
  from public.cadastro_variacoes v
  join public.cadastro_produtos p on p.id = v.produto_id and p.excluido_em is null
 cross join lateral public.cadastro_preco(p.multiplicador) pr
  left join public.cadastro_correntes_kit c on c.id = v.corrente_kit_id
  left join lateral (
        select coalesce(s.preco_venda_proprio, pr.venda) as preco
          from public.cadastro_variacoes s
         where c.id is not null and s.produto_id = v.produto_id and s.excluido_em is null
           and s.corrente_kit_id is null and lower(btrim(coalesce(s.tamanho, ''))) = 'sem corrente'
           and s.codigo_cor is not distinct from v.codigo_cor
         limit 1) sc on true
 where v.excluido_em is null;

create or replace view public.v_cadastro_produtos with (security_invoker = true) as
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
       pr.custo as preco_custo,
       p.nome_grade
  from public.cadastro_produtos p
  left join public.equipe e on e.id = p.criado_por
 cross join lateral public.cadastro_preco(p.multiplicador) pr
 where p.excluido_em is null;

revoke all on public.v_cadastro_variacoes, public.v_cadastro_produtos from public, anon, authenticated;
grant select on public.v_cadastro_variacoes, public.v_cadastro_produtos to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- cadastro_salvar: igual à de 20261208090000, mais nome_grade, o kit do conjunto e o código com a categoria.
-- ---------------------------------------------------------------------------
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
  v_grade     text;
  v_kid       uuid;
  v_kits      text[] := '{}';   -- cores (código da cor) que têm kit
  v_sems      text[] := '{}';   -- cores que têm "Sem Corrente"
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

  -- Como a grade varia (nome que a Olist usa); sem ele, deduz pela categoria.
  v_grade := nullif(btrim(coalesce(dados ->> 'nome_grade', '')), '');
  if v_grade is null then
    v_grade := case v_cat when 'CONJUNTO' then 'CORRENTE' when 'PULSEIRA' then 'Espessura' else 'Tamanho' end;
  elsif v_grade not in ('Tamanho', 'Espessura', 'CORRENTE', 'Criança') then
    raise exception 'Escolha como a peça varia (tamanho, espessura, corrente ou criança).';
  end if;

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
    v_cod := public.cadastro_codigo_variacao(v_codigo, e.v ->> 'codigo_cor', e.v ->> 'tamanho', v_cat);
    if v_cat = 'CONJUNTO' then
      v_txt := upper(btrim(coalesce(e.v ->> 'codigo_cor', '')));
      if lower(btrim(coalesce(e.v ->> 'tamanho', ''))) = 'sem corrente' then
        v_sems := v_sems || v_txt;
      elsif exists (select 1 from public.cadastro_correntes_kit k where k.ativo and lower(btrim(k.tamanho)) = lower(btrim(coalesce(e.v ->> 'tamanho', '')))) then
        v_kits := v_kits || v_txt;
      elsif exists (select 1 from public.cadastro_correntes_kit k where not k.ativo and lower(btrim(k.tamanho)) = lower(btrim(coalesce(e.v ->> 'tamanho', '')))) then
        -- Corrente fora de linha: recusa em vez de virar variação comum (o preço mudaria sem aviso).
        raise exception 'A corrente % está desativada. Tire essa variação ou peça ao gestor para reativar a corrente.', btrim(e.v ->> 'tamanho');
      end if;
    end if;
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

  -- Conjunto: quem vende com corrente (kit) também precisa da variação "Sem Corrente" da mesma cor (o kit é ela + a corrente).
  if exists (select 1 from unnest(v_kits) k where not (k = any (v_sems))) then
    raise exception 'Para vender com corrente, marque também “Sem corrente”.';
  end if;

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
       set codigo = v_codigo, nome = v_nome, categoria = v_cat, nome_grade = v_grade, multiplicador = v_mult, observacao = v_obs,
           situacao = v_sit, atualizado_em = now()
     where id = v_id;
  else
    insert into public.cadastro_produtos (id, codigo, nome, categoria, nome_grade, multiplicador, observacao, situacao, criado_por)
    values (v_id, v_codigo, v_nome, v_cat, v_grade, v_mult, v_obs, v_sit, v_eu);
  end if;

  -- Variações: as que sumiram ficam excluídas; as que continuam (mesmo código) mantêm o id; as novas entram na ordem da tela.
  update public.cadastro_variacoes set excluido_em = now()
   where produto_id = v_id and excluido_em is null and not (upper(codigo) = any (v_vistos));
  for e in select value as v, ordinality as n from jsonb_array_elements(v_vars) with ordinality loop
    v_txt := nullif(btrim(coalesce(e.v ->> 'preco_venda_proprio', '')), '');
    v_preco := case when v_txt is null then null else v_txt::numeric end;
    v_cod := public.cadastro_codigo_variacao(v_codigo, e.v ->> 'codigo_cor', e.v ->> 'tamanho', v_cat);
    v_kid := null;
    if v_cat = 'CONJUNTO' then
      select k.id into v_kid from public.cadastro_correntes_kit k
       where k.ativo and lower(btrim(k.tamanho)) = lower(btrim(coalesce(e.v ->> 'tamanho', '')));
    end if;
    select x.id into v_vid from public.cadastro_variacoes x where x.produto_id = v_id and x.excluido_em is null and upper(x.codigo) = v_cod;
    if found then
      update public.cadastro_variacoes
         set cor = nullif(btrim(coalesce(e.v ->> 'cor', '')), ''), codigo_cor = nullif(upper(btrim(coalesce(e.v ->> 'codigo_cor', ''))), ''),
             tamanho = nullif(btrim(coalesce(e.v ->> 'tamanho', '')), ''), preco_venda_proprio = v_preco, ordem = (e.n - 1)::int,
             corrente_kit_id = v_kid
       where id = v_vid;
    else
      insert into public.cadastro_variacoes (produto_id, cor, codigo_cor, tamanho, codigo, preco_venda_proprio, ordem, corrente_kit_id)
      values (v_id, nullif(btrim(coalesce(e.v ->> 'cor', '')), ''), nullif(upper(btrim(coalesce(e.v ->> 'codigo_cor', ''))), ''),
              nullif(btrim(coalesce(e.v ->> 'tamanho', '')), ''), v_cod, v_preco, (e.n - 1)::int, v_kid);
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
