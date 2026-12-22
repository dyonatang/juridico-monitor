import Link from "next/link";
import * as store from "@/lib/store";
import { fmtData, fmtDataHora } from "@/lib/format";
import { Card, Stat, Pill, SubmitButton } from "@/components/ui";
import { ItemLink, RowLink } from "@/components/row-link";
import { SyncButton } from "@/components/sync-button";
import { marcarLidoAction, sincronizarTudoAction } from "@/app/actions";
import { Orbita, type NoOrbita, type NucleoOrbita } from "@/components/orbita";
import { Colunas, MapaCalor, Ranking, Segmentos, Sparkline } from "@/components/graficos";
import { ddmmDe, inicioGraficos, porDia, porRisco, porSemana, porTribunal, ultimosDias, vinculos } from "@/lib/painel-dados";
import { fasesDoRelatorio, ultimoRelatorio } from "@/lib/relatorio";
import { FASES, FASE_COR, FASE_ROTULO, type Fase } from "@/lib/fases";
import { nomeModelo } from "@/lib/explicador";
import { usuarioAtual } from "@/lib/usuarios";

export const dynamic = "force-dynamic";

const hoje = () => new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });

const haQuanto = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora mesmo";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `há ${h}h` : `há ${Math.round(h / 24)} dias`;
};

/*
 * v2.4 (29/11/2026, a pedido do usuário): desde 17/11 o DataJud/CNJ recusa quase toda consulta do
 * TJES/TJSP (0 andamentos novos em dias seguidos, 160+ recusas por dia) e o alarme vermelho dele
 * passava a impressão de sistema quebrado. Quem trabalha de verdade:
 *  - publicações do Diário (DJEN), automático às 6h e 18h — decisões e prazos no mesmo dia;
 *  - conferência pelo jus.br, feita pelo Claude quando o usuário pede — andamentos em 1–2 dias.
 * O DataJud ficou de reserva (5h e 20h), só para completar histórico, sem alarme.
 */
// Publicações rodam às 6h e 18h: mais de 14h sem passada = agendador parado.
const LIMITE_DJEN_H = 14;
// Conferência pelo jus.br: amarelo depois de uma semana.
const LIMITE_JUSBR_DIAS = 7;
// DataJud de reserva roda às 5h e 20h: mais de 36h sem nenhuma passada = agendador parado.
const LIMITE_CNJ_H = 36;

const horasDesde = (iso: string) => (Date.now() - new Date(iso).getTime()) / 3_600_000;
const tomPior = (a: string, b: string) => (a === "bad" || b === "bad" ? "bad" : a === "warn" || b === "warn" ? "warn" : "");

