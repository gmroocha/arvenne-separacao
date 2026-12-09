// GERADO por npm run tipos:local a partir das migrations posteriores a 20261124110000.
// Não editar à mão. O arquivo database.types.ts é gerado pelo Supabase CLI.
import type { Database as Remoto, Json } from './database.types'

type Adicoes = {
  Tables: {
    bling_codigos: {
      Row: {
        sku: string
        codigo_bling: string
        atualizado_por: string | null
        atualizado_em: string
      }
      Insert: {
        sku: string
        codigo_bling: string
        atualizado_por?: string | null
        atualizado_em?: string
      }
      Update: {
        sku?: string
        codigo_bling?: string
        atualizado_por?: string | null
        atualizado_em?: string
      }
      Relationships: []
    }
    bling_conexao: {
      Row: {
        id: boolean
        access_token: string | null
        refresh_token: string | null
        expira_em: string | null
        estado_oauth: string | null
        estado_expira: string | null
        contato_id: number | null
        contato_nome: string | null
        conectado_por: string | null
        conectado_em: string | null
      }
      Insert: {
        id?: boolean
        access_token?: string | null
        refresh_token?: string | null
        expira_em?: string | null
        estado_oauth?: string | null
        estado_expira?: string | null
        contato_id?: number | null
        contato_nome?: string | null
        conectado_por?: string | null
        conectado_em?: string | null
      }
      Update: {
        id?: boolean
        access_token?: string | null
        refresh_token?: string | null
        expira_em?: string | null
        estado_oauth?: string | null
        estado_expira?: string | null
        contato_id?: number | null
        contato_nome?: string | null
        conectado_por?: string | null
        conectado_em?: string | null
      }
      Relationships: []
    }
    bling_pedidos: {
      Row: {
        id: string
        pedido_id: string | null
        bling_id: number
        bling_numero: string | null
        itens: Json
        total: number
        criado_por: string | null
        criado_em: string
      }
      Insert: {
        id?: string
        pedido_id?: string | null
        bling_id: number
        bling_numero?: string | null
        itens?: Json
        total?: number
        criado_por?: string | null
        criado_em?: string
      }
      Update: {
        id?: string
        pedido_id?: string | null
        bling_id?: number
        bling_numero?: string | null
        itens?: Json
        total?: number
        criado_por?: string | null
        criado_em?: string
      }
      Relationships: []
    }
    bling_produtos: {
      Row: {
        codigo: string
        codigo_original: string
        nome: string
        preco: number
        situacao: string
        id_bling: string
        atualizado_em: string
        sumiu_em: string | null
      }
      Insert: {
        codigo: string
        codigo_original: string
        nome?: string
        preco?: number
        situacao?: string
        id_bling?: string
        atualizado_em?: string
        sumiu_em?: string | null
      }
      Update: {
        codigo?: string
        codigo_original?: string
        nome?: string
        preco?: number
        situacao?: string
        id_bling?: string
        atualizado_em?: string
        sumiu_em?: string | null
      }
      Relationships: []
    }
    bling_sincronizacao: {
      Row: {
        id: boolean
        ultima_em: string | null
        total: number
        duracao_ms: number | null
        erro: string | null
        pagina_proxima: number
        ciclo_inicio: string | null
        ciclo_total: number
      }
      Insert: {
        id?: boolean
        ultima_em?: string | null
        total?: number
        duracao_ms?: number | null
        erro?: string | null
        pagina_proxima?: number
        ciclo_inicio?: string | null
        ciclo_total?: number
      }
      Update: {
        id?: boolean
        ultima_em?: string | null
        total?: number
        duracao_ms?: number | null
        erro?: string | null
        pagina_proxima?: number
        ciclo_inicio?: string | null
        ciclo_total?: number
      }
      Relationships: []
    }
    cadastro_config: {
      Row: {
        id: boolean
        modelo: string
        prompt: string
        resolucao: string
        formato: string
        lote_noite: number
      }
      Insert: {
        id?: boolean
        modelo?: string
        prompt?: string
        resolucao?: string
        formato?: string
        lote_noite?: number
      }
      Update: {
        id?: boolean
        modelo?: string
        prompt?: string
        resolucao?: string
        formato?: string
        lote_noite?: number
      }
      Relationships: []
    }
    cadastro_cores: {
      Row: {
        id: string
        nome: string
        sigla: string
        pedra: boolean
        ordem: number
        ativo: boolean
        grupo: string | null
        hex: string | null
        efeito: string | null
      }
      Insert: {
        id?: string
        nome: string
        sigla: string
        pedra?: boolean
        ordem?: number
        ativo?: boolean
        grupo?: string | null
        hex?: string | null
        efeito?: string | null
      }
      Update: {
        id?: string
        nome?: string
        sigla?: string
        pedra?: boolean
        ordem?: number
        ativo?: boolean
        grupo?: string | null
        hex?: string | null
        efeito?: string | null
      }
      Relationships: []
    }
    cadastro_correntes_kit: {
      Row: {
        id: string
        tamanho: string
        codigo: string
        olist_id: string
        preco_venda: number
        preco_custo: number
        ativo: boolean
      }
      Insert: {
        id?: string
        tamanho: string
        codigo: string
        olist_id: string
        preco_venda: number
        preco_custo: number
        ativo?: boolean
      }
      Update: {
        id?: string
        tamanho?: string
        codigo?: string
        olist_id?: string
        preco_venda?: number
        preco_custo?: number
        ativo?: boolean
      }
      Relationships: []
    }
    cadastro_fotos: {
      Row: {
        id: string
        produto_id: string
        tipo: string
        caminho: string
        ordem: number
        modelo: string | null
        creditos: number | null
        situacao: string
        tentativas: number
        erro: string | null
        criado_em: string
        excluido_em: string | null
      }
      Insert: {
        id?: string
        produto_id: string
        tipo: string
        caminho: string
        ordem?: number
        modelo?: string | null
        creditos?: number | null
        situacao?: string
        tentativas?: number
        erro?: string | null
        criado_em?: string
        excluido_em?: string | null
      }
      Update: {
        id?: string
        produto_id?: string
        tipo?: string
        caminho?: string
        ordem?: number
        modelo?: string | null
        creditos?: number | null
        situacao?: string
        tentativas?: number
        erro?: string | null
        criado_em?: string
        excluido_em?: string | null
      }
      Relationships: []
    }
    cadastro_grupos_personalizados: {
      Row: {
        id: string
        nome: string
        criado_em: string
        criado_por: string | null
      }
      Insert: {
        id?: string
        nome: string
        criado_em?: string
        criado_por?: string | null
      }
      Update: {
        id?: string
        nome?: string
        criado_em?: string
        criado_por?: string | null
      }
      Relationships: []
    }
    cadastro_produtos: {
      Row: {
        id: string
        codigo: string
        nome: string
        categoria: string
        multiplicador: number
        situacao: string
        criado_por: string | null
        criado_em: string
        atualizado_em: string
        excluido_em: string | null
        olist_id: string | null
        erro: string | null
        observacao: string | null
        nome_grade: string
        grade_cor: string
        detalhes: Json
        localizacao: string | null
      }
      Insert: {
        id?: string
        codigo: string
        nome: string
        categoria: string
        multiplicador: number
        situacao?: string
        criado_por?: string | null
        criado_em?: string
        atualizado_em?: string
        excluido_em?: string | null
        olist_id?: string | null
        erro?: string | null
        observacao?: string | null
        nome_grade?: string
        grade_cor?: string
        detalhes?: Json
        localizacao?: string | null
      }
      Update: {
        id?: string
        codigo?: string
        nome?: string
        categoria?: string
        multiplicador?: number
        situacao?: string
        criado_por?: string | null
        criado_em?: string
        atualizado_em?: string
        excluido_em?: string | null
        olist_id?: string | null
        erro?: string | null
        observacao?: string | null
        nome_grade?: string
        grade_cor?: string
        detalhes?: Json
        localizacao?: string | null
      }
      Relationships: []
    }
    cadastro_rascunhos: {
      Row: {
        id: string
        dados: Json
        codigo: string | null
        nome: string | null
        criado_por: string | null
        criado_em: string
        atualizado_em: string
        excluido_em: string | null
      }
      Insert: {
        id: string
        dados: Json
        codigo?: string | null
        nome?: string | null
        criado_por?: string | null
        criado_em?: string
        atualizado_em?: string
        excluido_em?: string | null
      }
      Update: {
        id?: string
        dados?: Json
        codigo?: string | null
        nome?: string | null
        criado_por?: string | null
        criado_em?: string
        atualizado_em?: string
        excluido_em?: string | null
      }
      Relationships: []
    }
    cadastro_valores_personalizados: {
      Row: {
        id: string
        grupo_id: string
        valor: string
        codigo: string
        ordem: number
        criado_em: string
      }
      Insert: {
        id?: string
        grupo_id: string
        valor: string
        codigo: string
        ordem?: number
        criado_em?: string
      }
      Update: {
        id?: string
        grupo_id?: string
        valor?: string
        codigo?: string
        ordem?: number
        criado_em?: string
      }
      Relationships: []
    }
    cadastro_variacoes: {
      Row: {
        id: string
        produto_id: string
        cor: string | null
        codigo_cor: string | null
        tamanho: string | null
        codigo: string
        preco_venda_proprio: number | null
        ordem: number
        excluido_em: string | null
        corrente_kit_id: string | null
        multiplicador_proprio: number | null
        atributos: Json
        detalhes: Json
        codigo_proprio: boolean
        referencias: (string)[]
      }
      Insert: {
        id?: string
        produto_id: string
        cor?: string | null
        codigo_cor?: string | null
        tamanho?: string | null
        codigo: string
        preco_venda_proprio?: number | null
        ordem?: number
        excluido_em?: string | null
        corrente_kit_id?: string | null
        multiplicador_proprio?: number | null
        atributos?: Json
        detalhes?: Json
        codigo_proprio?: boolean
        referencias?: (string)[]
      }
      Update: {
        id?: string
        produto_id?: string
        cor?: string | null
        codigo_cor?: string | null
        tamanho?: string | null
        codigo?: string
        preco_venda_proprio?: number | null
        ordem?: number
        excluido_em?: string | null
        corrente_kit_id?: string | null
        multiplicador_proprio?: number | null
        atributos?: Json
        detalhes?: Json
        codigo_proprio?: boolean
        referencias?: (string)[]
      }
      Relationships: []
    }
    clube_modelos: {
      Row: {
        id: string
        nome: string
        foto_url: string | null
        codigo_base: string
        preco: number | null
        ativo: boolean
        created_at: string
        catalogo: string
        live_em: string | null
      }
      Insert: {
        id?: string
        nome: string
        foto_url?: string | null
        codigo_base: string
        preco?: number | null
        ativo?: boolean
        created_at?: string
        catalogo?: string
        live_em?: string | null
      }
      Update: {
        id?: string
        nome?: string
        foto_url?: string | null
        codigo_base?: string
        preco?: number | null
        ativo?: boolean
        created_at?: string
        catalogo?: string
        live_em?: string | null
      }
      Relationships: []
    }
    equipe: {
      Row: {
        id: string
        nome: string
        email: string | null
        ativo: boolean
        created_at: string
        papel: string
        usuario: string | null
        user_id: string | null
      }
      Insert: {
        id?: string
        nome: string
        email?: string | null
        ativo?: boolean
        created_at?: string
        papel?: string
        usuario?: string | null
        user_id?: string | null
      }
      Update: {
        id?: string
        nome?: string
        email?: string | null
        ativo?: boolean
        created_at?: string
        papel?: string
        usuario?: string | null
        user_id?: string | null
      }
      Relationships: []
    }
    metas_etapa: {
      Row: {
        etapa: string
        meta_horas_uteis: number
      }
      Insert: {
        etapa: string
        meta_horas_uteis: number
      }
      Update: {
        etapa?: string
        meta_horas_uteis?: number
      }
      Relationships: []
    }
    ocorrencias: {
      Row: {
        id: string
        pedido_id: string
        item_id: string | null
        tipo: string
        motivo: string
        etapa: string
        responsavel_id: string | null
        conferente_id: string | null
        registrado_por: string | null
        observacao: string | null
        created_at: string
        anulada_em: string | null
        anulada_por: string | null
      }
      Insert: {
        id?: string
        pedido_id: string
        item_id?: string | null
        tipo: string
        motivo: string
        etapa: string
        responsavel_id?: string | null
        conferente_id?: string | null
        registrado_por?: string | null
        observacao?: string | null
        created_at?: string
        anulada_em?: string | null
        anulada_por?: string | null
      }
      Update: {
        id?: string
        pedido_id?: string
        item_id?: string | null
        tipo?: string
        motivo?: string
        etapa?: string
        responsavel_id?: string | null
        conferente_id?: string | null
        registrado_por?: string | null
        observacao?: string | null
        created_at?: string
        anulada_em?: string | null
        anulada_por?: string | null
      }
      Relationships: []
    }
    olist_produtos: {
      Row: {
        codigo: string
        codigo_original: string
        nome: string
        situacao: string
        tipo: string
        id_olist: string
        atualizado_em: string
        sumiu_em: string | null
      }
      Insert: {
        codigo: string
        codigo_original: string
        nome?: string
        situacao?: string
        tipo?: string
        id_olist?: string
        atualizado_em?: string
        sumiu_em?: string | null
      }
      Update: {
        codigo?: string
        codigo_original?: string
        nome?: string
        situacao?: string
        tipo?: string
        id_olist?: string
        atualizado_em?: string
        sumiu_em?: string | null
      }
      Relationships: []
    }
    olist_sincronizacao: {
      Row: {
        id: boolean
        ultima_em: string | null
        total: number
        erro: string | null
      }
      Insert: {
        id?: boolean
        ultima_em?: string | null
        total?: number
        erro?: string | null
      }
      Update: {
        id?: boolean
        ultima_em?: string | null
        total?: number
        erro?: string | null
      }
      Relationships: []
    }
    pecas_clube: {
      Row: {
        id: string
        codigo: string
        nome: string
        variante: string | null
        foto_url: string | null
        preco: number | null
        ativo: boolean
        created_at: string
        modelo_id: string | null
        catalogo: string
        live_em: string | null
      }
      Insert: {
        id?: string
        codigo: string
        nome: string
        variante?: string | null
        foto_url?: string | null
        preco?: number | null
        ativo?: boolean
        created_at?: string
        modelo_id?: string | null
        catalogo?: string
        live_em?: string | null
      }
      Update: {
        id?: string
        codigo?: string
        nome?: string
        variante?: string | null
        foto_url?: string | null
        preco?: number | null
        ativo?: boolean
        created_at?: string
        modelo_id?: string | null
        catalogo?: string
        live_em?: string | null
      }
      Relationships: []
    }
    pedido_itens: {
      Row: {
        id: string
        pedido_id: string
        origem: string
        shopify_variant_id: number | null
        peca_clube_id: string | null
        sku: string | null
        nome: string
        variante: string | null
        foto_url: string | null
        qtd: number
        preco: number | null
        status: string
        observacao: string | null
        ordem: number
        created_at: string
        updated_at: string
        conferido_em: string | null
        etiquetado_em: string | null
        etiqueta_previa: boolean
        qtd_bipada: number
        bipado_em: string | null
        preco_pago: number | null
        shopify_line_id: string | null
        removido_em: string | null
        devolvido_em: string | null
        reembolsado_shopify_em: string | null
        adicional: boolean
        venda_origem_id: string | null
        valor_pago_linha: number | null
        troca_peca_origem_id: string | null
        entrada: string | null
        nota: string | null
        separado_por: string | null
        conferido_por: string | null
        bipado_por: string | null
        falta_por: string | null
        ordem_origem: number | null
      }
      Insert: {
        id?: string
        pedido_id: string
        origem: string
        shopify_variant_id?: number | null
        peca_clube_id?: string | null
        sku?: string | null
        nome: string
        variante?: string | null
        foto_url?: string | null
        qtd?: number
        preco?: number | null
        status?: string
        observacao?: string | null
        ordem?: number
        created_at?: string
        updated_at?: string
        conferido_em?: string | null
        etiquetado_em?: string | null
        etiqueta_previa?: boolean
        qtd_bipada?: number
        bipado_em?: string | null
        preco_pago?: number | null
        shopify_line_id?: string | null
        removido_em?: string | null
        devolvido_em?: string | null
        reembolsado_shopify_em?: string | null
        adicional?: boolean
        venda_origem_id?: string | null
        valor_pago_linha?: number | null
        troca_peca_origem_id?: string | null
        entrada?: string | null
        nota?: string | null
        separado_por?: string | null
        conferido_por?: string | null
        bipado_por?: string | null
        falta_por?: string | null
        ordem_origem?: number | null
      }
      Update: {
        id?: string
        pedido_id?: string
        origem?: string
        shopify_variant_id?: number | null
        peca_clube_id?: string | null
        sku?: string | null
        nome?: string
        variante?: string | null
        foto_url?: string | null
        qtd?: number
        preco?: number | null
        status?: string
        observacao?: string | null
        ordem?: number
        created_at?: string
        updated_at?: string
        conferido_em?: string | null
        etiquetado_em?: string | null
        etiqueta_previa?: boolean
        qtd_bipada?: number
        bipado_em?: string | null
        preco_pago?: number | null
        shopify_line_id?: string | null
        removido_em?: string | null
        devolvido_em?: string | null
        reembolsado_shopify_em?: string | null
        adicional?: boolean
        venda_origem_id?: string | null
        valor_pago_linha?: number | null
        troca_peca_origem_id?: string | null
        entrada?: string | null
        nota?: string | null
        separado_por?: string | null
        conferido_por?: string | null
        bipado_por?: string | null
        falta_por?: string | null
        ordem_origem?: number | null
      }
      Relationships: []
    }
    pedidos: {
      Row: {
        id: string
        numero: string
        origem: string
        status: string
        status_desde: string
        cliente_nome: string | null
        cliente_telefone: string | null
        cliente_email: string | null
        valor_total: number | null
        shopify_order_id: number | null
        shopify_url: string | null
        carrinho_url: string | null
        rastreio: string | null
        observacoes: string | null
        pedido_em: string
        created_at: string
        updated_at: string
        cliente_id: string | null
        cliente_cpf: string | null
        entrega_cep: string | null
        entrega_logradouro: string | null
        entrega_numero: string | null
        entrega_complemento: string | null
        entrega_bairro: string | null
        entrega_cidade: string | null
        entrega_uf: string | null
        desconto_tipo: string | null
        desconto_valor: number | null
        cupom: string | null
        frete_tipo: string | null
        frete_pago_por: string | null
        frete_cobrado: number | null
        frete_custo: number | null
        forma_pagamento: string | null
        valor_pago: number | null
        pago_em: string | null
        data_compra: string | null
        token_publico: string
        nf_numero: string | null
        nf_emitida_em: string | null
        frete_gerado_em: string | null
        frete_servico: string | null
        rastreio_url: string | null
        pedido_fornecedor_numero: string | null
        pedido_fornecedor_em: string | null
        embalado_em: string | null
        postado_em: string | null
        rastreio_enviado_em: string | null
        desconto_codigos: (string)[] | null
        shopify_bruto: Json | null
        cliente_razao_social: string | null
        cliente_ie: string | null
        frete_original: number | null
        desconto_frete: number | null
        pago_em_estimado: boolean
        somar_em: string | null
        somada_em: string | null
        somada_valor: number | null
        somada_retrato: Json | null
        financeiro_retrato: Json | null
        acerto_troca_id: string | null
        etapa_antes_desvio: string | null
        descontos: Json | null
        excluido_em: string | null
        excluido_por: string | null
        frete_peso_g: number | null
        responsaveis: Json
        entregue_em: string | null
        nf_chave: string | null
        somada_status_anterior: string | null
        somada_etapa_desvio: string | null
      }
      Insert: {
        id?: string
        numero?: string
        origem: string
        status?: string
        status_desde?: string
        cliente_nome?: string | null
        cliente_telefone?: string | null
        cliente_email?: string | null
        valor_total?: number | null
        shopify_order_id?: number | null
        shopify_url?: string | null
        carrinho_url?: string | null
        rastreio?: string | null
        observacoes?: string | null
        pedido_em?: string
        created_at?: string
        updated_at?: string
        cliente_id?: string | null
        cliente_cpf?: string | null
        entrega_cep?: string | null
        entrega_logradouro?: string | null
        entrega_numero?: string | null
        entrega_complemento?: string | null
        entrega_bairro?: string | null
        entrega_cidade?: string | null
        entrega_uf?: string | null
        desconto_tipo?: string | null
        desconto_valor?: number | null
        cupom?: string | null
        frete_tipo?: string | null
        frete_pago_por?: string | null
        frete_cobrado?: number | null
        frete_custo?: number | null
        forma_pagamento?: string | null
        valor_pago?: number | null
        pago_em?: string | null
        data_compra?: string | null
        token_publico?: string
        nf_numero?: string | null
        nf_emitida_em?: string | null
        frete_gerado_em?: string | null
        frete_servico?: string | null
        rastreio_url?: string | null
        pedido_fornecedor_numero?: string | null
        pedido_fornecedor_em?: string | null
        embalado_em?: string | null
        postado_em?: string | null
        rastreio_enviado_em?: string | null
        desconto_codigos?: (string)[] | null
        shopify_bruto?: Json | null
        cliente_razao_social?: string | null
        cliente_ie?: string | null
        frete_original?: number | null
        desconto_frete?: number | null
        pago_em_estimado?: boolean
        somar_em?: string | null
        somada_em?: string | null
        somada_valor?: number | null
        somada_retrato?: Json | null
        financeiro_retrato?: Json | null
        acerto_troca_id?: string | null
        etapa_antes_desvio?: string | null
        descontos?: Json | null
        excluido_em?: string | null
        excluido_por?: string | null
        frete_peso_g?: number | null
        responsaveis?: Json
        entregue_em?: string | null
        nf_chave?: string | null
        somada_status_anterior?: string | null
        somada_etapa_desvio?: string | null
      }
      Update: {
        id?: string
        numero?: string
        origem?: string
        status?: string
        status_desde?: string
        cliente_nome?: string | null
        cliente_telefone?: string | null
        cliente_email?: string | null
        valor_total?: number | null
        shopify_order_id?: number | null
        shopify_url?: string | null
        carrinho_url?: string | null
        rastreio?: string | null
        observacoes?: string | null
        pedido_em?: string
        created_at?: string
        updated_at?: string
        cliente_id?: string | null
        cliente_cpf?: string | null
        entrega_cep?: string | null
        entrega_logradouro?: string | null
        entrega_numero?: string | null
        entrega_complemento?: string | null
        entrega_bairro?: string | null
        entrega_cidade?: string | null
        entrega_uf?: string | null
        desconto_tipo?: string | null
        desconto_valor?: number | null
        cupom?: string | null
        frete_tipo?: string | null
        frete_pago_por?: string | null
        frete_cobrado?: number | null
        frete_custo?: number | null
        forma_pagamento?: string | null
        valor_pago?: number | null
        pago_em?: string | null
        data_compra?: string | null
        token_publico?: string
        nf_numero?: string | null
        nf_emitida_em?: string | null
        frete_gerado_em?: string | null
        frete_servico?: string | null
        rastreio_url?: string | null
        pedido_fornecedor_numero?: string | null
        pedido_fornecedor_em?: string | null
        embalado_em?: string | null
        postado_em?: string | null
        rastreio_enviado_em?: string | null
        desconto_codigos?: (string)[] | null
        shopify_bruto?: Json | null
        cliente_razao_social?: string | null
        cliente_ie?: string | null
        frete_original?: number | null
        desconto_frete?: number | null
        pago_em_estimado?: boolean
        somar_em?: string | null
        somada_em?: string | null
        somada_valor?: number | null
        somada_retrato?: Json | null
        financeiro_retrato?: Json | null
        acerto_troca_id?: string | null
        etapa_antes_desvio?: string | null
        descontos?: Json | null
        excluido_em?: string | null
        excluido_por?: string | null
        frete_peso_g?: number | null
        responsaveis?: Json
        entregue_em?: string | null
        nf_chave?: string | null
        somada_status_anterior?: string | null
        somada_etapa_desvio?: string | null
      }
      Relationships: []
    }
    responsavel_padrao: {
      Row: {
        etapa: string
        membro_id: string | null
      }
      Insert: {
        etapa: string
        membro_id?: string | null
      }
      Update: {
        etapa?: string
        membro_id?: string | null
      }
      Relationships: []
    }
  }
  Views: {
    v_cadastro_produtos: {
      Row: {
        id: string | null
        codigo: string | null
        nome: string | null
        categoria: string | null
        multiplicador: number | null
        situacao: string | null
        criado_por: string | null
        criado_em: string | null
        atualizado_em: string | null
        olist_id: string | null
        erro: string | null
        observacao: string | null
        qtd_variacoes: number | null
        qtd_referencias: number | null
        foto_ia: string | null
        criado_por_nome: string | null
        preco_venda: number | null
        preco_custo: number | null
        nome_grade: string | null
        grade_cor: string | null
        detalhes: Json | null
        localizacao: string | null
      }
      Relationships: []
    }
    v_cadastro_variacoes: {
      Row: {
        id: string | null
        produto_id: string | null
        codigo: string | null
        cor: string | null
        codigo_cor: string | null
        tamanho: string | null
        ordem: number | null
        preco_venda: number | null
        preco_custo: number | null
        preco_proprio: boolean | null
        kit: boolean | null
        corrente_codigo: string | null
        multiplicador: number | null
        multiplicador_proprio: number | null
        atributos: Json | null
        detalhes: Json | null
        codigo_proprio: boolean | null
        referencias: (string)[] | null
      }
      Relationships: []
    }
    v_item_pago: {
      Row: {
        id: string | null
        pedido_id: string | null
        venda_origem_id: string | null
        troca_peca_origem_id: string | null
        valor: number | null
      }
      Relationships: []
    }
    v_ocorrencias: {
      Row: {
        id: string | null
        pedido_id: string | null
        item_id: string | null
        tipo: string | null
        motivo: string | null
        etapa: string | null
        responsavel_id: string | null
        conferente_id: string | null
        observacao: string | null
        created_at: string | null
        anulada_em: string | null
        responsavel_nome: string | null
        conferente_nome: string | null
        registrado_por_nome: string | null
        numero: string | null
        cliente_nome: string | null
        sku: string | null
        item_nome: string | null
        variante: string | null
        ativas_no_pedido: number | null
      }
      Relationships: []
    }
    v_pedidos: {
      Row: {
        id: string | null
        numero: string | null
        origem: string | null
        status: string | null
        status_desde: string | null
        cliente_nome: string | null
        cliente_telefone: string | null
        cliente_email: string | null
        valor_total: number | null
        shopify_order_id: number | null
        shopify_url: string | null
        carrinho_url: string | null
        rastreio: string | null
        observacoes: string | null
        pedido_em: string | null
        created_at: string | null
        updated_at: string | null
        cliente_id: string | null
        cliente_cpf: string | null
        entrega_cep: string | null
        entrega_logradouro: string | null
        entrega_numero: string | null
        entrega_complemento: string | null
        entrega_bairro: string | null
        entrega_cidade: string | null
        entrega_uf: string | null
        desconto_tipo: string | null
        desconto_valor: number | null
        cupom: string | null
        desconto_codigos: (string)[] | null
        frete_tipo: string | null
        frete_pago_por: string | null
        frete_cobrado: number | null
        frete_custo: number | null
        forma_pagamento: string | null
        valor_pago: number | null
        pago_em: string | null
        data_compra: string | null
        token_publico: string | null
        nf_numero: string | null
        nf_emitida_em: string | null
        frete_gerado_em: string | null
        frete_servico: string | null
        rastreio_url: string | null
        pedido_fornecedor_numero: string | null
        pedido_fornecedor_em: string | null
        embalado_em: string | null
        postado_em: string | null
        rastreio_enviado_em: string | null
        subtotal: number | null
        qtd_pecas: number | null
        qtd_linhas: number | null
        qtd_encontradas: number | null
        qtd_problemas: number | null
        qtd_conferidas: number | null
        qtd_etiquetadas: number | null
        qtd_bipadas: number | null
        fotos: Json | null
        desconto: number | null
        frete_na_conta: number | null
        fase: string | null
        total: number | null
        valor_pecas_com_desconto: number | null
        frete_diferenca: number | null
        pendente_rastreio: boolean | null
        prazo: string | null
        prazo_horas_uteis: number | null
        cliente_razao_social: string | null
        cliente_ie: string | null
        desconto_pix: number | null
        frete_original: number | null
        desconto_frete: number | null
        acerto_pendente: boolean | null
        a_devolver: number | null
        valor_removido: number | null
        troca_coberto: number | null
        qtd_adicionais: number | null
        valor_somado: number | null
        valor_pago_somado: number | null
        total_geral: number | null
        partes: Json | null
        somar_em: string | null
        somada_em: string | null
        total_pago: number | null
        somada_a_numero: string | null
        etapas_permitidas: Json | null
        valor_pecas_pacote: number | null
        etapa_antes_desvio: string | null
        desconto_sem_cobertura: number | null
        desconto_percentual: number | null
        descontos: Json | null
        frete_peso_g: number | null
        responsaveis: Json | null
        nf_chave: string | null
      }
      Relationships: []
    }
    v_pedidos_operacao: {
      Row: {
        id: string | null
        numero: string | null
        origem: string | null
        status: string | null
        status_desde: string | null
        cliente_nome: string | null
        cliente_telefone: string | null
        shopify_url: string | null
        pedido_em: string | null
        etapa_antes_desvio: string | null
        responsaveis: Json | null
        qtd_pecas: number | null
        qtd_linhas: number | null
        qtd_encontradas: number | null
        qtd_conferidas: number | null
        qtd_bipadas: number | null
        fotos: Json | null
        fase: string | null
        pendente_rastreio: boolean | null
        prazo: string | null
        prazo_horas_uteis: number | null
        acerto_pendente: boolean | null
        a_devolver: number | null
        etapas_permitidas: Json | null
        nf_chave: string | null
        horas_na_etapa: number | null
        termometro: string | null
        troca_decididas: number | null
        troca_pecas_abertas: number | null
        cliente_decidiu: boolean | null
      }
      Relationships: []
    }
    v_troca_alvo: {
      Row: {
        pedido_id: string | null
        troca_id: string | null
        acerto_status: string | null
        acerto_em: string | null
        acerto_por: string | null
      }
      Relationships: []
    }
    v_troca_base: {
      Row: {
        troca_peca_id: string | null
        troca_id: string | null
        pedido_id: string | null
        item_id: string | null
        qtd: number | null
        cobrir_ate: number | null
        numerador: number | null
        denominador: number | null
        pago: number | null
      }
      Relationships: []
    }
  }
  Functions: {
    anular_ocorrencia: { Args: { p_id: string | null }; Returns: undefined | null }
    autor_da_etapa: { Args: { p_pedido: string | null; p_etapa: string | null }; Returns: string | null }
    bling_situacao: { Args: Record<PropertyKey, never>; Returns: { conectado: boolean | null; contato_definido: boolean | null; contato_nome: string | null; expira_em: string | null }[] }
    cadastro_atributos_legado: { Args: { cor: string | null; codigo_cor: string | null; tamanho: string | null; nome_grade: string | null; grade_cor: string | null }; Returns: Json | null }
    cadastro_chave_texto: { Args: { t: string | null }; Returns: string | null }
    cadastro_codigo_em_rascunho: { Args: { p_codigo: string | null; p_ignorar?: string | null }; Returns: string | null }
    cadastro_codigo_filho: { Args: { codigo_pai: string | null; codigo_cor: string | null; tamanho: string | null }; Returns: string | null }
    cadastro_codigo_info: { Args: { codigo: string | null }; Returns: Json | null }
    cadastro_codigo_medida: { Args: { tamanho: string | null }; Returns: string | null }
    cadastro_codigo_variacao: { Args: { codigo_pai: string | null; codigo_cor: string | null; tamanho: string | null; categoria: string | null }; Returns: string | null }
    cadastro_detalhes_limpar: { Args: { d: Json | null }; Returns: Json | null }
    cadastro_excluir: { Args: { p_id: string | null }; Returns: undefined | null }
    cadastro_olist_conferir: { Args: { codigos: (string)[] | null; familias: (string)[] | null }; Returns: Json | null }
    cadastro_ordem_grupo: { Args: { tipo: string | null }; Returns: number | null }
    cadastro_preco: { Args: { multiplicador: number | null }; Returns: { venda: number | null; custo: number | null }[] }
    cadastro_previa: { Args: { dados: Json | null }; Returns: Json | null }
    cadastro_previa_legado: { Args: { dados: Json | null }; Returns: Json | null }
    cadastro_rascunho_descartar: { Args: { p_id: string | null }; Returns: undefined | null }
    cadastro_rascunho_salvar: { Args: { p_id: string | null; p_dados: Json | null }; Returns: undefined | null }
    cadastro_resumo: { Args: Record<PropertyKey, never>; Returns: Json | null }
    cadastro_salvar: { Args: { dados: Json | null }; Returns: string | null }
    cadastro_sem_acento: { Args: { t: string | null }; Returns: string | null }
    cadastro_sigla_sugerida: { Args: { nome: string | null; usadas?: (string)[] | null }; Returns: string | null }
    cadastro_tipo_grupo: { Args: { grupo: string | null }; Returns: string | null }
    cadastro_variacao_montar: { Args: { p_pai: string | null; p_atributos: Json | null }; Returns: Json | null }
    codigo_base: { Args: { codigo: string | null }; Returns: string | null }
    codigo_modelo: { Args: { codigo: string | null }; Returns: string | null }
    decisao_troca: { Args: { p_pedido: string | null; p_status: string | null }; Returns: Json | null }
    desfazer_soma: { Args: { p_pedido: string | null }; Returns: undefined | null }
    etapa_da_esteira: { Args: { p_status: string | null; p_antes: string | null }; Returns: string | null }
    etapa_da_ocorrencia: { Args: { p_motivo: string | null }; Returns: string | null }
    exigir_gestor: { Args: Record<PropertyKey, never>; Returns: undefined | null }
    exigir_pedido: { Args: { p_pedido: string | null }; Returns: undefined | null }
    exigir_pedido_da_peca_troca: { Args: { p_peca: string | null }; Returns: undefined | null }
    exigir_pedido_da_troca: { Args: { p_troca: string | null }; Returns: undefined | null }
    exigir_pedido_do_credito: { Args: { p_credito: string | null }; Returns: undefined | null }
    exigir_pedido_do_item: { Args: { p_item: string | null }; Returns: undefined | null }
    indicadores_fila: { Args: Record<PropertyKey, never>; Returns: Json | null }
    indicadores_passagens: { Args: { p_de: string | null; p_ate: string | null }; Returns: { pedido_id: string | null; numero: string | null; etapa: string | null; saiu_em: string | null; horas: number | null; meta: number | null; pecas: number | null; pessoa: string | null }[] }
    indicadores_pessoas: { Args: { p_de: string | null; p_ate: string | null }; Returns: { pessoa_id: string | null; nome: string | null; separacao: number | null; conferencia: number | null; bipagem: number | null; faturamento: number | null; embalagem: number | null; pronto_envio: number | null; enviar_rastreio: number | null; minutos_por_peca_separacao: number | null; erros_pegos_bipagem: number | null; faltas_indevidas: number | null; problemas_cliente: number | null }[] }
    indicadores_resumo: { Args: { p_de: string | null; p_ate: string | null }; Returns: Json | null }
    item_coberto: { Args: { p_item: string | null; p_origem: string | null; p_valor: number | null }; Returns: number | null }
    lives: { Args: Record<PropertyKey, never>; Returns: { live_em: string | null; pecas: number | null }[] }
    membro_atual: { Args: Record<PropertyKey, never>; Returns: string | null }
    membro_ve_peca_troca: { Args: { p_peca: string | null; p_membro: string | null }; Returns: boolean | null }
    membro_ve_pedido: { Args: { p_pedido: string | null; p_membro: string | null }; Returns: boolean | null }
    membro_ve_troca: { Args: { p_troca: string | null; p_membro: string | null }; Returns: boolean | null }
    pode_ver_pedido: { Args: { p_pedido: string | null }; Returns: boolean | null }
    pontuacao_componentes: { Args: { p_ocorrencias: number | null; p_pecas: number | null; p_media_pecas: number | null; p_prazo_pct: number | null }; Returns: { qualidade: number | null; producao: number | null; prazo: number | null; total: number | null }[] }
    pontuacao_mes: { Args: { p_mes: string | null }; Returns: { posicao: number | null; pessoa_id: string | null; nome: string | null; pecas: number | null; ocorrencias: number | null; problemas_cliente: number | null; ocorrencias_por_100: number | null; prazo_pct: number | null; qualidade: number | null; producao: number | null; prazo: number | null; pontuacao: number | null; barra: number | null; bonus: boolean | null }[] }
    precos_etiqueta_live: { Args: { p_ids: (string)[] | null; p_pct: number | null }; Returns: { id: string | null; codigo: string | null; preco: number | null; preco_desconto: number | null }[] }
    preencher_responsaveis_padrao: { Args: Record<PropertyKey, never>; Returns: number | null }
    quem_fez_etapas: { Args: { p_pedido: string | null }; Returns: { etapa: string | null; ordem: number | null; membro_id: string | null; nome: string | null; concluida_em: string | null }[] }
    registrado_por_atual: { Args: Record<PropertyKey, never>; Returns: string | null }
    registrar_erro_bipagem: { Args: { p_item: string | null; p_motivo: string | null; p_obs?: string | null; p_responsavel?: string | null }; Returns: string | null }
    registrar_falta_indevida: { Args: { p_item: string | null }; Returns: undefined | null }
    registrar_problema_entrega: { Args: { p_pedido: string | null; p_motivo: string | null; p_etapa?: string | null; p_responsavel?: string | null; p_item?: string | null; p_obs?: string | null }; Returns: string | null }
    responsavel_padrao_de: { Args: { p_etapa: string | null }; Returns: string | null }
    responsavel_sugerido: { Args: { p_pedido: string | null; p_etapa: string | null; p_item?: string | null }; Returns: string | null }
    rotulo_motivo: { Args: { p_motivo: string | null }; Returns: string | null }
    sincronizar_bling_agendado: { Args: Record<PropertyKey, never>; Returns: number | null }
    sincronizar_olist_agendado: { Args: Record<PropertyKey, never>; Returns: number | null }
    somar_pedido: { Args: { p_pedido: string | null; p_principal: string | null }; Returns: undefined | null }
    sou_sistema: { Args: Record<PropertyKey, never>; Returns: boolean | null }
    termometro_etapa: { Args: { p_status: string | null; p_horas: number | null }; Returns: string | null }
    tg_cadastro_rascunho_some: { Args: Record<PropertyKey, never>; Returns: string | null }
    tg_itens_limpa_por: { Args: Record<PropertyKey, never>; Returns: string | null }
    troca_carrinho_aplicar: { Args: { p_peca: string | null; p_opcao: string | null }; Returns: undefined | null }
    valores_nota: { Args: { p_pedido: string | null }; Returns: Json | null }
  }
}

export type Database = Omit<Remoto, 'public'> & {
  public: Omit<Remoto['public'], keyof Adicoes> & {
    [K in keyof Adicoes]: Omit<Remoto['public'][K], keyof Adicoes[K]> & Adicoes[K]
  }
}
