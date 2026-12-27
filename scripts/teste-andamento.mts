// Teste do texto do andamento para a tela (src/lib/andamento-texto.ts) e da identidade do
// andamento (src/lib/movimento.ts). Roda com: npm run teste:andamento   (não usa banco nem internet)
import { consertarAcentos, linhaDoAndamento, textoAndamento } from "../src/lib/andamento-texto";
import { hashGravado, hashMov, semRepetidosSemNome } from "../src/lib/movimento";

let falhas = 0;
const eq = (nome: string, obtido: unknown, esperado: unknown) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(ok ? "ok  " : "ERRO", nome, ok ? "" : `-> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`);
};
const linha = (descricao: string, complemento: string | null = null) => linhaDoAndamento({ descricao, complemento });

// ---- as formas mais comuns gravadas hoje (contadas no banco em 27/12/2026)
eq("petição genérica perde o '(outras)'", linha("Petição", "Petição (outras): tipo_de_peticao"), "Petição");
eq("petição com tipo", linha("Petição", "Contestação: tipo_de_peticao"), "Petição: Contestação");
eq("conclusão", linha("Conclusão", "para despacho: tipo_de_conclusao"), "Conclusão: para despacho");
eq("expedição de certidão", linha("Expedição de documento", "Certidão: tipo_de_documento"), "Expedição de documento: Certidão");
eq("'Outros documentos' não diz nada", linha("Expedição de documento", "Outros documentos: tipo_de_documento"), "Expedição de documento");
eq("documento juntado", linha("Documento", "Aviso de recebimento (AR): tipo_de_documento"), "Documento: Aviso de recebimento (AR)");
eq("mandado", linha("Mandado", "não entregue ao destinatário: resultado"), "Mandado: não entregue ao destinatário");
eq("remessa com motivo", linha("Remessa", "em grau de recurso: motivo_da_remessa"), "Remessa: em grau de recurso");
eq("remessa por 'outros motivos' fica só Remessa", linha("Remessa", "outros motivos: motivo_da_remessa"), "Remessa");
eq("distribuição", linha("Distribuição", "sorteio: tipo_de_distribuicao_redistribuicao"), "Distribuição: sorteio");

// ---- audiências
eq("audiência ganha a palavra Audiência", linha("de Instrução", "Juiz(a): dirigida_por; designada: situacao_da_audiencia"), "Audiência de Instrução: designada, dirigida por Juiz(a)");
eq("mesma audiência com as partes em outra ordem dá o mesmo texto", linha("de Instrução", "designada: situacao_da_audiencia; Juiz(a): dirigida_por"), "Audiência de Instrução: designada, dirigida por Juiz(a)");
eq("audiência com prefixo de grau", linha("[JE] de Conciliação", "cancelada: situacao_da_audiencia; Juiz(a): dirigida_por"), "[JE] Audiência de Conciliação: cancelada, dirigida por Juiz(a)");
eq("audiência preliminar", linha("Preliminar", "realizada: situacao_da_audiencia"), "Audiência preliminar: realizada");
eq("'Para julgamento de mérito' não é audiência", linha("Para julgamento de mérito"), "Para julgamento de mérito");

