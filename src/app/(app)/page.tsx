import Link from "next/link";
import * as store from "@/lib/store";
import { fmtData, fmtDataHora, hojeEmBrasilia } from "@/lib/format";
import { Card, Stat, Pill, SubmitButton } from "@/components/ui";
import { ItemLink, RowLink } from "@/components/row-link";
import { SyncButton } from "@/components/sync-button";
import { marcarLidoAction, marcarPrazoCumpridoAction, sincronizarTudoAction } from "@/app/actions";
import { vinculos } from "@/lib/painel-dados";
import { ultimoRelatorio } from "@/lib/relatorio";
import { usuarioAtual } from "@/lib/usuarios";
import type { Alerta } from "@/lib/types";
import { ehAlertaDeHistorico } from "@/lib/movimento";
import { linhaDoAndamento } from "@/lib/andamento-texto";
import { mensagemParaAdvogado } from "@/lib/mensagem-advogado";
import { MensagemAdvogado } from "@/components/mensagem-advogado";
import { DIAS_PARADO_MENSAGEM, processosParados, tempoParado } from "@/lib/parados";

export const dynamic = "force-dynamic";

/*
 * v2.7 (27/12/2026, a pedido do usuário): painel enxuto. Saíram a órbita e os gráficos (pulso da
 * carteira, mapa de calor, andamentos em 30 dias, perfil por tribunal/risco, fase de cada processo,
 * valor das causas) — "informação demais". Ficou, nesta ordem, o que pede ação:
 *   fontes em uma linha · três números · prazos e audiências · o que mudou em 7 dias · por empresa.
 * A fase de cada processo continua na página Relatório; o risco, na página de cada processo. Os
 * componentes de gráfico ficaram no código (o Relatório e a página do processo usam parte deles).
 */

const hoje = () => new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });

const haQuanto = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora mesmo";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `há ${h}h` : `há ${Math.round(h / 24)} dias`;
};

/*
 * v2.4 (29/11/2026, a pedido do usuário): quem trabalha de verdade são as publicações do Diário
 * (DJEN, automático às 6h e 18h) e a conferência pelo jus.br (feita pelo Claude quando o usuário
 * pede). O DataJud ficou de reserva (5h e 20h), só para completar histórico, sem alarme.
 */
// Publicações rodam às 6h e 18h: mais de 14h sem passada = agendador parado.
const LIMITE_DJEN_H = 14;
// Conferência pelo jus.br: amarelo depois de uma semana.
const LIMITE_JUSBR_DIAS = 7;
// DataJud de reserva roda às 5h e 20h: mais de 36h sem nenhuma passada = agendador parado.
const LIMITE_CNJ_H = 36;

const horasDesde = (iso: string) => (Date.now() - new Date(iso).getTime()) / 3_600_000;
const tomPior = (a: string, b: string) => (a === "bad" || b === "bad" ? "bad" : a === "warn" || b === "warn" ? "warn" : "");

