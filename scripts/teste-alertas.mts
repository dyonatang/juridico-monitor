// Teste da regra "qual andamento novo vira alerta próprio" (src/lib/movimento.ts).
// Roda com: npm run teste:alertas   (não usa banco nem internet)
import { ehAlertaDeHistorico, resumoDeHistorico, separarPorIdade, tipoDeAto, TITULO_HISTORICO } from "../src/lib/movimento";

let falhas = 0;
const eq = (nome: string, obtido: unknown, esperado: unknown) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(ok ? "ok  " : "ERRO", nome, ok ? "" : `-> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`);
};

// "Agora" fixo: 27/12/2026, 9h em Brasília.
const AGORA = Date.parse("2026-12-27T12:00:00.000Z");
const m = (data_hora: string) => ({ data_hora });
const lado = (data: string, ultimoConhecido?: string | null) => (separarPorIdade([m(data)], AGORA, ultimoConhecido).recentes.length ? "alerta" : "resumo");

// ---- corte de 60 dias (28/10/2026 é o 60º dia antes de 27/12/2026)
eq("ato de ontem vira alerta", lado("2026-12-26T15:00:00.000Z"), "alerta");
eq("ato de 40 dias vira alerta", lado("2026-11-17T15:00:00.000Z"), "alerta");
eq("60 dias exatos ainda vira alerta", lado("2026-10-28T12:00:00.000Z"), "alerta");
eq("60 dias e uma hora já é histórico", lado("2026-10-28T11:00:00.000Z"), "resumo");
eq("ato de 2019 é histórico", lado("2019-06-03T14:00:00.000Z"), "resumo");
eq("cópia do jus.br (meio-dia UTC) de 59 dias vira alerta", lado("2026-10-29T12:00:00.000Z"), "alerta");

// ---- na dúvida, avisa
eq("data ilegível vira alerta", lado("lixo"), "alerta");
eq("data vazia vira alerta", lado(""), "alerta");
eq("data no futuro vira alerta", lado("2027-01-05T12:00:00.000Z"), "alerta");
eq("data em dd/mm/aaaa não é lida como mm/dd: vira alerta", lado("05/12/2026"), "alerta");

// ---- continuação: ato mais novo que tudo o que o sistema tinha, até 120 dias
const ULTIMO = "2026-09-15T12:00:00.000Z";
eq("68 dias, mais novo que o último conhecido: alerta (o atraso foi nosso)", lado("2026-10-20T14:00:00.000Z", ULTIMO), "alerta");
eq("68 dias, mas anterior ao último conhecido: histórico", lado("2026-10-20T14:00:00.000Z", "2026-11-30T12:00:00.000Z"), "resumo");
eq("68 dias, sem último conhecido: histórico", lado("2026-10-20T14:00:00.000Z", null), "resumo");
eq("120 dias exatos, continuação: alerta", lado("2026-08-29T12:00:00.000Z", "2026-08-01T12:00:00.000Z"), "alerta");
eq("121 dias, continuação: histórico (senão a carga de histórico volta a virar rajada)", lado("2026-08-28T11:00:00.000Z", "2026-08-01T12:00:00.000Z"), "resumo");
eq("mesmo instante do último conhecido não é continuação", lado("2026-10-20T14:00:00.000Z", "2026-10-20T14:00:00.000Z"), "resumo");

// ---- uma carga misturada
const carga = separarPorIdade(
  ["2026-12-20T10:00:00.000Z", "2026-11-17T10:00:00.000Z", "2026-10-20T10:00:00.000Z", "2026-03-02T10:00:00.000Z", "2019-06-03T10:00:00.000Z", "2019-06-04T10:00:00.000Z"].map(m),
  AGORA,
  ULTIMO,
);
eq("carga misturada: 3 alertas e 3 no resumo", [carga.recentes.length, carga.antigos.length], [3, 3]);

