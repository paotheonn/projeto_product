# Log de IA — Desenvolvimento do PromoValid

## 1. Ferramentas e modelos utilizados
* **Construção, análise de dados e código:** Google Antigravity (agente com modelo **Gemini**) com terminal integrado e execução de scripts Python/TypeScript.
* **Prototipação visual e Design System:** **Figma MCP** (leitura inicial de tokens) e **Paper MCP** (organização do Design System *Commerza*, extração exata de tokens e desenho das telas em Light Mode), combinados com a skill `gemini-frontend-design` (`google-gemini/demolab`).
* **IA embutida na aplicação:** **Google Gemini (`gemini-3-flash-preview` via Vertex AI / `@google/genai`)**, autenticada via Service Account em variáveis de ambiente (nunca versionada no Git), usada para fallback de leitura em formatos inesperados (datas em texto, preços por extenso, nomes de cidade no lugar do código de filial, código ausente com grafia aproximada) e geração do resumo executivo do lote.
* **Micro-interações e polimento visual:** skill `transitions.dev` (`Jakubantalik/transitions.dev`) aplicada para tokens de duração/curva, dropdowns, calendário personalizado, modais com assimetria de abertura/fechamento, abas deslizantes, tooltip viajante e estado pulsante de análise por IA.

---

## 2. Principais prompts e condução do processo
1. **Investigação inicial dos dados:** *"projeto novo pra eu pegar emprego, vamos pensar, olha a pasta"* — a IA leu o enunciado e cruzou os 3 CSVs, mapeando todos os tipos de inconsistência (sujeira de formatação vs. erros objetivos vs. casos ambíguos).
2. **Entendimento do objetivo e causa das inconsistências:** *"preciso entender o objetivo pra começar a planejar"* e *"dos dados, pq são inconsistentes?"* — antes de codar, aprofundamos a causa raiz operacional de cada erro e os padrões escondidos (ex.: filiais F05 Natal e F06 Mossoró concentrando mais de 60% das falhas).
3. **Definição das regras de negócio antes do produto:** *"vamos criar as regras primeiro pra depois pensar no produto"* — fechamos cada regra de normalização, rejeição e revisão humana antes de discutir telas ou código.
4. **Controle estrito de escopo:** *"temos que pensar no projeto fechado apenas no escopo do pdf, nada fora a mais se n for tão complicado"* + *"troca csv por excel / quero os dois botões"* — cortamos telas fora do enunciado e garantimos suporte tanto a Excel (`.xlsx`) quanto a CSV (`.csv`) na entrada, exportação em `.xlsx` e botões `Aprovar`/`Rejeitar` na revisão humana.
5. **Organização do Design System e criação das telas:** *"Coloquei tudo no paper, organiza tudo"* → *"light mode e pode começar a desenhar a tela"* → validação crítica das telas e transição para Next.js + Supabase.

---

## 3. Momentos em que a IA errou ou foi imprecisa (e como corrigimos)

### Episódio 1 — Primeiro desenho visual genérico ("cara de template de IA")
* **O que aconteceu:** no primeiro protótipo visual no Paper, a IA montou um quadro escuro cheio de cards aninhados dentro de cards, rótulos técnicos em caixa alta (`01 ·`, `02 ·`) e uma terceira fonte monoespaçada sobrando.
* **Como percebi:** ao abrir o canvas no Paper, o visual estava poluído e genérico (*"tá muito feio"*).
* **O que fiz:** mandei instalar e aplicar a skill `gemini-frontend-design`, descartei o primeiro estilo e escolhi um Design System voltado para operação comercial (**Commerza** em Light Mode, com `Instrument Sans` e bordas limpas de `1px`), estruturando o arquivo no Paper em páginas separadas.

