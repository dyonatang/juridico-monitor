/**
 * Camada de dados — Firebase Firestore (firebase-admin, somente servidor).
 *
 * Coleções:
 *   empresas/{id}
 *   documentos/{numero}          id = CPF/CNPJ só dígitos  (garante unicidade)
 *   processos/{numero_cnj}       id = 20 dígitos           (garante unicidade)
 *   movimentacoes/{processo_hash} id = `${numero_cnj}_${hash}` (evita duplicata)
 *   alertas/{id}
 *   sync_log/{id}
 *
 * Datas são gravadas como ISO-8601 (string) — ordenam corretamente e viajam bem pro React.
 * As listas são pequenas (dezenas de processos), então filtramos no Firestore por igualdade
 * e ordenamos em memória — isso dispensa índices compostos.
 */
import { readFileSync } from "node:fs";
import { getApps, initializeApp, cert, applicationDefault, type App } from "firebase-admin/app";
import { getFirestore, type Firestore, type Query, type DocumentSnapshot } from "firebase-admin/firestore";
import type { Alerta, Arquivo, DocumentoMonitorado, Movimentacao, Prazo, Processo, Publicacao } from "./types";
import { diasEntre, mesmaDescricao, somarDias, type PrazoLido } from "./prazos";
import { hashGravado, semRepetidosSemNome } from "./movimento";
import { hojeEmBrasilia } from "./format";

let app: App | null = null;
let resolvedProjectId: string | undefined;

/** ID do projeto Firebase (para nome do bucket etc.). */
export function projectId(): string {
  fs();
  const id = resolvedProjectId || process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
  if (!id) throw new Error("Defina FIREBASE_PROJECT_ID");
  return id;
}
export function fs(): Firestore {
  if (!app) {
    if (getApps().length) app = getApps()[0];
    else {
      let json = process.env.FIREBASE_SERVICE_ACCOUNT;
      const arquivo = process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
      if (!json && arquivo) json = readFileSync(arquivo, "utf8"); // caminho do JSON baixado do console
      const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT;
      if (json) {
        const sa = JSON.parse(json);
        resolvedProjectId = sa.project_id;
        app = initializeApp({ credential: cert(sa), projectId: sa.project_id });
      } else if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
        app = initializeApp({
          credential: cert({
            projectId,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
          }),
          projectId,
        });
      } else {
        // Firebase App Hosting / Cloud Run: credenciais automáticas.
        app = initializeApp({ credential: applicationDefault(), projectId });
      }
      resolvedProjectId = resolvedProjectId || projectId;
    }
  }
  return getFirestore(app);
}

export const agora = () => new Date().toISOString();
export const novoId = (col: string) => fs().collection(col).doc().id;
const toObj = <T>(d: DocumentSnapshot): T => ({ id: d.id, ...(d.data() as object) }) as T;
const all = async <T>(q: Query): Promise<T[]> => (await q.get()).docs.map((d) => toObj<T>(d));
const desc = <T extends { created_at?: string }>(a: T, b: T) => (b.created_at ?? "").localeCompare(a.created_at ?? "");
/** Mais recente primeiro: usa a data do campo indicado, caindo para created_at quando ausente. */
const descPor = <T extends { created_at?: string }>(campo: keyof T) => (a: T, b: T) =>
  String((b[campo] as unknown as string) ?? b.created_at ?? "").localeCompare(String((a[campo] as unknown as string) ?? a.created_at ?? ""));

// ------------------------------------------------------------- Memória curta de leitura
/**
 * O servidor (App Hosting, us-central1 — São Paulo não é oferecido) fica longe do Firestore
 * (southamerica-east1): medido em 09/11/2026, cada consulta custa ~150 ms. Navegar entre as
 * telas relê quase sempre as mesmas listas, então elas ficam guardadas por alguns segundos.
 * Qualquer gravação feita por este servidor limpa tudo na hora (`limparCache`), e a geração
 * impede que uma leitura iniciada antes da gravação guarde o dado velho.
 * Com 2 instâncias, a outra pode mostrar o dado anterior por até MEMORIA_MS.
 */
