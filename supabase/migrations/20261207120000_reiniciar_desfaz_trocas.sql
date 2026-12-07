-- Reiniciar o pedido do zero (07/12/2026): volta ao estado em que chegou (Shopify/WhatsApp) MESMO com trocas concluídas,
-- desde que nenhum dinheiro tenha se movido de verdade. Caso real: ARV-1341 (3 trocas, 2 créditos abertos, 1 ocorrência).
--
-- Bloqueia (mensagem clara, nada é feito) se: peça devolvida ou reembolsada na Shopify; crédito reembolsado ou usado
-- (deste pedido) ou crédito de outra compra usado neste pedido; diferença de troca já recebida (acerto 'recebido' ou movimento
-- troca_recebida sem estorno); devolução registrada; acerto de troca anterior ao controle de movimentos.
-- Se não bloqueou, desfaz tudo na mesma transação e na ordem certa para os gatilhos:
--   1. acertos de crédito voltam para 'sem_diferenca' (o gatilho estorna o movimento e cancela o crédito; nada é apagado);
--   2. sobra de movimento de troca sem estorno recebe estorno; créditos ainda abertos são cancelados;
--   3. trocas (concluídas ou em andamento) viram 'cancelada' (saem de todas as contas) e o pedido solta o acerto_troca_id;
--   4. peças que entraram por troca ficam 'removido'; as originais removidas (menos "removida na venda") voltam 'pendente';
--   5. ocorrências do pedido são anuladas (decisão do Gustavo: o reinício do zero as anula; ficam guardadas).
-- Com troca concluída ou ocorrência a anular, só o gestor reinicia do zero. Reiniciar uma etapa (p_tudo = false) não muda.
-- A função passa a ser security definer (precisa estornar movimento, cancelar crédito e anular ocorrência, que a pessoa comum não
-- escreve); exigir_pedido() no começo mantém o mesmo alcance de antes (a RLS do pedido).
create or replace function public.reiniciar_pedido(p_pedido uuid, p_etapa text, p_tudo boolean) returns void
language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  v_etapas text[] := case when p_tudo
    then array['novo', 'separacao', 'avisar_cliente', 'aguardando_cliente', 'conferencia',
               'bipagem', 'faturamento', 'embalagem', 'pronto_envio', 'enviar_rastreio']
    else array[p_etapa] end;
  v_pecas boolean := v_etapas && array['novo', 'separacao', 'avisar_cliente', 'aguardando_cliente'];
  v_conf  boolean := 'conferencia' = any(v_etapas);
  v_bip   boolean := 'bipagem' = any(v_etapas);
  v_fat   boolean := 'faturamento' = any(v_etapas);
  v_emb   boolean := 'embalagem' = any(v_etapas);
  v_frete boolean := 'embalagem' = any(v_etapas) or 'frete' = any(v_etapas); -- a etapa é uma só: embalagem e frete
  v_post  boolean := 'pronto_envio' = any(v_etapas);
  v_rast  boolean := 'enviar_rastreio' = any(v_etapas);
  v_trocas int := 0;
  v_ocorr int := 0;
  m record;
  v_texto text;
