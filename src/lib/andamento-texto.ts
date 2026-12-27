/**
 * v2.10 — texto do andamento para a TELA. A base do CNJ (DataJud) manda o complemento no formato
 * "valor: rotulo_tecnico" ("Petição (outras): tipo_de_peticao", "Juiz(a): dirigida_por; designada:
 * situacao_da_audiencia") e o nome das audiências sem a palavra "Audiência" ("de Instrução").
 * Aqui isso vira texto de gente. Só a exibição muda: o que está gravado fica como veio, porque a
 * identidade do andamento (movimento.ts) é calculada sobre o texto original.
 */
import { semNomeNoCnj } from "./movimento";

/** Rótulo técnico do CNJ: palavras minúsculas ligadas por "_" (ou um dos rótulos de uma palavra só). */
const ROTULO_COMPOSTO = /^[a-z]+(?:_[a-z]+)+$/;
const ROTULOS_DE_UMA_PALAVRA = new Set(["resultado"]);
const ehRotulo = (r: string) => ROTULO_COMPOSTO.test(r) || ROTULOS_DE_UMA_PALAVRA.has(r);

/**
 * Conserta acento gravado em codificação dobrada ("Ã³rgÃ£o" → "órgão"). Troca só o par "Ã" + um
 * caractere da faixa de continuação, e só quando o "Ã" não vem depois de letra maiúscula: em
 * "MANHÃ" ou "IRMÃ»" o Ã é de verdade. O resto do texto, que já está certo, não é tocado.
 */
export const consertarAcentos = (s: string) => s.replace(/(^|[^A-ZÀ-Ý])Ã([\u0080-\u00BF])/g, (_, antes: string, c: string) => antes + String.fromCharCode(0xc0 | (c.charCodeAt(0) & 0x3f)));

type Parte = { valor: string; rotulo: string | null };

/**
 * Quebra o complemento em partes "valor: rótulo". Só é tratado como formato do CNJ quando TODAS as
 * partes têm rótulo técnico; texto livre (cópia do jus.br) volta inteiro, como uma parte sem rótulo.
 */
function partesDoComplemento(complemento: string | null | undefined): Parte[] {
  const texto = consertarAcentos((complemento ?? "").trim());
  if (!texto) return [];
  const partes = texto.split("; ").map((p): Parte => {
    const k = p.lastIndexOf(": ");
    const rotulo = k > 0 ? p.slice(k + 2).trim() : "";
    return ehRotulo(rotulo) ? { valor: p.slice(0, k).trim(), rotulo } : { valor: p.trim(), rotulo: null };
  });
  return partes.every((p) => p.rotulo) ? partes : [{ valor: texto, rotulo: null }];
}

/**
 * Nome que dá para deduzir dos rótulos quando o CNJ manda o movimento sem nome. É dedução, e a
 * tela diz isso (campo `nota`): o mesmo rótulo serve a mais de um movimento da tabela.
 */
function nomeDeduzido(rotulos: Set<string | null>): string | null {
  if (rotulos.has("situacao_da_audiencia") || rotulos.has("dirigida_por")) return "Audiência";
  if (rotulos.has("motivo_da_redistribuicao")) return "Redistribuição";
  if (rotulos.has("tipo_de_distribuicao_redistribuicao")) return "Distribuição ou redistribuição";
  if (rotulos.has("tipo_de_peticao")) return "Petição";
  if (rotulos.has("tipo_de_conclusao")) return "Conclusão";
  if (rotulos.has("tipo_de_documento")) return "Documento (juntado ou expedido)";
  return null;
}

/** Ordem fixa das partes no texto (a base do CNJ manda as mesmas partes em ordens diferentes). */
const ORDEM = ["tipo_de_peticao", "tipo_de_documento", "tipo_de_conclusao", "situacao_da_audiencia", "resultado", "tipo_de_distribuicao_redistribuicao", "motivo_da_remessa", "motivo_da_redistribuicao", "dirigida_por"];
const posicao = (r: string | null) => {
  const i = r ? ORDEM.indexOf(r) : -1;
  return i < 0 ? ORDEM.length : i;
};

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * O valor de uma parte, sem o que não diz nada: "Outros documentos" e "outros motivos" somem;
 * "Petição (outras)" some quando só repete o nome do andamento; "Recurso (outros)" vira "Recurso".
 */
