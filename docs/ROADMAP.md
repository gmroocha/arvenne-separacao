# Arvenne Separação — próximos passos

> **Decisão do Gustavo (18/12/2026), mais autonomia:** saem as cores de risco e o "sim" para cada mudança. O Claude faz, testa e
> publica direto; pede "sim" só para banco real, dinheiro, permissões, máquina de etapas, criação ou alteração em outros
> sistemas e exclusão de dados. Substitui os itens (2) e (3) da decisão abaixo.

> **Decisão do Gustavo (18/12/2026), para as mudanças andarem mais rápido:** (1) mudança só em função Edge, teste de unidade ou
> documentação pula os testes de tela no GitHub; (2) ajuste simples em integração (limite, espera, mensagem, leitura) passa
> de vermelho para amarelo; (3) um "sim" só vale para fazer, juntar e publicar, se nada sair do plano. As travas
> automáticas, e o vermelho para dinheiro, banco, permissões e criação de pedidos, continuam iguais.

> **Decisão do Gustavo (15/12/2026):** "pular permissões" e o modo automático liberados no projeto, para ele e para o
> Levatti (a linha `disableBypassPermissionsMode` saiu do `.claude/settings.json`). A guarda (`guarda.mjs`) continua.

> **Decisão do Gustavo (11/12/2026):** na passagem para o Levatti, o Gustavo continua dono das contas (Supabase,
> Cloudflare, GitHub, Shopify, Bling, Frenet). Segredos, cobrança e travas ficam com ele; o resto o Levatti faz pelo PC dele.

Anotações do Gustavo, 10/11/2026. A primeira versão (pedidos, separação com foto, peça em falta,
peças repetidas, catálogo do Clube) já está pronta.

**Feito em 11/11/2026** (migration `20261111090000_vendas.sql`):
- Pedido manual completo (itens 1 e 3 abaixo): aba **Vendas** com o romaneio, cliente cadastrada, CEP
  pelo ViaCEP, desconto, cupom, frete e total calculado no banco.
- Prazo de envio de 48 h úteis (item 2): conta do **pagamento**, sem sábado, domingo e feriados
  nacionais, com os dias corridos ao lado.
- Visualização para a cliente (item 3): link `/r/<código>` público, sem CPF, e-mail, telefone,
  endereço nem SKU.
- Separação redesenhada: etapas visíveis, "A encontrar" e "Encontradas", problemas à parte,
  avanço automático para a Conferência com Desfazer.

**Fase 2:** botão "Baixar imagem" do romaneio, na própria página do link. As fotos da Shopify vêm de
outro domínio e o navegador bloqueia desenhá-las numa imagem sem um intermediário; romaneio grande
vira imagem enorme.

Os itens 1, 2 e 3 abaixo ficam como registro do que foi pedido. Seguem abertos: a busca de cliente na
Shopify (precisa do app e do escopo `read_customers`) e as perguntas ao fim.

## 0. Pedidos antigos (guardar todos e poder consultar)

Decisão do Gustavo: **nenhum pedido é apagado**, mesmo depois de enviado.

- O banco já recusa a exclusão de pedidos e itens vinda do app (só o painel do Supabase apaga).
- **Falta a tela:** hoje a lista mostra pedidos abertos e os dos últimos 30 dias. Os mais antigos
  continuam no banco, mas não aparecem em lugar nenhum. Criar uma tela "Histórico" com busca por
  número, nome da cliente, telefone e SKU, paginada, sem limite de data.
- Foto de peça da Shopify é só o link da própria Shopify. Se o produto sair da loja, a foto de pedidos
  antigos pode sumir. Avaliar copiar a foto para o nosso armazenamento quando o pedido for enviado.
- Espaço: cada pedido ocupa algo em torno de 10 KB (estimativa, não medida). Medir com o uso real e
  acompanhar em Supabase → Reports → Database. Plano grátis tem 500 MB de banco e 1 GB de fotos.

## 1. Pedido manual completo (WhatsApp) — feito

Objetivo: lançar um pedido fora da Shopify com tudo que a nota fiscal e o controle precisam, sem digitar
o que já se sabe.

**Cliente**
- Nome, CPF, e-mail, telefone.
- Endereço de entrega completo: CEP, rua, número, complemento, bairro, cidade, UF. Preencher a partir do
  CEP quando possível.
