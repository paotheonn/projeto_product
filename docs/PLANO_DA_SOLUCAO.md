# Plano da Solução — Validador de Promoções com IA

**Destinatário:** Diretoria Comercial e Operações  
**Objetivo:** Validar, em ambiente real e acessível por link, a automação do cadastro semanal de promoções.

---

### 1. Qual é o problema?
Toda semana o time comercial envia uma planilha com dezenas de pedidos de promoção que precisam ser conferidos e digitados um a um no ERP. Esse trabalho manual consome horas da operação e deixa passar erros caros, como preço abaixo do custo, oferta para loja encerrada, código de produto trocado e promoções duplicadas ou conflitantes.

### 2. Quem é afetado?
* **Operação / Cadastro no ERP:** perde horas toda semana corrigindo planilhas mal formatadas e digitando linha por linha.
* **Time Comercial:** precisa retrabalhar pedidos devolvidos sem clareza do motivo e corre o risco de ver promoções subirem com atraso.
* **Diretoria e Margem da Empresa:** sofre prejuízo direto quando um erro de preço ou de prazo vai para o caixa sem filtro.

### 3. Qual é a solução?
Um site interno simples onde o comercial ou a operação envia a planilha da semana (Excel ou CSV). Em segundos, o sistema limpa pequenas diferenças de formatação, confere todas as linhas contra o cadastro oficial de produtos e filiais e separa tudo em três listas claras:
* **Cadastradas:** ofertas corretas que já entram automaticamente na tabela do ERP.
* **Revisão humana:** casos de risco ou dúvida (preço abaixo do custo, conflito de preço na mesma loja, prazo acima de 30 dias ou divergência entre código e nome) que aguardam um clique humano de **Aprovar** ou **Rejeitar**.
* **Rejeitadas:** erros objetivos (produto ou loja inexistente, loja fechada, preço maior que o normal, data vencida ou invertida) devolvidos com explicação em português simples.

Além disso, um **painel gerencial** mostra na hora os totais, os principais motivos de erro, quais filiais concentram mais problemas e o desconto médio por categoria.

### 4. Como saberemos que funcionou?
* **Tempo economizado por semana:** reduzir o tempo de conferência e cadastro semanal em pelo menos **70%** (automatizando a aprovação de toda a base limpa e normalizada).
* **Zero erro crítico no ERP:** **0%** de promoções com loja inativa, data vencida, duplicidade ou margem negativa entrando sem aprovação humana explícita.

### 5. Quais são os riscos e como reduzimos?
* **Risco:** aprovar um preço errado por erro de digitação (ex.: um produto de R\$ 46,11 digitado como R\$ 4,65) ou escolher o produto errado quando código e nome divergem.  
  **Redução:** trava rígida de negócio — regras fixas fazem toda a matemática, e **qualquer** preço abaixo do custo, conflito de vigência, prazo acima de 30 dias ou interpretação feita por IA é obrigatoriamente retido na fila de **Revisão Humana**.
* **Risco:** oscilação da API de IA travar o envio da semana.  
  **Redução:** a IA atua apenas como apoio (formatos fora do padrão e resumo executivo) e possui plano de contingência automático que mantém o sistema operando sem interrupção.

### 6. O que fica de fora da primeira versão (e por quê)?
* **Login e perfis de acesso:** dispensado nesta prova de conceito para agilizar validação com a diretoria.
* **Integração direta com o ERP legado:** nesta fase, uma tabela dedicada no banco representa o ERP para testar as regras sem risco ao caixa real.
* **Edição ou exclusão de promoções já cadastradas** e **envio automático de e-mails ao comercial:** mantidos fora da v1 para entregar rápido o núcleo de validação (a devolução ao comercial é resolvida com exportação em Excel).

---

## Respostas curtas (Tarefa 5)

### (a) O que a solução nunca deve fazer sozinha?
Ela **nunca deve tomar decisões comerciais de risco ou adivinhar a intenção do solicitante**. Na prática, jamais deve sozinha: (1) cadastrar qualquer promoção com preço abaixo do custo; (2) escolher qual preço prevalece quando há duas ofertas conflitantes para o mesmo produto na mesma loja; (3) assumir qual produto vale quando o código não bate com a descrição ou veio em branco; e (4) aprovar automaticamente um valor que precisou ser interpretado por IA fora do padrão.

### (b) Como você sabe que ela cadastrou certo?
Por quatro camadas de conferência: (1) **fechamento matemático** em todo lote (`recebidas = cadastradas + revisão humana + rejeitadas`, validado inclusive por testes automatizados que provam `76 + 28 + 46 = 150`); (2) **trilha de auditoria no banco**, guardando cada promoção cadastrada vinculada ao lote, ao ID original da linha e às normalizações aplicadas; (3) **integridade relacional no banco**, que impede gravar produto ou filial inexistentes; e (4) **idempotência**, bloqueando duplicatas se a mesma planilha for enviada mais de uma vez.