// ---- andamento sem nome no CNJ
const SEM = "Andamento sem descrição no CNJ (consulte o jus.br)";
eq("sem nome e sem complemento continua como está", linha(SEM), SEM);
eq("sem nome com código continua como está", linha(`${SEM} (código 15238)`), `${SEM} (código 15238)`);
eq("sem nome + tipo de petição vira Petição, com o aviso de que é dedução", linha(SEM, "Petição (outras): tipo_de_peticao"), "Petição (nome deduzido pelo tipo, o CNJ não informou)");
eq("sem nome + conclusão", linha(`[G1] ${SEM}`, "para despacho: tipo_de_conclusao"), "[G1] Conclusão: para despacho (nome deduzido pelo tipo, o CNJ não informou)");
eq("sem nome + documento: não afirma se foi juntado ou expedido", linha(`[G1] ${SEM}`, "Mandado: tipo_de_documento"), "[G1] Documento (juntado ou expedido): Mandado (nome deduzido pelo tipo, o CNJ não informou)");
eq("sem nome + distribuição: o rótulo serve às duas", linha(SEM, "sorteio: tipo_de_distribuicao_redistribuicao"), "Distribuição ou redistribuição: sorteio (nome deduzido pelo tipo, o CNJ não informou)");
eq("sem nome + motivo de redistribuição é redistribuição", linha(SEM, "sorteio: tipo_de_distribuicao_redistribuicao; incompetência: motivo_da_redistribuicao"), "Redistribuição: sorteio, motivo: incompetência (nome deduzido pelo tipo, o CNJ não informou)");
eq("sem nome com rótulos de audiência", linha(SEM, "Juiz(a): dirigida_por; designada: situacao_da_audiencia"), "Audiência: designada, dirigida por Juiz(a) (nome deduzido pelo tipo, o CNJ não informou)");
eq("sem nome com código mantém o código no aviso", textoAndamento({ descricao: `${SEM} (código 15238)`, complemento: "para despacho: tipo_de_conclusao" }), { titulo: "Conclusão", detalhe: "para despacho", nota: "nome deduzido pelo tipo, o CNJ não informou (código 15238)" });
eq("andamento com nome não tem aviso", textoAndamento({ descricao: "Petição", complemento: "Contestação: tipo_de_peticao" }).nota, null);

// ---- acento quebrado e texto livre
eq("acento em codificação dobrada", consertarAcentos("alteração de competência do Ã³rgÃ£o"), "alteração de competência do órgão");
eq("texto certo não muda", consertarAcentos("São João, ação, AÇÃO, Ã"), "São João, ação, AÇÃO, Ã");
eq("redistribuição com acento quebrado", linha("Redistribuição", "alteração de competência do Ã³rgÃ£o: motivo_da_redistribuicao; sorteio: tipo_de_distribuicao_redistribuicao"), "Redistribuição: sorteio, motivo: alteração de competência do órgão");
eq("texto livre do jus.br fica inteiro", linha("Mandado devolvido não entregue ao destinatário", "imóvel fechado e moradores não encontrados"), "Mandado devolvido não entregue ao destinatário: imóvel fechado e moradores não encontrados");
eq("texto livre com dois-pontos e ponto e vírgula fica inteiro", linha("Juntada", "Ofício nº 12: resposta do banco; segue anexo"), "Juntada: Ofício nº 12: resposta do banco; segue anexo");
eq("rótulo desconhecido aparece legível", linha("Leilão", "positivo: resultado_do_leilao"), "Leilão: resultado do leilao: positivo");
eq("sem complemento", textoAndamento({ descricao: "Mero expediente", complemento: null }), { titulo: "Mero expediente", detalhe: null, nota: null });

// ---- casos levantados na revisão
eq("'Recurso (outros)' perde só o sufixo, não some", linha("Petição", "Recurso (outros): tipo_de_peticao"), "Petição: Recurso");
eq("'Certidão (outras)' idem", linha("Expedição de documento", "Certidão (outras): tipo_de_documento"), "Expedição de documento: Certidão");
eq("texto livre com um trecho que termina em palavra de rótulo fica inteiro", linha("Audiência", "sem acordo; próxima etapa: resultado"), "Audiência: sem acordo; próxima etapa: resultado");
eq("texto livre misturado com rótulo fica inteiro", linha("Juntada", "Ofício; resposta do banco: tipo_de_documento"), "Juntada: Ofício; resposta do banco: tipo_de_documento");
eq("ato com 'dirigida por' que não é audiência mantém o nome", linha("Sessão do Tribunal do Júri", "Juiz(a): dirigida_por"), "Sessão do Tribunal do Júri: dirigida por Juiz(a)");
eq("Ã de verdade em maiúsculas não é mexido", [consertarAcentos("MANHÃ\u00A0DO DIA"), consertarAcentos("«IRMû")], ["MANHÃ\u00A0DO DIA", "«IRMû"]);
eq("acento quebrado no começo do texto", consertarAcentos("Ã³rgÃ£o julgador"), "órgão julgador");

