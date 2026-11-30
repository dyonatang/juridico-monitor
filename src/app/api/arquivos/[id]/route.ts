import { NextRequest, NextResponse } from "next/server";
import * as store from "@/lib/store";
import { usuarioAtual } from "@/lib/usuarios";
import { registrarAuditoria } from "@/lib/auditoria";
import { lerArquivo } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Entrega o PDF importado. Normalmente já protegido pelo proxy (exige sessão em
 * tudo fora de /api/mcp|cron|webhooks|ingestao), mas essa rota serve documentos
 * potencialmente sensíveis — confere a sessão de novo aqui, em profundidade,
 * pra não depender só do regex do matcher do proxy nunca ficar desatualizado.
 * Usa usuarioAtual(): além da assinatura, confere no banco se o usuário continua ativo e se
 * a senha não foi trocada depois deste login.
 */
/** Tipo real do arquivo (v2.5: as peças do jus.br costumam ser HTML, não PDF). */
function tipoDoArquivo(nome: string, mime?: string) {
  const m = (mime ?? "").toLowerCase();
  if (m.includes("html") || /\.html?$/i.test(nome)) return "text/html; charset=utf-8";
  if (m.includes("text/plain") || /\.txt$/i.test(nome)) return "text/plain; charset=utf-8";
  return "application/pdf";
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let usuario: string | null = null;
  if (process.env.DASHBOARD_USER && process.env.DASHBOARD_PASSWORD) {
    usuario = (await usuarioAtual())?.login ?? null;
    if (!usuario) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const a = await store.getArquivo(id);
  if (!a) return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  const baixar = req.nextUrl.searchParams.get("baixar") === "1";
  await registrarAuditoria(baixar ? "baixou_arquivo" : "abriu_pdf", { tipo: "arquivo", id: a.id, rotulo: a.nome }, usuario ?? undefined);
  const bytes = await lerArquivo(a.storage_path);
  const tipo = tipoDoArquivo(a.nome, a.mime);
  const headers: Record<string, string> = {
    "Content-Type": tipo,
    "Content-Disposition": `${baixar ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
    "Cache-Control": "private, max-age=0",
    "X-Content-Type-Options": "nosniff",
  };
  // HTML vindo do tribunal abre isolado: sem scripts, sem formulários, sem acesso à sessão do sistema.
  // (o next.config deixa esta rota fora da CSP geral justamente para valer esta aqui)
  const base = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'";
  headers["Content-Security-Policy"] = tipo.startsWith("text/html")
    ? `sandbox; default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; ${base}`
    : base;
  return new NextResponse(new Uint8Array(bytes), { headers });
}