- **Cliente que já existe:** ao digitar telefone ou e-mail, o app procura primeiro nos clientes já
  cadastrados nele e depois na Shopify, e preenche nome, CPF e endereço. Cliente nova: preenche à mão e
  fica salva para a próxima vez.

**Pagamento**
- Quanto foi pago e a forma (Pix, cartão, link de pagamento, outro).
- Descontos e cupom (valor ou porcentagem, com o motivo).

**Frete**
- Quem pagou (cliente ou Arvenne), quanto foi cobrado da cliente e quanto custou para a Arvenne.
- Tipo: PAC, SEDEX ou outro.

**Data da compra**
- Data e hora da compra, editável (padrão: agora). Pedido da Shopify usa a data do próprio pedido.

## 2. Prazo de envio (48 h úteis) — feito

- Prazo = data da compra + 48 h úteis, sem contar sábado, domingo e feriados nacionais.
- A lista de pedidos mostra "vence em X h" ou "atrasado" e pode ser ordenada por prazo.
- Pedido atrasado ganha destaque (`destructive`), sem cor nova.

## 3. Visualização para a cliente — feito (link; imagem fica para a fase 2)

Uma tela do pedido para mandar à cliente, com fotos, nomes, variantes, quantidades, valores, desconto,
cupom, frete e total.

- Antes de enviar, a vendedora pode **adicionar desconto (valor ou %) e cupom**; o total recalcula.
- O que ela vê é um link público, com código longo e aleatório. Esse link **nunca** mostra CPF,
  e-mail ou endereço completo.
- Enviar pelo botão de WhatsApp (link `wa.me`), do mesmo jeito do rastreio.

## 4. Catálogo do Clube, ligado ao app de precificação

Hoje o Clube vive em outro app (feito no Lovable): o Gustavo sobe de 15 a 50 fotos do fornecedor, a IA
lê a etiqueta (código e custo), calcula o preço de venda, desenha a tag na foto e exporta (ZIP, link de
24 h ou pasta no Google Drive "Clube Arvenne"). Cadastrar peça nova à mão aqui leva tempo e há peças
novas todos os dias.

**Ideia:** cada lote precificado já vira peça no catálogo, sem digitar nada, e o catálogo guarda tudo:
- Código, custo, preço de venda, tipo (joia comum, corrente ou pulseira), lote, data de entrada.
- Categoria (anel, brinco, pingente, corrente...). O prefixo do código do fornecedor (BRP, ANF...) já
  indica o tipo, então dá para sugerir a categoria sozinho.
- Cliente nova que entra no grupo consegue ver as peças antigas, que hoje ela "perde".
- Pedido do WhatsApp escolhe a peça no catálogo pela foto, em vez de cadastrar.

**Onde guardar as fotos** (a decidir; números são estimativas):
- Volume real do Clube: cerca de **15 fotos por dia** (o app aceita até 50 por lote). Uma cópia de 1200 px
  em webp pesa cerca de 150 KB (estimativa), então 15 por dia dão cerca de 0,8 GB por ano. O 1 GB de
  fotos do Supabase grátis dura cerca de 1 ano; os 10 GB do R2, mais de 10 anos.
- Custo da IA (decisão do Gustavo, 10/11/2026): não é problema. Mesmo assim, assinatura do ChatGPT ou do
  Claude **não** inclui uso de API; a API é cobrada à parte, por leitura.
- **Google Drive** serve bem como arquivo das fotos originais em alta resolução (o app atual já envia para
  lá). Não serve para mostrar o catálogo: link do Drive como imagem de site é instável, tem limite de
  acesso e carrega devagar com muitas miniaturas.
- **Cloudflare R2** (mesma conta do Cloudflare Pages): armazenamento compatível com S3, 10 GB grátis e sem
  cobrança de tráfego, pelo que sei. Conferir os valores atuais antes de decidir. É a opção mais provável
  para as cópias leves do catálogo.
- **Proposta:** Drive guarda os originais; R2 guarda a cópia leve que o catálogo mostra; o Supabase
  guarda só os dados (texto), que ocupam quase nada.

**IA que lê as etiquetas (resposta do app atual, 10/11/2026):**
- Hoje usa `openai/gpt-6-astra` pelo gateway do Lovable (`src/lib/analyze.functions.ts`). Recebe a foto
  reduzida a 1400 px e devolve JSON com código, custo, lote, peso e medidas. Quem paga é a conta do
  Lovable, com créditos de IA do plano; acabando os créditos, a leitura para.
