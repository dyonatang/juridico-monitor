# Manual do Usuário — Jurídico Monitor

Guia simples de como usar o sistema no dia a dia. Para instalar e publicar o sistema, veja o [README.md](README.md) (parte técnica).

## O que o sistema faz

Acompanha processos judiciais de pessoas e empresas de um grupo: avisa quando sai uma movimentação nova, guarda os PDFs importantes (petições, decisões, citações) e explica em linguagem simples "como está" cada processo — como se fosse um advogado explicando pro cliente.

## Entrando no sistema

Acesse o endereço do site, informe usuário e senha. A sessão fica válida por 30 dias.

Existem dois perfis de usuário:
- **Administrador**: cadastra, edita e exclui tudo.
- **Leitura**: só consulta — não vê botões de alterar nada.

## Painel principal

Mostra só o que pede atenção, nesta ordem:
- **Fontes** em uma linha ("Fontes em dia · Diário há 6h · jus.br há 2 dias"). Clique em "detalhes" para ver cada fonte; o quadro já abre sozinho se um robô parar.
- **Três números**: alertas para ler, prazos e audiências anotados (vira **Para resolver** quando algum passou da data sem baixa), processos ativos.
- **Para resolver** (versão 2.12): o que passou da data e ninguém marcou como cumprido. Fica ali até receber baixa; antes sumia sozinho depois de 15 dias. O botão **Cumprido** dá baixa sem abrir o processo (só para quem pode alterar). Clicou errado? A baixa das últimas 24 horas aparece logo abaixo com **Reabrir**; depois disso, reabra na página do processo. Prazo de processo pausado não aparece.
- **Mensagem para o advogado** (versão 2.13): botão no fim do quadro "Para resolver" (ou de "Prazos e audiências", quando não há nada vencido). Abre um texto pronto com os prazos que passaram da data sem baixa e as datas que o sistema calculou e ainda precisam de confirmação. O texto usa só o que está anotado no sistema e junta todos os processos: se há mais de um advogado, apague o que não é dele. Dá para ajustar na própria caixa antes de copiar. O sistema não envia nada; quem manda é você.
- **Prazos e audiências**: os próximos, por data, com quantos dias faltam. O selo **estimado** quer dizer que a data foi calculada pelo sistema (veja "Prazos automáticos" abaixo).
- **O que mudou nos últimos 7 dias**: uma linha por processo com novidade, em linguagem simples e com o que fazer. Entram os atos da semana e os atos de até 14 dias que só chegaram ao sistema na semana (por exemplo, depois de uma conferência no jus.br).
- **Sem andamento registrado** (versão 2.14): uma linha com quantos processos estão há mais de 3 meses sem andamento nem publicação no Diário; clique para abrir a lista, do mais parado para o menos. Processo com prazo ou audiência à frente não entra, porque está esperando a data. A conta vale para o que chegou ao sistema: não quer dizer que algo esteja errado, serve para perguntar ao advogado. O botão **Mensagem para o advogado sobre os parados** monta o texto com os parados há mais de 6 meses. Processo sem nenhum andamento gravado (segredo de justiça) fica fora da lista e é citado no fim dela.
- **Por empresa**: quantos processos ativos cada uma tem, a **próxima data** (o prazo ou a audiência em aberto mais próximo; clique na data para abrir o processo) e a situação: alerta para ler e, em vermelho, quantos itens a empresa tem em "Para resolver" (versão 2.15). No celular o selo vermelho aparece embaixo do nome da empresa.

Os gráficos saíram do painel (versão 2.7). A fase de cada processo e o termômetro de risco ficam na página **Relatório IA**; a classificação de risco de cada processo, na página do próprio processo. O botão **"Sincronizar com jus.br"** abre o portal oficial do jus.br numa aba nova, pra você logar com sua própria conta gov.br — depois disso, peça no chat do Claude Code: `/sincronizar-jusbr` (veja o README, seção 9).

## CPFs / CNPJs

