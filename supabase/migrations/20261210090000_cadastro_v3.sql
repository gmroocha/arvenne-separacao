-- Cadastro v3 (10/12/2026): variações em até 4 grupos, cores e pedras "elegantes", personalizadas salvas, localização,
-- piercing e detalhes novos. Decisões do Gustavo de 08/12/2026 (plano "Cadastro v3"). Produção tem 0 produtos cadastrados.
--
--  * `cadastro_variacoes.atributos` = lista ordenada [{grupo, valor, codigo}] (Cor, Pedra, Tamanho, Comprimento, Espessura, Criança
--    ou o nome livre de uma personalizada; no máximo 4 grupos, cada nome uma vez). O código final da variação é
--    código do pai + "-" + os códigos dos atributos, na ordem Pedra, Cor, personalizadas e medidas (Tamanho, Comprimento,
--    Espessura, Criança; cada família na ordem enviada): AN335-SF-RD-14 = Safira + Redondo + N°14. As colunas antigas (cor,
--    codigo_cor, tamanho) continuam preenchidas (views e kit do conjunto dependem delas).
--  * O formato antigo de entrada (cor/codigo_cor/tamanho, sem `atributos`) continua aceito em cadastro_salvar e cadastro_previa:
--    o código sai da regra antiga (cadastro_codigo_variacao) e o banco guarda os atributos equivalentes.
--  * `cadastro_cores` ganha `grupo` (grupo das pedras), siglas de 2 ou 3 letras, índices únicos só entre as ativas e a lista nova
--    de cores e pedras. As que saem da lista ficam `ativo = false` (nada é apagado).
--  * Cor ou pedra nova escrita na tela entra na lista quando o produto é salvo (cadastro_salvar, qualquer pessoa da equipe).
--  * Personalizadas salvas: `cadastro_grupos_personalizados` e `cadastro_valores_personalizados` (código único por grupo). A equipe
--    lê; só cadastro_salvar escreve.
--  * `cadastro_produtos.localizacao` (A1 a O12, opcional) e categoria PIERCING.
--  * Nada de DELETE; RLS com (select fn()); GRANT explícito. Não edita migrations já aplicadas.