const MEMORIA_MS = 30_000;
const memoria = new Map<string, { ate: number; valor: Promise<unknown> }>();
let geracao = 0;
export const geracaoAtual = () => geracao;
export function limparCache() {
  geracao++;
  memoria.clear();
}
async function lembrar<T>(chave: string, ler: () => Promise<T>): Promise<T> {
  const agoraMs = Date.now();
  const achado = memoria.get(chave);
  if (achado && achado.ate > agoraMs) return structuredClone((await achado.valor) as T); // cópia: quem recebe pode ordenar/alterar
  const minhaGeracao = geracao;
  const valor = ler();
  memoria.set(chave, { ate: agoraMs + MEMORIA_MS, valor });
  try {
    const v = await valor;
    if (geracao !== minhaGeracao && memoria.get(chave)?.valor === valor) memoria.delete(chave); // gravação no meio: não guarda
    return structuredClone(v);
  } catch (e) {
    if (memoria.get(chave)?.valor === valor) memoria.delete(chave);
    throw e;
  }
}
/** Executa uma gravação e invalida a memória de leitura. */
async function gravando<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } finally {
    limparCache();
  }
}

/** Remove chaves undefined (Firestore rejeita undefined). */
const limpar = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

// ------------------------------------------------------------- Documentos
export function listarDocumentos(apenasAtivos = false): Promise<DocumentoMonitorado[]> {
  return lembrar(`documentos:${apenasAtivos}`, async () => {
    let q: Query = fs().collection("documentos");
    if (apenasAtivos) q = q.where("ativo", "==", true);
    return (await all<DocumentoMonitorado>(q)).sort(desc);
  });
}
export function getDocumento(id: string) {
  return lembrar(`documento:${id}`, async () => {
    const d = await fs().collection("documentos").doc(id).get();
    return d.exists ? toObj<DocumentoMonitorado>(d) : null;
  });
}
export async function getDocumentoPorTracking(trackingId: string) {
  const r = await fs().collection("documentos").where("provider_tracking_id", "==", trackingId).limit(1).get();
  return r.empty ? null : toObj<DocumentoMonitorado>(r.docs[0]);
}
export async function criarDocumento(
  data: Omit<DocumentoMonitorado, "id" | "created_at" | "ativo" | "provider" | "provider_tracking_id" | "ultimo_check" | "ultimo_erro">,
): Promise<DocumentoMonitorado> {
  return gravando(async () => {
    const ref = fs().collection("documentos").doc(data.numero);
    if ((await ref.get()).exists) throw new Error("Este documento já está cadastrado");
    const doc: DocumentoMonitorado = {
      id: ref.id,
      ...data,
      ativo: true,
      provider: null,
      provider_tracking_id: null,
      ultimo_check: null,
      ultimo_erro: null,
      created_at: agora(),
    };
    await ref.set(limpar({ ...doc, id: undefined }));
    return doc;
  });
}

// -------------------------------------------------------------- Processos
export function listarProcessos(f: { documento_id?: string; apenasAtivos?: boolean } = {}): Promise<Processo[]> {
  return lembrar(`processos:${f.documento_id ?? ""}:${!!f.apenasAtivos}`, async () => {
    let q: Query = fs().collection("processos");
    if (f.documento_id) q = q.where("documento_id", "==", f.documento_id);
    if (f.apenasAtivos) q = q.where("ativo", "==", true);
    return (await all<Processo>(q)).sort(descPor("ultima_movimentacao_em"));
  });
}
/** `fresco`: ignora a memória — use antes de ler-alterar-gravar (ex.: listas de prazos). */
export function getProcesso(id: string, opts: { fresco?: boolean } = {}) {
  const ler = async () => {
    const d = await fs().collection("processos").doc(id).get();
    return d.exists ? toObj<Processo>(d) : null;
  };
  return opts.fresco ? ler() : lembrar(`processo:${id}`, ler);
}
export const getProcessoPorNumero = (numeroDigits: string) => getProcesso(numeroDigits, { fresco: true });
export async function getProcessoPorTracking(trackingId: string) {
  const r = await fs().collection("processos").where("provider_tracking_id", "==", trackingId).limit(1).get();
  return r.empty ? null : toObj<Processo>(r.docs[0]);
}
export async function criarProcesso(data: Omit<Processo, "id" | "created_at" | "ativo" | "ultimo_check" | "ultimo_erro" | "total_movimentacoes" | "ultima_movimentacao_em" | "resumo_status" | "classificacao_risco" | "valor_provisionado" | "pontos_controvertidos" | "proximos_prazos" | "aviso_fonte">): Promise<Processo> {
  return gravando(async () => {
    const ref = fs().collection("processos").doc(data.numero_cnj);
    if ((await ref.get()).exists) throw new Error("Este processo já está cadastrado");
    const p: Processo = {
      id: ref.id,
      ...data,
      ativo: true,
      ultimo_check: null,
      ultimo_erro: null,
      total_movimentacoes: 0,
      ultima_movimentacao_em: null,
      resumo_status: null,
      classificacao_risco: null,
      valor_provisionado: null,
      pontos_controvertidos: null,
      proximos_prazos: null,
      created_at: agora(),
    };
    await ref.set(limpar({ ...p, id: undefined }));
    return p;
  });
}
export type PrazoComProcesso = { prazo: Prazo; processo: Processo };
/**
 * Prazos/audiências em aberto de todos os processos ativos, ordenados por data (mais próximo
 * primeiro). Cumprido não entra. `diasVencidos` traz também os que já passaram há até N dias e
 * ninguém marcou como cumprido (o painel mostra à parte, para não sumirem sem ninguém ver); esses
 * vêm todos, sem contar para o `limite`.
 */
