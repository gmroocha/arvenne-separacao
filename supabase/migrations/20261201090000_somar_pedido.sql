-- Somar um pedido já pago (inclusive da Shopify) a outro pedido (01/12/2026).
-- Caso real: a mesma cliente tem dois pedidos pagos da Shopify que vão no mesmo pacote e precisam ser conferidos juntos.
-- Até aqui só existia `somar_venda` (venda do WhatsApp ainda aberta que vira parte do pedido ao ser paga).
--
-- somar_pedido(pedido, principal), só gestor: o pedido somado vira 'somada' (arquivo, "Somada a ARV-x") e as peças vivas dele
-- vão para o principal como adicionais (adicional, venda_origem_id), MANTENDO o progresso (achada, conferida, bipada).
-- O principal recua para a etapa da peça mais atrasada (avancar_pecas); a nota fiscal e o que veio depois dela saem do principal
-- (como mover_etapa ao voltar), porque a nota e o frete eram só das peças antigas. Dinheiro: somada_valor = o que a cliente pagou
-- no pedido somado (v_pedidos.total, frete incluído, antes de mudar); v_parte_somada/v_pedidos já fecham o resto (total_geral, total_pago).
-- desfazer_soma(pedido), só gestor, só enquanto o principal não foi postado e só para pedido somado por somar_pedido
-- (somada_status_anterior preenchida): as peças voltam, o pedido volta ao status de antes, cada um na etapa da peça mais atrasada
-- (a nota e o frete do principal saem de novo, porque as peças dele mudam). Soma de VENDA do WhatsApp não se desfaz.
-- Sinal arvenne.somar_pedido: ligado só dentro das duas funções; libera, no gatilho dos pedidos, a saída/entrada do status 'somada'
-- e, no gatilho das peças, a volta delas ao pedido de origem. O retrato (somada_retrato) só pode ser apagado nesse caso.
-- Shopify: importar_pedido_shopify (cópia de 20261122140000_frete_e_time.sql) não cancela nem muda o status de pedido somado,
-- só avisa o principal; preço pago e reembolso por linha acham as peças que foram para o principal.
-- v_pedidos (cópia de 20261125140000_nf_chave.sql): cada parte em `partes` ganha origem e pedido_somado.
-- tg_pedidos_antes e tg_trabalho_reaberto: cópias de 20261126120000_reabrir_concluido.sql. Nenhum e-mail aqui dentro.

alter table public.pedidos
  add column somada_status_anterior text,
  add column somada_etapa_desvio text;
comment on column public.pedidos.somada_status_anterior is
  'Status que o pedido tinha ao ser somado a outro por somar_pedido; nulo em venda somada pelo fluxo antigo (que não se desfaz).';
comment on column public.pedidos.somada_etapa_desvio is
  'etapa_antes_desvio de antes da soma (o gatilho do desvio a zera ao virar somada); volta em desfazer_soma.';
alter table public.pedido_itens add column ordem_origem int;
comment on column public.pedido_itens.ordem_origem is 'Posição da peça no pedido de origem, guardada quando ela vai para outro pedido (somar_pedido).';

create or replace function public.tg_retrato_somada_imutavel() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if old.somada_retrato is not null and new.somada_retrato is distinct from old.somada_retrato
     and not (new.somada_retrato is null and old.somada_status_anterior is not null
              and coalesce(current_setting('arvenne.somar_pedido', true), '') = '1') then
    raise exception 'O retrato da venda somada faz parte do histórico e não pode ser reescrito';
  end if;
  return new;
end $$;

-- tg_pedidos_antes: cópia de 20261126120000_reabrir_concluido.sql com o sinal arvenne.somar_pedido.
CREATE OR REPLACE FUNCTION public.tg_pedidos_antes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v record;
  v_acerto boolean;
  v_regras jsonb;
  v_motivo text;
  v_faltas text[];
  v_prox text;
  v_etapa text;
  v_resp uuid;
  -- Só somar_pedido e desfazer_soma ligam este sinal (dentro da própria transação).
  v_somando boolean := coalesce(current_setting('arvenne.somar_pedido', true), '') = '1';
begin
  if tg_op='UPDATE' and new.status is not distinct from old.status then
    v_prox := case old.status
      when 'faturamento' then case when new.nf_emitida_em is not null and new.pedido_fornecedor_em is not null
        and (old.nf_emitida_em is null or old.pedido_fornecedor_em is null) then 'embalagem' end
      when 'embalagem' then case when new.embalado_em is not null and new.frete_gerado_em is not null
        and (old.embalado_em is null or old.frete_gerado_em is null) then 'pronto_envio' end
      when 'pronto_envio' then case when new.postado_em is not null and old.postado_em is null
        then case when new.origem='shopify' then 'enviado' else 'enviar_rastreio' end end
      when 'enviar_rastreio' then case when new.rastreio_enviado_em is not null and old.rastreio_enviado_em is null then 'enviado' end
    end;
  end if;
  if (tg_op='INSERT' or new.status is distinct from old.status or v_prox is not null)
     and not (v_somando and tg_op='UPDATE' and (new.status='somada' or old.status='somada')) then
    if new.status='somada' and (new.somar_em is null or new.somada_em is null
        or new.somada_valor is null or new.somada_retrato is null) then
      raise exception 'Use a operação de somar a venda: faltam o vínculo e o retrato da compra';
    end if;
    select count(*)::int as linhas,coalesce(sum(qtd),0)::int as pecas,
      (count(*) filter (where status='encontrado'))::int as encontradas,
      (count(*) filter (where status='encontrado' and conferido_em is not null))::int as conferidas,
      coalesce(sum(qtd_bipada),0)::int as bipadas into v
    from public.pedido_itens where pedido_id=new.id and status<>'removido';
    if coalesce(v_prox,new.status) in ('embalagem','pronto_envio','enviar_rastreio','enviado') then
      select acerto_pendente into v_acerto from public.v_pedidos where id=new.id;
    end if;
    v_regras := public.regras_etapas(jsonb_build_object(
      'status',case when tg_op='INSERT' then new.status else old.status end,'inserindo',tg_op='INSERT',
      'linhas',v.linhas,'pecas',v.pecas,'encontradas',v.encontradas,'conferidas',v.conferidas,
      'bipadas',v.bipadas,'nota',new.nf_emitida_em,
      'frete',new.frete_gerado_em,'fornecedor',new.pedido_fornecedor_em,'embalado',new.embalado_em,
      'postado',new.postado_em,'acerto',coalesce(v_acerto,false),
      'origem',new.origem,'rastreio',new.rastreio_enviado_em,
      'reabrindo',tg_op='UPDATE' and old.status='enviado' and coalesce(current_setting('arvenne.reabrir',true),'')='1'));
    if v_prox is not null then
      -- Avanço automático: só se a próxima etapa estiver liberada; senão o pedido espera onde está.
      if v_regras->>v_prox is null then new.status := v_prox; end if;
    else
      v_motivo := coalesce(v_regras->>new.status,case when not v_regras ? new.status then 'Etapa inválida' end);
      if v_motivo is not null then raise exception '%',v_motivo; end if;
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.numero is null or new.numero = '' then
      new.numero := 'W' || lpad(nextval('public.pedido_whatsapp_seq')::text, 4, '0');
    end if;
  else
    new.updated_at := now();
    if new.status is distinct from old.status then
      new.status_desde := now();
      if old.status in ('em_aberto', 'aguardando_pagamento')
         and new.status not in ('em_aberto', 'aguardando_pagamento', 'perdida', 'cancelado') then
        if not exists (select 1 from public.pedido_itens where pedido_id = new.id and status <> 'removido') then
          raise exception 'A venda não tem nenhuma peça. Adicione as peças antes de marcar como paga.';
        end if;
        if exists (select 1 from public.pedido_itens
                   where pedido_id = new.id and status <> 'removido' and preco is null) then
          raise exception 'Há peça sem preço. Informe o preço de todas as peças antes de marcar como paga.';
        end if;
        -- Venda do WhatsApp só vira pedido pago com os dados completos (nome, telefone, documento, frete e
        -- endereço). Pedido da Shopify e venda somada (somar_venda) ficam fora: a somada usa os dados do principal.
        if new.origem = 'whatsapp' and new.status <> 'somada' then
          v_faltas := public.faltas_para_pagar(jsonb_build_object(
            'cliente_nome', new.cliente_nome, 'cliente_telefone', new.cliente_telefone, 'cliente_cpf', new.cliente_cpf,
            'frete_tipo', new.frete_tipo, 'frete_pago_por', new.frete_pago_por, 'frete_cobrado', new.frete_cobrado,
            'entrega_cep', new.entrega_cep, 'entrega_logradouro', new.entrega_logradouro,
            'entrega_numero', new.entrega_numero, 'entrega_bairro', new.entrega_bairro,
            'entrega_cidade', new.entrega_cidade, 'entrega_uf', new.entrega_uf));
          if cardinality(v_faltas) > 0 then
            raise exception 'Falta para marcar como pago: %.', array_to_string(v_faltas, ', ');
          end if;
        end if;
      end if;
    end if;
  end if;
  if new.pago_em is null
     and new.status not in ('em_aberto', 'aguardando_pagamento', 'perdida', 'cancelado') then
    new.pago_em := now();
  end if;
  -- Responsável padrão: entrou numa etapa da esteira sem ninguém designado.
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    v_etapa := case when new.status in ('avisar_cliente','aguardando_cliente') then null else public.etapa_da_esteira(new.status, null) end;
    if v_etapa is not null and coalesce(new.responsaveis ->> v_etapa, '') = '' then
      v_resp := public.responsavel_padrao_de(v_etapa);
      if v_resp is not null then
        new.responsaveis := jsonb_set(coalesce(new.responsaveis, '{}'::jsonb), array[v_etapa], to_jsonb(v_resp::text));
      end if;
    end if;
  end if;
  return new;
