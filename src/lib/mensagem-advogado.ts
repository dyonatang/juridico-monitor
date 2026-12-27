/**
 * v2.13 — texto pronto para o usuário copiar e mandar ao advogado (WhatsApp), com o que está em
 * aberto no painel. É montado só com o que está gravado (data, descrição do prazo, número e nome
 * do processo): nada de IA, nada de interpretação. O sistema NÃO envia a mensagem; quem copia,
 * confere e manda é o usuário.
 *
 * Função pura, sem banco: testada em scripts/teste-mensagem.mts (texto inteiro, letra por letra).
 */
import { fmtData } from "./format";

export type PrazoNaMensagem = {
  data: string; // AAAA-MM-DD
  descricao: string;
  estimado?: boolean;
  /** Como o sistema chegou à data (campo `base` do prazo): é o que o advogado precisa para conferir. */
  base?: string | null;
  /** Nome curto do processo (a descrição cadastrada), se houver. */
  processo: string | null;
  numero: string; // número CNJ formatado
};

export type ParadoNaMensagem = {
  processo: string | null;
  numero: string;
  ultimo: string; // dia da última atividade conhecida (AAAA-MM-DD, ou data e hora ISO)
  dias: number;
  /** "publicacao" quando a última atividade conhecida é uma publicação do Diário, e não um andamento. */
  fonte?: "andamento" | "publicacao";
};

/**
 * Texto gravado em uma linha só e sem os sinais que o WhatsApp lê como formatação (*negrito*,
 * ~riscado~, `código`): um asterisco solto na descrição de um prazo deixaria meia mensagem em negrito.
 */
const limpo = (s: string | null | undefined) => (s ?? "").replace(/[*~`]/g, "").replace(/\s+/g, " ").trim();

const linhaProcesso = (x: { processo: string | null; numero: string }) => {
  const nome = limpo(x.processo);
  return nome ? `Processo ${x.numero} (${nome})` : `Processo ${x.numero}`;
};

const oQue = (p: PrazoNaMensagem) => limpo(p.descricao) || "(sem descrição anotada)";

/**
 * Monta a mensagem. Devolve null quando não há nada em aberto.
 *  - vencidos: prazos que passaram da data e ninguém deu baixa (mais antigo primeiro);
 *  - aConfirmar: datas que o sistema calculou sozinho e que ainda não chegaram. As que já passaram
 *    são tiradas daqui: elas saem em "vencidos", com o aviso ao lado, e não duas vezes;
 *  - parados: processos sem andamento conhecido há muito tempo.
 */
export function mensagemParaAdvogado(e: { hojeISO: string; vencidos: PrazoNaMensagem[]; aConfirmar: PrazoNaMensagem[]; parados?: ParadoNaMensagem[] }): string | null {
  const parados = e.parados ?? [];
  const aConfirmar = e.aConfirmar.filter((p) => p.data >= e.hojeISO);
  if (!e.vencidos.length && !aConfirmar.length && !parados.length) return null;
  const partes: string[] = [`Olá! Segue o que está em aberto no meu controle dos processos, em ${fmtData(e.hojeISO)}.`];

  if (e.vencidos.length) {
    partes.push(
      [
        `*Passou da data e ainda está em aberto aqui (${e.vencidos.length}):*`,
        ...e.vencidos.map((p, i) => `${i + 1}. ${fmtData(p.data)} · ${oQue(p)}${p.estimado ? " (data calculada pelo sistema, não confirmada)" : ""}\n   ${linhaProcesso(p)}`),
      ].join("\n"),
    );
  }
  if (aConfirmar.length) {
    partes.push(
      [
        `*Datas que o sistema calculou a partir do Diário, para confirmar se estão certas (${aConfirmar.length}):*`,
        ...aConfirmar.map((p, i) => {
          const base = limpo(p.base);
          return `${i + 1}. ${fmtData(p.data)} · ${oQue(p)}\n   ${linhaProcesso(p)}${base ? `\n   Como foi calculada: ${base}` : ""}`;
        }),
      ].join("\n"),
    );
  }
  if (parados.length) {
    partes.push(
      [
        `*Sem andamento registrado há mais tempo (${parados.length}):*`,
        // fmtData com a data e hora inteiras: cortar em 10 letras daria o dia em UTC (um dia adiante à noite).
        ...parados.map((p, i) => `${i + 1}. ${linhaProcesso(p)}\n   ${p.fonte === "publicacao" ? "Última publicação no Diário que tenho" : "Último andamento que tenho"}: ${fmtData(p.ultimo)} (${p.dias} dias)`),
      ].join("\n"),
    );
  }
  const pedidos = [
    e.vencidos.length || aConfirmar.length ? "como está cada item" : null,
    parados.length ? "se há algo a fazer para os processos parados andarem" : null,
  ].filter(Boolean);
  partes.push(`Pode me dizer ${pedidos.join(" e ")}? Obrigado.`);
  return partes.join("\n\n");
}
