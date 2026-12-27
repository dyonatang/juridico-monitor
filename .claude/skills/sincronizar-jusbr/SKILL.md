---
name: sincronizar-jusbr
description: Compara os processos do Jurídico Monitor com o jus.br (PDPJ) usando a conta gov.br do usuário logada no Chrome, importa movimentações e decisões que estão faltando no Firestore, e reporta o que mudou. Use quando o usuário pedir para "sincronizar com o jus.br", "atualizar os processos manualmente", "rodar o agente do jus.br" ou similar.
---

# Sincronizar com o jus.br

Este projeto é o **Jurídico Monitor** (Next.js + Firebase/Firestore), em
`Caranguejo do Assis - 01 - Arquivos/02 - Diretoria/Claude/Juridico IA/juridico-monitor`.
Ele monitora processos judiciais do grupo (Bar e Restaurante do Assis, Bar Staff, DFV
Participações + CPFs da família) usando o DataJud (API gratuita do CNJ) como fonte
principal. O DataJud tem atraso — às vezes de dias, às vezes de meses — em relação ao
que já está disponível no jus.br (portal oficial do CNJ, PDPJ), que reflete os sistemas
de cada tribunal quase em tempo real.

Este skill existe porque o usuário decidiu explicitamente **não** manter um agente
rodando sozinho (nem 24h, nem em servidor) — o fluxo é sempre disparado por ele e
executado por você, ao vivo, usando a sessão logada do Chrome dele via
`mcp__claude-in-chrome__*`. Nunca proponha construir um agente automático/headless para
isso — já foi decidido contra isso.

**IMPORTANTE — não pule etapas de leitura**: nunca invente ou aproxime texto de
movimentação/decisão. Todo texto gravado no sistema tem que vir exatamente do que foi
lido na tela do jus.br. Se não conseguir confirmar um dado, deixe de fora e avise o
usuário, não adivinhe.

## Passo 0 — carregar as ferramentas do Chrome

Se as ferramentas `mcp__claude-in-chrome__*` aparecerem como "deferred" (sem schema
carregado), use `ToolSearch` com uma única chamada carregando o conjunto:
`select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__find,mcp__claude-in-chrome__form_input,mcp__claude-in-chrome__get_page_text,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__tabs_close_mcp,mcp__claude-in-chrome__browser_batch`

## Passo 1 — abrir o jus.br e confirmar login

1. `tabs_context_mcp({createIfEmpty: true})` para ter uma aba.
2. `navigate` para `https://portaldeservicos.pdpj.jus.br/consulta`.
3. Tire um screenshot. Duas possibilidades:
   - Aparece a tela "gov.br - Acesse sua conta" pedindo CPF → a sessão expirou. **Não
     tente logar você mesmo** (envolve CPF/senha/2FA da conta do usuário — proibido).
     Avise o usuário e peça para ele logar nesse mesmo Chrome. Espere a confirmação
     dele antes de continuar.
   - Aparece "Consultar Processos" com o nome do usuário no canto superior direito
     (ex.: "DYONATAN GIOVANELLI") → já está logado, siga direto.

## Passo 2 — levantar o estado atual do nosso sistema

Rode um script tsx efêmero (delete depois) que lê direto do Firestore via
`src/lib/store.ts`, sem passar pelo Next.js:

```bash
npx tsx --env-file=.env.local <script>.mts
```

O script deve chamar `store.listarProcessos({ apenasAtivos: true })` e
`store.listarDocumentos()`, e imprimir por processo: `numero_cnj`, `numero_formatado`,
`ultima_movimentacao_em`, `total_movimentacoes`, `documento_id`. Isso dá a base de
comparação — **não adivinhe essas datas, leia do Firestore**.

## Passo 3 — buscar no jus.br por CPF/CNPJ (não por processo, um por um)

