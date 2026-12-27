/**
 * v2.8 — prazos automáticos, sempre como ESTIMATIVA.
 *
 * A IA lê a publicação do Diário e devolve o prazo em forma de dados (quantos dias, para quem,
 * a partir de quê). A DATA é calculada aqui, por regra fixa, e entra no processo marcada como
 * "estimado": quem confirma é o advogado. A IA não faz conta de data.
 *
 * Regra dos dias úteis (cível, juizado cível e trabalhista):
 *   1. a publicação vale no primeiro dia com expediente DEPOIS da data em que saiu no Diário
 *      (Lei 11.419/2006, art. 4º, §§ 3º e 4º; CPC art. 224, § 2º);
 *   2. a contagem começa no primeiro dia útil depois da publicação (CPC art. 224, § 3º);
 *   3. contam-se só dias úteis (CPC art. 219; Lei 9.099/95, art. 12-A; CLT art. 775);
 *   4. de 20/12 a 06/01 não há expediente (recesso: Res. CNJ 244/2016; Lei 5.010/66, art. 62, I)
 *      e de 20/12 a 20/01 o prazo não corre (CPC art. 220; CLT art. 775-A).
 *
 * Princípio do desenho: quando a estimativa errar, tem de errar para ANTES do prazo real.
 *   - Só entram feriados nacionais (um feriado local a mais empurraria o prazo real para depois).
 *   - Segunda e terça de Carnaval só contam como sem expediente na Justiça do Trabalho e na
 *     Federal, onde são feriado por lei (Lei 5.010/66, art. 62, III). Na Justiça estadual dependem
 *     de ato anual do tribunal, então ficam como dia útil.
 *   - "Dias corridos" (prazo de pagamento, acordo, obrigação) não herdam recesso nem suspensão:
 *     conta seca a partir do dia seguinte à publicação.
 *   - Processo criminal não gera prazo em dias (a contagem é outra).
 *
 * O que a conta NÃO sabe, e a tela avisa:
 *   - se o advogado foi intimado ANTES pelo sistema do tribunal (PJe, e-SAJ, eproc) ou em
 *     audiência, o prazo começou antes do que o Diário indica. Revisão de 27/12/2026 apontou
 *     notícia de que o STJ decidiu assim no Tema Repetitivo 1.180 (nov/2026); o acórdão não foi
 *     conferido aqui;
 *   - prazo em dobro, feriado local e indisponibilidade do sistema (esses caem para depois, o
 *     lado seguro).
 */
import type { Prazo, Publicacao } from "./types";
import { fmtData } from "./format";

const DIA_MS = 86_400_000;
const paraData = (dia: string) => new Date(`${dia}T12:00:00Z`); // meio-dia UTC: a conta nunca troca de dia por fuso
const paraDia = (d: Date) => d.toISOString().slice(0, 10);
export const somarDias = (dia: string, n: number) => paraDia(new Date(paraData(dia).getTime() + n * DIA_MS));
/** AAAA-MM-DD de um dia que existe (30/02 não passa). */
export const diaValido = (dia: unknown): dia is string => typeof dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(paraData(dia).getTime()) && paraDia(paraData(dia)) === dia;

/** Domingo de Páscoa (calendário gregoriano, algoritmo de Meeus/Butcher). */
function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Qual calendário usar. `carnaval`: Justiça do Trabalho e Federal (feriado por lei). */
export type Calendario = { carnaval?: boolean };

const FIXOS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];
const cacheFeriados = new Map<string, Set<string>>();
/** Feriados nacionais + Sexta-feira Santa; com `carnaval`, também a segunda e a terça de Carnaval. */
function feriados(ano: number, cal: Calendario): Set<string> {
  const k = `${ano}:${cal.carnaval ? 1 : 0}`;
  let s = cacheFeriados.get(k);
  if (!s) {
    const p = pascoa(ano);
    s = new Set([...FIXOS.map((x) => `${ano}-${x}`), somarDias(p, -2), ...(cal.carnaval ? [somarDias(p, -48), somarDias(p, -47)] : [])]);
    cacheFeriados.set(k, s);
  }
  return s;
}

const mmdd = (dia: string) => dia.slice(5);
/** Recesso forense (20/12 a 06/01): não há expediente, então nada é considerado publicado nesses dias. */
const noRecesso = (dia: string) => mmdd(dia) >= "12-20" || mmdd(dia) <= "01-06";
/** Suspensão de prazos (20/12 a 20/01): há expediente de 07/01 a 20/01, mas o prazo não corre. */
const prazoSuspenso = (dia: string) => mmdd(dia) >= "12-20" || mmdd(dia) <= "01-20";

/** Segunda a sexta que não é feriado nacional (sem olhar o recesso). */
function diaComum(dia: string, cal: Calendario = {}): boolean {
  const semana = paraData(dia).getUTCDay();
  return semana !== 0 && semana !== 6 && !feriados(Number(dia.slice(0, 4)), cal).has(dia);
}
export const temExpediente = (dia: string, cal: Calendario = {}) => diaComum(dia, cal) && !noRecesso(dia);
/** Dia que entra na contagem de um prazo em dias úteis. */
export const contaNoPrazo = (dia: string, cal: Calendario = {}) => temExpediente(dia, cal) && !prazoSuspenso(dia);