end $function$;

-- tg_trabalho_reaberto: cópia de 20261126120000_reabrir_concluido.sql com o sinal arvenne.somar_pedido.
create or replace function public.tg_trabalho_reaberto() returns trigger
language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  v_ids uuid[];
  v_reavaliar uuid[];
  v record;
begin
  if tg_op='UPDATE' then
    if coalesce(current_setting('arvenne.somar_pedido', true), '') <> '1' and exists (
      select 1 from novos n join antigos a using(id)
      where n.pedido_id<>a.pedido_id and not exists (
        select 1 from public.pedidos s where s.id=a.pedido_id and s.status='somada'
          and s.somar_em=n.pedido_id and n.adicional and n.venda_origem_id=s.id)) then
      raise exception 'Peças só mudam de pedido pela operação de somar uma venda';
    end if;
    select array_agg(distinct n.pedido_id) into v_ids from novos n join antigos a using(id)
    where (n.pedido_id,n.status,n.qtd,n.conferido_em,n.etiquetado_em,n.qtd_bipada)
      is distinct from (a.pedido_id,a.status,a.qtd,a.conferido_em,a.etiquetado_em,a.qtd_bipada);

    select array_agg(distinct n.pedido_id) into v_reavaliar from novos n join antigos a using(id)
    where n.pedido_id is distinct from a.pedido_id or n.qtd is distinct from a.qtd
       or (n.status is distinct from a.status and not (n.status='encontrado' and a.status<>'removido'))
       or (a.conferido_em is not null and n.conferido_em is null)
       or (a.etiquetado_em is not null and n.etiquetado_em is null)
       or n.qtd_bipada < a.qtd_bipada;
  else
    select array_agg(distinct pedido_id) into v_ids from novos;
    v_reavaliar := v_ids;
  end if;
  if v_ids is null then return null; end if;
  for v in select id,status from public.pedidos where id=any(v_ids) order by id for update loop
    if v.status in ('enviado','cancelado','perdida','somada')
       and not (v.status = 'enviado' and coalesce(current_setting('arvenne.reabrir', true), '') = '1') then
      raise exception 'Este pedido está arquivado (%); não é possível reabrir ou acrescentar peças',v.status;
    end if;
    if coalesce(current_setting('arvenne.lote', true), '') = '1' then continue; end if;
    -- Etapas posteriores conservam todas as verificações, inclusive acerto financeiro.
    if v.status not in ('novo','separacao','conferencia','bipagem')
       or v.id=any(coalesce(v_reavaliar,'{}'::uuid[])) then
      perform public.reavaliar_etapa(v.id);
    end if;
  end loop;
  return null;
end $$;

