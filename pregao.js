(() => {
  'use strict';
  // Grade B3 OC 050/2026-VNC, feriados OC 057/2026-VNC e calendário dezembro 2026.
  const datasFechadas = new Set(['2026-11-20','2026-12-24','2026-12-25','2026-12-31','2027-01-01','2027-02-08','2027-02-09']);
  const formato = new Intl.DateTimeFormat('en-GB', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const rotulos={aberta:'Aberta',fechada:'Fechada',pre:'Pré-abertura',leilao:'Leilão de fechamento',desconhecido:'Horário a confirmar'};
  function estado(instante=new Date()) {
    if (!Number.isFinite(instante.getTime())) return {codigo:'desconhecido',rotulo:rotulos.desconhecido};
    const p=Object.fromEntries(formato.formatToParts(instante).map(x=>[x.type,x.value]));
    const dia=`${p.year}-${p.month}-${p.day}`;
    const minuto=Number(p.hour)*60+Number(p.minute);
    let codigo='desconhecido';
    // A grade muda com as sessões internacionais. Não projetar esta grade indefinidamente.
    if (dia>='2026-11-03' && dia<='2027-03-12') {
      const especial=dia==='2027-02-10', pre=especial?765:585, abertura=especial?780:600;
      if (datasFechadas.has(dia)||['Sat','Sun'].includes(p.weekday)||minuto<pre||minuto>=1080) codigo='fechada';
      else if (minuto<abertura) codigo='pre';
      else if (minuto>=1075) codigo='leilao';
      else codigo='aberta';
    }
    return {codigo,rotulo:rotulos[codigo]};
  }
  function montar(no) {
    if(!no)return;
    const atualizar=()=>{
      const s=estado();
      no.dataset.estado=s.codigo;
      no.querySelector('strong').textContent=s.rotulo;
    };
    atualizar();
    setInterval(()=>{if(!document.hidden)atualizar();},15000);
    document.addEventListener('visibilitychange',atualizar);
  }
  globalThis.LicinPregao=Object.freeze({estado,montar});
  if(typeof module!=='undefined'&&module.exports)module.exports=globalThis.LicinPregao;
})();
