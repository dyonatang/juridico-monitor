import { somenteDigitos, tribunalDoCnj } from "@/lib/format";
import type { ProcessoProvider, ProcessoRemoto, MovimentacaoRemota } from "./types";
import { fetchCnj } from "../cnj-fetch";

/**
 * API Pública do DataJud (CNJ).
 * Endpoint: https://api-publica.datajud.cnj.jus.br/api_publica_<tribunal>/_search
 * Header:   Authorization: APIKey <chave pública divulgada pelo CNJ>
 *
 * A chave pública abaixo é a divulgada na wiki do CNJ; pode ser trocada
 * pela variável DATAJUD_API_KEY caso o CNJ a rotacione.
 *
 * v2.6 (22/12/2026): o CNJ trocou a chave em 09/12/2026 e o robô ficou 12 dias recebendo 401 sem
 * ninguém ser avisado. Chave atualizada (lida em https://datajud-wiki.cnj.jus.br/api-publica/acesso
 * em 21/12/2026) e, na próxima troca, o 401 vira DataJudChaveRecusada → alerta na tela (sync.ts).
 */
const CHAVE_PUBLICA_CNJ = "TXpyMllLSUJIOW84aDU4bldtY2M6ZnQxaTN0WkxRcENaanQzWU9aRGw2dw==";
export const PAGINA_CHAVE_CNJ = "https://datajud-wiki.cnj.jus.br/api-publica/acesso";

/** O DataJud às vezes manda "2025-08-14T..." (ISO) e às vezes "20250814150000" (só dígitos) — normaliza pros dois casos. */
function normalizarDataAjuizamento(raw?: string): string | null {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const digitos = raw.replace(/\D/g, "");
  return digitos.length >= 8 ? `${digitos.slice(0, 4)}-${digitos.slice(4, 6)}-${digitos.slice(6, 8)}` : null;
}

const TIMEOUT_MS = 40_000;
/** Tentativas por consulta. Eram 3 com espera curta (3 s, 12 s): insistir rápido piorava o 429. */
const TENTATIVAS = 2;
/** Espera antes de repetir uma consulta recusada por sobrecarga (429/5xx) ou sem resposta. */
const ESPERA_SOBRECARGA_MS = 20_000;
/** Passadas extras quando a resposta vem parcial (parte dos shards fora). */
const PASSADAS_PARCIAL = 2;
/** Uma consulta em lote leva quase o mesmo tempo que uma individual (~30-40s), mas precisa de folga. */
const TIMEOUT_LOTE_MS = 90_000;
/** Números por requisição em lote — cada processo pode vir em vários "hits" (um por grau). */
const MAX_POR_LOTE = 100;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type ResultadoLote = {
  /** Processos encontrados, por número CNJ (20 dígitos). */
  encontrados: Map<string, ProcessoRemoto>;
  /** true se a fonte respondeu com resultado parcial — ausentes NÃO significam "não existe". */
  parcial: boolean;
};

/** Erro passageiro da fonte (sobrecarga, timeout) — diferente de "o processo não existe lá". */
export class DataJudIndisponivel extends Error {}
/** O CNJ recusou a chave de acesso (401): a chave pública foi trocada. Não adianta repetir a consulta. */
export class DataJudChaveRecusada extends Error {}

type DataJudHit = {
  _id?: string;
  _source: {
    "@timestamp"?: string;
    numeroProcesso: string;
    tribunal?: string;
    grau?: string;
    dataAjuizamento?: string;
    classe?: { codigo?: number; nome?: string };
    orgaoJulgador?: { nome?: string };
    assuntos?: { codigo?: number; nome?: string }[];
    movimentos?: {
      codigo?: number;
      nome?: string;
      dataHora?: string;
      complementosTabelados?: { nome?: string; descricao?: string; valor?: number }[];
    }[];
  };
};

type DataJudResposta = { timed_out?: boolean; _shards?: { failed?: number }; hits?: { hits?: DataJudHit[] } };

const resultadoParcial = (json: DataJudResposta) => !!json.timed_out || (json._shards?.failed ?? 0) > 0;

/** Descrição dada a um movimento que o CNJ publica sem nome (ver montarRemoto). */
export const DESCRICAO_SEM_NOME = "Andamento sem descrição no CNJ (consulte o jus.br)";