// ---- que tipo de ato é (nomes reais da base do CNJ e do jus.br, conferidos em 27/12/2026)
const tipo = (descricao: string, complemento: string | null = null) => tipoDeAto({ descricao, complemento });
for (const d of [
  "Sentença", "[G1] Procedência em Parte", "Improcedência", "Procedência em parte do pedido e improcedência do pedido contraposto", "Julgamento", "Julgamento em Diligência",
  "Antecipação de tutela", "Liminar", "Homologação de Transação", "Homologação de Decisão de Juiz Leigo", "Outras Decisões", "Por decisão judicial", "Mérito",
  "Provimento", "Não-Provimento", "[G2] Provimento em Parte", "Não Conhecimento de recurso", "Negação de seguimento",
  "Acolhimento de Embargos de Declaração", "Não-Acolhimento de Embargos de Declaração", "Desistência", "Indeferimento da petição inicial", "Deferimento",
  "Incompetência", "Decretação de revelia", "Arrematação", "Adjudicação", "Penhora", "Decadência ou perempção", "Abandono da causa", "Ausência de pressupostos processuais",
  "Extinção da execução ou do cumprimento da sentença", "Trânsito em julgado", "Transitado em Julgado em 13/02/2023", "Julgado procedente em parte o pedido",
  "Extinto o processo por ausência do autor à audiência", "Concedida em parte a Antecipação de Tutela", "Publicado DESPACHO / DECISÃO em 14/11/2025", "Publicado ementa / acórdão em 24/09/2026",
]) eq(`decisão: ${d}`, tipo(d), "decisao");
eq("decisão: expedição de documento do tipo Sentença", tipo("Expedição de documento", "Sentença: tipo_de_documento"), "decisao");
eq("decisão: documento do tipo Acórdão", tipo("[G2] Documento", "Acórdão: tipo_de_documento"), "decisao");
eq("decisão: expedição de alvará", tipo("Expedição de documento", "Alvará: tipo_de_documento"), "decisao");
eq("decisão: andamento sem nome cujo documento é Sentença", tipo("[G1] Andamento sem descrição no CNJ (consulte o jus.br)", "Sentença: tipo_de_documento"), "decisao");
eq("rotina: andamento sem nome cujo documento é Certidão", tipo("Andamento sem descrição no CNJ (consulte o jus.br)", "Certidão: tipo_de_documento"), "rotina");
eq("sem nome com Sentença é citado no resumo como documento", resumoDeHistorico([{ data_hora: "2026-09-01T14:00:00.000Z", descricao: "Andamento sem descrição no CNJ (consulte o jus.br)", complemento: "Sentença: tipo_de_documento" }], "datajud", AGORA).mensagem.includes("01/09/2026 Documento (Sentença)"), true);
for (const d of [
  "de Conciliação", "[JE] de Instrução e Julgamento", "Preliminar", "Audiência Una designada para 09/10/2023 12:30", "Expedida/certificada a intimação eletrônica",
  "Expedição de mandado - citação.", "Juntada de Certidão de intimação", "Definitivo", "Baixa Definitiva", "Desarquivamento", "Inclusão em pauta", "Publicado pauta de julgamentos em 28/08/2026",
]) eq(`comunicação: ${d}`, tipo(d), "comunicacao");
for (const d of [
  "Conclusão", "Conclusos para decisão", "Conclusos para julgamento", "Para julgamento de mérito", "Petição", "Juntada de Petição de pedido de tutela", "Protocolo de Petição",
  "Mero expediente", "Remessa", "Distribuição", "Redistribuído por sorteio, em razão de despacho/decisão, à Ministra", "Evolução da Classe Processual para CUMPRIMENTO DE SENTENÇA",
  "Execução/Cumprimento de Sentença Iniciada (o)", "Decurso de Prazo", "Publicação", "Recebimento", "Gratuidade da Justiça", "Sem efeito suspensivo",
  "Recebimento no CEJUSC ou Centros de Conciliação/Mediação", "Andamento sem descrição no CNJ (consulte o jus.br)",
]) eq(`rotina: ${d}`, tipo(d), "rotina");
eq("rotina: expedição de certidão", tipo("Expedição de documento", "Certidão: tipo_de_documento"), "rotina");
eq("rotina: petição de embargos (pedido de parte, não decisão)", tipo("Petição", "Embargos de declaração: tipo_de_peticao"), "rotina");
eq("rotina: petição de cumprimento de sentença", tipo("Petição", "Execução / cumprimento de sentença: tipo_de_peticao"), "rotina");

// ---- texto do resumo
const rotina = [
  { data_hora: "2019-06-03T14:00:00.000Z", descricao: "Distribuição" },
  { data_hora: "2026-03-02T14:00:00.000Z", descricao: "Expedição de documento" },
  { data_hora: "2021-09-10T14:00:00.000Z", descricao: "Petição" },
];
const r1 = resumoDeHistorico(rotina, "datajud", AGORA);
eq("só rotina: importância baixa", r1.importancia, "baixa");
eq("só rotina: diz quantos, o período e a origem", /^3 andamento\(s\) com mais de 60 dias \(de 03\/06\/2019 a 02\/03\/2026\) entraram agora no sistema pela base do CNJ\./.test(r1.mensagem), true);
eq("só rotina: cita o mais recente", r1.mensagem.includes("Nenhum deles parece decisão. O mais recente: 02/03/2026 Expedição de documento."), true);

