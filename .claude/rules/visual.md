---
paths:
  - "src/**"
  - "tests/e2e/**"
  - "scripts/capturas*"
  - "scripts/simulacao/**"
---

# Visual (carrega sozinho quando o Claude abre telas ou testes de tela)

- **Celular primeiro**, UX/UI em primeiro lugar, visual minimalista, só componentes de `src/components/ui/` (shadcn
  atual), ícones lucide e tokens do tema. Fonte **Inter Tight**; peso máximo **semibold** (nada de `font-bold`).
- Contorno grosso (token `--traco`, 1,5 px) só em cores de estado (verde, amarelo, vermelho); contorno cinza fica no
  padrão de 1 px do shadcn. Exceções pedidas: aviso amarelo na conferência e verde nas peças já feitas. Não usar a logo
  dos Correios.
- A **separação de pedidos é o coração do app.** Na separação, conferência, etiquetagem e bipagem o que importa é foto,
  código (SKU), variante e quantidade; nome da cliente em destaque; nada de valores.
- Todo ajuste visual é conferido em captura: celular claro e celular escuro (a equipe usa tema escuro); PC só se o layout
  do PC mudou. Abra os PNGs e corrija o que estiver feio antes de entregar.