export async function listarProximosPrazos(limite = 10, diasVencidos = 0): Promise<PrazoComProcesso[]> {
  const processos = await listarProcessos({ apenasAtivos: true });
  const hoje = hojeEmBrasilia(); // não agora().slice(0,10): em UTC, das 21h às 24h já seria "amanhã"
  const desde = diasVencidos > 0 ? somarDias(hoje, -diasVencidos) : hoje;
  const todos: PrazoComProcesso[] = [];
  for (const processo of processos) {
    for (const prazo of processo.proximos_prazos ?? []) {
      if (prazo.data >= desde && !prazo.cumprido_em) todos.push({ prazo, processo });
    }
  }
  todos.sort((a, b) => a.prazo.data.localeCompare(b.prazo.data));
  // v2.12: o limite vale só para os que ainda vão vencer. Os vencidos vêm primeiro na ordem; se
  // entrassem na conta, muitos vencidos sem baixa tirariam os prazos futuros da tela.
  const vencidos = todos.filter((x) => x.prazo.data < hoje);
  return [...vencidos, ...todos.filter((x) => x.prazo.data >= hoje).slice(0, limite)];
}
/**
 * v2.8 — altera a lista de prazos de um processo dentro de uma transação: o robô e o usuário podem
 * mexer na mesma lista ao mesmo tempo, e ler-alterar-gravar sem transação faria um apagar o que o
 * outro acabou de gravar. `f` recebe a lista atual e devolve a nova (ou null para não gravar);
 * pode ser chamada mais de uma vez, então não pode ter efeito fora dela.
 */
export async function alterarPrazos(processoId: string, f: (atuais: Prazo[]) => Prazo[] | null): Promise<boolean> {
  return gravando(() =>
    fs().runTransaction(async (tx) => {
      const ref = fs().collection("processos").doc(processoId);
      const d = await tx.get(ref);
      if (!d.exists) return false;
      const novos = f((d.get("proximos_prazos") as Prazo[] | null) ?? []);
      if (!novos) return false;
      tx.update(ref, { proximos_prazos: novos });
      return true;
    }),
  );
}
/** Dois prazos automáticos com a mesma descrição e datas até este tanto de dias de distância são o mesmo ato publicado duas vezes. */
const DIAS_MESMO_ATO = 10;
/**
 * v2.8 — acrescenta prazos criados pelo sistema a um processo. Não duplica: pula o prazo cujo id
 * já existe (a mesma publicação lida de novo) e o que repete um prazo automático de mesma
 * descrição e data igual ou anterior próxima (a mesma intimação sai mais de uma vez no Diário, e
 * vale a primeira). Prazo anotado à mão NÃO bloqueia: duas obrigações diferentes podem cair no
 * mesmo dia, e perder um prazo é pior do que mostrar um repetido. Devolve os que entraram.
 */