function QuadroFontes({ djen, jusbr, cnj }: { djen: store.DjenLog | null; jusbr: store.ConferenciaJusbr | null; cnj: store.SyncLog | null }) {
  // 1) Diário Oficial (automático)
  let tomDjen = "";
  let linhaDjen: React.ReactNode;
  if (!djen) { tomDjen = "warn"; linhaDjen = "Ainda sem nenhuma consulta registrada."; }
  else {
    const h = horasDesde(djen.em);
    if (h > LIMITE_DJEN_H) tomDjen = "bad";
    else if (djen.erros.length) tomDjen = "warn";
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
  if (!jusbr) { tomJus = "warn"; linhaJus = "Nenhuma conferência registrada ainda."; }
  else {
    const dias = horasDesde(jusbr.em) / 24;
    if (dias > LIMITE_JUSBR_DIAS) tomJus = "warn";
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
  const titulo = tom === "bad" ? "Uma fonte automática parou — veja abaixo" : tom === "warn" ? "Fontes em dia, com um ponto de atenção" : "Fontes em dia";

  return (
    <div className={`sync-status fontes ${tom}`}>
      <span className="icone">{icone}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="titulo">{titulo}</div>
        <ul className="fontes-lista">
          <li className={tomDjen}>
            <b>Diário Oficial</b> <span className="hint">automático, 6h e 18h · decisões, intimações e prazos · procura processo novo pelo nome das empresas</span>
            <div className="linha">{linhaDjen}</div>
          </li>
          <li className={tomJus}>
            <b>jus.br</b> <span className="hint">conferência com o Claude · andamentos dos processos estaduais (TJES/TJSP)</span>
            <div className="linha">{linhaJus}</div>
          </li>
          <li className="reserva">
            <b>Base do CNJ (DataJud)</b> <span className="hint">reserva automática, 5h e 20h · instável e com semanas de atraso, não precisa de ação</span>
            <div className="linha">{linhaCnj}</div>
          </li>
        </ul>
      </div>
    </div>
  );
}

const saudacao = () => {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brlCurto = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 2 });

export default async function Painel() {
  let dados;
  try {
    dados = await Promise.all([
      store.listarProcessos({ apenasAtivos: true }),
      store.listarDocumentos(true),
      store.listarAlertas({ apenasNaoLidos: true }),
      store.movimentacoesComAtoDesde(new Date(Date.now() - 7 * 86400000).toISOString()),
      store.listarProximosPrazos(8),
      store.ultimoSyncLog(),
      store.movimentacoesPorDataDoAto(inicioGraficos()),
      ultimoRelatorio().catch(() => null),
      usuarioAtual().catch(() => null),
      store.ultimoDjenLog().catch(() => null),
      store.ultimaConferenciaJusbr().catch(() => null),
    ]);
  } catch (e) {
    return (
      <div className="notice bad">
        <b>Não foi possível conectar ao Firebase.</b> Configure <code>FIREBASE_SERVICE_ACCOUNT</code> (ou as credenciais automáticas do App Hosting). Detalhe: {e instanceof Error ? e.message : String(e)}
      </div>
    );
  }
  const [processos, docs, alertas, movs, prazos, ultimoLog, movsGraf, relatorio, eu, ultimoDjen, ultimaJusbr] = dados;
  const porId = new Map(processos.map((p) => [p.id, p]));
  const comErro = processos.filter((p) => p.ultimo_erro);
  const novosProc = alertas.filter((a) => a.tipo === "novo_processo").length;

  // ---------------------------------------------------------------- vínculos (ordem e cor fixas)
  const { lista: listaVinc, grupoDe, cor: corVinc } = vinculos(docs);
  const grupos = new Map(listaVinc.map((g) => [g.id, { ...g, ativos: 0, alertas: 0, ultimo: null as string | null }]));
  const subFam = `${docs.filter((d) => d.tipo === "CPF" && grupoDe(d.id) === "_fam").length} CPF(s) monitorado(s)`;
  for (const p of processos) grupos.get(grupoDe(p.documento_id))!.ativos++;
  const comAlerta = new Set<string>();
  for (const a of alertas) {
    const p = a.processo_id ? porId.get(a.processo_id) : null;
    if (p) comAlerta.add(p.id);
    grupos.get(grupoDe(p?.documento_id))!.alertas++;
  }
  // Últimas movimentações: UMA linha por processo, com o andamento mais recente pela data do
  // ato (não pela ordem em que entrou no sistema — uma carga inicial traz andamentos antigos).
  const porProc = new Map<string, { m: (typeof movs)[number]; total: number }>();
  for (const m of movs.filter((x) => porId.has(x.processo_id))) {
    const g = porProc.get(m.processo_id);
    if (!g) porProc.set(m.processo_id, { m, total: 1 });
    else {
      g.total++;
      if (m.data_hora > g.m.data_hora) g.m = m;
    }
  }
  const ultimosPorProc = [...porProc.values()].sort((a, b) => b.m.data_hora.localeCompare(a.m.data_hora));
  for (const { m } of ultimosPorProc) {
    const g = grupos.get(grupoDe(porId.get(m.processo_id)?.documento_id))!;
    if (!g.ultimo) g.ultimo = `${fmtDataHora(m.data_hora).slice(0, 5)} — ${m.descricao}`;
  }

  // ---------------------------------------------------------------- séries dos gráficos
  const movsAtivos = movsGraf.filter((m) => porId.has(m.processo_id));
  const semanas = porSemana(movsAtivos, 26);
  const dias = porDia(movsAtivos, 18);
  const ult30 = ultimosDias(movsAtivos, 30);
  const recentes7 = new Set(movsAtivos.filter((m) => Date.now() - new Date(m.data_hora).getTime() < 7 * 86400000).map((m) => m.processo_id));
  const valorCausas = processos.reduce((s, p) => s + (p.valor_causa ?? 0), 0);
  const comValor = processos.filter((p) => p.valor_causa).length;
  const fases = fasesDoRelatorio(relatorio);
  const contFase = new Map<Fase, number>();
  for (const p of processos) { const f = fases.get(p.id)?.fase; if (f) contFase.set(f, (contFase.get(f) ?? 0) + 1); }
  const semFase = processos.filter((p) => !fases.has(p.id)).length;

  const nucleos: NucleoOrbita[] = listaVinc.filter((g) => grupos.get(g.id)!.ativos > 0).map((g) => ({ id: g.id, nome: g.nome, cor: corVinc.get(g.id)! }));
  const nos: NoOrbita[] = processos.map((p) => ({
    id: p.id,
    numero: p.numero_formatado,
    descricao: p.descricao ?? p.classe ?? "",
    nucleo: grupoDe(p.documento_id),
    andamentos: p.total_movimentacoes ?? 0,
    recente: recentes7.has(p.id),
    alerta: comAlerta.has(p.id),
    ultimo: ddmmDe(p.ultima_movimentacao_em),
  }));
  const primeiroNome = eu?.nome.split(/\s+/)[0];

  return (
    <>
      <section className="hero">
        <div className="hero-txt entra">
          <span className="eyebrow">Centro de comando jurídico</span>
          <h1>{saudacao()}{primeiroNome ? <>, <span className="grad">{primeiroNome}</span></> : null}.</h1>
          <p className="data">{hoje()}</p>
          {relatorio ? (
            <div className="briefing">
              <div className="rot"><span className="ia-dot" />Briefing da IA · {fmtDataHora(relatorio.gerado_em).slice(0, 10)}</div>
              <p>{relatorio.manchete}</p>
              <Link href="/relatorio">Abrir relatório completo →</Link>
            </div>
          ) : (
            <div className="briefing">
              <div className="rot"><span className="ia-dot" />Novo no 2.0</div>
              <p>O {nomeModelo()} pode ler a carteira inteira e montar um relatório executivo com fases, riscos e próximos passos.</p>
              <Link href="/relatorio">Gerar o primeiro relatório →</Link>
            </div>
          )}
          <div className="hero-acoes">
            <a href="https://portaldeservicos.pdpj.jus.br/consulta" target="_blank" rel="noopener" className="btn primary" title="Abre o jus.br numa aba nova. Depois de logar, peça ao Claude: /sincronizar-jusbr">
              Sincronizar com jus.br ↗
            </a>
            <SyncButton action={sincronizarTudoAction} />
          </div>
          <p className="hint" style={{ marginTop: 8 }}>&quot;Sincronizar com jus.br&quot; abre o portal; depois de logar, peça ao Claude: <code>/sincronizar-jusbr</code>.</p>
        </div>
        <Orbita nucleos={nucleos} nos={nos} />
      </section>

      <QuadroFontes djen={ultimoDjen} jusbr={ultimaJusbr} cnj={ultimoLog} />

      <div className="stats">
        <Stat href="/processos" label="Processos ativos" value={processos.length} sub={`em ${docs.length} CPFs/CNPJs · ${recentes7.size} com andamento na semana`} />
        <Link href="/processos" className="stat-link stat">
          <div className="lbl">Andamentos · 30 dias</div>
          <div className="val">{ult30}</div>
          <div className="sub">{semanas[semanas.length - 1].valor} nesta semana</div>
          <Sparkline valores={semanas.slice(-12).map((s) => s.valor)} />
        </Link>
        <Stat href="/alertas" label="Alertas pendentes" value={alertas.length} tone={alertas.length ? "alert" : "ok"} sub={`${novosProc} processo(s) novo(s) · ${alertas.length - novosProc} andamento(s)`} />
        <Stat href="/processos" label="Valor das causas" value={brlCurto(valorCausas)} sub={`${brl(valorCausas)} · soma de ${comValor} processo(s) com valor informado`} />
      </div>

      <div className="grid2">
        <Card title="Pulso da carteira" hint="andamentos por semana · 26 semanas">
          <div className="card-pad">
            <Colunas dados={semanas} altura={200} />
            <details className="tabela-dados">
              <summary>Ver os números</summary>
              <div className="tablewrap">
                <table><thead><tr><th>Semana</th><th className="right">Andamentos</th></tr></thead>
                  <tbody>{semanas.map((s) => <tr key={s.rotulo}><td>{s.dica}</td><td className="right">{s.valor}</td></tr>)}</tbody>
                </table>
              </div>
            </details>
          </div>
        </Card>
        <Card title="Fase de cada processo" hint={relatorio ? `pela IA · ${fmtDataHora(relatorio.gerado_em).slice(0, 10)}` : undefined} actions={<Link href="/relatorio" className="btn sm">Relatório</Link>}>
          <div className="card-pad">
            {relatorio ? (
              <>
                <Ranking itens={[...FASES, "indefinida" as const].filter((f) => contFase.get(f)).map((f) => ({ rotulo: FASE_ROTULO[f], valor: contFase.get(f)!, cor: FASE_COR[f] }))} />
                {semFase > 0 && <p className="hint" style={{ marginTop: 10 }}>{semFase} processo(s) entraram depois do relatório — gere um novo para classificá-los.</p>}
              </>
            ) : (
              <p className="empty">Gere o relatório da IA para ver em que fase está cada processo (início, provas, sentença, recurso, execução, encerrado).</p>
            )}
          </div>
        </Card>
      </div>

      <div className="grid3">
        <Card title="Mapa de calor" hint="andamentos por dia · 18 semanas">
          <div className="card-pad"><MapaCalor dias={dias} /></div>
        </Card>
        <Card title="Processos por vínculo">
          <div className="card-pad">
            <Ranking itens={[...grupos.values()].filter((g) => g.ativos).sort((a, b) => b.ativos - a.ativos).map((g) => ({ rotulo: g.nome, valor: g.ativos, cor: `var(${corVinc.get(g.id)})`, href: g.id === "_fam" ? undefined : `/documentos/${g.id}` }))} />
          </div>
        </Card>
        <Card title="Perfil da carteira">
          <div className="card-pad">
            <div className="hint" style={{ fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", fontSize: 10.5 }}>Por tribunal</div>
            <Segmentos partes={porTribunal(processos)} />
            <div className="hint" style={{ fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", fontSize: 10.5, marginTop: 14 }}>Risco avaliado (CPC 25)</div>
            <Segmentos partes={porRisco(processos)} />
          </div>
        </Card>
      </div>

      <div className="grid2">
        <Card
          title="Alertas pendentes"
          actions={
            alertas.length ? (
              <form action={marcarLidoAction.bind(null, undefined)}>
                <SubmitButton tone="sm">Marcar todos como lidos</SubmitButton>
              </form>
            ) : null
          }
        >
          <div className="card-b">
            {alertas.length === 0 && <p className="empty">Nenhum alerta pendente.</p>}
            <ul className="feed">
              {alertas.slice(0, 10).map((a) => {
                const linha = (
                  <>
                    <span className="stripe" />
                    <div>
                      <Pill tone={a.tipo === "erro" ? "bad" : a.tipo === "novo_processo" ? "warn" : a.tipo === "documento_importado" || a.tipo === "publicacao" ? "accent" : "ok"}>{a.tipo === "nova_movimentacao" ? "andamento" : a.tipo === "novo_processo" ? "processo novo" : a.tipo === "documento_importado" ? "documento" : a.tipo === "publicacao" ? "publicação" : "erro"}</Pill>{" "}
                      {a.processo_id ? (
                        <Link href={`/processos/${a.processo_id}`} className="t link">{a.titulo}</Link>
                      ) : (
                        <span className="t">{a.titulo}</span>
                      )}
                      <div className="m">{a.explicacao ?? a.mensagem}</div>
                      {a.o_que_fazer && <div className="explica fazer">➜ {a.o_que_fazer}</div>}
                      <div className="when">{fmtDataHora(a.created_at)}</div>
                    </div>
                    <form action={marcarLidoAction.bind(null, a.id)}>
                      <SubmitButton tone="sm">✓</SubmitButton>
                    </form>
                  </>
                );
                const cls = a.tipo === "novo_processo" ? "novo" : a.tipo === "erro" ? "erro" : a.tipo === "documento_importado" || a.tipo === "publicacao" ? "doc" : "";
                return a.processo_id ? (
                  <ItemLink key={a.id} href={`/processos/${a.processo_id}`} className={cls}>{linha}</ItemLink>
                ) : (
                  <li key={a.id} className={cls}>{linha}</li>
                );
              })}
            </ul>
            {alertas.length > 10 && (
              <Link href="/alertas" className="hint" style={{ textDecoration: "underline" }}>Ver todos os {alertas.length}</Link>
            )}
          </div>
        </Card>

        <Card title="Últimas movimentações" hint="andamentos dos últimos 7 dias · o mais recente de cada processo">
          <div className="card-b">
            {ultimosPorProc.length === 0 && <p className="empty">Nenhuma movimentação nos últimos 7 dias.</p>}
            <ul className="feed">
              {ultimosPorProc.slice(0, 10).map(({ m, total }) => {
                const p = porId.get(m.processo_id);
                return (
                  <ItemLink key={m.processo_id} href={`/processos/${m.processo_id}`}>
                    <span className="stripe" style={{ background: p ? `var(${corVinc.get(grupoDe(p.documento_id))})` : "var(--line-strong)" }} />
                    <div>
                      <Link href={`/processos/${m.processo_id}`} className="t link mono">{p?.numero_formatado ?? m.processo_id}</Link>
                      {p?.descricao && <span className="sub"> · {p.descricao}</span>}
                      <div className="m">{m.descricao}{m.complemento && <span className="hint"> — {m.complemento}</span>}</div>
                      {m.explicacao && <div className="explica">{m.explicacao}</div>}
                      <div className="when">
                        {fmtDataHora(m.data_hora)}
                        {total > 1 && <span className="hint"> · +{total - 1} outro(s) andamento(s) nestes 7 dias — ver no processo</span>}
                      </div>
                    </div>
                    <span />
                  </ItemLink>
                );
              })}
            </ul>
            {ultimosPorProc.length > 10 && <p className="hint" style={{ marginTop: 8 }}>e mais {ultimosPorProc.length - 10} processo(s) com andamento nesta semana.</p>}
          </div>
        </Card>
      </div>

      {prazos.length > 0 && (
        <Card title="Próximos prazos e audiências">
          <div className="card-b">
            <ul className="feed">
              {prazos.map(({ prazo, processo }) => (
                <ItemLink key={prazo.id} href={`/processos/${processo.id}`}>
                  <span className="stripe" style={{ background: "var(--accent)" }} />
                  <div>
                    <b>{fmtData(prazo.data)}</b>{" "}
                    <Link href={`/processos/${processo.id}`} className="t link mono">{processo.numero_formatado}</Link>
                    {processo.descricao && <span className="sub"> · {processo.descricao}</span>}
                    <div className="m">{prazo.descricao}</div>
                  </div>
                  <span />
                </ItemLink>
              ))}
            </ul>
          </div>
        </Card>
      )}

      <Card title="Processos por vínculo" actions={<Link href="/processos" className="btn sm">Ver todos</Link>}>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Vínculo</th><th className="right">Ativos</th><th>Último andamento (7 dias)</th><th>Pendente</th></tr></thead>
            <tbody>
              {[...grupos.values()].filter((g) => g.ativos || g.alertas || g.id === "_fam").map((g) => {
                const celulas = (
                  <>
                    <td><b style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><i style={{ width: 9, height: 9, borderRadius: 3, background: `var(${corVinc.get(g.id)})` }} />{g.nome}</b>{g.id === "_fam" && <div className="sub">{subFam}</div>}</td>
                    <td className="right">{g.ativos}</td>
                    <td>{g.ultimo ?? <span className="hint">—</span>}</td>
                    <td>{g.alertas ? <Pill tone="accent">{g.alertas} alerta(s)</Pill> : <Pill>em dia</Pill>}</td>
                  </>
                );
                return g.id !== "_fam" ? <RowLink key={g.id} href={`/documentos/${g.id}`}>{celulas}</RowLink> : <tr key={g.id}>{celulas}</tr>;
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {comErro.length > 0 && (
        <Card title="Processos com erro na última consulta">
          <div className="card-b">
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
          </div>
        </Card>
      )}
      {docs.length === 0 && processos.length === 0 && (
        <div className="notice">
          <b>Começando do zero?</b> Cadastre os <Link href="/documentos">CPFs/CNPJs</Link> (empresas e pessoas do grupo) e depois os <Link href="/processos">processos</Link>.
        </div>
      )}
    </>
  );
}