// ---- identidade do andamento: a ordem das partes do complemento não cria andamento novo
const base = { dataHora: "2021-09-28T16:01:23.000Z", codigo: 12740, descricao: "de Conciliação" };
eq("mesma identidade com as partes em outra ordem", hashMov({ ...base, complemento: "cancelada: situacao_da_audiencia; Juiz(a): dirigida_por" }) === hashMov({ ...base, complemento: "Juiz(a): dirigida_por; cancelada: situacao_da_audiencia" }), true);
eq("situação diferente é outro andamento", hashMov({ ...base, complemento: "cancelada: situacao_da_audiencia; Juiz(a): dirigida_por" }) === hashMov({ ...base, complemento: "designada: situacao_da_audiencia; Juiz(a): dirigida_por" }), false);
eq("prefixo de grau continua fora da identidade", hashMov({ ...base, descricao: "[JE] de Conciliação", complemento: null }) === hashMov({ ...base, complemento: null }), true);
eq("sem complemento, nulo e vazio são iguais", hashMov({ ...base, complemento: null }) === hashMov({ ...base, complemento: "" }), true);
eq("identidade do gravado bate com a do recebido", hashGravado({ data_hora: base.dataHora, codigo: base.codigo, descricao: base.descricao, complemento: "Juiz(a): dirigida_por; cancelada: situacao_da_audiencia" }) === hashMov({ ...base, complemento: "cancelada: situacao_da_audiencia; Juiz(a): dirigida_por" }), true);
eq("data diferente é outro andamento", hashMov({ ...base, complemento: null }) === hashMov({ ...base, dataHora: "2021-09-28T16:01:24.000Z", complemento: null }), false);

// ---- andamento sem nome que repete um com nome do mesmo instante
type M = { instante: string; descricao: string; complemento?: string | null };
const limpar = (movs: M[]) => semRepetidosSemNome(movs, (m) => m).map((m) => `${m.descricao}${m.complemento ? ` | ${m.complemento}` : ""}`);
const T1 = "2026-02-12T14:15:18.000Z", T2 = "2026-02-12T14:15:19.000Z";
eq("sem nome no mesmo instante de um com nome sai", limpar([{ instante: T1, descricao: "[JE] Mero expediente" }, { instante: T1, descricao: `[G1] ${SEM}` }]), ["[JE] Mero expediente"]);
eq("a ordem de chegada não importa", limpar([{ instante: T1, descricao: SEM }, { instante: T1, descricao: "Mero expediente" }]), ["Mero expediente"]);
eq("sem nome sozinho no instante fica", limpar([{ instante: T1, descricao: "Mero expediente" }, { instante: T2, descricao: SEM }]), ["Mero expediente", SEM]);
eq("sem nome com o mesmo complemento (em outra ordem) sai", limpar([{ instante: T1, descricao: "de Instrução", complemento: "Juiz(a): dirigida_por; designada: situacao_da_audiencia" }, { instante: T1, descricao: SEM, complemento: "designada: situacao_da_audiencia; Juiz(a): dirigida_por" }]), ["de Instrução | Juiz(a): dirigida_por; designada: situacao_da_audiencia"]);
eq("sem nome com complemento próprio fica (é outro ato)", limpar([{ instante: T1, descricao: "Mero expediente" }, { instante: T1, descricao: SEM, complemento: "Petição (outras): tipo_de_peticao" }]), ["Mero expediente", `${SEM} | Petição (outras): tipo_de_peticao`]);
eq("dois com nome no mesmo instante ficam os dois", limpar([{ instante: T1, descricao: "Homologação de Transação" }, { instante: T1, descricao: "Gratuidade da Justiça" }]), ["Homologação de Transação", "Gratuidade da Justiça"]);
eq("dois sem nome no mesmo instante, sem nenhum com nome, ficam", limpar([{ instante: T1, descricao: SEM }, { instante: T1, descricao: `${SEM} (código 15238)` }]).length, 2);
eq("sem nome COM código fica: é um ato identificável", limpar([{ instante: T1, descricao: "Conclusão" }, { instante: T1, descricao: `${SEM} (código 15238)` }]), ["Conclusão", `${SEM} (código 15238)`]);
eq("sem nome com código no campo próprio também fica", semRepetidosSemNome([{ instante: T1, descricao: "Conclusão", codigo: 51 as number | null }, { instante: T1, descricao: SEM, codigo: 15238 as number | null }], (m) => m).length, 2);

console.log(falhas ? `\n${falhas} caso(s) com ERRO` : "\ntodos os casos passaram");
process.exit(falhas ? 1 : 0);
