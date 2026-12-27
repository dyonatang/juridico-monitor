import { createHash } from "node:crypto";
import { fmtData } from "./format";

/** Tira o prefixo de grau ("[G1] ", "[JE] ") que a descrição ganha quando o DataJud devolve mais de um registro do processo. */
export const semPrefixoDeGrau = (descricao: string) => descricao.replace(/^\[[A-Z0-9]{1,4}\] /, "");

/**
 * O complemento com as partes em ordem fixa. A base do CNJ manda as mesmas partes ora numa ordem,
 * ora na outra ("Juiz(a): dirigida_por; designada: situacao_da_audiencia" e o inverso). Complemento
 * de uma parte só, ou vazio, sai igual ao que entrou.
 */
export const complementoOrdenado = (complemento: string | null | undefined) => (complemento ?? "").split("; ").sort().join("; ");

/**
 * Identidade de um andamento. O prefixo de grau fica de fora: o DataJud às vezes devolve 1 e às
 * vezes 2 registros do mesmo processo (G1 + JE, p.ex.), e com o prefixo na conta o mesmo andamento
 * virava "novo" a cada variação — gerava duplicatas e alertas falsos. Desde a v2.10 a ordem das
 * partes do complemento também fica de fora (10 andamentos do 0001331-69 entraram duas vezes em
 * 22/12/2026 por isso). Para complemento de uma parte só a identidade é a mesma de antes, então
 * nada do que já está gravado vira "novo".
 */
export const hashMov = (m: { dataHora: string; codigo?: number | null; descricao: string; complemento?: string | null }) =>
  createHash("sha256")
    .update(`${m.dataHora}|${m.codigo ?? ""}|${semPrefixoDeGrau(m.descricao)}|${complementoOrdenado(m.complemento)}`)
    .digest("hex");

/** Descrição dada ao movimento que o CNJ publica sem nome (ver montarRemoto em providers/datajud.ts). */
export const DESCRICAO_SEM_NOME = "Andamento sem descrição no CNJ (consulte o jus.br)";
export const semNomeNoCnj = (descricao: string) => semPrefixoDeGrau(descricao).startsWith("Andamento sem descrição no CNJ");

/**
 * Tira o andamento SEM NOME que repete um andamento COM nome do mesmo instante. O CNJ às vezes
 * manda o mesmo ato duas vezes, uma com nome e código e outra sem nada (em geral um registro por
 * grau); 11 casos gravados em 27/12/2026. Só sai o sem-nome que não traz informação própria: sem
 * código, e sem complemento ou com o mesmo complemento do ato com nome. O sem-nome sozinho no
 * instante fica. Quando os andamentos são de vários processos, o instante precisa levar o processo.
 */
export function semRepetidosSemNome<T>(movs: T[], ler: (m: T) => { instante: string; descricao: string; complemento?: string | null; codigo?: number | null }): T[] {
  const comNome = new Map<string, Set<string>>();
  for (const m of movs) {
    const x = ler(m);
    if (semNomeNoCnj(x.descricao)) continue;
    if (!comNome.has(x.instante)) comNome.set(x.instante, new Set());
    comNome.get(x.instante)!.add(complementoOrdenado(x.complemento));
  }
  return movs.filter((m) => {
    const x = ler(m);
    if (!semNomeNoCnj(x.descricao)) return true;
    // Sem-nome com código próprio é um ato identificável (só falta o nome na tabela): fica.
    if (x.codigo != null || /\(código \d+\)/.test(x.descricao)) return true;
    const gemeos = comNome.get(x.instante);
    if (!gemeos) return true;
    const c = complementoOrdenado(x.complemento);
    return !(c === "" || gemeos.has(c));
  });
}

/** Mesma identidade, a partir de um andamento já gravado (não confia no campo `hash` antigo, calculado com o prefixo). */
export const hashGravado = (m: { data_hora: string; codigo?: number | null; descricao: string; complemento?: string | null }) =>
  hashMov({ dataHora: m.data_hora, codigo: m.codigo, descricao: m.descricao, complemento: m.complemento });

/**
 * v2.9 — até quantos dias depois do ato um andamento novo ainda vira alerta próprio. Medido em
 * 27/12/2026: de 370 alertas individuais desde 15/11, 337 eram de atos com mais de 60 dias
 * (cargas de histórico da base do CNJ, 6 rajadas de até 138 alertas); os 33 restantes tinham até
 * 60 dias. A base do CNJ chega com cerca de 30 dias de atraso, então um corte menor esconderia
 * novidade de verdade. É o mesmo limite da explicação pela IA.
 */
