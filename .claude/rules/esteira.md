---
paths:
  - "src/**"
  - "supabase/**"
  - "tests/**"
  - "scripts/**"
---

# A esteira em detalhe (desde 17/11/2026; Embalagem e Frete juntas desde 19/11/2026)

Resumo e regras gerais no CLAUDE.md da raiz. Este arquivo carrega sozinho quando o Claude abre código do app.

**Etapas:** Separação (com "Imprimir todas as etiquetas") → Conferência (cola a etiqueta) → Bipagem → Nota fiscal (com a
**chave de acesso** da nota, 44 números, opcional, em `pedidos.nf_chave`; ela aparece no bloco Frete com botão Copiar) →
**Embalagem e frete** (uma etapa só, status `embalagem`, dois botões: "Embalado" e "Frete gerado", em qualquer ordem; só
vai para a Postagem com os dois; o status `frete` continua aceito no banco só por causa do histórico, nenhum pedido novo
entra nele) → Postagem (aqui se cola o link de rastreio) → **Enviar rastreio** (status `enviar_rastreio`, só pedidos que
não são da Shopify: link, WhatsApp com a mensagem pronta e "Mensagem enviada"; pedido da Shopify pula esta etapa) →
**Concluído** (status `enviado` no banco; página `/concluidos`, só abas A caminho e Entregues; **só o gestor** reabre um
pedido concluído com `mover_etapa`, que volta para uma etapa anterior e desfaz o trabalho dali em diante, inclusive a
entrega). Não existe etapa Etiquetagem. A posição de uma etapa depende da origem do pedido (`passosDe(origem)` em
`src/lib/status.ts`).

**Tempo na etapa e termômetro (19/11/2026):** cada etapa tem uma meta em horas úteis (`metas_etapa`, editável no Time); a
view `v_pedidos_operacao` entrega `horas_na_etapa` e `termometro` (verde até a meta, amarelo até o dobro, vermelho acima;
nulo na Fila, em "Aguardando cliente" e fora da esteira; "Avisar cliente" tem meta própria). A conta é do banco
(`termometro_etapa`); o cartão só exibe: traço de 1,5 px só em amarelo e vermelho (verde = cartão normal, só o pontinho
verde ao lado do tempo). Atalho "Metas" na Expedição leva a `/time#metas`.

**"Cliente decidiu":** coluna derivada da Expedição (não é status): pedidos em `avisar_cliente`/`aguardando_cliente` cuja
troca já tem peça escolhida pela cliente e não concluída (`cliente_decidiu` em `v_pedidos_operacao`).

**Peças e avanço:** cada peça anda sozinha; o pedido fica na etapa da peça mais atrasada e avança sozinho (função
`marcar_pecas` em lote, `avancar_pecas`, avanço automático dos documentos no gatilho `tg_pedidos_antes`). Mover de etapa à
mão e "Concluir pedido" são `mover_etapa` (grava `etapas_puladas`; voltar grava `reiniciado`). Progresso de peça vai em
lote por `src/lib/lotePecas.ts`: valores absolutos, uma requisição em voo por pedido; não adicione gravação peça a peça
nem gatilho caro por clique.

**Papéis e quem vê o quê (Fase 2, desde 19/11/2026):** `gestor` vê e faz tudo; `funcionaria` vê SÓ os pedidos em que é
responsável pela **etapa atual** (`pedidos.responsaveis ->> etapa atual = membro_atual()`; desvio vale como a etapa de
origem, `novo` como separação). Quando o pedido muda de etapa ele some para quem fez e aparece para a responsável da etapa
nova; sem responsável na etapa atual, só o gestor vê. É RLS (`pode_ver_pedido()` em `pedidos` e tabelas filhas; views são
`security_invoker`); funções `security definer` que mexem em pedido chamam `exigir_pedido()`/`exigir_gestor()` no começo.
Só o gestor cria venda, designa, exclui, soma e mexe no Time/metas. Chamada sem pessoa (cron, gatilhos, service_role:
`sou_sistema()`) passa. **Responsável padrão por etapa** (`responsavel_padrao`, Time > "Quem cuida de cada etapa"):
`tg_pedidos_antes` preenche `responsaveis[etapa]` quando o pedido entra numa etapa sem ninguém.

**Login por usuário:** o gestor cria o acesso no Time (função Edge `equipe-acesso`); o app monta o e-mail interno
invisível `usuario@equipe.arvenne.invalid` (regra única em `src/lib/loginInterno.ts` e
`supabase/functions/_shared/usuario.ts`, testada igual); o Gustavo entra com o e-mail dele. `membro_atual()` acha a pessoa
pelo `equipe.user_id` ou, sem ele, pelo e-mail. Nenhum e-mail vai em migration.

**Live (25/11/2026):** peças da live são `pecas_clube` com `catalogo = 'live'` e `live_em` (data); página `/live` visível
para todos (gestor e funcionárias), com etiquetas; no pedido entram como origem `clube`.

**Métricas e indicadores:** prazo/atraso, produção por pessoa (`v_producao_pessoa`), mudanças depois de pago e tempo por
etapa do pedido (`v_tempo_etapas`); nada de histórico clique a clique. **Indicadores (Fase 4):** página `/indicadores`, só
gestor; toda a conta fica nas funções `indicadores_*` e `pontuacao_mes` (fórmula da pontuação em
`pontuacao_componentes`), a tela só exibe.

**Teste principal da esteira:** `tests/e2e/esteira-ponta-a-ponta.spec.mjs` (precisa continuar passando em celular e PC).
