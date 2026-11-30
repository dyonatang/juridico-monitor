/**
 * Importa para o sistema as peças baixadas do jus.br (v2.5).
 *
 * Uso (na pasta do projeto):
 *   npx tsx --env-file=.env.local scripts/importar-jusbr.mts <manifesto.json> [pasta] [--alertar] [--analisar]
 *
 * - <manifesto.json>: lista montada na conferência, a partir da aba "Documentos" de cada processo:
 *     [{ "idCodex": "111912395", "numero": "00062678320208080035", "juntada": "2026-11-18", "tipo": "Decisão" }]
 * - [pasta]: onde o Chrome salvou os arquivos (padrão: Downloads do usuário). O jus.br nomeia o arquivo
 *   como "<idCodex> - <tipo> - <nome>.<ext>" (às vezes com " (1)" no fim); é por esse prefixo que o
 *   arquivo é achado.
 * - Sem flags = carga do histórico: guarda a peça na íntegra, sem alerta e sem leitura por IA.
 *   --alertar  cria o alerta "documento no processo" (use para peça nova)
 *   --analisar lê com IA (custa API; o resumo aparece na ficha)
 *
 * Rodar duas vezes é seguro: peça já importada (mesmo idCodex) é pulada.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { ingerirDocumento } from "../src/lib/jusbr";

type Item = { idCodex: string; numero: string; juntada?: string | null; tipo?: string | null };

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const [manifesto, pastaArg] = args.filter((a) => !a.startsWith("--"));
if (!manifesto) {
  console.error("uso: importar-jusbr.mts <manifesto.json> [pasta] [--alertar] [--analisar]");
  process.exit(1);
}
const pasta = pastaArg ?? join(homedir(), "Downloads");
const itens = JSON.parse(readFileSync(manifesto, "utf8")) as Item[];
const arquivos = readdirSync(pasta).filter((n) => statSync(join(pasta, n)).isFile());

const MIME: Record<string, string> = { ".html": "text/html", ".htm": "text/html", ".pdf": "application/pdf", ".txt": "text/plain" };
let novos = 0, repetidos = 0;
const faltando: string[] = [];
const erros: string[] = [];

for (const it of itens) {
  const id = String(it.idCodex).replace(/\D/g, "");
  const numero = String(it.numero).replace(/\D/g, "");
  if (!id || numero.length !== 20) {
    erros.push(`item inválido: ${JSON.stringify(it)}`);
    continue;
  }
  // o mais recente com esse prefixo (se baixou duas vezes, vale a última)
  const achados = arquivos.filter((n) => n.startsWith(`${id} - `) || n.startsWith(`${id}-`) || n.startsWith(`${id} `));
  const nome = achados.sort((a, b) => statSync(join(pasta, b)).mtimeMs - statSync(join(pasta, a)).mtimeMs)[0];
  if (!nome) {
    faltando.push(`${id} (${numero})`);
    continue;
  }
  const bytes = readFileSync(join(pasta, nome));
  const mime = MIME[extname(nome).toLowerCase()] ?? "application/octet-stream";
  // o nome que fica no sistema: sem o " (1)" do Chrome
  const nomeLimpo = nome.replace(/ \(\d+\)(?=\.[a-z0-9]+$)/i, "");
  try {
    const r = await ingerirDocumento(
      {
        numero,
        idCodex: id,
        nome: nomeLimpo,
        tipo: it.tipo ?? null,
        dataHoraJuntada: it.juntada ? `${it.juntada.slice(0, 10)}T12:00:00.000Z` : null,
        mime,
        binario_base64: bytes.toString("base64"),
      },
      { alertar: flags.has("--alertar"), analisar: flags.has("--analisar") },
    );
    if (r.novo) novos++;
    else repetidos++;
    console.log(`${r.novo ? "novo     " : "já tinha "} ${numero} ${nomeLimpo}`);
  } catch (e) {
    erros.push(`${id} (${numero}): ${e instanceof Error ? e.message : e}`);
  }
}

console.log(`\n${novos} importado(s), ${repetidos} já existiam, ${faltando.length} não achado(s) na pasta, ${erros.length} erro(s).`);
if (faltando.length) console.log("não achados:", faltando.join(", "));
if (erros.length) console.log("erros:\n " + erros.join("\n "));
process.exit(erros.length ? 1 : 0);