export const DIAS_ALERTA_ANDAMENTO = 60;
/**
 * Margem para o ato que é CONTINUAÇÃO (mais novo que tudo o que o sistema já tinha do processo):
 * se a nossa consulta ficou parada (chave recusada, fonte fora do ar), o atraso foi nosso e o ato
 * ainda é novidade. Vai só até 120 dias porque "mais novo que tudo o que se tinha" sozinho não
 * distingue novidade de histórico: 327 dos 337 alertas antigos medidos eram desse tipo, e com
 * 120 dias o total de alertas individuais do período ia de 33 para 38.
 */
export const DIAS_ALERTA_CONTINUACAO = 120;

const DATA_ISO = /^\d{4}-\d{2}-\d{2}/;

/**
 * Separa os andamentos recém-gravados em "recentes" (viram alerta um a um) e "antigos" (histórico:
 * um alerta-resumo só). Data ilegível ou fora do padrão AAAA-MM-DD conta como recente: na dúvida, avisa.
 * `ultimoConhecido` é a data do andamento mais novo que o sistema já tinha antes desta carga.
 */
export function separarPorIdade<T extends { data_hora: string }>(movs: T[], agoraMs: number, ultimoConhecido?: string | null): { recentes: T[]; antigos: T[] } {
  const recentes: T[] = [], antigos: T[] = [];
  for (const m of movs) {
    const idade = DATA_ISO.test(m.data_hora) ? (agoraMs - Date.parse(m.data_hora)) / 86_400_000 : NaN;
    const continuacao = !!ultimoConhecido && m.data_hora > ultimoConhecido && idade <= DIAS_ALERTA_CONTINUACAO;
    (idade > DIAS_ALERTA_ANDAMENTO && !continuacao ? antigos : recentes).push(m);
  }
  return { recentes, antigos };
}

export type TipoDeAto = "decisao" | "comunicacao" | "rotina";

type Ato = { descricao: string; complemento?: string | null };

/**
 * Que tipo de ato é, pelo nome (tabela de movimentos do CNJ ou texto do jus.br):
 *  - "decisao": o juiz ou o tribunal decidiu algo (sentença, liminar, resultado de recurso,
 *    homologação, extinção, penhora). É o que o resumo de histórico cita pelo nome.
 *  - "comunicacao": audiência, citação, intimação, arquivamento. Entra no resumo só contado.
 *  - "rotina": o resto.
 * Conferido em 27/12/2026 contra os 100 nomes distintos gravados da base do CNJ.
 */
export function tipoDeAto(ato: Ato): TipoDeAto {
  const d = semPrefixoDeGrau(ato.descricao).trim();
  // Peça que a secretaria expede ou junta: vale o tipo do documento ("Sentença: tipo_de_documento").
  if (/^(expedi[cç][aã]o de documento|documento)$/i.test(d) || semNomeNoCnj(d)) {
    return /(^|; )(senten[cç]a|ac[oó]rd[aã]o|decis[aã]o|alvar[aá])[^;]*: tipo_de_documento/i.test(ato.complemento ?? "") ? "decisao" : "rotina";
  }
  // Audiência pelo nome da tabela do CNJ ("de Instrução e Julgamento", "Preliminar") ou do jus.br.
  if (/^(de (instru|concilia|julgamento)|preliminar$|audi[eê]ncia)/i.test(d)) return "comunicacao";
  // Não é decisão: o processo indo para o juiz, pedido de parte, pauta e troca de classe ou de vara.
  const semDecisao = /^(conclus|para |peti[cç][aã]o|juntada de peti|protocolo|redistribu|evolu[cç][aã]o|retifica[cç][aã]o)|pauta/i.test(d);
  // "Cumprimento de sentença" é o nome de uma fase, não uma sentença.
  const nome = d.replace(/cumprimento d[ae] senten[cç]a/gi, "");
  if (
    !semDecisao &&
    /senten|proced[eê]ncia|procedente|provimento|provid[oa]|ac[oó]rd[aã]o|decis(ão|ao|ões|oes)|(^|[^a-zà-ú])liminar|tutela|homologa|extin(ç|c)[aã]o|extint[oa]|julgad[oa]|julgamento|^m[eé]rito$|desist[eê]ncia|indeferi|^deferi|acolhi|n[aã]o[ -]conhec|nega(ção|do|da) (de )?seguimento|incompet[eê]ncia|revelia|arremata|adjudica|penhora|bloqueio|decad[eê]ncia|prescri[cç][aã]o|peremp[cç][aã]o|abandono da causa|aus[eê]ncia de pressupostos|concess[aã]o|concedid[oa]/i.test(nome)
  )
    return "decisao";
  if (/^de (instru|concilia|julgamento)|audi[eê]ncia|^preliminar$|cita[cç][aã]o|intima[cç][aã]o|arquiv|^definitivo$|baixa definitiva|pauta/i.test(d)) return "comunicacao";
  return "rotina";
}

