-- Cadastro v3, ajustes do Gustavo de 08/12/2026:
--  * variação "Tamanho da pedra" (medida: código pela regra das medidas, 6mm -> 6MM; vai no fim do código, como as outras medidas);
--  * detalhes novos: espessura_aro_mm (anel) e pingente_espessura_mm (colar). Modelo (corrente/pulseira) e fecho do brinco saem
--    só da tela; o banco continua aceitando;
--  * a cor "Granada" volta a se chamar "Cereja" (sigla CE). Nenhum produto usa essa cor ainda.

create or replace function public.cadastro_tipo_grupo(grupo text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case public.cadastro_sem_acento(grupo)
           when 'cor' then 'Cor' when 'pedra' then 'Pedra' when 'tamanho' then 'Tamanho' when 'comprimento' then 'Comprimento'
           when 'espessura' then 'Espessura' when 'tamanho da pedra' then 'Tamanho da pedra' when 'crianca' then 'Criança' else 'Personalizada' end
$$;
revoke all on function public.cadastro_tipo_grupo(text) from public, anon;
grant execute on function public.cadastro_tipo_grupo(text) to authenticated, service_role;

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

update public.cadastro_cores set nome = 'Cereja', sigla = 'CE' where nome = 'Granada' and not pedra and ativo;