const comSentenca = [...rotina, { data_hora: "2026-10-20T14:00:00.000Z", descricao: "[G1] Procedência em parte" }, { data_hora: "2026-10-22T14:00:00.000Z", descricao: "Expedição de documento" }];
const r2 = resumoDeHistorico(comSentenca, "datajud", AGORA);
eq("com sentença recente no meio: importância média", r2.importancia, "media");
eq("com sentença no meio: citada pelo nome, mesmo não sendo o mais recente", r2.mensagem.includes("Confira este, que parece decisão: 20/10/2026 Procedência em parte."), true);
eq("não afirma que não é novidade", /não é novidade/.test(r2.mensagem), false);

// o caso do revisor: 1 sentença de 2023 e 7 intimações de 2025
const intimacoes = Array.from({ length: 7 }, (_, i) => ({ data_hora: `2025-0${i + 1}-10T14:00:00.000Z`, descricao: "Expedida/certificada a intimação eletrônica" }));
const r4 = resumoDeHistorico([{ data_hora: "2023-05-04T14:00:00.000Z", descricao: "Procedência" }, ...intimacoes, { data_hora: "2024-02-01T14:00:00.000Z", descricao: "de Conciliação", complemento: "realizada: situacao_da_audiencia" }], "datajud", AGORA);
eq("intimações não empurram a sentença para fora", r4.mensagem.includes("Confira este, que parece decisão: 04/05/2023 Procedência."), true);
eq("intimações e audiência entram só contadas", r4.mensagem.includes("Há também audiências e comunicações antigas: Expedida/certificada a intimação eletrônica (7), Audiência de Conciliação."), true);
eq("decisão de mais de um ano não sobe a importância", r4.importancia, "baixa");
const r5 = resumoDeHistorico(intimacoes, "datajud", AGORA);
eq("só comunicações: baixa, e diz que não há decisão", [r5.importancia, r5.mensagem.includes("Nenhum deles parece decisão. Há audiências e comunicações antigas: Expedida/certificada a intimação eletrônica (7).")], ["baixa", true]);
eq("acórdão que chega como 'Provimento' é citado", resumoDeHistorico([...rotina, { data_hora: "2026-10-18T14:00:00.000Z", descricao: "[G2] Provimento" }], "datajud", AGORA).mensagem.includes("18/10/2026 Provimento"), true);
eq("sentença expedida como documento é citada com o tipo", resumoDeHistorico([{ data_hora: "2026-09-01T14:00:00.000Z", descricao: "Expedição de documento", complemento: "Sentença: tipo_de_documento" }], "datajud", AGORA).mensagem.includes("01/09/2026 Expedição de documento (Sentença)"), true);

const muitos = Array.from({ length: 8 }, (_, i) => ({ data_hora: `2025-0${i + 1}-10T14:00:00.000Z`, descricao: "Outras Decisões" }));
const r3 = resumoDeHistorico(muitos, "jusbr", AGORA);
eq("muitas decisões: cita 5 (as mais novas) e diz quantas sobraram", [r3.mensagem.includes("10/08/2025 Outras Decisões; 10/07/2025 Outras Decisões"), r3.mensagem.includes("e mais 3."), r3.mensagem.includes("10/03/2025 Outras Decisões")], [true, true, false]);
eq("origem jus.br", r3.mensagem.includes("pela conferência no jus.br"), true);
eq("outra fonte", resumoDeHistorico(rotina, "escavador", AGORA).mensagem.includes("pela fonte de consulta"), true);
eq("um dia só: 'de DD/MM/AAAA'", resumoDeHistorico([rotina[0]], "datajud", AGORA).mensagem.includes("(de 03/06/2019)"), true);

// ---- como as telas reconhecem o resumo
eq("título do resumo é reconhecido", ehAlertaDeHistorico({ titulo: `${TITULO_HISTORICO}: Fulano x Beltrano (0000000-00.0000.8.08.0000)` }), true);
eq("alerta comum não é resumo", ehAlertaDeHistorico({ titulo: "Novo andamento: Fulano x Beltrano" }), false);

console.log(falhas ? `\n${falhas} caso(s) com ERRO` : "\ntodos os casos passaram");
process.exit(falhas ? 1 : 0);
