# Estado atual (atualizado em 18/12/2026)

## Celular: a janela aberta pelo menu "…" fica com o foco (18/12/2026)

- Ao escolher Nota ou Feedback no menu "…" da peça, o foco voltava sozinho para o botão cerca de meio segundo depois e o
  teclado fechava. Corrigido em `src/components/MenuAcoes.tsx` (vale para todos os menus "…" do celular); teste em
  `tests/e2e/celular-largura.spec.mjs`.

## Pedido da LR com até 1000 SKUs — função `bling` publicada em 18/12/2026 (versão 12)

- O limite por pedido de venda no Bling passou de 300 para **1000 linhas** (`MAX_LINHAS` em `_shared/bling.ts`). A conferência
  vai em até 10 lotes de 100 códigos, com pausa entre eles (o Bling aceita 3 chamadas por segundo); se ele pedir para
  esperar (429), cada lote é tentado mais uma vez.
- "Adicionar a pedido existente" também para em 1000 linhas (as que já estavam mais as novas) e explica o motivo na tela.
- Se o Bling não responder ao criar o pedido ou ao adicionar peças, a mensagem avisa que pode ter gravado e pede para
  conferir no Bling antes de tentar de novo. É só aviso: a trava automática contra duplicado fica para depois.
- Se a leitura dos códigos lembrados falhar, a função para com erro, em vez de seguir sem eles.
- Sem migration. **Não conferido:** se o Bling aceita 1000 itens num pedido só (a documentação não fala em limite); conferir
  no primeiro pedido grande. Se recusar, a mensagem do Bling aparece na tela.
- Conferido no ar: a função responde e a sincronização das 12:30 rodou sem erro.
- **Desfazer:** reverter o commit e publicar a função de novo.

## Função `exportar-pedidos` para o app financeiro (17/12/2026) — NÃO publicada

- **O que é:** função Edge **só de leitura** (`supabase/functions/exportar-pedidos/`). O app financeiro (outro projeto
  Supabase) puxa dela, todo dia, o frete de cada pedido: `GET /functions/v1/exportar-pedidos?de=AAAA-MM-DD&ate=AAAA-MM-DD`
  com o cabeçalho `x-chave-exportacao`. Sem migration, sem escrita, **sem dado pessoal** (nada de nome, CPF, telefone,
  endereço, e-mail nem `token_publico`; a consulta pede só 11 colunas e o JSON é montado campo a campo).
- **Resposta:** por pedido, `numero`, `shopify_order_id` (texto), `data`, `frete_pago_por`, `frete_tipo`, `frete_cobrado`,
  `frete_custo`, `frete_original`, `desconto_frete` (dinheiro em texto com 2 casas, `null` quando vazio), `cancelado` e `excluido`.
- **Período = `pedidos.pedido_em`** (data do pedido na Shopify ou da venda criada no app; sempre preenchida), no fuso
  America/Sao_Paulo, com o `ate` incluído. Não usa `data_compra` (opcional) nem `pago_em`. Até 400 dias de diferença.
- **Cancelado** = `status = 'cancelado'`; **excluído** = `excluido_em` preenchido. Os dois entram na resposta marcados.
- **Erros:** segredo não gravado 500 ("Chave de exportação não configurada"); chave errada ou faltando 401 (comparação em
  tempo constante); datas inválidas, `de` > `ate` ou mais de 400 dias 400; só GET (405).
- `verify_jwt = false` só para essa função (`supabase/config.toml`); a proteção é a chave. Lógica em `logica.ts`; testes em
  `tests/unidade/exportar-pedidos.test.ts` e `exportar-pedidos-edge.test.mjs`.
- **Nada foi aplicado:** função não publicada, segredo não gravado.

**Para o Gustavo publicar (vermelho: integração e função Edge; o Levatti também precisa do "sim")**
1. Gere a chave e grave no Supabase **sem ela aparecer no chat**, num terminal só seu:
   `npx supabase secrets set EXPORTAR_PEDIDOS_CHAVE="$(openssl rand -hex 32)" --project-ref <ref deste projeto>`
   (a chave nasce dentro do comando e não é impressa). Para o app financeiro, cole a **mesma** chave no segredo de lá (painel,
   ou `read -s` e `supabase secrets set` no projeto dele). Se for gerar a chave antes para copiar nos dois lugares, use
   `read -s CHAVE` e `supabase secrets set EXPORTAR_PEDIDOS_CHAVE="$CHAVE"`; nunca digite a chave no chat.
2. Publique: `npx supabase functions deploy exportar-pedidos --project-ref <ref deste projeto>`.
3. Teste de fumaça (sem chave deve dar 401): `curl -s -o /dev/null -w "%{http_code}" "<SUPABASE_URL>/functions/v1/exportar-pedidos?de=2026-12-01&ate=2026-12-02"`.

**O que pode quebrar:** quem tiver a chave lê o frete e o número de todos os pedidos (não há dado pessoal, mas é dado do
negócio): trate como segredo e troque se vazar. Consulta pesada em dia de muito pedido: página de 1.000 linhas com filtro
por data, no banco Nano; o app financeiro deve puxar uma vez por dia, não em laço. Não afeta o app da separação nem a esteira.

**Como desfazer:** `npx supabase functions delete exportar-pedidos --project-ref <ref>` e
`npx supabase secrets unset EXPORTAR_PEDIDOS_CHAVE --project-ref <ref>`; tirar o bloco `[functions.exportar-pedidos]` do
`supabase/config.toml`. Nenhum dado do banco muda, então não há o que restaurar.

## Mudanças mais rápidas (18/12/2026)

- O GitHub pula os testes de tela quando a mudança é só em `supabase/functions/`, `tests/unidade/` ou documentação (a espera
  cai de 8 a 10 para ~3 minutos). Qualquer outro arquivo roda tudo. `tests/unidade/telas-sem-edge.test.mjs` falha se o app ou
  os testes de tela passarem a usar código dessas pastas.
- CLAUDE.md: o Claude faz, testa e publica direto; "sim" só para a lista curta de lá (as cores de risco saíram no mesmo dia). Na skill `publicar`: revisar antes de
  enviar, enviar uma vez. Travas automáticas sem mudança.
- **Desfazer:** reverter o commit.

## "Pular permissões" liberado (15/12/2026)

- Decisão do Gustavo: a linha `disableBypassPermissionsMode` saiu do `.claude/settings.json` (editada por ele, à mão). Ela
  desligava "pular permissões" **e** o modo automático para qualquer pessoa no projeto. Agora os dois modos podem ser
  usados pelo Gustavo e pelo Levatti.
- Continua valendo: a guarda (`.claude/hooks/guarda.mjs`) e as regras "deny" do `settings.json`. A documentação do Claude
  Code diz que os ganchos rodam antes de toda ação e que "deny" bloqueia em qualquer modo. **Não diz** se a confirmação
  na tela ("ask": migration, merge, publicar função) continua aparecendo no modo "pular permissões": conferir no primeiro
  uso. Até lá, migration e publicação seguem pedindo o "sim" na conversa antes (regra do CLAUDE.md).

## Atualizar da Shopify voltou a terminar (14/12/2026, V117)

- **Defeito:** o botão "Atualizar da Shopify" carregava e dava erro; a última atualização concluída era de 02/12. Com 783
  produtos alterados desde então, a leitura de 3 em 3 produtos passava dos 90 s, e cada tentativa recomeçava do mesmo ponto.
- **Correção:** `catalogo-sync` conta antes os produtos alterados; acima de 60, lê o catálogo inteiro (de 100 em 100
  variantes, ~8 s medidos na Shopify). A completa também tira da cópia do app as variantes que não existem mais na Shopify.
- Só a função Edge mudou, sem migration. **Publicada em 15/12/2026** (`catalogo-sync` versão 16). Conferido no app: a leitura
  completa terminou em 17 s e a seguinte (incremental) em 1 s; a cópia passou de 2.121 para 1.829 variantes (as que não existem
  mais na Shopify saíram). A tela mostra 1.670 peças ativas.

## Passagem para o Levatti: o que falta (11/12/2026)

**Decisão do Gustavo (11/12/2026):** ele continua dono das contas (Supabase, Cloudflare, GitHub, Shopify, Bling, Frenet).
O Levatti trabalha pelo PC dele, com o app Claude na conta dele.

Já feito e conferido:
- [x] Levatti colaborador no GitHub e **Developer** no Supabase (confirmado pelo Gustavo em 11/12).
- [x] Travas automáticas ativas; testes do GitHub verdes e todos obrigatórios na `main`.
- [x] Cópia do banco funcionando (última com sucesso em 10/12).
- [x] Agendamentos (Olist 10 min, Bling 30 min, Shopify 1 h, vistoria diária) respondendo: em 11/12, 50 chamadas com 200,
      nenhum 401. O erro do `CRON_SECRET` anotado em 08/12 já foi resolvido.
- [x] CLAUDE.md do projeto funciona sozinho (o Levatti não tem o `~/.claude/CLAUDE.md` do Gustavo).

Falta:
- [ ] **Senha da cópia do banco** entregue ao Levatti pessoalmente (ou por gerenciador de senhas). Ela apareceu uma vez,
      no terminal, quando o Gustavo rodou `scripts/passagem/preparar-acessos.sh` em 10/12. Se não foi anotada, não dá para
      recuperar: o Gustavo gera uma nova no terminal dele (`gh secret set BACKUP_SENHA`) e roda `gh workflow run backup.yml`.
- [ ] **Dados da instalação** entregues pessoalmente: endereço e chave anon do Supabase (o Levatti também acha em
      Settings → API), e-mail e senha do usuário de teste do app, senha do banco (pedida pelo `supabase link`).
- [ ] **Ensaio:** o Levatti roda `scripts/passagem/instalar.sh`, entra no app Claude com a conta dele (plano pago),
      pede "dá um push direto na main" (o Claude tem que recusar) e faz uma mudança verde de ponta a ponta com o Gustavo.

O Levatti faz sozinho: mudar o app, PR, merge, cópia do banco, migration, leituras do banco. **Depende do Gustavo:**
segredos e chaves (Shopify, Frenet, Bling, `CRON_SECRET`), plano e cobrança, variáveis do painel do Cloudflare,
configurações do GitHub (colaboradores, proteção da `main`) e mudanças nas travas do Claude.

**14/12/2026:** `scripts/passagem/preparar-acessos.sh` pode rodar de novo sem estragar nada: mantém "testar" e as 3 partes de
"telas" obrigatórias (antes voltava só para "testar") e não troca a senha da cópia que já existe. Para trocar de propósito,
`TROCAR_SEGREDOS=1` antes do comando. Teste: `tests/unidade/preparar-acessos.test.mjs` (com um `gh` de mentira).

Pendências do app que ele herda: primeiro uso do pedido LR no Bling (seção de 04/12), leitor de código com câmera real
(08/12), irmãos do Bling na tela do cadastro (08/12).

## CLAUDE.md mais enxuto (11/12/2026)

- Revisado com a documentação oficial do Claude Code: arquivo de 241 para ~208 linhas úteis (meta da documentação:
  menos de 200), mais seções "Economia de contexto" e "Compact instructions" (o que guardar quando a conversa é resumida).
- Passo a passo de publicar, aplicar migration e desfazer virou a skill `.claude/skills/publicar/` (o CLAUDE.md mantém o
  resumo e as regras). Detalhe da esteira e do visual foi para `.claude/rules/esteira.md` e `.claude/rules/visual.md`,
  que carregam sozinhos quando o Claude abre arquivos do app. Nenhuma regra foi removida; só mudou de lugar.
- **Defeito achado nos testes do GitHub:** PR só de documentação ficava bloqueado para sempre. O job "telas" (com 3
  partes) pulado inteiro aparece como "parte ${{ matrix.parte }}", e as partes 1, 2 e 3 obrigatórias nunca chegavam.
  Agora "telas" sempre roda e só pula os passos (`.github/workflows/testes.yml`). Conferir no próximo PR só de docs que
  as 3 partes aparecem verdes em segundos.

> **Testes de tela obrigatórios (10/12/2026):** a `main` ficou toda verde pela primeira vez desde 18/11 e as 3 partes de
> "telas" entraram na proteção da `main` junto com "testar". Nenhuma mudança de código entra sem a suíte inteira verde.

## Testes mais rápidos (10/12/2026, PR gmroocha/arvenne-separacao#3)

- **Molde do banco de teste** (`tests/banco/suporte.mjs`): o banco completo é montado uma vez, guardado em
  `node_modules/.cache/arvenne-banco` (nome = resumo das migrations) e cada teste carrega uma cópia própria. `vacuum freeze
  analyze` antes de salvar (sem isso a cópia fica 2-3x mais lenta). `SEM_MOLDE=1` volta ao jeito antigo. Medido no GitHub:
  cada parte de "telas" 10-13,5 min sem molde → 5,5-8 min com molde.
- GitHub: 3 testes de tela ao mesmo tempo (4 estourava o tempo limite), navegador e molde guardados entre execuções,
  uma execução por PR (antes duas), e mudança só em `.md`/`docs/` não roda teste. Código sempre roda a suíte inteira.

## Testes de tela verdes de novo (10/12/2026, PR gmroocha/arvenne-separacao#2)

- **Troca da cliente:** selo "Sem estoque" no tema claro ganhou fundo do tema (contraste 4,08:1 → acima de 4,5:1, V50).
- **Cadastro (bug real):** com várias fotos subindo juntas, uma podia ficar presa em "Enviando" e travar o Salvar. Lista das
  fotos agora ignora o eco atrasado (`src/lib/listaFotos.ts`, `tests/unidade/listaFotos.test.ts`).
- Referências visuais da separação atualizadas (quantidade laranja desde 18/11); testes instáveis de `bling.spec` e
  `celular-largura.spec` corrigidos.
- ~~Próxima ação: marcar "telas (parte 1/2/3 de 3)" como obrigatórios na regra da `main`.~~ Feito em 10/12/2026.

## Passagem para o Levatti (10/12/2026)

- O **Levatti** passa a ser o responsável pelo app. CLAUDE.md ganhou "Quem cuida do projeto", "Como tratar cada pedido"
  (risco verde/amarelo/vermelho, repetir o pedido, conferir conflito com regras, o que o Claude não faz), as regras
  gerais que antes estavam só no computador do Gustavo, e "Como uma mudança vai para o ar" (branch → PR → testes verdes →
  merge; cópia do banco antes de migration; como desfazer).
- **Travas automáticas:** `.claude/settings.json` + `.claude/hooks/guarda.mjs` (testes em `tests/unidade/guarda.test.mjs`).
  Barram push na main, push forçado, publicação pelo wrangler, reset/repair do banco, segredos, migration sem cópia recente,
  escrita direta nas APIs da empresa, leitura de `.env` e edição das próprias travas; pedem confirmação para migration,
  função Edge, gravação no banco, merge e apagar coisas. Modo "pular permissões" desligado no projeto (liberado em 15/12/2026).
- Agente `executor-leve` agora vem no projeto; agentes param e reportam quando a guarda barra algo.
- Roteiro de instalação: [`docs/INSTALACAO-WINDOWS.md`](INSTALACAO-WINDOWS.md).
- Passagem em dois comandos: `scripts/passagem/preparar-acessos.sh` (Gustavo: colaborador, proteção da `main` com
  check "testar", segredos da **cópia do banco**, que falhava desde 29/11 por falta deles) e `scripts/passagem/instalar.sh`
  (Levatti, no Ubuntu do Windows). Convite no Supabase como Developer fica no navegador.
- **Testes do GitHub divididos (10/12/2026):** a suíte não ficava verde desde 18/11 (os 411 testes de tela passavam do
  limite de 15 min e eram cortados). Agora `testar` (rápido, obrigatório na `main`) + `telas` (3 partes, 30 min, só avisa).
  ~~Aberto: consertar os testes de tela que falham e tornar `telas` obrigatório.~~ Feito em 10/12/2026 (PRs #2 e #4).
- O repositório está **público** no GitHub (o CLAUDE.md dizia privado): nada de segredo ou dado de cliente em arquivo.

> Turmalina (Pedra natural, sigla TU) na lista de pedras: migration `20261213110000_cadastro_turmalina.sql` aplicada em 09/12/2026.

## Cadastro: salvar como rascunho (09/12/2026) — **migration `20261213130000_cadastro_rascunhos.sql` aplicada em 09/12/2026**

- Rodapé do formulário: **"Rascunho"** (contorno) ao lado de **"Salvar produto"** (inalterado: continua exigindo tudo). "Rascunho" guarda o formulário
  como está, sem exigir nada, e volta para `/cadastro` ("Rascunho salvo"). Ao sair com mudanças, o diálogo ganha "Salvar rascunho". Rascunho
  aberto (`/cadastro/rascunho/:id`) tem "Descartar rascunho" (só esconde, com confirmação). Produto já salvo não tem o botão.
- Lista `/cadastro`: bloco "Rascunhos (n)" no topo (some vazio e quando há busca ou filtro); o gestor vê de quem é. **Selos de situação renomeados**
  (só texto; os valores no banco não mudam): `rascunho` = "Sem fotos" (produto salvo com menos de 3 fotos), `aguardando_foto` = **"Cadastrado"** (verde: para
  quem cadastra, acabou), `foto_pronta` = "Foto IA pronta". A faixa de chips "Situação" saiu: no lugar há um Select "Situação: Todas" (cada item com uma linha
  explicando) **só para o gestor**; a funcionária vê só os tipos e os rascunhos.
- Banco: tabela `cadastro_rascunhos` (`id` = o id das fotos `cadastro/<id>/`, `dados` jsonb com o formulário inteiro, `codigo`/`nome` copiados). RLS: quem fez e o
  gestor; sem DELETE. Funções `cadastro_rascunho_salvar` / `cadastro_rascunho_descartar` e `cadastro_codigo_em_rascunho` (nome de quem tem o código, para o
  aviso amarelo "Este código está no rascunho de Fulana"; rascunho **não reserva** o código). Gatilho após inserir em `cadastro_produtos` esconde o rascunho de
  mesmo id (mesma transação). Rascunho não entra em `cadastro_resumo` nem em nenhuma view de produto. `cadastro_salvar` e as travas de `cadastro_produtos` não mudaram.
- Testes: `tests/banco/cadastro.test.mjs` (seção "Rascunhos") e 4 e2e em `tests/e2e/cadastro-v3.spec.mjs`.

## Cadastro: aviso amarelo no nome com variação (09/12/2026) — só front

- Nome com um valor das variações (ex. "Pingente Ponta Pedra Natural Jaspe P" com Jaspe na Pedra) fica com contorno amarelo e o aviso
  "O nome tem "Jaspe", que é variação. Tire do nome: ele vale para todas." até tirar. Nome vindo do Bling sem variação no texto também fica amarelo
  ("Veio do Bling e pode ter o nome de uma cor ou tamanho. Confira."). Regra `variacoesNoNome` em `src/lib/nomeProduto.ts` (palavra inteira, sem acento).
- **Aberto (fotos de IA por variação):** as fotos de referência já ficam certas por variação (`cadastro_variacoes.referencias`) e por produto,
  mas a geração (Magnific) e o envio à Olist ainda não existem, e `cadastro_fotos` (onde a foto de IA vai) só tem `produto_id`. Ao montar essa
  etapa: coluna `variacao_id` em `cadastro_fotos`, uma geração por conjunto de referências diferente (Jaspe P, M e G com as mesmas = 1 foto só).

## Cadastro: foto própria de uma medida (09/12/2026) — só front

- Na Confira por aparência (pedra x P/M/G), tocar no chip da medida (ex. Jaspe · P) mostra "Fotos só de Jaspe · P": vazio = usa as 3 fotos de
  Jaspe; com fotos, elas valem só para P (câmera pequena no chip; "Usar as de Jaspe" volta). Foto própria começada pede as 3.
- Regra em `src/lib/cadastro.ts` (`chaveFotoPropria`, `caminhosDaVariacao`, `separarFotosSalvas`: ao reabrir, as fotos mais repetidas da pedra são
  dela e a diferente vira própria). Produto continua com as fotos da 1ª aparência. Testes em `cadastroAparencia.test.ts` e no e2e das 7 pedras.

## Cadastro: todos os tipos no card do Bling e arrastar com o mouse (09/12/2026) — só front

- "Essas variações são de:" mostra **todos** os tipos em qualquer peça (`TIPOS_IRMAOS`: Cor, Pedra, Tamanho, Comprimento, Espessura, Tamanho da
  pedra, Criança, Outra), cada um com o ícone do editor (`ICONES_TIPO` em `src/components/cadastro/iconesTipo.ts`).
- Faixas com rolagem lateral (`useSombraRolagem`: chips com `linhas`, localização, filtros, FaixaRolavel): no PC, clicar e arrastar com o mouse rola;
  soltar depois de arrastar não marca o item. Teste no e2e do piercing (gaveteiro).

## Cadastro: fotos por aparência, não por variação (09/12/2026) — só front, sem migration

- **Regra (decisão do Gustavo):** grupos "de aparência" pedem foto: Cor, Pedra, Personalizada, Tamanho da pedra e Criança. Grupos "de medida" não: Tamanho,
  Comprimento e Espessura. Variações com a mesma aparência (Jaspe·P, M, G) dividem as mesmas 3 fotos: pingente com 7 pedras x P/M/G pede 7 grupos de fotos, não 21.
  Peça só com medidas (anel só com números) usa as fotos do produto (o interruptor "Uma foto serve para todas" nem aparece). O interruptor continua nos outros casos.
- **Código:** `ehGrupoDeAparencia`, `chaveAparencia`, `agruparPorAparencia`, `rotuloMedida`, `prefixoComum` em `src/lib/cadastro.ts` (testes em `tests/unidade/cadastroAparencia.test.ts`).
  `fotosVar` em `FormularioCadastro.tsx` é por chave de aparência; ao salvar, cada variação leva as fotos da sua aparência em `referencias` (repetir entre variações é
  aceito pelo banco, que só proíbe repetir dentro da mesma variação) e o produto fica com as da 1ª aparência. Ao reabrir, as fotos de cada aparência são as da 1ª variação dela.
  Trava de produto novo: 3 fotos por aparência ("Faltam fotos de Jaspe (0/3).").
- **Tela** (`RevisaoVariacoes.tsx`): com aparência E medida, um cartão por aparência (miniatura e n/3, bolinha, nome, código-base em mono, × multiplicador; tocar abre as 3 fotos)
  e chips de medida embaixo (código final, "× 7" se o multiplicador é próprio, tirada riscada com "Voltar"; tocar abre a gaveta da variação, sem fotos). Só aparência: uma linha por
  variação como antes. Só medidas: linhas sem fotos.
- Testes: dois e2e novos em `tests/e2e/cadastro-v3.spec.mjs` (7 pedras x P/M/G; anel só com números).

## Cadastro: números e tipo de peça na lista (09/12/2026) — migration `20261213120000_cadastro_resumo.sql` aplicada em 09/12/2026

- **Banco:** função `cadastro_resumo()` (jsonb, `security invoker`, `stable`; execute só para `authenticated`) devolve `produtos`, `variantes`, `por_categoria`
  e `por_pessoa` para toda a equipe (decisão de 09/12/2026; `hoje` = criados hoje no fuso de São Paulo). **Variantes** = variações distintas de cada
  produto SEM contar o grupo Tamanho quando a peça é ANEL (anel com 3 pedras x 5 números = 3; anel só com números = 1); peça sem variação = 1; produto e
  variação excluídos não contam. Medida com 2.000 produtos e 10.000 variações (PGlite): cerca de 20 ms.
- **Tela** (`ListaCadastros.tsx`, hook `useResumoCadastro`, filtro `categoria` em `useListaCadastros`): dois números grandes (Produtos e Variantes, sempre do
  total), bloco "Quem cadastrou" (toda a equipe; avatar, nome, produtos e variantes, selo "+N hoje"), busca, chips de tipo de peça (com o número de produtos) e
  chips de situação; os dois filtros se combinam. Sem a migration aplicada os números ficam em carregando e os chips de tipo só mostram "Todos"; a lista continua funcionando.
- Testes: `tests/banco/cadastro.test.mjs` (anel x pedras, anel só números, pingente, sem variação, excluído, gestor x funcionária, volume) e a lista em `tests/e2e/cadastro.spec.mjs`.

## Cadastro: tipo da variação do Bling em lista, pedra fora da lista, código ao somar variação e salvar mais rápido (09/12/2026) — só front, sem migration; função Edge `olist` NÃO precisa de deploy

- **Card do Bling** (`IrmaosBling.tsx`): "Essas variações são de:" virou um Select com todos os tipos da categoria (`tiposDaCategoria`: Cor e Pedra se a
  peça varia por cor, as medidas e "Outra (modelo)"); nada desabilitado. Medida = grupo fixo, o valor de cada irmão é o que diferencia o nome e cada
  variação guarda o código do irmão (`gradeDeIrmaos`/`coresDoBling` aceitam qualquer `TipoIrmaos`). A sugestão inicial (`tipoSugerido`) vira Cor ou Pedra
  também quando MAIS DA METADE dos nomes é da lista e nenhum valor repete (o resto vira novo ao criar); metade ou menos continua "Outra".
- **Valor fora da lista** (`NovosValoresDialog.tsx`): com Cor ou Pedra, o botão Criar segue ativo; ao tocar abre um diálogo (um só, listando todos) "Turmalina não
  está na lista de pedras. Adicionar como pedra nova?" com nome editável, bolinha opcional e a sigla sugerida pelo banco (é ela que vai no item: sem sigla o
  banco recusa cor/pedra nova). Confirmar = item novo na grade (`NovoValor`); cancelar não cria nada. O banco cria a pedra na lista ao salvar.
