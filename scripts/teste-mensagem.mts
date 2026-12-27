// Teste do texto "Mensagem para o advogado" (src/lib/mensagem-advogado.ts).
// Roda com: npm run teste:mensagem   (não usa banco nem internet)
//
// Cada cenário compara o texto INTEIRO, letra por letra: a mensagem vai para o advogado, então
// qualquer frase a mais, número trocado ou aviso no item errado tem de derrubar o teste.
import { mensagemParaAdvogado } from "../src/lib/mensagem-advogado";

let falhas = 0;
const eq = (nome: string, obtido: unknown, esperado: unknown) => {
  const ok = obtido === esperado;
  if (!ok) falhas++;
  console.log(ok ? "ok  " : "ERRO", nome, ok ? "" : `\n--- obtido ---\n${obtido}\n--- esperado ---\n${esperado}\n`);
};

const HOJE = "2026-12-27";
const venc = { data: "2026-11-19", descricao: "Acordo: pagar 2ª parcela\n(R$ 3.000)", processo: "Ação trabalhista — Fulano x Empresa", numero: "0001165-51.2026.5.17.0009" };
const vencEst = { data: "2026-12-15", descricao: "Apresentar o rol de testemunhas", estimado: true, base: "não deve aparecer no bloco de vencidos", processo: null, numero: "5014145-03.2022.8.08.0035" };
const futuroEst = { data: "2027-01-20", descricao: "Contestar", estimado: true, base: "15 dias úteis da publicação de 10/12/2026", processo: "Ação cível — A x B", numero: "5000000-00.2026.8.08.0035" };
const futuroEstSemBase = { data: "2027-02-01", descricao: "Réplica", estimado: true, processo: "Ação cível —\n C x D", numero: "5000001-00.2026.8.08.0035" };
// 06/04/2026 às 22h30 em Brasília: em UTC já é dia 07.
const parado = { processo: "Execução — A x C", numero: "0000001-11.2018.8.08.0035", ultimo: "2026-04-07T01:30:00.000Z", dias: 265 };
const paradoPub = { processo: null, numero: "0000002-22.2019.8.08.0035", ultimo: "2026-06-10", dias: 200, fonte: "publicacao" as const };

eq("sem nada em aberto não há mensagem", mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [], aConfirmar: [] }), null);
eq("sem nada, com lista de parados vazia", mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [], aConfirmar: [], parados: [] }), null);

eq(
  "os três blocos",
  mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [venc, vencEst], aConfirmar: [futuroEst, futuroEstSemBase], parados: [parado] }),
  `Olá! Segue o que está em aberto no meu controle dos processos, em 27/12/2026.

*Passou da data e ainda está em aberto aqui (2):*
1. 19/11/2026 · Acordo: pagar 2ª parcela (R$ 3.000)
   Processo 0001165-51.2026.5.17.0009 (Ação trabalhista — Fulano x Empresa)
2. 15/12/2026 · Apresentar o rol de testemunhas (data calculada pelo sistema, não confirmada)
   Processo 5014145-03.2022.8.08.0035

*Datas que o sistema calculou a partir do Diário, para confirmar se estão certas (2):*
1. 20/01/2027 · Contestar
   Processo 5000000-00.2026.8.08.0035 (Ação cível — A x B)
   Como foi calculada: 15 dias úteis da publicação de 10/12/2026
2. 01/02/2027 · Réplica
   Processo 5000001-00.2026.8.08.0035 (Ação cível — C x D)

*Sem andamento registrado há mais tempo (1):*
1. Processo 0000001-11.2018.8.08.0035 (Execução — A x C)
   Último andamento que tenho: 06/04/2026 (265 dias)

Pode me dizer como está cada item e se há algo a fazer para os processos parados andarem? Obrigado.`,
);

eq(
  "só vencidos",
  mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [venc], aConfirmar: [] }),
  `Olá! Segue o que está em aberto no meu controle dos processos, em 27/12/2026.

*Passou da data e ainda está em aberto aqui (1):*
1. 19/11/2026 · Acordo: pagar 2ª parcela (R$ 3.000)
   Processo 0001165-51.2026.5.17.0009 (Ação trabalhista — Fulano x Empresa)

Pode me dizer como está cada item? Obrigado.`,
);

