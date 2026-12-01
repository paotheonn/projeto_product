# PromoValid — Validador de Promoções com IA

**Acesso público (produção):** https://promovalid.vercel.app  
**Repositório:** https://github.com/paotheonn/projeto_product

Aplicação web desenvolvida para o teste prático de **Product IA (Nível I)**: recebe a planilha semanal de promoções do time comercial (`.xlsx` ou `.csv`), valida cada linha contra o cadastro oficial de produtos e filiais no banco de dados, separa automaticamente em **Cadastradas**, **Revisão Humana** e **Rejeitadas** com explicação clara do motivo, e alimenta um **Dashboard gerencial** em tempo real.

---

## O que é e como funciona

Toda semana o time comercial envia uma planilha de promoções que antes era digitada manualmente no ERP. O **PromoValid** substitui o trabalho repetitivo e reduz erros financeiros seguindo 4 etapas:

1. **Importação assistida em 2 etapas (`.xlsx` ou `.csv`):** ao selecionar ou arrastar a planilha, abre um modal de **Pré-análise** indicando quantas linhas têm formato fora do padrão para a IA. Ao clicar em **Analisar com IA**, o motor gera uma **prévia editável antes de gravar no banco**, permitindo corrigir valores, aprovar ou rejeitar itens na hora — ou descartar tudo sem alterar o banco.
2. **Normalização automática (regra fixa):** antes de rejeitar qualquer linha, o motor limpa automaticamente sujeiras de digitação:
   - Espaços sobrando no código do produto (`" 1010 "` → `"1010"`).
   - Código de filial em minúsculo (`"f04"` → `"F04"`).
   - Preços com `R$` ou vírgula decimal (`"R$ 11,42"` → `11.42`).
   - Datas brasileiras (`"13/12/2026"` → `"2026-12-13"`) e datas seriais do Excel.
3. **Classificação em 3 baldes (com precedência `Rejeitada > Revisão Humana > Cadastrada`):**
   - **Cadastradas (automático → ERP):** produto e filial ativos, descrição compatível, preço entre custo e valor atual, duração de até 30 dias, sem duplicata nem sobreposição. *(No CSV de referência: **76 linhas**, sendo 52 limpas e 24 recuperadas pela normalização.)*
   - **Revisão Humana (*"tem certeza?"*):** casos de risco comercial ou ambiguidade onde a máquina nunca decide sozinha — **qualquer** preço abaixo do custo, sobreposição de vigência na mesma loja, divergência entre código e descrição, vigência acima de 30 dias, código vazio com correspondência no catálogo (`P-103` → `1058`), início retroativo ainda vigente ou campo interpretado pela IA. Na prévia e na tela de **Triagem**, o gestor pode **Corrigir** (com recálculo de desconto e margem ao vivo), **Aprovar** ou **Rejeitar** cada item. *(No CSV de referência: **28 linhas**.)*
   - **Rejeitadas (bloqueio automático):** campos obrigatórios vazios, produto inexistente, filial inexistente ou encerrada (`F07`, `F08`), preço maior ou igual ao atual, data final anterior à inicial, promoção já vencida ou duplicata exata (no mesmo arquivo ou já ativa no ERP). *(No CSV de referência: **46 linhas**.)*
   - **Fechamento exato:** `76 + 28 + 46 = 150 linhas`.
4. **Dashboard e Exportação:** indicadores calculados diretamente do banco de dados, com filtros combináveis por **filial**, **produto** (com busca interna), **período** e **planilha**, gráfico de rejeições por motivo, insights de negócio (**distribuição 100% empilhada por filial com tooltip interativo** e **desconto médio por categoria**), resumo executivo gerado por IA e exportação em **Excel (`.xlsx`)**.

---

## Onde usamos Regra Fixa vs. Onde usamos IA

| Camada | O que faz | Por que escolhemos assim |
| :--- | :--- | :--- |
| **Regra fixa (determinística)** | Normalização de padrões conhecidos (`R$`, vírgula, `dd/mm/aaaa`, trim/upper), conferência de cadastro, cálculos de custo/margem/desconto, datas, duplicatas, sobreposições e agregações do Dashboard. | Custo zero, resposta em milissegundos, 100% previsível e auditável até o centavo — nunca alucina número nem regra financeira. |
| **IA (Gemini API)** | **(1) Fallback de leitura** para formatos inéditos que fujam do padrão fixo (ex.: `"10 de dez"`, nome da cidade em vez do código da filial, ou código ausente com grafia aproximada). **(2) Resumo executivo** do lote em linguagem direta para a diretoria. | Agrega resiliência para arquivos imprevistos sem encarecer a operação. **Guardrail:** todo valor interpretado pela IA vai obrigatoriamente para **Revisão Humana** (`H07`) e nunca é gravado direto no ERP; se a API estiver indisponível ou sem chave configurada, o sistema mantém funcionamento integral via fallback determinístico. |