-- importar_pedido_shopify: cópia de 20261122140000_frete_e_time.sql (última versão).
create or replace function public.importar_pedido_shopify(p jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id        uuid;
  v_status    text;
  v_cancel    boolean := coalesce((p->>'cancelado')::boolean, false);
  v_reemb     boolean := coalesce((p->>'reembolsado')::boolean, false);
  v_desp      boolean := coalesce((p->>'despachado')::boolean, false);
  v_estimado  boolean := coalesce((p->>'pago_em_estimado')::boolean, false);
  v_codigos   text[];
  v_cupom     text;
  v_desc      numeric := nullif(p->>'desconto_valor', '')::numeric;
  v_frete     numeric := nullif(p->>'frete_cobrado', '')::numeric;
  v_titulo    text    := lower(coalesce(p->>'frete_titulo', ''));
  v_tipo      text;
  v_pagopor   text;
  v_mudou     boolean;
  v_cpf       text    := nullif(regexp_replace(coalesce(p->>'cliente_cpf', ''), '\D', '', 'g'), '');
  -- A sincronização nova manda o frete original e o cobrado já separados (valores exatos da Shopify).
  v_exato     boolean := p ? 'frete_original';
  v_fo        numeric := nullif(p->>'frete_original', '')::numeric;
  v_dfrete    numeric;
  v_total     numeric := nullif(p->>'valor_total', '')::numeric;
  v_pago      numeric := nullif(p->>'valor_pago', '')::numeric;
  v_n         int;
  v_texto     text;
  v_numero    text;
  v_principal uuid;
begin
  select array_agg(x) into v_codigos from jsonb_array_elements_text(coalesce(p->'desconto_codigos', '[]'::jsonb)) x;
  v_cupom := nullif(array_to_string(v_codigos, ', '), '');
  if v_desc is not null and v_desc <= 0 then v_desc := null; end if;
  v_tipo := case
    when v_titulo = '' then null
    when v_titulo like '%sedex%' then 'SEDEX'
    when v_titulo like '%retirada%' then 'retirada'
    when v_titulo ~* '\mpac\M' then 'PAC'
    else 'outro' end;
  v_pagopor := case when v_frete is null then null when v_frete > 0 then 'cliente' else 'arvenne' end;
  v_dfrete := case when v_fo is not null and v_frete is not null then greatest(0, v_fo - v_frete) end;

  select id, status into v_id, v_status from pedidos where shopify_order_id = (p->>'shopify_order_id')::bigint;

  if v_id is null then
    -- Pedido novo: cancelado, reembolsado ou que já saiu antes de entrar no app não vira pedido.
    if v_cancel or v_reemb or v_desp then
      return false;
    end if;

    insert into pedidos (numero, origem, status, cliente_nome, cliente_telefone, cliente_email,
                         valor_total, shopify_order_id, shopify_url, pedido_em, data_compra, pago_em, pago_em_estimado,
                         cliente_cpf, entrega_cep, entrega_logradouro, entrega_numero, entrega_complemento,
                         entrega_bairro, entrega_cidade, entrega_uf,
                         desconto_tipo, desconto_valor, desconto_codigos, cupom,
                         frete_cobrado, frete_tipo, frete_pago_por, frete_original, desconto_frete,
                         forma_pagamento, valor_pago, shopify_bruto, rastreio, rastreio_url)
    values (p->>'numero', 'shopify', 'novo', p->>'cliente_nome', p->>'cliente_telefone',
            p->>'cliente_email', v_total,
            (p->>'shopify_order_id')::bigint, p->>'shopify_url',
            coalesce((p->>'pedido_em')::timestamptz, now()),
            coalesce((p->>'pedido_em')::timestamptz, now()),
            coalesce((p->>'pago_em')::timestamptz, (p->>'pedido_em')::timestamptz, now()),
            v_estimado or nullif(p->>'pago_em', '') is null,
            v_cpf,
            nullif(regexp_replace(coalesce(p->>'entrega_cep', ''), '\D', '', 'g'), ''),
            nullif(p->>'entrega_logradouro', ''), nullif(p->>'entrega_numero', ''),
            nullif(p->>'entrega_complemento', ''), nullif(p->>'entrega_bairro', ''),
            nullif(p->>'entrega_cidade', ''), nullif(p->>'entrega_uf', ''),
            case when v_desc is not null then 'valor' end, v_desc, v_codigos, v_cupom,
            v_frete, v_tipo, v_pagopor, v_fo, v_dfrete,
            nullif(p->>'forma_pagamento', ''), v_pago,
            p->'shopify_bruto', nullif(p->>'rastreio', ''), nullif(p->>'rastreio_url', ''))
    on conflict (shopify_order_id) do nothing
    returning id into v_id;

    if v_id is not null then
      insert into pedido_itens (pedido_id, origem, shopify_variant_id, shopify_line_id, sku, nome, variante,
                                foto_url, qtd, preco, preco_pago, valor_pago_linha, ordem)
      select v_id, 'shopify', (i->>'shopify_variant_id')::bigint, nullif(i->>'shopify_line_id', ''),
             i->>'sku', i->>'nome',
             i->>'variante', i->>'foto_url', (i->>'qtd')::int, (i->>'preco')::numeric,
             round(nullif(i->>'preco_pago', '')::numeric, 2),
             round(nullif(i->>'valor_pago_linha', '')::numeric, 2), ord::int
      from jsonb_array_elements(p->'itens') with ordinality as t(i, ord)
      where (i->>'qtd')::int > 0;
      return true;
    end if;

    -- Outra sincronização entrou na frente: segue como atualização, sem erro.
    select id, status into v_id, v_status from pedidos where shopify_order_id = (p->>'shopify_order_id')::bigint;
    if v_id is null then return false; end if;
  end if;

  -- Já importado: completa só o que está nulo (a equipe pode ter editado), guarda a versão mais
  -- nova do pedido bruto e acompanha cancelamento, reembolso e despacho. Nunca volta etapa.
  update pedidos set
    cliente_cpf          = coalesce(cliente_cpf, v_cpf),
    entrega_cep          = coalesce(entrega_cep, nullif(regexp_replace(coalesce(p->>'entrega_cep', ''), '\D', '', 'g'), '')),
    entrega_logradouro   = coalesce(entrega_logradouro, nullif(p->>'entrega_logradouro', '')),
    entrega_numero       = coalesce(entrega_numero, nullif(p->>'entrega_numero', '')),
    entrega_complemento  = coalesce(entrega_complemento, nullif(p->>'entrega_complemento', '')),
    entrega_bairro       = coalesce(entrega_bairro, nullif(p->>'entrega_bairro', '')),
    entrega_cidade       = coalesce(entrega_cidade, nullif(p->>'entrega_cidade', '')),
    entrega_uf           = coalesce(entrega_uf, nullif(p->>'entrega_uf', '')),
    desconto_tipo        = case when desconto_tipo is null and v_desc is not null then 'valor' else desconto_tipo end,
    desconto_valor       = coalesce(desconto_valor, v_desc),
    desconto_codigos     = coalesce(desconto_codigos, v_codigos),
    cupom                = coalesce(cupom, v_cupom),
    frete_cobrado        = coalesce(frete_cobrado, v_frete),
    frete_tipo           = coalesce(frete_tipo, v_tipo),
    frete_pago_por       = coalesce(frete_pago_por, v_pagopor),
    forma_pagamento      = coalesce(forma_pagamento, nullif(p->>'forma_pagamento', '')),
    valor_pago           = coalesce(valor_pago, v_pago),
    rastreio             = coalesce(rastreio, nullif(p->>'rastreio', '')),
    rastreio_url         = coalesce(rastreio_url, nullif(p->>'rastreio_url', ''))
  where id = v_id
    and ((cliente_cpf is null and v_cpf is not null)
         or (entrega_cep is null and nullif(p->>'entrega_cep', '') is not null)
         or (entrega_logradouro is null and nullif(p->>'entrega_logradouro', '') is not null)
         or (entrega_numero is null and nullif(p->>'entrega_numero', '') is not null)
         or (entrega_cidade is null and nullif(p->>'entrega_cidade', '') is not null)
         or (entrega_uf is null and nullif(p->>'entrega_uf', '') is not null)
         or (entrega_bairro is null and nullif(p->>'entrega_bairro', '') is not null)
         or (entrega_complemento is null and nullif(p->>'entrega_complemento', '') is not null)
         or (desconto_valor is null and v_desc is not null)
         or (cupom is null and v_cupom is not null)
         or (frete_cobrado is null and v_frete is not null)
         or (frete_tipo is null and v_tipo is not null)
         or (frete_pago_por is null and v_pagopor is not null)
         or (desconto_codigos is null and v_codigos is not null)
         or (forma_pagamento is null and nullif(p->>'forma_pagamento', '') is not null)
         or (valor_pago is null and v_pago is not null)
         or (rastreio is null and nullif(p->>'rastreio', '') is not null)
         or (rastreio_url is null and nullif(p->>'rastreio_url', '') is not null));

  -- Dados da Shopify (a equipe não edita): o valor atual vence a cada sincronização.
  if v_total is not null then
    update pedidos set valor_total = v_total, valor_pago = coalesce(v_pago, valor_pago)
    where id = v_id and (valor_total is distinct from v_total or valor_pago is distinct from coalesce(v_pago, valor_pago));
  end if;

  -- Data real do pagamento chegou depois de uma data estimada: corrige uma vez.
  if not v_estimado and nullif(p->>'pago_em', '') is not null then
    update pedidos set pago_em = (p->>'pago_em')::timestamptz, pago_em_estimado = false
    where id = v_id and pago_em_estimado;
  end if;

  if v_exato then
    -- frete_pago_por NÃO é sobrescrito: a equipe pode ter corrigido quem paga o frete.
    update pedidos set
      frete_cobrado  = coalesce(v_frete, frete_cobrado),
      frete_original = v_fo,
      desconto_frete = v_dfrete,
      desconto_tipo  = case when v_desc is not null then 'valor' end,
      desconto_valor = v_desc
    where id = v_id
      and (frete_cobrado is distinct from coalesce(v_frete, frete_cobrado)
           or frete_original is distinct from v_fo
           or desconto_frete is distinct from v_dfrete
           or desconto_valor is distinct from v_desc
           or desconto_tipo is distinct from case when v_desc is not null then 'valor' end);
  end if;

  if p ? 'itens' then
    -- Preço pago por linha da Shopify. Linhas antigas (sem id) casam pela variante só quando ela
    -- aparece uma vez no pedido da Shopify e uma vez no app.
    with src as (
      select nullif(x->>'shopify_line_id', '') as linha,
             nullif(x->>'shopify_variant_id', '')::bigint as variante,
             round(nullif(x->>'preco_pago', '')::numeric, 2) as pago,
             round(nullif(x->>'valor_pago_linha', '')::numeric, 2) as valor_linha,
             nullif(x->>'qtd', '')::int as qtd,
             count(*) over (partition by nullif(x->>'shopify_variant_id', '')) as n_var
      from jsonb_array_elements(p->'itens') x
    )
    update pedido_itens i
       set preco_pago = s.pago,
           valor_pago_linha = public.valor_linha_shopify(i, s.linha, s.qtd, s.valor_linha),
           shopify_line_id = coalesce(i.shopify_line_id, s.linha)
      from src s
     where ((i.pedido_id = v_id and not i.adicional) or i.venda_origem_id = v_id) and i.origem = 'shopify'
       and coalesce(i.observacao, '') not like 'troca de%'
       and s.pago is not null
       and ((s.linha is not null and i.shopify_line_id = s.linha)
            or (i.shopify_line_id is null and s.n_var = 1 and s.variante is not null
                and i.shopify_variant_id = s.variante
                and (select count(*) from pedido_itens y
                      where ((y.pedido_id = v_id and not y.adicional) or y.venda_origem_id = v_id)
                        and y.origem = 'shopify' and y.shopify_line_id is null
                        and coalesce(y.observacao, '') not like 'troca de%'
                        and y.shopify_variant_id = s.variante) = 1))
       and (i.preco_pago is distinct from s.pago or (i.shopify_line_id is null and s.linha is not null)
            or i.valor_pago_linha is distinct from public.valor_linha_shopify(i, s.linha, s.qtd, s.valor_linha));

    -- Peça removida pela equipe (cliente desistiu) e reembolsada na Shopify: a linha voltou com quantidade 0.
    -- O valor_total atual já desconta; marca para sair do valor_removido e conta como devolvida.
    update pedido_itens i
       set reembolsado_shopify_em = now(),
           devolvido_em = coalesce(i.devolvido_em, now())
      from jsonb_array_elements(p->'itens') x
     where ((i.pedido_id = v_id and not i.adicional) or i.venda_origem_id = v_id)
       and i.status = 'removido' and i.reembolsado_shopify_em is null
       and i.shopify_line_id is not null
       and i.shopify_line_id = nullif(x->>'shopify_line_id', '')
       and coalesce((x->>'qtd')::int, 0) = 0;

    -- Quantidade por variante/SKU diferente das peças da Shopify (inclui as removidas pela equipe, para não
    -- dar alarme falso; ignora peças de troca e as que a equipe acrescentou): avisa uma vez.
    if not exists (select 1 from pedido_eventos where pedido_id = v_id and tipo = 'shopify_alterado') then
      select exists (
        select 1 from (
          select coalesce(i->>'shopify_variant_id', 'sku:' || coalesce(i->>'sku', '')) as chave, sum((i->>'qtd')::int) as qtd
          from jsonb_array_elements(p->'itens') i where (i->>'qtd')::int > 0 group by 1
        ) s full join (
          select coalesce(shopify_variant_id::text, 'sku:' || coalesce(sku, '')) as chave, sum(qtd) as qtd
          from pedido_itens l
          where ((l.pedido_id = v_id and not l.adicional) or l.venda_origem_id = v_id)
            and l.origem = 'shopify' and coalesce(l.observacao, '') not like 'troca de%'
            and (l.shopify_line_id is not null
                 or not exists (select 1 from pedido_itens z where ((z.pedido_id = v_id and not z.adicional) or z.venda_origem_id = v_id)
                                 and z.shopify_line_id is not null))
          group by 1
        ) l using (chave)
        where s.qtd is distinct from l.qtd
      ) into v_mudou;
      if v_mudou then
        insert into pedido_eventos (pedido_id, tipo, texto, usuario_email)
        values (v_id, 'shopify_alterado', 'As peças do pedido mudaram na Shopify depois da importação.', 'shopify');
      end if;
    end if;
  end if;

  if p ? 'shopify_bruto' then
    update pedidos set shopify_bruto = p->'shopify_bruto'
    where id = v_id and shopify_bruto is distinct from p->'shopify_bruto';
  end if;

  if v_status = 'somada' then
    -- Pedido somado a outro (somar_pedido): o status não muda por aqui; só avisa o pedido principal, uma vez por texto.
    if v_cancel or v_reemb or v_desp then
      select s.numero, s.somar_em into v_numero, v_principal from pedidos s where s.id = v_id;
      v_texto := case
        when v_reemb then 'O pedido ' || v_numero || ', somado a este, foi reembolsado na Shopify. Confira.'
        when v_cancel then 'O pedido ' || v_numero || ', somado a este, foi cancelado na Shopify. Confira.'
        else 'A Shopify marcou o pedido ' || v_numero || ', somado a este, como enviado. Confira.' end;
      insert into pedido_eventos (pedido_id, tipo, texto, usuario_email)
      select v_principal, 'shopify_alerta', v_texto, 'shopify'
      where v_principal is not null
        and not exists (select 1 from pedido_eventos where pedido_id = v_principal and tipo = 'shopify_alerta' and texto = v_texto);
    end if;
  elsif v_cancel or v_reemb then
    update pedidos set status = 'cancelado'
    where id = v_id and status not in ('cancelado', 'enviado');
    get diagnostics v_n = row_count;
    if v_reemb then
      -- Aviso uma vez só (a sincronização repete a cada poucos minutos).
      v_texto := case
        when v_n > 0 then 'Pedido reembolsado na Shopify: cancelado automaticamente.'
        when v_status = 'enviado' then 'Pedido reembolsado na Shopify, mas já foi enviado. Confira.'
        else 'Pedido reembolsado na Shopify.' end;
      insert into pedido_eventos (pedido_id, tipo, texto, usuario_email)
      select v_id, 'shopify_alerta', v_texto, 'shopify'
      where not exists (select 1 from pedido_eventos where pedido_id = v_id and tipo = 'shopify_alerta'
                         and texto like 'Pedido reembolsado na Shopify%');
    end if;
  elsif v_desp and (v_status = 'pronto_envio'
        or (v_status = 'frete' and exists (select 1 from pedidos where id = v_id and frete_gerado_em is not null))) then
    -- Só move para "enviado" de onde a regra da esteira permite: frete já gerado ou pronto para envio.
    update pedidos set status = 'enviado',
           postado_em = coalesce(postado_em, nullif(p->>'postado_em', '')::timestamptz, now())
    where id = v_id and status in ('frete', 'pronto_envio');
  elsif v_desp and v_status not in ('enviado', 'cancelado', 'perdida', 'em_aberto', 'aguardando_pagamento') then
    -- Despachado na Shopify antes de o frete estar gerado (embalagem ou etapas anteriores): não move o pedido,
    -- só avisa (uma vez).
    v_texto := 'A Shopify marcou este pedido como enviado, mas ele ainda está em "' || v_status || '". Confira.';
    insert into pedido_eventos (pedido_id, tipo, texto, usuario_email)
    select v_id, 'shopify_alerta', v_texto, 'shopify'
    where not exists (select 1 from pedido_eventos where pedido_id = v_id and tipo = 'shopify_alerta'
                       and texto like 'A Shopify marcou este pedido como enviado%');
  end if;
  return false;
end $$;

revoke all on function public.importar_pedido_shopify(jsonb) from public, anon, authenticated;
grant execute on function public.importar_pedido_shopify(jsonb) to service_role;

-- v_pedidos: cópia de 20261125140000_nf_chave.sql; cada parte ganha origem e pedido_somado.
create or replace view public.v_pedidos
with (security_invoker = true) as
select
  p.id, p.numero, p.origem, p.status, p.status_desde,
  p.cliente_nome, p.cliente_telefone, p.cliente_email, p.valor_total,
  p.shopify_order_id, p.shopify_url, p.carrinho_url, p.rastreio, p.observacoes,
  p.pedido_em, p.created_at, p.updated_at,
  p.cliente_id, p.cliente_cpf,
  p.entrega_cep, p.entrega_logradouro, p.entrega_numero, p.entrega_complemento,
  p.entrega_bairro, p.entrega_cidade, p.entrega_uf,
  p.desconto_tipo, p.desconto_valor, p.cupom, p.desconto_codigos,
  p.frete_tipo, p.frete_pago_por, p.frete_cobrado, p.frete_custo,
  p.forma_pagamento, p.valor_pago, p.pago_em, p.data_compra, p.token_publico,
  p.nf_numero, p.nf_emitida_em, p.frete_gerado_em, p.frete_servico, p.rastreio_url,
  p.pedido_fornecedor_numero, p.pedido_fornecedor_em,
  p.embalado_em, p.postado_em, p.rastreio_enviado_em,
  coalesce((retr.r->>'subtotal')::numeric(10,2), a.subtotal) as subtotal,
  coalesce((retr.r->>'qtd_pecas')::int, a.qtd_pecas) as qtd_pecas,
  coalesce((retr.r->>'qtd_linhas')::int, a.qtd_linhas) as qtd_linhas, a.qtd_encontradas, a.qtd_problemas,
  a.qtd_conferidas, a.qtd_etiquetadas, a.qtd_bipadas, coalesce(retr.r->'fotos', a.fotos) as fotos,
  coalesce((retr.r->>'desconto')::numeric(10,2), (case when fx.v is not null then a.subtotal-fx.v-pix.v else d.desconto+cb.v end)::numeric(10,2))                                                     as desconto,
  coalesce((retr.r->>'frete_cobrado')::numeric(10,2), d.frete_na_conta) as frete_na_conta,
  d.fase,
  -- Pedido da Shopify: o que a Shopify cobrou (valor atual) + diferença das trocas - peças que a cliente
  -- tirou depois de pagar. Venda manual: soma das peças.
  coalesce((retr.r->>'total')::numeric(10,2), tot.v)                                                                                  as total,
  coalesce((retr.r->>'valor_pecas_com_desconto')::numeric(10,2), coalesce(fx.v,a.subtotal-d.desconto-cb.v-pix.v)::numeric(10,2))                                as valor_pecas_com_desconto,
  (d.frete_na_conta - p.frete_custo)::numeric(10,2)                                      as frete_diferenca,
  (p.origem <> 'shopify' and p.status = 'enviado' and p.rastreio_enviado_em is null)     as pendente_rastreio,
  pz.prazo                                                                               as prazo,
  ph.horas                                                                               as prazo_horas_uteis,
  -- Colunas novas SEMPRE no fim: create or replace view não deixa mudar a ordem das antigas.
  p.cliente_razao_social,
  p.cliente_ie,
  coalesce((retr.r->>'desconto_pix')::numeric(10,2), pix.v)                                                                                  as desconto_pix,
  p.frete_original,
  p.desconto_frete,
  ap.pendente                                                                         as acerto_pendente,
  dev.v                                                                                  as a_devolver,
  (case when p.origem = 'shopify' then rem.total else 0 end)::numeric(10,2)              as valor_removido,
  cb.v                                                                                   as troca_coberto,
  ad.qtd                                                                                 as qtd_adicionais,
  sm.valor                                                                               as valor_somado,
  sm.pago                                                                                as valor_pago_somado,
  coalesce((retr.r->>'total_geral')::numeric(10,2), (tot.v + sm.valor)::numeric(10,2))                                                      as total_geral,
  sm.partes,
  p.somar_em,
  p.somada_em,
  -- Total pago: pagamento do pedido + pagamentos das vendas somadas (soma no banco, não na tela).
  (case when mf.legado or p.valor_pago is null then null
        else coalesce(p.valor_pago,0)+sm.pago+mf.valor end)::numeric(10,2)                    as total_pago,
  -- Venda somada: número do pedido principal, para a lista e o Arquivo mostrarem "Somada a ARV-1274".
  (select x.numero from public.pedidos x where x.id = p.somar_em)                        as somada_a_numero,
  public.regras_etapas(jsonb_build_object(
    'status',p.status,'linhas',a.qtd_linhas,'pecas',a.qtd_pecas,'encontradas',a.qtd_encontradas,
    'conferidas',a.qtd_conferidas,'etiquetadas',a.qtd_etiquetadas,'bipadas',a.qtd_bipadas,
    'nota',p.nf_emitida_em,'frete',p.frete_gerado_em,'fornecedor',p.pedido_fornecedor_em,
    'embalado',p.embalado_em,'postado',p.postado_em,'acerto',ap.pendente)) as etapas_permitidas,
  -- V13: valor declarado do pacote inteiro (pedido + vendas somadas), já com descontos e trocas.
  (coalesce((retr.r->>'valor_pecas_com_desconto')::numeric(10,2), coalesce(fx.v,a.subtotal-d.desconto-cb.v-pix.v)::numeric(10,2))
    + sm.valor)::numeric(10,2) as valor_pecas_pacote,
  -- V37/V38: etapa de origem do desvio; desconto sem a cobertura da loja (a cobertura vai à parte em
  -- troca_coberto); o percentual sobre o subtotal; e o motivo dos descontos da Shopify.
  p.etapa_antes_desvio,
  dsc.sem_cobertura as desconto_sem_cobertura,
  dpc.pct as desconto_percentual,
  p.descontos,
  p.frete_peso_g,
  p.responsaveis,
  p.nf_chave
from public.pedidos p
cross join lateral (
  select case when p.status='somada' then p.somada_retrato end as r offset 0
) retr
-- Fator das peças sem preço pago (peças de troca): o da troca mais recente.
cross join lateral (
  select case when p.origem = 'shopify'
              then coalesce((select t.fator_desconto from public.trocas t
                              where t.pedido_id = p.id order by t.created_at desc limit 1), 1)
              else 1 end as f
  offset 0
) fr
cross join lateral (
  select
    coalesce(sum(i.qtd * coalesce(i.preco, 0)) filter (where not i.adicional), 0)::numeric(10,2) as subtotal,
    coalesce(sum(i.qtd), 0)::int                                                           as qtd_pecas,
    count(i.id)::int                                                                       as qtd_linhas,
    (count(i.id) filter (where i.status = 'encontrado'))::int                              as qtd_encontradas,
    (count(i.id) filter (where i.status in ('falta', 'defeito')))::int                     as qtd_problemas,
    (count(i.id) filter (where i.status = 'encontrado' and i.conferido_em is not null))::int as qtd_conferidas,
    (count(i.id) filter (where i.status = 'encontrado' and i.etiquetado_em is not null))::int as qtd_etiquetadas,
    coalesce(sum(i.qtd_bipada), 0)::int                                                    as qtd_bipadas,
    coalesce((
      select jsonb_agg(f.foto_url)
      from (select x.foto_url from public.pedido_itens x
            where x.pedido_id = p.id and x.status <> 'removido' and x.foto_url is not null
            order by x.ordem limit 3) f
    ), '[]'::jsonb)                                                                        as fotos,
    (count(i.preco_pago) filter (where not i.adicional))::int                              as n_pago,
    coalesce(sum(coalesce(i.valor_pago_linha,round(i.qtd * coalesce(i.preco_pago, coalesce(i.preco, 0) * fr.f), 2))) filter (where not i.adicional), 0) as pago_vivo
  from public.pedido_itens i
  where i.pedido_id = p.id and i.status <> 'removido'
) a
cross join lateral (
  select
    -- Shopify com preço pago por linha: desconto = peças vivas a preço cheio - o que a cliente pagou por elas
    -- (assim subtotal - desconto + frete = total). Sem preço pago, vale o desconto registrado.
    (case when p.origem = 'shopify' and a.n_pago > 0
          then greatest(0, a.subtotal - a.pago_vivo)
          else least(a.subtotal, case p.desconto_tipo
            when 'percentual' then round(a.subtotal * coalesce(p.desconto_valor, 0) / 100, 2)
            when 'valor'      then coalesce(p.desconto_valor, 0)
            else 0 end) end)::numeric(10,2)                                                as desconto,
    (case when p.frete_pago_por = 'cliente' then coalesce(p.frete_cobrado, 0) else 0 end)::numeric(10,2) as frete_na_conta,
    case
      when p.status in ('em_aberto', 'aguardando_pagamento') then 'venda'
      when p.status in ('enviado', 'cancelado', 'perdida', 'somada') then 'arquivo'
      else 'expedicao' end                                                                 as fase
  offset 0
) d

cross join lateral (
  select coalesce(sum(li.valor_liquido),0)::numeric(10,2) as total,
    coalesce(sum(li.valor_liquido) filter(where i.devolvido_em is null),0)::numeric(10,2) as pendente,
    (count(*) filter(where i.devolvido_em is null))::int as n_pendente
  from public.pedido_itens i join public.v_item_liquido li on li.id=i.id
  where i.pedido_id=p.id and not i.adicional and i.status='removido' and i.observacao='cliente desistiu'
    and p.pago_em is not null and i.removido_em>=p.pago_em and i.reembolsado_shopify_em is null
) rem
cross join lateral (
  select coalesce(sum(tp.resultado_diferenca),0) as dif,
    coalesce(sum(tp.resultado_diferenca) filter (where not (coalesce(p.financeiro_retrato->'trocas','[]'::jsonb) ? tp.id::text)),0) as dif_nova
  from public.troca_pecas tp join public.trocas t on t.id=tp.troca_id
  join public.pedido_itens i on i.id=tp.item_id
  where t.pedido_id=p.id and tp.concluida_em is not null and t.status<>'cancelada' and not i.adicional
) sh
cross join lateral (
  select coalesce(sum(coberto),0)::numeric(10,2) as v from public.v_cobertura_troca_peca
  where pedido_id=p.id and venda_origem_id is null
  offset 0
) cb
cross join lateral (
  -- Peças adicionais (vieram de uma venda somada): só a quantidade; o dinheiro delas fica nas partes.
  select coalesce(sum(i.qtd), 0)::int as qtd
  from public.pedido_itens i
  where i.pedido_id = p.id and i.adicional and i.status <> 'removido'
) ad
cross join lateral (
  -- Vendas somadas a este pedido (uma linha por venda, em ordem de pagamento).
  select
    coalesce(sum(pv.valor_atual), 0)::numeric(10,2) as valor,
    coalesce(sum(s.valor_pago), 0)::numeric(10,2)   as pago,
    coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'numero', s.numero, 'pago_em', s.pago_em, 'forma_pagamento', s.forma_pagamento,
        'valor_pago', s.valor_pago, 'somada_valor', pv.valor_atual,
        'origem', s.origem, 'pedido_somado', (s.somada_status_anterior is not null),
        'qtd_pecas', (select coalesce(sum(x.qtd), 0)::int from public.pedido_itens x
                       where x.venda_origem_id = s.id and x.pedido_id = p.id and x.status <> 'removido'))
      order by s.somada_em, s.numero), '[]'::jsonb) as partes
  from public.pedidos s join public.v_parte_somada pv on pv.venda_id=s.id
  where s.somar_em = p.id and s.somada_em is not null
) sm
cross join lateral (
  select case when p.origem='whatsapp' and p.financeiro_retrato is not null then
    (p.financeiro_retrato->>'mercadorias')::numeric + sh.dif_nova
    - (cb.v-(p.financeiro_retrato->>'cobertura')::numeric)
    - (rem.total-(p.financeiro_retrato->>'retirado')::numeric) end as v offset 0
) fx
cross join lateral (
  -- Pix: 10% sobre o valor cheio das peças (frete fora), somado ao desconto/cupom existente.
  -- Só vendas do WhatsApp pagas no Pix; nunca passa do que sobra depois do desconto.
  select case when p.origem = 'whatsapp' and p.forma_pagamento = 'Pix'
              then least(round(a.subtotal * 0.10, 2), a.subtotal - d.desconto,
                case when fx.v is not null then greatest(0,a.subtotal-fx.v) else a.subtotal end)
              else 0 end::numeric(10,2) as v
  offset 0
) pix
cross join lateral (
  select (case when fx.v is not null then fx.v + d.frete_na_conta
               when p.origem = 'shopify' and p.valor_total is not null
               then p.valor_total + sh.dif - rem.total - cb.v
               else a.subtotal - d.desconto - cb.v - pix.v + d.frete_na_conta end)::numeric(10,2) as v
  offset 0
) tot
cross join lateral (
  select coalesce((select sum(valor) from public.movimentos_financeiros where pedido_id=p.id),0) as valor,
    exists(select 1 from public.trocas t where t.pedido_id=p.id and t.status<>'cancelada'
      and not t.acerto_controle_novo and t.acerto_status in ('recebido','credito_registrado')) as legado
  offset 0
) mf
cross join lateral (
  select coalesce(sum(li.valor_liquido),0) as pendente,count(*)::int as n_pendente
  from public.pedido_itens i join public.v_item_liquido li on li.id=i.id
  join public.pedidos origem on origem.id=i.venda_origem_id
  where i.pedido_id=p.id and i.adicional and i.status='removido' and i.observacao='cliente desistiu'
    and origem.pago_em is not null and i.removido_em>=origem.pago_em
    and i.devolvido_em is null and i.reembolsado_shopify_em is null
) ra
cross join lateral (
  select case when p.valor_pago is not null and not mf.legado then p.valor_pago+sm.pago+mf.valor end as disponivel
  offset 0
) caixa
cross join lateral (
  -- Só reserva a retirada efetiva: outros créditos continuam no acerto final, sem dupla devolução.
  select (case when p.status in ('perdida','somada') or caixa.disponivel is null
                    or caixa.disponivel<0 or tot.v+sm.valor<0 then 0
    when rem.n_pendente+ra.n_pendente>0 then
      least(rem.pendente+ra.pendente,caixa.disponivel,greatest(0,caixa.disponivel-tot.v-sm.valor))
    else 0 end)::numeric(10,2) as v
  offset 0
) dev
cross join lateral (
  select (exists (select 1 from public.trocas ta where ta.pedido_id=p.id
                  and ta.status<>'cancelada' and ta.acerto_status='pendente') or dev.v>0) as pendente offset 0
) ap
cross join lateral (
  select case when d.fase = 'expedicao' then public.prazo_envio(p.pago_em) end as prazo
  offset 0
) pz
cross join lateral (
  select case when pz.prazo > now() then public.horas_uteis(now(), pz.prazo) end as horas
  offset 0
) ph
cross join lateral (
  select greatest(0, coalesce((retr.r->>'desconto')::numeric(10,2),
      (case when fx.v is not null then a.subtotal-fx.v-pix.v else d.desconto+cb.v end)::numeric(10,2)) - cb.v)::numeric(10,2) as sem_cobertura,
    coalesce((retr.r->>'subtotal')::numeric(10,2), a.subtotal) as base
  offset 0
) dsc
cross join lateral (
  select (case when dsc.base > 0 then round(dsc.sem_cobertura * 100 / dsc.base, 1) end)::numeric(5,1) as pct offset 0
) dpc;


