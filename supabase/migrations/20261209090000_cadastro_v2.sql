-- Cadastro v2 (09/12/2026): variação muda o MULTIPLICADOR (não o preço), cor ou pedra, nome da variação livre, detalhes técnicos,
-- tabela de siglas de cor e prévia dos códigos calculada pelo banco. Decisões do Gustavo de 08/12/2026.
--
--  * `cadastro_cores`: cores e pedras com a sigla de 2 letras (AZ, VM...). A sugestão de código da cor é pai + "-" + sigla
--    (AN3543-VM; com tamanho, AN3543-VM-14). A moça pode trocar o código na tela; o banco só sugere.
--  * `cadastro_produtos.grade_cor` (Cor ou Pedra), `nome_grade` livre (até 30 caracteres) e `detalhes` (medidas, pedra, peso...).
--  * `cadastro_variacoes.multiplicador_proprio`: a variação pode ter o multiplicador dela. A view calcula venda e custo com ele;
--    `preco_venda_proprio` (legado) continua valendo por cima, se existir.
--  * `cadastro_previa(dados)`: devolve as siglas sugeridas e o código de cada variação, sem gravar nada; a tela chama com
--    debounce. Usa a mesma função de código que `cadastro_salvar`.
--  * Nada de DELETE; RLS com (select fn()); GRANT explícito. Não edita as migrations 20261208090000 e 20261208100000 (aplicadas).