---

## Qual banco de dados escolhemos e por quê

Escolhemos **PostgreSQL via Supabase** pelos seguintes motivos:
* **Integridade relacional real:** chaves estrangeiras entre `produtos`, `filiais`, `lotes`, `promocoes_cadastradas` (que representa o ERP) e `promocoes_excecoes` impedem cadastrar ofertas órfãs ou inconsistentes.
* **Rastreabilidade imediata:** qualquer número exibido no Dashboard pode ser conferido diretamente no Table Editor ou SQL Editor do Supabase em segundos.
* **Persistência em nuvem no plano gratuito:** ideal para publicar na Vercel sem perder dados ao recarregar a página ou reiniciar instâncias serverless.

> Para testes locais rápidos antes de configurar as credenciais do Supabase, a aplicação conta com armazenamento local em arquivo (`.local-db/store.json`, ignorado no Git) que preserva os dados ao recarregar a página. Em produção (Vercel), utilize sempre as variáveis do Supabase.

---

## Como rodar localmente

### Pré-requisitos
* Node.js 20+
* Conta gratuita no [Supabase](https://supabase.com) (para PostgreSQL em nuvem)
* *(Opcional)* Chave gratuita da [Gemini API](https://aistudio.google.com/apikey)

### Passo a passo
```bash
# 1. Instalar dependências
npm install

# 2. Copiar variáveis de ambiente e preencher suas chaves (NUNCA commitar .env.local)
cp .env.example .env.local

# 3. No SQL Editor do Supabase, executar o script de criação das tabelas:
#    supabase/schema.sql
#    (Os 60 produtos e 8 filiais são populados automaticamente no primeiro acesso.)

# 4. Rodar os testes automatizados do motor de validação (prova 76 + 28 + 46 = 150)
npm run test:engine

# 5. Iniciar a aplicação
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000).

### Variáveis de ambiente (`.env.example`)
* `NEXT_PUBLIC_SUPABASE_URL` — URL do seu projeto Supabase
* `SUPABASE_SERVICE_ROLE_KEY` — chave service role (usada apenas nas API Routes do servidor)
* `GCP_SERVICE_ACCOUNT_JSON` *(produção / Vercel)* ou `GOOGLE_APPLICATION_CREDENTIALS` *(local)* — credenciais da Service Account Google Cloud para **Vertex AI** (`gemini-3-flash-preview`, `GCP_LOCATION=global`)
* `GEMINI_API_KEY` *(alternativa opcional via Google AI Studio)* — caso prefira autenticar por chave de API direta
* `GEMINI_MODEL` — padrão `gemini-3-flash-preview` no Vertex AI (`gemini-2.5-flash` via API Key)

### Arquivos de teste prontos (`Dados/testes/`)
* `Dados/testes/teste_completo_ia.xlsx` — planilha Excel de 12 linhas que aciona regras fixas, fallback real da IA (preço por extenso, datas em texto, cidade no lugar do código de filial e código ausente com abreviação), revisão humana e bloqueios.
* `Dados/testes/teste_semana_excel.xlsx` — versão `.xlsx` das 150 linhas oficiais da semana.
* `Dados/testes/teste_nova_semana_limpa.csv` — lote adicional em fev/2027 para testar múltiplos envios e filtros por planilha.

---

## Documentação complementar da entrega
* **Plano da Solução (1 página) + respostas da tarefa 5:** [docs/PLANO_DA_SOLUCAO.md](docs/PLANO_DA_SOLUCAO.md)
* **Log de IA (obrigatório):** [docs/LOG_DE_IA.md](docs/LOG_DE_IA.md)
* **Especificação do Design System:** [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)

---

## Limitações conhecidas (v1)
* **Sem autenticação/login:** acesso aberto conforme especificado para o Nível I.
* **ERP simulado:** a tabela `promocoes_cadastradas` representa o sistema destino; a integração via API com um ERP real fica para uma fase seguinte.
* **Sem edição/exclusão de promoções já cadastradas:** após aprovada, a promoção permanece imutável nesta v1 para manter rastreabilidade simples.
* **Cota da API de IA:** o plano gratuito da Gemini API possui limite de requisições por minuto; em caso de falha ou indisponibilidade, o resumo e as explicações caem automaticamente para mensagens determinísticas sem travar o fluxo.
