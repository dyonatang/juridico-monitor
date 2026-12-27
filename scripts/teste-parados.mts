// Teste da lista de processos parados (src/lib/parados.ts).
// Roda com: npm run teste:parados   (não usa banco nem internet)
import { processosParados, tempoParado, diaEmBrasilia, DIAS_PARADO, DIAS_PARADO_MENSAGEM } from "../src/lib/parados";
import type { Processo, Prazo } from "../src/lib/types";

let falhas = 0;
const eq = (nome: string, obtido: unknown, esperado: unknown) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(ok ? "ok  " : "ERRO", nome, ok ? "" : `-> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`);
};

const HOJE = "2026-12-27";
const p = (id: string, ultima: string | null, extra: Partial<Processo> = {}) =>
  // created_at de propósito bem diferente: se a função devolver o campo errado, o teste pega.
  ({ id, ativo: true, ultima_movimentacao_em: ultima, created_at: "2020-01-01T12:00:00.000Z", proximos_prazos: null, ...extra }) as unknown as Processo;
const prazo = (data: string, cumprido_em: string | null = null) => ({ id: "z", data, descricao: "x", created_at: "", cumprido_em }) as Prazo;
/** id | dia da última atividade | dias | de onde veio */
const ver = (r: ReturnType<typeof processosParados>) => ({ parados: r.parados.map((x) => `${x.processo.id}|${x.ultimo}|${x.dias}|${x.fonte}`), semDados: r.semDados.map((x) => x.id) });
const pubs = (o: Record<string, string>) => new Map(Object.entries(o));

eq("o corte da lista é de 90 dias", DIAS_PARADO, 90);
eq("o corte da mensagem é de 180 dias", DIAS_PARADO_MENSAGEM, 180);

eq(
  "ordena do mais parado para o menos, devolve o dia do andamento e separa quem não tem dado",
  ver(processosParados([p("recente", "2026-12-01T12:00:00.000Z"), p("b", "2026-06-10T12:00:00.000Z"), p("a", "2021-12-31T12:00:00.000Z"), p("sigiloso", null), p("lixo", "sem data")], HOJE)),
  { parados: ["a|2021-12-31|1822|andamento", "b|2026-06-10|200|andamento"], semDados: ["sigiloso", "lixo"] },
);
eq("90 dias exatos entra", ver(processosParados([p("x", "2026-09-28T12:00:00.000Z")], HOJE)).parados, ["x|2026-09-28|90|andamento"]);
eq("89 dias não entra", ver(processosParados([p("x", "2026-09-29T12:00:00.000Z")], HOJE)).parados, []);
eq("processo pausado fica de fora das duas listas", ver(processosParados([p("x", "2020-01-01T12:00:00.000Z", { ativo: false }), p("y", null, { ativo: false })], HOJE)), { parados: [], semDados: [] });
eq("data perto no futuro não é parado", ver(processosParados([p("x", "2027-01-05T12:00:00.000Z")], HOJE)).parados, []);
eq("data bem longe no futuro também não (a conta não pode ser em módulo)", ver(processosParados([p("x", "2027-12-27T12:00:00.000Z")], HOJE)).parados, []);

// ---- dias de calendário em Brasília, não blocos de 24 horas
eq("andamento às 23h30 de Brasília conta no dia de Brasília", diaEmBrasilia("2026-07-01T02:30:00.000Z"), "2026-06-30");
eq("data sem hora já é um dia", diaEmBrasilia("2026-06-30"), "2026-06-30");
eq("data ilegível", diaEmBrasilia("lixo"), null);
eq("180 dias de calendário valem o dia inteiro, qualquer que seja a hora do andamento", ver(processosParados([p("m", "2026-06-30T03:10:00.000Z"), p("n", "2026-07-01T02:59:00.000Z")], HOJE)).parados, ["m|2026-06-30|180|andamento", "n|2026-06-30|180|andamento"]);

// ---- publicação do Diário conta como atividade
eq(
  "publicação mais nova que o andamento passa a valer",
  ver(processosParados([p("a", "2026-06-10T12:00:00.000Z"), p("b", "2026-06-10T12:00:00.000Z"), p("c", "2026-06-10T12:00:00.000Z")], HOJE, pubs({ a: "2026-12-26", b: "2026-09-01", c: "2026-01-15" }))),
  { parados: ["c|2026-06-10|200|andamento", "b|2026-09-01|117|publicacao"], semDados: [] },
);
eq("publicação no mesmo dia do andamento: vale o andamento", ver(processosParados([p("a", "2026-06-10T12:00:00.000Z")], HOJE, pubs({ a: "2026-06-10" }))).parados, ["a|2026-06-10|200|andamento"]);
eq("sem andamento gravado continua em semDados mesmo com publicação", ver(processosParados([p("s", null)], HOJE, pubs({ s: "2026-01-10" }))), { parados: [], semDados: ["s"] });

// ---- quem espera uma data marcada não é parado
eq("com audiência à frente não é parado", ver(processosParados([p("a", "2026-06-10T12:00:00.000Z", { proximos_prazos: [prazo("2027-03-09")] })], HOJE)).parados, []);
eq("prazo para hoje ainda conta como à frente", ver(processosParados([p("a", "2026-06-10T12:00:00.000Z", { proximos_prazos: [prazo(HOJE)] })], HOJE)).parados, []);
eq("prazo futuro já cumprido não segura", ver(processosParados([p("a", "2026-06-10T12:00:00.000Z", { proximos_prazos: [prazo("2027-03-09", "2026-12-01T12:00:00.000Z")] })], HOJE)).parados, ["a|2026-06-10|200|andamento"]);
eq("prazo vencido em aberto não segura", ver(processosParados([p("a", "2026-06-10T12:00:00.000Z", { proximos_prazos: [prazo("2026-11-19")] })], HOJE)).parados, ["a|2026-06-10|200|andamento"]);

eq("corte informado na chamada", ver(processosParados([p("a", "2026-06-10T12:00:00.000Z"), p("b", "2026-08-01T12:00:00.000Z")], HOJE, new Map(), 180)).parados, ["a|2026-06-10|200|andamento"]);

eq("93 dias", tempoParado(93), "3 meses");
eq("59 dias fica em dias", tempoParado(59), "59 dias");
eq("60 dias já é em meses", tempoParado(60), "2 meses");
eq("265 dias", tempoParado(265), "8 meses");
eq("364 dias ainda não é 1 ano nem 12 meses", tempoParado(364), "11 meses");
eq("365 dias", tempoParado(365), "1 ano");
eq("400 dias", tempoParado(400), "1 ano e 1 mês");
eq("425 dias", tempoParado(425), "1 ano e 2 meses");
eq("729 dias não vira 1 ano e 12 meses", tempoParado(729), "1 ano e 11 meses");
eq("730 dias", tempoParado(730), "2 anos");
eq("1822 dias", tempoParado(1822), "4 anos e 11 meses");

console.log(falhas ? `\n${falhas} caso(s) com erro` : "\ntodos os casos passaram");
process.exit(falhas ? 1 : 0);