- Fora do Lovable, o caminho mais barato é o **Gemini Flash** do Google AI Studio, com chave própria
  guardada numa função do Supabase (nunca no navegador). O app atual diz que há uma faixa grátis de
  15 requisições por minuto, e que passando disso custaria frações de centavo por lote.
  **Conferir antes de construir:** limite grátis atual, nome do modelo vigente e se, na faixa grátis, o
  Google usa as fotos enviadas. O app atual citou o Gemini 1.5, que pode já não existir.
- OCR no navegador (Tesseract) é grátis, mas erra ao separar peso, comprimento e custo na caixinha. Só
  como plano B.
- Plano para o primeiro teste: 10 fotos reais do fornecedor no modelo candidato, comparando com a leitura
  atual, antes de decidir.

**Ainda falta decidir:** como trazer a lógica de leitura e de preço (acréscimo do lote, tabela de
correntaria por grama) para este projeto. O catálogo e o app de precificação podem acabar no mesmo projeto.

**Melhoria automática da foto** (hoje o Gustavo manda a foto para o GPT, com um prompt, para melhorar
qualidade, nitidez e contraste):
- **Tratamento clássico**, no navegador, sem custo e sem IA: nível de brilho e contraste automáticos,
  balanço de branco e nitidez leve. Instantâneo, e a cor da joia não muda. Pode rodar sozinho no upload.
- **Melhoria por IA generativa** (edição de imagem do GPT ou similar): custa por imagem e pode alterar a
  peça (pedra, brilho, formato). Foto de produto que não bate com a peça vira reclamação. Só como botão
  opcional, com antes e depois lado a lado, e a foto original sempre guardada.
- Falta o prompt atual e um par de fotos antes e depois, para ver o que o GPT muda de fato.

**Segurança:** se o catálogo for aberto às clientes, a página pública mostra só foto, nome e preço de
venda. Custo e código do fornecedor nunca saem da equipe.

## Cuidados técnicos (para quem for implementar)

- Migration nova em arquivo novo. Tabela `clientes` (CPF, endereço) e colunas novas em `pedidos`
  (pagamento, desconto, cupom, frete, `data_compra`, `prazo_envio`).
- CPF e endereço são dado pessoal (LGPD): acesso só da equipe logada, nunca na view pública.
- Busca de cliente na Shopify é uma função nova, com escopo `read_customers` no app da Shopify.
- Feriados: tabela própria, com os nacionais de cada ano.
- Interface só com componentes de `src/components/ui/` e tokens do preset, como no resto do app.

## Perguntas ainda abertas

1. **CPF na Shopify:** em qual campo ele fica hoje (campo do checkout, metacampo, nota)? Define como a
   busca de cliente o encontra.
2. ~~**48 h úteis:** conta a partir da compra ou da confirmação do pagamento? Sábado conta?~~
   Respondida: conta do pagamento; sábado, domingo e feriados não contam.
3. **Link de pagamento do WhatsApp:** gerado onde (Shopify, Mercado Pago, InfinitePay)? Se o app
   puder gerar, a visualização da cliente já leva o botão de pagar.
4. ~~**Visualização da cliente:** link, imagem ou PDF?~~ Respondida: link agora, imagem na fase 2.

## Já combinado antes

- ~~**Checagem com leitor de código** na tela do pedido.~~ Feito (11/11/2026): etapa Bipagem, o código
  da etiqueta lê o SKU; cada leitura fica em `bipagens`.
- **Etiqueta Zebra** com 1 clique: ver "Próximo passo: impressão Zebra" abaixo.
- **Automação Olist, Bling e Frenet**, só onde o plano de cada um liberar API.
- **Cópia de segurança:** o Supabase grátis não guarda backup diário. Pedidos do WhatsApp e fotos do
  Clube não voltam da Shopify. Fazer exportação semanal.

## 5. Envio e entrega pela Shopify e pela Frenet (ideia do Gustavo, 10/11/2026)

- **Enviado automático:** pedido da Shopify que a Frenet marca como processado vira "Enviado" no app, com
  o código de rastreio preenchido (campos de envio do pedido, mesmo app e permissões de `read_orders`).
