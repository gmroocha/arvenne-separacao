export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      bipagens: {
        Row: {
          codigo: string
          created_at: string
          id: number
          item_id: string | null
          pedido_id: string
          resultado: string
          usuario_email: string | null
        }
        ComputedFields: never
        Insert: {
          codigo: string
          created_at?: string
          id?: never
          item_id?: string | null
          pedido_id: string
          resultado: string
          usuario_email?: string | null
        }
        Update: {
          codigo?: string
          created_at?: string
          id?: never
          item_id?: string | null
          pedido_id?: string
          resultado?: string
          usuario_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bipagens_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pedido_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bipagens_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_liquido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bipagens_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bipagens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bipagens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "bipagens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bipagens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      bling_codigos: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          codigo_bling: string
          sku: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          codigo_bling: string
          sku: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          codigo_bling?: string
          sku?: string
        }
        Relationships: []
      }
      bling_conexao: {
        Row: {
          access_token: string | null
          conectado_em: string | null
          conectado_por: string | null
          contato_id: number | null
          contato_nome: string | null
          estado_expira: string | null
          estado_oauth: string | null
          expira_em: string | null
          id: boolean
          refresh_token: string | null
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          conectado_em?: string | null
          conectado_por?: string | null
          contato_id?: number | null
          contato_nome?: string | null
          estado_expira?: string | null
          estado_oauth?: string | null
          expira_em?: string | null
          id?: boolean
          refresh_token?: string | null
        }
        Update: {
          access_token?: string | null
          conectado_em?: string | null
          conectado_por?: string | null
          contato_id?: number | null
          contato_nome?: string | null
          estado_expira?: string | null
          estado_oauth?: string | null
          expira_em?: string | null
          id?: boolean
          refresh_token?: string | null
        }
        Relationships: []
      }
      bling_pedidos: {
        Row: {
          bling_id: number
          bling_numero: string | null
          criado_em: string
          criado_por: string | null
          id: string
          itens: NonNullable<Json>
          pedido_id: string | null
          total: number
        }
        ComputedFields: never
        Insert: {
          bling_id: number
          bling_numero?: string | null
          criado_em?: string
          criado_por?: string | null
          id?: string
          itens?: NonNullable<Json>
          pedido_id?: string | null
          total?: number
        }
        Update: {
          bling_id?: number
          bling_numero?: string | null
          criado_em?: string
          criado_por?: string | null
          id?: string
          itens?: NonNullable<Json>
          pedido_id?: string | null
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "bling_pedidos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bling_pedidos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "bling_pedidos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bling_pedidos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      bling_produtos: {
        Row: {
          atualizado_em: string
          codigo: string
          codigo_original: string
          id_bling: string
          nome: string
          preco: number
          situacao: string
          sumiu_em: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          codigo: string
          codigo_original: string
          id_bling?: string
          nome?: string
          preco?: number
          situacao?: string
          sumiu_em?: string | null
        }
        Update: {
          atualizado_em?: string
          codigo?: string
          codigo_original?: string
          id_bling?: string
          nome?: string
          preco?: number
          situacao?: string
          sumiu_em?: string | null
        }
        Relationships: []
      }
      bling_sincronizacao: {
        Row: {
          ciclo_inicio: string | null
          ciclo_total: number
          duracao_ms: number | null
          erro: string | null
          id: boolean
          pagina_proxima: number
          total: number
          ultima_em: string | null
        }
        ComputedFields: never
        Insert: {
          ciclo_inicio?: string | null
          ciclo_total?: number
          duracao_ms?: number | null
          erro?: string | null
          id?: boolean
          pagina_proxima?: number
          total?: number
          ultima_em?: string | null
        }
        Update: {
          ciclo_inicio?: string | null
          ciclo_total?: number
          duracao_ms?: number | null
          erro?: string | null
          id?: boolean
          pagina_proxima?: number
          total?: number
          ultima_em?: string | null
        }
        Relationships: []
      }
      cadastro_config: {
        Row: {
          formato: string
          id: boolean
          lote_noite: number
          modelo: string
          prompt: string
          resolucao: string
        }
        ComputedFields: never
        Insert: {
          formato?: string
          id?: boolean
          lote_noite?: number
          modelo?: string
          prompt?: string
          resolucao?: string
        }
        Update: {
          formato?: string
          id?: boolean
          lote_noite?: number
          modelo?: string
          prompt?: string
          resolucao?: string
        }
        Relationships: []
      }
      cadastro_cores: {
        Row: {
          ativo: boolean
          efeito: string | null
          grupo: string | null
          hex: string | null
          id: string
          nome: string
          ordem: number
          pedra: boolean
          sigla: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          efeito?: string | null
          grupo?: string | null
          hex?: string | null
          id?: string
          nome: string
          ordem?: number
          pedra?: boolean
          sigla: string
        }
        Update: {
          ativo?: boolean
          efeito?: string | null
          grupo?: string | null
          hex?: string | null
          id?: string
          nome?: string
          ordem?: number
          pedra?: boolean
          sigla?: string
        }
        Relationships: []
      }
      cadastro_correntes_kit: {
        Row: {
          ativo: boolean
          codigo: string
          id: string
          olist_id: string
          preco_custo: number
          preco_venda: number
          tamanho: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          id?: string
          olist_id: string
          preco_custo: number
          preco_venda: number
          tamanho: string
        }
        Update: {
          ativo?: boolean
          codigo?: string
          id?: string
          olist_id?: string
          preco_custo?: number
          preco_venda?: number
          tamanho?: string
        }
        Relationships: []
      }
      cadastro_fotos: {
        Row: {
          caminho: string
          creditos: number | null
          criado_em: string
          erro: string | null
          excluido_em: string | null
          id: string
          modelo: string | null
          ordem: number
          produto_id: string
          situacao: string
          tentativas: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          caminho: string
          creditos?: number | null
          criado_em?: string
          erro?: string | null
          excluido_em?: string | null
          id?: string
          modelo?: string | null
          ordem?: number
          produto_id: string
          situacao?: string
          tentativas?: number
          tipo: string
        }
        Update: {
          caminho?: string
          creditos?: number | null
          criado_em?: string
          erro?: string | null
          excluido_em?: string | null
          id?: string
          modelo?: string | null
          ordem?: number
          produto_id?: string
          situacao?: string
          tentativas?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "cadastro_fotos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "cadastro_produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cadastro_fotos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cadastro_produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastro_grupos_personalizados: {
        Row: {
          criado_em: string
          criado_por: string | null
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          criado_por?: string | null
          id?: string
          nome: string
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          id?: string
          nome?: string
        }
        Relationships: [
          {
            foreignKeyName: "cadastro_grupos_personalizados_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastro_produtos: {
        Row: {
          atualizado_em: string
          categoria: string
          codigo: string
          criado_em: string
          criado_por: string | null
          detalhes: NonNullable<Json>
          erro: string | null
          excluido_em: string | null
          grade_cor: string
          id: string
          localizacao: string | null
          multiplicador: number
          nome: string
          nome_grade: string
          observacao: string | null
          olist_id: string | null
          situacao: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          categoria: string
          codigo: string
          criado_em?: string
          criado_por?: string | null
          detalhes?: NonNullable<Json>
          erro?: string | null
          excluido_em?: string | null
          grade_cor?: string
          id?: string
          localizacao?: string | null
          multiplicador: number
          nome: string
          nome_grade?: string
          observacao?: string | null
          olist_id?: string | null
          situacao?: string
        }
        Update: {
          atualizado_em?: string
          categoria?: string
          codigo?: string
          criado_em?: string
          criado_por?: string | null
          detalhes?: NonNullable<Json>
          erro?: string | null
          excluido_em?: string | null
          grade_cor?: string
          id?: string
          localizacao?: string | null
          multiplicador?: number
          nome?: string
          nome_grade?: string
          observacao?: string | null
          olist_id?: string | null
          situacao?: string
        }
        Relationships: [
          {
            foreignKeyName: "cadastro_produtos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastro_rascunhos: {
        Row: {
          atualizado_em: string
          codigo: string | null
          criado_em: string
          criado_por: string | null
          dados: NonNullable<Json>
          excluido_em: string | null
          id: string
          nome: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          codigo?: string | null
          criado_em?: string
          criado_por?: string | null
          dados: NonNullable<Json>
          excluido_em?: string | null
          id: string
          nome?: string | null
        }
        Update: {
          atualizado_em?: string
          codigo?: string | null
          criado_em?: string
          criado_por?: string | null
          dados?: NonNullable<Json>
          excluido_em?: string | null
          id?: string
          nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cadastro_rascunhos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastro_valores_personalizados: {
        Row: {
          codigo: string
          criado_em: string
          grupo_id: string
          id: string
          ordem: number
          valor: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          criado_em?: string
          grupo_id: string
          id?: string
          ordem?: number
          valor: string
        }
        Update: {
          codigo?: string
          criado_em?: string
          grupo_id?: string
          id?: string
          ordem?: number
          valor?: string
        }
        Relationships: [
          {
            foreignKeyName: "cadastro_valores_personalizados_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "cadastro_grupos_personalizados"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastro_variacoes: {
        Row: {
          atributos: NonNullable<Json>
          codigo: string
          codigo_cor: string | null
          codigo_proprio: boolean
          cor: string | null
          corrente_kit_id: string | null
          detalhes: NonNullable<Json>
          excluido_em: string | null
          id: string
          multiplicador_proprio: number | null
          ordem: number
          preco_venda_proprio: number | null
          produto_id: string
          referencias: string[]
          tamanho: string | null
        }
        ComputedFields: never
        Insert: {
          atributos?: NonNullable<Json>
          codigo: string
          codigo_cor?: string | null
          codigo_proprio?: boolean
          cor?: string | null
          corrente_kit_id?: string | null
          detalhes?: NonNullable<Json>
          excluido_em?: string | null
          id?: string
          multiplicador_proprio?: number | null
          ordem?: number
          preco_venda_proprio?: number | null
          produto_id: string
          referencias?: string[]
          tamanho?: string | null
        }
        Update: {
          atributos?: NonNullable<Json>
          codigo?: string
          codigo_cor?: string | null
          codigo_proprio?: boolean
          cor?: string | null
          corrente_kit_id?: string | null
          detalhes?: NonNullable<Json>
          excluido_em?: string | null
          id?: string
          multiplicador_proprio?: number | null
          ordem?: number
          preco_venda_proprio?: number | null
          produto_id?: string
          referencias?: string[]
          tamanho?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cadastro_variacoes_corrente_kit_id_fkey"
            columns: ["corrente_kit_id"]
            isOneToOne: false
            referencedRelation: "cadastro_correntes_kit"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cadastro_variacoes_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "cadastro_produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cadastro_variacoes_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cadastro_produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      catalogo_sincronizacao: {
        Row: {
          concluido_em: string
          iniciado_em: string
          modo: string
          variantes: number
        }
        ComputedFields: never
        Insert: {
          concluido_em?: string
          iniciado_em: string
          modo: string
          variantes?: number
        }
        Update: {
          concluido_em?: string
          iniciado_em?: string
          modo?: string
          variantes?: number
        }
        Relationships: []
      }
      catalogo_site: {
        Row: {
          atualizado_em: string
          foto_url: string | null
          preco: number | null
          produto: string
          produto_id: number | null
          sku: string | null
          status: string | null
          variant_id: number
          variante: string | null
          vende_sem_estoque: boolean | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          foto_url?: string | null
          preco?: number | null
          produto: string
          produto_id?: number | null
          sku?: string | null
          status?: string | null
          variant_id: number
          variante?: string | null
          vende_sem_estoque?: boolean | null
        }
        Update: {
          atualizado_em?: string
          foto_url?: string | null
          preco?: number | null
          produto?: string
          produto_id?: number | null
          sku?: string | null
          status?: string | null
          variant_id?: number
          variante?: string | null
          vende_sem_estoque?: boolean | null
        }
        Relationships: []
      }
      clientes: {
        Row: {
          bairro: string | null
          cep: string | null
          cidade: string | null
          complemento: string | null
          cpf: string | null
          created_at: string
          email: string | null
          id: string
          ie: string | null
          logradouro: string | null
          nome: string
          numero: string | null
          razao_social: string | null
          shopify_customer_id: number | null
          telefone: string | null
          uf: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          complemento?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          id?: string
          ie?: string | null
          logradouro?: string | null
          nome: string
          numero?: string | null
          razao_social?: string | null
          shopify_customer_id?: number | null
          telefone?: string | null
          uf?: string | null
          updated_at?: string
        }
        Update: {
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          complemento?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          id?: string
          ie?: string | null
          logradouro?: string | null
          nome?: string
          numero?: string | null
          razao_social?: string | null
          shopify_customer_id?: number | null
          telefone?: string | null
          uf?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      clube_modelos: {
        Row: {
          ativo: boolean
          catalogo: string
          codigo_base: string
          created_at: string
          foto_url: string | null
          id: string
          live_em: string | null
          nome: string
          preco: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          catalogo?: string
          codigo_base: string
          created_at?: string
          foto_url?: string | null
          id?: string
          live_em?: string | null
          nome: string
          preco?: number | null
        }
        Update: {
          ativo?: boolean
          catalogo?: string
          codigo_base?: string
          created_at?: string
          foto_url?: string | null
          id?: string
          live_em?: string | null
          nome?: string
          preco?: number | null
        }
        Relationships: []
      }
      creditos_cliente: {
        Row: {
          cancelado_em: string | null
          destino: string
          id: string
          pedido_id: string
          reembolsado_em: string | null
          reembolsado_por: string | null
          registrado_em: string
          registrado_por: string | null
          troca_id: string
          usado_em: string | null
          usado_pedido_id: string | null
          usado_por: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          cancelado_em?: string | null
          destino: string
          id?: string
          pedido_id: string
          reembolsado_em?: string | null
          reembolsado_por?: string | null
          registrado_em?: string
          registrado_por?: string | null
          troca_id: string
          usado_em?: string | null
          usado_pedido_id?: string | null
          usado_por?: string | null
          valor: number
        }
        Update: {
          cancelado_em?: string | null
          destino?: string
          id?: string
          pedido_id?: string
          reembolsado_em?: string | null
          reembolsado_por?: string | null
          registrado_em?: string
          registrado_por?: string | null
          troca_id?: string
          usado_em?: string | null
          usado_pedido_id?: string | null
          usado_por?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "creditos_cliente_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "creditos_cliente_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "trocas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_pedido_acerto"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_alvo"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_resumo"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_usado_pedido_id_fkey"
            columns: ["usado_pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_usado_pedido_id_fkey"
            columns: ["usado_pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "creditos_cliente_usado_pedido_id_fkey"
            columns: ["usado_pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_usado_pedido_id_fkey"
            columns: ["usado_pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      equipe: {
        Row: {
          ativo: boolean
          created_at: string
          email: string | null
          id: string
          nome: string
          papel: string
          user_id: string | null
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          email?: string | null
          id?: string
          nome: string
          papel?: string
          user_id?: string | null
          usuario?: string | null
        }
        Update: {
          ativo?: boolean
          created_at?: string
          email?: string | null
          id?: string
          nome?: string
          papel?: string
          user_id?: string | null
          usuario?: string | null
        }
        Relationships: []
      }
      feedbacks: {
        Row: {
          created_at: string
          id: string
          item_id: string | null
          pagina: string | null
          pedido_id: string | null
          resolvido_em: string | null
          sku: string | null
          texto: string
          usuario_email: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_id?: string | null
          pagina?: string | null
          pedido_id?: string | null
          resolvido_em?: string | null
          sku?: string | null
          texto: string
          usuario_email?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string | null
          pagina?: string | null
          pedido_id?: string | null
          resolvido_em?: string | null
          sku?: string | null
          texto?: string
          usuario_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedbacks_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pedido_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_liquido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "feedbacks_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      feriados: {
        Row: {
          data: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          data: string
          nome: string
        }
        Update: {
          data?: string
          nome?: string
        }
        Relationships: []
      }
      metas_etapa: {
        Row: {
          etapa: string
          meta_horas_uteis: number
        }
        ComputedFields: never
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
      movimentos_financeiros: {
        Row: {
          detalhes: NonNullable<Json>
          estorna_id: number | null
          id: number
          pedido_id: string
          registrado_em: string
          tipo: string
          troca_id: string | null
          usuario_email: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          detalhes?: NonNullable<Json>
          estorna_id?: number | null
          id?: never
          pedido_id: string
          registrado_em?: string
          tipo: string
          troca_id?: string | null
          usuario_email?: string | null
          valor: number
        }
        Update: {
          detalhes?: NonNullable<Json>
          estorna_id?: number | null
          id?: never
          pedido_id?: string
          registrado_em?: string
          tipo?: string
          troca_id?: string | null
          usuario_email?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "movimentos_financeiros_estorna_id_fkey"
            columns: ["estorna_id"]
            isOneToOne: true
            referencedRelation: "movimentos_financeiros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_estorna_id_pedido_id_fkey"
            columns: ["estorna_id", "pedido_id"]
            isOneToOne: false
            referencedRelation: "movimentos_financeiros"
            referencedColumns: ["id", "pedido_id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "trocas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_pedido_acerto"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_alvo"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "movimentos_financeiros_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_resumo"
            referencedColumns: ["troca_id"]
          },
        ]
      }
      ocorrencias: {
        Row: {
          anulada_em: string | null
          anulada_por: string | null
          conferente_id: string | null
          created_at: string
          etapa: string
          id: string
          item_id: string | null
          motivo: string
          observacao: string | null
          pedido_id: string
          registrado_por: string | null
          responsavel_id: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          anulada_em?: string | null
          anulada_por?: string | null
          conferente_id?: string | null
          created_at?: string
          etapa: string
          id?: string
          item_id?: string | null
          motivo: string
          observacao?: string | null
          pedido_id: string
          registrado_por?: string | null
          responsavel_id?: string | null
          tipo: string
        }
        Update: {
          anulada_em?: string | null
          anulada_por?: string | null
          conferente_id?: string | null
          created_at?: string
          etapa?: string
          id?: string
          item_id?: string | null
          motivo?: string
          observacao?: string | null
          pedido_id?: string
          registrado_por?: string | null
          responsavel_id?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "ocorrencias_conferente_id_fkey"
            columns: ["conferente_id"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pedido_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_liquido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "ocorrencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_responsavel_id_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      olist_produtos: {
        Row: {
          atualizado_em: string
          codigo: string
          codigo_original: string
          id_olist: string
          nome: string
          situacao: string
          sumiu_em: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          codigo: string
          codigo_original: string
          id_olist?: string
          nome?: string
          situacao?: string
          sumiu_em?: string | null
          tipo?: string
        }
        Update: {
          atualizado_em?: string
          codigo?: string
          codigo_original?: string
          id_olist?: string
          nome?: string
          situacao?: string
          sumiu_em?: string | null
          tipo?: string
        }
        Relationships: []
      }
      olist_sincronizacao: {
        Row: {
          erro: string | null
          id: boolean
          total: number
          ultima_em: string | null
        }
        ComputedFields: never
        Insert: {
          erro?: string | null
          id?: boolean
          total?: number
          ultima_em?: string | null
        }
        Update: {
          erro?: string | null
          id?: boolean
          total?: number
          ultima_em?: string | null
        }
        Relationships: []
      }
      pecas_clube: {
        Row: {
          ativo: boolean
          catalogo: string
          codigo: string
          created_at: string
          foto_url: string | null
          id: string
          live_em: string | null
          modelo_id: string | null
          nome: string
          preco: number | null
          variante: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          catalogo?: string
          codigo: string
          created_at?: string
          foto_url?: string | null
          id?: string
          live_em?: string | null
          modelo_id?: string | null
          nome: string
          preco?: number | null
          variante?: string | null
        }
        Update: {
          ativo?: boolean
          catalogo?: string
          codigo?: string
          created_at?: string
          foto_url?: string | null
          id?: string
          live_em?: string | null
          modelo_id?: string | null
          nome?: string
          preco?: number | null
          variante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pecas_clube_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "clube_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_eventos: {
        Row: {
          created_at: string
          de: string | null
          id: number
          item_id: string | null
          para: string | null
          pedido_id: string
          texto: string | null
          tipo: string
          usuario_email: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          de?: string | null
          id?: never
          item_id?: string | null
          para?: string | null
          pedido_id: string
          texto?: string | null
          tipo: string
          usuario_email?: string | null
        }
        Update: {
          created_at?: string
          de?: string | null
          id?: never
          item_id?: string | null
          para?: string | null
          pedido_id?: string
          texto?: string | null
          tipo?: string
          usuario_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_eventos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pedido_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_liquido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_itens: {
        Row: {
          adicional: boolean
          bipado_em: string | null
          bipado_por: string | null
          conferido_em: string | null
          conferido_por: string | null
          created_at: string
          devolvido_em: string | null
          entrada: string | null
          etiqueta_previa: boolean
          etiquetado_em: string | null
          falta_por: string | null
          foto_url: string | null
          id: string
          nome: string
          nota: string | null
          observacao: string | null
          ordem: number
          ordem_origem: number | null
          origem: string
          peca_clube_id: string | null
          pedido_id: string
          preco: number | null
          preco_pago: number | null
          qtd: number
          qtd_bipada: number
          reembolsado_shopify_em: string | null
          removido_em: string | null
          separado_por: string | null
          shopify_line_id: string | null
          shopify_variant_id: number | null
          sku: string | null
          status: string
          troca_peca_origem_id: string | null
          updated_at: string
          valor_pago_linha: number | null
          variante: string | null
          venda_origem_id: string | null
        }
        ComputedFields: never
        Insert: {
          adicional?: boolean
          bipado_em?: string | null
          bipado_por?: string | null
          conferido_em?: string | null
          conferido_por?: string | null
          created_at?: string
          devolvido_em?: string | null
          entrada?: string | null
          etiqueta_previa?: boolean
          etiquetado_em?: string | null
          falta_por?: string | null
          foto_url?: string | null
          id?: string
          nome: string
          nota?: string | null
          observacao?: string | null
          ordem?: number
          ordem_origem?: number | null
          origem: string
          peca_clube_id?: string | null
          pedido_id: string
          preco?: number | null
          preco_pago?: number | null
          qtd?: number
          qtd_bipada?: number
          reembolsado_shopify_em?: string | null
          removido_em?: string | null
          separado_por?: string | null
          shopify_line_id?: string | null
          shopify_variant_id?: number | null
          sku?: string | null
          status?: string
          troca_peca_origem_id?: string | null
          updated_at?: string
          valor_pago_linha?: number | null
          variante?: string | null
          venda_origem_id?: string | null
        }
        Update: {
          adicional?: boolean
          bipado_em?: string | null
          bipado_por?: string | null
          conferido_em?: string | null
          conferido_por?: string | null
          created_at?: string
          devolvido_em?: string | null
          entrada?: string | null
          etiqueta_previa?: boolean
          etiquetado_em?: string | null
          falta_por?: string | null
          foto_url?: string | null
          id?: string
          nome?: string
          nota?: string | null
          observacao?: string | null
          ordem?: number
          ordem_origem?: number | null
          origem?: string
          peca_clube_id?: string | null
          pedido_id?: string
          preco?: number | null
          preco_pago?: number | null
          qtd?: number
          qtd_bipada?: number
          reembolsado_shopify_em?: string | null
          removido_em?: string | null
          separado_por?: string | null
          shopify_line_id?: string | null
          shopify_variant_id?: number | null
          sku?: string | null
          status?: string
          troca_peca_origem_id?: string | null
          updated_at?: string
          valor_pago_linha?: number | null
          variante?: string | null
          venda_origem_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_itens_bipado_por_fkey"
            columns: ["bipado_por"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_conferido_por_fkey"
            columns: ["conferido_por"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_falta_por_fkey"
            columns: ["falta_por"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_peca_clube_id_fkey"
            columns: ["peca_clube_id"]
            isOneToOne: false
            referencedRelation: "pecas_clube"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_separado_por_fkey"
            columns: ["separado_por"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_troca_peca_origem_id_fkey"
            columns: ["troca_peca_origem_id"]
            isOneToOne: false
            referencedRelation: "troca_pecas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_troca_peca_origem_id_fkey"
            columns: ["troca_peca_origem_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_peca_id"]
          },
          {
            foreignKeyName: "pedido_itens_troca_peca_origem_id_fkey"
            columns: ["troca_peca_origem_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_peca_id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos: {
        Row: {
          acerto_troca_id: string | null
          carrinho_url: string | null
          cliente_cpf: string | null
          cliente_email: string | null
          cliente_id: string | null
          cliente_ie: string | null
          cliente_nome: string | null
          cliente_razao_social: string | null
          cliente_telefone: string | null
          created_at: string
          cupom: string | null
          data_compra: string | null
          desconto_codigos: string[] | null
          desconto_frete: number | null
          desconto_tipo: string | null
          desconto_valor: number | null
          descontos: Json | null
          embalado_em: string | null
          entrega_bairro: string | null
          entrega_cep: string | null
          entrega_cidade: string | null
          entrega_complemento: string | null
          entrega_logradouro: string | null
          entrega_numero: string | null
          entrega_uf: string | null
          entregue_em: string | null
          etapa_antes_desvio: string | null
          excluido_em: string | null
          excluido_por: string | null
          financeiro_retrato: Json | null
          forma_pagamento: string | null
          frete_cobrado: number | null
          frete_custo: number | null
          frete_gerado_em: string | null
          frete_original: number | null
          frete_pago_por: string | null
          frete_peso_g: number | null
          frete_servico: string | null
          frete_tipo: string | null
          id: string
          nf_chave: string | null
          nf_emitida_em: string | null
          nf_numero: string | null
          numero: string
          observacoes: string | null
          origem: string
          pago_em: string | null
          pago_em_estimado: boolean
          pedido_em: string
          pedido_fornecedor_em: string | null
          pedido_fornecedor_numero: string | null
          postado_em: string | null
          rastreio: string | null
          rastreio_enviado_em: string | null
          rastreio_url: string | null
          responsaveis: NonNullable<Json>
          shopify_bruto: Json | null
          shopify_order_id: number | null
          shopify_url: string | null
          somada_em: string | null
          somada_etapa_desvio: string | null
          somada_retrato: Json | null
          somada_status_anterior: string | null
          somada_valor: number | null
          somar_em: string | null
          status: string
          status_desde: string
          token_publico: string
          updated_at: string
          valor_pago: number | null
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          acerto_troca_id?: string | null
          carrinho_url?: string | null
          cliente_cpf?: string | null
          cliente_email?: string | null
          cliente_id?: string | null
          cliente_ie?: string | null
          cliente_nome?: string | null
          cliente_razao_social?: string | null
          cliente_telefone?: string | null
          created_at?: string
          cupom?: string | null
          data_compra?: string | null
          desconto_codigos?: string[] | null
          desconto_frete?: number | null
          desconto_tipo?: string | null
          desconto_valor?: number | null
          descontos?: Json | null
          embalado_em?: string | null
          entrega_bairro?: string | null
          entrega_cep?: string | null
          entrega_cidade?: string | null
          entrega_complemento?: string | null
          entrega_logradouro?: string | null
          entrega_numero?: string | null
          entrega_uf?: string | null
          entregue_em?: string | null
          etapa_antes_desvio?: string | null
          excluido_em?: string | null
          excluido_por?: string | null
          financeiro_retrato?: Json | null
          forma_pagamento?: string | null
          frete_cobrado?: number | null
          frete_custo?: number | null
          frete_gerado_em?: string | null
          frete_original?: number | null
          frete_pago_por?: string | null
          frete_peso_g?: number | null
          frete_servico?: string | null
          frete_tipo?: string | null
          id?: string
          nf_chave?: string | null
          nf_emitida_em?: string | null
          nf_numero?: string | null
          numero?: string
          observacoes?: string | null
          origem: string
          pago_em?: string | null
          pago_em_estimado?: boolean
          pedido_em?: string
          pedido_fornecedor_em?: string | null
          pedido_fornecedor_numero?: string | null
          postado_em?: string | null
          rastreio?: string | null
          rastreio_enviado_em?: string | null
          rastreio_url?: string | null
          responsaveis?: NonNullable<Json>
          shopify_bruto?: Json | null
          shopify_order_id?: number | null
          shopify_url?: string | null
          somada_em?: string | null
          somada_etapa_desvio?: string | null
          somada_retrato?: Json | null
          somada_status_anterior?: string | null
          somada_valor?: number | null
          somar_em?: string | null
          status?: string
          status_desde?: string
          token_publico?: string
          updated_at?: string
          valor_pago?: number | null
          valor_total?: number | null
        }
        Update: {
          acerto_troca_id?: string | null
          carrinho_url?: string | null
          cliente_cpf?: string | null
          cliente_email?: string | null
          cliente_id?: string | null
          cliente_ie?: string | null
          cliente_nome?: string | null
          cliente_razao_social?: string | null
          cliente_telefone?: string | null
          created_at?: string
          cupom?: string | null
          data_compra?: string | null
          desconto_codigos?: string[] | null
          desconto_frete?: number | null
          desconto_tipo?: string | null
          desconto_valor?: number | null
          descontos?: Json | null
          embalado_em?: string | null
          entrega_bairro?: string | null
          entrega_cep?: string | null
          entrega_cidade?: string | null
          entrega_complemento?: string | null
          entrega_logradouro?: string | null
          entrega_numero?: string | null
          entrega_uf?: string | null
          entregue_em?: string | null
          etapa_antes_desvio?: string | null
          excluido_em?: string | null
          excluido_por?: string | null
          financeiro_retrato?: Json | null
          forma_pagamento?: string | null
          frete_cobrado?: number | null
          frete_custo?: number | null
          frete_gerado_em?: string | null
          frete_original?: number | null
          frete_pago_por?: string | null
          frete_peso_g?: number | null
          frete_servico?: string | null
          frete_tipo?: string | null
          id?: string
          nf_chave?: string | null
          nf_emitida_em?: string | null
          nf_numero?: string | null
          numero?: string
          observacoes?: string | null
          origem?: string
          pago_em?: string | null
          pago_em_estimado?: boolean
          pedido_em?: string
          pedido_fornecedor_em?: string | null
          pedido_fornecedor_numero?: string | null
          postado_em?: string | null
          rastreio?: string | null
          rastreio_enviado_em?: string | null
          rastreio_url?: string | null
          responsaveis?: NonNullable<Json>
          shopify_bruto?: Json | null
          shopify_order_id?: number | null
          shopify_url?: string | null
          somada_em?: string | null
          somada_etapa_desvio?: string | null
          somada_retrato?: Json | null
          somada_status_anterior?: string | null
          somada_valor?: number | null
          somar_em?: string | null
          status?: string
          status_desde?: string
          token_publico?: string
          updated_at?: string
          valor_pago?: number | null
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_acerto_troca_id_fkey"
            columns: ["acerto_troca_id"]
            isOneToOne: false
            referencedRelation: "trocas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_acerto_troca_id_fkey"
            columns: ["acerto_troca_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "pedidos_acerto_troca_id_fkey"
            columns: ["acerto_troca_id"]
            isOneToOne: false
            referencedRelation: "v_pedido_acerto"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "pedidos_acerto_troca_id_fkey"
            columns: ["acerto_troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_alvo"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "pedidos_acerto_troca_id_fkey"
            columns: ["acerto_troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "pedidos_acerto_troca_id_fkey"
            columns: ["acerto_troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_resumo"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "pedidos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["somar_em"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["somar_em"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["somar_em"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["somar_em"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      responsavel_padrao: {
        Row: {
          etapa: string
          membro_id: string | null
        }
        ComputedFields: never
        Insert: {
          etapa: string
          membro_id?: string | null
        }
        Update: {
          etapa?: string
          membro_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "responsavel_padrao_membro_id_fkey"
            columns: ["membro_id"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      troca_escolhas: {
        Row: {
          created_at: string
          id: string
          opcao_id: string
          qtd: number
          seq: number
          troca_peca_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          opcao_id: string
          qtd: number
          seq?: never
          troca_peca_id: string
        }
        Update: {
          created_at?: string
          id?: string
          opcao_id?: string
          qtd?: number
          seq?: never
          troca_peca_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "troca_escolhas_opcao_da_peca"
            columns: ["opcao_id", "troca_peca_id"]
            isOneToOne: false
            referencedRelation: "troca_opcoes"
            referencedColumns: ["id", "troca_peca_id"]
          },
          {
            foreignKeyName: "troca_escolhas_opcao_id_fkey"
            columns: ["opcao_id"]
            isOneToOne: false
            referencedRelation: "troca_opcoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_escolhas_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "troca_pecas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_escolhas_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_peca_id"]
          },
          {
            foreignKeyName: "troca_escolhas_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_peca_id"]
          },
        ]
      }
      troca_opcoes: {
        Row: {
          created_at: string
          foto_url: string | null
          id: string
          motivo: string
          nome: string
          ordem: number
          origem: string
          peca_clube_id: string | null
          preco: number | null
          shopify_variant_id: number | null
          sku: string | null
          troca_peca_id: string
          variante: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          foto_url?: string | null
          id?: string
          motivo?: string
          nome: string
          ordem?: number
          origem: string
          peca_clube_id?: string | null
          preco?: number | null
          shopify_variant_id?: number | null
          sku?: string | null
          troca_peca_id: string
          variante?: string | null
        }
        Update: {
          created_at?: string
          foto_url?: string | null
          id?: string
          motivo?: string
          nome?: string
          ordem?: number
          origem?: string
          peca_clube_id?: string | null
          preco?: number | null
          shopify_variant_id?: number | null
          sku?: string | null
          troca_peca_id?: string
          variante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "troca_opcoes_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "troca_pecas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_opcoes_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_peca_id"]
          },
          {
            foreignKeyName: "troca_opcoes_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_peca_id"]
          },
        ]
      }
      troca_pecas: {
        Row: {
          concluida_em: string | null
          created_at: string
          escolha_opcao_id: string | null
          escolha_tipo: string | null
          escolhida_por: string | null
          id: string
          item_id: string
          respondida_em: string | null
          resultado_diferenca: number | null
          troca_id: string
        }
        ComputedFields: never
        Insert: {
          concluida_em?: string | null
          created_at?: string
          escolha_opcao_id?: string | null
          escolha_tipo?: string | null
          escolhida_por?: string | null
          id?: string
          item_id: string
          respondida_em?: string | null
          resultado_diferenca?: number | null
          troca_id: string
        }
        Update: {
          concluida_em?: string | null
          created_at?: string
          escolha_opcao_id?: string | null
          escolha_tipo?: string | null
          escolhida_por?: string | null
          id?: string
          item_id?: string
          respondida_em?: string | null
          resultado_diferenca?: number | null
          troca_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "troca_pecas_escolha_opcao_fk"
            columns: ["escolha_opcao_id"]
            isOneToOne: false
            referencedRelation: "troca_opcoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_pecas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pedido_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_pecas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_liquido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_pecas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_pecas_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "trocas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_pecas_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "troca_pecas_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_pedido_acerto"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "troca_pecas_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_alvo"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "troca_pecas_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "troca_pecas_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_resumo"
            referencedColumns: ["troca_id"]
          },
        ]
      }
      trocas: {
        Row: {
          acerto_controle_novo: boolean
          acerto_em: string | null
          acerto_por: string | null
          acerto_status: string | null
          cobrir_ate: number
          concluida_em: string | null
          created_at: string
          criado_por: string | null
          enviada_em: string | null
          fator_desconto: number
          id: string
          pedido_id: string
          respondida_em: string | null
          status: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acerto_controle_novo?: boolean
          acerto_em?: string | null
          acerto_por?: string | null
          acerto_status?: string | null
          cobrir_ate?: number
          concluida_em?: string | null
          created_at?: string
          criado_por?: string | null
          enviada_em?: string | null
          fator_desconto: number
          id?: string
          pedido_id: string
          respondida_em?: string | null
          status?: string
          token?: string
          updated_at?: string
        }
        Update: {
          acerto_controle_novo?: boolean
          acerto_em?: string | null
          acerto_por?: string | null
          acerto_status?: string | null
          cobrir_ate?: number
          concluida_em?: string | null
          created_at?: string
          criado_por?: string | null
          enviada_em?: string | null
          fator_desconto?: number
          id?: string
          pedido_id?: string
          respondida_em?: string | null
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      vistoria_execucoes: {
        Row: {
          executada_em: string
          id: number
          ocorrencias: NonNullable<Json>
          qtd_ocorrencias: number
        }
        ComputedFields: never
        Insert: {
          executada_em?: string
          id?: never
          ocorrencias: NonNullable<Json>
          qtd_ocorrencias: number
        }
        Update: {
          executada_em?: string
          id?: never
          ocorrencias?: NonNullable<Json>
          qtd_ocorrencias?: number
        }
        Relationships: []
      }
    }
    Views: {
      v_cadastro_produtos: {
        Row: {
          atualizado_em: string | null
          categoria: string | null
          codigo: string | null
          criado_em: string | null
          criado_por: string | null
          criado_por_nome: string | null
          detalhes: Json | null
          erro: string | null
          foto_ia: string | null
          grade_cor: string | null
          id: string | null
          localizacao: string | null
          multiplicador: number | null
          nome: string | null
          nome_grade: string | null
          observacao: string | null
          olist_id: string | null
          preco_custo: number | null
          preco_venda: number | null
          qtd_referencias: number | null
          qtd_variacoes: number | null
          situacao: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "cadastro_produtos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      v_cadastro_variacoes: {
        Row: {
          atributos: Json | null
          codigo: string | null
          codigo_cor: string | null
          codigo_proprio: boolean | null
          cor: string | null
          corrente_codigo: string | null
          detalhes: Json | null
          id: string | null
          kit: boolean | null
          multiplicador: number | null
          multiplicador_proprio: number | null
          ordem: number | null
          preco_custo: number | null
          preco_proprio: boolean | null
          preco_venda: number | null
          produto_id: string | null
          referencias: string[] | null
          tamanho: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "cadastro_variacoes_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "cadastro_produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cadastro_variacoes_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "v_cadastro_produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      v_cobertura_troca_peca: {
        Row: {
          coberto: number | null
          pedido_id: string | null
          troca_id: string | null
          troca_peca_id: string | null
          venda_origem_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_creditos_cliente: {
        Row: {
          cliente_nome: string | null
          destino: string | null
          id: string | null
          numero: string | null
          pedido_id: string | null
          reembolsado_em: string | null
          reembolsado_por: string | null
          registrado_em: string | null
          registrado_por: string | null
          situacao: string | null
          troca_id: string | null
          usado_em: string | null
          usado_numero: string | null
          usado_pedido_id: string | null
          usado_por: string | null
          valor: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "creditos_cliente_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "creditos_cliente_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "trocas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_pedido_acerto"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_alvo"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_troca_id_fkey"
            columns: ["troca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_resumo"
            referencedColumns: ["troca_id"]
          },
          {
            foreignKeyName: "creditos_cliente_usado_pedido_id_fkey"
            columns: ["usado_pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_usado_pedido_id_fkey"
            columns: ["usado_pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "creditos_cliente_usado_pedido_id_fkey"
            columns: ["usado_pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creditos_cliente_usado_pedido_id_fkey"
            columns: ["usado_pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_item_liquido: {
        Row: {
          coberto: number | null
          id: string | null
          pedido_id: string | null
          valor_antes_cobertura: number | null
          valor_liquido: number | null
          venda_origem_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_item_pago: {
        Row: {
          id: string | null
          pedido_id: string | null
          troca_peca_origem_id: string | null
          valor: number | null
          venda_origem_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_troca_peca_origem_id_fkey"
            columns: ["troca_peca_origem_id"]
            isOneToOne: false
            referencedRelation: "troca_pecas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_troca_peca_origem_id_fkey"
            columns: ["troca_peca_origem_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_peca_id"]
          },
          {
            foreignKeyName: "pedido_itens_troca_peca_origem_id_fkey"
            columns: ["troca_peca_origem_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_peca_id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_ocorrencias: {
        Row: {
          anulada_em: string | null
          ativas_no_pedido: number | null
          cliente_nome: string | null
          conferente_id: string | null
          conferente_nome: string | null
          created_at: string | null
          etapa: string | null
          id: string | null
          item_id: string | null
          item_nome: string | null
          motivo: string | null
          numero: string | null
          observacao: string | null
          pedido_id: string | null
          registrado_por_nome: string | null
          responsavel_id: string | null
          responsavel_nome: string | null
          sku: string | null
          tipo: string | null
          variante: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "ocorrencias_conferente_id_fkey"
            columns: ["conferente_id"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pedido_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_liquido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "ocorrencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_responsavel_id_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id"]
          },
        ]
      }
      v_parte_somada: {
        Row: {
          coberto: number | null
          pedido_id: string | null
          valor_atual: number | null
          valor_retirado: number | null
          venda_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_pecas_em_varios_pedidos: {
        Row: {
          chave: string | null
          foto_url: string | null
          nome: string | null
          pedidos: Json | null
          qtd_pedidos: number | null
          qtd_total: number | null
          sku: string | null
          variante: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_pedido_acerto: {
        Row: {
          acerto_em: string | null
          acerto_por: string | null
          acerto_status: string | null
          bloqueio: string | null
          coberto: number | null
          novo_total: number | null
          pecas: Json | null
          pedido_id: string | null
          saldo: number | null
          total_a_cobrar: number | null
          total_credito: number | null
          total_pago_atual: number | null
          troca_id: string | null
          valor_pago_original: number | null
          valor_pago_pecas_trocadas: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_pedido_alteracoes: {
        Row: {
          a_devolver: number | null
          cliente_paga: number | null
          coberto_loja: number | null
          credito: number | null
          devolvido_em: string | null
          diferenca: number | null
          em: string | null
          entra: Json | null
          escolhida_por: string | null
          id: string | null
          pedido_id: string | null
          por: string | null
          sai: Json | null
          tipo: string | null
          valor: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_pedidos: {
        Row: {
          a_devolver: number | null
          acerto_pendente: boolean | null
          carrinho_url: string | null
          cliente_cpf: string | null
          cliente_email: string | null
          cliente_id: string | null
          cliente_ie: string | null
          cliente_nome: string | null
          cliente_razao_social: string | null
          cliente_telefone: string | null
          created_at: string | null
          cupom: string | null
          data_compra: string | null
          desconto: number | null
          desconto_codigos: string[] | null
          desconto_frete: number | null
          desconto_percentual: number | null
          desconto_pix: number | null
          desconto_sem_cobertura: number | null
          desconto_tipo: string | null
          desconto_valor: number | null
          descontos: Json | null
          embalado_em: string | null
          entrega_bairro: string | null
          entrega_cep: string | null
          entrega_cidade: string | null
          entrega_complemento: string | null
          entrega_logradouro: string | null
          entrega_numero: string | null
          entrega_uf: string | null
          etapa_antes_desvio: string | null
          etapas_permitidas: Json | null
          fase: string | null
          forma_pagamento: string | null
          fotos: Json | null
          frete_cobrado: number | null
          frete_custo: number | null
          frete_diferenca: number | null
          frete_gerado_em: string | null
          frete_na_conta: number | null
          frete_original: number | null
          frete_pago_por: string | null
          frete_peso_g: number | null
          frete_servico: string | null
          frete_tipo: string | null
          id: string | null
          nf_chave: string | null
          nf_emitida_em: string | null
          nf_numero: string | null
          numero: string | null
          observacoes: string | null
          origem: string | null
          pago_em: string | null
          partes: Json | null
          pedido_em: string | null
          pedido_fornecedor_em: string | null
          pedido_fornecedor_numero: string | null
          pendente_rastreio: boolean | null
          postado_em: string | null
          prazo: string | null
          prazo_horas_uteis: number | null
          qtd_adicionais: number | null
          qtd_bipadas: number | null
          qtd_conferidas: number | null
          qtd_encontradas: number | null
          qtd_etiquetadas: number | null
          qtd_linhas: number | null
          qtd_pecas: number | null
          qtd_problemas: number | null
          rastreio: string | null
          rastreio_enviado_em: string | null
          rastreio_url: string | null
          responsaveis: Json | null
          shopify_order_id: number | null
          shopify_url: string | null
          somada_a_numero: string | null
          somada_em: string | null
          somar_em: string | null
          status: string | null
          status_desde: string | null
          subtotal: number | null
          token_publico: string | null
          total: number | null
          total_geral: number | null
          total_pago: number | null
          troca_coberto: number | null
          updated_at: string | null
          valor_pago: number | null
          valor_pago_somado: number | null
          valor_pecas_com_desconto: number | null
          valor_pecas_pacote: number | null
          valor_removido: number | null
          valor_somado: number | null
          valor_total: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pedidos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["somar_em"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["somar_em"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["somar_em"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_somar_em_fkey"
            columns: ["somar_em"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_pedidos_operacao: {
        Row: {
          a_devolver: number | null
          acerto_pendente: boolean | null
          cliente_decidiu: boolean | null
          cliente_nome: string | null
          cliente_telefone: string | null
          etapa_antes_desvio: string | null
          etapas_permitidas: Json | null
          fase: string | null
          fotos: Json | null
          horas_na_etapa: number | null
          id: string | null
          nf_chave: string | null
          numero: string | null
          origem: string | null
          pedido_em: string | null
          pendente_rastreio: boolean | null
          prazo: string | null
          prazo_horas_uteis: number | null
          qtd_bipadas: number | null
          qtd_conferidas: number | null
          qtd_encontradas: number | null
          qtd_linhas: number | null
          qtd_pecas: number | null
          responsaveis: Json | null
          shopify_url: string | null
          status: string | null
          status_desde: string | null
          termometro: string | null
          troca_decididas: number | null
          troca_pecas_abertas: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_producao_pessoa: {
        Row: {
          dia: string | null
          etapa: string | null
          pecas: number | null
          pedidos: number | null
          pessoa: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_tempo_etapas: {
        Row: {
          cliente_nome: string | null
          em_andamento: boolean | null
          entrou_em: string | null
          entrou_por: string | null
          etapa: string | null
          horas_corridas: number | null
          horas_uteis: number | null
          numero: string | null
          origem: string | null
          pedido_id: string | null
          proxima_etapa: string | null
          saiu_em: string | null
          saiu_por: string | null
          visita: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_troca_alvo: {
        Row: {
          acerto_em: string | null
          acerto_por: string | null
          acerto_status: string | null
          pedido_id: string | null
          troca_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_troca_base: {
        Row: {
          cobrir_ate: number | null
          denominador: number | null
          item_id: string | null
          numerador: number | null
          pago: number | null
          pedido_id: string | null
          qtd: number | null
          troca_id: string | null
          troca_peca_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "troca_pecas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pedido_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_pecas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_liquido"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_pecas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_item_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_troca_carrinho: {
        Row: {
          cliente_paga_previsto: number | null
          coberto_previsto: number | null
          diferenca: number | null
          item_id: string | null
          itens: Json | null
          pedido_id: string | null
          troca_id: string | null
          troca_peca_id: string | null
          unidades: number | null
          valor_escolhido: number | null
          valor_pago_item: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "troca_escolhas_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "troca_pecas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_escolhas_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "v_cobertura_troca_peca"
            referencedColumns: ["troca_peca_id"]
          },
          {
            foreignKeyName: "troca_escolhas_troca_peca_id_fkey"
            columns: ["troca_peca_id"]
            isOneToOne: false
            referencedRelation: "v_troca_base"
            referencedColumns: ["troca_peca_id"]
          },
        ]
      }
      v_troca_resumo: {
        Row: {
          coberto: number | null
          cobrir_ate: number | null
          diferenca_bruta: number | null
          diferenca_total: number | null
          pecas_respondidas: number | null
          pecas_total: number | null
          pedido_id: string | null
          total_pago: number | null
          troca_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_parte_somada"
            referencedColumns: ["venda_id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "v_pedidos_operacao"
            referencedColumns: ["id"]
          },
        ]
      }
      v_troca_valores: {
        Row: {
          cliente_paga_previsto: number | null
          coberto_previsto: number | null
          diferenca: number | null
          item_id: string | null
          opcao_id: string | null
          pedido_id: string | null
          qtd: number | null
          situacao: string | null
          tipo: string | null
          troca_id: string | null
          troca_peca_id: string | null
          valor_opcao: number | null
          valor_pago_item: number | null
          valor_unit: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_vistoria_resumo: {
        Row: {
          executada_em: string | null
          id: number | null
          ocorrencias: Json | null
          qtd_ocorrencias: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      acerto_operacional: { Args: { p_pedido: string }; Returns: Json }
      adicionar_itens: {
        Args: { p_itens: Json; p_pedido: string; p_somar?: boolean }
        Returns: undefined
      }
      alterar_item: {
        Args: { p_campos: Json; p_item: string }
        Returns: undefined
      }
      anotar_item: {
        Args: { p_item: string; p_nota: string }
        Returns: undefined
      }
      anular_ocorrencia: { Args: { p_id: string }; Returns: undefined }
      autor_da_etapa: {
        Args: { p_etapa: string; p_pedido: string }
        Returns: string
      }
      avancar_pecas: { Args: { p_pedido: string }; Returns: string }
      bipar: {
        Args: { p_codigo: string; p_item: string; p_pedido: string }
        Returns: string
      }
      bipar_ajustar: {
        Args: { p_delta: number; p_item: string }
        Returns: number
      }
      bling_situacao: {
        Args: Record<PropertyKey, never>
        Returns: {
          conectado: boolean
          contato_definido: boolean
          contato_nome: string
          expira_em: string
        }[]
      }
      cadastro_atributos_legado: {
        Args: {
          codigo_cor: string
          cor: string
          grade_cor: string
          nome_grade: string
          tamanho: string
        }
        Returns: Json
      }
      cadastro_chave_texto: { Args: { t: string }; Returns: string }
      cadastro_codigo_em_rascunho: {
        Args: { p_codigo: string; p_ignorar?: string }
        Returns: string
      }
      cadastro_codigo_filho: {
        Args: { codigo_cor: string; codigo_pai: string; tamanho: string }
        Returns: string
      }
      cadastro_codigo_info: { Args: { codigo: string }; Returns: Json }
      cadastro_codigo_medida: { Args: { tamanho: string }; Returns: string }
      cadastro_codigo_variacao: {
        Args: {
          categoria: string
          codigo_cor: string
          codigo_pai: string
          tamanho: string
        }
        Returns: string
      }
      cadastro_detalhes_limpar: { Args: { d: Json }; Returns: Json }
      cadastro_excluir: { Args: { p_id: string }; Returns: undefined }
      cadastro_olist_conferir: {
        Args: { codigos: string[]; familias: string[] }
        Returns: Json
      }
      cadastro_ordem_grupo: { Args: { tipo: string }; Returns: number }
      cadastro_preco: {
        Args: { multiplicador: number }
        Returns: {
          custo: number
          venda: number
        }[]
      }
      cadastro_previa: { Args: { dados: Json }; Returns: Json }
      cadastro_previa_legado: { Args: { dados: Json }; Returns: Json }
      cadastro_rascunho_descartar: {
        Args: { p_id: string }
        Returns: undefined
      }
      cadastro_rascunho_salvar: {
        Args: { p_dados: Json; p_id: string }
        Returns: undefined
      }
      cadastro_resumo: { Args: Record<PropertyKey, never>; Returns: Json }
      cadastro_salvar: { Args: { dados: Json }; Returns: string }
      cadastro_sem_acento: { Args: { t: string }; Returns: string }
      cadastro_sigla_sugerida: {
        Args: { nome: string; usadas?: string[] }
        Returns: string
      }
      cadastro_tipo_grupo: { Args: { grupo: string }; Returns: string }
      cadastro_variacao_montar: {
        Args: { p_atributos: Json; p_pai: string }
        Returns: Json
      }
      categorias_catalogo: {
        Args: Record<PropertyKey, never>
        Returns: {
          categoria: string
          total: number
        }[]
      }
      codigo_base: { Args: { codigo: string }; Returns: string }
      codigo_modelo: { Args: { codigo: string }; Returns: string }
      contagem_repetidas: { Args: Record<PropertyKey, never>; Returns: number }
      contagens_pedidos: { Args: Record<PropertyKey, never>; Returns: Json }
      corrigir_frete_pedido: {
        Args: {
          p_cobrado?: number
          p_dados?: Json
          p_pago_por: string
          p_pedido: string
        }
        Returns: undefined
      }
      creditos_do_pedido: {
        Args: { p_pedido: string }
        Returns: {
          id: string
          numero: string
          pedido_id: string
          registrado_em: string
          situacao: string
          usado_aqui: boolean
          valor: number
        }[]
      }
      criar_venda: {
        Args: { p?: Json }
        Returns: {
          id: string
          numero: string
        }[]
      }
      decisao_troca: {
        Args: { p_pedido: string; p_status: string }
        Returns: Json
      }
      desfazer_soma: { Args: { p_pedido: string }; Returns: undefined }
      designar: {
        Args: { p_etapa: string; p_membro: string; p_pedido: string }
        Returns: undefined
      }
      duplicar_venda: {
        Args: { p_pedido: string }
        Returns: {
          id: string
          numero: string
        }[]
      }
      encontrar_peca: { Args: { p_item: string }; Returns: undefined }
      enviar_troca: { Args: { p_troca: string }; Returns: undefined }
      etapa_da_esteira: {
        Args: { p_antes: string; p_status: string }
        Returns: string
      }
      etapa_da_ocorrencia: { Args: { p_motivo: string }; Returns: string }
      excluir_membro: { Args: { p_membro: string }; Returns: undefined }
      excluir_pedido: { Args: { p_pedido: string }; Returns: undefined }
      exigir_gestor: { Args: Record<PropertyKey, never>; Returns: undefined }
      exigir_pedido: { Args: { p_pedido: string }; Returns: undefined }
      exigir_pedido_da_peca_troca: {
        Args: { p_peca: string }
        Returns: undefined
      }
      exigir_pedido_da_troca: { Args: { p_troca: string }; Returns: undefined }
      exigir_pedido_do_credito: {
        Args: { p_credito: string }
        Returns: undefined
      }
      exigir_pedido_do_item: { Args: { p_item: string }; Returns: undefined }
      faltas_para_pagar: { Args: { p: Json }; Returns: string[] }
      fator_pedido: { Args: { p_pedido: string }; Returns: number }
      fechar_financeiro: { Args: { p_pedido: string }; Returns: undefined }
      feriados_ate: { Args: Record<PropertyKey, never>; Returns: string }
      garantir_troca: {
        Args: { p_itens: string[]; p_pedido: string }
        Returns: string
      }
      horas_uteis: { Args: { ate: string; de: string }; Returns: number }
      importar_pedido_shopify: { Args: { p: Json }; Returns: boolean }
      indicadores_fila: { Args: Record<PropertyKey, never>; Returns: Json }
      indicadores_passagens: {
        Args: { p_ate: string; p_de: string }
        Returns: {
          etapa: string
          horas: number
          meta: number
          numero: string
          pecas: number
          pedido_id: string
          pessoa: string
          saiu_em: string
        }[]
      }
      indicadores_pessoas: {
        Args: { p_ate: string; p_de: string }
        Returns: {
          bipagem: number
          conferencia: number
          embalagem: number
          enviar_rastreio: number
          erros_pegos_bipagem: number
          faltas_indevidas: number
          faturamento: number
          minutos_por_peca_separacao: number
          nome: string
          pessoa_id: string
          problemas_cliente: number
          pronto_envio: number
          separacao: number
        }[]
      }
      indicadores_resumo: {
        Args: { p_ate: string; p_de: string }
        Returns: Json
      }
      item_coberto: {
        Args: { p_item: string; p_origem: string; p_valor: number }
        Returns: number
      }
      listar_inconsistencias: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalhe: string
          numero: string
          pedido_id: string
          regra: string
        }[]
      }
      lives: {
        Args: Record<PropertyKey, never>
        Returns: {
          live_em: string
          pecas: number
        }[]
      }
      marcar_devolvido: {
        Args: { p_desfazer?: boolean; p_pedido: string }
        Returns: undefined
      }
      marcar_falta: {
        Args: { p_item: string; p_qtd: number; p_status?: string }
        Returns: string
      }
      marcar_pecas: {
        Args: { p_marcas: Json; p_pedido: string }
        Returns: Json
      }
      marcar_reembolsado: {
        Args: { p_credito: string; p_desfazer?: boolean }
        Returns: undefined
      }
      membro_atual: { Args: Record<PropertyKey, never>; Returns: string }
      membro_ve_peca_troca: {
        Args: { p_membro: string; p_peca: string }
        Returns: boolean
      }
      membro_ve_pedido: {
        Args: { p_membro: string; p_pedido: string }
        Returns: boolean
      }
      membro_ve_troca: {
        Args: { p_membro: string; p_troca: string }
        Returns: boolean
      }
      mesma_cliente: {
        Args: {
          a: Omit<
            Database["public"]["Tables"]["pedidos"]["Row"],
            Database["public"]["Tables"]["pedidos"]["ComputedFields"]
          >
          b: Omit<
            Database["public"]["Tables"]["pedidos"]["Row"],
            Database["public"]["Tables"]["pedidos"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      mover_etapa: {
        Args: { p_destino: string; p_pedido: string }
        Returns: string
      }
      normalizar_descontos: { Args: { p_bruto: Json }; Returns: Json }
      pascoa: { Args: { p_ano: number }; Returns: string }
      pecas_repetidas: {
        Args: { p_avancadas?: boolean; p_pedidos?: string[] }
        Returns: {
          chave: string
          foto_url: string
          nome: string
          pedidos: Json
          qtd_pedidos: number
          qtd_total: number
          sku: string
          variante: string
        }[]
      }
      pode_ver_pedido: { Args: { p_pedido: string }; Returns: boolean }
      pontuacao_componentes: {
        Args: {
          p_media_pecas: number
          p_ocorrencias: number
          p_pecas: number
          p_prazo_pct: number
        }
        Returns: {
          prazo: number
          producao: number
          qualidade: number
          total: number
        }[]
      }
      pontuacao_mes: {
        Args: { p_mes: string }
        Returns: {
          barra: number
          bonus: boolean
          nome: string
          ocorrencias: number
          ocorrencias_por_100: number
          pecas: number
          pessoa_id: string
          pontuacao: number
          posicao: number
          prazo: number
          prazo_pct: number
          problemas_cliente: number
          producao: number
          qualidade: number
        }[]
      }
      prazo_envio: { Args: { pago: string }; Returns: string }
      precos_etiqueta_live: {
        Args: { p_ids: string[]; p_pct: number }
        Returns: {
          codigo: string
          id: string
          preco: number
          preco_desconto: number
        }[]
      }
      preencher_responsaveis_padrao: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      quem_fez_etapas: {
        Args: { p_pedido: string }
        Returns: {
          concluida_em: string
          etapa: string
          membro_id: string
          nome: string
          ordem: number
        }[]
      }
      reavaliar_etapa: { Args: { p_pedido: string }; Returns: undefined }
      reconciliar_acertos: {
        Args: { p_pedido: string; p_priorizar?: string }
        Returns: undefined
      }
      registrado_por_atual: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      registrar_credito: {
        Args: { p_destino: string; p_troca: string }
        Returns: string
      }
      registrar_erro_bipagem: {
        Args: {
          p_item: string
          p_motivo: string
          p_obs?: string
          p_responsavel?: string
        }
        Returns: string
      }
      registrar_falta_indevida: { Args: { p_item: string }; Returns: undefined }
      registrar_movimento_troca: {
        Args: { p_anterior: string; p_novo: string; p_troca: string }
        Returns: number
      }
      registrar_problema_entrega: {
        Args: {
          p_etapa?: string
          p_item?: string
          p_motivo: string
          p_obs?: string
          p_pedido: string
          p_responsavel?: string
        }
        Returns: string
      }
      registrar_vistoria: { Args: Record<PropertyKey, never>; Returns: number }
      regras_etapas: { Args: { p: Json }; Returns: Json }
      reiniciar_pedido: {
        Args: { p_etapa: string; p_pedido: string; p_tudo: boolean }
        Returns: undefined
      }
      responsavel_padrao_de: { Args: { p_etapa: string }; Returns: string }
      responsavel_sugerido: {
        Args: { p_etapa: string; p_item?: string; p_pedido: string }
        Returns: string
      }
      romaneio_publico: { Args: { p_token: string }; Returns: Json }
      rotulo_motivo: { Args: { p_motivo: string }; Returns: string }
      sair_do_desvio: { Args: { p_pedido: string }; Returns: string }
      saldo_financeiro: { Args: { p_pedido: string }; Returns: number }
      salvar_modelo_clube: { Args: { p: Json }; Returns: Json }
      sincronizar_bling_agendado: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sincronizar_olist_agendado: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sincronizar_shopify_agendado: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      somar_pedido: {
        Args: { p_pedido: string; p_principal: string }
        Returns: undefined
      }
      somar_venda: {
        Args: {
          p_forma: string
          p_pago_em?: string
          p_valor: number
          p_venda: string
        }
        Returns: undefined
      }
      sou_gestor: { Args: Record<PropertyKey, never>; Returns: boolean }
      sou_sistema: { Args: Record<PropertyKey, never>; Returns: boolean }
      substituir_item: {
        Args: { p_item: string; p_itens: Json }
        Returns: string
      }
      sugerir_troca: {
        Args: {
          p_busca?: string
          p_categoria?: string
          p_faixa?: number
          p_incluir_pedido?: boolean
          p_item: string
          p_modo?: string
          p_so_sem_estoque?: boolean
        }
        Returns: {
          cliente_paga_previsto: number
          coberto_previsto: number
          diferenca: number
          foto_url: string
          motivo: string
          no_pedido: boolean
          preco: number
          preco_cliente: number
          produto: string
          produto_id: number
          situacao: string
          sku: string
          variant_id: number
          variante: string
          vende_sem_estoque: boolean
        }[]
      }
      termometro_etapa: {
        Args: { p_horas: number; p_status: string }
        Returns: string
      }
      troca_acerto: {
        Args: { p_status: string; p_troca: string }
        Returns: boolean
      }
      troca_aprovar: {
        Args: {
          p_opcao?: string
          p_peca: string
          p_tipo: string
          p_troca: string
        }
        Returns: boolean
      }
      troca_aprovar_carrinho: {
        Args: { p_peca: string; p_troca: string }
        Returns: boolean
      }
      troca_carrinho: {
        Args: {
          p_item: string
          p_opcao: string
          p_qtd: number
          p_token: string
        }
        Returns: boolean
      }
      troca_carrinho_aplicar: {
        Args: { p_opcao: string; p_peca: string }
        Returns: undefined
      }
      troca_carrinho_definir: {
        Args: { p_opcao: string; p_peca: string }
        Returns: undefined
      }
      troca_concluir_peca: {
        Args: {
          p_escolha_tipo: string
          p_opcao: string
          p_peca: string
          p_tipo: string
          p_troca: string
          p_versao?: string
        }
        Returns: boolean
      }
      troca_escolher: {
        Args: {
          p_item: string
          p_opcao?: string
          p_tipo: string
          p_token: string
        }
        Returns: boolean
      }
      troca_fator: { Args: { p_item: string }; Returns: number }
      troca_painel: { Args: { p_pedido: string }; Returns: Json }
      troca_publica: { Args: { p_token: string }; Returns: Json }
      troca_recalcular_escolha: { Args: { p_peca: string }; Returns: undefined }
      troca_saldo_liquido: { Args: { p_troca: string }; Returns: number }
      troca_valor_pago: {
        Args: { p_item: string }
        Returns: {
          qtd: number
          valor_pago: number
          valor_pago_unit: number
        }[]
      }
      usar_credito: {
        Args: { p_credito: string; p_desfazer?: boolean; p_pedido: string }
        Returns: undefined
      }
      usuario_atual_email: { Args: Record<PropertyKey, never>; Returns: string }
      valor_linha_shopify: {
        Args: {
          i: Omit<
            Database["public"]["Tables"]["pedido_itens"]["Row"],
            Database["public"]["Tables"]["pedido_itens"]["ComputedFields"]
          >
          p_linha: string
          p_qtd: number
          p_valor: number
        }
        Returns: number
      }
      valores_nota: { Args: { p_pedido: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
