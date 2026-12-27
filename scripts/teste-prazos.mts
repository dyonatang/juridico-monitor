/**
 * Teste da conta de prazos (src/lib/prazos.ts). Não usa banco nem IA.
 *   npx tsx scripts/teste-prazos.mts
 * Os resultados esperados foram calculados À MÃO, com calendário, em 27/12/2026: parte por quem
 * escreveu a regra e parte por um revisor independente. Rode sempre que mexer em prazos.ts.
 */
import { contaNoPrazo, diaValido, normalizarPrazoLido, pareceCriminal, prazosDaPublicacao, temCarnavalPorLei, temExpediente, vencimento, type PrazoLido } from "../src/lib/prazos";

let falhas = 0;
function eq(nome: string, obtido: unknown, esperado: unknown) {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(ok ? "ok  " : "ERRO", nome, ok ? "" : `→ obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`);
}
const fim = (d: string, n: number, c: "uteis" | "corridos" = "uteis", carnaval = false) => vencimento(d, n, c, { carnaval }).fim;

// ---- casos reais do grupo
eq("Plaza: sentença no Diário de sex 18/12/2026, 10 úteis", vencimento("2026-12-18", 10), { publicacao: "2027-01-07", inicio: "2027-01-21", fim: "2027-02-03" });
eq("EDP: Diário de qui 05/11/2026, 15 úteis (20/11 feriado)", fim("2026-11-05", 15), "2026-11-30");

// ---- dias úteis, semana comum e feriados nacionais
eq("seg 05/10/2026, 5 úteis (12/10 feriado)", vencimento("2026-10-05", 5), { publicacao: "2026-10-06", inicio: "2026-10-07", fim: "2026-10-14" });
eq("sex 06/03/2026, 1 útil: publica seg, conta ter", vencimento("2026-03-06", 1), { publicacao: "2026-03-09", inicio: "2026-03-10", fim: "2026-03-10" });
eq("seg 01/03/2027, 15 úteis", fim("2027-03-01", 15), "2027-03-23");
eq("sex 05/03/2027, 5 úteis", fim("2027-03-05", 5), "2027-03-15");
eq("véspera de Tiradentes: ter 20/04/2027, 15 úteis", fim("2027-04-20", 15), "2027-05-13");
eq("véspera de 20/11: qui 19/11/2026, 10 úteis", fim("2026-11-19", 10), "2026-12-07");
eq("Semana Santa: seg 22/03/2027, 10 úteis", fim("2027-03-22", 10), "2027-04-07");
eq("Semana Santa: qui 25/03/2027, 15 úteis", fim("2027-03-25", 15), "2027-04-19");

// ---- Carnaval (08 e 09/02/2027): feriado só na Justiça do Trabalho e Federal
eq("Carnaval trabalhista: qui 04/02/2027, 8 úteis", fim("2027-02-04", 8, "uteis", true), "2027-02-19");
eq("Carnaval estadual (dia útil): qui 04/02/2027, 8 úteis", fim("2027-02-04", 8), "2027-02-17");
eq("Carnaval trabalhista: sex 05/02/2027, 15 úteis", fim("2027-02-05", 15, "uteis", true), "2027-03-03");
eq("Carnaval estadual: sex 05/02/2027, 15 úteis", fim("2027-02-05", 15), "2027-03-01");
eq("seg de Carnaval sem expediente no trabalhista", temExpediente("2027-02-08", { carnaval: true }), false);
eq("seg de Carnaval é dia útil no estadual", temExpediente("2027-02-08"), true);
eq("quarta de cinzas conta", temExpediente("2027-02-10", { carnaval: true }), true);
eq("Sexta-feira Santa 2027 (26/03)", temExpediente("2027-03-26"), false);
eq("Sexta-feira Santa 2026 (03/04)", temExpediente("2026-04-03"), false);
eq("ramo trabalhista pelo número", temCarnavalPorLei("00010632020265170012"), true);
eq("ramo estadual pelo número", temCarnavalPorLei("50197793820268080035"), false);