-- ---------------------------------------------------------------------------
-- Funções puras de código (extraídas de cadastro_codigo_filho, que passa a chamá-las)
-- ---------------------------------------------------------------------------
-- Código de uma medida: 'N°14' / 'Nº14' / 'n 14' -> '14'; PEQUENO/MEDIO/MÉDIO/GRANDE -> P/M/G; '12 AO 14' -> '12-14'; '0,8mm' -> '0.8MM'
-- (decimal com ponto: o piercing tem 0,8 e 1,2 mm); o resto em maiúsculo, sem acento, com os espaços virando '-'. Vazio devolve ''.
create or replace function public.cadastro_codigo_medida(tamanho text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  t text := upper(btrim(coalesce(tamanho, '')));
begin
  if t = '' then return ''; end if;
  t := translate(t, 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN');
  t := regexp_replace(t, '\s+', ' ', 'g');
  t := regexp_replace(t, '\mN[^A-Z0-9]*(?=[0-9])', '');   -- N°14, Nº14, N 14 -> 14
  t := btrim(replace(t, ' AO ', '-'));                      -- 12 AO 14 -> 12-14
  t := regexp_replace(t, '([0-9]),([0-9])', '\1.\2', 'g');    -- 0,8MM -> 0.8MM (a vírgula não vai para o código)
  t := case t when 'PEQUENO' then 'P' when 'MEDIO' then 'M' when 'GRANDE' then 'G' else t end;
  return regexp_replace(t, '\s+', '-', 'g');
end
$$;
revoke all on function public.cadastro_codigo_medida(text) from public, anon;
grant execute on function public.cadastro_codigo_medida(text) to authenticated, service_role;

create or replace function public.cadastro_codigo_filho(codigo_pai text, codigo_cor text, tamanho text)
returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  base text := case when btrim(coalesce(codigo_cor, '')) <> '' then upper(btrim(codigo_cor)) else upper(btrim(coalesce(codigo_pai, ''))) end;
  t text := public.cadastro_codigo_medida(tamanho);
begin
  if t = '' then return base; end if;
  return base || '-' || t;
end
$$;

-- Tipo do grupo pelo nome (sem diferenciar maiúsculas nem acento): um dos seis fixos ou 'Personalizada'.
create or replace function public.cadastro_tipo_grupo(grupo text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case public.cadastro_sem_acento(grupo)
           when 'cor' then 'Cor' when 'pedra' then 'Pedra' when 'tamanho' then 'Tamanho' when 'comprimento' then 'Comprimento'
           when 'espessura' then 'Espessura' when 'crianca' then 'Criança' else 'Personalizada' end
$$;
revoke all on function public.cadastro_tipo_grupo(text) from public, anon;
grant execute on function public.cadastro_tipo_grupo(text) to authenticated, service_role;

-- Ordem do código final: Pedra, Cor, personalizadas, medidas. (Dentro de cada família vale a ordem enviada.)
create or replace function public.cadastro_ordem_grupo(tipo text) returns int
language sql immutable set search_path = public, pg_temp as $$
  select case tipo when 'Pedra' then 1 when 'Cor' then 2 when 'Personalizada' then 3 else 4 end
$$;
revoke all on function public.cadastro_ordem_grupo(text) from public, anon;
grant execute on function public.cadastro_ordem_grupo(text) to authenticated, service_role;

-- Texto da chave da prévia: minúsculas (inclusive as acentuadas, sem depender do idioma do banco) e sem espaço nas pontas.
-- A mesma conta de chaveVariacao em src/lib/cadastro.ts.
create or replace function public.cadastro_chave_texto(t text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select lower(translate(btrim(coalesce(t, '')),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'áàâãäéèêëíìîïóòôõöúùûüçñ'))
$$;
revoke all on function public.cadastro_chave_texto(text) from public, anon;
grant execute on function public.cadastro_chave_texto(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Cores e pedras: grupo, siglas de 2 ou 3 letras, únicos só entre as ativas
-- ---------------------------------------------------------------------------
alter table public.cadastro_cores add column grupo text;
alter table public.cadastro_cores drop constraint cadastro_cores_sigla_check;
alter table public.cadastro_cores add constraint cadastro_cores_sigla_check check (sigla ~ '^[A-Z]{2,3}$');
alter table public.cadastro_cores add constraint cadastro_cores_grupo_check
  check (grupo is null or (pedra and grupo in ('Pedra natural', 'Pérola', 'Zircônia', 'Moissanite', 'Vidro', 'Sintética ou reconstituída')));
drop index public.cadastro_cores_nome;
drop index public.cadastro_cores_sigla;
create unique index cadastro_cores_nome on public.cadastro_cores (public.cadastro_sem_acento(nome)) where ativo;
create unique index cadastro_cores_sigla on public.cadastro_cores (sigla) where ativo;

-- A lista nova (ordem = ordem das listas do plano). Quem sai fica inativo; quem continua (mesmo nome) é atualizado; o resto entra.
do $$
declare
  r jsonb;
  v_ordem_cor int := 0;
  v_ordem_pedra int := 0;
  nova jsonb := $lista$[
    ["Cristal","CR",false,null], ["Furta-cor","FC",false,null], ["Safira","SF",false,null], ["Água-marinha","AQ",false,null],
    ["Azul royal","AR",false,null], ["Tiffany","TF",false,null], ["Esmeralda","ES",false,null], ["Peridoto","PD",false,null],
    ["Esmeralda escura","EE",false,null], ["Rubi","RU",false,null], ["Granada","GR",false,null], ["Rosé","RS",false,null],
    ["Rosa opala","RO",false,null], ["Citrino","CT",false,null], ["Champanhe","CH",false,null], ["Lavanda","LV",false,null],
    ["Negro","NG",false,null],
    ["Ametista","AT",true,"Pedra natural"], ["Jade","JD",true,"Pedra natural"], ["Ônix","ON",true,"Pedra natural"],
    ["Madrepérola","MP",true,"Pedra natural"], ["Quartzo rosa","QR",true,"Pedra natural"], ["Lápis-lazúli","LZ",true,"Pedra natural"],
    ["Abalone","AB",true,"Pedra natural"], ["Labradorita","LB",true,"Pedra natural"], ["Pedra da lua","PL",true,"Pedra natural"],
    ["Ágata","AG",true,"Pedra natural"], ["Sodalita","SD",true,"Pedra natural"], ["Amazonita","AZ",true,"Pedra natural"],
    ["Malaquita","ML",true,"Pedra natural"], ["Jaspe","JS",true,"Pedra natural"], ["Apatita","AP",true,"Pedra natural"],
    ["Marcassita","MC",true,"Pedra natural"],
    ["Pérola natural","PE",true,"Pérola"], ["Pérola de água doce","PA",true,"Pérola"], ["Pérola barroca","PB",true,"Pérola"],
    ["Pérola shell","PS",true,"Pérola"],
    ["Zircônia","ZC",true,"Zircônia"], ["Moissanite","MS",true,"Moissanite"], ["Vidro","VI",true,"Vidro"],
    ["Opalina","OP",true,"Sintética ou reconstituída"], ["Âmbar","AM",true,"Sintética ou reconstituída"],
    ["Turquesa","TQ",true,"Sintética ou reconstituída"], ["Coral","CO",true,"Sintética ou reconstituída"]
  ]$lista$::jsonb;
begin
  update public.cadastro_cores c set ativo = false
   where c.ativo and not exists (select 1 from jsonb_array_elements(nova) n
                                  where public.cadastro_sem_acento(n ->> 0) = public.cadastro_sem_acento(c.nome));
  for r in select value from jsonb_array_elements(nova) loop
    if (r ->> 2)::boolean then v_ordem_pedra := v_ordem_pedra + 1; else v_ordem_cor := v_ordem_cor + 1; end if;
    update public.cadastro_cores
       set sigla = r ->> 1, pedra = (r ->> 2)::boolean, grupo = r ->> 3, ativo = true,
           ordem = case when (r ->> 2)::boolean then v_ordem_pedra else v_ordem_cor end
     where public.cadastro_sem_acento(nome) = public.cadastro_sem_acento(r ->> 0);
    if not found then
      insert into public.cadastro_cores (nome, sigla, pedra, grupo, ordem)
      values (r ->> 0, r ->> 1, (r ->> 2)::boolean, r ->> 3, case when (r ->> 2)::boolean then v_ordem_pedra else v_ordem_cor end);
    end if;
  end loop;
end
$$;

-- Sigla sugerida para um nome novo: as primeiras letras que estejam livres (2 letras; depois 3). `usadas` são siglas que a tela
-- já reservou para outros nomes novos da mesma peça. Sem sigla possível (menos de 2 letras), null.
create or replace function public.cadastro_sigla_sugerida(nome text, usadas text[] default '{}') returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare
  l text := left(regexp_replace(upper(public.cadastro_sem_acento(nome)), '[^A-Z]', '', 'g'), 12);
  n int := length(l);
  v_ocupadas text[];
  i int; j int; k int; c text;
begin
  if n < 2 then return null; end if;
  select coalesce(array_agg(sigla), '{}') || coalesce(usadas, '{}') into v_ocupadas from public.cadastro_cores where ativo;
  for i in 1..n - 1 loop
    for j in i + 1..n loop
      c := substr(l, i, 1) || substr(l, j, 1);
      if not (c = any (v_ocupadas)) then return c; end if;
    end loop;
  end loop;
  for i in 1..n - 2 loop
    for j in i + 1..n - 1 loop
      for k in j + 1..n loop
        c := substr(l, i, 1) || substr(l, j, 1) || substr(l, k, 1);
        if not (c = any (v_ocupadas)) then return c; end if;
      end loop;
    end loop;
  end loop;
  return null;
end
$$;
revoke all on function public.cadastro_sigla_sugerida(text, text[]) from public, anon;
grant execute on function public.cadastro_sigla_sugerida(text, text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Personalizadas salvas (para reusar em outros produtos)
-- ---------------------------------------------------------------------------
create table public.cadastro_grupos_personalizados (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (btrim(nome) <> '' and char_length(nome) <= 30),
  criado_em  timestamptz not null default now(),
  criado_por uuid references public.equipe(id) default public.membro_atual()
);
create unique index cadastro_grupos_personalizados_nome on public.cadastro_grupos_personalizados (public.cadastro_sem_acento(nome));
create index cadastro_grupos_personalizados_criado_por on public.cadastro_grupos_personalizados (criado_por);

create table public.cadastro_valores_personalizados (
  id        uuid primary key default gen_random_uuid(),
  grupo_id  uuid not null references public.cadastro_grupos_personalizados(id),
  valor     text not null check (btrim(valor) <> '' and char_length(valor) <= 40),
  codigo    text not null check (codigo ~ '^[A-Z0-9]{1,6}$'),
  ordem     int not null default 0,
  criado_em timestamptz not null default now()
);
create unique index cadastro_valores_personalizados_valor on public.cadastro_valores_personalizados (grupo_id, public.cadastro_sem_acento(valor));
create unique index cadastro_valores_personalizados_codigo on public.cadastro_valores_personalizados (grupo_id, codigo);

alter table public.cadastro_grupos_personalizados enable row level security;
alter table public.cadastro_valores_personalizados enable row level security;
create policy equipe_le on public.cadastro_grupos_personalizados for select to authenticated
  using ((select public.membro_atual()) is not null or (select public.sou_sistema()));
create policy equipe_le on public.cadastro_valores_personalizados for select to authenticated
  using ((select public.membro_atual()) is not null or (select public.sou_sistema()));
revoke all on public.cadastro_grupos_personalizados, public.cadastro_valores_personalizados from public, anon, authenticated;
grant select on public.cadastro_grupos_personalizados, public.cadastro_valores_personalizados to authenticated;
grant select, insert, update on public.cadastro_grupos_personalizados, public.cadastro_valores_personalizados to service_role;
-- Escrita só pela função cadastro_salvar (security definer). Sem DELETE.

-- ---------------------------------------------------------------------------
-- Produto: localização e categoria PIERCING. Variação: atributos.
-- ---------------------------------------------------------------------------
alter table public.cadastro_produtos
  add column localizacao text check (localizacao ~ '^[A-O]([1-9]|1[0-2])$');
alter table public.cadastro_produtos drop constraint cadastro_produtos_categoria_check;
alter table public.cadastro_produtos add constraint cadastro_produtos_categoria_check
  check (categoria in ('ANEL','BRINCO','COLAR','CORRENTE','PULSEIRA','PINGENTE','TORNOZELEIRA','PIERCING','CONJUNTO','OUTRO'));

alter table public.cadastro_variacoes
  add column atributos jsonb not null default '[]'::jsonb check (jsonb_typeof(atributos) = 'array');

-- ---------------------------------------------------------------------------
-- Views: colunas novas no FIM (create or replace view não deixa reordenar).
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
       v.multiplicador_proprio,
       v.atributos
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
       p.detalhes,
       p.localizacao
  from public.cadastro_produtos p
  left join public.equipe e on e.id = p.criado_por
 cross join lateral public.cadastro_preco(p.multiplicador) pr
 where p.excluido_em is null;

revoke all on public.v_cadastro_variacoes, public.v_cadastro_produtos from public, anon, authenticated;
grant select on public.v_cadastro_variacoes, public.v_cadastro_produtos to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Detalhes técnicos: confere e devolve o objeto limpo (só as chaves permitidas, vazios saem, números normalizados).
--   números (> 0, até 2 casas): peso_g, tamanho_pedra_mm, largura_aro_mm, altura_mm, largura_mm, comprimento_cm, extensor_cm,
--     espessura_mm, passante_mm, pingente_altura_mm, pingente_largura_mm, brinco_altura_mm, brinco_largura_mm,
--     espessura_haste_mm, comprimento_haste_mm, diametro_interno_mm
--   textos (até 60 caracteres): fecho, modelo, tipo_corrente        verdadeiro/falso: ajustavel
--   tipo_piercing: Argola, Labret, Nostril, Barbell ou Septo
--   pedras: lista de nomes de pedras ativas de cadastro_cores (nome desconhecido é recusado). `pedra` (texto, versão anterior) só
--   é lido: vira um item de `pedras`.
-- Agora lê cadastro_cores: deixa de ser immutable.
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_detalhes_limpar(d jsonb) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  numeros text[] := array['peso_g','tamanho_pedra_mm','largura_aro_mm','altura_mm','largura_mm','comprimento_cm','extensor_cm',
                          'espessura_mm','passante_mm','pingente_altura_mm','pingente_largura_mm','brinco_altura_mm','brinco_largura_mm',
                          'espessura_haste_mm','comprimento_haste_mm','diametro_interno_mm'];
  textos text[] := array['fecho','modelo','tipo_corrente'];
  saida jsonb := '{}'::jsonb;
  pedras text[] := '{}';
  e record;
  x record;
  t text;
  v_nome text;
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
    elsif e.k = 'tipo_piercing' then
      if jsonb_typeof(e.v) <> 'string' then raise exception 'O detalhe "tipo_piercing" precisa ser um texto.'; end if;
      t := btrim(e.v #>> '{}');
      if t = '' then continue; end if;
      v_nome := (select o from unnest(array['Argola','Labret','Nostril','Barbell','Septo']) o where lower(o) = lower(t));
      if v_nome is null then raise exception 'Tipo de piercing desconhecido: %. Use Argola, Labret, Nostril, Barbell ou Septo.', t; end if;
      saida := saida || jsonb_build_object(e.k, v_nome);
    elsif e.k = 'pedra' then
      -- Versão anterior: um texto só. Só leitura: vira uma pedra da lista.
      if jsonb_typeof(e.v) <> 'string' then raise exception 'O detalhe "pedra" precisa ser um texto.'; end if;
      t := btrim(e.v #>> '{}');
      if t = '' then continue; end if;
      if char_length(t) > 60 then raise exception 'O detalhe "pedra" aceita no máximo 60 caracteres.'; end if;
      select c.nome into v_nome from public.cadastro_cores c where c.ativo and c.pedra and public.cadastro_sem_acento(c.nome) = public.cadastro_sem_acento(t) limit 1;
      if v_nome is null then raise exception 'Pedra desconhecida: %.', t; end if;
      if not (v_nome = any (pedras)) then pedras := pedras || v_nome; end if;
    elsif e.k = 'pedras' then
      if jsonb_typeof(e.v) <> 'array' then raise exception 'O detalhe "pedras" precisa ser uma lista de pedras.'; end if;
      for x in select value as v from jsonb_array_elements(e.v) loop
        if jsonb_typeof(x.v) <> 'string' then raise exception 'O detalhe "pedras" precisa ser uma lista de nomes.'; end if;
        t := btrim(x.v #>> '{}');
        if t = '' then continue; end if;
        if char_length(t) > 60 then raise exception 'O nome da pedra aceita no máximo 60 caracteres.'; end if;
        select c.nome into v_nome from public.cadastro_cores c where c.ativo and c.pedra and public.cadastro_sem_acento(c.nome) = public.cadastro_sem_acento(t) limit 1;
        if v_nome is null then raise exception 'Pedra desconhecida: %.', t; end if;
        if not (v_nome = any (pedras)) then pedras := pedras || v_nome; end if;
      end loop;
    elsif e.k = 'ajustavel' then
      if jsonb_typeof(e.v) <> 'boolean' then raise exception 'O detalhe "ajustavel" precisa ser verdadeiro ou falso.'; end if;
      saida := saida || jsonb_build_object(e.k, e.v);
    else
      raise exception 'Detalhe técnico desconhecido: %.', e.k;
    end if;
  end loop;
  if cardinality(pedras) > 0 then saida := saida || jsonb_build_object('pedras', to_jsonb(pedras)); end if;
  return saida;
end
$$;
revoke all on function public.cadastro_detalhes_limpar(jsonb) from public, anon;
grant execute on function public.cadastro_detalhes_limpar(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Atributos de uma variação em formato antigo (cor, código da cor e tamanho): para guardar junto e exibir.
-- O código dessas variações continua saindo da regra antiga (cadastro_codigo_variacao).
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_atributos_legado(cor text, codigo_cor text, tamanho text, nome_grade text, grade_cor text)
returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(t.x order by t.o), '[]'::jsonb)
    from (select 1 as o, jsonb_build_object('grupo', coalesce(nullif(grade_cor, ''), 'Cor'), 'valor', btrim(cor),
                                            'codigo', nullif(upper(btrim(coalesce(codigo_cor, ''))), '')) as x
           where btrim(coalesce(cor, '')) <> ''
          union all
          select 2, jsonb_build_object('grupo', coalesce(nullif(btrim(nome_grade), ''), 'Tamanho'), 'valor', btrim(tamanho),
                                       'codigo', public.cadastro_codigo_medida(tamanho))
           where btrim(coalesce(tamanho, '')) <> '') t
$$;
revoke all on function public.cadastro_atributos_legado(text, text, text, text, text) from public, anon;
grant execute on function public.cadastro_atributos_legado(text, text, text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Monta UMA variação a partir dos atributos (só cadastro_salvar chama; escreve cor, pedra e personalizada novas).
-- Devolve { codigo, atributos: [{grupo, valor, codigo}] na ordem enviada, cor, codigo_cor, tamanho }.
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_variacao_montar(p_pai text, p_atributos jsonb) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  a        record;
  v_itens  jsonb := '[]'::jsonb;
  v_vistos text[] := '{}';
  v_grupo  text;
  v_valor  text;
  v_cod    text;
  v_tipo   text;
  v_gn     text;
  v_vn     text;
  v_outro  text;
  v_gp     text;
  c        public.cadastro_cores%rowtype;
  g        public.cadastro_grupos_personalizados%rowtype;
  pv       public.cadastro_valores_personalizados%rowtype;
  v_cor    jsonb;
  v_final  text;
  v_tam    text;
  v_eu     uuid := public.membro_atual();
begin
  if p_atributos is null or p_atributos = 'null'::jsonb then p_atributos := '[]'::jsonb; end if;
  if jsonb_typeof(p_atributos) <> 'array' then raise exception 'As variações da peça estão em formato inválido.'; end if;
  if jsonb_array_length(p_atributos) > 4 then raise exception 'Uma peça aceita no máximo 4 tipos de variação.'; end if;
  for a in select value as x, ordinality as pos from jsonb_array_elements(p_atributos) with ordinality loop
    if jsonb_typeof(a.x) is distinct from 'object' then raise exception 'Variação inválida.'; end if;
    v_grupo := regexp_replace(btrim(coalesce(a.x ->> 'grupo', '')), '\s+', ' ', 'g');
    v_valor := regexp_replace(btrim(coalesce(a.x ->> 'valor', '')), '\s+', ' ', 'g');
    if v_grupo = '' then raise exception 'Dê um nome à variação personalizada.'; end if;
    if char_length(v_grupo) > 30 then raise exception 'O nome da variação aceita no máximo 30 caracteres.'; end if;
    if v_valor = '' then raise exception 'Escolha ao menos um valor em "%".', v_grupo; end if;
    if char_length(v_valor) > 40 then raise exception 'O valor "%" aceita no máximo 40 caracteres.', left(v_valor, 20) || '…'; end if;
    v_tipo := public.cadastro_tipo_grupo(v_grupo);
    v_gn := public.cadastro_sem_acento(v_grupo);
    v_vn := public.cadastro_sem_acento(v_valor);
    if v_gn = any (v_vistos) then raise exception 'A variação "%" aparece mais de uma vez na peça.', v_grupo; end if;
    v_vistos := v_vistos || v_gn;
    if v_tipo <> 'Personalizada' then v_grupo := v_tipo; end if;
    v_cod := upper(btrim(coalesce(a.x ->> 'codigo', '')));
    if v_tipo in ('Cor', 'Pedra', 'Personalizada') and v_cod <> '' and v_cod !~ '^[A-Z0-9]{1,6}$' then
      raise exception 'O código "%" só aceita letras e números, de 1 a 6.', v_cod;
    end if;

    if v_tipo in ('Cor', 'Pedra') then
      select * into c from public.cadastro_cores x
       where x.ativo and x.pedra = (v_tipo = 'Pedra') and public.cadastro_sem_acento(x.nome) = v_vn limit 1;
      if found then
        v_valor := c.nome;
        v_cod := coalesce(nullif(v_cod, ''), c.sigla);
      else
        -- Cor ou pedra nova: entra na lista com a sigla que a pessoa confirmou (2 ou 3 letras).
        if v_cod = '' then raise exception 'Dê um código à % "%".', case when v_tipo = 'Pedra' then 'pedra' else 'cor' end, v_valor; end if;
        if v_cod !~ '^[A-Z]{2,3}$' then raise exception 'A sigla de "%" precisa ter 2 ou 3 letras.', v_valor; end if;
        select x.nome into v_outro from public.cadastro_cores x where x.ativo and public.cadastro_sem_acento(x.nome) = v_vn limit 1;
        if found then
          raise exception '"%" já existe na lista de %.', v_outro, case when v_tipo = 'Cor' then 'pedras' else 'cores' end;
        end if;
        select x.nome into v_outro from public.cadastro_cores x where x.ativo and x.sigla = v_cod limit 1;
        if found then raise exception 'A sigla % já é da cor %.', v_cod, v_outro; end if;
        v_gp := null;
        if v_tipo = 'Pedra' then
          v_gp := coalesce(nullif(btrim(coalesce(a.x ->> 'grupo_pedra', '')), ''), 'Pedra natural');
          if v_gp not in ('Pedra natural', 'Pérola', 'Zircônia', 'Moissanite', 'Vidro', 'Sintética ou reconstituída') then
            raise exception 'Grupo de pedra desconhecido: %.', v_gp;
          end if;
        end if;
        v_valor := upper(left(v_valor, 1)) || substr(v_valor, 2);
        insert into public.cadastro_cores (nome, sigla, pedra, grupo, ordem)
        values (v_valor, v_cod, v_tipo = 'Pedra', v_gp,
                coalesce((select max(x.ordem) from public.cadastro_cores x where x.pedra = (v_tipo = 'Pedra')), 0) + 1);
      end if;

    elsif v_tipo = 'Personalizada' then
      select * into g from public.cadastro_grupos_personalizados x where public.cadastro_sem_acento(x.nome) = v_gn;
      if not found then
        insert into public.cadastro_grupos_personalizados (nome, criado_por) values (v_grupo, v_eu) returning * into g;
      end if;
      v_grupo := g.nome;
      select * into pv from public.cadastro_valores_personalizados x where x.grupo_id = g.id and public.cadastro_sem_acento(x.valor) = v_vn;
      if found then
        if v_cod <> '' and v_cod <> pv.codigo then
          raise exception '% já usa o código % em %.', pv.valor, pv.codigo, g.nome;
        end if;
        v_valor := pv.valor;
        v_cod := pv.codigo;
      else
        if v_cod = '' then raise exception 'Dê um código a "%" em % (de 1 a 6 letras ou números).', v_valor, g.nome; end if;
        select x.valor into v_outro from public.cadastro_valores_personalizados x where x.grupo_id = g.id and x.codigo = v_cod;
        if found then raise exception 'O código % já é de % em %.', v_cod, v_outro, g.nome; end if;
        insert into public.cadastro_valores_personalizados (grupo_id, valor, codigo, ordem)
        values (g.id, v_valor, v_cod, coalesce((select max(x.ordem) from public.cadastro_valores_personalizados x where x.grupo_id = g.id), 0) + 1);
      end if;

    else
      v_cod := public.cadastro_codigo_medida(v_valor);
      if v_cod = '' then raise exception 'O valor "%" não tem código possível.', v_valor; end if;
    end if;

    v_itens := v_itens || jsonb_build_object('grupo', v_grupo, 'tipo', v_tipo, 'valor', v_valor, 'codigo', v_cod,
                                             'rk', public.cadastro_ordem_grupo(v_tipo), 'pos', a.pos);
  end loop;

  select p_pai || coalesce('-' || string_agg(i ->> 'codigo', '-' order by (i ->> 'rk')::int, (i ->> 'pos')::int), '')
    into v_final from jsonb_array_elements(v_itens) i;
  -- Colunas antigas: cor/codigo_cor = o grupo Cor (senão Pedra); tamanho = os demais valores.
  select i into v_cor from jsonb_array_elements(v_itens) i where i ->> 'tipo' = 'Cor' limit 1;
  if v_cor is null then select i into v_cor from jsonb_array_elements(v_itens) i where i ->> 'tipo' = 'Pedra' limit 1; end if;
  select string_agg(i ->> 'valor', ' / ' order by (i ->> 'rk')::int, (i ->> 'pos')::int) into v_tam
    from jsonb_array_elements(v_itens) i where v_cor is null or (i ->> 'pos') <> (v_cor ->> 'pos');
  return jsonb_build_object(
    'codigo', v_final,
    'atributos', (select coalesce(jsonb_agg(jsonb_build_object('grupo', i -> 'grupo', 'valor', i -> 'valor', 'codigo', i -> 'codigo') order by (i ->> 'pos')::int), '[]'::jsonb)
                    from jsonb_array_elements(v_itens) i),
    'cor', v_cor ->> 'valor',
    'codigo_cor', v_cor ->> 'codigo',
    'tamanho', v_tam);
end
$$;
revoke all on function public.cadastro_variacao_montar(text, jsonb) from public, anon, authenticated;
grant execute on function public.cadastro_variacao_montar(text, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Prévia dos códigos (não grava nada). dados: { codigo, categoria?, variacoes: [ { atributos: [ {grupo, valor, codigo?} ] } ] }
-- Devolve {
--   cores:          [ { grupo: 'Cor'|'Pedra', valor, codigo_sugerido, na_lista } ]   -- uma por valor, na ordem enviada
--   personalizadas: [ { grupo, valor, codigo_salvo } ]                               -- codigo_salvo = o já gravado, ou null
--   variacoes:      [ { chave, codigo } ] }
--   * chave = 'grupo=valor' em minúsculas, sem espaço nas pontas, unidos por '|', na ordem enviada (a mesma de chaveVariacao em
--     src/lib/cadastro.ts); peça sem atributos tem chave ''.
--   * codigo_sugerido = sigla da lista (na_lista true); fora da lista, a sigla livre que cadastro_sigla_sugerida propõe (na_lista
--     false), sem repetir entre os valores novos da mesma chamada; sem sugestão possível, null.
--   * codigo da variação = pai + "-" + códigos (Pedra, Cor, personalizadas, medidas), igual ao de cadastro_salvar. Cor ou pedra
--     com o código digitado vale o digitado; sem digitar, a sigla da lista; fora da lista e sem digitar, a variação fica com
--     codigo null (cadastro_salvar também recusa). Personalizada: o digitado, senão o salvo. Sem código do pai: null.
-- Entrada no formato antigo (variações sem `atributos`): cadastro_previa_legado, com a resposta antiga.
-- Security invoker: vale a RLS de quem chama (a equipe lê as tabelas de cores e personalizadas).
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_previa_legado(dados jsonb) returns jsonb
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
revoke all on function public.cadastro_previa_legado(jsonb) from public, anon;
grant execute on function public.cadastro_previa_legado(jsonb) to authenticated, service_role;

create or replace function public.cadastro_previa(dados jsonb) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_pai    text;
  v_vars   jsonb;
  v_novo   boolean;
  v_cores  jsonb;
  v_pers   jsonb;
  v_lista  jsonb;
  v_sug    jsonb := '[]'::jsonb;
  v_usadas text[] := '{}';
  v_s      text;
  r_cor    record;
begin
  if (select public.membro_atual()) is null and not public.sou_sistema() then
    raise exception 'Só a equipe pode cadastrar produtos.';
  end if;
  -- Entrada sem nenhuma variação no formato novo: segue a prévia antiga (mesma resposta de antes).
  v_novo := case when jsonb_typeof(dados) = 'object' and jsonb_typeof(dados -> 'variacoes') = 'array'
                 then exists (select 1 from jsonb_array_elements(dados -> 'variacoes') x where jsonb_typeof(x) = 'object' and x ? 'atributos')
                 else false end;
  if not v_novo then return public.cadastro_previa_legado(dados); end if;
  v_pai := upper(btrim(coalesce(dados ->> 'codigo', '')));
  v_vars := dados -> 'variacoes';

  with base as (
    select e.n, e.v from jsonb_array_elements(v_vars) with ordinality as e(v, n) where jsonb_typeof(e.v) = 'object'
  ),
  ent as (
    select b.n, a.pos,
           btrim(a.x ->> 'grupo') as grupo,
           btrim(a.x ->> 'valor') as valor,
           upper(btrim(coalesce(a.x ->> 'codigo', ''))) as codigo
      from base b
     cross join lateral jsonb_array_elements(case when jsonb_typeof(b.v -> 'atributos') = 'array' then b.v -> 'atributos' else '[]'::jsonb end)
                        with ordinality as a(x, pos)
     where jsonb_typeof(a.x) = 'object' and btrim(coalesce(a.x ->> 'grupo', '')) <> '' and btrim(coalesce(a.x ->> 'valor', '')) <> ''
  ),
  cls as (
    select ent.*, public.cadastro_tipo_grupo(ent.grupo) as tipo,
           public.cadastro_sem_acento(ent.grupo) as gn, public.cadastro_sem_acento(ent.valor) as vn
      from ent
  ),
  dist as (       -- cada valor diferente é procurado uma vez só, não uma vez por variação
    select distinct d.tipo, d.gn, d.vn from cls d
  ),
  achou as (
    select d.*, lc.sigla, lp.codigo as salvo
      from dist d
      left join lateral (select c.sigla from public.cadastro_cores c
                          where d.tipo in ('Cor', 'Pedra') and c.ativo and c.pedra = (d.tipo = 'Pedra')
                            and public.cadastro_sem_acento(c.nome) = d.vn limit 1) lc on true
      left join lateral (select v.codigo from public.cadastro_grupos_personalizados g
                           join public.cadastro_valores_personalizados v on v.grupo_id = g.id
                          where d.tipo = 'Personalizada' and public.cadastro_sem_acento(g.nome) = d.gn
                            and public.cadastro_sem_acento(v.valor) = d.vn limit 1) lp on true
  ),
  res as (
    select cls.*, a.sigla, a.salvo,
           case when cls.tipo in ('Cor', 'Pedra') then coalesce(nullif(cls.codigo, ''), a.sigla)
                when cls.tipo = 'Personalizada' then coalesce(nullif(cls.codigo, ''), a.salvo)
                else public.cadastro_codigo_medida(cls.valor) end as cod
      from cls join achou a on a.tipo = cls.tipo and a.gn = cls.gn and a.vn = cls.vn
  ),
  ok as (       -- código digitado fora do formato não vale (cadastro_salvar também recusa)
    select res.*, case when res.tipo in ('Cor', 'Pedra', 'Personalizada') and res.cod !~ '^[A-Z0-9]{1,6}$' then null
                       when res.cod = '' then null else res.cod end as cod_ok
      from res
  ),
  agr as (
    select o.n,
           string_agg(public.cadastro_chave_texto(o.grupo) || '=' || public.cadastro_chave_texto(o.valor), '|' order by o.pos) as chave,
           string_agg(o.cod_ok, '-' order by public.cadastro_ordem_grupo(o.tipo), o.pos) as sufixo,
           bool_or(o.cod_ok is null) as faltou
      from ok o group by o.n
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('grupo', d.tipo, 'valor', d.valor, 'codigo_sugerido', d.sigla, 'na_lista', d.sigla is not null) order by d.n, d.pos), '[]'::jsonb)
            from (select distinct on (r.tipo, r.vn) r.tipo, r.valor, r.sigla, r.n, r.pos from res r where r.tipo in ('Cor', 'Pedra') order by r.tipo, r.vn, r.n, r.pos) d),
         (select coalesce(jsonb_agg(jsonb_build_object('grupo', d.grupo, 'valor', d.valor, 'codigo_salvo', d.salvo) order by d.n, d.pos), '[]'::jsonb)
            from (select distinct on (r.gn, r.vn) r.grupo, r.valor, r.salvo, r.n, r.pos from res r where r.tipo = 'Personalizada' order by r.gn, r.vn, r.n, r.pos) d),
         (select coalesce(jsonb_agg(jsonb_build_object('chave', coalesce(a.chave, ''),
                    'codigo', case when v_pai = '' then null
                                   when a.n is null then v_pai
                                   when a.faltou then null
                                   else v_pai || '-' || a.sufixo end) order by b.n), '[]'::jsonb)
            from base b left join agr a on a.n = b.n)
    into v_cores, v_pers, v_lista;

  -- Sigla sugerida para cor ou pedra fora da lista: livre e sem repetir entre os valores novos desta chamada.
  for r_cor in select value as x from jsonb_array_elements(v_cores) loop
    if (r_cor.x ->> 'na_lista')::boolean then
      v_sug := v_sug || r_cor.x;
    else
      v_s := public.cadastro_sigla_sugerida(r_cor.x ->> 'valor', v_usadas);
      if v_s is not null then v_usadas := v_usadas || v_s; end if;
      v_sug := v_sug || jsonb_set(r_cor.x, '{codigo_sugerido}', coalesce(to_jsonb(v_s), 'null'::jsonb));
    end if;
  end loop;
  return jsonb_build_object('cores', v_sug, 'personalizadas', v_pers, 'variacoes', v_lista);
end
$$;
revoke all on function public.cadastro_previa(jsonb) from public, anon;
grant execute on function public.cadastro_previa(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- cadastro_salvar: igual à de 20261209090000, mais variações em atributos (N grupos; cor, pedra e personalizada novas entram nas
-- listas), localização e categoria PIERCING. O formato antigo de variação (cor/codigo_cor/tamanho) segue valendo.
-- dados: { id?, codigo, nome, categoria, multiplicador, nome_grade?, grade_cor?, localizacao?, detalhes?, observacao?,
--          variacoes: [ { atributos: [ {grupo, valor, codigo, grupo_pedra?} ], multiplicador_proprio?, preco_venda_proprio? } ],
--          referencias: [...] }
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
  v_gcor_dado boolean;
  v_tem_cor   boolean := false;
  v_tem_pedra boolean := false;
  v_det       jsonb;
  v_loc       text;
  v_mp        numeric;
  v_kid       uuid;
  v_m         jsonb;
  v_montadas  jsonb[] := '{}';
  v_tam       text;
  v_ccor      text;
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
  if v_cat not in ('ANEL','BRINCO','COLAR','CORRENTE','PULSEIRA','PINGENTE','TORNOZELEIRA','PIERCING','CONJUNTO','OUTRO') then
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

  -- Cor ou pedra, detalhes técnicos e localização: sem o campo, produto novo fica com 'Cor', {} e sem localização; editar mantém.
  v_gcor := nullif(btrim(coalesce(dados ->> 'grade_cor', '')), '');
  v_gcor_dado := v_gcor is not null;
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
  if dados ? 'localizacao' then
    v_loc := nullif(upper(btrim(coalesce(dados ->> 'localizacao', ''))), '');
    if v_loc is not null and v_loc !~ '^[A-O]([1-9]|1[0-2])$' then raise exception 'Localização vai de A1 a O12.'; end if;
  else
    v_loc := case when v_existe then v_p.localizacao else null end;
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

  -- Variações: confere cada uma e o código que sai dela (cor, pedra e personalizada novas entram nas listas aqui).
  for e in select value as v, ordinality as n from jsonb_array_elements(v_vars) with ordinality loop
    if jsonb_typeof(e.v) is distinct from 'object' then raise exception 'Variação % inválida.', e.n; end if;
    if e.v ? 'atributos' then
      v_m := public.cadastro_variacao_montar(v_codigo, e.v -> 'atributos');
      v_cod := v_m ->> 'codigo';
      if exists (select 1 from jsonb_array_elements(v_m -> 'atributos') a where a ->> 'grupo' = 'Cor') then v_tem_cor := true; end if;
      if exists (select 1 from jsonb_array_elements(v_m -> 'atributos') a where a ->> 'grupo' = 'Pedra') then v_tem_pedra := true; end if;
    else
      if nullif(btrim(coalesce(e.v ->> 'cor', '')), '') is not null and nullif(btrim(coalesce(e.v ->> 'codigo_cor', '')), '') is null then
        raise exception 'A cor "%" precisa do código da cor.', btrim(e.v ->> 'cor');
      end if;
      v_cod := public.cadastro_codigo_variacao(v_codigo, e.v ->> 'codigo_cor', e.v ->> 'tamanho', v_cat);
      v_m := jsonb_build_object('codigo', v_cod,
        'cor', nullif(btrim(coalesce(e.v ->> 'cor', '')), ''),
        'codigo_cor', nullif(upper(btrim(coalesce(e.v ->> 'codigo_cor', ''))), ''),
        'tamanho', nullif(btrim(coalesce(e.v ->> 'tamanho', '')), ''),
        'atributos', public.cadastro_atributos_legado(e.v ->> 'cor', e.v ->> 'codigo_cor', e.v ->> 'tamanho', v_grade, v_gcor));
    end if;
    v_montadas := v_montadas || v_m;
    v_tam := coalesce(v_m ->> 'tamanho', '');
    v_ccor := coalesce(v_m ->> 'codigo_cor', '');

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
    if v_cat = 'CONJUNTO' then
      if lower(btrim(v_tam)) = 'sem corrente' then
        v_sems := v_sems || v_ccor;
      elsif exists (select 1 from public.cadastro_correntes_kit k where k.ativo and lower(btrim(k.tamanho)) = lower(btrim(v_tam))) then
        v_kits := v_kits || v_ccor;
      elsif exists (select 1 from public.cadastro_correntes_kit k where not k.ativo and lower(btrim(k.tamanho)) = lower(btrim(v_tam))) then
        -- Corrente fora de linha: recusa em vez de virar variação comum (o preço mudaria sem aviso).
        raise exception 'A corrente % está desativada. Tire essa variação ou peça ao gestor para reativar a corrente.', btrim(v_tam);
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

  -- Os atributos mandam: sem `grade_cor` explícito, a peça varia por Pedra quando tem Pedra e não tem Cor.
  if not v_gcor_dado and (v_tem_cor or v_tem_pedra) then
    v_gcor := case when v_tem_pedra and not v_tem_cor then 'Pedra' else 'Cor' end;
  end if;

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
       set codigo = v_codigo, nome = v_nome, categoria = v_cat, nome_grade = v_grade, grade_cor = v_gcor, detalhes = v_det,
           localizacao = v_loc, multiplicador = v_mult, observacao = v_obs, situacao = v_sit, atualizado_em = now()
     where id = v_id;
  else
    insert into public.cadastro_produtos (id, codigo, nome, categoria, nome_grade, grade_cor, detalhes, localizacao, multiplicador, observacao, situacao, criado_por)
    values (v_id, v_codigo, v_nome, v_cat, v_grade, v_gcor, v_det, v_loc, v_mult, v_obs, v_sit, v_eu);
  end if;

  -- Variações: as que sumiram ficam excluídas; as que continuam (mesmo código) mantêm o id; as novas entram na ordem da tela.
  update public.cadastro_variacoes set excluido_em = now()
   where produto_id = v_id and excluido_em is null and not (upper(codigo) = any (v_vistos));
  for e in select value as v, ordinality as n from jsonb_array_elements(v_vars) with ordinality loop
    v_m := v_montadas[e.n::int];
    v_txt := nullif(btrim(coalesce(e.v ->> 'preco_venda_proprio', '')), '');
    v_preco := case when v_txt is null then null else v_txt::numeric end;
    v_txt := nullif(btrim(coalesce(e.v ->> 'multiplicador_proprio', '')), '');
    v_mp := case when v_txt is null then null else v_txt::numeric end;
    v_cod := v_m ->> 'codigo';
    v_kid := null;
    if v_cat = 'CONJUNTO' then
      select k.id into v_kid from public.cadastro_correntes_kit k
       where k.ativo and lower(btrim(k.tamanho)) = lower(btrim(coalesce(v_m ->> 'tamanho', '')));
    end if;
    select x.id into v_vid from public.cadastro_variacoes x where x.produto_id = v_id and x.excluido_em is null and upper(x.codigo) = v_cod;
    if found then
      update public.cadastro_variacoes
         set cor = v_m ->> 'cor', codigo_cor = v_m ->> 'codigo_cor', tamanho = v_m ->> 'tamanho', atributos = v_m -> 'atributos',
             preco_venda_proprio = case when e.v ? 'preco_venda_proprio' then v_preco else preco_venda_proprio end,
             multiplicador_proprio = v_mp, ordem = (e.n - 1)::int, corrente_kit_id = v_kid
       where id = v_vid;
    else
      insert into public.cadastro_variacoes (produto_id, cor, codigo_cor, tamanho, atributos, codigo, preco_venda_proprio, multiplicador_proprio, ordem, corrente_kit_id)
      values (v_id, v_m ->> 'cor', v_m ->> 'codigo_cor', v_m ->> 'tamanho', v_m -> 'atributos', v_cod, v_preco, v_mp, (e.n - 1)::int, v_kid);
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