- **Status de entrega**, separado do fluxo de trabalho (o fluxo termina em Enviado): em trânsito, saiu
  para entrega, entregue, problema ou devolvido. Fonte: a própria Shopify, quando o transportador ou o
  app reporta, e/ou a API de rastreio da Frenet. A Frenet também cobre os pedidos do WhatsApp.
- **Pedido pendente** (Pix ou boleto ainda não pago) pode aparecer em Vendas como aguardando pagamento.
- Conferido num pedido real (ARV-1242, 10/11/2026): a Shopify mostra o código de rastreio dos Correios e
  a data do envio, mas **não tem status de entrega** (só o botão manual "Marcar como entregue"). Quem sabe
  a entrega é a Frenet. Então: Enviado automático + rastreio vêm da Shopify; entrega precisa da Frenet.
- **Frenet tem API de rastreio** (documentação lida em 10/11/2026, ainda não testada): `POST /tracking/trackinginfo`,
  cabeçalhos `token: <token da conta>` e `Accept: application/json`. Corpo: `ShippingServiceCode`
  (obrigatório, código do serviço vindo da cotação; a lista sai de `GET /shipping/info`) e `TrackingNumber`
  (obrigatório). Resposta: `TrackingEvents` com `EventDateTime`, `EventDescription`, `EventLocation` e
  `EventType` (0 inicial, 1 em trânsito, 2 atraso, 3 devolvido, 4 extraviado, **9 entregue**). Não há campo
  "status": a entrega se deduz de um evento tipo 9. O host do rastreio não está na documentação
  (a cotação usa `api.frenet.com.br`): confirmar na primeira chamada.
- Plano: função `frenet-rastreio` consulta os pedidos enviados e ainda não entregues a cada poucas horas e
  grava `entrega_status` e `entregue_em`. O token da Frenet fica em segredo do Supabase
  (`FRENET_TOKEN`), nunca no chat. A "partner register" da documentação é para plataformas que cadastram
  clientes, não é necessária.
- Para testar: o token (painel da Frenet) e um rastreio real, como o do pedido ARV-1242.

## 6. Esteira de expedição — feito (11/11/2026)

- **Esteira:** lista em colunas no PC, faixa de etapas com contadores no celular. Fluxo: Fila, Separação,
  Conferência, Etiquetagem, Bipagem, Nota e frete, Embalagem, Postagem, Enviado (Aguardando cliente é
  desvio). Cartão com a cliente em destaque.
- **Etiquetagem** peça por peça, com "Já tinha etiqueta".
- **Bipagem** com leitor USB (padrão do Pack & Ship): peça de fora do pedido e excedente dão aviso e som.
- **Nota e frete** com todos os dados para a nota e a Frenet, comparação do frete cobrado, e o pedido de
  venda LR. **Postagem** e **Enviado** com link de rastreio; pedido do WhatsApp aparece em "Enviar
  rastreio" até marcar "Mensagem enviada".
- **Dados completos guardados:** CPF/CNPJ, endereço, desconto, cupom, frete e o pedido da Shopify inteiro
  (`pedidos.shopify_bruto`), para cruzar depois (peças mais vendidas, descontos, frete, prazo médio). A
  sincronização também acompanha pedidos já importados (despacho e rastreio).
- Ainda falta conferir com um pedido real, depois de "Sincronizar": CPF, o endereço separado em rua e
  número (a Shopify junta os dois em `address1`) e onde o bairro vem.

## Próximo passo: impressão Zebra

Botão "Imprimir etiquetas pendentes (n)" na Etiquetagem, mandando ZPL pelo Zebra Browser Print (grátis,
instalado no PC da impressora). (A tela Etiquetagem saiu em 17/11/2026: a impressão agora é o botão "Imprimir todas as etiquetas" da Separação.) Faltam:

- modelo da impressora;
- tamanho da etiqueta;
- foto de uma etiqueta atual;
- Zebra Browser Print instalado no PC.

## Tela de análise de gargalos

Tela (Histórico/Gargalos) lendo `v_tempo_etapas` (tempo de cada pedido em cada etapa, em horas corridas e
úteis) e `v_producao_pessoa` (pedidos e peças por pessoa, dia e etapa; substituiu a `v_tempo_sku`, que media o tempo de
cada peça e saiu em 17/11/2026). Os dados são gravados pelas migrations `20261112090000` e `20261122180000`; falta só a tela.
