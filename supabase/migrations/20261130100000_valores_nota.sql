-- Valores da nota fiscal, passo a passo (30/11/2026). A tela da etapa Nota fiscal só exibe; toda a conta é daqui.
--   nota:     os 4 campos do Bling (Total Produtos, Valor do Frete, Desconto, Total da Nota) das peças que vão no pacote.
--             Desconto = Produtos + Frete - Total: o desconto inteiro do pedido (cupom, Pix, BLACK, trocas) num número só.
--   original: o pedido como foi pago (só quando algo mudou depois do pagamento).
--   saiu / entrou / partes: o que mudou depois do pagamento (trocas, crédito, desistência, vendas somadas). Peça que
--             entrou e depois saiu aparece nas duas listas: original - saiu + entrou = o que vai no pacote.
--   diferenca e suspeitas: as peças que vão no pacote não batem com o que foi cobrado (ex.: ARV-1308, peça trocada que
--             voltou para o pedido sem desfazer a troca). A tela avisa em amarelo e mostra as peças suspeitas.
-- Security invoker: a RLS de v_pedidos e das tabelas vale (quem não vê o pedido recebe null).
create or replace function public.valores_nota(p_pedido uuid)
returns jsonb
language plpgsql stable security invoker set search_path to 'public', 'pg_temp' as $$
declare
  v public.v_pedidos%rowtype;
  p public.pedidos%rowtype;
  v_produtos numeric;
  v_qtd integer;
  v_orig_produtos numeric;
  v_orig_qtd integer;
  v_orig_total numeric;
  v_saiu jsonb;
  v_entrou jsonb;
  v_suspeitas jsonb;
  v_original jsonb;
