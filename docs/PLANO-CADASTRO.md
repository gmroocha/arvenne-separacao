# Plano: Cadastro de produtos (`/cadastro`) — foto → Magnific → Olist → Shopify

## Contexto
Há umas 2.000 peças no armário para cadastrar. Hoje é manual e lento. As meninas, no celular, cadastram uma peça
por vez (3 fotos de referência, código, nome, grade, cores, preço). À noite o app gera sozinho a foto de produto
no Magnific (créditos do plano Plus, 65–75 por foto). Depois de aprovada, o app cria o produto na Olist com uma
marcação, e alguém manda o lote para a Shopify pelo painel da Olist. A API da Olist não tem comando para enviar
à loja (conferido em 07/12).

## Decisões já tomadas (Gustavo, 07/12)
- Fica dentro do arvenne-separacao (mesmo login, mesmo Time, mesma função `bling`).
- Celular, uma peça por vez, sem esperar a foto. Foto IA: 1 por peça, 2K, 3:4, gerada em lote à noite, com créditos do app.
- Nome: padrão Olist de 03/12 (regra `titulo()` de `~/arvenne-brain/scripts/olist_nomes_titulo_fn.py`), editável.
- Grade: anel N°12–N°24 + "outro", marcando só tem/não tem. "+ Cor": outra cor tem outro código LR e vira variação do
  mesmo pai (regra de 01/12, `olist_plano_codigos.py`: filho = código da cor + `-` + tamanho). "+ variação personalizada".
- Preço de venda = multiplicador × 4,75; custo = multiplicador × 4,52 ÷ 2,1. **A conta fica no banco.** O preço é o mesmo
  para todas as variações, e dá para mudar o de uma.
- Escondidos: NCM 7117.19.00, peso 0,01, unidade PÇ, fornecedor LR PRATAS, categoria pelo tipo de peça. Sem descrição.
- Foto aprovada numa tela que mostra a referência ao lado da final (meninas e gestor aprovam); sem conferência automática pelo Claude.
- Modelo e texto do pedido para o Magnific: testados depois com as primeiras fotos reais. Ficam editáveis numa tela do gestor.

## Como o app gera a foto sozinho (decisão técnica)
O Magnific só usa os créditos do plano quando é chamado pelo MCP (a API REST é cobrada à parte). O MCP é aberto:
o login dele é OAuth padrão, com cadastro automático de aplicativo e token de renovação (conferido em
`mcp.magnific.com/.well-known/oauth-protected-resource`). Então uma função Edge `magnific` faz como a `bling` já faz:
- O gestor clica uma vez em "Conectar Magnific" no Time e autoriza. O token fica numa tabela que só o servidor lê,
  igual a `bling_conexao`.
- Um agendamento noturno (pg_cron, padrão de `20261122190000_shopify_automatica.sql`) chama a função a cada poucos
  minutos. Em cada chamada ela sobe as referências e pede a geração (`images_generate` com `references`), ou recolhe
  as que ficaram prontas e grava a foto no Storage. São poucas peças por chamada, por causa do limite de tempo das
  funções Edge.
- O computador do Gustavo não precisa ficar ligado e não se gasta token do Claude.
- **Risco:** o Magnific pode recusar cliente próprio no MCP. Por isso a fase 2 começa com uma prova de conexão.
  Se for recusada, o plano B é a API do Google (Gemini, o mesmo Nano Banana), com chave própria: cerca de US$ 0,13
  por foto 2K no Pro, uns R$ 1.500 para 2.000 fotos. A API do Magnific não serve, porque o pagamento por uso está
  sendo encerrado e ela passa a exigir plano Business ou Enterprise.

## Fases (cada uma é entregue e testada antes da seguinte)

### Fase 1: cadastro no celular, sem IA (`executor-pesado` faz o banco, depois `executor` faz a tela)
**Banco** (migration nova, GRANT explícito, RLS com `(select fn())`, nada apagado de verdade):
- `cadastro_produtos` (o pai): código pai, nome, tipo/categoria, multiplicador, situação (`rascunho` → `aguardando_foto`
  → `foto_pronta` → `aprovado` → `na_olist`; `excluido_em`), quem cadastrou, `olist_id`, erro.
- `cadastro_variacoes`: cor, código da cor, tamanho, código filho (montado pela regra de 01/12 numa função SQL),
  preço próprio opcional.
- `cadastro_fotos`: 3 referências (caminho no Storage) e a foto IA (caminho, modelo, créditos, situação, tentativas).
- `cadastro_config` (só gestor): modelo, texto do pedido, resolução, formato, lote por noite.
- Funções: `cadastro_precos(id)` (venda e custo por variação, arredondados no banco), `cadastro_salvar(jsonb)`
  (salva o pai e as variações de uma vez; valida código repetido no cadastro e grade vazia).
- Bucket novo `referencias`, privado, 20 MB, só imagem. O bucket `fotos` corta em 2 MB e a função `comprimirFoto`
  reduz a imagem, por isso as referências usam um envio próprio, sem compressão.
- Quem vê: funcionária vê e edita o que cadastrou enquanto não foi aprovado; o gestor vê tudo.

**Tela** `/cadastro` (rota ao lado de `live` em `src/App.tsx:61`, item no menu `AppSidebar.tsx`, para todos):
1. Fotos: 3 quadros que abrem a câmera (`capture="environment"`), com miniatura e refazer.
2. Código: digitar é o padrão. Ao sair do campo, busca o nome na função `bling`, que já existe; o nome vem pela regra
   `titulo()` (portada para `src/lib/nomeProduto.ts`, com testes dos exemplos do arvenne-brain) e é editável.
   Avisa se o código já foi cadastrado no app. O aviso "já existe na Olist" entra na fase 3, com a função `olist`.