/** Situação das três fontes em UMA linha; o detalhe abre ao clicar (e já vem aberto se um robô parou). */
function QuadroFontes({ djen, jusbr, cnj }: { djen: store.DjenLog | null; jusbr: store.ConferenciaJusbr | null; cnj: store.SyncLog | null }) {
  // 1) Diário Oficial (automático)
  let tomDjen = "";
  let linhaDjen: React.ReactNode;
  let avisoDjen = "";
  if (!djen) { tomDjen = "warn"; linhaDjen = "Ainda sem nenhuma consulta registrada."; avisoDjen = "o Diário ainda não foi consultado"; }
  else {
    const h = horasDesde(djen.em);
    if (h > LIMITE_DJEN_H) { tomDjen = "bad"; avisoDjen = `o robô do Diário não roda há ${Math.round(h)}h`; }
    else if (djen.erros.length) { tomDjen = "warn"; avisoDjen = `o Diário teve ${djen.erros.length} erro(s) na última consulta`; }
    linhaDjen = (
      <>
        Última consulta {haQuanto(djen.em)} ({fmtDataHora(djen.em)}) · {djen.consultados} processo(s) · {djen.novas} publicação(ões) nova(s)
        {djen.erros.length > 0 && ` · ${djen.erros.length} erro(s)`}
        {h > LIMITE_DJEN_H && <span className="alerta"> — o robô do Diário não roda há {Math.round(h)}h; pode estar parado.</span>}
      </>
    );
  }

  // 2) jus.br (conferência com o Claude)
  let tomJus = "";
  let linhaJus: React.ReactNode;
  let avisoJus = "";
  if (!jusbr) { tomJus = "warn"; linhaJus = "Nenhuma conferência registrada ainda."; avisoJus = "ainda sem conferência no jus.br"; }
  else {
    const dias = horasDesde(jusbr.em) / 24;
    if (dias > LIMITE_JUSBR_DIAS) { tomJus = "warn"; avisoJus = "a conferência no jus.br tem mais de uma semana"; }
    linhaJus = (
      <>
        Última conferência {haQuanto(jusbr.em)} ({fmtDataHora(jusbr.em).slice(0, 10)}) · {jusbr.processos.length} processo(s) conferido(s) ·{" "}
        {jusbr.com_novidade.length ? `${jusbr.com_novidade.length} com novidade (${jusbr.novas} andamento(s))` : "nenhuma novidade"}
        {dias > LIMITE_JUSBR_DIAS && <span className="alerta"> — já faz mais de uma semana: vale conferir de novo.</span>}
      </>
    );
  }

  // 3) Base do CNJ (reserva, sem alarme)
  const hCnj = cnj ? horasDesde(cnj.iniciado_em) : null;
  // v2.6: o CNJ troca a chave pública de tempos em tempos (a última vez, em 09/12/2026, passou 12 dias sem aviso).
  const chaveRecusada = !!(cnj?.detalhes as { chave_recusada?: boolean } | null)?.chave_recusada;
  const linhaCnj = !cnj
    ? "Sem tentativas registradas."
    : chaveRecusada
    ? `Última tentativa ${haQuanto(cnj.iniciado_em)} · o CNJ trocou a chave de acesso desta base: peça ao Claude para atualizar. As outras duas fontes não são afetadas.`
    : `Última tentativa ${haQuanto(cnj.iniciado_em)} · ${cnj.processos_verificados} verificado(s), ${cnj.erros} recusa(s) da fonte${hCnj! > LIMITE_CNJ_H ? " · o agendamento de reserva parece parado" : ""}.`;

  const tom = tomPior(tomDjen, tomJus);
  const icone = tom === "bad" ? "⚠️" : tom === "warn" ? "🟡" : "✅";
  const titulo = tom === "bad" ? "Uma fonte automática parou" : tom === "warn" ? "Fontes em dia, com um ponto de atenção" : "Fontes em dia";
  const resumo = [djen && `Diário ${haQuanto(djen.em)}`, jusbr && `jus.br ${haQuanto(jusbr.em)}`].filter(Boolean).join(" · ");
  const aviso = [avisoDjen, avisoJus].filter(Boolean).join("; ");

  return (
    <details className={`sync-status fontes compacto ${tom}`} open={tom === "bad"}>
      <summary>
        <span className="icone">{icone}</span>
        <span className="titulo">{titulo}</span>
        {resumo && <span className="linha">{resumo}</span>}
        {aviso && <span className="alerta">{aviso}</span>}
        <span className="abrir">detalhes</span>
      </summary>
      <ul className="fontes-lista">
        <li className={tomDjen}>
          <b>Diário Oficial</b> <span className="hint">automático, 6h e 18h · decisões, intimações e prazos · procura processo novo pelo nome das empresas</span>
          <div className="linha">{linhaDjen}</div>
        </li>
        <li className={tomJus}>
          <b>jus.br</b> <span className="hint">conferência com o Claude · depois de logar no portal, peça: <code>/sincronizar-jusbr</code></span>
          <div className="linha">{linhaJus}</div>
        </li>
        <li className="reserva">
          <b>Base do CNJ (DataJud)</b> <span className="hint">reserva automática, 5h e 20h · instável e com semanas de atraso, não precisa de ação</span>
          <div className="linha">{linhaCnj}</div>
        </li>
      </ul>
    </details>
  );
}