begin
  -- Peça original = já estava no pedido quando foi pago: Shopify, veio da Shopify; venda, não veio de troca nem de venda somada.
  select * into v from public.v_pedidos where id = p_pedido;
  if not found then return null; end if;
  select * into p from public.pedidos where id = p_pedido;

  -- Peças que vão no pacote (inclui as das vendas somadas): preço cheio.
  select coalesce(sum(i.qtd * coalesce(i.preco, 0)), 0), coalesce(sum(i.qtd), 0)::int
    into v_produtos, v_qtd
    from public.pedido_itens i where i.pedido_id = p_pedido and i.status <> 'removido';

  select coalesce(jsonb_agg(jsonb_build_object(
      'sku', i.sku, 'nome', i.nome, 'variante', i.variante, 'foto_url', i.foto_url, 'qtd', i.qtd,
      'valor', (i.qtd * coalesce(i.preco, 0))::numeric(10,2),
      'motivo', case when i.observacao ilike 'crédito%' then 'credito'
                     when i.observacao ilike 'trocada por%' then 'troca'
                     when i.observacao = 'cliente desistiu' then 'desistiu'
                     else 'outro' end,
      'texto', i.observacao) order by i.ordem, i.id), '[]'::jsonb)
    into v_saiu
    from public.pedido_itens i cross join lateral (select (not i.adicional and i.troca_peca_origem_id is null
      and case when p.origem = 'shopify' then i.shopify_line_id is not null
               else true end) as original) n
   where i.pedido_id = p_pedido and not i.adicional and i.status = 'removido' and p.pago_em is not null and i.removido_em >= p.pago_em;

  select coalesce(jsonb_agg(jsonb_build_object(
      'sku', i.sku, 'nome', i.nome, 'variante', i.variante, 'foto_url', i.foto_url, 'qtd', i.qtd,
      'valor', (i.qtd * coalesce(i.preco, 0))::numeric(10,2), 'texto', i.observacao,
      'saiu_depois', i.status = 'removido') order by i.ordem, i.id), '[]'::jsonb)
    into v_entrou
    from public.pedido_itens i cross join lateral (select (not i.adicional and i.troca_peca_origem_id is null
      and case when p.origem = 'shopify' then i.shopify_line_id is not null
               else true end) as original) n
   where i.pedido_id = p_pedido and not n.original and not i.adicional and p.pago_em is not null
     and (i.status <> 'removido' or i.removido_em >= p.pago_em);

  -- Peça que saiu numa troca concluída e continua no pacote: a troca já tirou o valor dela da conta.
  select coalesce(jsonb_agg(distinct jsonb_build_object(
      'sku', i.sku, 'nome', i.nome, 'variante', i.variante, 'foto_url', i.foto_url, 'qtd', i.qtd,
      'valor', (i.qtd * coalesce(i.preco, 0))::numeric(10,2))), '[]'::jsonb)
    into v_suspeitas
    from public.troca_pecas tp join public.trocas t on t.id = tp.troca_id
    join public.pedido_itens i on i.id = tp.item_id
   where t.pedido_id = p_pedido and t.status <> 'cancelada' and tp.concluida_em is not null
     and i.status <> 'removido';

  v_orig_total := case when p.origem = 'shopify' then p.valor_total else p.valor_pago end;
  if p.pago_em is not null and v_orig_total is not null
     and (jsonb_array_length(v_saiu) > 0 or jsonb_array_length(v_entrou) > 0 or jsonb_array_length(coalesce(v.partes, '[]')) > 0) then
    select coalesce(sum(i.qtd * coalesce(i.preco, 0)), 0), coalesce(sum(i.qtd), 0)::int
      into v_orig_produtos, v_orig_qtd
      from public.pedido_itens i cross join lateral (select (not i.adicional and i.troca_peca_origem_id is null
      and case when p.origem = 'shopify' then i.shopify_line_id is not null
               else true end) as original) n
     where i.pedido_id = p_pedido and n.original and (i.status <> 'removido' or i.removido_em >= p.pago_em);
    v_original := jsonb_build_object(
      'qtd_pecas', v_orig_qtd,
      'produtos', v_orig_produtos::numeric(10,2),
      'frete', coalesce(v.frete_na_conta, 0),
      'desconto', greatest(0, v_orig_produtos + coalesce(v.frete_na_conta, 0) - v_orig_total)::numeric(10,2),
      'total', v_orig_total::numeric(10,2));
  end if;

  return jsonb_build_object(
    'nota', jsonb_build_object(
      'qtd_pecas', v_qtd,
      'produtos', v_produtos::numeric(10,2),
      'frete', coalesce(v.frete_na_conta, 0),
      'desconto', greatest(0, v_produtos + coalesce(v.frete_na_conta, 0) - coalesce(v.total_geral, 0))::numeric(10,2),
      'total', coalesce(v.total_geral, 0),
      'frete_pago_por', p.frete_pago_por),
    'original', v_original,
    'saiu', v_saiu,
    'saiu_qtd', (select coalesce(sum((x->>'qtd')::int), 0) from jsonb_array_elements(v_saiu) x),
    'saiu_total', (select coalesce(sum((x->>'valor')::numeric), 0)::numeric(10,2) from jsonb_array_elements(v_saiu) x),
    'entrou', v_entrou,
    'entrou_qtd', (select coalesce(sum((x->>'qtd')::int), 0) from jsonb_array_elements(v_entrou) x),
    'entrou_total', (select coalesce(sum((x->>'valor')::numeric), 0)::numeric(10,2) from jsonb_array_elements(v_entrou) x),
    'partes', coalesce((select jsonb_agg(jsonb_build_object('numero', x->>'numero', 'qtd_pecas', (x->>'qtd_pecas')::int,
                          'valor', (x->>'somada_valor')::numeric)) from jsonb_array_elements(v.partes) x), '[]'::jsonb),
    'pago', v.total_pago,
    -- Positivo: a cliente ainda deve; negativo: a loja devolve.
    'acerto', case when v.total_pago is null then null else (coalesce(v.total_geral, 0) - v.total_pago)::numeric(10,2) end,
    -- Peças com desconto + frete da cliente contra o total cobrado (só o pedido; as vendas somadas têm conta própria).
    'diferenca', (coalesce(v.valor_pecas_com_desconto, 0) + coalesce(v.frete_na_conta, 0) - coalesce(v.total, 0))::numeric(10,2),
    'suspeitas', v_suspeitas);
end $$;
revoke all on function public.valores_nota(uuid) from public, anon;
grant execute on function public.valores_nota(uuid) to authenticated, service_role;
