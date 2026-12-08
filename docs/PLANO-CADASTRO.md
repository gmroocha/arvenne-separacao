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

### Grade por tipo e conjunto com corrente como kit (decidido em 07/12; migration `20261208100000_cadastro_grade_kit.sql`)
- Botões de cada tipo (os mesmos que a Olist já usa; `GRADES` em `src/lib/cadastro.ts`): **Anel** N°14, 16, 18, 20, 22 e "Mais tamanhos"
  (N°10 a 13, 15, 17, 19, 21, 23, 24); **Brinco** 4, 6, 8, 10, 12 mm (sem 6x12/8x14); **Colar** 40, 45, 50, 60, 70 cm; **Corrente**
  com dois modos, comprimento (como colar) ou espessura (1 a 6 e 8 mm); **Pulseira** espessura; **Pingente** P/M/G ou criança
  (Menino/Menina); **Conjunto** Sem corrente, Com V12 40 cm, Com V12 45 cm; **Tornozeleira** e **Outro** só "Outro" e "Sem tamanho".
- `cadastro_produtos.nome_grade` (Tamanho, Espessura, CORRENTE, Criança) guarda como a grade varia (é o nome da variação na Olist);
  a tela manda, o banco deduz pela categoria quando não vem. Trocar de tipo limpa os botões fixos que não existem no novo e
  mantém os escritos à mão.
- **Kit:** os 23 conjuntos que já estão na Olist são pai -> "Sem Corrente" (variação simples) -> "V12 40CM"/"V12 45CM" (kit de Sem Corrente
  + a corrente V12). Tabela `cadastro_correntes_kit` (V12 40CM = COR-V12-40cm, Olist 352363335, venda 36,90, custo 23,06; V12 45CM =
  COR-V12-45cm, 352363338, 37,75, 23,59; só o gestor escreve). A variação do conjunto que bate com uma corrente recebe
  `corrente_kit_id` em `cadastro_salvar`, que recusa kit sem "Sem Corrente" da mesma cor e recusa corrente desativada
  (`ativo = false`) em vez de mudar o preço sem aviso. Corrente nova exige linha na tabela **e** botão em `CONJUNTO_MODO`
  (`src/lib/cadastro.ts`), que é fixo na tela. Preço do kit na view
  `v_cadastro_variacoes` = preço da Sem Corrente da mesma cor (própria ou do multiplicador) + venda da corrente (143,59 + 36,90 =
  180,49); custo = custo + custo da corrente; colunas novas `kit` e `corrente_codigo`. A tela não soma: mostra o preço da view
  depois de salvo e "Kit: soma ao salvar" antes.
- Códigos no conjunto: Sem Corrente -> `-S`, V12 40CM -> `-40`, V12 45CM -> `-45` (como TS2659-S/-40/-45); demais tipos iguais (função
  `cadastro_codigo_variacao`, que recebe a categoria e nos outros tipos chama `cadastro_codigo_filho`, sem mudança).
- **Fluxo testado na Olist em 07/12 (produto TESTE-KIT-1, id 398163957, já inativado), para a Fase 3:** a API v2 cria o pai com variações
  (`produto.incluir`, `classe_produto: "V"`) e depois `produto.alterar` na variação com `classe_produto: "K"` + `kit` transforma a variação
  em kit **e ela continua no pai**. O `alterar` exige `nome, codigo, unidade, preco, origem, situacao, tipo` (sem eles dá erro 31); variação
  com `situacao: "I"` some da lista do pai.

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
- **Cadastro v2, tela (09/12/2026):** `/cadastro` virou a lista (busca, filtro de situação, por dia, "Ver mais"); `/cadastro/novo` e `/cadastro/:id` são o formulário em 9 passos (fotos, código, tipo, variações, nome, multiplicador, conferência das variações, detalhes técnicos, observação). Câmera do app com até 3 fotos; variações em gaveta (1 grupo de cor/pedra + 1 de medida); multiplicador próprio por variação; códigos vindos de `cadastro_previa`. Conjunto sem kit na tela (kits ficam para o lote de kits). Banco e tela dependem da migration `20261209090000_cadastro_v2.sql` (NÃO aplicada). Foto de IA na miniatura da lista fica para a Fase 2 (ainda não há bucket das fotos de IA).