begin
  perform public.exigir_pedido(p_pedido);
  perform 1 from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido não encontrado'; end if;

  if p_tudo then
    -- Dinheiro que já se moveu: não dá para desfazer só pelo app.
    if exists (select 1 from public.pedido_itens where pedido_id=p_pedido
                and (devolvido_em is not null or reembolsado_shopify_em is not null)) then
      raise exception 'Este pedido já teve devolução de dinheiro. Não é possível reiniciar do zero; reinicie apenas a etapa necessária.';
    end if;
    if exists (select 1 from public.creditos_cliente where pedido_id = p_pedido and cancelado_em is null
                and (reembolsado_em is not null or usado_em is not null or usado_pedido_id is not null)) then
      raise exception 'Este pedido já teve um crédito reembolsado ou usado. Não é possível reiniciar do zero; desfaça o reembolso ou o uso do crédito antes, ou reinicie só a etapa necessária.';
    end if;
    if exists (select 1 from public.creditos_cliente where usado_pedido_id = p_pedido and cancelado_em is null) then
      raise exception 'Este pedido usou o crédito de outra compra. Desfaça o uso do crédito antes de reiniciar do zero, ou reinicie só a etapa necessária.';
    end if;
    if exists (select 1 from public.trocas where pedido_id = p_pedido and status <> 'cancelada' and acerto_status = 'recebido')
       or exists (select 1 from public.movimentos_financeiros x where x.pedido_id = p_pedido and x.tipo = 'troca_recebida'
                   and not exists (select 1 from public.movimentos_financeiros e where e.estorna_id = x.id)) then
      raise exception 'A cliente já pagou uma diferença de troca neste pedido. Não é possível reiniciar do zero; desfaça o recebimento no acerto da troca antes, ou reinicie só a etapa necessária.';
    end if;
    if exists (select 1 from public.movimentos_financeiros x where x.pedido_id = p_pedido and x.tipo = 'devolucao'
                and not exists (select 1 from public.movimentos_financeiros e where e.estorna_id = x.id)) then
      raise exception 'Este pedido já teve devolução de dinheiro registrada. Não é possível reiniciar do zero; reinicie apenas a etapa necessária.';
    end if;
    if exists (select 1 from public.trocas where pedido_id = p_pedido and status <> 'cancelada' and not acerto_controle_novo
                and acerto_status in ('recebido', 'credito_registrado')) then
      raise exception 'Este pedido tem um acerto de troca anterior ao controle de movimentos. Confira os valores antes de reiniciar do zero, ou reinicie só a etapa necessária.';
    end if;

    select count(*) into v_trocas from public.trocas where pedido_id = p_pedido and status = 'concluida';
    select count(*) into v_ocorr from public.ocorrencias where pedido_id = p_pedido and anulada_em is null;
    if (v_trocas > 0 or v_ocorr > 0) and not public.sou_gestor() then
      raise exception 'Só o gestor reinicia do zero um pedido com troca concluída ou ocorrência. Reinicie só a etapa necessária ou peça ao gestor.';
    end if;

    -- 1. Acerto de crédito vira "sem diferença": o gatilho estorna o movimento e cancela o crédito (nada é apagado).
    update public.trocas set acerto_status = 'sem_diferenca'
     where pedido_id = p_pedido and status = 'concluida' and acerto_status = 'credito_registrado';
    -- 2. Qualquer movimento de troca que sobrou sem estorno é compensado; créditos ainda abertos são cancelados.
    for m in select x.id, x.troca_id, x.valor from public.movimentos_financeiros x
              where x.pedido_id = p_pedido and x.tipo in ('troca_credito', 'troca_recebida')
                and not exists (select 1 from public.movimentos_financeiros e where e.estorna_id = x.id)
              order by x.id loop
      insert into public.movimentos_financeiros (pedido_id, troca_id, tipo, valor, estorna_id, usuario_email)
      values (p_pedido, m.troca_id, 'estorno', -m.valor, m.id, public.usuario_atual_email());
    end loop;
    update public.creditos_cliente set cancelado_em = now() where pedido_id = p_pedido and cancelado_em is null;
    -- 3. Trocas canceladas ANTES de mexer nas peças (assim a reconciliação do acerto não acha troca concluída).
    update public.trocas set status = 'cancelada' where pedido_id = p_pedido and status <> 'cancelada';
    update public.pedidos set acerto_troca_id = null where id = p_pedido and acerto_troca_id is not null;
    -- 4. Peças: as que entraram por troca saem; as originais removidas voltam (menos "removida na venda").
    update public.pedido_itens set status = 'removido'
     where pedido_id = p_pedido and status <> 'removido'
       and (observacao like 'troca de%' or troca_peca_origem_id is not null);
    update public.pedido_itens
       set status = 'pendente', observacao = null, conferido_em = null, etiquetado_em = null,
           etiqueta_previa = false, qtd_bipada = 0, bipado_em = null
     where pedido_id = p_pedido and status = 'removido' and troca_peca_origem_id is null
       and (observacao is null or (observacao not like 'troca de%' and observacao <> 'removida na venda'));
    -- 5. Ocorrências do pedido são anuladas (continuam guardadas).
    update public.ocorrencias set anulada_em = now(), anulada_por = public.registrado_por_atual()
     where pedido_id = p_pedido and anulada_em is null;
  end if;

  update pedido_itens set
      status          = case when v_pecas then 'pendente' else status end,
      conferido_em    = case when v_pecas or v_conf then null else conferido_em end,
      etiquetado_em   = case when v_pecas or v_conf then null else etiquetado_em end,
      etiqueta_previa = case when v_pecas or v_conf then false else etiqueta_previa end,
      qtd_bipada      = case when v_pecas or v_bip then 0 else qtd_bipada end,
      bipado_em       = case when v_pecas or v_bip then null else bipado_em end
   where pedido_id = p_pedido and status <> 'removido'
     and (v_pecas or v_conf or v_bip);
  update pedidos set
      nf_emitida_em        = case when v_fat then null else nf_emitida_em end,
      frete_gerado_em      = case when v_frete then null else frete_gerado_em end,
      frete_peso_g         = case when v_frete then null else frete_peso_g end,
      pedido_fornecedor_em = case when v_fat then null else pedido_fornecedor_em end,
      embalado_em          = case when v_emb then null else embalado_em end,
      postado_em           = case when v_post then null else postado_em end,
      rastreio_enviado_em  = case when v_post or v_rast then null else rastreio_enviado_em end,
      status               = case when p_tudo then 'novo' else status end
   where id = p_pedido and (v_fat or v_emb or v_frete or v_post or v_rast or p_tudo);

  v_texto := case when p_tudo then 'pedido inteiro' else 'etapa ' || p_etapa end
    || case when p_tudo and v_trocas > 0 then '; trocas desfeitas' else '' end
    || case when p_tudo and v_ocorr > 0 then '; ocorrências anuladas' else '' end;
  insert into pedido_eventos (pedido_id, tipo, de, texto, usuario_email)
  values (p_pedido, 'reiniciado', p_etapa, v_texto, usuario_atual_email());
end $$;
revoke all on function public.reiniciar_pedido(uuid, text, boolean) from public, anon;
grant execute on function public.reiniciar_pedido(uuid, text, boolean) to authenticated;