export async function adicionarPrazosAutomaticos(processoId: string, novos: Prazo[]): Promise<Prazo[]> {
  if (!novos.length) return [];
  const emOrdem = [...novos].sort((a, b) => a.data.localeCompare(b.data)); // o mais cedo primeiro: é ele que fica
  let entram: Prazo[] = [];
  await alterarPrazos(processoId, (atuais) => {
    entram = [];
    let lista = [...atuais];
    for (const n of emOrdem) {
      if (lista.some((x) => x.id === n.id)) continue;
      // O mesmo ato publicado de novo: automático, ainda em aberto, mesma descrição, data próxima.
      // Prazo já cumprido não conta (uma intimação reiterada depois de cumprida é obrigação nova).
      const gemeos = lista.filter((x) => x.origem === "publicacao" && !x.cumprido_em && diasEntre(x.data, n.data) <= DIAS_MESMO_ATO && mesmaDescricao(x.descricao, n.descricao));
      if (gemeos.some((x) => x.data <= n.data)) continue; // já existe um igual ou mais cedo: vale ele
      // Todos os gêmeos são mais tarde: o novo (mais cedo) fica no lugar dos que ainda são só estimativa.
      const saem = new Set(gemeos.filter((x) => x.estimado).map((x) => x.id));
      if (saem.size) lista = lista.filter((x) => !saem.has(x.id));
      lista.push(n);
      entram.push(n);
    }
    return entram.length ? lista : null;
  });
  return entram;
}
export async function contarProcessosAtivos() {
  return (await fs().collection("processos").where("ativo", "==", true).count().get()).data().count;
}
export async function contarDocumentosAtivos() {
  return (await fs().collection("documentos").where("ativo", "==", true).count().get()).data().count;
}