function valorUtil(valor: string, nome: string): string | null {
  if (/^outr[ao]s? (documentos?|motivos?)$/i.test(valor.trim())) return null;
  const semSufixo = valor.replace(/\s*\(outr[ao]s?\)\s*$/i, "").trim();
  if (!semSufixo || igual(semSufixo, nome)) return null;
  return semSufixo;
}

function parteEmTexto(p: Parte, nome: string): string | null {
  if (!p.valor) return null;
  if (!p.rotulo) return p.valor;
  const v = valorUtil(p.valor, nome);
  if (!v) return null;
  if (p.rotulo === "dirigida_por") return `dirigida por ${v}`;
  if (p.rotulo.startsWith("motivo_")) return `motivo: ${v}`;
  if (p.rotulo.startsWith("tipo_") || p.rotulo === "resultado" || p.rotulo.startsWith("situacao_")) return v;
  return `${p.rotulo.replace(/_/g, " ")}: ${v}`;
}

export type TextoAndamento = {
  /** Nome do andamento, com o prefixo de grau ("[G1] ") quando houver. */
  titulo: string;
  /** Complemento em texto corrido, ou null. */
  detalhe: string | null;
  /** Aviso quando o nome não veio do CNJ e foi deduzido pelo tipo do complemento. */
  nota: string | null;
};

/** Texto de um andamento para mostrar na tela, a partir do que está gravado. */
export function textoAndamento(m: { descricao: string; complemento?: string | null }): TextoAndamento {
  const bruto = consertarAcentos(m.descricao ?? "");
  const prefixo = bruto.match(/^\[[A-Z0-9]{1,4}\] /)?.[0] ?? "";
  let nome = bruto.slice(prefixo.length);
  let nota: string | null = null;
  const partes = partesDoComplemento(m.complemento).sort((a, b) => posicao(a.rotulo) - posicao(b.rotulo));
  const rotulos = new Set(partes.map((p) => p.rotulo));

  if (semNomeNoCnj(nome)) {
    // Sem nome, mas o rótulo do complemento diz de que família é o ato.
    const deduzido = nomeDeduzido(rotulos);
    if (deduzido) {
      const codigo = nome.match(/\(código \d+\)/)?.[0];
      nota = `nome deduzido pelo tipo, o CNJ não informou${codigo ? ` ${codigo}` : ""}`;
      nome = deduzido;
    }
  } else if (rotulos.has("situacao_da_audiencia") || rotulos.has("dirigida_por")) {
    // Na tabela do CNJ as audiências se chamam só "de Instrução", "de Conciliação", "Preliminar".
    if (/^de /i.test(nome)) nome = `Audiência ${nome}`;
    else if (/^preliminar$/i.test(nome.trim())) nome = "Audiência preliminar";
  }

  const validas = partes.filter((p) => parteEmTexto(p, nome));
  // Um motivo sozinho dispensa a palavra "motivo" ("Remessa: em grau de recurso").
  const textos = validas.length === 1 && validas[0].rotulo?.startsWith("motivo_") ? [valorUtil(validas[0].valor, nome) as string] : validas.map((p) => parteEmTexto(p, nome) as string);
  return { titulo: `${prefixo}${nome}`, detalhe: textos.length ? textos.join(", ") : null, nota };
}

/** O andamento em uma linha: "Petição: Contestação", "Audiência de Instrução: designada, dirigida por Juiz(a)". */
export function linhaDoAndamento(m: { descricao: string; complemento?: string | null }): string {
  const t = textoAndamento(m);
  return `${t.detalhe ? `${t.titulo}: ${t.detalhe}` : t.titulo}${t.nota ? ` (${t.nota})` : ""}`;
}