function proximo(dia: string, serve: (d: string) => boolean): string {
  let d = somarDias(dia, 1);
  while (!serve(d)) d = somarDias(d, 1);
  return d;
}

export type Contagem = "uteis" | "corridos";
/**
 * Último dia de um prazo de `dias` contado de uma publicação que saiu no Diário em `disponibilizacao`.
 * Devolve também as datas intermediárias, para a tela explicar a conta.
 */
export function vencimento(disponibilizacao: string, dias: number, contagem: Contagem = "uteis", cal: Calendario = {}): { publicacao: string; inicio: string; fim: string } {
  if (!diaValido(disponibilizacao)) throw new Error(`Data inválida: ${disponibilizacao}`);
  if (!Number.isInteger(dias) || dias < 1 || dias > 365) throw new Error(`Quantidade de dias inválida: ${dias}`);
  if (contagem === "corridos") {
    // Prazo material (pagamento, acordo): conta seca, sem recesso nem suspensão, a partir do dia
    // seguinte à publicação. Só o último dia rola para o próximo dia comum se cair em fim de
    // semana ou feriado nacional. É a data mais cedo plausível.
    const publicacao = proximo(disponibilizacao, (d) => diaComum(d, cal));
    const inicio = somarDias(publicacao, 1);
    let fim = somarDias(inicio, dias - 1);
    if (!diaComum(fim, cal)) fim = proximo(fim, (d) => diaComum(d, cal));
    return { publicacao, inicio, fim };
  }
  const publicacao = proximo(disponibilizacao, (d) => temExpediente(d, cal));
  const inicio = proximo(publicacao, (d) => contaNoPrazo(d, cal));
  let fim = inicio;
  for (let n = 1; n < dias; n++) fim = proximo(fim, (d) => contaNoPrazo(d, cal));
  return { publicacao, inicio, fim };
}

/** O prazo já conferido, como fica guardado na publicação (`prazos_lidos`). */
export type PrazoLido = {
  para: "nosso_lado" | "outra_parte" | "ambos" | "indefinido";
  o_que: string;
  tipo: "prazo_em_dias" | "data_marcada";
  dias: number | null;
  contagem: Contagem | null;
  inicio: "intimacao" | "outro_evento";
  data: string | null;
  hora: string | null;
  /** "lei" = prazo de recurso que a lei dá e a publicação não escreve (ver as regras em djen.ts). */
  fonte: "texto" | "lei";
};
/** O prazo como a IA devolve: os campos de lista chegam como texto livre (a API não trava os valores). */
export type PrazoBruto = { para: string; o_que: string; tipo: string; dias: number | null; contagem: string | null; inicio: string; data: string | null; hora: string | null; fonte: string };

const chave = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
/**
 * Confere o que veio da IA. Valor fora da lista nunca derruba a explicação: cai no lado prudente
 * (quem → "indefinido"; início → "outro_evento", que não gera data) ou o item é descartado.
 */
export function normalizarPrazoLido(b: PrazoBruto): PrazoLido | null {
  // Aceita pequenas variações de escrita ("dias corridos", "lei (CPC)", "desta intimação"). Na
  // dúvida vale o lado prudente: corridos (data mais cedo) e outro_evento (não gera data).
  const t = chave(b.tipo);
  const tipo = t.includes("hora") ? null : t.includes("data") ? "data_marcada" : t.includes("dias") ? "prazo_em_dias" : null;
  if (!tipo) return null;
  const o_que = (b.o_que ?? "").trim();
  if (!o_que) return null;
  const para = chave(b.para);
  const inicio = chave(b.inicio);
  const hora = /^([01]?\d|2[0-3]):([0-5]\d)(:\d{2})?$/.exec((b.hora ?? "").trim());
  return {
    para: para.includes("nosso") ? "nosso_lado" : para.includes("outra") ? "outra_parte" : para.includes("ambos") || para.includes("duas") ? "ambos" : "indefinido",
    o_que,
    tipo,
    dias: typeof b.dias === "number" && Number.isInteger(b.dias) && b.dias >= 1 && b.dias <= 365 ? b.dias : null,
    contagem: tipo === "data_marcada" ? null : chave(b.contagem).includes("corrid") ? "corridos" : "uteis",
    inicio: !inicio.includes("outro") && (inicio.includes("intimacao") || inicio.includes("publicacao")) ? "intimacao" : "outro_evento",
    data: diaValido(b.data) ? b.data : null,
    hora: hora ? `${hora[1].padStart(2, "0")}:${hora[2]}` : null,
    fonte: chave(b.fonte).startsWith("lei") ? "lei" : "texto",
  };
}

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const AVISO_ANTES = "Se o advogado foi intimado antes pelo sistema do tribunal ou em audiência, o prazo começou antes.";