eq(
  "só datas a confirmar (painel sem vencidos)",
  mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [], aConfirmar: [futuroEst] }),
  `Olá! Segue o que está em aberto no meu controle dos processos, em 27/12/2026.

*Datas que o sistema calculou a partir do Diário, para confirmar se estão certas (1):*
1. 20/01/2027 · Contestar
   Processo 5000000-00.2026.8.08.0035 (Ação cível — A x B)
   Como foi calculada: 15 dias úteis da publicação de 10/12/2026

Pode me dizer como está cada item? Obrigado.`,
);

eq(
  "só parados",
  mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [], aConfirmar: [], parados: [parado] }),
  `Olá! Segue o que está em aberto no meu controle dos processos, em 27/12/2026.

*Sem andamento registrado há mais tempo (1):*
1. Processo 0000001-11.2018.8.08.0035 (Execução — A x C)
   Último andamento que tenho: 06/04/2026 (265 dias)

Pode me dizer se há algo a fazer para os processos parados andarem? Obrigado.`,
);

eq(
  "parado cuja última atividade é uma publicação do Diário",
  mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [], aConfirmar: [], parados: [parado, paradoPub] }),
  `Olá! Segue o que está em aberto no meu controle dos processos, em 27/12/2026.

*Sem andamento registrado há mais tempo (2):*
1. Processo 0000001-11.2018.8.08.0035 (Execução — A x C)
   Último andamento que tenho: 06/04/2026 (265 dias)
2. Processo 0000002-22.2019.8.08.0035
   Última publicação no Diário que tenho: 10/06/2026 (200 dias)

Pode me dizer se há algo a fazer para os processos parados andarem? Obrigado.`,
);

eq(
  "o mesmo item vencido nas duas listas sai uma vez só, em vencidos",
  mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [vencEst], aConfirmar: [vencEst] }),
  `Olá! Segue o que está em aberto no meu controle dos processos, em 27/12/2026.

*Passou da data e ainda está em aberto aqui (1):*
1. 15/12/2026 · Apresentar o rol de testemunhas (data calculada pelo sistema, não confirmada)
   Processo 5014145-03.2022.8.08.0035

Pode me dizer como está cada item? Obrigado.`,
);

eq("data a confirmar que é hoje continua a confirmar", mensagemParaAdvogado({ hojeISO: HOJE, vencidos: [], aConfirmar: [{ ...futuroEst, data: HOJE, base: null }] })?.split("\n")[3], "1. 27/12/2026 · Contestar");

eq(
  "dado estranho não deforma o texto: sinais do WhatsApp, descrição vazia, nome só com espaços",
  mensagemParaAdvogado({
    hojeISO: HOJE,
    vencidos: [
      { data: "2026-12-01", descricao: "Pagar *multa* de ~10%~ `já`", processo: "  ", numero: "1111111-11.2026.8.08.0035" },
      { data: "2026-12-02", descricao: "   ", processo: "Ação *x*", numero: "2222222-22.2026.8.08.0035" },
      { data: "2026-12-03", descricao: undefined as unknown as string, processo: null, numero: "3333333-33.2026.8.08.0035" },
    ],
    aConfirmar: [],
  }),
  `Olá! Segue o que está em aberto no meu controle dos processos, em 27/12/2026.

*Passou da data e ainda está em aberto aqui (3):*
1. 01/12/2026 · Pagar multa de 10% já
   Processo 1111111-11.2026.8.08.0035
2. 02/12/2026 · (sem descrição anotada)
   Processo 2222222-22.2026.8.08.0035 (Ação x)
3. 03/12/2026 · (sem descrição anotada)
   Processo 3333333-33.2026.8.08.0035

Pode me dizer como está cada item? Obrigado.`,
);

console.log(falhas ? `\n${falhas} caso(s) com erro` : "\ntodos os casos passaram");
process.exit(falhas ? 1 : 0);