É o cadastro único de pessoas e empresas do grupo que o sistema acompanha. Para cada um:
- Tipo (CPF ou CNPJ), número, nome, apelido interno (ex.: nome fantasia).
- Pode vincular um CPF a um CNPJ (ex.: um sócio a uma empresa do grupo).
- O número aparece mascarado na tela por padrão (ex.: `123.***.***-01`) — clique em "mostrar" pra ver completo.

Clique num item pra ver todos os processos daquela pessoa/empresa.

## Processos

Cada processo tem uma "capa" (tribunal, classe, partes, valor da causa, situação) e, sempre que possível, um quadro **"Como está"** — o resumo em linguagem simples do andamento atual e do que falta acontecer.

Também tem uma seção de **Risco e provisão**: uma classificação (Provável / Possível / Remoto, nos termos contábeis do CPC 25) e um valor provisionado, que o administrador pode preencher pra acompanhar a exposição financeira do grupo.

### Prazos automáticos (versão 2.8)

Quando sai uma publicação no Diário com prazo para o nosso lado (ou para as duas partes), o sistema anota o prazo sozinho na página do processo e no painel. Funciona assim:
- A IA lê a publicação e diz quantos dias são e para quem. A **data** é calculada pelo sistema por regra fixa: dias úteis a partir da publicação, com os feriados nacionais e a suspensão de 20/12 a 20/01.
- Prazo para **pagar ou cumprir obrigação** (parcela de acordo, condenação) é contado em dias corridos, sem recesso.
- Quando a publicação é uma sentença ou decisão contra o nosso lado, o sistema anota também o prazo de recurso da lei (10 dias no juizado, 15 no cível, 8 no trabalhista), mesmo sem estar escrito no texto. Para embargos de declaração o prazo é menor: 5 dias úteis.
- Toda data calculada aparece com o selo **estimado**. **Confirme sempre com o advogado.** O sistema não conhece feriado local nem prazo em dobro (nesses casos a data real é depois da estimada). O ponto de atenção é o contrário: **se o advogado foi intimado antes, pelo sistema do tribunal ou em audiência, o prazo começou antes** do que o Diário indica, e a data real pode ser um ou dois dias antes da estimada.
- Audiência, perícia ou sessão com dia marcado no texto entra com o selo **do Diário**, sem cálculo.
- Não entram: prazo que é só da outra parte, prazo que começa em outro evento (por exemplo, "15 dias depois da contestação"), prazo em horas e prazo em dias de processo criminal.
- O sistema só vê o que sai no Diário. Citação que chega pelo Domicílio Judicial Eletrônico ou intimação pessoal não aparece aqui.

Na página do processo, cada prazo tem os botões: **Confirmar data** (tira o selo "estimado"; se o advogado deu outra data, corrija no campo ao lado antes de clicar), **Cumprido** (risca o prazo e tira do painel; dá para reabrir) e **Excluir**.

Botões disponíveis (perfil administrador):
- **Consultar agora**: força uma nova checagem na fonte gratuita (DataJud).
- **Pausar/Retomar**: para de monitorar sem excluir o histórico.
- **Excluir**: remove o processo e tudo relacionado a ele (cuidado, não tem como desfazer).

Cadastrar um processo novo: informe o número CNJ (formato `0000000-00.0000.0.00.0000`) — o sistema busca sozinho tribunal, classe e movimentações na fonte gratuita.

### Texto dos andamentos (versão 2.10)

A base do CNJ manda os andamentos em formato de sistema, por exemplo "Petição (outras): tipo_de_peticao" ou "de Instrução" com "Juiz(a): dirigida_por; designada: situacao_da_audiencia". A tela agora mostra em texto corrido: "Petição", "Audiência de Instrução: designada, dirigida por Juiz(a)", "Conclusão: para despacho". Só a exibição mudou; o que está gravado continua igual ao que o CNJ mandou.

Quando o CNJ manda o andamento sem nome mas com o tipo (por exemplo, o tipo da petição), a tela mostra o nome deduzido ("Petição", "Conclusão") com o aviso *nome deduzido pelo tipo, o CNJ não informou*. Vale conferir no jus.br se for importante.