A forma eficiente é buscar por **CPF da Parte** / **CNPJ da Parte** (não por "Número do
Processo"), porque cada busca já lista TODOS os processos daquela pessoa/empresa com a
coluna "Data Último Movimento" — muito mais rápido que abrir processo por processo.

Na tela de consulta:
1. Clique no dropdown "Pesquisar por" → escolha "CPF da Parte" ou "CNPJ da Parte".
2. Use `find` para achar o campo de input (o texto do placeholder muda conforme o tipo
   escolhido), `form_input` para preencher o CPF/CNPJ formatado (ex.:
   `134.160.117-08` ou `40.502.207/0001-89`), clique em "Buscar".
3. Leia a tabela de resultados com `get_page_text` — ela já traz "Data Último
   Movimento" por processo, direto, sem precisar abrir cada um.

Repita para cada CPF/CNPJ cadastrado em `/documentos` do sistema (hoje: 5 CPFs da
família + os CNPJs das empresas do grupo — confira a lista atual em `/documentos` do
dashboard, não assuma que é sempre a mesma).

## Passo 4 — comparar e listar as divergências

Para cada processo, compare a "Data Último Movimento" do jus.br com o
`ultima_movimentacao_em` do nosso sistema (passo 2). Classifique:
- **Bate certinho** → nada a fazer.
- **Sistema atrasado** (jus.br tem data mais recente) → precisa sincronizar.
- **Zero movimentações no sistema** (`total_movimentacoes: 0` ou campo ausente) mas
  jus.br tem histórico → precisa importar tudo.
- **Sistema com data mais recente que o jus.br** → não corrija sem investigar; pode ser
  processo com mais de uma tramitação/grau (o DataJud mescla graus, a lista do jus.br
  às vezes mostra só uma tramitação por vez — veja o passo 5).

## Passo 5 — abrir e extrair de cada processo divergente

1. Busque por "Número do Processo" (formato `0000000-00.0000.0.00.0000`).
2. Se aparecer "Selecione abaixo a tramitação que deseja visualizar" com mais de uma
   linha, o processo tem mais de um grau (ex.: 1º grau + STJ). Abra **cada
   tramitação relevante** — normalmente a mais recente é a que importa, mas confira
   todas se a data não bater.
3. Clique na linha → abre uma nova aba (`autosdigitais?processo=...`).
4. Aba "Movimentos": `get_page_text` já traz a lista completa com data + descrição de
   cada andamento. Copie tudo que for mais recente que o `ultima_movimentacao_em`
   atual do processo (ou tudo, se for um processo zerado).
5. Aba "Documentos": veja quais documentos têm nome substantivo — **Decisão**,
   **Despacho**, **Sentença**, **Acórdão**, **Ementa** — e ignore os puramente
   protocolares (Termo de Ciência, Certidão de Publicação, Termo de Disponibilização,
   Ato ordinatório) a menos que o usuário peça o histórico completo.
6. Clique no documento substantivo pra carregar no visualizador, então:
   `get_page_text`.
   - **Se o texto do documento aparecer** (comum em PDFs renderizados via PDF.js, que
     têm uma camada de texto no DOM principal): pronto, use esse texto — vem completo,
     sem corte.
   - **Se o texto NÃO aparecer** (comum em documentos `.html`, que o jus.br renderiza
     dentro de um web component `<app-html-viewer>` com Shadow DOM — `get_page_text`
     não enxerga dentro de Shadow DOM): aplique este workaround, que resolve o
     problema de truncamento de uma vez por todas —
     ```js
     const el = document.querySelector('app-html-viewer');
     const div = [...el.shadowRoot.children].find(c => c.tagName === 'DIV');
     const holder = document.createElement('div');
     holder.id = '__extract__';
     holder.innerText = div.innerText;
     document.body.appendChild(holder);
     holder.innerText.length; // só pra conferir que não é 0
     ```
     rode via `javascript_tool` (o retorno dessa chamada TRUNCA em ~1000-1100
     caracteres — nunca tente retornar o texto direto por aqui). Depois disso, chame
     `get_page_text` de novo: agora o texto injetado está na luz do DOM principal e
     sai **completo**, sem limite de tamanho.
7. Repita para cada documento substantivo relevante do período que está faltando.

## Passo 6 — montar o JSON e gravar no Firestore

1. Use o `Write` tool pra criar um arquivo JSON (nunca heredoc do Bash — no Windows,
   heredoc corrompe acentuação UTF-8 e já causou dado com `�` em produção antes).
   Formato, chaveado por `numero_cnj` (20 dígitos, sem formatação):
   ```json
   {
     "00138304620118080035": {
       "fonte": "jusbr",
       "arquivar": false,
       "movimentos": [
         { "data": "2026-07-24", "descricao": "texto exato lido do jus.br" }
       ],
       "documento": {
         "nome": "nome do documento",
         "juntado_em": "2026-07-01",
         "resumo": "resumo estilo advogado explicando pro cliente — ver regra abaixo",
         "texto": "texto integral extraído, real, sem paráfrase — só uso interno, NUNCA vai pro alerta"
       }
     }
   }
   ```
   `arquivar: true` quando o movimento mostrar "Arquivado Definitivamente" — isso marca
   `ativo: false` no processo (não precisa mais monitorar).
   `documento` é opcional — só inclua se achou algo substantivo pra aquele processo.

   **Partes (polo_ativo/polo_passivo):** confira `store.getProcesso(numero)` antes de
   escrever — se `polo_ativo`/`polo_passivo` estiverem vazios (comum em processos
   criminais e trabalhistas, onde o DataJud omite as partes por LGPD), e você já viu
   os nomes reais na tela do jus.br (na aba Documentos/Movimentos, não no cabeçalho —
   o cabeçalho às vezes mostra "Nome da parte ocultada nos termos da Res. 121/2010 do
   CNJ", que é só um efeito de exibição, não significa ausência de dado), inclua
   `"polo_ativo"` e `"polo_passivo"` no script de ingestão junto com os movimentos.
   Nunca deixe a capa vazia se você já sabe quem são as partes de verdade.

   **Regra do `resumo` — é o que o usuário vai ler, capriche nisso:**
   Escreva como um advogado explicando pro cliente em 3-6 frases, tom direto e
   conversacional, sem juridiquês. Sempre diga:
   - o resultado prático (ganhou, perdeu, foi arquivado, ficou pendente de quê);
   - o porquê em uma frase simples (não recite a ementa);
   - se tem valor de dinheiro envolvido, dinheiro em risco, ou prazo, destaque isso;
   - se o processo não acabou, diga claramente o que falta acontecer.
   O campo `texto` (extração integral) existe só como registro interno de onde veio o
   resumo — **ele nunca deve ir pro `mensagem` do alerta nem aparecer pro usuário**. Já
   aconteceu de colar resumo + "--- Texto integral ---" + o texto bruto inteiro dentro
   do alerta — isso é exatamente o que não fazer; o usuário reclamou e teve que ser
   corrigido depois. O alerta mostra SÓ o `resumo`.

2. Escreva um script tsx efêmero que lê esse JSON e, pra cada entrada:
   - `store.getProcesso(numero)` — se não achar, o numero_cnj está errado, confira os
     dígitos (é fácil errar um dígito ao contar manualmente).
   - `store.hashesDoProcesso(processo.id)` pra saber quais já existem.
   - Gera hash de cada movimento com a função `hashMov` de `src/lib/movimento.ts` (importe a
     função; não copie a fórmula, ela já mudou duas vezes), usando
     `dataHora = "${data}T12:00:00.000Z"` (meio-dia UTC como convenção neutra pra
     movimentos sem horário exato — o jus.br não mostra horário na lista).
   - `store.inserirMovimentacoes(...)` só com os que não existem ainda (dedup automático
     por hash — rodar o script duas vezes é seguro, não duplica).
   - `store.atualizar("processos", processo.id, { ultimo_check, ultimo_erro: null,
     total_movimentacoes, ultima_movimentacao_em, ...(arquivar ? {ativo:false} : {}) })`.
   - Se tiver `documento`, `store.inserirAlertas([{ tipo: "nova_movimentacao",
     processo_id, documento_id: processo.documento_id, titulo, mensagem: resumo }])` —
     **`mensagem` é só o `resumo`, nunca concatene o `texto` integral aqui** — só se
     `inseridas.length > 0` (não duplica alerta em reruns).
3. Rode com `npx tsx --env-file=.env.local <script>.mts`.
4. Confira a saída: cada processo deve mostrar quantas movimentações novas entraram e
   qual ficou sendo a última data.
5. Apague o script `.mts` e o JSON temporários (`rm`) — não fazem parte do repositório,
   são só o meio de transporte pra essa sincronização pontual. `git status --short`
   deve voltar limpo depois.

## Passo 6a — trazer os documentos na íntegra para o sistema (v2.5)

Com o usuário logado, a aba **Documentos** do jus.br lista todas as peças visíveis para ele
(decisões, despachos, petições, certidões), no formato `<idCodex> - <tipo> - <nome>.<ext>`, agrupadas
pela data de juntada. Cada peça vai para a ficha do processo ("Documentos do processo"), com botões
Abrir e Baixar.

1. Na aba Documentos, monte a lista do processo com JS (só texto curto, nunca o conteúdo):
   `idCodex`, data de juntada (o cabeçalho do grupo acima do item) e tipo (o trecho depois do primeiro
   " - "). Compare com as peças que o sistema já tem (`store.listarArquivosDoProcesso(numero)`, campo
   `jusbr.idCodex`) e baixe só as que faltam.
2. Para cada peça que falta: clique no nome (no texto, não no ícone) → espere o visualizador
   carregar (mostra "Juntado em ..." e "N de M") → clique no ícone de download da barra do
   visualizador (o 2º ícone, à esquerda do título). O Chrome salva direto em `Downloads`, sem diálogo.
3. Escreva o manifesto JSON no scratchpad com o `Write`:
   `[{ "idCodex": "111912395", "numero": "<20 dígitos>", "juntada": "2026-11-18", "tipo": "Decisão" }]`
4. Importe: `npx tsx --env-file=.env.local scripts/importar-jusbr.mts <manifesto.json>`
   (sem flags = histórico, sem alerta e sem IA; `--alertar` para peça nova que mereça alerta; `--analisar`
   só com autorização, porque gasta API). Rodar de novo não duplica.
5. Não apague nada da pasta Downloads do usuário sem pedir.

O conteúdo do documento **não** passa pelo contexto (não use get_page_text para copiar HTML/PDF): o
arquivo vai do Chrome para Downloads e do disco para o sistema. Para ler e resumir uma decisão, continue
usando o passo 5.

## Passo 6b — registrar a conferência (obrigatório, v2.4)

Desde 29/11/2026 o jus.br é a **fonte principal** dos andamentos (o DataJud ficou só de reserva,
5h e 20h, porque recusa quase tudo do TJES/TJSP desde 17/11). O painel mostra "Situação das
fontes" com a data da última conferência e fica amarelo depois de 7 dias; o e-mail de segunda
lembra quando passar disso. Por isso, ao final de TODA conferência — mesmo sem novidade — rode:

```ts
await store.registrarConferenciaJusbr({
  processos: [/* numero_cnj (20 dígitos) de TODOS os processos comparados no jus.br, com ou sem novidade */],
  com_novidade: [/* numero_cnj dos que tiveram andamento novo gravado */],
  novas: /* total de andamentos inseridos */,
});
```

Isso grava um registro em `conferencias_jusbr` e marca `ultimo_check_jusbr` em cada processo
(aparece na ficha do processo como "Conferido no jus.br"). Não inclua processo que não apareceu
na busca do jus.br (sigilosos como 0006102-64.2023 e 5049205-32.2025) — ele não foi conferido.
Não mexa em `ultimo_check`: esse campo é do DataJud.

Dica de busca (nov/2026): a busca por **Número do Processo** é a mais confiável — na tela inicial
`/home` o campo já vem nesse modo; clique no campo, digite os 20 dígitos, clique em Buscar e leia
a linha com a regex `\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\s+\d{2}/\d{2}/\d{4}\s+\d{2}/\d{2}/\d{4}`
(processo, ajuizamento, último movimento). A busca por CNPJ da Bar Staff não retorna nada, e os
processos do TRT17 não aparecem no jus.br por CNPJ — mas ABREM pelo número (conferido em
18/12/2026) e entram na conferência como os outros. Para achar processo novo, busque por "CNPJ
da Parte" cada empresa cadastrada e compare com o sistema, inclusive com os inativos (um
processo arquivado pode ter sido reativado). Desde a v2.6 o robô do Diário também procura
processo novo pelo nome das empresas, mas só depois da primeira publicação. Se `/consulta` ficar em "Carregando", abra a
raiz do portal: se pedir login, peça ao usuário para logar (nunca logue por ele).

## Passo 7 — reportar pro usuário

Feche as abas do Chrome que não precisar mais (deixe a de consulta principal aberta,
caso o usuário queira olhar algo). Escreva um resumo curto e direto:
- Quantos processos bateram certinho vs. quantos precisaram de sincronização.
- Pra cada um que mudou: o que aconteceu de fato (não só "teve movimentação" — diga o
  resultado: ganhou, perdeu, foi arquivado, está pendente de quê).
- Destaque decisões que afetam dinheiro ou risco real (valores de causa, liminares,
  prazos) — isso é o que interessa de verdade pro usuário, não a lista burocrática de
  "Termo de Ciência".

## O que NÃO fazer

- Não logar na conta gov.br do usuário por ele.
- Não propor voltar a construir um agente automático/headless — já foi decidido que o
  fluxo é sempre manual, disparado pelo usuário, executado por você ao vivo.
- Não inventar texto de movimentação ou decisão — sempre o texto real extraído.
- Não usar heredoc do Bash pra gravar conteúdo com acentuação — use o `Write` tool.
- Não deixar scripts `.mts`/`.json` temporários no repositório depois de terminar.
- Não colar o texto integral do documento dentro do `mensagem` do alerta — o alerta
  leva só o resumo estilo advogado (passo 6). O texto integral é matéria-prima pra
  você escrever o resumo, não o produto final que o usuário vê.
