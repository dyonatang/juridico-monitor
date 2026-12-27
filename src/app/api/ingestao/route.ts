import { NextRequest, NextResponse } from "next/server";
import * as store from "@/lib/store";
import { compararSeguro } from "@/lib/auth";
import { idsConhecidos, ingerirDocumento, ingerirProcesso, type JusbrDocumento, type JusbrProcesso } from "@/lib/jusbr";
import { notificarPendentes } from "@/lib/notify";
import { formatarDocumento } from "@/lib/format";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * API do agente do jus.br (rodaria no servidor do grupo). DESATIVADA: o agente foi descartado em
 * 22/08/2026 e a conferência do jus.br passou a ser feita à mão, sem passar por aqui. Desde a
 * v2.11 a rota responde 404 e o INGEST_TOKEN saiu do apphosting.yaml. Motivo: era uma porta
 * aberta à internet, guardada só por um token fixo, que lia a lista de CPFs/CNPJs e processos e
 * gravava processos e documentos, e aceitava chamada de qualquer site (CORS "*").
 *
 * Para religar (só se o agente voltar) são três coisas: INGESTAO_ATIVA=1 e INGEST_TOKEN no
 * apphosting.yaml, e recolocar "api/ingestao" na lista de exceções do matcher em src/proxy.ts
 * (sem isso o porteiro do login responde 401 antes de chegar aqui).
 * O CORS aberto não volta: o agente é um programa (Node), não precisa dele.
 *
 * Autenticação: Authorization: Bearer <INGEST_TOKEN>
 *
 *  GET  /api/ingestao                      → alvos: CPFs/CNPJs ativos, processos ativos e ids de peças já importadas
 *  POST /api/ingestao  { tipo: "processo",  processo: JusbrProcesso, vinculo?: {documento_id} }
 *  POST /api/ingestao  { tipo: "documento", documento: JusbrDocumento }
 *  POST /api/ingestao  { tipo: "lote",      processos?: [...], documentos?: [...] }   (vários de uma vez)
 *  POST /api/ingestao  { tipo: "status",    mensagem, nivel: "info"|"erro" }          (agente reporta problemas, ex.: sessão expirada)
 */
const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

/** A rota só funciona com a chave ligada E um token configurado; fora disso, GET e POST respondem 404. */
const ativa = () => process.env.INGESTAO_ATIVA === "1" && !!process.env.INGEST_TOKEN;
const desativada = () => json({ error: "not found" }, 404);

function autorizado(req: NextRequest) {
  const t = process.env.INGEST_TOKEN;
  if (!t) return false;
  const h = req.headers.get("authorization") ?? "";
  return compararSeguro(h, `Bearer ${t}`);
}

export async function GET(req: NextRequest) {
  if (!ativa()) return desativada();
  if (!autorizado(req)) return json({ error: "unauthorized" }, 401);
  const [docs, processos, conhecidos] = await Promise.all([store.listarDocumentos(true), store.listarProcessos({ apenasAtivos: true }), idsConhecidos()]);
  return json({
    documentos: docs.map((d) => ({ id: d.id, tipo: d.tipo, numero: d.numero, numero_formatado: formatarDocumento(d.tipo, d.numero), nome: d.nome })),
    processos: processos.map((p) => ({ numero: p.numero_cnj, numero_formatado: p.numero_formatado, pecas_conhecidas: conhecidos[p.numero_cnj] ?? [] })),
    gerado_em: store.agora(),
  });
}

export async function POST(req: NextRequest) {
  if (!ativa()) return desativada();
  if (!autorizado(req)) return json({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.tipo) return json({ error: "body inválido" }, 400);

  try {
    if (body.tipo === "status") {
      if (body.nivel === "erro") {
        await store.inserirAlertas([{ tipo: "erro", processo_id: null, documento_id: null, movimentacao_id: null, titulo: "Agente jus.br: problema", mensagem: String(body.mensagem ?? "") }]);
        await notificarPendentes();
      }
      await store.finalizarSyncLog(await store.iniciarSyncLog(), { detalhes: { agente: "jusbr", nivel: body.nivel, mensagem: body.mensagem } });
      return json({ ok: true });
    }

    const processos: JusbrProcesso[] = body.tipo === "processo" ? [body.processo] : body.processos ?? [];
    const documentos: JusbrDocumento[] = body.tipo === "documento" ? [body.documento] : body.documentos ?? [];
    const resultado = { processos: [] as unknown[], documentos: [] as unknown[], erros: [] as string[] };

    for (const p of processos) {
      try {
        resultado.processos.push(await ingerirProcesso(p, body.vinculo));
      } catch (e) {
        resultado.erros.push(`processo ${p?.numero}: ${e instanceof Error ? e.message : e}`);
      }
    }
    for (const d of documentos) {
      try {
        resultado.documentos.push(await ingerirDocumento(d));
      } catch (e) {
        resultado.erros.push(`documento ${d?.idCodex} (${d?.numero}): ${e instanceof Error ? e.message : e}`);
      }
    }
    await notificarPendentes();
    return json({ ok: resultado.erros.length === 0, ...resultado });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}