// ---- recesso (20/12 a 06/01) e suspensão (20/12 a 20/01)
eq("21/12 é recesso", temExpediente("2026-12-21"), false);
eq("06/01 é recesso", temExpediente("2027-01-06"), false);
eq("07/01 tem expediente", temExpediente("2027-01-07"), true);
eq("07/01 não conta prazo", contaNoPrazo("2027-01-07"), false);
eq("20/01 não conta prazo", contaNoPrazo("2027-01-20"), false);
eq("21/01 conta prazo", contaNoPrazo("2027-01-21"), true);
eq("seg 21/12/2026, 10 úteis: publica 07/01, conta de 21/01", vencimento("2026-12-21", 10), { publicacao: "2027-01-07", inicio: "2027-01-21", fim: "2027-02-03" });
eq("ter 05/01/2027, 8 úteis", vencimento("2027-01-05", 8), { publicacao: "2027-01-07", inicio: "2027-01-21", fim: "2027-02-01" });
eq("sex 08/01/2027, 15 úteis (trabalhista)", vencimento("2027-01-08", 15, "uteis", { carnaval: true }), { publicacao: "2027-01-11", inicio: "2027-01-21", fim: "2027-02-12" });
eq("sex 08/01/2027, 15 úteis (estadual)", fim("2027-01-08", 15), "2027-02-10");
eq("qua 20/01/2027, 15 úteis (trabalhista)", vencimento("2027-01-20", 15, "uteis", { carnaval: true }), { publicacao: "2027-01-21", inicio: "2027-01-22", fim: "2027-02-15" });
eq("qua 20/01/2027, 15 úteis (estadual)", fim("2027-01-20", 15), "2027-02-11");
eq("ter 19/01/2027, 15 úteis (trabalhista)", vencimento("2027-01-19", 15, "uteis", { carnaval: true }), { publicacao: "2027-01-20", inicio: "2027-01-21", fim: "2027-02-12" });
eq("qui 17/12/2026, 15 úteis (trabalhista)", vencimento("2026-12-17", 15, "uteis", { carnaval: true }), { publicacao: "2026-12-18", inicio: "2027-01-21", fim: "2027-02-12" });
eq("15 úteis atravessando 20/12: seg 07/12/2026", fim("2026-12-07", 15), "2027-01-29");
eq("15 úteis atravessando 20/12: qui 10/12/2026", fim("2026-12-10", 15), "2027-02-03");

// ---- dias corridos (prazo material): conta seca, sem recesso nem suspensão
eq("seg 05/10/2026, 10 corridos", vencimento("2026-10-05", 10, "corridos"), { publicacao: "2026-10-06", inicio: "2026-10-07", fim: "2026-10-16" });
eq("seg 01/03/2027, 30 corridos", fim("2027-03-01", 30, "corridos"), "2027-04-01");
eq("corridos com fim em domingo vai para segunda", fim("2027-03-01", 5, "corridos"), "2027-03-08");
eq("corridos com fim em domingo + feriado", fim("2026-10-07", 3, "corridos"), "2026-10-13");
eq("corridos com fim no recesso NÃO espera 21/01: ter 01/12/2026, 30 corridos", fim("2026-12-01", 30, "corridos"), "2027-01-04");
eq("corridos atravessando o recesso: qui 10/12/2026, 60 corridos", fim("2026-12-10", 60, "corridos"), "2027-02-09");
eq("corridos publicados no recesso não esperam 07/01: seg 21/12/2026, 5 corridos", vencimento("2026-12-21", 5, "corridos"), { publicacao: "2026-12-22", inicio: "2026-12-23", fim: "2026-12-28" });

// ---- datas
eq("30/02 não é dia", diaValido("2027-02-30"), false);
eq("31/04 não é dia", diaValido("2027-04-31"), false);
eq("formato brasileiro não passa", diaValido("09/03/2027"), false);
eq("29/02/2028 é dia", diaValido("2028-02-29"), true);

// ---- o que vem da IA
const bruto = { para: "nosso_lado", o_que: "contestar", tipo: "prazo_em_dias", dias: 15, contagem: "uteis", inicio: "intimacao", data: null, hora: null, fonte: "texto" };
eq("valor com acento e maiúscula é aceito", normalizarPrazoLido({ ...bruto, contagem: "Úteis", para: "Nosso lado", inicio: "Intimação" }), { ...bruto });
eq("quem desconhecido vira indefinido", normalizarPrazoLido({ ...bruto, para: "o réu" })?.para, "indefinido");
eq("início desconhecido vira outro_evento (não gera data)", normalizarPrazoLido({ ...bruto, inicio: "da audiência" })?.inicio, "outro_evento");
eq("tipo desconhecido é descartado", normalizarPrazoLido({ ...bruto, tipo: "prazo_em_horas" }), null);
eq("dias fora da faixa viram null", normalizarPrazoLido({ ...bruto, dias: 0 })?.dias, null);
eq("hora inválida vira null", normalizarPrazoLido({ ...bruto, tipo: "data_marcada", data: "2027-03-09", hora: "25:99" })?.hora, null);
eq("hora com segundos é aceita", normalizarPrazoLido({ ...bruto, tipo: "data_marcada", data: "2027-03-09", hora: "14:10:00" })?.hora, "14:10");
eq("data que não existe vira null", normalizarPrazoLido({ ...bruto, tipo: "data_marcada", data: "2027-02-30" })?.data, null);