3. Grade: chips N°12–N°24 + "outro" (texto livre), toque liga/desliga. Ou "sem tamanho".
4. "+ Cor": nome da cor + código LR da cor; repete a grade. "+ variação personalizada".
5. Multiplicador → mostra venda e custo vindos do banco; "mudar preço" por variação.
6. Salvar → volta para uma peça nova com o teclado no código. Lista "Cadastradas hoje" com a situação.
- Celular primeiro, shadcn, Inter Tight, sem `font-bold`; capturas em claro e escuro.

### Fase 2: foto IA à noite (`executor-pesado`)
- Prova de conexão primeiro (Opus): OAuth + 1 geração de teste com o "sim" do Gustavo (≈65 créditos).
- Função Edge `magnific`: `conectar_inicio`/`conectar_fim` (gestor), `rodar_lote` (cron ou botão "Gerar agora" do gestor),
  `situacao` (créditos e fila). Usa `simulate_cost` antes de cada lote e para se faltar crédito.
- Tabela `magnific_conexao` (só service_role). Cron noturno 22h–6h a cada 5 min, com limite de peças por noite.
- Tela do gestor (aba no `/cadastro`): conexão, saldo, fila, modelo e texto do pedido editáveis, "Gerar agora".
- Simulador `scripts/simulacao/magnific.mjs` (MCP falso) para os testes; nenhum teste chama o Magnific real.

### Fase 3: aprovação e Olist (`executor-pesado`)
- Tela "Aprovar fotos": referência × final lado a lado; Aprovar / Refazer (com observação, volta para a fila) / Editar dados.
- Função Edge `olist` (token `OLIST_TOKEN` gravado pelo Gustavo no painel do Supabase): `buscar_codigo`;
  `criar_produto` (`produto.incluir` v2 com pai + variações Cor/Tamanho, preço, custo, campos escondidos, imagem
  pela URL pública da foto aprovada, tag "pronto para loja"). Grava `olist_id` e passa para `na_olist`.
- Botão "Enviar aprovados para a Olist" (gestor), em lote, com erros por peça na tela.
- Simulador `scripts/simulacao/olist.mjs`.
- Passo a passo para o Gustavo em `docs/PASSO-A-PASSO.md`: gravar `OLIST_TOKEN`, conectar o Magnific, e como filtrar
  a tag no painel da Olist e enviar o lote para a Shopify.

## Testes
- Banco (PGlite, `tests/banco/cadastro.test.mjs`): conta do preço (venda, custo, preço próprio), código filho pela regra,
  RLS (funcionária × gestor × outra funcionária), nada apagado, máquina de situação.
- Unidade: `nomeProduto` com os exemplos do arvenne-brain.
- E2E (`tests/e2e/cadastro.spec.mjs`, celular e PC): cadastrar peça com 2 cores e grade; aprovar; enviar para a Olist
  (simulada). `esteira-ponta-a-ponta` continua passando.
- Capturas: `/cadastro` e aprovação, celular claro e escuro.
- Fim de cada fase: `revisor` lê o diff; o Opus junta; `db push --dry-run` e depois `--yes` com o "sim" do Gustavo.

## O que o Gustavo precisa fazer (no fim de cada fase)
- Fase 1: dizer "sim" para o `db push`.
- Fase 2: autorizar o Magnific (1 clique no Time) e dizer "sim" para a geração de teste.
- Fase 3: gravar `OLIST_TOKEN` no painel do Supabase (passo a passo no doc) e conferir o primeiro produto na Olist.

## Andamento (07/12/2026)
- Fase 1, banco: commit `371e641` (tabelas `cadastro_*`, views `v_cadastro_produtos`/`v_cadastro_variacoes`,
  funções `cadastro_salvar`/`cadastro_excluir`/`cadastro_preco`/`cadastro_codigo_filho`, bucket `referencias`,
  `src/lib/nomeProduto.ts`, ação `buscar_produto` na função `bling`). Migration NÃO aplicada; função `bling` NÃO publicada.
- Correções da revisão: juntadas em 07/12 (branch `cadastro-correcoes-wip` já incorporado). Suíte conferida: banco
  53 arquivos / 445 testes, `test:rapido` 329 testes, tudo passando. Os 8 itens têm teste: 1, 2 e 5 em
  `tests/banco/cadastro.test.mjs` ("Olist: ...", "referências: ..."), 3 ("editar: ... mantém o id"), 4 ("multiplicador"),
  6 em `tests/unidade/nomeProduto.test.ts` (`CORRENTE (10MM)`), 7 em `tests/unidade/bling-edge.test.mjs` (502 em
  português), 8 ("volume: 2.000 produtos e 10.000 variações"). Falta só juntar na `main` (com o "sim" do Gustavo).
- Correções da revisão: juntadas e conferidas (banco 445, rápido 329).
- Fase 1, tela `/cadastro` (08/12/2026): pronta e testada (e2e celular e PC, unidade, acessibilidade). Detalhes em `docs/ESTADO-ATUAL.md`. Códigos das variações só aparecem depois de salvar.
- Próximo: `revisor`, juntar na `main`, `db push` (dry-run antes) e publicar a função `bling` com o "sim" do Gustavo; depois a Fase 2.
- Magnific (testado 07/12): Relax/Unlimited NÃO vale pelo MCP; 2K 3:4 custa 75 créditos (Nano Banana Pro) ou 65 (2.1).
  Modelo e texto do pedido serão testados com as primeiras fotos reais.