### Episódio 2 — Jargão técnico na interface, ordem invertida e falta da tela de importação
* **O que aconteceu:** nas primeiras telas no estilo Commerza, a IA colocou `Triagem` antes de `Dashboard`, colocou um seletor confuso `"Lote: promocoes_semana.csv"` na barra superior, inseriu um rodapé técnico `"Supabase conectado / Sem login"` na sidebar, mencionou nomes de tabelas (`PostgreSQL`, `promocoes_excecoes`) em subtítulos voltados ao usuário final e não desenhou a tela dedicada de envio de Excel.
* **Como percebi:** revisei as pranchas geradas no Paper, removi manualmente o texto de Supabase da barra lateral e questionei diretamente o seletor de lote, a ordem das telas, a aplicação da skill de design e a ausência da tela de importação.
* **O que fiz:** reordenamos a navegação para **Dashboard → Triagem → Importar planilha**, removemos o seletor confuso da barra superior, limpamos todo jargão técnico das telas e criamos a tela dedicada de **Importar planilha** (com drag-and-drop para `.xlsx`/`.csv`, data de referência, pré-visualização das linhas e histórico de envios).

### Episódio 3 — Cortes arbitrários nas regras de custo e duração
* **O que aconteceu:** na primeira proposta de regras, a IA sugeriu rejeitar automaticamente descontos acima de `50%` abaixo do custo (mandando só quedas menores para revisão) e usar `60 dias` como limite de duração atípica.
* **Como percebi:** ao revisar as regras antes de pensar nas telas, vi que um corte fixo de `50%` era arbitrário e perguntei o que exatamente significava a regra de duração na base.
* **O que fiz:** simplifiquei e fortaleci a regra de negócio — **qualquer** preço abaixo do custo vai para **Revisão Humana** (no formato *"tem certeza?"*), e qualquer promoção com duração **acima de 30 dias** também passa por revisão humana.

### Episódio 4 — Fluxo incompleto na Revisão Humana, seletores nativos e gravação precipitada na importação
* **O que aconteceu:** ao testar a aplicação funcionando localmente, notei atritos importantes de uso real: (1) na Revisão Humana faltava opção de corrigir um preço digitado errado antes de aprovar; (2) ao enviar uma planilha, ela já gravava direto no banco sem prévia editável (gerando envios duplicados em testes); (3) os seletores de filtro e data ainda eram nativos do navegador; e (4) uma animação CSS (`transform`/`filter`) chegou a prender o fundo escuro do modal dentro da área central em vez de cobrir a tela inteira.
* **Como percebi:** navegação prática tela a tela em `localhost:3000`, inspecionando cada interação e capturando prints dos problemas.
* **O que fiz:** criei o modal **Corrigir promoção** com recálculo ao vivo de margem, separei a importação em **Pré-análise (modal) → Revisar antes de importar (prévia editável sem gravar ainda) → Confirmar importação**, substituí todos os `<select>` e `<input type="date">` por componentes personalizados com `transitions.dev`, corrigi os modais com `createPortal(..., document.body)` e validei a IA real no Vertex AI usando planilhas de teste criadas em `Dados/testes/`.

---

## 4. O que foi validado manualmente
* **Conferência matemática das 150 linhas:** validamos via script independente e via suíte de testes (`npm run test:engine`) que `76 cadastradas + 28 revisão humana + 46 rejeitadas = 150`, sem nenhuma linha perdida ou contada em dobro.
* **Linhas com múltiplos erros simultâneos:** conferimos individualmente `P-011`, `P-013`, `P-023`, `P-074` e `P-146` para garantir que todos os motivos fiquem registrados e a precedência de rejeição prevaleça.
* **Casos limítrofes:** conferimos `P-103` (código vazio com sugestão exata `1058`), `P-073` (preço muito abaixo do custo retido para revisão), `P-084` (32 dias + sobreposição com `P-145`) e o reenvio do mesmo CSV (idempotência = 0 duplicatas cadastradas).
* **Teste ponta a ponta no navegador:** upload de `promocoes_semana.csv`, filtros do Dashboard, aprovação/rejeição de itens na fila de Revisão Humana, exportação `.xlsx` e recarregamento da página confirmando persistência no banco.
