-- Cadastro: bolinha da cor e piercing enxuto (pedido do Gustavo em 08/12/2026).
--  * `cadastro_cores.hex` (cor da bolinha, #RRGGBB maiúsculo) e `efeito` (hoje só 'furta_cor': a tela desenha a bolinha iridescente).
--    Todas as cores e pedras ativas ganham o tom; cor ou pedra NOVA criada em `cadastro_salvar` (via `cadastro_variacao_montar`)
--    aceita `hex` opcional no atributo. Quem lê a lista (a tela lê a tabela) passa a trazer as duas colunas, no fim.
--  * Piercing: tipos só Nostril, Argola e Fake (`cadastro_detalhes_limpar`). As medidas já eram aceitas.
--    Produto salvo antes com outro tipo (Labret, Barbell, Septo) continua abrindo, mas ao salvar de novo precisa de um tipo da lista.

alter table public.cadastro_cores add column hex text;
alter table public.cadastro_cores add column efeito text;
alter table public.cadastro_cores add constraint cadastro_cores_hex_check check (hex is null or hex ~ '^#[0-9A-F]{6}$');
alter table public.cadastro_cores add constraint cadastro_cores_efeito_check check (efeito is null or efeito in ('furta_cor'));

update public.cadastro_cores c set hex = v.hex, efeito = v.efeito
  from (values
    ('Cristal','#EEF3F7',null), ('Furta-cor','#CDBBE8','furta_cor'), ('Safira','#1F4FA3',null), ('Água-marinha','#7FD4D0',null),
    ('Azul royal','#2548B8',null), ('Tiffany','#81D8D0',null), ('Esmeralda','#157A4A',null), ('Peridoto','#A8C93A',null),
    ('Esmeralda escura','#0B4D33',null), ('Rubi','#B0122B',null), ('Cereja','#8E1B2E',null), ('Granada','#8E1B2E',null), ('Rosé','#F0B5BF',null),
    ('Rosa opala','#F4C8D4',null), ('Citrino','#E8B830',null), ('Champanhe','#E3C89A',null), ('Lavanda','#B9A6D9',null),
    ('Negro','#111111',null),
    ('Ametista','#7B4BA8',null), ('Jade','#5FA777',null), ('Ônix','#1C1C1C',null), ('Madrepérola','#EDE6DA',null),
    ('Quartzo rosa','#F2B8C6',null), ('Lápis-lazúli','#26408B',null), ('Abalone','#5E9C9A',null), ('Labradorita','#5B7C8D',null),
    ('Pedra da lua','#DCE3EE',null), ('Ágata','#9C7A5B',null), ('Sodalita','#2F4B9B',null), ('Amazonita','#6CCBC0',null),
    ('Malaquita','#0E7C4A',null), ('Jaspe','#A5442B',null), ('Apatita','#2AA7C9',null), ('Marcassita','#6E6A5E',null),
    ('Pérola natural','#F2ECE1',null), ('Pérola de água doce','#F5EFE6',null), ('Pérola barroca','#E9DFD0',null), ('Pérola shell','#F0E8DC',null),
    ('Zircônia','#F4F8FB',null), ('Moissanite','#F7FAFC',null), ('Vidro','#DDEBF0',null),
    ('Opalina','#E6EEF2',null), ('Âmbar','#D88A1B',null), ('Turquesa','#3FB8B0',null), ('Coral','#E8604C',null)
  ) as v(nome, hex, efeito)
 where c.ativo and public.cadastro_sem_acento(c.nome) = public.cadastro_sem_acento(v.nome);

-- ---------------------------------------------------------------------------
-- cadastro_variacao_montar: corpo de 20261210090000_cadastro_v3.sql; cor e pedra novas aceitam `hex` (opcional, #RRGGBB).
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
  v_hex    text;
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
        v_hex := nullif(upper(btrim(coalesce(a.x ->> 'hex', ''))), '');
        if v_hex is not null and v_hex !~ '^#[0-9A-F]{6}$' then
          raise exception 'A cor da bolinha de "%" precisa estar no formato #RRGGBB.', v_valor;
        end if;
        v_valor := upper(left(v_valor, 1)) || substr(v_valor, 2);
        insert into public.cadastro_cores (nome, sigla, pedra, grupo, hex, ordem)
        values (v_valor, v_cod, v_tipo = 'Pedra', v_gp, v_hex,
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
-- cadastro_detalhes_limpar: corpo de 20261210100000_cadastro_v3_ajustes.sql; tipos de piercing só Nostril, Argola e Fake.
-- ---------------------------------------------------------------------------
create or replace function public.cadastro_detalhes_limpar(d jsonb) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  numeros text[] := array['peso_g','tamanho_pedra_mm','largura_aro_mm','altura_mm','largura_mm','comprimento_cm','extensor_cm',
                          'espessura_mm','passante_mm','pingente_altura_mm','pingente_largura_mm','brinco_altura_mm','brinco_largura_mm',
                          'espessura_haste_mm','comprimento_haste_mm','diametro_interno_mm',
                          'espessura_aro_mm','pingente_espessura_mm'];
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
      v_nome := (select o from unnest(array['Nostril','Argola','Fake']) o where lower(o) = lower(t));
      if v_nome is null then raise exception 'Tipo de piercing desconhecido: %. Use Nostril, Argola ou Fake.', t; end if;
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