export const TITULO_HISTORICO = "Histórico carregado";
export const ehAlertaDeHistorico = (a: { titulo: string }) => a.titulo.startsWith(TITULO_HISTORICO);

const MAX_CITADOS = 5;
/** Decisão mais velha que isto, chegando numa carga de histórico, é citada mas não sobe a importância do aviso. */
export const DIAS_DECISAO_RELEVANTE = 365;

/** Nome do ato para o texto do resumo ("de Instrução" é como a tabela do CNJ chama a audiência). */
const nomeNoResumo = (m: Ato) => {
  const d = semPrefixoDeGrau(m.descricao).trim();
  if (/^de (instru|concilia|julgamento)/i.test(d)) return `Audiência ${d}`;
  if (/^preliminar$/i.test(d)) return "Audiência preliminar";
  const semNome = semNomeNoCnj(d);
  const doc = semNome || /^(expedi[cç][aã]o de documento|documento)$/i.test(d) ? (m.complemento ?? "").match(/(?:^|; )([^;:]+): tipo_de_documento/)?.[1] : null;
  return doc ? `${semNome ? "Documento" : d} (${doc.trim()})` : d;
};

/**
 * Texto do alerta-resumo dos andamentos antigos de uma carga. Cita pelo nome as DECISÕES (uma
 * sentença antiga que o sistema nunca tinha visto não pode sumir dentro de "37 andamentos") e
 * só conta audiências e intimações, que em carga de anos existem sempre e empurrariam a decisão
 * para fora da lista. A importância sobe para "media", e o painel mostra o resumo, só quando há
 * decisão de até DIAS_DECISAO_RELEVANTE dias.
 */
export function resumoDeHistorico(antigos: ({ data_hora: string } & Ato)[], fonte: string, agoraMs: number): { mensagem: string; importancia: "media" | "baixa" } {
  const porData = [...antigos].sort((a, b) => b.data_hora.localeCompare(a.data_hora)); // mais novo primeiro
  const novo = porData[0], velho = porData[porData.length - 1];
  const periodo = fmtData(novo.data_hora) === fmtData(velho.data_hora) ? `de ${fmtData(novo.data_hora)}` : `de ${fmtData(velho.data_hora)} a ${fmtData(novo.data_hora)}`;
  const origem = fonte === "datajud" ? "pela base do CNJ" : fonte === "jusbr" ? "pela conferência no jus.br" : "pela fonte de consulta";
  const cita = (m: { data_hora: string } & Ato) => `${fmtData(m.data_hora)} ${nomeNoResumo(m)}`;
  const decisoes = porData.filter((m) => tipoDeAto(m) === "decisao");
  const contagem = new Map<string, number>();
  for (const m of porData) if (tipoDeAto(m) === "comunicacao") contagem.set(nomeNoResumo(m), (contagem.get(nomeNoResumo(m)) ?? 0) + 1);
  const comunicacoes = [...contagem].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([nome, n]) => (n > 1 ? `${nome} (${n})` : nome)).join(", ");
  const frases: string[] = [];
  if (decisoes.length) {
    frases.push(`Confira ${decisoes.length === 1 ? "este, que parece decisão" : "estes, que parecem decisão"}: ${decisoes.slice(0, MAX_CITADOS).map(cita).join("; ")}${decisoes.length > MAX_CITADOS ? ` e mais ${decisoes.length - MAX_CITADOS}` : ""}.`);
    if (comunicacoes) frases.push(`Há também audiências e comunicações antigas: ${comunicacoes}.`);
  } else if (comunicacoes) frases.push(`Nenhum deles parece decisão. Há audiências e comunicações antigas: ${comunicacoes}.`);
  else frases.push(`Nenhum deles parece decisão. O mais recente: ${cita(novo)}.`);
  const idadeDaDecisao = decisoes.length ? (agoraMs - Date.parse(decisoes[0].data_hora)) / 86_400_000 : Infinity;
  return {
    mensagem: `${antigos.length} andamento(s) com mais de ${DIAS_ALERTA_ANDAMENTO} dias (${periodo}) entraram agora no sistema ${origem}. Por serem antigos, não viraram um aviso cada um; é provável que seja só o histórico ficando mais completo. ${frases.join(" ")} A lista completa está nos andamentos do processo.`,
    importancia: idadeDaDecisao <= DIAS_DECISAO_RELEVANTE ? "media" : "baixa",
  };
}
