/**
 * Avaliação da semana para o resumo de segunda-feira (função pura, testável sem Firebase).
 *
 * v2.4 (29/11/2026, a pedido do usuário): desde 17/11 o DataJud/CNJ recusa quase toda consulta do
 * TJES/TJSP, e o e-mail de "problema" por causa dele virou ruído semanal. Agora o resumo olha as
 * duas fontes que de fato trazem novidade:
 *  - robô de publicações do Diário (DJEN), 6h e 18h: problema se 2+ janelas ficarem sem nenhuma
 *    consulta (agendador parado) ou se 3+ passadas terminarem com erro;
 *  - conferência pelo jus.br (feita com o Claude): lembrete se a última tem mais de 7 dias.
 * O DataJud (reserva, 5h e 20h) entra só como informação nos dados do registro, nunca como problema.
 */
const HORAS_SEMANA = 7 * 24;
const HORA = 3600_000;
const DIA = 24 * HORA;
const TOLERANCIA_JANELAS_SEM_DIARIO = 1;
const TOLERANCIA_PASSADAS_COM_ERRO = 2;
const LIMITE_DIAS_SEM_JUSBR = 7;
// Janelas do robô do Diário em UTC (Brasília = UTC-3): 6h–7h = 9h–10h UTC; 18h–19h = 21h–22h UTC.
const JANELAS_DIARIO_UTC = [9, 21];

/**
 * @param diario documentos do djen_log ({em, consultados, erros[]})
 * @param conferencias documentos de conferencias_jusbr ({em, processos[]}) — basta a mais recente
 * @param cnj documentos do sync_log da semana (só para o resumo informativo)
 */
function avaliarSemana({ diario = [], conferencias = [], cnj = [] }, fim) {
  const inicio = fim - HORAS_SEMANA * HORA;
  const passadas = diario
    .map((r) => ({ ...r, t: Date.parse(r.em) }))
    .filter((r) => !Number.isNaN(r.t) && r.t >= inicio && r.t <= fim);
  const consultas = passadas.filter((r) => (r.consultados ?? 0) > 0);
  const comErro = passadas.filter((r) => (r.erros?.length ?? 0) > 0).length;

  let janelas = 0;
  let semConsulta = 0;
  for (let d = Math.floor(inicio / DIA) * DIA; d < fim; d += DIA) {
    for (const h of JANELAS_DIARIO_UTC) {
      const a = d + h * HORA;
      const b = a + HORA;
      if (a < inicio || b > fim) continue;
      janelas++;
      if (!consultas.some((r) => r.t >= a && r.t < b)) semConsulta++;
    }
  }

  const ultimaJusbr = conferencias.map((c) => Date.parse(c.em)).filter((t) => !Number.isNaN(t)).sort((a, b) => b - a)[0] ?? null;
  const diasSemJusbr = ultimaJusbr === null ? null : Math.floor((fim - ultimaJusbr) / DIA);

  const problemas = [];
  if (semConsulta > TOLERANCIA_JANELAS_SEM_DIARIO) {
    problemas.push(`o robô de publicações do Diário ficou sem consultar em ${semConsulta} de ${janelas} janela(s) (6h/18h) — pode estar parado`);
  }
  if (comErro > TOLERANCIA_PASSADAS_COM_ERRO) problemas.push(`${comErro} passada(s) do robô do Diário terminaram com erro`);
  if (diasSemJusbr === null) problemas.push("nenhuma conferência pelo jus.br registrada — peça ao Claude: /sincronizar-jusbr");
  else if (diasSemJusbr > LIMITE_DIAS_SEM_JUSBR) problemas.push(`a última conferência pelo jus.br foi há ${diasSemJusbr} dias — vale pedir ao Claude: /sincronizar-jusbr`);

  const cnjVerif = cnj.reduce((s, r) => s + (r.processos_verificados ?? 0), 0);
  const cnjNovas = cnj.reduce((s, r) => s + (r.novas_movimentacoes ?? 0), 0);
  const cnjRecusas = cnj.reduce((s, r) => s + (r.erros ?? 0), 0);

  return {
    problemas,
    resumo: {
      diario_janelas: janelas,
      diario_janelas_sem_consulta: semConsulta,
      diario_passadas_com_erro: comErro,
      dias_desde_conferencia_jusbr: diasSemJusbr,
      cnj_reserva_verificados: cnjVerif,
      cnj_reserva_novos: cnjNovas,
      cnj_reserva_recusas: cnjRecusas,
    },
  };
}

module.exports = { avaliarSemana, HORAS_SEMANA, HORA };