// ---------------------------------------------------------- Atualização / exclusão genéricas
export type Colecao = "documentos" | "processos";
export async function atualizar(col: Colecao | "alertas", id: string, patch: Record<string, unknown>) {
  return gravando(async () => {
    await fs().collection(col).doc(id).update(limpar(patch));
  });
}
export async function excluir(col: Colecao, id: string) {
  return gravando(async () => {
    const db = fs();
    const batch = db.batch();
    if (col === "processos") {
      for (const c of ["movimentacoes", "alertas"]) {
        const r = await db.collection(c).where("processo_id", "==", id).get();
        r.docs.forEach((d) => batch.delete(d.ref));
      }
    } else {
      const rProc = await db.collection("processos").where("documento_id", "==", id).get();
      rProc.docs.forEach((d) => batch.update(d.ref, { documento_id: null }));
      const rVinculados = await db.collection("documentos").where("vinculo_id", "==", id).get();
      rVinculados.docs.forEach((d) => batch.update(d.ref, { vinculo_id: null }));
      const rAlertas = await db.collection("alertas").where("documento_id", "==", id).get();
      rAlertas.docs.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(db.collection(col).doc(id));
    await batch.commit();
  });
}

// ---------------------------------------------------------- Movimentações
/** Tira o sem-nome repetido (ver movimento.ts) de uma lista que pode misturar processos. */
const semRepetidosDeUmProcesso = <T extends Pick<Movimentacao, "processo_id" | "data_hora" | "descricao" | "complemento" | "codigo">>(movs: T[]): T[] =>
  semRepetidosSemNome(movs, (m) => ({ instante: `${m.processo_id}|${m.data_hora}`, descricao: m.descricao, complemento: m.complemento, codigo: m.codigo }));
export async function listarMovimentacoes(processoId: string, limite?: number): Promise<Movimentacao[]> {
  const todas = await lembrar(`movs:${processoId}`, () => all<Movimentacao>(fs().collection("movimentacoes").where("processo_id", "==", processoId)));
  // Esconde duplicatas antigas (gravadas antes da correção do prefixo de grau): fica a 1ª gravada.
  todas.sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
  const vistas = new Set<string>();
  const r = todas.filter((m) => {
    const k = hashGravado(m);
    if (vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
  // E o andamento sem nome que repete um com nome do mesmo instante (ver movimento.ts).
  const limpos = semRepetidosDeUmProcesso(r);
  limpos.sort((a, b) => b.data_hora.localeCompare(a.data_hora));
  return limite ? limpos.slice(0, limite) : limpos;
}
/** Identidades dos andamentos já gravados, recalculadas pelo conteúdo (ver movimento.ts). */
export async function hashesDoProcesso(processoId: string): Promise<Set<string>> {
  return (await andamentosConhecidos(processoId)).hashes;
}
/** O que já está gravado do processo: as identidades e o mínimo de cada andamento para reconhecer repetição. */
export async function andamentosConhecidos(processoId: string): Promise<{ hashes: Set<string>; movs: Pick<Movimentacao, "data_hora" | "codigo" | "descricao" | "complemento" | "fonte">[] }> {
  const r = await fs().collection("movimentacoes").where("processo_id", "==", processoId).select("data_hora", "codigo", "descricao", "complemento", "fonte").get();
  const movs = r.docs.map((d) => d.data() as Movimentacao);
  return { hashes: new Set(movs.map(hashGravado)), movs };
}
/**
 * Andamentos copiados à mão do jus.br (fonte "jusbr"). O texto do jus.br é diferente do DataJud
 * (que usa a tabela do CNJ), então o hash não pega a repetição: o robô usa o DIA (UTC — é o dia que
 * o jus.br mostra) pra reconhecer que o DataJud alcançou o que já tinha sido copiado.
 */
export async function movimentosJusbr(processoId: string): Promise<{ id: string; data_hora: string }[]> {
  const r = await fs().collection("movimentacoes").where("processo_id", "==", processoId).where("fonte", "==", "jusbr").select("data_hora").get();
  return r.docs.map((d) => ({ id: d.id, data_hora: String(d.get("data_hora")) }));
}
export async function excluirMovimentacoes(ids: string[]) {
  return gravando(async () => {
    const db = fs();
    for (let i = 0; i < ids.length; i += 400) {
      const batch = db.batch();
      for (const id of ids.slice(i, i + 400)) batch.delete(db.collection("movimentacoes").doc(id));
      await batch.commit();
    }
  });
}
export async function inserirMovimentacoes(
  processoId: string,
  movs: Omit<Movimentacao, "id" | "processo_id" | "created_at">[],
): Promise<Movimentacao[]> {
  return gravando(async () => {
    if (movs.length === 0) return [];
    const db = fs();
    const out: Movimentacao[] = [];
    const ts = agora();
    // lotes de 400 (limite do batch é 500)
    for (let i = 0; i < movs.length; i += 400) {
      const batch = db.batch();
      for (const m of movs.slice(i, i + 400)) {
        const id = `${processoId}_${m.hash}`;
        const mov: Movimentacao = { id, processo_id: processoId, ...m, created_at: ts };
        batch.set(db.collection("movimentacoes").doc(id), limpar({ ...mov, id: undefined }));
        out.push(mov);
      }
      await batch.commit();
    }
    return out;
  });
}
/** Andamentos gravados desde `desdeISO` que ainda não têm explicação (v2.0). Sem memória. */
export async function movimentacoesSemExplicacao(desdeISO: string): Promise<Movimentacao[]> {
  const r = await all<Movimentacao>(fs().collection("movimentacoes").where("created_at", ">=", desdeISO).orderBy("created_at", "desc").limit(500));
  // Não gasta explicação com o sem-nome que a tela esconde por repetir um ato com nome.
  return semRepetidosDeUmProcesso(r).filter((m) => !m.explicado_em);
}
/** Grava as explicações nos andamentos e repete o texto nos alertas desses andamentos. */
export async function salvarExplicacoes(itens: { id: string; explicacao: string; o_que_fazer: string | null; importancia: "alta" | "media" | "baixa" }[]) {
  if (!itens.length) return;
  return gravando(async () => {
    const db = fs();
    const ts = agora();
    const batch = db.batch();
    for (const i of itens) {
      batch.update(db.collection("movimentacoes").doc(i.id), { explicacao: i.explicacao, o_que_fazer: i.o_que_fazer, importancia: i.importancia, explicado_em: ts });
    }
    for (let k = 0; k < itens.length; k += 30) {
      const fatia = itens.slice(k, k + 30);
      const alertas = await db.collection("alertas").where("movimentacao_id", "in", fatia.map((i) => i.id)).get();
      for (const a of alertas.docs) {
        const i = fatia.find((x) => x.id === a.get("movimentacao_id"))!;
        batch.update(a.ref, { explicacao: i.explicacao, o_que_fazer: i.o_que_fazer, importancia: i.importancia });
      }
    }
    await batch.commit();
  });
}
/**
 * 2.0 (gráficos): andamentos pela data do ATO (não da gravação) desde `desdeDia` (AAAA-MM-DD),
 * só com os campos dos gráficos e sem as duplicatas antigas. Consulta de um campo só (sem índice).
 */
export function movimentacoesPorDataDoAto(desdeDia: string): Promise<Pick<Movimentacao, "processo_id" | "data_hora" | "importancia">[]> {
  return lembrar(`porAto:${desdeDia}`, async () => {
    const r = await fs().collection("movimentacoes").where("data_hora", ">=", desdeDia)
      .select("processo_id", "data_hora", "codigo", "descricao", "complemento", "importancia").get();
    const vistas = new Set<string>();
    const out: Pick<Movimentacao, "processo_id" | "data_hora" | "importancia">[] = [];
    for (const d of r.docs) {
      const m = d.data() as Movimentacao;
      const k = `${m.processo_id}|${hashGravado(m)}`;
      if (vistas.has(k)) continue;
      vistas.add(k);
      out.push({ processo_id: m.processo_id, data_hora: m.data_hora, importancia: m.importancia ?? null });
    }
    return out;
  });
}
/**
 * Andamentos cuja DATA DO ATO é a partir de `desdeISO` (documentos completos, sem duplicatas).
 * Diferente de movimentacoesRecentes, que olha quando o andamento entrou no sistema: a
 * primeira carga de um processo grava o histórico inteiro de uma vez (ex.: 325 andamentos
 * desde 2015 do 0001331-69.2015 em 09/11/2026), e isso não é "movimentação da semana".
 */
export function movimentacoesComAtoDesde(desdeISO: string): Promise<Movimentacao[]> {
  const desde = desdeISO.slice(0, 13); // arredonda à hora para a memória ser reaproveitada
  return lembrar(`atoDesde:${desde}`, async () => {
    const todas = await all<Movimentacao>(fs().collection("movimentacoes").where("data_hora", ">=", desde));
    todas.sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
    const vistas = new Set<string>();
    return semRepetidosDeUmProcesso(todas.filter((m) => {
      const k = `${m.processo_id}|${hashGravado(m)}`;
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    }));
  });
}
export function movimentacoesRecentes(desdeISO: string, limite = 300): Promise<Movimentacao[]> {
  const desde = desdeISO.slice(0, 16); // arredonda ao minuto para a memória ser reaproveitada (inclui até 1 min a mais)
  return lembrar(`recentes:${desde}:${limite}`, async () =>
    semRepetidosDeUmProcesso(await all<Movimentacao>(fs().collection("movimentacoes").where("created_at", ">=", desde).orderBy("created_at", "desc").limit(limite))),
  );
}

// ---------------------------------------------------------------- Publicações (DJEN)
export function listarPublicacoesDoProcesso(processoId: string): Promise<Publicacao[]> {
  return lembrar(`pubs:${processoId}`, async () =>
    (await all<Publicacao>(fs().collection("publicacoes").where("processo_id", "==", processoId)))
      .sort((a, b) => b.data_disponibilizacao.localeCompare(a.data_disponibilizacao) || desc(a, b)),
  );
}
/**
 * v2.14 — dia (AAAA-MM-DD) da publicação mais recente de cada processo, para a lista de parados do
 * painel: o robô do Diário não mexe em `ultima_movimentacao_em`. Lê só dois campos por documento
 * e olha dois anos para trás (publicação mais velha que isso não muda quem é parado).
 */
export function ultimaPublicacaoPorProcesso(): Promise<Map<string, string>> {
  const desde = somarDias(hojeEmBrasilia(), -730);
  return lembrar(`ultpub:${desde}`, async () => {
    const snap = await fs().collection("publicacoes").where("data_disponibilizacao", ">=", desde).select("processo_id", "data_disponibilizacao").get();
    const ultima = new Map<string, string>();
    for (const d of snap.docs) {
      const processo = d.get("processo_id") as string | undefined;
      const dia = d.get("data_disponibilizacao") as string | undefined;
      if (processo && dia && dia > (ultima.get(processo) ?? "")) ultima.set(processo, dia);
    }
    return ultima;
  });
}
/** Grava só as publicações que ainda não existem (id determinístico). Retorna as inéditas. */
export async function inserirPublicacoes(itens: Omit<Publicacao, "created_at">[]): Promise<Publicacao[]> {
  if (!itens.length) return [];
  return gravando(async () => {
    const db = fs();
    const refs = itens.map((p) => db.collection("publicacoes").doc(p.id));
    const existentes = new Set((await db.getAll(...refs)).filter((d) => d.exists).map((d) => d.id));
    const novas = itens.filter((p) => !existentes.has(p.id)).map((p) => ({ ...p, created_at: agora() }));
    for (let k = 0; k < novas.length; k += 400) {
      const batch = db.batch();
      for (const p of novas.slice(k, k + 400)) batch.set(db.collection("publicacoes").doc(p.id), limpar(p));
      await batch.commit();
    }
    return novas;
  });
}
export async function publicacoesSemExplicacao(desdeDia: string): Promise<Publicacao[]> {
  const r = await all<Publicacao>(fs().collection("publicacoes").where("data_disponibilizacao", ">=", desdeDia));
  return r.filter((p) => !p.explicado_em);
}
/** v2.8 — publicações com prazo lido pela IA que ainda não virou prazo no processo. */
export async function publicacoesComPrazoPendente(desdeDia: string): Promise<Publicacao[]> {
  const r = await all<Publicacao>(fs().collection("publicacoes").where("data_disponibilizacao", ">=", desdeDia));
  return r.filter((p) => p.prazos_lidos?.length && !p.prazos_anotados_em);
}
export async function marcarPrazosAnotados(ids: string[]) {
  if (!ids.length) return;
  return gravando(async () => {
    const db = fs();
    const ts = agora();
    for (let k = 0; k < ids.length; k += 400) {
      const batch = db.batch();
      for (const id of ids.slice(k, k + 400)) batch.update(db.collection("publicacoes").doc(id), { prazos_anotados_em: ts });
      await batch.commit();
    }
  });
}
/** Grava a explicação na publicação e repete nos alertas dela. */
export async function salvarExplicacoesPublicacoes(itens: { id: string; explicacao: string; o_que_fazer: string | null; prazo: string | null; importancia: "alta" | "media" | "baixa"; prazos_lidos?: PrazoLido[] }[]) {
  if (!itens.length) return;
  return gravando(async () => {
    const db = fs();
    const ts = agora();
    const batch = db.batch();
    for (const i of itens) {
      // prazos_lidos vai na MESMA gravação da explicação: se a anotação no processo falhar depois, a lista fica guardada e a próxima passada tenta de novo.
      batch.update(db.collection("publicacoes").doc(i.id), { explicacao: i.explicacao, o_que_fazer: i.o_que_fazer, prazo: i.prazo, importancia: i.importancia, explicado_em: ts, prazos_lidos: i.prazos_lidos ?? [], prazos_anotados_em: null });
    }
    for (let k = 0; k < itens.length; k += 30) {
      const fatia = itens.slice(k, k + 30);
      const alertas = await db.collection("alertas").where("publicacao_id", "in", fatia.map((i) => i.id)).get();
      for (const a of alertas.docs) {
        const i = fatia.find((x) => x.id === a.get("publicacao_id"))!;
        batch.update(a.ref, { explicacao: i.explicacao, o_que_fazer: i.o_que_fazer, importancia: i.importancia });
      }
    }
    await batch.commit();
  });
}

// ---------------------------------------------------------------- Alertas
export function listarAlertas(f: { apenasNaoLidos?: boolean; limite?: number } = {}): Promise<Alerta[]> {
  return lembrar(`alertas:${!!f.apenasNaoLidos}:${f.limite ?? ""}`, async () => {
    let q: Query = fs().collection("alertas");
    if (f.apenasNaoLidos) q = q.where("lido", "==", false);
    const r = (await all<Alerta>(q)).sort(desc);
    return f.limite ? r.slice(0, f.limite) : r;
  });
}
export function contarAlertasNaoLidos() {
  return lembrar("alertas:contagem", async () => (await fs().collection("alertas").where("lido", "==", false).count().get()).data().count);
}
export async function inserirAlertas(alertas: Omit<Alerta, "id" | "created_at" | "lido" | "notificado_em">[]) {
  return gravando(async () => {
    if (alertas.length === 0) return;
    const db = fs();
    const batch = db.batch();
    const ts = agora();
    for (const a of alertas) {
      batch.set(db.collection("alertas").doc(), limpar({ ...a, lido: false, notificado_em: null, created_at: ts }));
    }
    await batch.commit();
  });
}
export async function marcarAlertasLidos(ids?: string[]): Promise<number> {
  return gravando(async () => {
    const db = fs();
    const refs = ids?.length
      ? ids.map((id) => db.collection("alertas").doc(id))
      : (await db.collection("alertas").where("lido", "==", false).get()).docs.map((d) => d.ref);
    const batch = db.batch();
    refs.forEach((r) => batch.update(r, { lido: true }));
    await batch.commit();
    return refs.length;
  });
}
export async function alertasNaoNotificados(limite = 200): Promise<Alerta[]> {
  const r = await all<Alerta>(fs().collection("alertas").where("notificado_em", "==", null));
  return r.sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, limite);
}
export async function marcarNotificados(ids: string[]) {
  return gravando(async () => {
    const db = fs();
    const batch = db.batch();
    const ts = agora();
    ids.forEach((id) => batch.update(db.collection("alertas").doc(id), { notificado_em: ts }));
    await batch.commit();
  });
}

// --------------------------------------------------------------- Sync log
export type SyncLog = {
  id: string;
  iniciado_em: string;
  finalizado_em: string | null;
  processos_verificados: number;
  novas_movimentacoes: number;
  erros: number;
  detalhes: unknown;
};
export async function iniciarSyncLog(): Promise<string> {
  return gravando(async () => {
    const ref = fs().collection("sync_log").doc();
    await ref.set({ iniciado_em: agora(), finalizado_em: null, processos_verificados: 0, novas_movimentacoes: 0, erros: 0, detalhes: null });
    return ref.id;
  });
}
export async function finalizarSyncLog(id: string, patch: Partial<SyncLog>) {
  return gravando(async () => {
    await fs().collection("sync_log").doc(id).update(limpar({ ...patch, finalizado_em: agora() }));
  });
}
export function ultimoSyncLog(): Promise<SyncLog | null> {
  return lembrar("sync:ultimo", async () => {
    const r = await fs().collection("sync_log").orderBy("iniciado_em", "desc").limit(1).get();
    return r.empty ? null : toObj<SyncLog>(r.docs[0]);
  });
}

// --------------------------------------------------------------- Fontes (v2.4)
/**
 * Conferência manual pelo jus.br (skill /sincronizar-jusbr). Desde 17/11/2026 o DataJud recusa
 * quase toda consulta do TJES/TJSP e o jus.br virou a fonte principal dos andamentos: cada
 * conferência fica registrada aqui e marca `ultimo_check_jusbr` em cada processo conferido.
 */
export type ConferenciaJusbr = { id: string; em: string; processos: string[]; com_novidade: string[]; novas: number };
export async function registrarConferenciaJusbr(c: { processos: string[]; com_novidade: string[]; novas: number; em?: string }) {
  return gravando(async () => {
    const db = fs();
    const em = c.em ?? agora();
    const batch = db.batch();
    batch.set(db.collection("conferencias_jusbr").doc(), { em, processos: c.processos, com_novidade: c.com_novidade, novas: c.novas });
    for (const id of c.processos) batch.update(db.collection("processos").doc(id), { ultimo_check_jusbr: em });
    await batch.commit();
  });
}
export function ultimaConferenciaJusbr(): Promise<ConferenciaJusbr | null> {
  return lembrar("jusbr:ultima", async () => {
    const r = await fs().collection("conferencias_jusbr").orderBy("em", "desc").limit(1).get();
    return r.empty ? null : toObj<ConferenciaJusbr>(r.docs[0]);
  });
}
/** Última passada do robô de publicações (DJEN) que de fato consultou processos. */
export type DjenLog = { em: string; consultados: number; novas: number; erros: string[] };
export function ultimoDjenLog(): Promise<DjenLog | null> {
  return lembrar("djen:ultimo", async () => {
    const r = await fs().collection("djen_log").orderBy("em", "desc").limit(8).get();
    const d = r.docs.map((x) => x.data() as DjenLog).find((x) => x.consultados > 0);
    return d ? { em: d.em, consultados: d.consultados, novas: d.novas ?? 0, erros: d.erros ?? [] } : null;
  });
}

// --------------------------------------------------------------- Arquivos (PDFs importados)
export async function salvarArquivo(a: Arquivo) {
  return gravando(async () => {
    await fs().collection("arquivos").doc(a.id).set(limpar({ ...a, id: undefined }));
  });
}
export async function getArquivo(id: string) {
  const d = await fs().collection("arquivos").doc(id).get();
  return d.exists ? toObj<Arquivo>(d) : null;
}
export function listarArquivos(limite = 50): Promise<Arquivo[]> {
  return lembrar(`arquivos:${limite}`, () => all<Arquivo>(fs().collection("arquivos").orderBy("created_at", "desc").limit(limite)));
}
export function listarArquivosDoProcesso(numeroCnj: string): Promise<Arquivo[]> {
  return lembrar(`arquivos-proc:${numeroCnj}`, async () =>
    (await all<Arquivo>(fs().collection("arquivos").where("processos", "array-contains", numeroCnj))).sort(desc),
  );
}
export async function excluirArquivo(id: string) {
  return gravando(async () => {
    await fs().collection("arquivos").doc(id).delete();
  });
}