revoke all on public.v_pedidos from anon;
grant select on public.v_pedidos to authenticated;
grant select on public.v_pedidos to service_role;

-- somar_pedido ------------------------------------------------------------------------------------------------------
create or replace function public.somar_pedido(p_pedido uuid, p_principal uuid) returns void
language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  s  public.pedidos%rowtype;
  pr public.pedidos%rowtype;
  vv record;
  v_fator numeric;
  v_base int;
  v_quem text := public.usuario_atual_email();
  v_esteira text[] := array['novo','separacao','avisar_cliente','aguardando_cliente','conferencia','bipagem',
                            'faturamento','embalagem','frete','pronto_envio'];
begin
  perform public.exigir_gestor();
  if p_pedido is null or p_principal is null then
    raise exception 'Escolha o pedido que será somado e o pedido principal.';
  end if;
  if p_pedido = p_principal then
    raise exception 'Escolha outro pedido: um pedido não pode ser somado a ele mesmo.';
  end if;
  perform 1 from public.pedidos where id in (p_pedido, p_principal) order by id for update;
  select * into s from public.pedidos where id = p_pedido and excluido_em is null;
  if not found then raise exception 'Pedido não encontrado'; end if;
  select * into pr from public.pedidos where id = p_principal and excluido_em is null;
  if not found then raise exception 'Pedido principal não encontrado'; end if;

  if s.status = 'somada' then raise exception 'O pedido % já foi somado a outro pedido.', s.numero; end if;
  if s.status <> all (v_esteira) or s.pago_em is null then
    raise exception 'O pedido % precisa estar pago e na esteira para ser somado (está %).', s.numero, s.status;
  end if;
  if pr.status = 'somada' then raise exception 'O pedido % já foi somado a outro pedido: escolha o principal dele.', pr.numero; end if;
  if pr.status <> all (v_esteira) or pr.pago_em is null then
    raise exception 'O pedido % precisa estar pago e na esteira para receber peças (está %).', pr.numero, pr.status;
  end if;
  if pr.postado_em is not null then raise exception 'O pedido % já foi postado: não aceita mais peças.', pr.numero; end if;
  if s.postado_em is not null or s.rastreio is not null then
    raise exception 'O pedido % já foi postado ou tem rastreio: não dá para somar.', s.numero;
  end if;
  if s.nf_emitida_em is not null or s.nf_chave is not null then
    raise exception 'O pedido % já tem nota fiscal emitida: não dá para somar.', s.numero;
  end if;
  if s.embalado_em is not null or s.frete_gerado_em is not null then
    raise exception 'O pedido % já foi embalado ou teve o frete gerado: não dá para somar.', s.numero;
  end if;
  if exists (select 1 from public.pedidos x where x.somar_em = s.id and x.somada_em is not null) then
    raise exception 'O pedido % já tem pedidos somados a ele. Desfaça essas somas antes (ou some no principal).', s.numero;
  end if;
  if exists (select 1 from public.trocas t where t.pedido_id = s.id and t.status <> 'cancelada') then
    raise exception 'O pedido % tem troca. Conclua ou cancele a troca antes de somar.', s.numero;
  end if;
  if exists (select 1 from public.movimentos_financeiros m where m.pedido_id = s.id)
     or exists (select 1 from public.creditos_cliente c where c.pedido_id = s.id)
     or coalesce((public.acerto_operacional(s.id)->>'pendente')::boolean, false) then
    raise exception 'O pedido % tem acerto, devolução ou crédito. Resolva antes de somar.', s.numero;
  end if;
  if not exists (select 1 from public.pedido_itens where pedido_id = s.id and status <> 'removido') then
    raise exception 'O pedido % não tem peças para somar.', s.numero;
  end if;

  -- Retrato do que a cliente pagou no pedido somado, antes de mudar qualquer coisa.
  select total, valor_pecas_com_desconto, subtotal, qtd_pecas, qtd_linhas, fotos into vv
    from public.v_pedidos where id = s.id;
  v_fator := case when coalesce(vv.subtotal, 0) > 0 then vv.valor_pecas_com_desconto / vv.subtotal else 1 end;

  -- A nota e o frete do principal eram só das peças antigas: saem (o gatilho dos documentos recua a etapa).
  update public.pedidos
     set nf_emitida_em = null, pedido_fornecedor_em = null, embalado_em = null, frete_gerado_em = null, frete_peso_g = null
   where id = pr.id and (nf_emitida_em is not null or pedido_fornecedor_em is not null
                         or embalado_em is not null or frete_gerado_em is not null);

  perform set_config('arvenne.somar_pedido', '1', true);
  update public.pedidos
     set status = 'somada', somar_em = pr.id, somada_em = now(), somada_valor = vv.total,
         somada_status_anterior = s.status, somada_etapa_desvio = s.etapa_antes_desvio,
         somada_retrato = public.romaneio_publico(s.token_publico) || jsonb_build_object(
           'qtd_pecas', vv.qtd_pecas, 'qtd_linhas', vv.qtd_linhas, 'fotos', vv.fotos,
           'valor_pecas_com_desconto', vv.valor_pecas_com_desconto)
   where id = s.id;

  select coalesce(max(ordem), 0) into v_base from public.pedido_itens where pedido_id = pr.id;
  -- lote: o gatilho das peças não reavalia a etapa; avancar_pecas faz isso logo abaixo, uma vez só.
  perform set_config('arvenne.lote', '1', true);
  with mover as (
    select id, row_number() over (order by ordem, created_at) as n
    from public.pedido_itens where pedido_id = s.id and status <> 'removido'
  )
  update public.pedido_itens i
     set pedido_id = pr.id, adicional = true, venda_origem_id = s.id, ordem_origem = i.ordem, ordem = v_base + m.n,
         preco_pago = case when i.valor_pago_linha is null
                           then coalesce(i.preco_pago, round(coalesce(i.preco, 0) * v_fator, 2)) else i.preco_pago end
    from mover m
   where i.id = m.id;
  perform set_config('arvenne.lote', '', true);
  perform set_config('arvenne.somar_pedido', '', true);

  -- O principal fica na etapa da peça mais atrasada (duas passadas: peça em falta sem pendente leva ao aviso).
  perform public.avancar_pecas(pr.id);
  perform public.avancar_pecas(pr.id);

  insert into public.pedido_eventos (pedido_id, tipo, texto, usuario_email)
  values (pr.id, 'venda_somada', 'Pedido ' || s.numero || ' somado a este pedido.', v_quem),
         (s.id, 'venda_somada', 'Somado ao pedido ' || pr.numero || '.', v_quem);