eq("'dias corridos' por extenso é corridos", normalizarPrazoLido({ ...bruto, contagem: "dias corridos" })?.contagem, "corridos");
eq("'desta intimação' é intimacao", normalizarPrazoLido({ ...bruto, inicio: "desta intimação" })?.inicio, "intimacao");
eq("'publicacao' é intimacao", normalizarPrazoLido({ ...bruto, inicio: "publicacao" })?.inicio, "intimacao");
eq("'lei (CPC)' é lei", normalizarPrazoLido({ ...bruto, fonte: "lei (CPC)" })?.fonte, "lei");
eq("'as duas partes' é ambos", normalizarPrazoLido({ ...bruto, para: "as duas partes" })?.para, "ambos");

// ---- processo criminal (não gera prazo em dias)
const crim = (classe: string | null, orgao_julgador: string | null, assunto: string | null = null) => pareceCriminal({ classe, orgao_julgador, assunto });
eq("ação penal é criminal", crim("Ação Penal - Procedimento Ordinário", "2ª Vara Criminal de Vila Velha"), true);
eq("vara criminal é criminal", crim(null, "1ª Vara Criminal de Vitória"), true);
eq("juizado cível e criminal NÃO é criminal", crim("Procedimento do Juizado Especial Cível", "Juizado Especial Cível e Criminal de Viana"), false);
eq("juizado cível, criminal e fazenda NÃO é criminal", crim("Procedimento do Juizado Especial Cível", "1º Juizado Especial Cível, Criminal e da Fazenda Pública de Aracruz"), false);
eq("assunto 'Cláusula Penal' NÃO é criminal", crim("Procedimento Comum Cível", "3ª Vara Cível de Vila Velha", "Cláusula Penal"), false);
eq("termo circunstanciado em juizado misto é criminal", crim("Termo Circunstanciado", "Juizado Especial Cível e Criminal de Viana"), true);
eq("habeas corpus cível NÃO é criminal", crim("Habeas Corpus Cível", "5ª TURMA RECURSAL"), false);
eq("habeas corpus criminal é criminal", crim("Habeas Corpus Criminal", "2ª Câmara Criminal"), true);
eq("trabalhista não é criminal", crim("Ação Trabalhista - Rito Ordinário", "12ª Vara do Trabalho de Vitória"), false);

// ---- o que vira prazo no processo
const pub = { id: "abc", data_disponibilizacao: "2026-11-23" };
const l = (x: Partial<PrazoLido>): PrazoLido => ({ para: "nosso_lado", o_que: "apresentar o rol de testemunhas.", tipo: "prazo_em_dias", dias: 15, contagem: "uteis", inicio: "intimacao", data: null, hora: null, fonte: "texto", ...x });
const lista = [
  l({ para: "ambos" }),
  l({ para: "outra_parte", dias: 30 }),
  l({ inicio: "outro_evento" }),
  l({ dias: null }),
  l({ o_que: "audiência de instrução", para: "ambos", tipo: "data_marcada", dias: null, contagem: null, data: "2027-03-09", hora: "14:10" }),
  l({ o_que: "perícia", tipo: "data_marcada", dias: null, contagem: null, data: null }),
  l({ o_que: "recorrer da sentença", fonte: "lei", para: "ambos", dias: 10 }),
  l({ o_que: "recorrer da sentença (recurso inominado)", fonte: "lei", dias: 10 }),
];
const g = prazosDaPublicacao(pub, lista, "2026-12-27T00:00:00.000Z");
eq(
  "só entram: prazo comum, audiência e recurso do nosso lado",
  g.map((x) => [x.id, x.data, x.descricao, x.estimado]),
  [
    ["pub_abc_0", "2026-12-15", "Apresentar o rol de testemunhas (vale para as duas partes)", true],
    ["pub_abc_4", "2027-03-09", "Audiência de instrução às 14h10 (vale para as duas partes)", false],
    ["pub_abc_7", "2026-12-08", "Recorrer da sentença (recurso inominado)", true],
  ],
);
eq("processo criminal: só a data marcada entra", prazosDaPublicacao(pub, lista, "x", { criminal: true }).map((x) => x.id), ["pub_abc_4"]);
eq("publicação com data inválida não gera nada (e não derruba o lote)", prazosDaPublicacao({ id: "z", data_disponibilizacao: "23/11/2026" }, lista, "x"), []);
eq("nenhum campo undefined (o Firestore recusa)", g.every((x) => Object.values(x).every((v) => v !== undefined)), true);

console.log(falhas ? `\n${falhas} FALHA(S)` : "\ntodos os casos passaram");
process.exit(falhas ? 1 : 0);