/** Junta os "hits" de um mesmo processo (o DataJud retorna um por instância/grau) num ProcessoRemoto. */
function montarRemoto(alias: string, digits: string, hits: DataJudHit[]): ProcessoRemoto {
  // Capa (classe, órgão etc.) do registro atualizado por último — é onde o processo está agora.
  const capa = [...hits].sort((a, b) => (b._source["@timestamp"] ?? "").localeCompare(a._source["@timestamp"] ?? ""))[0]._source;
  const movs = new Map<string, MovimentacaoRemota>();
  let grauMaisAlto = capa.grau ?? null;
  for (const h of hits) {
    const s = h._source;
    if (s.grau && s.grau > (grauMaisAlto ?? "")) grauMaisAlto = s.grau;
    for (const m of s.movimentos ?? []) {
      if (!m.dataHora) continue;
      // O CNJ manda parte dos movimentos sem nome (e quase sempre sem código) — no jus.br eles
      // aparecem com texto próprio, ex.: "Processo Inspecionado". Antes eram descartados
      // (148 em 22/10/2026); agora entram com uma descrição genérica pra não sumirem.
      const nome = m.nome || (m.codigo ? `${DESCRICAO_SEM_NOME} (código ${m.codigo})` : DESCRICAO_SEM_NOME);
      const complemento =
        m.complementosTabelados?.map((c) => [c.nome, c.descricao].filter(Boolean).join(": ")).join("; ") ||
        null;
      const key = `${m.dataHora}|${m.codigo ?? ""}|${nome}|${complemento ?? ""}`;
      if (!movs.has(key)) {
        movs.set(key, {
          dataHora: m.dataHora,
          codigo: m.codigo ?? null,
          descricao: s.grau && hits.length > 1 ? `[${s.grau}] ${nome}` : nome,
          complemento,
        });
      }
    }
  }

  return {
    numeroCnj: digits,
    tribunal: alias,
    classe: capa.classe?.nome ?? null,
    assunto: capa.assuntos?.map((a) => a.nome).filter(Boolean).join("; ") || null,
    orgaoJulgador: capa.orgaoJulgador?.nome ?? null,
    grau: grauMaisAlto,
    dataAjuizamento: normalizarDataAjuizamento(capa.dataAjuizamento),
    // DataJud não expõe partes (Portaria CNJ 160/2020) — ficam em branco.
    poloAtivo: null,
    poloPassivo: null,
    movimentacoes: [...movs.values()].sort((a, b) => a.dataHora.localeCompare(b.dataHora)),
  };
}

export class DataJudProvider implements ProcessoProvider {
  readonly nome = "datajud" as const;