end $$;
revoke all on function public.somar_pedido(uuid, uuid) from public, anon;
grant execute on function public.somar_pedido(uuid, uuid) to authenticated;

-- desfazer_soma -----------------------------------------------------------------------------------------------------
create or replace function public.desfazer_soma(p_pedido uuid) returns void
language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  s  public.pedidos%rowtype;
  pr public.pedidos%rowtype;
  v_quem text := public.usuario_atual_email();
  v_esteira text[] := array['novo','separacao','avisar_cliente','aguardando_cliente','conferencia','bipagem',
                            'faturamento','embalagem','frete','pronto_envio'];
begin
  perform public.exigir_gestor();
  select * into s from public.pedidos where id = p_pedido and excluido_em is null for update;
  if not found then raise exception 'Pedido não encontrado'; end if;
  if s.status <> 'somada' or s.somada_status_anterior is null or s.somar_em is null then
    raise exception 'Só dá para desfazer a soma de um pedido somado por "Somar a outro pedido".';
  end if;
  select * into pr from public.pedidos where id = s.somar_em and excluido_em is null for update;
  if not found then raise exception 'Pedido principal não encontrado'; end if;
  if pr.status <> all (v_esteira) or pr.postado_em is not null then
    raise exception 'O pedido principal % já foi postado ou está %: a soma não pode mais ser desfeita.', pr.numero, pr.status;
  end if;
  if exists (select 1 from public.troca_pecas tp join public.trocas t on t.id = tp.troca_id
             join public.pedido_itens i on i.id = tp.item_id
             where i.venda_origem_id = s.id and t.status <> 'cancelada') then
    raise exception 'Há troca nas peças do pedido %. Conclua ou cancele a troca antes de desfazer a soma.', s.numero;
  end if;

  -- As peças do principal mudam de novo: a nota e o frete dele saem (o gatilho dos documentos recua a etapa).
  update public.pedidos
     set nf_emitida_em = null, pedido_fornecedor_em = null, embalado_em = null, frete_gerado_em = null, frete_peso_g = null
   where id = pr.id and (nf_emitida_em is not null or pedido_fornecedor_em is not null
                         or embalado_em is not null or frete_gerado_em is not null);

  perform set_config('arvenne.somar_pedido', '1', true);
  update public.pedidos
     set status = s.somada_status_anterior, somar_em = null, somada_em = null, somada_valor = null,
         somada_retrato = null, somada_status_anterior = null, somada_etapa_desvio = null
   where id = s.id;
  if s.somada_etapa_desvio is not null then
    update public.pedidos set etapa_antes_desvio = s.somada_etapa_desvio where id = s.id;
  end if;
  perform set_config('arvenne.lote', '1', true);
  update public.pedido_itens
     set pedido_id = s.id, adicional = false, venda_origem_id = null, ordem = coalesce(ordem_origem, ordem), ordem_origem = null
   where venda_origem_id = s.id and pedido_id = pr.id;
  perform set_config('arvenne.lote', '', true);
  perform set_config('arvenne.somar_pedido', '', true);

  -- Cada um volta para a etapa da peça mais atrasada dele.
  if (select status from public.pedidos where id = s.id) in ('avisar_cliente', 'aguardando_cliente') then
    perform public.sair_do_desvio(s.id);
  else
    perform public.avancar_pecas(s.id);
    perform public.avancar_pecas(s.id);
  end if;
  if (select status from public.pedidos where id = pr.id) in ('avisar_cliente', 'aguardando_cliente') then
    perform public.sair_do_desvio(pr.id);
  else
    perform public.avancar_pecas(pr.id);
    perform public.avancar_pecas(pr.id);
  end if;

  insert into public.pedido_eventos (pedido_id, tipo, texto, usuario_email)
  values (pr.id, 'nota', 'Soma desfeita: o pedido ' || s.numero || ' voltou a ser um pedido separado.', v_quem),
         (s.id, 'nota', 'Soma desfeita: voltou a ser um pedido separado (estava somado ao ' || pr.numero || ').', v_quem);
end $$;
revoke all on function public.desfazer_soma(uuid) from public, anon;
grant execute on function public.desfazer_soma(uuid) to authenticated;
