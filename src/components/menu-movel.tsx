"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icone } from "./icones";

/**
 * Celular: barra fina no topo com o botão ☰, que abre o menu lateral (gaveta) por cima da tela.
 * No computador nada disto aparece — o menu lateral fica fixo como sempre.
 */
export function MenuMovel({ pendentes }: { pendentes: number }) {
  const [aberto, setAberto] = useState(false);
  const path = usePathname();

  // fecha ao trocar de tela
  useEffect(() => setAberto(false), [path]);

  useEffect(() => {
    const raiz = document.documentElement;
    raiz.classList.toggle("menu-aberto", aberto);
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    // tocar num link da gaveta fecha, inclusive o da tela atual (aí o path não muda)
    const clique = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest(".side a, .side .busca-btn")) setAberto(false);
    };
    window.addEventListener("keydown", esc);
    document.addEventListener("click", clique);
    return () => {
      raiz.classList.remove("menu-aberto");
      window.removeEventListener("keydown", esc);
      document.removeEventListener("click", clique);
    };
  }, [aberto]);

  return (
    <>
      <header className="topo-movel">
        <button type="button" className="hamburguer" aria-label={aberto ? "Fechar menu" : "Abrir menu"} aria-expanded={aberto} aria-controls="menu-lateral" onClick={() => setAberto((a) => !a)}>
          <span /><span /><span />
          {pendentes > 0 && <i className="ponto" aria-hidden="true" />}
        </button>
        <Link href="/" className="topo-marca">
          <span className="mark"><span>§</span></span>
          <b>Jurídico Monitor</b>
        </Link>
        <button type="button" className="topo-acao" aria-label="Buscar processo ou tela" onClick={() => window.dispatchEvent(new Event("abrir-comando"))}>
          <Icone nome="busca" tamanho={20} />
        </button>
        <Link href="/alertas" className="topo-acao" aria-label={`Alertas${pendentes ? ` (${pendentes} pendentes)` : ""}`}>
          <Icone nome="alertas" tamanho={20} />
          {pendentes > 0 && <span className="count">{pendentes > 99 ? "99+" : pendentes}</span>}
        </Link>
      </header>
      <div className="veu" aria-hidden="true" onClick={() => setAberto(false)} />
    </>
  );
}
