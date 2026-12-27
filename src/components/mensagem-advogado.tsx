"use client";

import { useRef, useState } from "react";

/**
 * v2.13 — "Mensagem para o advogado": abre o texto montado pelo sistema (lib/mensagem-advogado.ts)
 * para o usuário conferir, ajustar e copiar. Nada é enviado daqui.
 */
export function MensagemAdvogado({ texto, rotulo = "Mensagem para o advogado", dica }: { texto: string; rotulo?: string; dica?: string }) {
  const caixa = useRef<HTMLTextAreaElement>(null);
  const [copiado, setCopiado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const linhas = Math.min(18, texto.split("\n").length + 1);
  return (
    <details className="msg-adv">
      <summary className="btn sm">{rotulo}</summary>
      <p className="hint">
        {dica ?? "Texto montado com os prazos que passaram da data sem baixa e com as datas que o sistema calculou."} Junta todos os processos: se você tem mais de um
        advogado, apague o que não é dele. Confira, ajuste e copie para mandar pelo WhatsApp. O sistema não envia nada.
      </p>
      {/* key: quando um prazo recebe baixa o texto muda, e a caixa precisa nascer de novo com ele */}
      <textarea key={texto} ref={caixa} defaultValue={texto} rows={linhas} aria-label={rotulo} />
      <div className="msg-adv-acoes">
        <button
          type="button"
          className="btn sm"
          onClick={async () => {
            const atual = caixa.current?.value ?? texto;
            try {
              await navigator.clipboard.writeText(atual);
              setFalhou(false);
              setCopiado(true);
              setTimeout(() => setCopiado(false), 2000);
            } catch {
              // sem permissão de área de transferência: seleciona o texto para copiar à mão
              caixa.current?.focus();
              caixa.current?.select();
              setFalhou(true);
            }
          }}
        >
          {copiado ? "Copiado ✓" : "Copiar mensagem"}
        </button>
        {falhou && <span className="hint" role="status">Não consegui copiar sozinho: o texto está selecionado, copie com Ctrl+C (no celular, toque e segure).</span>}
      </div>
    </details>
  );
}
