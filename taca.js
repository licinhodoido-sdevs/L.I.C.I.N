(() => {
  "use strict";

  const META = 1_000_000;
  const identificadores = new WeakMap();
  let proximoId = 0;
  const moeda = new Intl.NumberFormat("pt-BR", {
    style: "currency", currency: "BRL", maximumFractionDigits: 2,
  });

  function render(elemento, patrimonio) {
    if (!Number.isFinite(patrimonio)) throw new TypeError("Informe um patrimônio numérico finito.");
    const percentual = Math.log10(1 + Math.max(0, patrimonio) / 10_000) / Math.log10(1 + META / 10_000);
    const nivel = Math.min(percentual, 1);
    const transbordando = percentual >= 1;
    if (!identificadores.has(elemento)) identificadores.set(elemento, "licin-glass-" + (++proximoId));
    const id = identificadores.get(elemento);
    const y = 101 - nivel * 82;
    const nome = "Taça de patrimônio: " + moeda.format(patrimonio) + (transbordando ? ", transbordando." : ".");

    elemento.innerHTML = `<svg class="licin-taca" viewBox="0 0 144 178" xmlns="http://www.w3.org/2000/svg"
        role="img" focusable="false" aria-labelledby="${id}-nome">
      <title id="${id}-nome">${nome}</title>
      <defs>
        <linearGradient id="${id}-vidro" x1="0" x2="1" y1=".2" y2=".7">
          <stop stop-color="#FAF7F2" stop-opacity=".24"/>
          <stop offset=".23" stop-color="#FAF7F2" stop-opacity=".06"/>
          <stop offset=".57" stop-color="#A8576A" stop-opacity=".1"/>
          <stop offset=".83" stop-color="#D4AF37" stop-opacity=".07"/>
          <stop offset="1" stop-color="#FAF7F2" stop-opacity=".31"/>
        </linearGradient>
        <linearGradient id="${id}-borda" x1="0" x2="1" y1="0" y2=".3">
          <stop stop-color="#D4AF37" stop-opacity=".78"/>
          <stop offset=".22" stop-color="#FAF7F2" stop-opacity=".84"/>
          <stop offset=".52" stop-color="#D4AF37" stop-opacity=".43"/>
          <stop offset=".8" stop-color="#FAF7F2" stop-opacity=".69"/>
          <stop offset="1" stop-color="#D4AF37"/>
        </linearGradient>
        <linearGradient id="${id}-vinho" x1="0" x2=".9" y1="0" y2=".55">
          <stop stop-color="#A8576A"/><stop offset=".46" stop-color="#722F37"/>
          <stop offset=".78" stop-color="#4A1E28"/><stop offset="1" stop-color="#722F37"/>
        </linearGradient>
        <clipPath id="${id}-copa">
          <path d="M47 19 Q72 24 97 19 C101 39 110 62 100 80 C94 92 82 98 72 101 C61 98 50 92 44 80 C35 62 43 38 47 19Z"/>
        </clipPath>
      </defs>
      <g stroke="url(#${id}-borda)" fill="url(#${id}-vidro)" stroke-linejoin="round">
        <path d="M69 100 Q72 103 75 100 C73 115 73 138 74 147 Q75 155 92 158 Q99 159 99 162 C95 169 49 169 45 162 Q45 159 52 158 Q69 155 70 147 C71 136 71 114 69 100Z" stroke-width="1.1"/>
        <path d="M46 18 C43 35 33 59 40 77 C45 93 60 101 72 104 C85 101 100 93 105 77 C112 59 102 35 98 18 Q72 11 46 18Z" stroke-width="1.65"/>
      </g>
      ${nivel > 0 ? `<g clip-path="url(#${id}-copa)">
        <g class="licin-vinho" style="transform-origin: 72px ${y}px">
          <path d="M19 ${y} Q45 ${y - 6} 72 ${y} T125 ${y} V120 H19Z" fill="url(#${id}-vinho)"/>
          <path d="M19 ${y} Q45 ${y - 6} 72 ${y} T125 ${y} Q97 ${y + 6} 72 ${y + 2} T19 ${y}Z" fill="#A8576A"/>
          <path d="M19 ${y} Q45 ${y - 6} 72 ${y} T125 ${y}" fill="none" stroke="#FAF7F2" stroke-opacity=".68" stroke-width="1.1"/>
        </g>
      </g>` : ""}
      <g fill="none" stroke-linecap="round">
        <ellipse cx="72" cy="18" rx="25.8" ry="4" stroke="url(#${id}-borda)" stroke-width="1.25"/>
        <path d="M48 28 C46 40 40 57 43 67" stroke="#FAF7F2" stroke-opacity=".67" stroke-width="2.4"/>
        <path d="M48 77 Q53 89 63 93 M96 30 Q100 45 101 52" stroke="#FAF7F2" stroke-opacity=".45" stroke-width="1.4"/>
        <path d="M75 99 Q89 94 94 86 M74 109 L73 142 M53 162 Q68 165 80 163" stroke="#D4AF37" stroke-opacity=".65" stroke-width=".9"/>
      </g>
      ${transbordando ? `<g>
        <path d="M89 17 Q98 12 100 23 C101 30 105 37 106 46 Q106 54 103 53 C99 52 103 43 99 36 Q97 31 96 25 Q95 18 89 19Z" fill="url(#${id}-vinho)"/>
        <path d="M49 19 Q47 18 46 26 C45 32 41 35 42 41 C42 46 39 47 38 43 Q37 40 40 34 Q43 29 44 22 Q45 16 49 17Z" fill="#A8576A"/>
        <path class="licin-gota" d="M105 56 C104 60 101 61 102 64 C103 68 108 66 108 63 Q108 61 105 56Z" fill="#A8576A"/>
        <path class="licin-gota licin-gota-menor" d="M40 49 C39 52 37 53 38 55 Q39 58 41 55 Q42 54 40 49Z" fill="#722F37"/>
        <ellipse class="licin-brilho" cx="72" cy="18" rx="25" ry="3.7" fill="none" stroke="#D4AF37" stroke-width="1.5"/>
      </g>` : ""}
    </svg>`;
    return { percentual, transbordando };
  }

  globalThis.LicinTaca = Object.freeze({ render });
})();