  /**
   * POST com timeout e novas tentativas em 429/5xx/timeout (o DataJud fica sobrecarregado com frequência).
   * Com `prazoFinal` (epoch ms), não começa tentativa que não caberia no tempo restante.
   */
  private async buscar(
    alias: string,
    corpo: object,
    opts: { timeoutMs?: number; prazoFinal?: number } = {},
  ): Promise<DataJudResposta> {
    const url = `https://api-publica.datajud.cnj.jus.br/api_publica_${alias}/_search`;
    const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
    let ultimoErro = "";
    for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa++) {
      const restante = opts.prazoFinal ? opts.prazoFinal - Date.now() : timeoutMs;
      if (restante < 10_000) {
        ultimoErro ||= `DataJud ${alias}: sem tempo para consultar nesta rodada`;
        break;
      }
      const limite = Math.min(timeoutMs, restante);
      let res: Response;
      try {
        // Pela ponte de São Paulo (lib/cnj-fetch.ts): o CNJ recusa quase tudo vindo do App Hosting (EUA).
        res = await fetchCnj(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `APIKey ${process.env.DATAJUD_API_KEY || CHAVE_PUBLICA_CNJ}`,
          },
          body: JSON.stringify(corpo),
          signal: AbortSignal.timeout(limite),
          timeoutMs: limite - 2_000,
        });
      } catch (e) {
        const nome = e instanceof Error ? e.name : "";
        ultimoErro = nome === "TimeoutError" || nome === "AbortError" ? `DataJud ${alias} não respondeu em ${Math.round(limite / 1000)}s` : `DataJud ${alias}: falha de rede`;
        if (tentativa < TENTATIVAS) await espera(ESPERA_SOBRECARGA_MS);
        continue;
      }
      if (res.ok) return (await res.json()) as DataJudResposta;
      const texto = (await res.text()).slice(0, 200);
      if (res.status === 401) {
        throw new DataJudChaveRecusada(`DataJud ${alias} recusou a chave de acesso (401) — o CNJ trocou a chave pública; a vigente fica em ${PAGINA_CHAVE_CNJ}`);
      }
      if (res.status !== 429 && res.status < 500) throw new Error(`DataJud ${alias} respondeu ${res.status}: ${texto}`);
      ultimoErro = `DataJud ${alias} respondeu ${res.status} (sobrecarga)`;
      const retryAfter = Number(res.headers.get("retry-after"));
      if (tentativa < TENTATIVAS) await espera(retryAfter > 0 ? Math.min(Math.max(retryAfter * 1000, ESPERA_SOBRECARGA_MS), 60_000) : ESPERA_SOBRECARGA_MS);
    }
    throw new DataJudIndisponivel(`${ultimoErro} — tentar de novo mais tarde`);
  }

  async consultarProcesso(numeroCnj: string, tribunalAlias?: string | null): Promise<ProcessoRemoto | null> {
    const digits = somenteDigitos(numeroCnj);
    const alias = tribunalAlias || tribunalDoCnj(digits);
    if (!alias) throw new Error(`Não foi possível deduzir o tribunal do número ${numeroCnj}`);

    const json = await this.buscar(alias, { size: 20, query: { match: { numeroProcesso: digits } } });
    // Sob carga o DataJud pode responder 200 com resultado parcial (timed_out / shards
    // com falha) e zero hits — isso não quer dizer que o processo não existe.
    if (resultadoParcial(json)) {
      throw new DataJudIndisponivel(`DataJud ${alias} respondeu com resultado parcial (sobrecarga) — tentar de novo mais tarde`);
    }
    const hits = json.hits?.hits ?? [];
    return hits.length ? montarRemoto(alias, digits, hits) : null;
  }

  /**
   * Consulta vários processos do MESMO tribunal numa só requisição. O DataJud demora quase o
   * mesmo para 1 ou para 40 números (~30-40s), então isso é o que torna viável verificar a
   * carteira inteira de uma vez — consultando um por um, cada rodada só cobria 1-3 processos.
   */
  async consultarLote(alias: string, numeros: string[], opts: { prazoFinal?: number } = {}): Promise<ResultadoLote> {
    const encontrados = new Map<string, ProcessoRemoto>();
    let parcialFinal = false;
    const unicos = [...new Set(numeros.map(somenteDigitos))];
    for (let i = 0; i < unicos.length; i += MAX_POR_LOTE) {
      const fatia = unicos.slice(i, i + MAX_POR_LOTE);
      // Registros acumulados entre passadas, por número e por documento do índice (_id —
      // um por grau/instância). Sob carga o DataJud responde com parte dos shards fora: aí
      // faltam processos inteiros OU só um dos registros de um processo (ex.: veio o G1 e
      // não o JE). Por isso, se a resposta foi parcial, repete a fatia INTEIRA e soma o que
      // vier, até uma resposta completa ou acabar o tempo/tentativas.
      const registros = new Map<string, Map<string, DataJudHit>>();
      let parcial = true;
      for (let passada = 1; parcial && passada <= PASSADAS_PARCIAL; passada++) {
        let json: DataJudResposta;
        try {
          json = await this.buscar(
            alias,
            { size: Math.min(fatia.length * 6, 1000), query: { terms: { numeroProcesso: fatia } } },
            { timeoutMs: TIMEOUT_LOTE_MS, prazoFinal: opts.prazoFinal },
          );
        } catch (e) {
          // Nova passada falhou mas uma anterior já trouxe parte: fica com o que tem, como parcial.
          if (passada > 1 && e instanceof DataJudIndisponivel) break;
          throw e;
        }
        for (const h of json.hits?.hits ?? []) {
          const n = somenteDigitos(h._source.numeroProcesso ?? "");
          if (!fatia.includes(n)) continue;
          const doProcesso = registros.get(n) ?? new Map<string, DataJudHit>();
          const chave = h._id ?? `${h._source.grau ?? ""}`;
          const atual = doProcesso.get(chave);
          if (!atual || (h._source["@timestamp"] ?? "") >= (atual._source["@timestamp"] ?? "")) doProcesso.set(chave, h);
          registros.set(n, doProcesso);
        }
        parcial = resultadoParcial(json);
        if (parcial && passada < PASSADAS_PARCIAL) await espera(8000);
      }
      for (const [n, hits] of registros) encontrados.set(n, montarRemoto(alias, n, [...hits.values()]));
      if (parcial) parcialFinal = true;
    }
    return { encontrados, parcial: parcialFinal };
  }
}
