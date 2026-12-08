-- Cadastro: fotos por variação (pedido do Gustavo em 08/12/2026).
--  * Peça com variações pode ter até 3 fotos de referência POR VARIAÇÃO (a peça fica diferente em cada cor); há casos em que uma foto do
--    produto basta, e aí a variação fica sem fotos. `cadastro_variacoes.referencias` (text[], vazio por padrão) guarda os caminhos do
--    bucket "referencias"; `v_cadastro_variacoes` traz a coluna no fim.
--  * `cadastro_salvar` aceita `referencias` em cada variação (até 3 caminhos, com as mesmas regras das do produto: começam por
--    cadastro/<id do produto>/, sem "..", sem repetir dentro da variação). Sem o campo, a variação nova fica com {} e a que já existe
--    mantém o que tinha (como `detalhes`). Quem exige as fotos é a tela (só em produto novo); o banco só confere o formato.
--  * `cadastro_salvar`: corpo de 20261212100000_cadastro_codigo_proprio.sql; só entram as fotos da variação.

alter table public.cadastro_variacoes add column referencias text[] not null default '{}';

-- ---------------------------------------------------------------------------
-- v_cadastro_variacoes: corpo de 20261212100000_cadastro_codigo_proprio.sql, com `referencias` como última coluna.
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
       v.atributos,
       v.detalhes,
       v.codigo_proprio,
       v.referencias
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

revoke all on public.v_cadastro_variacoes from public, anon, authenticated;
grant select on public.v_cadastro_variacoes to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- cadastro_salvar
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
  v_dv        jsonb;            -- detalhes da variação (medidas daquela medida e, na variação por pedra, a pedra)
  v_kits      text[] := '{}';   -- cores (código da cor) que têm kit
  v_sems      text[] := '{}';   -- cores que têm "Sem Corrente"
  v_rv        text[];           -- fotos de referência da variação (null = não veio: mantém)
  v_own       text;             -- código completo escrito pela pessoa para esta variação (null = o montado)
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
  if v_cat not in ('ANEL','BRINCO','COLAR','CORRENTE','PULSEIRA','PINGENTE','BERLOQUE','TORNOZELEIRA','PIERCING','CONJUNTO','OUTRO') then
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
    -- Código próprio: o fornecedor não tem variante no Bling (cada cor é um código, ex. BRP0091A); a pessoa escreve o código inteiro e ele
    -- vale no lugar do montado. Sem o campo (ou vazio), vale a regra de antes.
    v_own := nullif(upper(btrim(coalesce(e.v ->> 'codigo', ''))), '');
    if v_own is not null then
      if v_own !~ '^[A-Z0-9-]{2,40}$' then
        raise exception 'O código "%" da variação % só aceita letras, números e hífen, de 2 a 40 caracteres.', left(v_own, 20), e.n;
      end if;
      if v_own = v_codigo then
        raise exception 'O código da variação % não pode ser igual ao do produto (%).', e.n, v_codigo;
      end if;
      if v_own = any (v_vistos) then
        raise exception 'O código % foi usado em mais de uma variação deste produto.', v_own;
      end if;
      v_m := v_m || jsonb_build_object('codigo', v_own, 'codigo_proprio', true);
      v_cod := v_own;
    end if;
    -- Fotos da variação: até 3, na pasta do produto, sem subir de pasta e sem repetir.
    if e.v ? 'referencias' then
      if jsonb_typeof(e.v -> 'referencias') is distinct from 'array' then raise exception 'Fotos da variação % inválidas.', e.n; end if;
      select coalesce(array_agg(btrim(x) order by n), '{}') into v_rv from jsonb_array_elements_text(e.v -> 'referencias') with ordinality as t(x, n);
      if cardinality(v_rv) > 3 then raise exception 'A variação % aceita no máximo 3 fotos.', e.n; end if;
      if exists (select 1 from unnest(v_rv) r where r = '' or left(r, length('cadastro/' || v_id::text || '/')) <> 'cadastro/' || v_id::text || '/'
                                                  or r like '%..%' or length(r) = length('cadastro/' || v_id::text || '/')) then
        raise exception 'O caminho da foto da variação % precisa começar por cadastro/<id do produto>/.', e.n;
      end if;
      if (select count(distinct r) from unnest(v_rv) r) <> cardinality(v_rv) then raise exception 'Foto repetida na variação %.', e.n; end if;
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
    -- Detalhes da variação: confere como os do produto; sem o campo, a variação nova fica com {} e a que já existe mantém o salvo.
    -- Aqui (e não no 1º laço) porque pedra nova só entra na lista depois de todas as variações montadas.
    if e.v ? 'referencias' then
      select coalesce(array_agg(btrim(x) order by n), '{}') into v_rv from jsonb_array_elements_text(e.v -> 'referencias') with ordinality as t(x, n);
    else v_rv := null; end if;
    if e.v ? 'detalhes' then v_dv := public.cadastro_detalhes_limpar(e.v -> 'detalhes'); else v_dv := null; end if;
    if v_cat = 'CONJUNTO' then
      select k.id into v_kid from public.cadastro_correntes_kit k
       where k.ativo and lower(btrim(k.tamanho)) = lower(btrim(coalesce(v_m ->> 'tamanho', '')));
    end if;
    select x.id into v_vid from public.cadastro_variacoes x where x.produto_id = v_id and x.excluido_em is null and upper(x.codigo) = v_cod;
    if found then
      update public.cadastro_variacoes
         set cor = v_m ->> 'cor', codigo_cor = v_m ->> 'codigo_cor', tamanho = v_m ->> 'tamanho', atributos = v_m -> 'atributos',
             preco_venda_proprio = case when e.v ? 'preco_venda_proprio' then v_preco else preco_venda_proprio end,
             multiplicador_proprio = v_mp, ordem = (e.n - 1)::int, corrente_kit_id = v_kid,
             detalhes = coalesce(v_dv, detalhes), codigo_proprio = coalesce((v_m ->> 'codigo_proprio')::boolean, false),
             referencias = coalesce(v_rv, referencias)
       where id = v_vid;
    else
      insert into public.cadastro_variacoes (produto_id, cor, codigo_cor, tamanho, atributos, codigo, preco_venda_proprio, multiplicador_proprio, ordem, corrente_kit_id, detalhes, codigo_proprio, referencias)
      values (v_id, v_m ->> 'cor', v_m ->> 'codigo_cor', v_m ->> 'tamanho', v_m -> 'atributos', v_cod, v_preco, v_mp, (e.n - 1)::int, v_kid, coalesce(v_dv, '{}'::jsonb),
              coalesce((v_m ->> 'codigo_proprio')::boolean, false), coalesce(v_rv, '{}'));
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
