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
- **Três números**: alertas para ler, prazos e audiências anotados, processos ativos.
- **Prazos e audiências**: os próximos, por data, com quantos dias faltam.
- **O que mudou nos últimos 7 dias**: uma linha por processo com novidade, em linguagem simples e com o que fazer. Entram os atos da semana e os atos de até 14 dias que só chegaram ao sistema na semana (por exemplo, depois de uma conferência no jus.br).
- **Por empresa**: quantos processos ativos cada uma tem e se há alerta para ler.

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

Botões disponíveis (perfil administrador):
- **Consultar agora**: força uma nova checagem na fonte gratuita (DataJud).
- **Pausar/Retomar**: para de monitorar sem excluir o histórico.
- **Excluir**: remove o processo e tudo relacionado a ele (cuidado, não tem como desfazer).

Cadastrar um processo novo: informe o número CNJ (formato `0000000-00.0000.0.00.0000`) — o sistema busca sozinho tribunal, classe e movimentações na fonte gratuita.

## Importar PDF

Envie um ou mais PDFs (petições, citações, decisões, contratos). O sistema:
1. Extrai o texto e lê com IA (se a leitura por IA estiver configurada).
2. Identifica automaticamente o(s) número(s) de processo, as partes, o tipo de peça e um resumo.
3. Tenta vincular a um CPF/CNPJ do cadastro pelo conteúdo do documento (ou você escolhe manualmente).
4. Cadastra o processo se ele ainda não existir, ou completa dados que estavam faltando.

Se o documento pedir alguma providência (prazo, comparecimento), isso aparece destacado com ⚠️.

## Alertas

Lista tudo que o sistema achou de novo: movimentação nova, processo novo descoberto, documento importado, ou erro numa consulta. Marque como lido individualmente ou tudo de uma vez.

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