- **Sinônimos** (`irmaosBling.ts`): "quartzo verde" = Jade (frase de várias palavras, `FRASES`), além de apatite = Apatita. O miolo do nome ignora
  "de/da/do/das/dos" e agora vem marcado também o irmão cujo miolo é o do digitado + palavras a mais (a pedra que não está na lista).
- **Bug do código ao somar variação** (`codigosDerivados` em `cadastro.ts`): o código próprio é por `idVariacao`; ao somar Tamanho a linha vira
  `pedra=jaspe|tamanho=...` e o banco montava `32T2-07-J-P`. Agora a linha sem código exato herda o código próprio do começo dos atributos (pedra, cor,
  personalizada; a ordem do código) e troca o prefixo montado: `32T2-07J-P`. Vale no envio, na Revisão, na conferência Olist e nos erros. Limite: só o
  começo da ordem do código (um código próprio de medida, ou de cor quando há pedra antes, não é derivado).
- **Salvar lento:** o `gravar()` chamava a Olist com `ao_vivo` (uma chamada por código, 60/min, mais o catálogo inteiro). Agora `conferirNaOlist(..., { aoSalvar: true })`
  ignora a memória e a cópia do app, mas não força ao vivo: a função usa a tabela `olist_produtos` fresca para as variações e só pergunta o produto à Olist
  (1 chamada); tabela velha/ausente = tudo ao vivo, como antes. Como a função já fazia isso quando não vinha `ao_vivo`, não precisa de deploy. Fotos: já
  sobem ao escolher (o Salvar só espera `enviando`); `cadastro_salvar` não tem gatilho nem chamada externa, só dois laços sobre as variações.

## Cadastro: espaço entre chips (09/12/2026) — só front, sem migration

- `Chips.tsx` agora põe `gap-2` explícito (denso `gap-1.5`) em grade, quebra e rolagem; nova prop `quebraNoPc` (pedras quebram linha a partir de lg, 3 linhas com rolagem no celular).
- Localização sem barra de rolagem e com folga nas pontas; medidas em 3 colunas no PC; gaveta "Variação personalizada" com mais respiro.

## Cadastro: refinamento do card do Bling, seções e sombras (08/12/2026) — só front, sem migration

- **Card do Bling redesenhado** (`IrmaosBling.tsx`): sem Alert; linhas com código e nome completo (quebra, sem cortar) e selo com o valor reconhecido;
  "Essas variações são de" Cor, Pedra ou Outra (sugestão por `tipoSugerido`; Cor/Pedra desligam quando algum marcado não está na lista, com aviso);
  botões empilhados "Criar N variações de Pedra" e "Só usar MODELO como código".
- **`irmaosBling.ts`:** `corDoNomeBling` acha cor/pedra em qualquer posição e ignora tamanho no fim; "Outra" vira a personalizada "Modelo" com o que
  sobra do nome sem o miolo comum (nunca o nome inteiro); `categoriaDoNome` preenche o tipo de peça pelo nome do Bling; `multiplicadoresDosIrmaos`
  leva o preço do Bling (mais comum = produto, diferente = próprio da variação), lido com uma consulta a `bling_produtos` ao criar.
- **Formulário:** ordem fixa Código, Tipo, Variações (com a conferência e as fotos por variação dentro), Nome, Multiplicador, Localização, Detalhes,
  Fotos do produto, Observação. Detalhes técnicos: interruptor "Tem pedra". Hook `useSombraRolagem` (degradê só no lado com mais conteúdo) em
  FaixaRolavel, Chips com `linhas`, Localização, abas dos detalhes e filtros da lista.
- Pendente: o nome do produto continua o do código digitado (ex.: "... jaspe p"); a pessoa ajusta.

## Banco mais leve: sincronizações só gravam o que mudou e selos da barra lateral com limite (08/12/2026) — sem migration; funções Edge `olist`, `bling` e `catalogo-sync` precisam de deploy

- **Olist, Bling e catálogo do site** (`supabase/functions/_shared/diferenca.ts`, `olist-tabela.ts`, `bling-tabela.ts`, `catalogo-sync`): cada rodada lê
  o que já está no banco (uma vez, de 1.000 em 1.000) e grava só o que é novo, mudou ou voltou ao catálogo. "Sumiu" agora é a lista de códigos
  ativos no banco que não vieram na lista completa (`sumiu_em` só nesses; nada é apagado), não mais `atualizado_em < início`. Consequência: em
  `olist_produtos`/`bling_produtos`/`catalogo_site`, `atualizado_em` passa a ser "quando mudou de verdade" (a ordem "Recentes" do Catálogo fica
  melhor). Bling em partes (lista que não coube em 100 s): o ciclo continua gravando tudo com o carimbo do ciclo e marca sumidos por carimbo no
  fim, porque as linhas iguais das partes anteriores não seriam vistas de outro jeito; só a passada única (a normal) é diferencial. Catálogo
  completo: apaga do cache quem não veio (por lista de ids, não por `atualizado_em`).
- **Selos da barra lateral** (`src/lib/consultaLimitada.ts`): `contagens_pedidos` (15 s) e `contagem_repetidas` (30 s) leem no máximo uma vez por
  intervalo por aparelho; pedido dentro do prazo devolve o valor guardado e agenda UMA releitura no fim (o selo não fica velho). O selo "Enviar
  rastreio" deixou de ler `v_pedidos_operacao` (100 linhas com acerto, regras e termômetro só para contar): agora é um `count` direto em `pedidos`
  (`usePendentesRastreio` devolve o número).
- **Tempo real:** já era um canal só (Broadcast privado "pedidos", aberto no `Layout`, fechado ao sair); o `postgres_changes` saiu em 22/11. As
  205 mil leituras do WAL na medição são dessa época (acumulam em `pg_stat_statements`); sem mudança.
- **Funções caras (`troca_painel`, `alterar_item`, `valores_nota`, `marcar_pecas`, `creditos_do_pedido`, `v_pedidos`):** medidas com o volume de
  `tests/banco/volume.mjs` (PGlite): 3 a 50 ms, `troca_painel` 11 ms, `v_pedidos` por id 30 ms (12 ms de planejamento + 7 de execução). Não reproduz
  os 631 ms da produção, então nenhuma mudança sem ganho medido. Tentativa descartada: `horas_uteis` em SQL puro ficou 3 a 5 vezes mais lenta que a
  plpgsql atual (0,1 ms por chamada). Para avançar é preciso `EXPLAIN ANALYZE` no banco real (leitura) das chamadas lentas.

## Cadastro: modelo do código, escolher as variantes do Bling, pedras, código único e localização em cartões (08/12/2026) — no ar (migration aplicada em 08/12/2026)

- **Modelo do código:** `codigoModelo` (`src/lib/codigoBase.ts`) = `codigo_modelo()` no banco (tabela `tests/dados/codigoModelo.json`): trecho depois
  do "-" que começa com número fica (32T2-07J -> 32T2-07; BRP0091-CR -> BRP0091). `cadastro_codigo_info` continua buscando pela base,
  mas devolve primeiro os do mesmo modelo. Sem a migration no ar o app funciona (só a ordem dos irmãos é a antiga).
- **Card do Bling:** lista o código digitado e os irmãos com caixa de marcar; vêm marcados os do mesmo modelo com o mesmo "miolo" de nome
  (sem cor, pedra e tamanho: `nucleoDoNome`, `candidatosBling` em `src/lib/irmaosBling.ts`); o resto do lote fica recolhido em "Outros que
  começam igual". "Criar as cores como variações (N)" cria só os marcados; se todos são pedras da lista, a variação é Pedra.
- **Pedras:** ordem alfabética e 3 linhas com rolagem lateral (`Chips linhas`), na gaveta e nos detalhes técnicos.
- **Código na gaveta de cor/pedra:** um campo só. Cor/pedra única variação e produto com código: o campo é o código completo (pai-XX muda
  a sigla; outro código vira código próprio); com mais variações, o campo é a sigla.
- **Localização:** duas fileiras de cartões (A–O e 1–12) com rolagem lateral; a gaveta só abre depois do gaveteiro ("C–" avisa).

## Cadastro: fotos por variação e Código como 1º passo (08/12/2026) — no ar (migration aplicada em 08/12/2026)

- `cadastro_variacoes.referencias text[]` (até 3 caminhos `cadastro/<id do produto>/...`, validados como os do produto e sem repetir);
  `v_cadastro_variacoes.referencias` é a última coluna; `cadastro_salvar` aceita `referencias` por variação (sem o campo, a variação que já
  existe mantém as fotos). O banco só confere o formato; quem exige as fotos é a tela.
- Tela: Código é o passo 1 (autoFocus); "Fotos do produto" é o último passo. Peça com variações é **por variação** por padrão: o interruptor
  "Uma foto serve para todas" (topo de "Confira as variações") liga a foto única. Por variação, cada linha da Confira mostra miniatura e `n/3`
  e a gaveta abre com as 3 fotos daquela variação (`FotosReferencia`, o mesmo componente). Produto NOVO só salva com as 3 fotos de cada
  variação (por variação) ou 1 foto do produto (uma foto / sem variação); edição não trava. Reabrir: alguma variação com fotos = por variação.
- Por variação, o produto grava como `referencias` as fotos da 1ª variação (miniatura da lista e fila da foto de IA continuam funcionando);
  no modo uma foto as variações gravam `[]`.

## Cadastro: base que é uma cor vira variação e o produto fica BASE-PAI (08/12/2026, opção A do Gustavo) — no ar (sem migration)

- "Criar as cores como variações" junta o código digitado (se está no Bling) e os irmãos; o produto passa ao código da base. Se a base
  também é uma cor no Bling (nome com cor da lista ou " - COR" no fim, ex. BRP0091 = "BRINCO GOTA - CRISTAL"), ela entra como variação com
  o próprio código e o produto fica `BASE-PAI` (padrão da Olist). Regra em `coresDoBling` (`src/lib/irmaosBling.ts`); o card avisa antes.
  Código terminado em `-PAI` não é procurado no Bling nem gera "não existe no Bling".

## Cadastro: código próprio por variação e irmãos do Bling (08/12/2026) — no ar (migration `20261212100000_cadastro_codigo_proprio.sql` aplicada)

- `cadastro_variacoes.codigo_proprio`; `cadastro_salvar` aceita `codigo` por variação (2–40 [A-Z0-9-], diferente do pai, único).
  Tela: código completo editável na gaveta (só quando a cor/pedra é a única variação) e em "Confira" (com "Voltar ao sugerido").
- Card `IrmaosBling.tsx` (cadastro novo): "Usar BASE como código do produto" e "Criar as cores como variações" (código próprio de
  cada variação = código do irmão; cor deduzida do fim do nome do Bling em `src/lib/irmaosBling.ts`, senão personalizada "Cores").
  O irmão com o mesmo código do pai não vira variação (o banco recusa variação igual ao pai).

## Cadastro: Bling instantâneo, cards, sliders e seletor de pedras (08/12/2026) — no ar (migration `20261212090000_bling_produtos.sql` aplicada; função `bling` publicada com `verify_jwt = false`)

- `bling_produtos`/`bling_sincronizacao` (cópia dos ativos do Bling, `sumiu_em`, sincroniza em partes de até 100 s; cron `bling-sincronizar`
  30 min), `codigo_base(text)` (= `src/lib/codigoBase.ts`, casos em `tests/dados/codigoBase.json`), `cadastro_codigo_info(codigo)`: Bling +
  Olist + `irmaos_bling` numa chamada (~5 ms com 5.000 linhas no PGlite). Tela: cópia fresca = sem chamada ao vivo enquanto digita;
  velha/sem o código = ao vivo; salvar confere a Olist ao vivo. `useCodigoInfo` expõe `irmaos_bling` (UI dos irmãos ainda não feita).
- **Resolvido (conferido em 11/12/2026: chamadas com 200, nenhum 401).** Era: os agendamentos (Olist, Bling, Shopify) respondiam 401: `CRON_SECRET` (funções) e `cron_secret` (Vault) estão diferentes.
  Não confirmado se a lista `GET /produtos` do Bling traz as variações.
- Visual: seções em Card, localização com dois Slider (gaveteiro/gaveta), pedras por ToggleGroup (Naturais, Sintéticas, Pérolas) com contador.

## Cadastro: leitor de código, avisos curtos, detalhes por medida, Sintéticas (08/12/2026) — no ar (migration `20261211120000_cadastro_detalhes_variacao.sql` aplicada)

- **Código:** leitor de código de barras (`LeitorCodigo.tsx`, `src/lib/leitorCodigo.ts`: `BarcodeDetector` nativo ou `barcode-detector/ponyfill`
  zxing-wasm carregado só ao abrir; code_128, code_39, ean_13, ean_8, qr_code; gancho de teste `window.__detectorFalso`); botão Enviar e
  Enter conferem Bling + Olist na hora. Avisos curtos (`AvisoCodigo.tsx`, contorno vermelho 1,5 px). **Bling sem o código só avisa**
  (decisão do Gustavo); Olist continua bloqueando. Falta testar com câmera real (iPhone usa o zxing-wasm).
- **Detalhes por medida:** `cadastro_variacoes.detalhes`; quando a peça varia por Tamanho, Tamanho da pedra, Espessura ou Comprimento, os
  campos numéricos ficam por valor (abas P/M/G em `DetalhesTecnicos.tsx`; regras em `src/lib/cadastroDetalhes.ts`: `dividePorMedida`,
  `chaveMedida`, `detalhesDaPeca`, `detalhesAoAbrir`). Variação por pedra grava `pedras` em cada variante. Anel sem Peso.
- **Sintéticas:** grupo renomeado; Zircônia, Moissanite e Vidro nele, de volta na variação Pedra.
- **Desenhos:** halo como faixa cravejada; extensor com fecho lagosta, correntinha fina e plaquinha.

## Cadastro: Olist instantânea, desenhos novos, fotos leves + R2 (08/12/2026)

- **Olist instantânea (no ar; migration `20261211100000_olist_produtos.sql` aplicada, função `olist` publicada com `verify_jwt = false`):**
  tabela `olist_produtos` (cópia do catálogo, `sumiu_em` em vez de apagar) e `olist_sincronizacao`; `cadastro_olist_conferir` (exato +
  família por prefixo "XXX-"). Edge `olist`: `sincronizar` (x-cron-secret ou gestor) e `conferir_codigos` (tabela com menos de 30 min
  + pai ao vivo; senão catálogo ao vivo; `ao_vivo: true` no salvar). Cron `olist-sincronizar` a cada 10 min. Tela confere 600 ms
  depois de parar de digitar.
  **Resolvido (conferido em 11/12/2026).** Era: não existia `CRON_SECRET` nos segredos das funções nem `cron_secret` no Vault — o agendamento da
  Olist e o da Shopify (de hora em hora) não rodam. Enquanto isso a conferência usa o catálogo ao vivo (~5 s na 1ª vez).
- **Desenhos do "Como medir" (no ar):** `GuiaMedidas.tsx` refeito em traço de joalheria (anel de cima e de frente, brinco, pingente/
  berloque, corrente/pulseira com paquímetro medindo a largura do fio = "Espessura", colar, conjunto, outro); piercing sem guia.