/**
 * Transforma os prazos lidos de UMA publicação em prazos do processo. Ficam de fora: prazo só da
 * outra parte, prazo que começa em outro evento (não dá para calcular), dado incompleto e, em
 * processo criminal, todo prazo em dias. O id é fixo por publicação + posição na lista guardada,
 * para a mesma publicação nunca gerar o prazo duas vezes.
 */
export function prazosDaPublicacao(
  pub: Pick<Publicacao, "id" | "data_disponibilizacao">,
  lidos: PrazoLido[],
  agoraIso: string,
  opts: Calendario & { criminal?: boolean } = {},
): Prazo[] {
  const saida: Prazo[] = [];
  if (!diaValido(pub.data_disponibilizacao)) return saida;
  const noDiario = fmtData(pub.data_disponibilizacao);
  lidos.forEach((l, i) => {
    if (l.para === "outra_parte") return;
    const quem = l.para === "ambos" ? " (vale para as duas partes)" : l.para === "indefinido" ? " (o texto não deixa claro para quem)" : "";
    const o_que = maiuscula(l.o_que.trim().replace(/\.$/, ""));
    if (!o_que) return;
    const comum = { id: `pub_${pub.id}_${i}`, created_at: agoraIso, origem: "publicacao" as const, publicacao_id: pub.id, cumprido_em: null };
    if (l.tipo === "data_marcada") {
      if (!diaValido(l.data)) return;
      const hora = l.hora ? ` às ${l.hora.replace(":", "h")}` : "";
      saida.push({ ...comum, data: l.data, descricao: `${o_que}${hora}${quem}`, estimado: false, base: `Data lida pela IA na publicação do Diário de ${noDiario}. Confira no texto.` });
      return;
    }
    if (opts.criminal) return;
    if (l.fonte === "lei" && l.para !== "nosso_lado") return; // prazo da lei só vale para recurso do nosso lado
    if (l.inicio !== "intimacao" || !l.dias) return;
    const contagem = l.contagem ?? "uteis";
    const v = vencimento(pub.data_disponibilizacao, l.dias, contagem, opts);
    const conta =
      contagem === "uteis"
        ? `${l.dias} dia(s) úteis a partir da publicação no Diário de ${noDiario}, com os feriados nacionais e a suspensão de 20/12 a 20/01`
        : `${l.dias} dia(s) corridos a partir da publicação no Diário de ${noDiario}, sem recesso nem suspensão`;
    saida.push({
      ...comum,
      data: v.fim,
      descricao: `${o_que}${quem}`,
      estimado: true,
      base:
        l.fonte === "lei"
          ? `Estimativa do sistema: prazo da lei para recorrer, que não está escrito na publicação, de ${conta}. Para embargos de declaração o prazo é menor (5 dias úteis). ${AVISO_ANTES} Confirme o prazo e a data com o advogado.`
          : `Estimativa do sistema: ${conta}. ${AVISO_ANTES} Confirme a data com o advogado.`,
    });
  });
  return saida;
}

/** Justiça do Trabalho (5) e Federal (4), pelo dígito do ramo no número CNJ de 20 dígitos. */
export const temCarnavalPorLei = (numeroCnj: string) => numeroCnj.length === 20 && (numeroCnj[13] === "5" || numeroCnj[13] === "4");
/**
 * Processo criminal ou de ato infracional. Olha a CLASSE (o assunto engana: "Cláusula Penal" e
 * "Penalidades" são cíveis) e o órgão só quando ele é criminal e não também cível ("Juizado
 * Especial Cível e Criminal" julga os dois).
 */
export function pareceCriminal(p: { classe: string | null; assunto?: string | null; orgao_julgador: string | null }): boolean {
  const classe = p.classe ?? "", orgao = p.orgao_julgador ?? "";
  if (/a[cç][aã]o penal|inqu[eé]rito policial|termo circunstanciado|ato infracional|execu[cç][aã]o (da pena|penal)|medidas? protetivas?|crime|criminal/i.test(classe)) return true;
  return /crimin|execu[cç](ão|ões) pena/i.test(orgao) && !/c[ií]ve(l|is)|fazenda/i.test(orgao);
}

/** Mesma obrigação escrita de formas um pouco diferentes (maiúsculas, acentos, pontuação). */
export const mesmaDescricao = (a: string, b: string) => chave(a) === chave(b);
/** Distância em dias entre duas datas AAAA-MM-DD. */
export const diasEntre = (a: string, b: string) => Math.round(Math.abs(paraData(a).getTime() - paraData(b).getTime()) / DIA_MS);

/** Texto curto de um prazo para os resumos que vão para a IA. */
export const prazoEmTexto = (p: Prazo) => `${fmtData(p.data)} ${p.descricao}${p.estimado ? " (data estimada pelo sistema, não confirmada)" : ""}${p.cumprido_em ? " (já cumprido)" : ""}`;
