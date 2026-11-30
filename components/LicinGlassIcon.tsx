"use client";

import { useEffect, useRef } from "react";
import "../taca.js";
import "../taca.css";

declare global {
  var LicinTaca: {
    render(elemento: HTMLElement, patrimonio: number): { percentual: number; transbordando: boolean };
  };
}

export default function LicinGlassIcon({ patrimonio, className }: { patrimonio: number; className?: string }) {
  const recipiente = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (recipiente.current) globalThis.LicinTaca.render(recipiente.current, patrimonio);
  }, [patrimonio]);

  return <span ref={recipiente} className={className} style={{ display: "inline-block" }} />;
}