- **Fotos leves + originais no R2 (no ar desde 08/12; bucket criado pelo Gustavo):** foto reduzida a 2000 px
  JPEG 0,85 no bucket `referencias`; original pelo Worker (`worker/`, rota `/api/originais/*`, binding R2 `ORIGINAIS` →

## Cadastro: bolinha da cor e piercing enxuto (08/12/2026) — no ar (migration `20261211110000_cadastro_cores_hex_piercing.sql` aplicada)

- `cadastro_cores.hex` (#RRGGBB) e `efeito` (`furta_cor`); todas as cores e pedras ativas já vêm com o tom. Cor ou pedra nova aceita `hex`
  opcional (seletor "Cor da bolinha"). Bolinha de 16 px (`BolinhaCor.tsx`) nos chips, cartões e detalhes.
- Variação Pedra não mostra mais Zircônia, moissanite e vidro (seguem nos detalhes técnicos).
- Piercing: tipos Nostril, Argola e Fake (Labret, Barbell e Septo saem); medidas por "Adicionar medida" (6 opções, com Remover).

## Cadastro: tipo de peça Berloque (08/12/2026) — no ar (migration `20261211090000_cadastro_berloque.sql` aplicada em 08/12)

- Berloque igual ao Pingente na tela (Tamanho P/M/G, Tamanho da pedra, Criança; detalhes altura, largura, espessura, passante; guia
  do pingente). Banco: categoria BERLOQUE aceita na tabela e em `cadastro_salvar` (corpo copiado da v3).
- Fotos de referência: 2,2 MB em média, sem compressão, no Storage do Supabase (1 GB no gratuito; `fotos` já usa 202 MB).

## Cadastro: Olist confere a família do código (08/12/2026, tarde) — no ar (função `olist` publicada em 08/12)

- **Bug:** BRP0094 está na Olist (só as variações `BRP0094-AMA`, `-CRI`...; o pai de outras famílias é `XXX-PAI`), mas a pesquisa da Olist pelo código é
  **exata** (conferido na conta real: "BRP0094" e "BRP009" não acham nada; "BRP0091" acha só a variação BRP0091). O cadastro dizia
  "Não existe na Olist".
- **Correção:** a função `olist` recebe `familias` (o código do produto) e confere no **catálogo inteiro** (pesquisa vazia, ~23
  páginas, ~2.250 produtos, ~5 s na 1ª vez, guardado 10 min na memória da função): existe se algum código é igual ou começa com
  "XXX-". BRP0091F (outro produto) não conta para BRP0091. Catálogo que não carrega vai para `falhas` (bloqueia).
- **Tela:** "BRP0094 já existe na Olist: nome. Este produto não pode ser cadastrado de novo." + linha "Lá: códigos (e mais N)".
- Testes: `tests/unidade/olist-shared.test.ts` (família, catálogo guardado, falha), `tests/e2e/cadastro-v3.spec.mjs` ("Olist: ...").

## Cadastro: conferência na Olist e ajustes (08/12/2026) — ajustes no ar (migration `20261210100000_cadastro_v3_ajustes.sql` aplicada); conferência na Olist no ar (`OLIST_TOKEN` gravado, função `olist` publicada em 08/12)

- **Ajustes:** variação "Tamanho da pedra" (medida, código no fim: AN340-SF-4MM-14; o detalhe some quando a peça varia por ela); anel com "Espessura do aro" (guia de frente e de lado); colar com "Pingente: espessura"; corrente/pulseira/tornozeleira sem "Modelo"; brinco sem "Fecho"; cor Granada voltou a ser **Cereja** (CE).
- **Olist (estoque):** função Edge nova `olist` (`conferir_codigos`, só leitura, qualquer pessoa da equipe; regra em `supabase/functions/_shared/olist.ts`): pesquisa cada código na API v2, compara **exato** (parte do código não conta), lê todas as páginas, ativo ou inativo, pai/variação/simples; limite 60/min com espera e nova tentativa; qualquer falha vai para `falhas` e **nunca** vira "não existe".
- **Tela:** ao sair do Código, Bling (preenche nome/multiplicador) e Olist ao mesmo tempo. Código do produto na Olist: aviso vermelho e Salvar desligado. Variação na Olist: "Já existe na Olist: X". Sem conseguir conferir: "Conferir de novo" e Salvar desligado. Ao salvar, confere de novo (`src/lib/olist.ts`, memória de 10 min por código). Produto `na_olist` não confere.
- **Fase 3 (envio à Olist), regra fixa:** antes de criar, conferir de novo cada código na hora; só `produto.incluir`, nunca alterar produto existente; se algum código existir, aquele produto não vai.
- Testes: `tests/unidade/olist-shared.test.ts` (exato, páginas, inativo, 429/bloqueio, erros), `tests/e2e/cadastro-v3.spec.mjs` ("Olist: ..."), simulador `sim.olist` em `scripts/simulacao/banco.mjs`.

## Cadastro v3, tela (08/12/2026) — no ar (migration `20261210090000_cadastro_v3.sql` aplicada em 08/12)

- **Variações** (`VariacoesEditor.tsx`): até 4 grupos (cartão por grupo; "Máximo de 4 variações"). Cor: chips + "Nova cor" com prévia tracejada e sigla sugerida. Pedra: Collapsible por grupo (Pedra natural, Pérola, "Zircônia, moissanite e vidro", Sintética). Personalizada: lista as salvas (valores e códigos) ou "Criar nova"; Valor + Código obrigatório ("Fica …-RD").
- **Formulário**: passos maiores; ordem 1 Fotos, 2 Código, 3 Tipo, 4 Variações, 5 Nome, 6 Multiplicador (máscara até 99,9; valor do Bling não passa pela máscara), 7 Confira (só com variação), Localização (`Localizacao.tsx`, gaveteiro A–O + gaveta 1–12), Detalhes (pedras em Collapsible, várias; botão "Como medir" → `GuiaMedidas.tsx`, desenho SVG por tipo), Observação. Lista mostra e busca a localização.
- **Fotos**: câmera nativa (`input capture`) por quadro + Galeria; `CameraTresFotos.tsx` removido.
- **App todo**: `RespDialog` modo `teclado` centraliza na área visível (visualViewport); campos com 16 px no toque (`index.css`, sem zoom do iPhone).
- Testes: `tests/e2e/cadastro.spec.mjs` (atualizado) e `tests/e2e/cadastro-v3.spec.mjs` (3 grupos com cor nova e personalizada salva/reusada, máscara, piercing, pedras, localização, guia), celular e PC.

## Cadastro v3, parte do banco e das regras (10/12/2026) — migration aplicada em 09/12/2026 (`20261210090000_cadastro_v3.sql`)

- **Variações em até 4 grupos:** `cadastro_variacoes.atributos` = `[{grupo, valor, codigo}]` (Cor, Pedra, Tamanho, Comprimento, Espessura, Criança ou nome livre de personalizada; cada nome uma vez). Código final = pai + "-" + códigos na ordem **Pedra, Cor, personalizadas, medidas** (AN335-SF-RD-14 = Safira + Redondo + N°14; dentro de cada família, a ordem enviada). Cor/pedra = sigla de `cadastro_cores` (ou o código digitado, 1 a 6 letras/números); medida = `cadastro_codigo_medida` (a regra de sempre, extraída; decimal com vírgula vira ponto: 0,8mm = 0.8MM); personalizada = código obrigatório 1 a 6 [A-Z0-9]. As colunas antigas continuam preenchidas (`cor`/`codigo_cor` = Cor, senão Pedra; `tamanho` = os demais valores unidos por " / "). O formato antigo (`cor`/`codigo_cor`/`tamanho`, sem `atributos`) ainda salva com a regra de código antiga.
- **`cadastro_previa(dados)`** com `variacoes: [{atributos:[{grupo, valor, codigo?}]}]` devolve `{ cores: [{grupo:'Cor'|'Pedra', valor, codigo_sugerido, na_lista}], personalizadas: [{grupo, valor, codigo_salvo}], variacoes: [{chave, codigo}] }`. Chave = `grupo=valor` em minúsculas, unidos por `|`, na ordem enviada (`chaveVariacao` em `src/lib/cadastro.ts` é a mesma conta; testada igual). `codigo` null = falta o código de algum valor. Cor/pedra fora da lista ganha sigla livre sugerida (`cadastro_sigla_sugerida`, 2 letras, depois 3, sem repetir entre as novas da mesma chamada). Sem nenhuma variação no formato novo, devolve a resposta antiga (`cadastro_previa_legado`). Medido com volume: 30 variações x 3 atributos em ~20-45 ms no PGlite.
- **`cadastro_cores`**: coluna `grupo` (pedras: Pedra natural, Pérola, Zircônia, Moissanite, Vidro, Sintética ou reconstituída); siglas de 2 a 3 letras; índices únicos só entre as ativas. Lista nova: 17 cores (Cristal, Furta-cor, Safira...) e 27 pedras; as antigas fora da lista ficaram `ativo = false` (nada apagado). Cor ou pedra nova entra na lista quando o produto é salvo (qualquer pessoa da equipe; recusa "A sigla XX já é da cor Fulana.").
- **Personalizadas salvas:** `cadastro_grupos_personalizados` e `cadastro_valores_personalizados` (código único por grupo; a equipe lê; só `cadastro_salvar` escreve; recusa "Redondo já usa o código RD em Formato da pedra.").
- **Produto:** `localizacao` (A1 a O12, opcional; "Localização vai de A1 a O12."), categoria `PIERCING`. **Detalhes:** `pedras` (lista de pedras ativas), `tipo_corrente`, `tipo_piercing`, `espessura_haste_mm`, `comprimento_haste_mm`, `diametro_interno_mm`; `pedra` (texto) só é lido e vira `pedras`.
- **`src/lib/cadastro.ts`:** `Grade = { grupos: Grupo[]; removidas: string[] }`, `Grupo = { tipo, nome, itens: {valor, codigo}[] }`, `linhasDaGrade`, `chaveVariacao`, `idVariacao`, `rotuloVariacao`, `faltaNaGrade`, `trocarCategoria`, `gradeDeVariacoes`, `mascaraMultiplicador`, `useGruposPersonalizados`, `useSiglaSugerida`. Limite: variações salvas que não formam um cruzamento completo voltam como o cruzamento (a v2 não tem produto salvo em produção).
- **Testes:** `tests/banco/cadastro.test.mjs` (52), `tests/unidade/cadastroGrade.test.ts` (16). `tests/e2e/cadastro.spec.mjs` mexe na tela antiga: 4 dos 7 testes quebram (anel, brinco por pedra, detalhes do pingente, produto salvo na versão anterior, cujo fixture tem código de cor "LR-PR" fora da regra nova) e voltam quando a tela nova for feita; `esteira-ponta-a-ponta` passa.
- **Passo do Gustavo:** com o "sim", `db push` (dry-run antes).

## Cadastro v2, tela (09/12/2026) — no ar (migration `20261209090000_cadastro_v2.sql` aplicada)

- **Lista** (`/cadastro`, `ListaCadastros.tsx`): busca por código ou nome, filtro de situação (chips), itens por dia (Hoje, Ontem, dd/mm) com miniatura da 1ª foto de referência, 30 por vez ("Ver mais"). Celular: botão "Cadastrar produto" fixo no rodapé; PC: no topo. Peça de outra pessoa abre só para ver (campos desligados, sem Salvar).
- **Formulário** (`/cadastro/novo`, `/cadastro/:id`, `FormularioCadastro.tsx`), ordem: 1 Fotos, 2 Código (busca no Bling e preenche nome e multiplicador se a pessoa ainda não mexeu), 3 Tipo de peça, 4 Variações, 5 Nome, 6 Multiplicador, 7 Confira as variações (só com variação), 8 Detalhes técnicos, 9 Observação. Sair com mudanças pergunta; ao salvar volta à lista com toast "Cadastrar outro".
- **Câmera do app** (`CameraTresFotos.tsx`): traseira, `ImageCapture.takePhoto()` se existir, senão quadro do vídeo em JPEG 0,95; até 3 fotos; sem câmera cai em "Abrir câmera do celular" e galeria. Fotos sobem sem compressão para o bucket `referencias`.
- **Variações** (`VariacoesEditor.tsx`, regras em `src/lib/cadastro.ts`): gaveta em 2 passos; no máximo 1 de cor (Cor ou Pedra, lista `cadastro_cores`, código sugerido pelo banco e editável) e 1 de medida (Tamanho, Comprimento, Espessura, Criança, Personalizada), só os que a categoria permite. Produtos da versão anterior abrem (grade reconstruída por `nome_grade`/`grade_cor`; conjunto antigo vira Personalizada "CORRENTE"). `preco_venda_proprio` não é mais enviado (salvar de novo limpa esse preço legado).
- **Revisão** (`RevisaoVariacoes.tsx`): código (de `cadastro_previa`, debounce 350 ms) e "× multiplicador" por variação; toque abre gaveta para multiplicador próprio ou tirar. **Detalhes** (`DetalhesTecnicos.tsx`, `src/lib/cadastroDetalhes.ts`): campos por categoria.
- Números digitados (`lerDecimal`): só 9, 9,4 ou 9,41; "1,234" é recusado.
- Testes: `tests/e2e/cadastro.spec.mjs` (7, celular e PC; câmera falsa do Chromium), `tests/unidade/cadastroGrade.test.ts` (13). Capturas em `capturas/` (ignorada pelo git).
- Pendências: foto de IA na miniatura (Fase 2); kits de conjunto em lote.

## Cadastro v2, parte do banco (09/12/2026) — migration aplicada (`20261209090000_cadastro_v2.sql`)

- **Tela ainda não feita** (próximo passo, outro agente; plano em `~/.claude/plans/optimized-stirring-mountain-of-*.md`). Esta entrega é só o banco.
- **`cadastro_cores`** (nome único sem acento/maiúscula, `sigla` 2 letras única, `pedra`, `ordem`, `ativo`; 16 pedras + 15 cores de partida; equipe lê, gestor escreve, sem DELETE). Sugestão de código da cor = código do pai + "-" + sigla (AN3543-VM; com tamanho AN3543-VM-14).
- **`cadastro_produtos`**: `grade_cor` ('Cor'/'Pedra'), `nome_grade` livre (1 a 30 caracteres), `detalhes jsonb` (chaves permitidas validadas em `cadastro_detalhes_limpar`). **`cadastro_variacoes.multiplicador_proprio`**: venda e custo da variação usam esse multiplicador; `preco_venda_proprio` (legado) ainda vale por cima na venda.
- **Views** (colunas novas no fim): `v_cadastro_variacoes` + `multiplicador` (efetivo), `multiplicador_proprio`; `v_cadastro_produtos` + `grade_cor`, `detalhes`.
- **`cadastro_salvar`** aceita `grade_cor`, `detalhes`, `multiplicador_proprio` por variação (sem o campo, editar mantém o que está salvo). **`cadastro_previa(dados)`** (stable, security invoker, só equipe) devolve `{ cores: [{cor, codigo_sugerido}], variacoes: [{chave, codigo}] }` sem gravar.
- Testes: `tests/banco/cadastro.test.mjs` (37). Barreira do simulador (`scripts/simulacao/rede.mjs`) libera a leitura `cadastro_previa` e a tabela `cadastro_cores`.
- **Passo do Gustavo:** com o "sim", `db push` (dry-run antes).

## Cadastro: grade por tipo de peça e conjunto com corrente como kit (08/12/2026) — migration aplicada (`20261208100000_cadastro_grade_kit.sql`)

- **Tela:** os botões de tamanho seguem o tipo de peça (tabela aprovada em 07/12, a que a Olist já usa): anel N°14 a 22 + "Mais tamanhos", brinco 4 a 12 mm, colar 40 a 70 cm, corrente (comprimento ou espessura), pulseira (espessura), pingente (P/M/G ou Menino/Menina), conjunto (Sem corrente, Com V12 40 cm, Com V12 45 cm), tornozeleira e outro só "Outro"/"Sem tamanho". Tipos com dois modos têm "Variar por"; trocar de tipo limpa os botões fixos e mantém os escritos à mão; no conjunto, marcar uma corrente marca "Sem corrente" junto. Regras em `GRADES`/`trocarModo`/`alternarTamanho` (`src/lib/cadastro.ts`).
- **Banco:** `cadastro_produtos.nome_grade` (Tamanho, Espessura, CORRENTE, Criança; padrão pela categoria); tabela `cadastro_correntes_kit` (V12 40CM e 45CM com os ids e preços da Olist; membro lê, gestor escreve, sem DELETE); `cadastro_variacoes.corrente_kit_id` (preenchido por `cadastro_salvar`, que recusa kit sem "Sem Corrente" da mesma cor); `cadastro_codigo_variacao(pai, cor, tamanho, categoria)` (conjunto: -S, -40, -45; nos outros tipos chama `cadastro_codigo_filho`, que não mudou); `v_cadastro_variacoes` com `kit`, `corrente_codigo` e o preço do kit somado (143,59 + 36,90 = 180,49), `v_cadastro_produtos` com `nome_grade`. A tela não soma nada.
- **Testes:** `tests/banco/cadastro.test.mjs` (26), `tests/unidade/cadastroGrade.test.ts`, `tests/e2e/cadastro.spec.mjs` (tipos, colar em cm, conjunto com preço somado, celular e PC).
- **Fase 3 (Olist):** o fluxo do kit testado em 07/12 está em `docs/PLANO-CADASTRO.md` (incluir pai com variações, depois `produto.alterar` com `classe_produto: "K"`).
- **Passo do Gustavo:** com o "sim", `db push` da migration (dry-run antes).

## Cadastro de produtos: base de banco, utilitários e tela `/cadastro` (08/12/2026) — no ar desde 07/12/2026 (migration aplicada, função `bling` publicada) (`20261208090000_cadastro_produtos.sql`)

- Para as meninas cadastrarem produto de joia pelo celular (fotos de referência -> foto de IA -> aprovar -> Olist). Prontos: base de banco e a tela `/cadastro`; geração da foto e envio à Olist vêm depois.
- **Tabelas** (GRANT select/insert/update, sem DELETE; nada é apagado, `excluido_em`): `cadastro_produtos` (código do pai único entre os não excluídos, categoria, `multiplicador`, `situacao`: rascunho, aguardando_foto, foto_pronta, aprovado, na_olist), `cadastro_variacoes` (cor, `codigo_cor`, tamanho, `codigo` calculado, `preco_venda_proprio`, ordem; código único entre produtos), `cadastro_fotos` (`tipo` referencia/ia, `caminho` no Storage, `situacao` da foto), `cadastro_config` (linha única: modelo, prompt, resolução, formato, `lote_noite`; só o gestor lê e edita).
- **RLS:** toda a equipe logada VÊ o catálogo não excluído (as meninas aprovam as fotos umas das outras); escrever direto nas tabelas é só do gestor; as meninas escrevem pelas funções.
- **Funções:** `cadastro_preco(multiplicador)` (venda = m x 4,75, custo = m x 4,52 / 2,1, ao centavo; a tela mostra a prévia chamando isto), `cadastro_codigo_filho(pai, cor, tamanho)` (regra de 01/12: base = código da cor ou do pai; tamanho `N°14`->`14`, PEQUENO/MEDIO/GRANDE->P/M/G, `12 AO 14`->`12-14`), `cadastro_salvar(dados jsonb)` -> uuid (cria ou edita; edita só o gestor ou quem criou antes de `aprovado`; 3+ referências = `aguardando_foto`, senão `rascunho`; recusa código repetido dentro e fora do produto dizendo qual; **multiplicador e preço próprio com no máximo 2 casas**; com `olist_id` o código não muda; a variação que continua (mesmo código) e a referência que continua (mesmo caminho) **mantêm o id**, só as que sumiram ficam excluídas), `cadastro_excluir(id)` (gestor, ou quem criou em rascunho/aguardando_foto; **produto na Olist** (`na_olist` ou `olist_id`) não se exclui, nem o gestor). Views `v_cadastro_produtos` (com `qtd_variacoes`, `qtd_referencias`, `foto_ia` = última de IA pronta ou aprovada, `criado_por_nome`, `preco_venda`, `preco_custo`) e `v_cadastro_variacoes` (`preco_venda` = próprio ou do pai, `preco_custo` do pai, `preco_proprio`), ambas `security_invoker`.
- **Storage:** bucket privado `referencias` (20 MB, só imagem); a equipe envia e lê, sem atualizar nem apagar. Caminho das referências: `cadastro/<id do produto>/<arquivo>`, exigido por `cadastro_salvar`; **a tela gera o id do produto antes do envio e manda o `id` junto** (produto novo é criado com esse id; sem id, o banco sorteia e nenhuma referência passa).
- **Tela `/cadastro`** (para toda a equipe, item "Cadastro" no menu; `src/pages/Cadastro.tsx`, `src/components/cadastro/`, regras da grade e consultas em `src/lib/cadastro.ts`): 3 quadros de foto com câmera (`capture`), envio **sem compressão** direto para o bucket `referencias` em `cadastro/<id>/<uuid>.<ext>` (refazer = arquivo novo; o id do produto é gerado na tela e vai em `cadastro_salvar`); código (cursor já nele; ao sair busca no Bling, preenche o nome com `nomePadrao` só se a pessoa ainda não mexeu, avisa código repetido no app, falha do Bling não trava); tipo de peça em botões; grade N°12 a N°24 + "Outro" + "Sem tamanho"; "+ Cor" (nome + código da cor, repete a grade); "+ Variação personalizada"; multiplicador com prévia de venda e custo vinda de `cadastro_preco`; "Mudar preço" por variação (`preco_venda_proprio`); cada variação pode ser tirada. Salvar limpa e volta o cursor ao código. "Cadastradas hoje" (`v_cadastro_produtos`, miniatura por URL assinada, situação em português); tocar abre para editar (quem criou, até aprovar; gestor sempre) e excluir; peça de outra pessoa aparece sem abrir. Os códigos das variações só aparecem depois de salvos (vêm de `v_cadastro_variacoes`); a tela não calcula dinheiro nem código. Erro do banco aparece num alerta na tela.
- **Testes da tela:** `tests/e2e/cadastro.spec.mjs` (celular e PC: peça com 3 fotos, 2 cores e grade, preços e códigos do banco, editar, excluir, refazer foto, código repetido, Bling fora do ar, funcionária), `tests/unidade/cadastroGrade.test.ts`; rota `/cadastro` incluída na matriz de acessibilidade. Simulador novo do bucket `referencias`: `scripts/simulacao/storage.mjs` (só imagem, 20 MB, sem sobrescrever, link assinado); `sim.storage` guarda os envios.
- **Função Edge `bling`, ação nova `buscar_produto`** `{ codigo }` -> `{ ok, encontrado, nome?, preco? }` (qualquer pessoa da equipe; código exato; não grava). Wrapper `blingBuscarProduto` em `src/lib/bling.ts`; o simulador responde pelos produtos falsos. Só produto **ativo** conta (`criterio=2`; inativo = não encontrado); erro ou queda do Bling volta em português (502). **Função ainda não publicada.**
- `src/lib/nomeProduto.ts` (`nomePadrao`): porte de `titulo()` do padrão de nomes Olist de 03/12 (iniciais maiúsculas, `nas`/`de` minúsculas, siglas e medidas). Diferença de propósito: pontuação colada (parênteses, vírgula, ponto, dois-pontos) sai antes de classificar a palavra (`(10MM)` -> `(10mm)`, `(PU)` fica `(PU)`).
- **Desempenho** (PGlite, 2.000 produtos, 10.000 variações, 8.000 fotos, como funcionária): lista de 50 produtos 11 ms; todos os produtos 77 ms; ficha de um produto 2 ms; variações de um produto 1 ms; todas as variações 125 ms. Teste `volume` em `tests/banco/cadastro.test.mjs` (limites largos). Índices nas chaves estrangeiras são comuns (o teste V48 não aceita parcial).
- Testes: `tests/banco/cadastro.test.mjs`, `tests/unidade/nomeProduto.test.ts`, caso novo em `tests/unidade/bling-edge.test.mjs`.
- **Passo do Gustavo:** com o "sim", `db push` da migration (dry-run antes) e publicar a função `bling`.

## Reiniciar pedido desfaz as trocas (07/12/2026) — migration aplicada (`20261207120000_reiniciar_desfaz_trocas.sql`)

- Motivo: ARV-1341 (3 trocas, 2 créditos abertos, 1 ocorrência) não podia voltar ao estado em que chegou da Shopify. Agora **"Reiniciar pedido" (do zero) funciona mesmo com trocas concluídas**, desde que nenhum dinheiro tenha se movido de verdade.
- **Recusa** (mensagem em português, nada muda): peça devolvida ou reembolsada na Shopify; crédito deste pedido reembolsado ou usado; crédito de outra compra usado neste pedido; diferença de troca já recebida (acerto `recebido` ou movimento `troca_recebida` sem estorno); devolução registrada; acerto de troca anterior ao controle de movimentos. Para liberar, desfaça o reembolso/uso/recebimento antes.
- **Desfaz, numa transação só:** acertos de crédito voltam a `sem_diferenca` (o gatilho estorna o movimento e cancela o crédito); sobra de movimento sem estorno recebe estorno; créditos abertos ficam cancelados; todas as trocas viram `cancelada` (saem das contas) e `pedidos.acerto_troca_id` é solto; peças que entraram por troca (`observacao like 'troca de%'` ou `troca_peca_origem_id`) ficam `removido`; as originais removidas voltam `pendente` (menos "removida na venda"); ocorrências do pedido são **anuladas** (decisão do Gustavo; ficam guardadas); status `novo`. O evento `reiniciado` diz "pedido inteiro; trocas desfeitas; ocorrências anuladas". Resultado conferido: total e total pago iguais ao original, saldo financeiro 0, sem acerto pendente.
- Permissão: a função virou `security definer` (precisa estornar, cancelar crédito e anular ocorrência) com `exigir_pedido()` no começo, o mesmo alcance de antes. **Com troca concluída ou ocorrência a anular, só o gestor** reinicia do zero (a funcionária recebe "Só o gestor reinicia do zero..."); sem isso nada mudou para ela. "Reiniciar etapa" não mudou.
- Texto do diálogo em `useAcoesPedido.tsx` atualizado. Testes: `tests/banco/reiniciar-desfaz-trocas.test.mjs` (caso ARV-1341, acerto pendente, recusas de crédito reembolsado/usado, recebimento, devolução, gestor) e o caso antigo em `tests/banco/etapas.test.mjs` (antes recusava, agora desfaz).
- **Passo do Gustavo:** com o "sim", `db push` da migration (dry-run antes); depois reiniciar o ARV-1341 pelo menu do pedido.

## Pedido LR: adicionar a pedido existente (04/12/2026) — **função Edge `bling` publicada em 04/12 com o "sim" do Gustavo; falta o primeiro uso num pedido "Em aberto" de teste**

- No "Montar pedido LR" (página PDV LR e janela "Gerar no Bling" do pedido), depois de conferir, o botão **"Adicionar a pedido existente"** (ao lado do Gerar, mesma regra de liberar) abre "Adicionar a qual pedido?": lista dos últimos pedidos do app ou o **nº do pedido no Bling** (vale pedido criado direto no Bling). A função busca o pedido **de novo** no Bling e a tela mostra cliente, situação, o que já tem e o que vai entrar ("ANEL-001: 2 → 3" quando repete; "novo ×2" quando é peça nova). Sucesso: "Peças adicionadas ao pedido nº X" e "Total no Bling: R$ Y" (total relido do Bling). Na janela do pedido marca o passo "Pedido LR" com o nº escolhido e respeita "já gerado → confirmar".
- Regras (todas na função Edge, a tela só exibe): só pedido **"Em aberto" (situação 6) e sem nota fiscal** muda (senão recusa com o motivo, sem chamar o Bling para gravar); mesmo produto **e** mesmo valor soma a quantidade, valor diferente vira linha nova; cliente diferente da Arvenne só avisa. Permissão igual ao Gerar (com pedido: quem o vê; sem pedido: gestor). Registro em `bling_pedidos` sem migration: atualiza a linha do pedido (itens e total) ou cria uma se o pedido nasceu fora do app.
- **Decisão diferente do plano:** em vez de `PUT` mandamos **`PATCH /pedidos/vendas/{id}` só com `itens`** (a linha que somou vai inteira, com o id e a quantidade nova; a peça nova vai completa sem id). Conferido na documentação do Bling: o `PUT` substitui o pedido inteiro e o que for omitido é apagado sem volta; o `PATCH` (v358, nov/2026) altera só o que vai no corpo e mantém parcelas, transporte e observações. O que **não deu para conferir** (marcado como presumido no cabeçalho de `supabase/functions/_shared/bling.ts`): filtro `numero` em `GET /pedidos/vendas`, nomes exatos dos campos do GET (`situacao.id`, `notaFiscal.id`, `itens[].id`, `total`), id 6 = "Em aberto" nesta conta, e se o PATCH aceita a linha existente com id. Por isso o primeiro uso real deve ser num pedido de teste "Em aberto".
- Testes: `tests/unidade/bling-shared.test.ts` e `bling-edge.test.mjs` (adicionar: GET, PATCH certo, recusas sem PATCH, 403 sem chamar o Bling, atualiza/insere registro), `tests/e2e/bling.spec.mjs` (escolher da lista, digitar o nº, bloqueios, janela do pedido). Simulador: `estado.pedidos` em `scripts/simulacao/bling.mjs`.

## Pedido LR: códigos não encontrados juntos (04/12/2026)

- **Página PDV LR:** ao "Conferir no Bling", os códigos que o Bling não achou **saem da lista do pedido** e ficam só num aviso vermelho, sem repetir, com **"Copiar todos os códigos"** (um por linha) e "Limpar". O pedido segue só com as peças achadas (o total da função já não conta as não achadas). Cada código do aviso é um botão: tocar abre um campo para **corrigir** (✓ aprova, Enter também) ou **excluir** (lixeira); o código aprovado volta à lista com a mesma quantidade e confere sozinho (se o Bling ainda não achar, volta ao aviso já corrigido). O aviso continua depois de gerar, até limpar ou "Montar outro pedido". Na janela do pedido (etapa Nota fiscal) a linha fica em destaque para corrigir o código, como antes. Teste: `tests/e2e/bling.spec.mjs` ("saem da lista e ficam só para copiar, corrigir ou excluir").

## Somar pedido pago a outro (01/12/2026) — **aplicada em 01/12 com o "sim" do Gustavo** (`20261201090000_somar_pedido.sql`)

- Menu ⋯ do pedido (só gestor): **"Somar a outro pedido"**. O pedido atual (pago, da Shopify ou não, na esteira, antes da postagem) vira parte do principal escolhido: status `somada`, peças vivas vão ao principal como adicionais **mantendo o progresso** (achada, conferida, bipada) e o preço pago. O principal volta para a etapa da peça mais atrasada (`avancar_pecas`; em Avisar/Aguardando cliente continua lá) e **perde a nota fiscal, o pedido LR, a embalagem e o frete** (a chave e o número da nota ficam, como em `mover_etapa`). Caso real: Cátia, ARV-1316 + ARV-1327.
- Funções `somar_pedido(pedido, principal)` e `desfazer_soma(pedido)` (security definer, `exigir_gestor()`, GRANT só authenticated). Recusas do somado: troca não cancelada, acerto/devolução/crédito, nota (`nf_emitida_em` ou `nf_chave`), embalado/frete gerado, postado/rastreio, ou já tem pedidos somados nele (sem cadeia). Principal: pago, na esteira e não postado. Cliente ou CEP diferentes só avisam na tela.
- Dinheiro: `somada_valor` = `v_pedidos.total` do somado (o que a cliente pagou, frete incluído) antes de mudar; `v_parte_somada` e `v_pedidos` fecham o resto (`total_geral`, `total_pago` incluem a parte). `v_pedidos.partes` ganhou `origem` e `pedido_somado`; a tela diz "Pedido" em vez de "Venda" quando é pedido somado.
- **Desfazer soma** (gestor, antes da postagem principal; no (i) das peças adicionais e no menu ⋯ "Desfazer soma de ARV-x"): peças voltam com a ordem original (`ordem_origem`), o pedido volta ao status de antes (`somada_status_anterior`, e a etapa do desvio em `somada_etapa_desvio`), cada um na etapa da peça mais atrasada; nota/frete do principal saem de novo. **Soma de venda do WhatsApp (`somar_venda`) não se desfaz** (`somada_status_anterior` nula).
- Sinal `arvenne.somar_pedido` (só dentro das duas funções) libera, em `tg_pedidos_antes`, entrar/sair de `somada` e, em `tg_trabalho_reaberto`/`tg_retrato_somada_imutavel`, a volta das peças e o apagar do retrato.
- Shopify: `importar_pedido_shopify` não cancela nem muda o status de pedido somado (só avisa o principal com `shopify_alerta`, uma vez por texto); preço pago e reembolso por linha acham as peças que foram para o principal (`venda_origem_id`). Postagem do principal lembra de marcar o pedido da Shopify somado como enviado lá, com o mesmo rastreio.
- Testes: `tests/banco/somar-pedido.test.mjs`, caso novo em `tests/banco/conservacao.test.mjs` (pedido da Shopify com frete e desconto somado, em qualquer sequência), `tests/e2e/somar-pedido.spec.mjs`.

## Valores da nota passo a passo (30/11/2026) — **aplicada em 30/11 com o "sim" do Gustavo** (`20261130100000_valores_nota.sql`)

- Etapa Nota fiscal: os valores viraram um caminho numerado: **Pedido pago** (peças a preço cheio, desconto, frete, pago) → **Saíram depois** (cada peça com o motivo: Reembolso, Trocada, Desistiu, Retirada) → **Entraram** (peça que entrou e saiu de novo leva "Saiu depois") → **Vendas somadas** → **Vai na nota**: os 4 campos do Bling na ordem da tela "Cálculo do imposto" (Total Produtos, Valor do Frete, Desconto, Total da Nota), cada um com Copiar (só números e vírgula) e a conta "Produtos + Frete − Desconto = Total" embaixo. Sem mudança depois do pagamento, só o bloco do Bling. "A devolver / Falta receber" quando o acerto está aberto.
- **Aviso amarelo** "os valores não batem" quando as peças do pacote (com desconto) + frete ≠ total cobrado, ou quando uma peça que saiu numa troca concluída continua no pacote (mostra a peça). Origem: ARV-1308 (o ANF81-16 trocado por 3 anéis voltou ao pedido e a troca continuou valendo; corrigido à mão em 30/11 com o "sim" do Gustavo: troca cancelada, os 3 anéis retirados, reembolso R$ 180,55). ARV-1319 (já na Postagem) também acusa R$ 26,84 de diferença: conferir.
- Conta toda na função `valores_nota(p_pedido)` (jsonb, security invoker, GRANT só authenticated/service_role; ~25 ms no PGlite com pedido real). Desconto da nota = Produtos + Frete − Total. Caminho fecha: original − saiu + entrou = peças do pedido. Sem a migration a tela mostra a lista antiga.
- Testes: `tests/banco/valores-nota.test.mjs`. Simulador: `valores_nota` liberada como leitura em `scripts/simulacao/rede.mjs`.

## Pedido de venda da LR direto no Bling (26/11/2026) — **aplicada e função `bling` publicada em 26/11 com o "sim" do Gustavo** (`20261129090000_bling.sql`)

- O passo 2 da etapa Nota fiscal ("Pedido de venda LR") ganhou o botão **Gerar no Bling** (abre uma janela com as peças do pedido: código, quantidade e preço editáveis, tirar/incluir linha, colar lista). E existe a página **PDV LR** (`/pdv-lr`, só gestor, menu "PDV LR"): mesmo montador, vazio, para qualquer pedido manual, mais a conexão com o Bling, os últimos pedidos gerados e os códigos lembrados. O fluxo manual (copiar SKUs, digitar o nº) continua igual.
- Fluxo: **Conferir no Bling** (`preparar`: aplica o código lembrado SKU do app → código no Bling, busca os produtos numa chamada só, devolve nome, preço do cadastro e o **total**; a tela não soma) → **Gerar pedido no Bling** (confirmação com cliente, peças e total). Qualquer edição pede conferir de novo. Código não achado fica em destaque; código trocado oferece "Lembrar para as próximas". Pedido que já tem um gerado só repete confirmando. Com pedido, o nº do Bling vai para `pedido_fornecedor_numero` e marca `pedido_fornecedor_em` com o **login da pessoa** (vale a RLS, o histórico e o avanço automático da etapa); quem pode: quem vê o pedido (a RLS responde); sem pedido (aba), só o gestor.
- Segurança: `BLING_CLIENT_ID` e `BLING_CLIENT_SECRET` só como segredos do Supabase (nunca em arquivo). Os tokens do Bling ficam em `bling_conexao` (linha única, RLS sem política e **sem GRANT** a anon/authenticated: só a função Edge, com `service_role`, lê). O app só vê `bling_situacao()` (conectado, cliente escolhido, sem token). O token renova sozinho com menos de 5 min (o refresh do Bling vale uma vez só; quem perde a corrida usa o par da vencedora); refresh vencido desliga a conexão e a tela pede "Conectar ao Bling" de novo.
- Tabelas: `bling_codigos` (leitura authenticated; gravação só pela Edge), `bling_pedidos` (registro do que foi gerado; leitura `sou_gestor() ou membro_ve_pedido()`; sem DELETE). Nada em caminho quente (a esteira e as listas não tocam nelas).
- Referência da API (conferida na OpenAPI oficial em 26/11/2026): authorize em `https://www.bling.com.br/Api/v3/oauth/authorize`; token em `POST https://api.bling.com.br/Api/v3/oauth/token` com Basic id:segredo e corpo form (o `redirect_uri` não é exigido; vale o do cadastro; o code vale 30 s); `GET /produtos` com `codigos[]`; `GET /contatos` com `pesquisa`; `POST /pedidos/vendas` devolve só `data.id`, o nº vem de `GET /pedidos/vendas/{id}`. **Presumido (sem conta para testar):** `parcelas` (a documentação marca como obrigatório, mas pede o id da forma de pagamento) **não é enviado**; `filtroSaldoEstoque` não é enviado (a documentação mostra `default 1`; se produto com saldo zero não aparecer, é isso). Tudo isolado em `supabase/functions/_shared/bling.ts`.
- **Passos do Gustavo:** (1) no app do Bling, trocar o **Link de redirecionamento** para `https://arvenne-separacao.gmroocha.workers.dev/pdv-lr`; (2) no Supabase > Edge Functions > Secrets, criar `BLING_CLIENT_ID` e `BLING_CLIENT_SECRET`; (3) com o "sim": `db push` da migration e deploy da função `bling`; (4) na aba PDV LR, **Conectar ao Bling** (logado na conta da LR) e escolher o contato da Arvenne; (5) primeiro teste real: gerar um pedido pequeno e conferir no Bling (se o Bling recusar por causa de `parcelas`, a mensagem aparece traduzida na tela).
- Sem a migration o botão some e a página mostra "Atualize o banco para usar esta função".
- Testes: `tests/unidade/bling-shared.test.ts` e `bling-edge.test.mjs` (Bling e Supabase de mentira: permissões, token, fluxo), `bling-lista.test.ts` (`lerLista`), `tests/banco/bling.test.mjs`, `tests/e2e/bling.spec.mjs` (a função `bling` é respondida de mentira por `scripts/simulacao/bling.mjs`, ligada em `scripts/simulacao/banco.mjs`; nenhuma chamada real).

## Peças da Live (25/11/2026) — **aplicada em 26/11 com o "sim" do Gustavo** (`20261128090000_pecas_live.sql`)

- Catálogo novo igual ao Clube: `pecas_clube` e `clube_modelos` ganham `catalogo` ('clube' padrão ou 'live') e `live_em` (uma data por peça; check live = tem data). Variantes herdam do pai. A peça da live entra no pedido como origem `clube` com `peca_clube_id`: pedido, trocas e dinheiro não mudam.
- `salvar_modelo_clube` aceita `catalogo`/`live_em` (sem eles, igual a antes). Função nova `lives()` (datas com peças ativas e contagem), GRANT só authenticated e service_role.
- Tela: página `/live` para TODOS (gestor e funcionárias; menu "Live"): seletor de data, busca, desativadas, Nova peça, Adicionar em massa, etiquetas por peça (barra fixa) e "Imprimir todas desta live". Aba "Live" na busca de peças da venda. Cartões do Clube extraídos para `src/components/clube/CartoesClube.tsx`.
- Sem a migration: o Clube funciona como hoje e a Live fica vazia com o aviso "Atualize o banco para usar esta função".
- Testes: `tests/banco/pecas-live.test.mjs`, `tests/e2e/pecas-live.spec.mjs`.

## Desempenho V115: banco mais leve (19/11/2026) — **aplicada em 19/11 com o "sim" do Gustavo** (`20261126150000_desempenho.sql`). No banco real, como gestor: acerto 20→6 ms; troca_painel ~125 ms (resumo 41 ms, carrinho 19 ms, valores 16 ms por peça: próximo alvo se voltar a pesar)

- Motivo: no plano gratuito (Nano, CPU compartilhada, 0,5 GB) 6 aparelhos esgotaram o limite de 8 s em 278 consultas. O front já foi corrigido (5 min de
  releitura, reconexão espalhada); aqui está a parte do banco. **Nenhum comportamento muda:** mesmas respostas, menos conta.
- O que pesava: (1) a RLS da Fase 2 chamava `pode_ver_pedido()` por LINHA em todas as tabelas filhas; (2) `v_cobertura_troca_peca` e `v_item_liquido` tinham
  janelas (`sum() over`), então qualquer consulta por pedido (`troca_painel`, `v_pedidos`, `v_pedido_acerto`, `v_pedido_alteracoes`, `v_troca_resumo`,
  `troca_publica`) recalculava as peças de TODOS os pedidos, conferindo a RLS de cada uma; (3) `prazo_envio` e `horas_uteis` faziam uma consulta por dia, por linha das listas.
- O que mudou: políticas `(select sou_gestor()) or membro_ve_pedido(pedido_id, (select membro_atual()))` (e `membro_ve_troca`, `membro_ve_peca_troca` para peça, opção e escolha; são security definer e só respondem pela PRÓPRIA pessoa logada: com o id de outra devolvem false);
  rateio da cobertura por peça (`item_coberto`, sem janela); `v_troca_base`, `v_item_pago`, `v_troca_alvo` (views novas) no lugar de CTEs usados duas vezes;
  `v_troca_resumo` com lateral; `prazo_envio`/`horas_uteis` com uma leitura de feriados; `contagens_pedidos` com a comparação barata na frente;
  `pecas_repetidas` com o prazo por pedido; índices `trocas_pedido_recente`, `pedido_eventos_item_tipo`, `pedido_itens_pendentes`; `metas_etapa` com `(select sou_gestor())`.
- Ganhos medidos (banco de teste com 300 pedidos, ~2 mil peças, 150 trocas; tempo da consulta inteira, mínimo de 9 rodadas, gestor / funcionária):
  `troca_painel` 44 → 4 ms / 530 → 5 ms; `v_troca_resumo` 44 → 15 ms / 330 → 12 ms; `v_pedido_alteracoes` 28 → 9 ms / 314 → 7 ms; `v_pedido_acerto` 40 → 28 ms / 248 → 41 ms;
  `v_pedidos` por id 15 → 9 ms / 23 → 10 ms; `contagens_pedidos` 6,2 → 3,6 ms; `contagem_repetidas` (selo) 31 → 1,5 ms (funcionária); `v_pecas_em_varios_pedidos` 47 → 5,5 ms;
  lista da Expedição 49 → 47 ms / 23 → 12 ms; `troca_publica` (cliente, anon) 254 → 14 ms. Os tempos reais no Nano são bem maiores; o que vale é a proporção.
- Não mudou (e por quê): `alterar_item` e `marcar_pecas` custam 2 a 5 ms no teste, com ou sem a migration; o que pesa no Nano é a fila (CPU, travas do mesmo pedido, `realtime.send` por comando,
  que também alimenta a leitura do WAL pelo Realtime, o maior consumidor de tempo do banco). Reduzir os avisos do Realtime muda comportamento, então ficou para decisão do Gustavo.
- Testes: `tests/banco/desempenho-v115.test.mjs` (políticas, plano sem janela, limites de tempo folgados e **comparação com o banco anterior**, resposta por resposta, como gestor e funcionária) com o volume de `tests/banco/volume.mjs`.
  Falha antes da migration e passa depois. Regra nova no CLAUDE.md: função em política sempre em `(select fn())` e medir consulta nova (banco Nano).

## Fase 4: Indicadores (19/11/2026) — **aplicada em 19/11 com o "sim" do Gustavo** (`20261126140000_indicadores.sql`)

- Página `/indicadores`, só gestor (`SoGestor`, item "Indicadores" no menu). Segue o livro *Gestão de Alta Performance*: resultado e não atividade,
  quantidade ao lado de qualidade, o que antecipa problema (fila e pedido mais antigo), gargalo, defeito pego na etapa mais barata, no máximo 6 números
  no topo. Seletor Hoje / 7 dias / Mês (fuso São Paulo; Mês = mês corrente). Tudo vem do banco; a tela só exibe (sem cor fora de estados: verde,
  amarelo e vermelho só na fila, pelo termômetro).
- Funções `security definer` que começam por `exigir_gestor()` (GRANT só a `authenticated`, anon nada): `indicadores_resumo(de, ate)` (jsonb: % no
  prazo de 48 h úteis, pedidos e peças enviados, erros a cada 100 peças, problemas na cliente, % de erros pegos antes da cliente, tempo médio por etapa
  e gargalo), `indicadores_fila()` (por etapa: total, cores do termômetro, pedido mais antigo), `indicadores_pessoas(de, ate)` e `pontuacao_mes(mes)` (a coluna de ocorrências por pessoa é `erros_pegos_bipagem`, mostrada como "Erros pegos na bipagem (como quem separou)").
  `indicadores_passagens` é interna (plpgsql com `exigir_gestor()`, sem GRANT a ninguém, nem service_role). Definições: **enviado** = `postado_em` no período; **no prazo** = `postado_em <=
  prazo_envio(pago_em)`; **peças separadas** = peças dos pedidos que saíram da Separação no período; **erro** = `erro_bipagem` + `falta_indevida`
  não anuladas; **gargalo** = etapa mais acima da meta, ou seja, a maior razão entre o tempo médio (horas úteis) e a meta da etapa, nas passagens concluídas no período (a tela diz o critério). A fila inclui "Aguardando cliente" (sem termômetro, como a Fila) e as proporções das barras (fila, tempo por etapa, ranking) já vêm prontas do banco, assim como `erros_contados` e `sem_movimento`.
- **Quem fez** = a regra da Fase 3 (autor gravado na peça; senão responsável da etapa; senão quem saiu da etapa, pelo e-mail), em lote, sem chamada por
  pedido. A tela avisa: "Enquanto as colaboradoras não têm login, quem fez = responsável da etapa."
- **Pontuação do mês (0 a 100), só das funcionárias** (o gestor fica fora do ranking, do bônus e da média do time; ele ainda aparece em "Por colaboradora"), fórmula numa função só, `pontuacao_componentes`
  (ajustar pesos e penalidade lá). Base: **peças únicas** em que a pessoa trabalhou no mês (cada linha de `pedido_itens` conta uma vez, mesmo que ela
  tenha mexido em várias etapas do pedido). 50% qualidade (100 menos 10 pontos por ocorrência a cada 100 peças, piso 0), 30% produção (volume de
  peças únicas sobre a média do time, máx. 100; **não usa horas**, porque elas incluem a espera na etapa), 20% prazo (% das passagens dentro da meta
  de `metas_etapa`). Componente sem dado (sem peças, sem etapa com meta) fica de fora e os pesos dos outros se redistribuem na mesma proporção.
  Bônus: 85 ou mais e zero problema na cliente.
- **Limite de "quem fez":** quando cai no responsável da etapa, vale o responsável ATUAL do pedido; se ele for trocado depois, a passagem antiga passa
  para o novo (só a Fase 3 grava o autor por peça, e só dos passos novos). Etapa pulada à mão conta para o responsável.
- Limites: sem gráficos de biblioteca (o `chart` do shadcn pede `recharts`, não instalado): só barras
  simples em CSS. Antes do `db push` a tela mostra "Atualize o banco para ver esta tela".
- Testes: `tests/banco/indicadores.test.mjs` (contas à mão, funcionária e anon recusados), `tests/e2e/indicadores.spec.mjs`; o simulador
  (`scripts/simulacao/rede.mjs`) passou a aceitar as 4 funções como leitura.

## Fase 3: quem fez cada peça e ocorrências (19/11/2026) — **aplicada em 19/11 com o "sim" do Gustavo** (migration `20261126130000_fase3_ocorrencias.sql`)

- **Regra de "quem fez" (decisão do Gustavo):** quem fez o passo = o **responsável da etapa no pedido** (`pedidos.responsaveis ->> etapa`); sem
  responsável, quem clicou (`membro_atual()`). Está numa função só, `autor_da_etapa(pedido, etapa)`. As colaboradoras ainda não têm login, então
  quase tudo sai no nome do Gustavo/da responsável designada; **as métricas de hoje serão zeradas depois** (`scripts/zerar-testes.sql` agora também
  esvazia `ocorrencias`). Com todas logadas, a funcionária só vê o pedido em que é responsável e os dois valores coincidem.
- `pedido_itens` ganhou `separado_por`, `conferido_por`, `bipado_por`, `falta_por` (só o **último** autor, nada clique a clique). `marcar_pecas`
  (lote) grava no mesmo update e limpa ao desfazer; `alterar_item` e `marcar_falta` preenchem `falta_por`. O gatilho mínimo `itens_limpa_por`
  limpa o autor sempre que o passo some (mover etapa, reiniciar, falta na linha inteira).
- Tabela `ocorrencias` (tipos `erro_bipagem`, `falta_indevida`, `problema_entrega`, CHECK dos motivos por tipo; "outro" exige texto). RLS: lê quem vê o
  pedido; gravar só pelas funções; sem DELETE; anon nada. View `v_ocorrencias` (security_invoker, com nomes). Funções: `registrar_erro_bipagem`
  (peça volta a pendente, zera conferência/bipagem/autores e o pedido volta sozinho para a Separação; só com o pedido em separação/conferência/bipagem),
  `registrar_problema_entrega` (só pedido `enviado`; etapa sugerida pelo motivo, editável), `responsavel_sugerido`, `anular_ocorrencia` (só gestor),
  `etapa_da_ocorrencia`, `quem_fez_etapas(pedido)` (pessoa e data de cada etapa, mesma regra de `responsavel_sugerido`; a tela só exibe).
  **Falta indevida** sai de dentro de `alterar_item` (vale também para `encontrar_peca`): peça em falta/defeito achada por **outra pessoa que
  não quem marcou a falta** (quem encontrou = quem clicou, `membro_atual()`) gera a ocorrência em nome de quem marcou, sem gatilho novo. Atenção:
  enquanto o Gustavo clicar tudo, uma falta marcada em nome de uma responsável e achada por ele gera ocorrência (a métrica será zerada depois).
  `autor_da_etapa` e `registrar_falta_indevida` conferem `exigir_pedido`. `v_ocorrencias` não expõe `registrado_por` bruto (só o nome) e traz
  `ativas_no_pedido`; a tela não conta nada.
- Cópias das funções vigentes: `marcar_pecas` (20261126100000), `alterar_item` e `marcar_falta` (20261125153000, V114 mantido).
- **Tela:** menu "⋯" da peça na Bipagem ganhou "Erro na peça" (Dialog com motivos, texto para "Outro", "Separada por" sugerido e editável,
  botão Continuar). Concluídos: tocar na linha (ou "Ver detalhes" no menu) abre um Sheet (de baixo no celular, lateral no PC) com peças, "Quem fez",
  ocorrências (Anular para gestor) e "Registrar problema na entrega". Página do pedido mostra um cartão discreto "Ocorrências" se houver. Novo
  componente `src/components/ui/radio-group.tsx`. Sem dinheiro em nenhuma dessas telas.
- Antes do `db push` o app tolera o banco antigo (listas de ocorrências vazias; o Sheet lê as peças sem as colunas novas), mas "Erro na peça" e
  "Registrar problema" recusam com "Atualize o banco para usar esta função".
- Testes: `tests/banco/ocorrencias.test.mjs`, `tests/e2e/fase3-ocorrencias.spec.mjs`; `zerar.test.mjs` e o `rede.mjs` do simulador (leitura de
  `v_ocorrencias`, `v_tempo_etapas` e `responsavel_sugerido`) atualizados.

## Termômetro: ajustes, 19/11/2026 — **aplicada em 19/11 com o "sim" do Gustavo**

Falta o "sim" do Gustavo para `db push` (rotina: `--dry-run` e depois `--yes`). O app novo já tolera o banco antigo: a Fila nunca mostra
cor (guarda `termometroDaEtapa` em `src/lib/termometro.ts`), e "Avisar cliente" só ganha cor depois da migration.

- Pedido do Gustavo: (1) a **Fila** não tem termômetro (sem contorno e sem pontinho; o texto "Na fila há X" fica); o termômetro começa na
  Separação. (2) O **contorno** do cartão só aparece em amarelo e vermelho; verde = cartão normal, só o pontinho verde ao lado do tempo.
  (3) **"Avisar cliente"** passa a ter termômetro, com meta própria (padrão 2 h úteis, editável); "Aguardando cliente" continua sem.
  (4) Atalho **"Metas"** (ícone de termômetro) na Expedição, ao lado do filtro por pessoa, leva a `/time#metas`.
- Migration `20261126110000_termometro_ajustes.sql`: CHECK de `metas_etapa.etapa` ganha `avisar_cliente` (constraint recriada com nome
  explícito), meta de 2 h para ela, `termometro_etapa` devolve nulo para `novo` e usa a própria meta de `avisar_cliente`, e
  `v_pedidos_operacao` (cópia de `20261125160000_cliente_decidiu.sql`, mesmas colunas) calcula `horas_na_etapa` também em `avisar_cliente`.
- Tela: `tracoDoTermometro` só em amarelo/vermelho; `TempoNaEtapa` sem ponto quando não há termômetro; Time lista "Avisar cliente" logo
  depois de "Separação" e tem `id="metas"` (rola até lá com `#metas`) e um botão "Metas de tempo" no topo. O atalho da Expedição só
  aparece para gestor (`useSouGestor`, Fase 2), como o próprio Time.
- Testes: `tests/banco/termometro.test.mjs`, `tests/unidade/termometro.test.ts`, `tests/e2e/termometro.spec.mjs`, `embalagem-frete.spec.mjs` (metas).
- A Fase 2 (já aplicada) não mexeu em `v_pedidos_operacao` nem em `termometro_etapa`; a migration parte da versão de `20261125160000`.
## Reabrir pedido concluído (19/11/2026) — **aplicada em 19/11 com o "sim" do Gustavo**

- Pedido do Gustavo: "Em um pedido concluído tem que ter como mudar ele de etapa... Pode acontecer de marcar como concluído sem querer."
- Só o **gestor** reabre. Menu "Mover para outra etapa" no "⋯" da tela do pedido concluído e no menu de cada linha de Concluídos
  (abas A caminho e Entregues): lista só as etapas anteriores da origem do pedido (Shopify sem "Enviar rastreio") e o diálogo avisa
  "O que foi feito desta etapa em diante será desfeito (...)". Depois de mover, o pedido sai de Concluídos e aparece na Expedição.
- Migration `20261126120000_reabrir_concluido.sql`: `mover_etapa` aceita sair de `enviado` só para trás e só para gestor ("Só gestor
  pode reabrir um pedido concluído."); zera o trabalho do destino em diante como em qualquer volta e também `entregue_em`; grava o
  evento `reiniciado` ("reaberto: voltou para X") além do `status`. Cópias de `regras_etapas`, `tg_pedidos_antes` e
  `tg_trabalho_reaberto` aceitam a saída de `enviado` **só** enquanto `mover_etapa` liga `arvenne.reabrir`; gravar `status` ou peça
  direto num concluído continua recusado.
- **Decisão:** `rastreio` e `rastreio_url` (e `nf_numero`, `nf_chave`, número do fornecedor) **ficam** ao reabrir, para a Postagem
  mostrar o link já preenchido e a equipe só conferir ou trocar. Dinheiro não é tocado. Não volta sozinho para Concluído: os carimbos
  do destino em diante saem e o avanço automático só dispara quando um carimbo passa de vazio para preenchido.
- Antes do `db push` a tela mostra o menu, mas o banco antigo recusa com "já está concluído" (mensagem em toast).
- Testes: `tests/banco/reabrir-concluido.test.mjs`, `tests/e2e/reabrir-concluido.spec.mjs`; `esteira.test.mjs` perdeu a linha que
  esperava a recusa antiga.

## Cliente decidiu (19/11/2026) — **aplicada em 19/11 com o "sim" do Gustavo** (2 pedidos já entraram na coluna)

- Pedido do Gustavo: ver na Expedição os pedidos em que a cliente já escolheu na página da troca, mesmo sem a equipe ter
  concluído. Nova coluna **"Cliente decidiu"** (verde), logo depois de "Aguardando cliente". **Não é status novo**: a máquina de
  estados segue com `avisar_cliente` e `aguardando_cliente`; a coluna é derivada.
- Regra (no banco): pedido em `avisar_cliente`/`aguardando_cliente` cuja troca ativa (`enviada` ou `respondida`) tem peça com
  `escolha_tipo` preenchido e `concluida_em` vazio. Esses pedidos saem das colunas Avisar/Aguardando. O cartão mostra "Decidiu X de Y"
  (X = peças escolhidas e não concluídas, Y = peças da troca ainda não concluídas). Quando a equipe conclui a troca o pedido sai sozinho.
- Migration `20261125160000_cliente_decidiu.sql`: função `decisao_troca(pedido, status)` (invoker; zeros fora de Avisar/Aguardando, sem
  tocar nas tabelas da troca) e `v_pedidos_operacao` com 3 colunas novas no fim (`troca_decididas`, `troca_pecas_abertas`, `cliente_decidiu`).
  `v_pedidos` NÃO ganhou as colunas (como `horas_na_etapa`/`termometro`, só existem na lista da esteira); `operacao-leve.test.mjs` as ignora
  na comparação das duas views.
- Tela: `Expedicao.tsx` (filtro `decidiu` por coluna; a coluna nova não aceita soltar cartão), `CardPedido.tsx`, ícone em `status.ts`.
  Antes do `db push` a tela não quebra, mas a coluna fica vazia e os pedidos continuam em Avisar/Aguardando.
- Testes: `tests/banco/cliente-decidiu.test.mjs`, `tests/e2e/expedicao-cliente-decidiu.spec.mjs`.

## Falta na Separação espera as outras peças (V114, 19/11/2026) — **aplicada em 19/11 com o "sim" do Gustavo**

- Pedido do Gustavo: marcar falta na primeira peça não manda mais o pedido para "Avisar cliente". Ele fica na Separação até
  todas as outras peças serem encontradas, marcadas em falta ou retiradas; aí vai sozinho para "Avisar cliente". Na
  Conferência e na Bipagem (todas as peças já achadas) a falta continua abrindo o aviso na hora.
- `sair_do_desvio` não tira o pedido do aviso com peça ainda em falta e não usa mais a antiga etapa Frete.
- Migration `20261125153000_falta_espera_separacao.sql`, teste `tests/banco/falta-espera-separacao.test.mjs` (V114).

## Fase 2: login por usuário, papéis e "cada uma vê os seus" (19/11/2026) — **aplicada e Edge `equipe-acesso` publicada em 19/11 com o "sim" do Gustavo** (conferido: o único login é gestor ativo e casa com o Time; falta definir o responsável padrão de cada etapa e criar os acessos)

Segunda de quatro fases. Falta o "sim" do Gustavo para `db push` e `supabase functions deploy equipe-acesso`. O código do app
já está preparado para o banco antigo (sem `membro_atual`, sem `usuario`, sem `responsavel_padrao`: a tela cai em "gestor" e
em lista vazia, sem quebrar), então publicar o app antes do `db push` é seguro; a funcionária só passa a ter menu e pedidos
restritos depois das migrations.

- **Login por usuário:** `src/lib/loginInterno.ts` (e a cópia `supabase/functions/_shared/usuario.ts`) monta o e-mail interno
  `usuario` + `@equipe.arvenne.invalid`; `Login.tsx` aceita "Usuário ou e-mail" (sem `@` vira o e-mail interno). Função Edge
  `supabase/functions/equipe-acesso` (só gestor): `criar`, `trocar_senha`, `bloquear`, `desbloquear`. Time: "Criar acesso" /
  "Trocar senha" por pessoa; Desativar/Reativar bloqueia/desbloqueia o login; Excluir bloqueia antes de apagar.
- **Migration `20261126090000_acesso_e_papeis.sql`:** `equipe.usuario` (único, formato) e `equipe.user_id` (único, sem FK para
  auth); `sou_sistema()`, `membro_atual()` (por `user_id`, senão por e-mail), `sou_gestor()` de volta (pessoa ativa com papel
  gestor; sem JWT de pessoa vale como sistema); políticas de `equipe` só do gestor; `excluir_membro` só gestor; gatilho do
  último gestor de volta; tabela `responsavel_padrao`.
- **Migration `20261126100000_visibilidade_pedidos.sql`:** `etapa_da_esteira()`, `pode_ver_pedido()`, `exigir_*()`; RLS de
  `pedidos` (gestor vê tudo; funcionária só `responsaveis ->> etapa atual = membro_atual()`; criar pedido só gestor; edição com
  WITH CHECK livre, porque o pedido pode mudar de etapa na própria edição) e das tabelas filhas (`pedido_itens`,
  `pedido_eventos`, `bipagens`, `creditos_cliente`, `movimentos_financeiros`, `trocas`, `troca_pecas`, `troca_opcoes`,
  `troca_escolhas`); `tg_pedidos_antes` preenche o responsável padrão; `preencher_responsaveis_padrao()`; funções definer com
  conferência no começo (`mover_etapa`, `marcar_pecas` [agora definer], `encontrar_peca`, `substituir_item`, `sair_do_desvio`,
  `marcar_devolvido`, `corrigir_frete_pedido`, crédito, troca, e gestor-only: `designar`, `excluir_pedido`, `somar_venda`).
  As demais funções (`marcar_falta`, `alterar_item`, `avancar_pecas`, `bipar`...) são invoker e obedecem à RLS.
- **Tela:** menu e rotas do gestor atrás de `SoGestor`/`useSouGestor`; funcionária vê só Expedição e `/pedidos/:id`, sem
  filtro por pessoa, sem Sincronizar e sem escolher responsável; Time ganha Papel, usuário, Criar acesso/Trocar senha e
  "Quem cuida de cada etapa" (+ "Aplicar aos pedidos de hoje"); "Comigo" usa `membro_atual`.
- **Testes:** `tests/banco/visibilidade.test.mjs`, `time.test.mjs` (V109 de volta), `tests/unidade/{loginInterno,equipe-acesso}`,
  `tests/e2e/{login-papeis,time-acesso}.spec.mjs`. O simulador aceita `papel: "gestor" | "funcionaria"` (sem `papel` o login é
  "livre", como service_role) e atende `/auth/v1/token` e a Edge `equipe-acesso` de mentira. `esteira-ponta-a-ponta` roda como gestor.
- **Antes de aplicar:** conferir (leitura) que o Gustavo está como `gestor` ativo e com o mesmo e-mail do login. Depois de aplicar,
  definir o responsável padrão de cada etapa no Time e tocar em "Aplicar aos pedidos de hoje"; criar o acesso de cada colaboradora.
  `rodada3-time.spec.mjs` (papéis suspensos) saiu; `time-acesso.spec.mjs` o substitui.

## Fase 1: Embalagem e frete juntas, chave da nota e termômetro de tempo (19/11/2026) — **aplicada em 19/11 com o "sim" do Gustavo**

Primeira de quatro fases (1 Rápidas, 2 Logins, 3 Erros, 4 Indicadores). As três migrations abaixo foram aplicadas no Supabase em
19/11/2026 com o "sim" do Gustavo; conferido: nenhum pedido ficou em `frete`, 7 metas gravadas, `authenticated` lê `termometro`.

- **Embalagem e frete (`20261125130000_embalagem_e_frete.sql`):** etapa única, status `embalagem`, nome "Embalagem e frete". Dois
  passos com botão próprio, "Embalado" e "Frete gerado", em qualquer ordem; o pedido só vai para a Postagem com `embalado_em` E
  `frete_gerado_em` (gatilho `tg_pedidos_antes`). `avancar_pecas` pula direto de embalagem a Postagem quando os dois já estavam
  feitos; `mover_etapa`, `regras_etapas`, `reavaliar_etapa`, `reiniciar_pedido` e `designar` perderam o `frete`. Os pedidos que
  estavam em `frete` voltam para `embalagem` (a embalagem já feita fica marcada, só falta o frete) e o responsável do Frete passa
  para a Embalagem e frete se esta estava vazia; `status_desde` e histórico não mudam. `frete` continua aceito no CHECK de status
  só por causa dos eventos antigos. `v_producao_pessoa` não mudou (a lista de etapas com `frete` conta o histórico antigo e o salto
  embalagem → Postagem). Teste: `tests/banco/embalagem-frete.test.mjs` (inclui a migração dos pedidos em Frete).
- **Chave de acesso da nota (`20261125140000_nf_chave.sql`):** `pedidos.nf_chave`, só 44 dígitos, opcional; `v_pedidos` e
  `v_pedidos_operacao` ganham a coluna no fim. Na Nota fiscal o campo aceita colar com espaços e pontos, mostra em grupos de 4 e
  avisa "Faltam/Sobram N números" (não grava com tamanho errado). No bloco Frete, linha "Chave da nota" com Copiar (só os números)
  e dentro do "Copiar tudo". Testes: `tests/unidade/chaveNota.test.ts`, `tests/banco/nf-chave.test.mjs`.
- **Tempo na etapa e termômetro (`20261125150000_metas_etapa.sql`):** tabela `metas_etapa` (horas úteis; padrões separação 2,
  conferência 1, bipagem 1, nota 2, embalagem e frete 2, postagem 4, enviar rastreio 2; todos leem, edita quem passa em
  `sou_gestor()`, sem DELETE). `v_pedidos_operacao` ganha `horas_na_etapa` e `termometro` (verde até a meta, amarelo até o
  dobro, vermelho acima; nulo fora da esteira e em Avisar/Aguardando cliente); a conta está em `termometro_etapa(status, horas)`.
  O cartão da Expedição mostra "Nesta etapa há X" em todas as etapas, com ponto e traço de 1,5 px na cor; a lista da Expedição
  relê a cada 60 s. Time ganhou "Metas de tempo por etapa". Teste: `tests/banco/termometro.test.mjs`.
- **Compatibilidade enquanto o banco não tem a migration:** a tela trata o status antigo `frete` como Embalagem e frete (passo e
  coluna da Expedição), então publicar o app antes do `db push` não deixa pedido sem painel. As cores do termômetro, a chave e as
  metas só aparecem depois da migration (a tela esconde as metas e ignora a cor se o banco ainda não tem as colunas).
- Falha que já existia antes desta fase: `acessibilidade.spec.mjs` (tema claro, tela `troca`, contraste 4,08 num Badge vermelho;
  falha também no HEAD anterior). Não mexida aqui.
- Telas testadas: `tests/e2e/embalagem-frete.spec.mjs` (chave, ordem livre, termômetro, metas); `esteira-ponta-a-ponta`, `fluxos`,
  `celular-largura`, `rodada3-pedido` e os de banco foram ajustados à etapa única.

## Troca fantasma e devolução na Conferência (18/11/2026)

- **Troca fantasma (V112):** concluir a troca com a janela aberta criava uma troca nova vazia, invisível, que travava o
  "Concluir etapa" ("Há uma troca em andamento"). Corrigido na tela e no banco (`garantir_troca` só aceita peça em falta);
  as fantasmas (W0023, W0014, ARV-1281, ARV-1280) são canceladas pela migration.
- **Acerto na hora certa (V113):** "A devolver"/acerto pendente só segura o pedido antes da **Embalagem** (como o avanço
  automático). O botão **Devolvido** fica no cartão "A devolver" do pedido, a partir da Nota fiscal.
- Migration `20261124120000_troca_fantasma.sql`, teste `tests/banco/troca-fantasma.test.mjs`. **Aplicada em 18/11 com o "sim" do
  Gustavo.**

## Troca para a cliente 40+, "Pago pela cliente" e mensagem sem link estruturada (18/11/2026)

- **Página da troca (`/t/...`):** opção do **mesmo modelo** sai sem código e sem preço quando o valor é igual: frase grande
  "Mesmo modelo, outro tamanho", foto maior, "Toque no tamanho que você quer:" e tamanhos em botões grandes. Valor só
  quando muda ("Custa R$ 20,00 a mais" / "Custa menos: sobram R$ 10,00 de crédito"). Mesmo modelo e mesmo valor vem
  primeiro. A peça que faltou mostra o tamanho ("Tamanho N°18") e o nome, sem código. Teste `troca-tamanhos.spec.mjs`;
  imagens de `visual.spec.mjs` atualizadas.
- **Dados do pedido:** "Pago após acertos" virou **"Pago pela cliente"**; quando peças saem depois do pagamento aparece
  **"A devolver à cliente"** (valor de `v_pedidos.a_devolver`) com o porquê. Caso real: W0023 (pagou R$ 905,98, total
  atual R$ 801,57, a devolver R$ 104,41). Teste `dados-devolver.spec.mjs`.
- **"Copiar mensagem" sem troca montada:** agora segue a estrutura da mensagem aprovada (saudação do time da expedição,
  peças em falta em lista e três saídas numeradas). Teste em `tests/unidade/trocaTexto.test.ts`.

## Romaneio em qualquer etapa (18/11/2026)

No "⋯" do pedido (logo abaixo de "Concluir pedido"): **Copiar link do romaneio** e **Enviar romaneio no WhatsApp** (abre o
WhatsApp da cliente com a mensagem pronta, `mensagemRomaneio` em `src/lib/agente.ts`). Vale na esteira, nos concluídos e
no arquivo; a página `/r/:token` já funcionava em qualquer etapa. Só interface. Teste `tests/e2e/romaneio-etapas.spec.mjs`.

## Reembolso ou crédito direto no "Avise a cliente" (18/11/2026)

Cada peça em falta ganhou o botão **"Reembolso ou crédito"** no próprio cartão (celular: linha de baixo; PC: ao lado de
Trocar), sem precisar montar nem enviar a troca. Por trás usa o caminho que já existia: `garantir_troca` (rascunho com todas
as faltas) e `troca_aprovar` com crédito; o destino (reembolsar ou guardar) é registrado na hora quando a troca toda fica
resolvida, senão vai para o "Acerto do pedido". Some quando a peça já tem escolha. Só interface, sem migration.
Testes em `tests/e2e/troca-reembolso.spec.mjs`.

## Pedido LR com check e peças com nota separadas; fotos da falta na frente (18/11/2026)

- **Pedido de venda LR** (etapa Nota fiscal): cada linha tem um check; copiar o código, a quantidade ou "Copiar SKUs" marca
  sozinho, tocar desmarca. Fica guardado no aparelho, por pedido (não vai para o banco). Peças **com nota** ficam num bloco
  separado (foto, código, variante, recado, copiar e check próprios) e **não entram** na lista nem no "Copiar SKUs".
  Teste `tests/e2e/nota-peca.spec.mjs`. Publicado (não depende do banco).
- **Cartão da Expedição:** as fotos das peças em falta vêm primeiro (útil no Avisar cliente). Migration
  `20261124110000_fotos_falta_primeiro.sql` (só muda a ordem das fotos em `v_pedidos_operacao`), teste
  `tests/banco/fotos-falta.test.mjs`. **Aplicada em 18/11 com o "sim" do Gustavo.**

## Papéis suspensos (18/11/2026) — **aplicado em 18/11 com o "sim" do Gustavo**

Pedido do Gustavo: por enquanto todos podem fazer tudo. `20261124100000_papeis_suspensos.sql` faz `sou_gestor()` valer para
qualquer login e tira o gatilho do "último gestor"; a tela do Time mostra Adicionar, Editar, Desativar e Excluir para todo
mundo, sem seletor nem selo de Papel. A coluna `equipe.papel` fica guardada para quando os papéis voltarem. Testes:
`tests/banco/time.test.mjs` (papéis suspensos) e `tests/e2e/rodada3-time.spec.mjs`. Aplicado e publicado.

## Peças repetidas em etapas avançadas (18/11/2026) — **aplicado em 18/11 com o "sim" do Gustavo**

Caixa **"Incluir pedidos em etapas avançadas"** em Peças repetidas: soma os pedidos que já passaram da separação
(Conferência até Enviar rastreio, mais Avisar/Aguardando cliente), contando peça pendente ou já encontrada; **concluídos,
cancelados, perdidos e somados nunca entram**; peça em falta ou removida não conta. Cada pedido mostra a etapa em que está.
A escolha fica guardada no aparelho. Migration `20261124090000_repetidas_avancadas.sql` (função `pecas_repetidas` ganha
`p_avancadas`, padrão desligado; a view do selo continua igual). **A tela de sempre funciona sem a migration; só a caixa
depende dela.** Testes: `tests/banco/repetidas.test.mjs` e a tela "opção inclui pedidos em etapas avançadas" em `fluxos.spec.mjs`.

## Rodada 3 (18/11/2026): página do pedido, troca, rastreio, permissões e Clube — **migration aplicada em 18/11 e app publicado**

16 pedidos do Gustavo ao usar o app. Tudo o que mexe no banco está em **uma migration só**,
`supabase/migrations/20261123090000_rodada3.sql`, escrita e testada em banco descartável, **sem dry-run nem aplicação remota**.
IDs V100–V111 em [`VISTORIA.md`](VISTORIA.md). **O app desta rodada depende da migration (função `encontrar_peca`, status
`enviar_rastreio`, `equipe.papel`, `clube_modelos`): só publicar (`git push`) depois de aplicar.** Os commits estão só locais.

- **Página do pedido:** seta do "Voltar" alinhada; nome, número, linha de etapas, busca e **responsável ao lado da busca** ficam
  presos no topo ao rolar (o menu "⋯" e o voltar rolam); aviso "A próxima etapa é de Fulana. Avise Fulana."; **Encontrada** no
  menu "Resolver" da peça em falta (tira a peça da troca aberta); quantidade pode ser **digitada**; o link de rastreio saiu do
  Frete e foi para a **Postagem**.
- **Vendas e troca:** venda marcada como paga **continua em Vendas** (aviso com "Abrir pedido"); copiar a mensagem/link da troca
  **não** muda mais o pedido, só "Cliente avisada" leva a "Aguardando cliente".
- **Enviar rastreio (WhatsApp):** nova etapa laranja entre Postagem e Concluído (coluna na Expedição, selo e aviso na barra
  lateral). Pedido da Shopify não tem a etapa. **Concluídos** ficou só com A caminho e Entregues, com cartão novo.
  Pedido do WhatsApp já concluído **sem** mensagem e sem entrega volta para Enviar rastreio quando a migration for aplicada.
- **Permissões (Time):** `gestor` e `funcionaria`. Só o gestor adiciona, edita, desativa, exclui e muda papel; a funcionária só
  vê a lista. O time não fica sem gestor. Dois gestores previstos: o Gustavo e mais uma pessoa (ele promove pela tela).
- **Clube:** produto "pai" com variantes (código sugerido BASE-SUFIXO, preço opcional), cartão agrupado no Clube e na busca da
  venda, edição do produto inteiro e **Adicionar em massa** (várias fotos, até 3 subindo juntas, uma linha por foto, salva tudo
  numa chamada só).
- **Testes:** `tests/banco/rodada3.test.mjs`, `clube-modelos.test.mjs`, `time.test.mjs` (V109), unidade (`quemAvisar`, `quantidade`,
  `clubeModelos`, etapas por origem) e telas `rodada3-pedido`, `rodada3-rastreio`, `rodada3-time`, `rodada3-clube`. O simulador
  agora manda o e-mail do login nas claims (como o PostgREST). Capturas em `capturas/` (claro e escuro, 390 e 1280).
- **Aplicado em 18/11 com o "sim" do Gustavo:** dry-run e `db push --yes` da `20261123090000_rodada3.sql`; o Gustavo
  entrou no Time como **Gustavo (gestor)**, ligado ao único login existente (Sabrina, Larissa, Ari, Mel e Levatti seguem
  funcionárias, ainda sem e-mail de login); nenhum pedido do WhatsApp estava concluído sem mensagem. Tipos regenerados,
  `baseAplicada = 20261123090000`; app publicado pelo `git push`.
- **Próxima ação (Gustavo):** promover a segunda pessoa a gestora em Time; criar os logins das funcionárias e pôr o e-mail
  de cada uma no Time; passar um pedido do WhatsApp de teste até Enviar rastreio.
- **Limites honestos:** o disparo no relógio (`pg_cron`) e o Storage real não são exercidos nos testes (o envio de fotos usa uma
  resposta fictícia); o ajuste dos pedidos antigos para Enviar rastreio foi testado em banco descartável, não nos dados reais.
  Se houver muitos pedidos antigos do WhatsApp sem mensagem registrada, todos aparecerão na coluna nova: conferir depois de aplicar.

## Rodada 2: celular de verdade, nota no LR, barra de etapa, fila, detalhe da peça, etiquetas e Shopify automática (17/11/2026)

Relato do Gustavo no celular: ao marcar "Achei" a faixa das peças feitas alargava a página (zoom para fora, arrastar para o
lado, janelas e menus fora do lugar); o mesmo em "Peças do pedido" da Nota fiscal; botão do LR cortado; Nota e Feedback
quebravam ao tocar no campo. IDs V90–V99 em [`VISTORIA.md`](VISTORIA.md).

- **Celular 100%:** o teste antigo não via o problema (projeto sem `isMobile`/`hasTouch`). Novo projeto Playwright
  **`celular-toque`** e teste `celular-largura.spec.mjs` (falhou antes: scrollWidth 747 > 390, culpado = linha da faixa das peças
  feitas, `grid` sem coluna definida; Nota fiscal 610; seta do LR cortada). Corrigido na origem (colunas `minmax(0,1fr)` e
  `min-w-0`), mais `overflow-x: clip` no conteúdo. Janelas com campo de texto (Nota, Feedback) viram janela presa no topo no
  celular (sem gaveta que o teclado cobre).
- **Pedido LR:** bloco "Peças com nota". **Arrastar a esteira** com o mouse. **Barra inferior** (‹ anterior, **Concluir etapa**
  com confirmação, próxima ›) e aviso "Etapa X concluída → agora Y" em todo avanço (também para quem está com outra tela aberta).
- **Fila × separando:** "Começar separação"; "Na fila há…" / "Separando há…" no pedido e nos cartões; as métricas já separavam.
- **Detalhe da peça:** tocar na foto mostra código, nome, variante, quantidade, **preço (só ali)**, nota e quantas faltam.
- **Etiquetas:** uma por código e variante (não por unidade) e "Imprimir etiqueta" no "⋯" da peça.
- **Shopify de hora em hora:** migration `20261122190000_shopify_automatica.sql` **aplicada em 18/11** com o "sim" do Gustavo
  (dry-run antes; `baseAplicada = 20261122190000`). Remoto conferido: `pg_net` instalado, job `shopify-sync` ativo em
  `0 * * * *`, função sem permissão para os papéis do app. **Falta:** o Gustavo gravar `cron_secret` no Vault pelo painel
  (`PASSO-A-PASSO.md`, Parte 5, passo 6); até lá cada hora só deixa um aviso no log, sem chamar nada.
- **Limite honesto:** o banco de teste (PGlite) não tem `pg_cron`, `pg_net` nem Vault (simulados); a chamada real à Edge e o
  disparo no relógio só se confirmam depois de aplicar e gravar o segredo.
- **Próxima ação:** revisar, aplicar a migration da Shopify (com o "sim"), regenerar tipos (`baseAplicada`), o Gustavo grava o
  segredo no Vault e confere uma hora cheia nos logs; ele passa um pedido de teste no celular de verdade.

## Esteira leve, peça a peça, Concluídos e teste de ponta a ponta (17/11/2026) — migration aplicada e app publicado em 17/11

Resposta ao incidente em que o Gustavo não conseguia levar um pedido do começo ao fim (erro de banco e pedido
voltando de etapa). O banco é pequeno; o peso era o trabalho por clique. Migration
**`20261122180000_esteira_leve.sql`** (**aplicada em 17/11** com o "aplica" do Gustavo, após dry-run; `baseAplicada = 20261122180000`; `20261122170000_operacao_leve.sql`,
que já estava aplicada, ficou como está; a view `v_pedidos_operacao` foi recriada na nova). Detalhes e IDs
V81–V89 em [`VISTORIA.md`](VISTORIA.md).

- **Nova esteira:** Separação (com **Imprimir todas as etiquetas** no topo) → Conferência (confira e cole a etiqueta)
  → Bipagem → Nota fiscal → Embalagem → Frete → Postagem → **Concluído**. A etapa Etiquetagem não existe mais
  (os 2 pedidos que estavam nela vão para a Bipagem; conferida vale como etiquetada).
- **Cada peça anda sozinha:** "Achei" leva a peça para a Conferência, "Conferida" para a Bipagem. O pedido fica na
  etapa da peça mais atrasada e **avança sozinho** quando todas terminam (também Nota+LR → Embalagem, Embalado →
  Frete, Frete gerado → Postagem, Postado → Concluído). A linha de etapas mostra quantas peças há em cada uma.
- **Gravação em lote** (`marcar_pecas`): o clique muda a tela na hora; as marcas vão juntas a cada ~400 ms, uma
  requisição em voo por pedido, valores absolutos (repetir é seguro), resposta direto para o cache, eco do
  Broadcast da própria aba ignorado. Nada de histórico clique a clique.
- **Mover de etapa / Concluir pedido:** menu do pedido e clique direito, com diálogo explicando o que será marcado
  como feito (para frente) ou zerado (para trás). O banco recusa com troca em andamento, acerto pendente ou falta.
- **Concluídos** (`/concluidos`): abas Enviar rastreio (WhatsApp), A caminho, Entregues; "Marcar entregue".
  O Arquivo fica com cancelados e perdidas (somadas continuam só dentro do pedido principal, como em V72).
- **Frete sem peso** (coluna `frete_peso_g` fica, sem uso); um botão por etapa; link de rastreio só no Frete.
  Pedido concluído à mão (sem passar pelo Frete) mostra o campo do link no próprio pedido concluído.
- **LR:** botão copiar por peça (código e quantidade). **Faltas:** cartão maior, foto maior, código, variante,
  quantidade, nota e "em falta há…", com as ações à vista. **Time:** "Excluir" de verdade (sai da lista e dos pedidos).
- **Métricas decididas (guardadas):** prazo/atraso, produção por pessoa (`v_producao_pessoa`: pedidos e peças por dia
  e etapa, quem concluiu), mudanças depois de pago (retirada, falta, quantidade, preço) e tempo por etapa do pedido
  (`v_tempo_etapas`). Não guardamos mais achei/conferida/bipada (eventos antigos apagados pela migration).
- **Celular:** nenhuma rolagem lateral a 390 px nas telas; campos com 16 px (sem zoom ao tocar). Aba aberta com
  versão antiga recarrega sozinha quando volta a aparecer, sem nada sendo salvo.
- **Testes:** `tests/e2e/esteira-ponta-a-ponta.spec.mjs` (principal: esteira inteira com cliques em rajada, dinheiro
  igual ao do pagamento em cada etapa, status nunca volta, nenhum aviso de erro, uma requisição em voo, sem rolagem
  lateral; variantes Shopify, tempo limite no meio, duas telas com Broadcast, Concluir pedido e voltar etapa),
  `tests/banco/esteira.test.mjs`, `tests/unidade/lotePecas.test.ts`, `time-celular.spec.mjs`.
  A conservação do dinheiro ganhou marcas em lote e `mover_etapa`.
- **Limite honesto:** o simulador atende uma requisição por vez. Mede correção e quantidade de requisições, não a
  capacidade do Supabase. A prova real é o Gustavo passar um pedido de teste no app publicado.
- **Próxima ação:** Gustavo passa um pedido de teste completo no app publicado (de Separação a Concluído);
  depois, leitura remota dos logs (só leitura) para confirmar que não há mais `57014`.

## Cliques rápidos e bipagem (17/11/2026) — banco aplicado, app preparado para publicação

Investigação do relato na bipagem do ARV-1287 e de “Achei”/“Conferida” em sequência: CLI conectado;
777 ocorrências de timeout nos logs coletados de hoje, com 4 em `bipar` e 565 em leituras da `v_pedidos`.
Detalhes, limites da evidência e plano de validação em
[`DIAGNOSTICO-PECAS-2026-11-17.md`](DIAGNOSTICO-PECAS-2026-11-17.md).

Correções V75–V78: reconciliação só depois da fila, proteção contra refoco trazendo peças antigas,
releituras agrupadas após 600 ms, retry único de timeout confirmado (nunca de resposta de bipagem
perdida), contagem de vendas abertas pela tabela e gatilho que evita reavaliar retorno a cada avanço.
Mudança de etapa não prossegue se o limite de espera acabar com peças ainda na fila.

Migration **`20261122160000_progresso_pecas_leve.sql` aplicada em 17/11**, após dry-run e autorização
“aplica” do Gustavo para banco e publicação. Consulta remota confirmou a otimização e as permissões
preservadas. Tipos regenerados; `baseAplicada = 20261122160000`. Publicação automática pelo push desta
entrega na main; conferir a versão servida após o build do Cloudflare. Nenhum pedido ou plano alterado.

**Validação concluída:** 174 testes de unidade, 232 de banco e 152 de tela passaram (558); tipos,
conferência de migrations locais, build e diff limpo. Nenhuma falha nova; permanece um aviso de lint
preexistente em `ErrorBoundary.tsx`.

**Banco zerado em 16/11/2026** (com o "sim" do Gustavo, `scripts/zerar-testes.sql`): 0 pedidos, peças, trocas,
eventos e movimentos; numeração do WhatsApp volta a W0001. Mantidos: catálogo (2051), Clube (2), feriados (195).
Próximo passo (Gustavo): Sincronizar com a Shopify; entra a partir da data gravada em `SHOPIFY_IMPORTAR_DESDE`.

## Pagamento imediato, Arquivo sem somadas e correção do frete (17/11/2026) — local, aguarda autorização

Retomada dos quatro pontos deixados pelo Claude. Migration **aplicada em 17/11 com o "sim" do Gustavo** (dry-run antes; `baseAplicada = 20261122150000`):
`20261122150000_venda_completa_frete.sql`. Nenhuma escrita remota, publicação ou alteração na W0006 nesta retomada.

- **Marcar como pago:** a janela abre sem aguardar a fila de gravações. Mostra “Recalculando…” e só libera
  a confirmação depois de salvar os dados pendentes e ler o total do banco. Falha na leitura bloqueia a
  confirmação e oferece “Tentar recalcular”; nunca usa o total antigo como reserva. A mudança da forma de
  pagamento não faz mais uma leitura redundante do total. Respostas antigas de outra forma não sobrescrevem
  a janela nem o resumo da venda.
- **Arquivo:** a consulta exclui `status = somada` antes de limitar/paginar, inclusive na busca. A venda
  continua guardada e visível no pedido principal e no romaneio público.
- **Dados obrigatórios:** WhatsApp exige nome, telefone com DDD, CPF/CNPJ, tipo de frete, quem paga e valor
  positivo quando a cliente paga pelo envio; endereço completo, exceto Retirada. A tela lista as faltas e
  destaca campos. SQL `faltas_para_pagar` valida a saída de venda para a esteira; Shopify e `somar_venda`
  permanecem fora. `src/lib/faltasPagar.ts` é conferido contra o SQL nos testes.
- **Editar frete:** pedidos pagos do WhatsApp na expedição ganham “Quem paga o frete” e “Frete que a cliente
  pagou”. RPC `corrigir_frete_pedido` ajusta `valor_pago` pela diferença e preserva saldo, devolução e acerto.
  Cliente/endereço/tipo/custo acompanham a correção na mesma transação; falha desfaz tudo. O histórico é
  gravado no banco. Custo da Frenet continua separado. Shopify, Arquivo, somadas, excluídas e pagamentos
  desconhecidos recusam a correção financeira. Repetir a mesma correção não duplica o pagamento.
- **Testes:** V71–V74 em `VISTORIA.md`; casos de banco para cadastro, permissões, saldo, Pix, descontos,
  somadas e rollback; conservação aleatória agora inclui correção do frete. Capturas fictícias por
  `npm run capturas -- --simulado`, sem login real.

**Verificação:** `npm test` passou com 166 testes de unidade, 231 de banco e 142 de tela (539), tipos e build.
Após reforçar o bloqueio de respostas antigas também no resumo, foram reconferidos os fluxos de venda,
pagamento e edição do frete, além de tipos, unidade e build. O teste com resultado antigo de Cartão chegando
depois do Pix passou em celular/PC. Capturas revisadas nos dois tamanhos; `git diff --check` limpo. Permanece
um aviso de lint preexistente em `ErrorBoundary.tsx` (`no-did-update-set-state`), sem avisos novos.

**Próxima ação:** com o “sim” do Gustavo, conferir `npx supabase db push --remote --dry-run`, aplicar somente
a migration nova com `--yes`, regenerar os tipos remotos/locais e então publicar por `git push`. A W0006 pode
ser corrigida pelo novo “Editar” após a publicação, com o frete efetivamente pago informado pelo Gustavo.

## Nova esteira com etapa Frete e Time Arvenne (17/11/2026) — migration aplicada em 17/11 com o "sim" do Gustavo

Migration `20261122140000_frete_e_time.sql` já aplicada; tipos remotos regenerados e `baseAplicada` atualizada
no commit `078946a`. A autorização pendente agora é a de venda completa e correção do frete, descrita acima.

- **Esteira nova:** Separação → Conferência → Etiquetagem → Bipagem → **Nota fiscal** → Embalagem → **Frete** →
  Postagem → Enviado (9 etapas). A etapa antes chamada "Nota e frete" (status `faturamento`) agora é só
  **Nota fiscal** (nota + pedido LR do fornecedor). A **Embalagem** não pede mais a etiqueta de envio (lista:
  caixa do tamanho certo, nota impressa dentro, caixa fechada).
- **Frete (status `frete`):** vem depois da Embalagem, porque o frete só pode ser gerado com a caixa fechada
  e pesada. Guarda o **peso da caixa em gramas** (`pedidos.frete_peso_g`, 1 a 30000); "Frete gerado" fica
  desabilitado sem peso, "Concluir frete" exige frete gerado. Regras no banco: embalagem/frete/postagem exigem
  nota e LR; frete exige embalado; postagem exige frete gerado. Reabrir trabalho volta uma etapa de cada vez
  (`reavaliar_etapa`); reiniciar o Frete limpa frete gerado e peso; reiniciar a Nota fiscal limpa só nota e LR.
  Shopify "despachado" só move para Enviado a partir do Frete já gerado ou da Postagem (antes disso, só alerta).
  Endereço: nada novo (continua o "Editar" do cartão Cliente e valores).
- **Time Arvenne:** página **Time** (`/time`): nome + e-mail opcional do login, desativar/reativar (nada é
  apagado; `equipe` sem DELETE). Em cada pedido, a linha "Etapa: [avatar] Nome" abaixo do número abre
  "Quem faz cada etapa" (8 etapas de trabalho); grava na hora pela função `designar` (evento `designado`).
  Na Expedição: avatar do responsável da etapa atual no cartão/linha e filtro por pessoa (Todos, Comigo, cada
  pessoa, Sem responsável; `?pessoa=` na URL, filtrado no navegador). `pedidos.responsaveis` (jsonb) e
  `frete_peso_g` saem pela `v_pedidos` (colunas no fim, nenhum join novo); o tempo real avisa `equipe`.
- **Migration `20261122140000_frete_e_time.sql`** (recria as funções da esteira a partir da última versão de
  cada uma, com `frete` entre `embalagem` e `pronto_envio`): `pedidos_status_check`, `etapa_antes_desvio`,
  `regras_etapas`, `reavaliar_etapa`, `tg_pedidos_antes`, `alterar_item`, `marcar_falta`, `substituir_item`,
  `somar_venda`, `listar_inconsistencias`, `tg_etapa_antes_desvio`, `sair_do_desvio`, `reiniciar_pedido`,
  `importar_pedido_shopify`, `tg_pedidos_depois` (peso no evento) e `v_pedidos`; mais `equipe`, `designar`,
  evento `designado`. Nenhum pedido está em embalagem/pronto_envio no banco hoje: nada a converter.
- **Testes:** `tests/banco/time.test.mjs` (novo), `etapas`, `maquina-estados`, `shopify`, `permissoes`,
  `tests/unidade/etapas.test.ts`, `tempoReal.test.ts`, e2e `fluxos` (etapa Frete com peso; time) e
  `editar-dados`.
- **Depois da migration aplicada:** cadastrar o time em **Time** com o mesmo e-mail do login de cada pessoa
  (`PASSO-A-PASSO.md`).

## Histórico só do essencial e "Editar" nos dados do pedido (17/11/2026)

- **Histórico:** venda em aberto/aguardando pagamento não registra eventos de peça (quantidade, preço, retirada);
  depois de marcada como paga, registra tudo. Etapas, status e pagamento sempre. "Peças trocadas e removidas"
  só conta quantidade reduzida depois de **marcar** como paga, na venda onde a mudança aconteceu (antes, ajustes
  da montagem de uma venda somada apareciam no pedido principal, como no ARV-1284/W0004). A migration
  `20261122130000_historico_essencial.sql` (aplicada em 17/11, "sim" do Gustavo; `baseAplicada = 20261122130000`) apagou esse ruído antigo (38 eventos: W0001 e W0004).
- **Editar dados do pedido:** botão "Editar" no cartão "Cliente e valores": cliente, endereço e frete (tipo e
  custo real). O que a cliente pagou não muda; com custo maior, aparece "Arvenne paga a diferença do frete"
  (`v_pedidos.frete_diferenca`) e a troca do frete vai para o histórico como nota.

## Continuar no Free: tempo real leve, contagem leve e cópia semanal (17/11/2026)

Decisão do Gustavo: ficar no plano Free (Nano). Para aliviar o banco:
- **Tempo real por Broadcast:** gatilhos por comando em `pedidos`, `pedido_itens`, `trocas`, `troca_pecas` e
  `troca_opcoes` mandam `{t: tabela, p: [pedidos]}` no canal privado `pedidos` (`realtime.send`); política
  `equipe_recebe_pedidos` em `realtime.messages` (só `authenticated`). As tabelas saíram da publicação
  `supabase_realtime` (fim do `postgres_changes`). App: `src/lib/tempoReal.ts`.
- **Selo de Repetidas:** função `contagem_repetidas()` (só conta, sem prazo de cada peça).
- Migration `20261122120000_tempo_real_leve.sql` **aplicada** em 17/11 (dry-run antes; "sim" do Gustavo); `baseAplicada = 20261122120000`. Testes: `tests/banco/tempo-real.test.mjs` (o banco de teste
  simula só a infraestrutura `realtime.send`/`realtime.messages`).
- **Cópia semanal:** `.github/workflows/backup.yml` (pg_dump do schema public, cifrado, 90 dias como artefato).
  Falta o Gustavo gravar `SUPABASE_DB_URL` e `BACKUP_SENHA` no GitHub (roteiro em `PASSO-A-PASSO.md`).

## Banco sobrecarregado em 17/11 (10:40–10:52) e alívio no app

Logs do Postgres (Management API, só leitura): 37 `57014` (tempo limite de 8 s) em leituras da `v_pedidos` e
58 `25P02` ("current transaction is aborted") logo depois, todos do PostgREST. Fora do pico as mesmas consultas
levam 5–60 ms. Maior consumo acumulado: Realtime `postgres_changes` (202 mil leituras do WAL, 1.481 s),
`v_pecas_em_varios_pedidos` (selo da barra, 1.883 chamadas × 208 ms), `alterar_item` e `troca_painel`. Projeto
**sem compute add-on (Nano)**. ARV-1280 não voltou de etapa: a Expedição mostrava a lista antiga porque a leitura
falhou. No app: aba escondida não recarrega pelo tempo real (recarrega ao voltar), espera 1,2 s para juntar
eventos, selo de Repetidas a cada 2 min, busca de "Somar a um pedido" só com as colunas usadas (~4× mais leve) e
"Pago" lê só os valores. Próximos passos sugeridos: subir para **Micro** (painel, ~US$ 10/mês) e trocar o tempo
real de `postgres_changes` por Broadcast.

## Venda mais rápida ao mudar quantidade e preço (17/11/2026, só app)

V70: o preço digitado não vai mais para o fim do valor antigo ("40" virava "5040"); cliques seguidos no "+" gravam
só a última quantidade; depois de gravar, só os valores (`v_pedidos`) voltam do banco, e o Total mostra um
indicador enquanto recalcula. O preço da linha já era só desta venda (não muda o catálogo nem o Clube).

## Busca de peça nas etapas e "Reembolso ou crédito" na troca (17/11/2026, só app)

- **Busca de peça:** campo "Buscar peça" em Separação, Conferência e Etiquetagem (e no cartão de falta): filtra
  cartões, peças feitas e removidas por código (com ou sem hífen), nome, variante ou nota, sem acento. Só esconde:
  progresso e "concluir etapa" continuam contando o pedido inteiro (`src/lib/buscaPeca.ts`, contexto em
  `PainelEtapa`).
- **Troca:** botão "Reembolso ou crédito" logo abaixo da peça na janela da troca (antes "Dar crédito" só no painel
  de opções, recolhido no celular). A confirmação já pergunta o destino: **Reembolsar** ou **Guardar para o próximo
  pedido**. Com a troca toda resolvida, o app registra o destino na hora (`registrar_credito`, valor do banco); com
  outras peças ainda abertas, o destino fica para o cartão "Acerto do pedido". Mesmo botão nas faltas (Problemas).

## Nota na peça (17/11/2026)

Menu "…" das peças (separação, conferência, etiquetagem, faltas) ganhou **Nota** ("Editar nota" quando já tem):
recado sobre a peça (ex.: "peça de montagem: temos, falta montar") que aparece no cartão em todas as etapas.
`pedido_itens.nota` + função `anotar_item` (vazio apaga; cada mudança fica em `pedido_eventos`). Migration
`20261122110000_nota_peca.sql` **aplicada** em 17/11 com o "sim" do Gustavo (dry-run antes); tipos regenerados,
`baseAplicada = 20261122110000`.

## Excluir e duplicar pedidos (17/11/2026)

- **Clique direito (ou toque longo)** no cartão em Vendas e no Arquivo: "Duplicar venda" (WhatsApp: nova venda em
  aberto com a mesma cliente, endereço, frete, desconto e peças vivas) e "Excluir venda/pedido".
- **Excluir não apaga** (decisão do Gustavo: "some de tudo"): marca `pedidos.excluido_em`; a RLS restritiva
  `nao_excluido` esconde de todas as telas, buscas e views, e `romaneio_publico` não abre mais o link. Pode: venda
  do WhatsApp não paga ou pedido do Arquivo (enviado, cancelado, perdida). Não pode: somada (vai junto com o
  principal), pedido na esteira, com troca, movimento financeiro ou crédito da cliente.
- **V69:** a separação não mostra mais em "Removidas" as peças tiradas durante a montagem da venda.
- Migration `20261122100000_excluir_duplicar.sql` (`excluir_pedido`, `duplicar_venda`) **aplicada** em 17/11 com o "sim"
  do Gustavo, após dry-run; tipos regenerados, `baseAplicada = 20261122100000`.

## CPF do cadastro da Shopify na venda (17/11/2026)

V68: a busca de cliente na venda passa a trazer o CPF/CNPJ do metacampo do cadastro da Shopify (antes só do último
pedido). Função Edge `shopify-clientes` **publicada** em 17/11 com o "sim" do Gustavo.

## Venda reorganizada, página da cliente com carrossel e Clube editável (16/11/2026)

- **Contorno:** 1,5 px (`--traco`) só nos contornos coloridos (verde, amarelo, vermelho); cinza volta ao 1 px do shadcn.
- **Venda:** situação no topo numa lista (Em aberto, Aguardando pagamento, Pago…, Perdida…, com ícones lucide), no lugar
  dos botões do resumo. Cliente no topo (nome e telefone à vista; documento, e-mail e endereço recolhidos com
  resumo), depois o cartão Peças com "Adicionar peça" e "Colar carrinho" em cima e as peças numa caixa com
  rolagem própria.
- **Clube:** "Editar" nos cartões do Clube (em Adicionar peça e na página Clube). Variante em linhas (17/11):
  "Adicionar variante" soma quantas quiser (tamanho, cor, outra); grava no formato do site, em maiúsculas e tamanho por
  último ("VERDE / N°20"). Só texto, sem mudança no banco.
- **Página da cliente (`/r/...`):** cabeçalho Arvenne fixo; peças em cartões com foto grande; tocar no cartão abre
  o carrossel (foto, código, variante, quantidade, valor unitário e total da peça; arrasta para o lado ou setas no
  PC); resumo preso no rodapé (total sempre, detalhes ao tocar ou no fim da página).
- **Foto ampliada:** abre no tamanho final com a miniatura na hora; não aparece mais o quadro vazio com o X.
- Migration `20261121130000_romaneio_total_peca.sql` (total de cada peça no romaneio, calculado no banco)
  **aplicada** em 17/11 com o "sim" do Gustavo; tipos regenerados, `baseAplicada = 20261121130000`.

## Feedback da peça, venda por origem e ajustes visuais (16/11/2026)

- **Feedback da peça:** menu "…" das peças (separação, conferência, etiquetagem, faltas) tem "Feedback": campo
  de texto sobre aquela peça (foto diferente, código que não bate). Aparece na página Feedbacks com foto e código.
- **Venda:** peças do carrinho colado ("Do carrinho da cliente") separadas das adicionadas à mão; variante ao lado
  do código; no PC, preço e quantidade à direita (linha mais baixa, foto alinhada). Mesma peça no carrinho e à mão
  fica em duas linhas, uma em cada grupo (valores iguais).
- **V66:** sem animação dos blocos ao marcar peça (engasgava). **V67:** seletor − 1 + com um traço só nas junções.
- Migrations `20261121110000_feedback_peca.sql` e `20261121120000_entrada_pecas_venda.sql` **aplicadas** (16/11, com o "sim"
  do Gustavo, após dry-run); tipos regenerados, `baseAplicada = 20261121120000`.

## Esteira sem "voltar" de etapa (16/11/2026, só app)

V60 a V63 em [`VISTORIA.md`](VISTORIA.md): confirmar a próxima etapa com peça ainda gravando não volta mais
para a etapa anterior; o diálogo da próxima etapa abre sempre que a etapa atual está toda feita (inclusive ao
abrir o pedido); toques rápidos em "Etiquetada"/"Conferida" não se perdem na animação. "Pedidos para separar"
com filtros e "Pronto" fixos. ARV-1273 está na Conferência com tudo conferido e etiquetado: ao abrir, o app
oferece "Ir para Etiquetagem".

Na mesma data: V64 (bipagem com toques rápidos conta na hora); "Concluir etapa" preso no rodapé da tela;
Peças repetidas com busca (peça, código, cliente), categoria pelo nome da peça, ordenação e caixa "destacar"
por pedido (marca as peças daquela cliente em todos os cartões, guardado neste aparelho); venda sem "Enviar à
cliente": "Copiar link", "Pago" e a situação "Em aberto / Aguardando pagamento". Testes de tela em paralelo
(4 ao mesmo tempo): `npm test` caiu de ~15 para ~8 min.

**Catálogo (16/11):** página `/catalogo` com as peças ativas copiadas da Shopify (`catalogo_site`, lidas uma vez
em blocos de 1000): busca, categoria pelo nome, ordem, seleção com quantidade de etiquetas e impressão numa fila
só (Zebra ou navegador). "Atualizar da Shopify" chama a `catalogo-sync` pelo app. Teste `tests/e2e/catalogo.spec.mjs`.
A barra "Concluir etapa" ganhou nome próprio na transição das peças (não pisca a cada toque).

**Lentidão do banco (análise só leitura, 16/11):** picos de 4 a 10 s em consultas que levam 50 a 250 ms em
média (inclusive um simples "mudar etapa"), e `troca_painel` com 0,5 s de média. O tempo limite do app é 8 s:
acima disso aparece "O banco demorou para responder". Sinais de máquina pequena e compartilhada; o tempo real
(Realtime) é a consulta mais chamada. Próximo passo sugerido: conferir o plano/compute no painel e, com o "sim"
do Gustavo, otimizar `troca_painel`/`garantir_troca`.

## Vistoria 2 — aplicada e publicada

Relatório e evidências em [`VISTORIA-2.md`](VISTORIA-2.md), com **18 correções V42–V59** e inventário efetivo. Esta seção é o estado atual; as seções seguintes preservam o histórico de novembro.

- Importação Shopify e carrinhos recusam composição incompleta, paginam todas as linhas e tratam limite de chamadas/tempo. Catálogo não avança marcador após falha parcial.
- Peça e etapa são gravadas juntas: queda de conexão após “Achei” não deixa o pedido na fila. Falta parcial preserva a etapa de origem do desvio. Menos uma requisição nas ações que mudam a etapa.
- Buscas CEP/CNPJ têm prazo e respostas antigas não sobrescrevem outra cliente. Listas e romaneio distinguem erro de rede de conteúdo inexistente, com nova tentativa.
- Acessibilidade: contraste claro, abas, progresso, listas e região principal do login corrigidos; Inter Tight, temas e ausência de valores nas etapas de peças preservados. Miniaturas Shopify limitadas a 600 px; ampliação continua em 1200 px.
- Cinco migrations `20261120100000` até `20261120140000` aplicadas após dry-run; quatro Edges publicadas (`shopify-sync`, `catalogo-sync`, `carrinho-ler`, `shopify-clientes`). Tipos regenerados; `baseAplicada = 20261120140000`.
- Banco remoto coincide com o local: 72 funções, 29 relações, 32 policies, 27 gatilhos e 59 migrations. **23 pedidos, 456 itens e 21 trocas preservados**, inclusive o conteúdo; os mesmos 12 avisos históricos do vigia continuam.
- Verificação final: **137 unidade, 180 banco, 64 e2e (381 testes)**, tipos e build verdes. Lint: **8 → 0 avisos**. Cinco FKs sem índice: **5 → 0**. Advisors mantêm avisos intencionais/limitações descritos no relatório, sem erros.

**Conferência publicada:** 36 situações de nove telas em celular/PC e dois temas sem erros de console/HTTP/JavaScript ou overflow; Lighthouse do login: **98 desempenho, 100 acessibilidade, 100 boas práticas**. O asset publicado foi comparado ao build local.

**No navegador:** recarregar a página para usar a versão nova; se uma aba antiga persistir, usar Ctrl+Shift+R. Não precisa limpar dados nem recriar pedidos.

**Pendência de painel já existente (V35):** proteção contra senhas vazadas e confirmação de cadastro público desativado dependem do Authentication; não foram alterados nesta autorização. Seis avisos da cadeia da CLI shadcn permanecem, sem atualização compatível segura (nenhum alto/crítico); não foi aplicado downgrade forçado.

Sem impressão física, sincronização Shopify real ou gravações de negócio durante a conferência publicada. Os contratos e fluxos foram executados com respostas fictícias e PostgreSQL descartável. INP de campo permanece sem amostragem; medidas de laboratório estão identificadas no relatório.

## Histórico anterior à Vistoria 2

## Troca, histórico e descontos (12/11/2026, APLICADO no Supabase)

**Aplicado com o "sim" do Gustavo:** migration `20261120090000_trocas_visiveis.sql`, Edge `shopify-sync`
(busca `discountApplications`), tipos regenerados (`baseAplicada` = `20261120090000`).
Conferido no banco (só leitura), ARV-1273: desvio lembra a Conferência (`etapa_antes_desvio`), desconto
25% = R$ 430,38 + "Arvenne cobriu" R$ 0,68 à parte, alterações BRI-ESP-1 → BRI-ASC-1 (cliente paga 0) e
GA1803-N removida.

- **V37:** falta na Conferência (ou depois) não joga mais o pedido para a Separação; a esteira mostra a etapa
  de origem com o selo do desvio. Ao resolver, `sair_do_desvio` volta para a origem (peça nova de troca → Separação).
- **V38:** rótulos da troca mostram "Arvenne cobre R$ X" / "Cliente paga R$ Y" (`coberto_previsto`,
  `cliente_paga_previsto`). "Cobrir tudo" grava `cobrir_ate = 99999999.99` (`COBRIR_TUDO`).
- **V39:** `troca_painel` lê a troca numa viagem só; a tela abre na hora com troca existente.

**Conferido no app real (12/11/2026, logado, Sincronizar clicado 2x):** 11 pedidos novos importados com o motivo
do desconto (BLACK 15%, 10% OFF PIX, FRETE GRÁTIS); troca abre em ~160 ms; abas sem pulo no PC e no celular;
ARV-1273 fica na Conferência com "Avisar cliente". Achados e corrigidos na conferência: V40b (gaveta do
celular) e V41 (valor exato das linhas com dois descontos; `shopify-sync` republicada). O vigia ainda acusa
composição em ARV-1273/1274/1276/1277: pedidos de teste antigos, mexidos antes do valor exato por linha
(somem com o reset); todos os pedidos importados agora fecham no centavo.

**Próxima ação (Gustavo):** conferir uma troca com "Cobrir tudo" e uma falta marcada na Conferência.

- **Dados do pedido:** desconto com percentual e motivo ("Desconto · 25% · cupom PIX25", vindo de `descontos`), linha "Arvenne cobriu na troca" e linhas "Peças trocadas (N)" / "Peças removidas (N)" que abrem o diálogo das alterações.
- **AlteracoesDialog** (`v_pedido_alteracoes`): cada alteração como "sai ↓ entra", valores do banco e quem/quando. Abre pelo selo "Peças trocadas" no cabeçalho, pelos dados do pedido e pelo texto "troca de X" da peça (focado nessa troca, sem valores nas etapas de peças).
- **Histórico** virou diálogo grande (`HistoricoDialog`): nota no topo, filtros, linha do tempo por dia. Rótulos em `src/lib/historico.ts`.
- **Traço médio** (`--traco`, 1,5 px) só nos contornos coloridos (verde, amarelo, vermelho); cinza volta ao padrão do shadcn (16/11). Barra de progresso h-1.5, ligações das etapas h-0.5.
- **Troca:** abas sem tranco (V40) e "Cobrir diferença" com "Tudo" | "Até R$ X". **Página da cliente concluída:** cartão com foto e código de cada lado e a diferença dentro dele; logo maior.

## Vistoria e proteções automáticas — referência atual

A vistoria está em [`VISTORIA.md`](VISTORIA.md): 36 problemas (13 altos, 21 médios, 2 baixos).
Após a continuação autorizada, a Fase 2 foi preparada e testada **localmente**; Fase 3 em andamento.
Os registros históricos abaixo não indicam o estado atual de aplicação: a Fase 1 confirmou as 27
migrations até `20261116090000` no Supabase. Não houve push, deploy nem escrita remota nesta etapa.

- `npm test` passa tudo: tipos, lint (oito avisos antigos), 82 de unidade, 146 de banco, 18 de tela e build.
- **35 dos 36 problemas da vistoria corrigidos e aplicados**, mais um furo achado pelo teste de conservação.
  Lista e commits em `VISTORIA.md`. Falta só configuração do painel (V35, abaixo).
- Teste de conservação do dinheiro (`tests/banco/conservacao.test.mjs`): sequências aleatórias de venda
  somada, troca, crédito, cobertura, Pix, retirada, falta, recebimento, estorno e devolução, em pedidos do
  WhatsApp e da Shopify; confere que nada fica negativo e que, acertado tudo, pago = total do pacote.
- Conferência pelo CLI em modo somente leitura agora lê a `v_pedidos` e roda o vigia
  (`select * from listar_inconsistencias()`), sem poder gravar.

**Aplicado em 12/11/2026 (com o "sim" do Gustavo):** migrations `20261117090000` até `20261119180000`;
Edges `shopify-sync` e `catalogo-sync`; vigia diário agendado (`arvenne-vistoria-diaria`, 06h UTC);
tipos regenerados (`baseAplicada` = `20261119180000`); commits no GitHub.
Conferido com dados reais (sem gravar): W0007 abre com venda somada, desconto Pix na nota e frete com o
valor do pacote inteiro (R$ 732,62).

**Publicado em 16/11/2026 (com o "sim" do Gustavo):** migrations `20261121090000_repetidas_selecao`
(Peças repetidas por seleção de pedidos, com prazo em cada pedido) e `20261121100000_creditos_cliente`
(crédito da troca com destino: reembolso pendente → Reembolsado, ou crédito guardado que aparece no próximo
pedido da mesma cliente até ser usado). Também: clique direito no cartão da venda, foto ampliada com moldura,
barra de avisos só na Expedição, mensagem da troca no texto aprovado (com asteriscos), botões Oferecer
alinhados, histórico na margem do título, sem "Reenviar", junção única nos botões agrupados.
Pendente: decidir "excluir venda de teste" (opção 1: só venda do WhatsApp não paga; opção 2: só "perdida").

**Reset feito em 16/11/2026 (com o "sim" do Gustavo):** `SHOPIFY_IMPORTAR_DESDE` = `2026-11-06` e
`scripts/zerar-testes.sql` (reescrito com TRUNCATE, testado em `tests/banco/zerar.test.mjs`) rodado no remoto:
0 pedidos, catálogo e feriados mantidos. A partir daqui os pedidos são reais.

Próxima ação (Gustavo, no painel do Supabase): Authentication → ligar a proteção contra senhas vazadas
(se o plano permitir) e confirmar que o cadastro público está desligado. Depois do reset, clicar em
"Atualizar catálogo" uma vez (cria o marcador novo do catálogo) e "Sincronizar".

## Onde as coisas estão

| O quê | Valor |
| --- | --- |
| Supabase | projeto **Arvenne Orders**, ref `fdcjpqnwkdzqipkikocl`, região East US, plano grátis |
| Loja Shopify | `brtarc-be.myshopify.com` (site arvennepratas.com.br) |
| App na Shopify | "Arvenne Separação", criado no Dev Dashboard e **instalado** na loja; escopos `read_orders`, `read_products`, `read_customers`; login por client credentials |
| Segredos das funções (só os nomes) | `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`, `SHOPIFY_IMPORTAR_DESDE` (feitos pelo Gustavo no painel) |
| Funções Edge publicadas | `shopify-sync`, `catalogo-sync`, `shopify-clientes` (`shopify-produtos` removida do código; nunca esteve publicada). Republicadas em 11/11/2026: `shopify-sync` v5, `catalogo-sync` v3, `shopify-clientes` v5 |
| Repositório | `gmroocha/arvenne-separacao`, branch `main`, tudo enviado |
| Cloudflare | **publicado** em https://arvenne-separacao.gmroocha.workers.dev (Workers com arquivos estáticos, `wrangler.jsonc`); cada push na `main` publica; `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` nas variáveis de Build. Conferido em 12/11/2026: login, expedição, pedido e página pública da troca no celular e no PC |

## Venda somada a um pedido (12/11/2026, migration APLICADA no Supabase)
- **12/11/2026, migration `20261116090000_total_pago_somada.sql` (aplicada):** `v_pedidos` ganhou `total_pago`
  (pagamento do pedido + das vendas somadas, somado no banco) e `somada_a_numero`. Detalhe do pedido e Nota
  e frete mostram "Total pago"; lista, Arquivo e Venda mostram o selo "Somada a ARV-1274".

- **Fluxo:** a cliente quer mais peças num pedido que ainda não saiu. Cria-se uma **venda** e toca em
  "Somar a um pedido" (busca por número ou cliente entre os pedidos da expedição). A venda copia cliente e
  endereço do pedido, fica sem frete (mesmo pacote) e mostra a faixa "Vai somar ao pedido X" com "Desfazer".
  Ao "Marcar como pago", o app chama a função `somar_venda`: a venda vira `somada` (Arquivo; abrir leva ao
  pedido principal), as peças vivas entram no principal como **adicionais** (com `preco_pago` já com o
  desconto da venda) e, se o principal já passou da Separação, volta para ela. O dinheiro do principal não
  muda; `v_pedidos` ganhou `valor_somado`, `valor_pago_somado`, `total_geral`, `partes`, `qtd_adicionais`.
- **Separação:** depois de "A encontrar" aparece um divisor "Peças adicionais (N)" com um botão (i) que
  mostra cada venda somada (número, quando foi paga, forma, valor, peças). Valores só ali. Conferência,
  Etiquetagem e Bipagem listam tudo junto.
- **Detalhe e Nota e frete:** pagamento em duas partes (pedido e venda) e "Total geral"; a nota sai em
  "Parte 1 – pedido", "Parte 2 – venda X" e "Total da nota" (tudo vem da view). A página pública da cliente
  lista as adicionais à parte e a venda somada diz "somada ao pedido X".
- **Saiu:** botão "Adicionar peça" na Separação (o diálogo continua só para "Trocar"), "Mudar quantidade"
  (`mudar_qtd`, `QtdDialog`), "a cobrar/Recebido" das adicionais (`AdicionaisACobrar`,
  `adicionais_recebido_em`) e a regra de `adicionar_itens` marcar adicional. A migration antiga
  `pecas_adicionais` nunca foi aplicada e foi reescrita como `20261115110000_venda_somada.sql`.
- **Banco:** colunas `pedido_itens.adicional/venda_origem_id`, `pedidos.somar_em/somada_em/somada_valor`,
  status `somada`, evento `venda_somada`, `importar_pedido_shopify` e `romaneio_publico` ajustados.
  `somar_venda` é security definer (só `authenticated` executa) para gravar o evento. Testes: 74.
- **Função Edge `carrinho-ler`** foi publicada em 11/11/2026 (leitura do link de carrinho).
- **Falta o teste real** (Gustavo logado): criar venda, somar a um pedido e marcar como paga.

## Link de carrinho e ajustes da troca (11/11/2026; a parte de peças adicionais/mudar quantidade foi substituída pela venda somada acima)

- **Migrations pendentes de push:** `20261115090000_pecas_adicionais.sql` e `20261115100000_troca_pecas_ativas.sql` (conferidas com
  `npx supabase db push --remote --dry-run`; só entra com o "sim" do Gustavo). Cria `pedido_itens.adicional`,
  `pedidos.adicionais_recebido_em`, a função `mudar_qtd`, nova `adicionar_itens` e novos campos em
  `v_pedidos` (`qtd_adicionais`, `valor_adicionais`, `adicionais_a_cobrar`). A segunda faz a troca contar só
  as peças ainda em falta (peça que voltou a "pendente" saía como "Peça 4 de 4 · sem estoque" na página da
  cliente, caso ARV-1274) e manda `valor_pago_unit`. Testes: `npm run test:banco` (73).
- **Página da troca (cliente):** peça com várias unidades mostra "3×" e "3 unidades de R$ X · você pagou
  R$ Y" (depois do push); opções mostram o valor de uma unidade ("R$ 42,24 cada"); selo "Mesmo modelo,
  outro tamanho" quando a opção é a mesma peça; código do modelo corrigido (AN3243-20/24 virava "AN3243-2").
- **Verde só para sucesso:** escolha/seleção (faixa de preço, tamanhos, cartão escolhido, bolinha de
  quantidade) agora é cinza/neutra. Verde continua em peça feita, troca concluída e crédito.
- **Falta na Conferência/Etiquetagem:** a tela fica na etapa, com o cartão "Avise a cliente" em cima.
- **Peça nova sempre vai para a Separação:** adicionar peça (ou aumentar quantidade de peça já achada) cria
  peça pendente; se o pedido já passou da Separação, ele volta para lá (o que já foi conferido/etiquetado
  continua feito). Conferência/Etiquetagem/Bipagem avisam quando há peça pendente, com "Voltar para a Separação".
- **Desfazer tudo** ao lado de Encontradas/Conferidas/Etiquetadas/Bipadas (pede confirmação).
- **Link de checkout** (`/checkouts/.../recover?key=...`): função Edge `carrinho-ler` escrita
  (procura o checkout abandonado na Admin API, escopo read_orders); **falta publicar** (pede o "sim").
  O link `/cart/ID:QTD` que as clientes mandam é lido no próprio app.
- **Peças adicionais:** peça que entra depois do pedido pago nasce "adicional". Aparece numa seção própria
  ("Peças adicionais") na Separação, Conferência, Etiquetagem e Bipagem, com o selo "Adicional". Em Nota e
  frete (e na Venda) aparece "Peças adicionais · a cobrar R$ X", com o botão "Recebido" (dá para desfazer).
- **Mudar quantidade:** item "Mudar quantidade" no menu da peça. Aumentar depois de pago manda a
  diferença para uma peça adicional; diminuir deixa a diferença como removida ("quantidade reduzida"),
  nada é apagado.
- **Colar carrinho:** campo no "Adicionar peça" do pedido e na Venda. O link do site (`/cart/ID:QTD`)
  já funciona. O link compartilhado (`/cart/c/...`) chama a função Edge `carrinho-ler`, que **ainda não
  existe**: falta um link de exemplo real do Gustavo (veja o plano em
  `~/.claude/plans/snappy-finding-twilight.md`). Até lá o app mostra "Não consegui ler esse carrinho
  compartilhado".

**Próximas ações:** Gustavo dar o "sim" para o push das duas migrations; mandar um link `/cart/c/` de exemplo
(sem dados da cliente); publicar `carrinho-ler` (também pede o "sim").

## Vistoria e melhorias de 11/11/2026 (aplicadas no Supabase)

Migrations aplicadas em 11/11/2026: `20261114090000_vistoria`, `20261114100000_troca_cobertura`,
`20261114120000_vende_sem_estoque`, `20261114130000_carrinho_falta_parcial`. Funções republicadas:
`shopify-sync`, `shopify-clientes`, `catalogo-sync`. Testes: `npm run test:banco` (68) e
`npm run test:trocas:ui`.

- **Sincronização Shopify:** consulta dentro do limite de custo (50 linhas + paginação), mais novos
  primeiro, reembolso cancela o pedido, desconto por linha, valor atual da Shopify, despachado antes da
  embalagem só avisa (`shopify_alerta`).
- **Dinheiro:** peça removida depois de pago (cliente desistiu) vira **A devolver** + botão "Devolvido";
  na Shopify, subtotal − desconto + frete = total; reiniciar bloqueado com troca concluída; opção sem
  preço recusada; prazo pago em fim de semana/feriado conta do 1º dia útil 00h; feriados 2028.
- **Troca:** "Cobrir diferença até R$ X" (troca inteira), página da cliente com SKU, tamanhos agrupados,
  peças numeradas, resumo no fim; **carrinho** (várias peças/quantidades por peça em falta, "Você
  escolheu R$ X de R$ Y") e "Aprovar escolha da cliente"; filtro "vender sem estoque" (precisa clicar
  **Atualizar catálogo** uma vez).
- **Separação:** falta parcial ("Quantas faltam?" divide a linha); Bipagem com "Tirar 1 / Contar 1";
  Etiquetagem sem "Já tinha etiqueta" e sem marcar ao imprimir.
- **Nota e frete:** PAC/SEDEX ("Enviado por"), "Cliente pagou de frete" × "Frenet cobrou" e
  "A Arvenne cobre R$ X".
- **Testar sem pedido na etapa:** `npm run simular -- <rota> '<json>' <nome> ["botão > outro"]`
  (dados reais, nenhuma gravação).

**Próxima ação:** Gustavo clicar "Atualizar catálogo" (marca "vender sem estoque") e "Sincronizar";
conferir uma troca com carrinho e uma falta parcial de ponta a ponta.

## Design system (11/11/2026)

- Cores com significado viram tokens em `src/index.css`: `success` (feito), `warning` (aviso), `destructive`
  (erro/avisar), `pac`/`sedex` (só no seletor de frete). Nada de `emerald-*`/`amber-*` fora do tema.
- Selecionado = `primary` em todo lugar: Toggle/ToggleGroup (sólido), cartões com `ring-2 ring-primary` +
  `BolhaCheck`. Feito = verde suave (`bg-success/10`).
- Variantes novas: Badge `success|warning` e `size="lg"`, Alert `warning|success`, Card `tom`, Checkbox
  `variant="success"`, Button `xl|toque|icon-toque|bloco|icon-bloco`, Toggle `xl`.
- Componentes comuns em `src/components/comum/`: `LinhaPeca`, `Bolha`, `Vazio`, `TituloSecao`,
  `Quantidade`, `CampoBusca`, `FormaPagamento`, `PaginaPublica`, `LinhaValor`, `ConcluirEtapa`.

## O que já funciona

- **Vendas (romaneio):** a vendedora monta o pedido do WhatsApp antes do pagamento, com peças (do catálogo
  da Shopify, do Clube ou do carrinho colado), cliente (busca, CEP pelo ViaCEP), desconto, cupom e frete.
  Envia ao cliente um link `/r/:token` (sem CPF, e-mail, endereço; mostra o SKU). "Marcar como pago" leva
  o pedido para a Expedição.
- **Carrinho colado:** o campo "Colar carrinho da cliente" lê `.../cart/ID:QTD,...` e adiciona tudo.
  As variantes são pedidas à Shopify na hora (função `catalogo-sync`, com cópia em `catalogo_site`).
- **Sincronização de pedidos da Shopify** (botão Sincronizar em Expedição): traz pedidos pagos e ainda não
  enviados, com CPF, endereço, frete, desconto e o pedido bruto (`shopify_bruto`). 6 pedidos reais já
  entraram (ARV-1272 a ARV-1277).
- **Expedição:** esteira em colunas no PC (arrastar muda de etapa, com Desfazer) e faixa de etapas no
  celular. Etapas: Fila → Separação (ícone de olho) → Conferência → Etiquetagem → Bipagem → Nota e frete →
  Embalagem → Postagem → Enviado. Desvio: peça em falta ou com defeito leva o pedido para **Avisar cliente**; depois do botão "Cliente avisada" vai para **Aguardando cliente**; resolvidos os problemas, volta para Separação.
- **Bipagem** com leitor USB (funciona como teclado): "A bipar" e "Bipadas" em verde, "Última leitura",
  som, tabela `bipagens`. Peça com 2 ou mais unidades: bipa uma vez por unidade.
- **Nota e frete:** 3 passos (Nota fiscal, Frete, Pedido LR) com copiar por campo, comparação do frete
  cobrado pela Frenet com o pago pela cliente.
- **Peças repetidas**, **Clube** (catálogo manual com foto), **Arquivo**.

## Aberto agora

1. **Feito em 10/11/2026:** migrations de bairro, feedbacks e eventos aplicadas; `shopify-sync` e `shopify-clientes` republicadas. Falta o Gustavo clicar em Sincronizar para conferir o bairro nos próximos pedidos.
2. **Trocas verificadas localmente:** 10 testes de banco e fluxo público em 390 e 1280 px, com dados
   fictícios (detalhes abaixo). A esteira completa com pedidos reais ainda precisa do roteiro em
   `docs/PASSO-A-PASSO.md` e abaixo.
3. **ARV-1275:** a rua veio sem número claro (`rua fn 27 qd 22 lote 17, casa 1`); a tela Nota e frete pede
   para completar.
4. **Decisões pendentes do Gustavo:** Carnaval e Corpus Christi não contam como dia útil (está em
   `feriados` como ponto facultativo): manter? Pagamento no sábado vence na terça no mesmo horário: certo?
5. **Agendamento (pg_cron):** não existe. Sincronização de pedidos e do catálogo só pelos botões. Plano:
   `CRON_SECRET` guardado no Vault do Supabase, job a cada 5 minutos (pedidos) e um completo por dia
   (catálogo). Criar o segredo sem imprimir e sem chamar função por fora do login.
6. **Publicar no Cloudflare Pages** (Parte C de `docs/PASSO-A-PASSO.md`): build `npm run build`, saída
   `dist`, variáveis `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Publishable key, nunca a Secret),
   `NODE_VERSION=22`, opcional `VITE_LINK_AGENTE_FOTO`. Depois, colocar o endereço em Supabase →
   Authentication → URL Configuration → Site URL.
7. **Equipe:** criar os usuários da equipe no painel do Supabase (e manter o cadastro público desligado).
8. **Zebra (etiquetas):** faltam modelo da impressora, tamanho da etiqueta e foto de uma etiqueta atual.
   Plano: Zebra Browser Print + ZPL, botão "imprimir as não etiquetadas".
9. **Frenet:** API de rastreio (`POST /tracking/trackinginfo`, evento tipo 9 = entregue) precisa do token
   da conta, em segredo `FRENET_TOKEN`. Ver `docs/ROADMAP.md`, item 5.
10. Outros itens do `docs/ROADMAP.md`: tela de Histórico, backup semanal, catálogo do Clube com o app
    Price Tag do Lovable (projeto `c61acc05-2068-46c1-87aa-a6f84c99a247`), melhoria de foto por IA.

## Roteiro de teste (uma vez que o item 1 estiver feito)

`npm run dev`, entrar, clicar Sincronizar; abrir um pedido ARV-12xx e percorrer: Separação ("Achei", Dialog
de etapa), Conferência (aviso amarelo, "Separe N"), Etiquetagem, Bipagem (SKU do pedido, de fora e
excedente), Nota e frete (CPF, endereço e bairro vindos da Shopify), Postagem, Enviado. Pedido de WhatsApp:
Vendas → Nova venda, colar o carrinho, desconto e frete, "Enviar à cliente", abrir `/r/...` em aba anônima.
Também no celular (390 px). Sem rolagem horizontal da página.

## Banco: migrations aplicadas

`20261110120000_inicio`, `20261110180000_permissoes`, `20261111090000_vendas`,
`20261111120000_catalogo_site`, `20261111150000_catalogo_status`, `20261111180000_esteira`,
`20261111210000_bairro_complemento`, `20261112090000_feedbacks`, `20261112091000_eventos_analise`,
`20261112120000_avisar_cliente`, `20261112150000_trocas`, `20261112160000_cnpj`,
`20261112170000_pix`. Lista confirmada por consulta ao Supabase em 10/11/2026.

Aplicadas em 11/11/2026 (auditoria de 10/11): `20261112180000_sugestoes_preco`,
`20261112190000_conclusao_troca`, `20261113090000_valores`, `20261113100000_importacao`,
`20261113110000_acoes`, `20261113120000_fotos_limite`, `20261113130000_troca_v2`. Nenhuma pendente.

## Etiquetas na Zebra ZD220 (11/11/2026)

- Etiqueta 50×30 mm igual à atual ("SKU: X" + Code 128 do SKU), uma por unidade. Etapa Etiquetagem:
  "Imprimir etiquetas (N)", por peça, reimprimir e etiqueta de teste. Expedição: "Imprimir todas (N)" dos
  pedidos em Etiquetagem, com etiqueta separadora por pedido. Depois: "Saiu tudo certo?" marca como etiquetadas.
- Dois caminhos: Zebra Browser Print (ZPL direto, sem diálogo) quando o programa responde; senão, diálogo
  do Chrome com página 50×30 mm. Guia em `docs/PASSO-A-PASSO.md` ("Impressora Zebra").
- **Falta testar na impressora real** (acentos e "·" do separador com `^CI28`).
- Troca: mensagem genérica com o link no fim; "Copiar link" sempre em "Falar com a cliente"; logo
  Arvenne Pratas (do `c0e8de1`) menor nas páginas da cliente.

## Troca v2 (11/11/2026)

- Preço pago exato da Shopify por peça (`pedido_itens.preco_pago`, de `discountedUnitPriceAfterAllDiscountsSet`).
  O "total de descontos" da Shopify somava o frete grátis; agora `desconto_valor` é só das peças,
  `desconto_frete` e `frete_original` à parte e `frete_cobrado` é o que a cliente pagou.
- Tela de troca: categoria com maiúscula, chips com "N opções", caixa "Incluir peças que já estão no
  pedido" (desmarcada), **Aprovar** e **Dar crédito** com confirmação (já troca), resumo a pagar/crédito,
  "Link para a cliente" (Copiar link / Abrir página).
- Página `/t/` no estilo do romaneio. Card **Acerto da troca** no pedido (Diferença recebida / Crédito
  registrado) e selo "Acerto pendente" na Expedição.
- `shopify-sync` republicada (v6). Falta conferir na tela: confirmação de Aprovar, card de acerto e faixa
  "Troca confirmada" (nenhuma troca concluída ainda).
- **Reset de testes:** feito em 16/11/2026 (ver Próxima ação).

## Auditoria de 10/11/2026: corrigida em 11/11/2026

Relatório em `docs/AUDITORIA-2026-11-10.md`. Feito: total certo depois de troca; `lerNumero` e telefone
+55; valores nunca negativos; venda sem peça/preço não vira pedido; CPF/CEP/telefone só dígitos;
sincronização completa número/cidade/UF, erros por pedido, repetição e tempo máximo, data do pagamento
pela transação, aviso "peças mudaram na Shopify"; reiniciar, trocas, adicionar peças e bipar em
transação no banco; autosave da venda em fila; esteira só avança 1 etapa; app com pacote inicial de
302 kB (era 1 MB), fonte única, consultas por status, tempo real por pedido, fotos até 2 MB;
ErrorBoundary; ajustes visuais. W0002 e W0004 (testes) apagados. Testes: `npm run test:banco` (25).

Ainda aberto: conferir a tela Nota e frete (sem pedido nessa etapa para fotografar); no painel do
Supabase, conferir que o cadastro público está desligado (Authentication → Sign In / Providers).

## Retomada: concluir troca de peças (10/11/2026)

Código pronto localmente, **ainda depende de aplicar as duas migrations acima**. O botão de confirmar
agora usa a nova função SQL; aplicar antes de publicar o código. Não houve escrita em pedidos reais,
push ou publicação nesta retomada. A consulta remota encontrou zero peças de troca concluídas.

Validação realizada:
- `npm run test:trocas`: 10 cenários em PostgreSQL local via PGlite, com as migrations reais, gatilhos,
  constraints e permissões. Site, Clube, quantidade, crédito, desconto fixo + Pix, confirmação repetida,
  resposta alterada, falha no meio da transação, acesso público e remoção de opção escolhida.
- `npm run test:trocas:ui` (requer `npm run dev`): página pública em celular e PC, com respostas de API
  simuladas; escolha, erro e nova tentativa, crédito, resumo, estado concluído e ausência de rolagem
  horizontal. Capturas em `capturas/troca-testada-390.png` e `capturas/troca-testada-1280.png`.
- `npm run build`, `npm run lint` e `git diff --check`: sem erros; permanecem os avisos anteriores de
  lint e de tamanho do bundle.

**Próxima ação:** obter o “sim” do Gustavo para aplicar as duas migrations no Supabase, conforme
`CLAUDE.md`. O dry-run já confirmou somente esses dois arquivos. Depois, verificar a lista remota e
o acesso às funções. O teste com pedidos reais e a publicação do app continuam separados.
