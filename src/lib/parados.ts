/**
 * v2.14 — processos "parados": ativos, sem atividade conhecida há muito tempo e sem nada marcado
 * à frente. Serve para o dono perguntar ao advogado se há algo a fazer (execução esquecida, carta
 * precatória sem retorno).
 *
 * Regras (as três vieram de revisão: o sistema não pode chamar de parado um processo sobre o qual
 * ele mesmo tem dado dizendo o contrário):
 *  - "atividade" é o mais recente entre o último andamento e a última publicação no Diário. O
 *    robô do Diário não mexe em `ultima_movimentacao_em`, então só o andamento daria "parado há 6
 *    meses" para um processo com publicação de ontem;
 *  - processo com prazo ou audiência em aberto à frente não é parado: está esperando a data;
 *  - os dias são contados no calendário de Brasília (hoje menos o dia da atividade), não em
 *    blocos de 24 horas: senão o mesmo processo teria 179 dias às 8h e 180 às 10h.
 *
 * "Sem andamento registrado" e não "sem andamento": a data vem do que as fontes trouxeram.
 * Processo sem nenhum andamento gravado (segredo de justiça, cadastro recente) sai em `semDados`,
 * nunca como parado, porque o sistema não sabe.
 *
 * Função pura, sem banco: testada em scripts/teste-parados.mts.
 */
import type { Processo } from "./types";

/** A partir de quantos dias sem atividade o processo entra na lista do painel. */
export const DIAS_PARADO = 90;
/** A partir de quantos dias entra também na mensagem para o advogado. */
export const DIAS_PARADO_MENSAGEM = 180;

export type Parado = {
  processo: Processo;
  /** Dia da última atividade conhecida, no calendário de Brasília (AAAA-MM-DD). */
  ultimo: string;
  dias: number;
  /** De onde veio a data: o último andamento ou uma publicação do Diário mais recente que ele. */
  fonte: "andamento" | "publicacao";
};

/** Dia do calendário de Brasília (AAAA-MM-DD) de um instante ISO; null se a data não for legível. */
export function diaEmBrasilia(iso: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso; // já é um dia do calendário
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/**
 * @param hojeISO dia de hoje em Brasília (AAAA-MM-DD)
 * @param ultimaPublicacao dia (AAAA-MM-DD) da publicação mais recente de cada processo, por id
 */
export function processosParados(
  processos: Processo[],
  hojeISO: string,
  ultimaPublicacao: ReadonlyMap<string, string> = new Map(),
  minDias = DIAS_PARADO,
): { parados: Parado[]; semDados: Processo[] } {
  const parados: Parado[] = [];
  const semDados: Processo[] = [];
  for (const processo of processos) {
    if (!processo.ativo) continue;
    const diaAndamento = processo.ultima_movimentacao_em ? diaEmBrasilia(processo.ultima_movimentacao_em) : null;
    if (!diaAndamento) {
      semDados.push(processo);
      continue;
    }
    // Esperando uma data marcada: não é parado.
    if ((processo.proximos_prazos ?? []).some((pr) => !pr.cumprido_em && pr.data >= hojeISO)) continue;
    const publicacao = ultimaPublicacao.get(processo.id);
    const dePublicacao = !!publicacao && publicacao > diaAndamento;
    const ultimo = dePublicacao ? publicacao : diaAndamento;
    const dias = diasEntre(ultimo, hojeISO);
    if (dias >= minDias) parados.push({ processo, ultimo, dias, fonte: dePublicacao ? "publicacao" : "andamento" });
  }
  parados.sort((a, b) => b.dias - a.dias);
  return { parados, semDados };
}

/** "3 meses", "1 ano e 2 meses": tempo parado em palavras, arredondado para baixo. */
export function tempoParado(dias: number): string {
  if (dias < 60) return `${dias} dias`;
  // Mês de 30 dias; o teto de 11 evita "12 meses" (e "1 ano e 12 meses") nos últimos dias do ano.
  if (dias < 365) return `${Math.min(11, Math.floor(dias / 30))} meses`;
  const anos = Math.floor(dias / 365);
  const resto = Math.min(11, Math.floor((dias - anos * 365) / 30));
  const a = anos === 1 ? "1 ano" : `${anos} anos`;
  return resto >= 1 ? `${a} e ${resto === 1 ? "1 mês" : `${resto} meses`}` : a;
}