Também deixaram de aparecer em dobro o andamento que o CNJ mandou duas vezes com as mesmas informações em outra ordem, e o "Andamento sem descrição no CNJ" sem código que caía no mesmo instante de um andamento com nome (era o mesmo ato repetido). Nada foi apagado do banco: a repetição só deixa de ser mostrada e de gerar aviso.

## Importar PDF

Envie um ou mais PDFs (petições, citações, decisões, contratos). O sistema:
1. Extrai o texto e lê com IA (se a leitura por IA estiver configurada).
2. Identifica automaticamente o(s) número(s) de processo, as partes, o tipo de peça e um resumo.
3. Tenta vincular a um CPF/CNPJ do cadastro pelo conteúdo do documento (ou você escolhe manualmente).
4. Cadastra o processo se ele ainda não existir, ou completa dados que estavam faltando.

Se o documento pedir alguma providência (prazo, comparecimento), isso aparece destacado com ⚠️.

## Alertas

Lista tudo que o sistema achou de novo: movimentação nova, processo novo descoberto, documento importado, ou erro numa consulta. Marque como lido individualmente ou tudo de uma vez.

### Andamento antigo não vira um alerta cada um (versão 2.9)

Às vezes a base do CNJ entrega de uma vez anos de histórico de um processo. Antes, cada andamento virava um alerta (chegaram a ser 138 de uma vez). Agora:

- **Andamento com até 60 dias** vira alerta próprio, como sempre.
- **Andamento com mais de 60 dias** entra em um único alerta com a etiqueta **histórico**, que diz quantos são e de que período. Se entre eles houver algo com cara de decisão (sentença, liminar, resultado de recurso, homologação, extinção, penhora), o alerta cita pelo nome e pela data. Audiências e intimações antigas são só contadas. Quando a decisão tem até um ano, o alerta aparece também no painel.
- **Exceção:** andamento de 60 a 120 dias que seja mais novo que tudo o que o sistema já tinha do processo ainda vira alerta próprio. É o caso de a consulta ter ficado parada do nosso lado.

O andamento em si é sempre gravado e aparece na linha do tempo do processo. O que mudou é só quantos avisos ele gera. Sentenças e intimações também chegam pelo Diário Oficial, que não passa por esse corte.

## Usuários (só administrador)

Cria, bloqueia/desbloqueia, exclui usuários e redefine senhas. Sempre precisa existir pelo menos um administrador ativo.

## Auditoria (só administrador)

Registro de quem visualizou ou alterou cada informação — processo, CPF/CNPJ, PDF — e quem fez cada cadastro, edição ou exclusão. Serve para rastrear acesso a informações sensíveis.

## Perguntas comuns

**O sistema atualiza sozinho?**
Em parte. São três fontes:
- **Diário Oficial (DJEN)** — automático, às 6h e às 18h. Traz o texto de decisões, intimações e prazos, em geral no mesmo dia. Desde a versão 2.6 também procura, uma vez por dia, processos que citem o nome das empresas cadastradas e ainda não estejam no sistema (aparece como alerta "Possível processo novo") e olha os processos inativos (publicação nova em processo arquivado vira alerta).
- **jus.br** — conferência manual, feita com o Claude quando você pede (exige o seu login). É a única fonte completa e em dia: petições, audiências marcadas e atos do cartório só aparecem por aqui.
- **Base do CNJ (DataJud)** — reserva automática, às 5h e às 20h. Recusa a maior parte das consultas e costuma chegar com semanas de atraso. Se o CNJ trocar a chave de acesso dessa base, aparece um alerta na tela pedindo a atualização.

O Diário não mostra tudo: um processo novo só é achado pelo nome depois da primeira publicação que cite a empresa, e só pelo nome de empresas (nome de pessoa traria homônimos). Citações e intimações das empresas chegam primeiro pelo Domicílio Judicial Eletrônico do CNJ, que este sistema não lê.

**Posso confiar 100% nos dados?**
Os dados vêm de fontes oficiais (DataJud/CNJ) ou de PDFs reais importados — nunca são inventados. Mesmo assim, esse sistema é uma ferramenta de apoio, não substitui acompanhamento por um advogado.

**Perdi a senha, e agora?**
Peça pra um administrador redefinir sua senha na tela de Usuários.