-- ---------------------------------------------------------------------------
-- Texto sem acento e em minúsculas (busca de cor pelo nome)
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_sem_acento(t text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select lower(translate(btrim(coalesce(t, '')),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ',
    'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'))
$$;
revoke all on function public.cadastro_sem_acento(text) from public, anon;
grant execute on function public.cadastro_sem_acento(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Cores e pedras (com a sigla de 2 letras)
-- ---------------------------------------------------------------------------
create table public.cadastro_cores (
  id    uuid primary key default gen_random_uuid(),
  nome  text not null check (btrim(nome) <> ''),
  sigla text not null check (sigla ~ '^[A-Z]{2}$'),
  pedra boolean not null default false,
  ordem int not null default 0,
  ativo boolean not null default true
);
create unique index cadastro_cores_nome on public.cadastro_cores (public.cadastro_sem_acento(nome));
create unique index cadastro_cores_sigla on public.cadastro_cores (sigla);

insert into public.cadastro_cores (nome, sigla, pedra, ordem) values
  ('Zircônia', 'ZC', true, 1), ('Moissanite', 'MS', true, 2), ('Cristal', 'CR', true, 3), ('Madrepérola', 'MP', true, 4),
  ('Abalone', 'AB', true, 5), ('Ônix', 'ON', true, 6), ('Pérola', 'PE', true, 7), ('Turquesa', 'TQ', true, 8),
  ('Esmeralda', 'ES', true, 9), ('Safira', 'SF', true, 10), ('Rubi', 'RU', true, 11), ('Ametista', 'AT', true, 12),
  ('Citrino', 'CT', true, 13), ('Malaquita', 'ML', true, 14), ('Quartzo rosa', 'QR', true, 15), ('Pedra natural', 'PN', true, 16),
  ('Prata', 'PR', false, 1), ('Azul', 'AZ', false, 2), ('Rosa', 'RS', false, 3), ('Rosa bebê', 'RB', false, 4),
  ('Verde', 'VD', false, 5), ('Verde claro', 'VC', false, 6), ('Vermelho', 'VM', false, 7), ('Amarelo', 'AM', false, 8),
  ('Lilás', 'LL', false, 9), ('Preto', 'PT', false, 10), ('Branco', 'BR', false, 11), ('Champanhe', 'CH', false, 12),
  ('Colorido', 'CL', false, 13), ('Boreal', 'BO', false, 14), ('Tiffany', 'TF', false, 15);

alter table public.cadastro_cores enable row level security;
create policy equipe_le on public.cadastro_cores for select to authenticated
  using ((select public.membro_atual()) is not null or (select public.sou_sistema()));
create policy gestor_cria on public.cadastro_cores for insert to authenticated with check ((select public.sou_gestor()));
create policy gestor_edita on public.cadastro_cores for update to authenticated
  using ((select public.sou_gestor())) with check ((select public.sou_gestor()));
revoke all on public.cadastro_cores from public, anon, authenticated;
grant select, insert, update on public.cadastro_cores to authenticated, service_role;
-- Sem DELETE: cor que sai de uso fica com ativo = false.

-- ---------------------------------------------------------------------------
-- Produto: cor ou pedra, nome da variação livre, detalhes técnicos. Variação: multiplicador próprio.
-- ---------------------------------------------------------------------------
alter table public.cadastro_produtos
  add column grade_cor text not null default 'Cor' check (grade_cor in ('Cor', 'Pedra')),
  add column detalhes jsonb not null default '{}'::jsonb check (jsonb_typeof(detalhes) = 'object');
alter table public.cadastro_produtos drop constraint cadastro_produtos_nome_grade_check;
alter table public.cadastro_produtos
  add constraint cadastro_produtos_nome_grade_check check (btrim(nome_grade) <> '' and char_length(nome_grade) <= 30);

alter table public.cadastro_variacoes
  add column multiplicador_proprio numeric(10,2) check (multiplicador_proprio > 0);

-- ---------------------------------------------------------------------------
-- Views: venda e custo partem do multiplicador efetivo (o da variação, se tiver; senão o do produto).
-- Colunas novas no FIM (create or replace view não deixa reordenar).
-- ---------------------------------------------------------------------------
create or replace view public.v_cadastro_variacoes with (security_invoker = true) as
select v.id, v.produto_id, v.codigo, v.cor, v.codigo_cor, v.tamanho, v.ordem,
       case when c.id is null then coalesce(v.preco_venda_proprio, pr.venda)
            else coalesce(v.preco_venda_proprio, coalesce(sc.venda, pr.venda) + c.preco_venda) end as preco_venda,
       case when c.id is null then pr.custo else coalesce(sc.custo, pr.custo) + c.preco_custo end as preco_custo,
       v.preco_venda_proprio is not null as preco_proprio,
       c.id is not null as kit,
       c.codigo as corrente_codigo,
       coalesce(v.multiplicador_proprio, p.multiplicador) as multiplicador,
       v.multiplicador_proprio
  from public.cadastro_variacoes v
  join public.cadastro_produtos p on p.id = v.produto_id and p.excluido_em is null
 cross join lateral public.cadastro_preco(coalesce(v.multiplicador_proprio, p.multiplicador)) pr
  left join public.cadastro_correntes_kit c on c.id = v.corrente_kit_id
  left join lateral (
        select coalesce(s.preco_venda_proprio, spr.venda) as venda, spr.custo as custo
          from public.cadastro_variacoes s
         cross join lateral public.cadastro_preco(coalesce(s.multiplicador_proprio, p.multiplicador)) spr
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
       p.nome_grade,
       p.grade_cor,
       p.detalhes
  from public.cadastro_produtos p
  left join public.equipe e on e.id = p.criado_por
 cross join lateral public.cadastro_preco(p.multiplicador) pr
 where p.excluido_em is null;

revoke all on public.v_cadastro_variacoes, public.v_cadastro_produtos from public, anon, authenticated;
grant select on public.v_cadastro_variacoes, public.v_cadastro_produtos to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Detalhes técnicos: confere e devolve o objeto limpo (só as chaves permitidas, vazios saem, números normalizados).
--   números (> 0, até 2 casas): peso_g, tamanho_pedra_mm, largura_aro_mm, altura_mm, largura_mm, comprimento_cm, extensor_cm,
--     espessura_mm, passante_mm, pingente_altura_mm, pingente_largura_mm, brinco_altura_mm, brinco_largura_mm
--   textos (até 60 caracteres): pedra, fecho, modelo        verdadeiro/falso: ajustavel
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_detalhes_limpar(d jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  numeros text[] := array['peso_g','tamanho_pedra_mm','largura_aro_mm','altura_mm','largura_mm','comprimento_cm','extensor_cm',
                          'espessura_mm','passante_mm','pingente_altura_mm','pingente_largura_mm','brinco_altura_mm','brinco_largura_mm'];
  textos text[] := array['pedra','fecho','modelo'];
  saida jsonb := '{}'::jsonb;
  e record;
  t text;
begin
  if d is null or d = 'null'::jsonb then return '{}'::jsonb; end if;
  if jsonb_typeof(d) <> 'object' then raise exception 'Os detalhes técnicos precisam ser um objeto.'; end if;
  for e in select key as k, value as v from jsonb_each(d) loop
    if e.v = 'null'::jsonb then continue; end if;
    if e.k = any (numeros) then
      if jsonb_typeof(e.v) not in ('number', 'string') then raise exception 'O detalhe "%" precisa ser um número maior que zero.', e.k; end if;
      t := replace(btrim(e.v #>> '{}'), ',', '.');
      if t = '' then continue; end if;
      if t !~ '^[0-9]{1,6}(\.[0-9]{1,2})?$' or t::numeric <= 0 then
        raise exception 'O detalhe "%" precisa ser um número maior que zero, com até 2 casas decimais.', e.k;
      end if;
      saida := saida || jsonb_build_object(e.k, t::numeric);
    elsif e.k = any (textos) then
      if jsonb_typeof(e.v) <> 'string' then raise exception 'O detalhe "%" precisa ser um texto.', e.k; end if;
      t := btrim(e.v #>> '{}');
      if t = '' then continue; end if;
      if char_length(t) > 60 then raise exception 'O detalhe "%" aceita no máximo 60 caracteres.', e.k; end if;
      saida := saida || jsonb_build_object(e.k, t);
    elsif e.k = 'ajustavel' then
      if jsonb_typeof(e.v) <> 'boolean' then raise exception 'O detalhe "ajustavel" precisa ser verdadeiro ou falso.'; end if;
      saida := saida || jsonb_build_object(e.k, e.v);
    else
      raise exception 'Detalhe técnico desconhecido: %.', e.k;
    end if;
  end loop;
  return saida;
end
$$;
revoke all on function public.cadastro_detalhes_limpar(jsonb) from public, anon;
grant execute on function public.cadastro_detalhes_limpar(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Prévia dos códigos (não grava nada). dados: { codigo, categoria, variacoes: [ { cor, codigo_cor, tamanho } ] }
-- Devolve { cores: [ { cor, codigo_sugerido } ], variacoes: [ { chave, codigo } ] }.
--   * codigo_sugerido = código do pai + "-" + sigla da cor (sem diferenciar maiúsculas/acentos no nome); cor fora da lista ou
--     sem código do pai: null.
--   * chave = cor|codigo_cor|tamanho em minúsculas, sem espaço nas pontas (a mesma de chaveVariacao em src/lib/cadastro.ts).
--   * codigo = cadastro_codigo_variacao, a mesma regra de cadastro_salvar. Se a variação tem cor mas o código da cor veio vazio,
--     a prévia usa o sugerido (a tela manda esse sugerido ao salvar; cadastro_salvar recusa cor sem código); sem sugestão (cor
--     fora da lista) ou sem código do pai e da cor, fica null.
-- Security invoker: vale a RLS de quem chama (a equipe lê cadastro_cores).
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_previa(dados jsonb) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_pai   text;
  v_cat   text;
  v_vars  jsonb;
  v_cores jsonb;
  v_lista jsonb;
begin
  if (select public.membro_atual()) is null and not public.sou_sistema() then
    raise exception 'Só a equipe pode cadastrar produtos.';
  end if;
  if jsonb_typeof(dados) is distinct from 'object' then
    return jsonb_build_object('cores', '[]'::jsonb, 'variacoes', '[]'::jsonb);
  end if;
  v_pai := upper(btrim(coalesce(dados ->> 'codigo', '')));
  v_cat := upper(btrim(coalesce(dados ->> 'categoria', '')));
  v_vars := case when jsonb_typeof(dados -> 'variacoes') = 'array' then dados -> 'variacoes' else '[]'::jsonb end;

  with ent as (
    select e.n,
           btrim(coalesce(e.v ->> 'cor', '')) as cor,
           btrim(coalesce(e.v ->> 'codigo_cor', '')) as codigo_cor,
           btrim(coalesce(e.v ->> 'tamanho', '')) as tamanho
      from jsonb_array_elements(v_vars) with ordinality as e(v, n)
     where jsonb_typeof(e.v) = 'object'
  ),
  cores as (                                   -- uma linha por cor (sem diferenciar maiúsculas/acentos), na ordem da tela
    select distinct on (public.cadastro_sem_acento(ent.cor)) ent.n, ent.cor,
           case when v_pai <> '' then (select v_pai || '-' || c.sigla from public.cadastro_cores c
                                        where c.ativo and public.cadastro_sem_acento(c.nome) = public.cadastro_sem_acento(ent.cor) limit 1) end as sugestao
      from ent where ent.cor <> ''
     order by public.cadastro_sem_acento(ent.cor), ent.n
  ),
  linhas as (
    select ent.n,
           lower(ent.cor) || '|' || lower(ent.codigo_cor) || '|' || lower(ent.tamanho) as chave,
           case when ent.codigo_cor = '' and ent.cor <> '' and co.sugestao is null then null
                when ent.codigo_cor = '' and ent.cor = '' and v_pai = '' then null
                else public.cadastro_codigo_variacao(v_pai, coalesce(nullif(ent.codigo_cor, ''), co.sugestao), ent.tamanho, v_cat) end as codigo
      from ent left join cores co on public.cadastro_sem_acento(co.cor) = public.cadastro_sem_acento(ent.cor)
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('cor', cor, 'codigo_sugerido', sugestao) order by n), '[]'::jsonb) from cores),
         (select coalesce(jsonb_agg(jsonb_build_object('chave', chave, 'codigo', codigo) order by n), '[]'::jsonb) from linhas)
    into v_cores, v_lista;
  return jsonb_build_object('cores', v_cores, 'variacoes', v_lista);
end
$$;
revoke all on function public.cadastro_previa(jsonb) from public, anon;
grant execute on function public.cadastro_previa(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- cadastro_salvar: igual à de 20261208100000, mais grade_cor, nome_grade livre, detalhes e multiplicador_proprio por variação.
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
  v_gcor      text;
  v_det       jsonb;
  v_mp        numeric;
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
  elsif char_length(v_grade) > 30 then
    raise exception 'O nome da variação aceita no máximo 30 caracteres.';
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

  -- Cor ou pedra, e detalhes técnicos: sem o campo, produto novo fica com 'Cor' e {}; editar mantém o que já estava.
  v_gcor := nullif(btrim(coalesce(dados ->> 'grade_cor', '')), '');
  if v_gcor is null then
    v_gcor := case when v_existe then v_p.grade_cor else 'Cor' end;
  elsif v_gcor not in ('Cor', 'Pedra') then
    raise exception 'Escolha se a peça varia por cor ou por pedra.';
  end if;
  if dados ? 'detalhes' then
    v_det := public.cadastro_detalhes_limpar(dados -> 'detalhes');
  else
    v_det := case when v_existe then v_p.detalhes else '{}'::jsonb end;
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
    v_txt := nullif(btrim(coalesce(e.v ->> 'multiplicador_proprio', '')), '');
    if v_txt is not null then
      if v_txt !~ '^[0-9]{1,8}(\.[0-9]+)?$' or v_txt::numeric <= 0 then
        raise exception 'O multiplicador da variação % precisa ser um número maior que zero.', e.n;
      end if;
      if v_txt::numeric <> round(v_txt::numeric, 2) then
        raise exception 'O multiplicador da variação % aceita no máximo 2 casas decimais.', e.n;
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
       set codigo = v_codigo, nome = v_nome, categoria = v_cat, nome_grade = v_grade, grade_cor = v_gcor, detalhes = v_det, multiplicador = v_mult, observacao = v_obs,
           situacao = v_sit, atualizado_em = now()
     where id = v_id;
  else
    insert into public.cadastro_produtos (id, codigo, nome, categoria, nome_grade, grade_cor, detalhes, multiplicador, observacao, situacao, criado_por)
    values (v_id, v_codigo, v_nome, v_cat, v_grade, v_gcor, v_det, v_mult, v_obs, v_sit, v_eu);
  end if;

  -- Variações: as que sumiram ficam excluídas; as que continuam (mesmo código) mantêm o id; as novas entram na ordem da tela.
  update public.cadastro_variacoes set excluido_em = now()
   where produto_id = v_id and excluido_em is null and not (upper(codigo) = any (v_vistos));
  for e in select value as v, ordinality as n from jsonb_array_elements(v_vars) with ordinality loop
    v_txt := nullif(btrim(coalesce(e.v ->> 'preco_venda_proprio', '')), '');
    v_preco := case when v_txt is null then null else v_txt::numeric end;
    v_txt := nullif(btrim(coalesce(e.v ->> 'multiplicador_proprio', '')), '');
    v_mp := case when v_txt is null then null else v_txt::numeric end;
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
             tamanho = nullif(btrim(coalesce(e.v ->> 'tamanho', '')), ''), preco_venda_proprio = case when e.v ? 'preco_venda_proprio' then v_preco else preco_venda_proprio end, multiplicador_proprio = v_mp, ordem = (e.n - 1)::int,
             corrente_kit_id = v_kid
       where id = v_vid;
    else
      insert into public.cadastro_variacoes (produto_id, cor, codigo_cor, tamanho, codigo, preco_venda_proprio, multiplicador_proprio, ordem, corrente_kit_id)
      values (v_id, nullif(btrim(coalesce(e.v ->> 'cor', '')), ''), nullif(upper(btrim(coalesce(e.v ->> 'codigo_cor', ''))), ''),
              nullif(btrim(coalesce(e.v ->> 'tamanho', '')), ''), v_cod, v_preco, v_mp, (e.n - 1)::int, v_kid);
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