const saudacao = () => {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

/** "hoje", "amanhã" ou "em N dias" a partir de uma data AAAA-MM-DD (as duas no calendário de Brasília). */
const emQuantosDias = (data: string, hojeISO: string) => {
  const n = Math.round((Date.parse(`${data}T00:00:00Z`) - Date.parse(`${hojeISO}T00:00:00Z`)) / 86_400_000);
  return { n, texto: n <= 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias` };
};

/**
 * Até quantos dias atrás (data do ato) um andamento recém-gravado ainda conta como novidade. Com 14,
 * entra o que a conferência semanal do jus.br traz e fica de fora o que a base do CNJ repete semanas
 * depois (atos que já tinham sido vistos pelo jus.br).
 */
const JANELA_ATO_DIAS = 14;

/**
 * v2.12: prazo que passou da data fica em "Para resolver" até alguém dar baixa. Antes saía do
 * painel depois de 15 dias, cumprido ou não, e em 27/12/2026 três tinham sumido assim (uma parcela
 * de acordo, uma audiência e um prazo de provas). O número é só um teto de segurança (10 anos).
 */
const DIAS_PRAZO_PASSADO = 3650;

const haQuantosDias = (data: string, hojeISO: string) => {
  const n = -emQuantosDias(data, hojeISO).n;
  return n === 1 ? "passou ontem" : `passou há ${n} dias`;
};

const ROTULO_ALERTA: Record<Alerta["tipo"], string> = {
  nova_movimentacao: "andamento",
  novo_processo: "processo novo",
  documento_importado: "documento",
  publicacao: "publicação",
  erro: "erro",
};

/** Um item de "O que mudou": o andamento mais recente de um processo, ou um alerta ainda não lido. */
type Mudanca = {
  chave: string;
  quando: string;
  href: string | null;
  titulo: string;
  numero: string | null;
  texto: string;
  fazer: string | null;
  etiqueta: string | null;
  tom: "ok" | "warn" | "bad" | "accent";
  naoLido: boolean;
  outros: number;
  cor: string | null;
};

export default async function Painel() {
  let dados;
  try {
    dados = await Promise.all([
      store.listarProcessos({ apenasAtivos: true }),
      store.listarDocumentos(true),
      store.listarAlertas({ apenasNaoLidos: true }),
      store.movimentacoesComAtoDesde(new Date(Date.now() - JANELA_ATO_DIAS * 86400000).toISOString()),
      store.listarProximosPrazos(80, DIAS_PRAZO_PASSADO),
      store.ultimoSyncLog(),
      ultimoRelatorio().catch(() => null),
      usuarioAtual().catch(() => null),
      store.ultimoDjenLog().catch(() => null),
      store.ultimaConferenciaJusbr().catch(() => null),
      // Se esta leitura falhar, a lista de parados sai só pelos andamentos (pior que o normal, mas o painel abre).
      store.ultimaPublicacaoPorProcesso().catch(() => new Map<string, string>()),
    ]);
  } catch (e) {
    return (
      <div className="notice bad">
        <b>Não foi possível conectar ao Firebase.</b> Configure <code>FIREBASE_SERVICE_ACCOUNT</code> (ou as credenciais automáticas do App Hosting). Detalhe: {e instanceof Error ? e.message : String(e)}
      </div>
    );
  }
  const [processos, docs, alertas, movsJanela, prazosAbertos, ultimoLog, relatorio, eu, ultimoDjen, ultimaJusbr, ultimaPublicacao] = dados;
  const hojeISO = hojeEmBrasilia();
  const prazos = prazosAbertos.filter((x) => x.prazo.data >= hojeISO);
  // Passou da data e ninguém marcou como cumprido: fica à vista, o mais antigo primeiro (é o que
  // está há mais tempo sem resposta).
  const passados = prazosAbertos.filter((x) => x.prazo.data < hojeISO);
  // Só quem pode alterar vê o botão de dar baixa (a ação confere de novo no servidor).
  const podeAlterar = eu?.papel === "admin";
  // v2.13: texto pronto para copiar e mandar ao advogado, só com o que está gravado.
  const paraMensagem = (x: (typeof prazosAbertos)[number]) => ({
    data: x.prazo.data,
    descricao: x.prazo.descricao,
    estimado: !!x.prazo.estimado,
    base: x.prazo.base ?? null,
    processo: x.processo.descricao,
    numero: x.processo.numero_formatado,
  });
  const textoAdvogado = mensagemParaAdvogado({
    hojeISO,
    vencidos: passados.map(paraMensagem),
    aConfirmar: prazos.filter((x) => x.prazo.estimado).map(paraMensagem),
  });
  const blocoMensagem = textoAdvogado ? <MensagemAdvogado texto={textoAdvogado} /> : null;
  // v2.14: processos sem atividade conhecida (andamento ou publicação) há mais de 3 meses e sem
  // data marcada à frente, o mais parado primeiro.
  const { parados, semDados } = processosParados(processos, hojeISO, ultimaPublicacao);
  // A mensagem sobre os parados é separada da de prazos (senão os mesmos processos iriam em toda
  // mensagem) e leva só os parados há mais de 6 meses.
  const textoParados = mensagemParaAdvogado({
    hojeISO,
    vencidos: [],
    aConfirmar: [],
    parados: parados
      .filter((x) => x.dias >= DIAS_PARADO_MENSAGEM)
      .map((x) => ({ processo: x.processo.descricao, numero: x.processo.numero_formatado, ultimo: x.ultimo, dias: x.dias, fonte: x.fonte })),
  });
  // Baixa dada nas últimas 24 horas: fica à vista com "Reabrir", para desfazer um clique errado.
  const umDiaAtras = new Date(Date.now() - 86_400_000).toISOString();
  const recemBaixados = podeAlterar
    ? processos.flatMap((processo) => (processo.proximos_prazos ?? []).filter((prazo) => (prazo.cumprido_em ?? "") >= umDiaAtras).map((prazo) => ({ prazo, processo })))
    : [];
  // "Mudou na semana" = ato dos últimos 7 dias OU ato recente que só entrou no sistema nos últimos 7
  // dias (a conferência do jus.br é semanal; só pela data do ato, o que ela traz ficaria de fora).
  // O teto de JANELA_ATO_DIAS barra cargas de histórico e repetições tardias da base do CNJ.
  const seteDias = new Date(Date.now() - 7 * 86400000).toISOString();
  const movs = movsJanela.filter((m) => m.data_hora >= seteDias || (m.created_at ?? "") >= seteDias);
  const porId = new Map(processos.map((p) => [p.id, p]));
  const comErro = processos.filter((p) => p.ultimo_erro);
  const novosProc = alertas.filter((a) => a.tipo === "novo_processo").length;

  // ---------------------------------------------------------------- por empresa (ordem e cor fixas)
  const { lista: listaVinc, grupoDe, cor: corVinc } = vinculos(docs);
  const grupos = new Map(listaVinc.map((g) => [g.id, { ...g, ativos: 0, alertas: 0 }]));
  const subFam = `${docs.filter((d) => d.tipo === "CPF" && grupoDe(d.id) === "_fam").length} CPF(s) monitorado(s)`;
  for (const p of processos) grupos.get(grupoDe(p.documento_id))!.ativos++;
  const naoLidosPorProc = new Map<string, number>();
  for (const a of alertas) {
    const p = a.processo_id ? porId.get(a.processo_id) : null;
    if (p) naoLidosPorProc.set(p.id, (naoLidosPorProc.get(p.id) ?? 0) + 1);
    grupos.get(grupoDe(p?.documento_id))!.alertas++;
  }

  // v2.15: a próxima data (prazo ou audiência) e os vencidos sem baixa de cada empresa.
  // A próxima sai direto dos processos, e não de `prazos`: aquela lista corta em 80 itens da
  // carteira inteira, e uma empresa com a data mais adiante apareceria como "nenhuma anotada".
  const proximaPorGrupo = new Map<string, (typeof prazos)[number]>();
  for (const processo of processos) {
    const g = grupoDe(processo.documento_id);
    for (const prazo of processo.proximos_prazos ?? []) {
      if (prazo.cumprido_em || prazo.data < hojeISO) continue;
      const atual = proximaPorGrupo.get(g);
      if (!atual || prazo.data < atual.prazo.data) proximaPorGrupo.set(g, { prazo, processo });
    }
  }
  const vencidosPorGrupo = new Map<string, number>();
  for (const x of passados) {
    const g = grupoDe(x.processo.documento_id);
    vencidosPorGrupo.set(g, (vencidosPorGrupo.get(g) ?? 0) + 1);
  }
  /** Encurta sem partir palavra nem emoji; texto ausente vira vazio (dado gravado por fora não derruba o painel). */
  const curto = (s: string | null | undefined, n = 64) => {
    const letras = Array.from((s ?? "").replace(/\s+/g, " ").trim());
    if (letras.length <= n) return letras.join("");
    const corte = letras.slice(0, n - 1).join("");
    const espaco = corte.lastIndexOf(" ");
    return `${(espaco > n - 20 ? corte.slice(0, espaco) : corte).trimEnd()}…`;
  };

  // ---------------------------------------------------------------- o que mudou em 7 dias
  // UMA linha por processo, com o andamento mais recente pela data do ato.
  const porProc = new Map<string, { m: (typeof movs)[number]; total: number }>();
  for (const m of movs.filter((x) => porId.has(x.processo_id))) {
    const g = porProc.get(m.processo_id);
    if (!g) porProc.set(m.processo_id, { m, total: 1 });
    else {
      g.total++;
      if (m.data_hora > g.m.data_hora) g.m = m;
    }
  }
  const mudancas: Mudanca[] = [];
  for (const { m, total } of porProc.values()) {
    const p = porId.get(m.processo_id)!;
    mudancas.push({
      chave: `p:${p.id}`,
      quando: m.data_hora,
      href: `/processos/${p.id}`,
      titulo: p.descricao ?? p.classe ?? p.numero_formatado,
      numero: p.numero_formatado,
      texto: m.explicacao ?? linhaDoAndamento(m),
      fazer: m.o_que_fazer ?? null,
      etiqueta: null,
      tom: "ok",
      naoLido: naoLidosPorProc.has(p.id),
      outros: total - 1,
      cor: `var(${corVinc.get(grupoDe(p.documento_id))})`,
    });
  }
  // Alertas não lidos que não aparecem acima (publicação, processo novo, erro, ou ato mais antigo).
  for (const a of alertas) {
    // O resumo de histórico que cita ato com cara de decisão aparece mesmo com andamento recente no processo.
    const historico = ehAlertaDeHistorico(a);
    if (a.processo_id && porProc.has(a.processo_id) && !(historico && a.importancia !== "baixa")) continue;
    const p = a.processo_id ? porId.get(a.processo_id) : null;
    mudancas.push({
      chave: `a:${a.id}`,
      quando: a.created_at,
      href: a.processo_id ? `/processos/${a.processo_id}` : null,
      titulo: p?.descricao ?? a.titulo,
      numero: p?.numero_formatado ?? null,
      texto: a.explicacao ?? a.mensagem,
      fazer: a.o_que_fazer ?? null,
      etiqueta: historico ? "histórico" : ROTULO_ALERTA[a.tipo],
      tom: historico ? "accent" : a.tipo === "erro" ? "bad" : a.tipo === "novo_processo" ? "warn" : a.tipo === "nova_movimentacao" ? "ok" : "accent",
      naoLido: true,
      outros: 0,
      cor: null,
    });
  }
  mudancas.sort((a, b) => b.quando.localeCompare(a.quando));
  const MAX_MUDANCAS = 10;

  const primeiroNome = eu?.nome.split(/\s+/)[0];
  const proximo = prazos[0];

  return (
    <>
      <section className="painel-topo entra">
        <div>
          <h1>{saudacao()}{primeiroNome ? <>, <span className="grad">{primeiroNome}</span></> : null}.</h1>
          <p className="data">{hoje()}</p>
        </div>
        <div className="hero-acoes">
          <a href="https://portaldeservicos.pdpj.jus.br/consulta" target="_blank" rel="noopener" className="btn primary" title="Abre o jus.br numa aba nova. Depois de logar, peça ao Claude: /sincronizar-jusbr">
            Sincronizar com jus.br ↗
          </a>
          <SyncButton action={sincronizarTudoAction} />
        </div>
      </section>

      <QuadroFontes djen={ultimoDjen} jusbr={ultimaJusbr} cnj={ultimoLog} />

      {relatorio && (
        <p className="briefing-linha">
          <span className="rot">Resumo da IA · {fmtDataHora(relatorio.gerado_em).slice(0, 10)}</span>
          {relatorio.manchete} <Link href="/relatorio">Abrir relatório →</Link>
        </p>
      )}

      <div className="stats tres">
        <Stat
          href="/alertas"
          label="Alertas para ler"
          value={alertas.length}
          tone={alertas.length ? "alert" : "ok"}
          sub={alertas.length === 0 ? "tudo lido" : novosProc ? `${novosProc} de processo novo` : "andamentos e publicações"}
        />
        {passados.length > 0 ? (
          <Stat
            href="#resolver"
            label="Para resolver"
            value={passados.length}
            tone="alert"
            sub={[passados.length === 1 ? "passou da data, sem baixa" : "passaram da data, sem baixa", proximo ? `próxima data ${emQuantosDias(proximo.prazo.data, hojeISO).texto}` : null].filter(Boolean).join(" · ")}
          />
        ) : (
          <Stat
            href="#prazos"
            label="Prazos e audiências"
            value={prazos.length}
            sub={proximo ? `o próximo ${emQuantosDias(proximo.prazo.data, hojeISO).texto} (${fmtData(proximo.prazo.data)})` : "nenhum anotado"}
          />
        )}
        <Stat
          href="/processos"
          label="Processos ativos"
          value={processos.length}
          sub={[`${porProc.size} com novidade na semana`, parados.length ? `${parados.length} sem andamento registrado há mais de 3 meses` : null].filter(Boolean).join(" · ")}
        />
      </div>

      {(passados.length > 0 || recemBaixados.length > 0) && (
        <section id="resolver">
          <Card title="Para resolver" hint="passou da data e ninguém deu baixa">
            <div className="card-b">
              {passados.length === 0 && <p className="empty">Nada vencido em aberto.</p>}
              <ul className="feed">
                {passados.map(({ prazo, processo }) => (
                  <ItemLink key={`${processo.id}:${prazo.id}`} href={`/processos/${processo.id}`}>
                    <span className="stripe" style={{ background: "var(--bad)" }} />
                    <div>
                      <b>{fmtData(prazo.data)}</b> <Pill tone="bad">{haQuantosDias(prazo.data, hojeISO)}</Pill>{" "}
                      {prazo.estimado && <><Pill tone="warn">estimado</Pill>{" "}</>}
                      <span className="t">{processo.descricao ?? processo.numero_formatado}</span>
                      <div className="m">{prazo.descricao}</div>
                      <div className="when">
                        <Link href={`/processos/${processo.id}`} className="link">{processo.numero_formatado}</Link>
                        {prazo.estimado && " · data calculada pelo sistema, confirme com o advogado"}
                      </div>
                    </div>
                    {podeAlterar ? (
                      <form className="acao" action={marcarPrazoCumpridoAction.bind(null, processo.id, prazo.id, true)}>
                        <SubmitButton tone="sm">Cumprido</SubmitButton>
                      </form>
                    ) : (
                      <span />
                    )}
                  </ItemLink>
                ))}
              </ul>
              {recemBaixados.length > 0 && (
                <ul className="baixas">
                  {recemBaixados.map(({ prazo, processo }) => (
                    <li key={`${processo.id}:${prazo.id}`}>
                      <span>
                        Baixa dada: <b>{fmtData(prazo.data)}</b> · {prazo.descricao} <span className="hint">({processo.descricao ?? processo.numero_formatado})</span>
                      </span>
                      <form action={marcarPrazoCumpridoAction.bind(null, processo.id, prazo.id, false)}>
                        <SubmitButton tone="sm">Reabrir</SubmitButton>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
              {passados.length > 0 && blocoMensagem}
            </div>
          </Card>
        </section>
      )}

      <section id="prazos">
        <Card title="Prazos e audiências" hint="os próximos, por data">
          <div className="card-b">
            {prazos.length === 0 && (
              <p className="empty">Nenhum prazo ou audiência à frente. O sistema anota os que saem no Diário; os outros você anota na página do processo.</p>
            )}
            <ul className="feed">
              {prazos.slice(0, 8).map(({ prazo, processo }) => {
                const falta = emQuantosDias(prazo.data, hojeISO);
                return (
                  <ItemLink key={`${processo.id}:${prazo.id}`} href={`/processos/${processo.id}`}>
                    <span className="stripe" style={{ background: falta.n <= 7 ? "var(--warn)" : "var(--accent)" }} />
                    <div>
                      <b>{fmtData(prazo.data)}</b> <Pill tone={falta.n <= 7 ? "warn" : "neutral"}>{falta.texto}</Pill>{" "}
                      {prazo.estimado && <><Pill tone="warn">estimado</Pill>{" "}</>}
                      <span className="t">{processo.descricao ?? processo.numero_formatado}</span>
                      <div className="m">{prazo.descricao}</div>
                      <div className="when">
                        <Link href={`/processos/${processo.id}`} className="link">{processo.numero_formatado}</Link>
                        {prazo.estimado && " · data calculada pelo sistema, confirme com o advogado"}
                      </div>
                    </div>
                    <span />
                  </ItemLink>
                );
              })}
            </ul>
            {prazos.length > 8 && <p className="hint" style={{ marginTop: 8 }}>e mais {prazos.length - 8} prazo(s) adiante.</p>}
            {passados.length === 0 && blocoMensagem}
          </div>
        </Card>
      </section>

      <Card
        title="O que mudou nos últimos 7 dias"
        hint="o andamento mais recente de cada processo com novidade"
        actions={
          alertas.length ? (
            <form action={marcarLidoAction.bind(null, undefined)}>
              <SubmitButton tone="sm">Marcar todos como lidos</SubmitButton>
            </form>
          ) : null
        }
      >
        <div className="card-b">
          {mudancas.length === 0 && <p className="empty">Nenhuma novidade nos últimos 7 dias.</p>}
          <ul className="feed">
            {mudancas.slice(0, MAX_MUDANCAS).map((x) => {
              const linha = (
                <>
                  <span className="stripe" style={x.cor ? { background: x.cor } : undefined} />
                  <div>
                    {x.etiqueta && <><Pill tone={x.tom}>{x.etiqueta}</Pill>{" "}</>}
                    {x.href ? <Link href={x.href} className="t link">{x.titulo}</Link> : <span className="t">{x.titulo}</span>}
                    {x.naoLido && <>{" "}<Pill tone="accent">não lido</Pill></>}
                    <div className="m">{x.texto}</div>
                    {x.fazer && <div className="explica fazer">➜ {x.fazer}</div>}
                    <div className="when">
                      {fmtDataHora(x.quando).slice(0, 10)}
                      {x.numero && <> · {x.numero}</>}
                      {x.outros > 0 && <span className="hint"> · +{x.outros} outro(s) andamento(s) novo(s)</span>}
                    </div>
                  </div>
                  <span />
                </>
              );
              const cls = x.tom === "bad" ? "erro" : x.tom === "warn" ? "novo" : x.tom === "accent" ? "doc" : "";
              return x.href ? (
                <ItemLink key={x.chave} href={x.href} className={cls}>{linha}</ItemLink>
              ) : (
                <li key={x.chave} className={cls}>{linha}</li>
              );
            })}
          </ul>
          {(mudancas.length > MAX_MUDANCAS || alertas.length > 0) && (
            <p className="hint" style={{ marginTop: 8 }}>
              {mudancas.length > MAX_MUDANCAS && <>e mais {mudancas.length - MAX_MUDANCAS} item(ns). </>}
              {alertas.length > 0 && <Link href="/alertas" style={{ textDecoration: "underline" }}>Ver os {alertas.length} alerta(s) para ler</Link>}
            </p>
          )}
        </div>
      </Card>

      {parados.length > 0 && (
        <details className="painel-parados" id="parados">
          <summary>
            <b>{parados.length}</b> processo(s) sem andamento registrado há mais de 3 meses
            <span className="abrir">ver lista</span>
          </summary>
          <p className="hint">
            Conta desde o último andamento ou publicação do Diário que chegou ao sistema; processo com prazo ou audiência à frente não entra. Não quer dizer que algo esteja
            errado: serve para perguntar ao advogado se há o que fazer para o processo andar.
          </p>
          <ul className="feed">
            {parados.map(({ processo, ultimo, dias, fonte }) => (
              <ItemLink key={processo.id} href={`/processos/${processo.id}`}>
                <span className="stripe" style={{ background: "var(--line-strong)" }} />
                <div>
                  <Pill tone="neutral">há {tempoParado(dias)}</Pill>{" "}
                  <Link href={`/processos/${processo.id}`} className="t link">{processo.descricao ?? processo.classe ?? processo.numero_formatado}</Link>
                  <div className="when">{processo.numero_formatado} · {fonte === "publicacao" ? "última publicação no Diário em" : "último andamento em"} {fmtData(ultimo)}</div>
                </div>
                <span />
              </ItemLink>
            ))}
          </ul>
          {semDados.length > 0 && (
            <p className="hint">
              Fora desta lista: {semDados.length} processo(s) sem nenhum andamento gravado (segredo de justiça ou cadastro recente). Deles o sistema só recebe as publicações do
              Diário; os andamentos, acompanhe com o advogado.
            </p>
          )}
          {textoParados && (
            <MensagemAdvogado
              texto={textoParados}
              rotulo="Mensagem para o advogado sobre os parados"
              dica="Texto com os processos parados há mais de 6 meses e a data do último andamento de cada um."
            />
          )}
        </details>
      )}

      <Card title="Por empresa" actions={<Link href="/processos" className="btn sm">Ver todos os processos</Link>}>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Empresa</th><th className="right">Processos ativos</th><th>Próxima data</th><th>Situação</th></tr></thead>
            <tbody>
              {[...grupos.values()].filter((g) => g.ativos || g.alertas || g.id === "_fam").map((g) => {
                const proxima = proximaPorGrupo.get(g.id);
                const vencidos = vencidosPorGrupo.get(g.id) ?? 0;
                const celulas = (
                  <>
                    <td>
                      <b style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><i style={{ width: 9, height: 9, borderRadius: 3, background: `var(${corVinc.get(g.id)})` }} />{g.nome}</b>
                      {g.id === "_fam" && <div className="sub">{subFam}</div>}
                      {/* No celular a coluna "Situação" fica fora da tela: o aviso de vencido vem para baixo do nome. */}
                      {vencidos > 0 && <div className="so-celular"><a href="#resolver"><Pill tone="bad">{vencidos} para resolver</Pill></a></div>}
                    </td>
                    <td className="right">{g.ativos}</td>
                    <td>
                      {proxima ? (
                        <>
                          <Link href={`/processos/${proxima.processo.id}`} className="link" title={proxima.processo.descricao ?? proxima.processo.numero_formatado}><b>{fmtData(proxima.prazo.data)}</b></Link>{" "}
                          <span className="sub-inline">{emQuantosDias(proxima.prazo.data, hojeISO).texto}</span>
                          <div className="sub nao-celular">{curto(proxima.prazo.descricao) || "(sem descrição anotada)"}{proxima.prazo.estimado ? " (estimado)" : ""}</div>
                        </>
                      ) : (
                        <span className="sub-inline">nenhuma anotada</span>
                      )}
                    </td>
                    <td>
                      {vencidos > 0 && <span className="nao-celular"><a href="#resolver"><Pill tone="bad">{vencidos} para resolver</Pill></a>{" "}</span>}
                      {g.alertas ? <Pill tone="accent">{g.alertas} alerta(s) para ler</Pill> : vencidos > 0 ? null : <Pill>em dia</Pill>}
                    </td>
                  </>
                );
                return g.id !== "_fam" ? <RowLink key={g.id} href={`/documentos/${g.id}`}>{celulas}</RowLink> : <tr key={g.id}>{celulas}</tr>;
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {comErro.length > 0 && (
        <details className="painel-erros">
          <summary>{comErro.length} processo(s) com falha na última consulta à base do CNJ (reserva) — não precisa de ação</summary>
          <ul className="feed">
            {comErro.map((p) => (
              <ItemLink key={p.id} href={`/processos/${p.id}`} className="erro">
                <span className="stripe" />
                <div>
                  <Link href={`/processos/${p.id}`} className="t link mono">{p.numero_formatado}</Link>
                  <div className="m">{p.ultimo_erro}</div>
                </div>
                <span />
              </ItemLink>
            ))}
          </ul>
        </details>
      )}
      {docs.length === 0 && processos.length === 0 && (
        <div className="notice">
          <b>Começando do zero?</b> Cadastre os <Link href="/documentos">CPFs/CNPJs</Link> (empresas e pessoas do grupo) e depois os <Link href="/processos">processos</Link>.
        </div>
      )}
    </>
  );
}
