/* ============================================================
   RESUMEN DEL CASO DE NEGOCIO: la primera hoja del caso
   Una página para leer el caso sin abrir el modelo:
   - las cifras que importan (valor neto, beneficios, costos, inversión)
     y los indicadores que aplican a este caso;
   - una lectura en frases, armada con la lógica del caso: de dónde sale
     el valor, si necesita inversión, si le faltan costos, qué tan
     concentrado está, cuánto resiste si los beneficios caen;
   - el gráfico del flujo, de dónde sale el valor y en qué se gasta;
   - los supuestos clave (de la hoja «Supuestos» del libro);
   - escenarios, el flujo año a año y el contexto (problema, objetivo,
     lo que se pide al comité).
   Solo lectura: todo sale del libro y se recalcula al volver a la hoja.
   ============================================================ */
'use strict';
(function () {
  const { esc } = App;
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const COL_GASTO = '#5A4E78', COL_INV = '#C99A00';
  const ESC_DEF = { pes: { b: -20, c: 10, i: 10 }, opt: { b: 15, c: -5, i: 0 } };
  const suma = a => a.reduce((x, y) => x + (Number(y) || 0), 0);
  const totalFila = f => suma(Array.isArray(f.valores) ? f.valores : []);

  /* ---------- supuestos clave, desde la hoja «Supuestos» del libro ---------- */
  function supuestos(LB) {
    if (!LB || !Array.isArray(LB.hojas) || !App.Libro) return { lista: [], total: 0, hoja: -1 };
    const hi = LB.hojas.findIndex(h => /supuesto/.test(norm(h.nombre)));
    if (hi < 0) return { lista: [], total: 0, hoja: -1 };
    const H = LB.hojas[hi], E = App.Libro.crear(LB), out = [];
    const busca = (h, rx) => h.findIndex(x => rx.test(x));
    let C = { grp: -1, lab: 0, val: 1, uni: -1, nota: 2 }, grupo = '';
    H.filas.forEach((f, r) => {
      const c = f.c || [];
      if (f.t === 'seccion') { grupo = String(c[0] || '').trim(); return; }
      if (f.t === 'encab') {
        const h = c.map(norm);
        const val = busca(h, /^valor\b|\bvalor$/), lab = busca(h, /concepto|supuesto|nombre|descrip|variable/);
        C = { grp: busca(h, /^linea$|^grupo$|^categoria$|^frente$/), lab: lab >= 0 ? lab : 0, val: val >= 0 ? val : 1, uni: busca(h, /unidad/), nota: busca(h, /que es|nota|fuente|tipo|comentario|explica/) };
        return;
      }
      if (f.t !== 'dato') return;
      const v = E.val(hi, r, C.val); if (typeof v !== 'number') return;
      const crudo = c[C.val], calculado = typeof crudo === 'string' && crudo[0] === '=';
      let lab = String(c[C.lab] == null ? '' : c[C.lab]).trim(), nota = C.nota >= 0 ? String(c[C.nota] == null ? '' : c[C.nota]).trim() : '';
      // «TICKET | Valor promedio de una separación»: el código queda atrás y la explicación es el nombre
      let codigo = '';
      if (/^[A-Z0-9_]{2,}$/.test(lab) && nota) { codigo = lab; lab = nota; nota = ''; }
      if (!lab) return;
      const uni = C.uni >= 0 ? String(c[C.uni] || '').trim() : '';
      const g = C.grp >= 0 ? String(c[C.grp] || '').trim() : grupo;
      out.push({ lab, codigo, nota: nota.replace(/^(input editable|calculado|dato de entrada)\s*(-|–|:)?\s*/i, ''), v, fmt: formato(v, uni, f.n, lab + ' ' + nota), calculado, grupo: g });
    });
    // primero lo que se escribe (los supuestos de verdad); los calculados después
    const lista = out.filter(x => !x.calculado).concat(out.filter(x => x.calculado));
    return { lista, total: out.length, hoja: hi };
  }
  function formato(v, uni, n, txt) {
    const t = norm(txt), u = norm(uni);
    if (n === 'pct' || u === '%' || /porcentaje|%/.test(u)) return 'pct';
    if (n === 'cop' || /\$|cop|peso/.test(u)) return 'cop';
    if (Math.abs(v) > 0 && Math.abs(v) < 1 && /tasa|margen|%|porcent|share|lift|mejora|desist|crecim|increment|aprovech|parte de|participa/.test(t)) return 'pct';
    if (Math.abs(v) >= 10000 && /cop|\$|valor|ingreso|gasto|costo|ticket|venta|precio|avaluo|inversion|capital/.test(t)) return 'cop';
    return 'num';
  }
  const verValor = (x, mon) => x.fmt === 'pct' ? App.num(x.v * 100, Math.abs(x.v * 100) < 10 && Math.round(x.v * 1000) % 10 ? 1 : 0) + ' %'
    : x.fmt === 'cop' ? App.moneyShort(x.v, mon) : App.num(x.v, Math.round(x.v) === x.v ? 0 : 1);

  /* ---------- el resumen ---------- */
  function html(c, fl, LB, o) {
    o = o || {};
    const mon = c.moneda || 'COP', caso = Object.assign({}, c, { flujos: fl });
    const f = Finanzas.calc(caso);
    // años con cifras: el flujo del libro trae Año 1..N
    let nY = Math.max(1, ...fl.map(r => (r.valores || []).length));
    while (nY > 1 && !f.beneficios[nY - 1] && !f.costos[nY - 1] && !f.inversion[nY - 1]) nY--;
    const cort = a => a.slice(0, nY);
    const ben = fl.filter(r => r.tipo === 'beneficio'), cos = fl.filter(r => r.tipo === 'costo'), inv = fl.filter(r => r.tipo === 'inversion');
    const tBen = suma(cort(f.beneficios)), tCos = suma(cort(f.costos)), tInv = suma(cort(f.inversion)), neto = tBen - tCos - tInv;
    const m = v => esc(App.moneyShort(v, mon));
    const y0 = c.anio_inicio || null, anio = t => (y0 ? String(y0 + t) : `Año ${t + 1}`);
    if (!tBen && !tCos && !tInv) return `<div class="rs-vacio"><b>El caso aún no tiene cifras.</b> Llene el modelo en las hojas de la derecha (supuestos, gastos y flujo) y aquí aparece el resumen.${o.hojaFlujo ? ` <button class="t-lnk" data-tab-c="${esc(o.hojaFlujo)}">Ir al modelo</button>` : ''}</div>`;

    // de dónde sale el valor: grupos (ventas, menos costos, pérdida evitada…) y tipos de valor
    const porGrupo = {}; ben.forEach(r => { const g = App.grupoDe(App.catOf(r)); porGrupo[g] = (porGrupo[g] || 0) + totalFila(r); });
    const grupos = Object.entries(porGrupo).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const nomBen = grupos.length === 1 ? (grupos[0][0] === 'nuevo' ? 'Ventas adicionales' : grupos[0][0] === 'efi' ? 'Ahorros y eficiencias' : grupos[0][0] === 'perd' ? 'Pérdidas evitadas' : 'Beneficios') : 'Beneficios';
    const r0 = Finanzas.calc(Object.assign({}, caso, { anios: nY }));
    const margen = Finanzas.margen(Object.assign({}, caso, { anios: nY }));
    const dos = App.Avance && App.Avance.dosAnios ? App.Avance.dosAnios(f) : null;
    const inc = dos > 0 && App.ICE && App.ICE.BANDAS_INCOME ? (App.ICE.BANDAS_INCOME.find(([lim]) => dos <= lim) || [])[1] : null;

    // ---- lectura: frases según lo que tiene este caso ----
    const L = [];
    if (c.origen === 'ice') L.push(['warn', '<b>Caso preliminar</b>, armado desde el ICE: las cifras son una estimación hasta que el equipo cargue las reales.']);
    if (grupos.length) {
      const partes = grupos.map(([g, v]) => `${App.grupoLabel(g).toLowerCase()}${grupos.length > 1 ? ` (${esc(App.pct(v / tBen))})` : ''}`);
      L.push(['', `El valor sale de <b>${partes.join(', ').replace(/, ([^,]*)$/, ' y $1')}</b>${ben.length > 1 ? `, en ${ben.length} conceptos` : ''}.`]);
    }
    const top = ben.slice().sort((a, b) => totalFila(b) - totalFila(a))[0];
    if (top && ben.length > 1 && totalFila(top) / tBen >= 0.6) L.push(['', `El <b>${esc(App.pct(totalFila(top) / tBen))}</b> del valor depende de «${esc(top.concepto)}».`]);
    if (tInv > 0) {
      const pb = r0.payback;
      L.push(['', `Se invierten <b>${m(tInv)}</b>; ${pb == null ? '<b>no se recupera</b> en el horizonte del caso' : pb === 0 ? 'se recupera desde el primer año' : `se recupera en <b>${esc(App.num(pb, 1))} años</b>`}.`]);
    } else L.push(['', 'No requiere inversión: el valor neto es lo que entra menos lo que cuesta operarlo.']);
    if (!tCos && !tInv) L.push(['warn', 'Aún <b>no tiene costos</b> cargados: el valor neto puede estar inflado. Agregue lo que cuesta operarlo.']);
    else if (cos.some(r => /por definir|pendiente|sin definir/.test(norm(r.concepto)) && !totalFila(r))) L.push(['warn', 'Tiene costos <b>por definir</b> en cero: el valor neto puede estar inflado.']);
    const egresos = tCos + tInv;
    if (egresos > 0 && tBen > 0) L.push(['', `Por cada <b>$1</b> que se gasta o invierte, vuelven <b>$${esc(App.num(tBen / egresos, tBen / egresos >= 10 ? 0 : 1))}</b>.`]);
    if (margen != null && egresos > 0) L.push([margen < 0.15 ? 'warn' : '', margen >= 0 ? `Resiste: los beneficios pueden caer hasta <b>${esc(App.pct(margen))}</b> antes de que el caso pierda valor.` : `Los beneficios tendrían que subir <b>${esc(App.pct(-margen))}</b> para que el caso no pierda valor.`]);
    if (nY > 2 && tBen > 0) { const p2 = suma(f.beneficios.slice(0, 2)) / tBen; if (p2 < 0.25) L.push(['', `El valor llega tarde: solo el <b>${esc(App.pct(p2))}</b> de los beneficios cae en los dos primeros años.`]); }

    // ---- cifras grandes ----
    const tile = (cls, v, l, sub) => `<div class="rs-t ${cls}"><b>${v}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
    const tiles = tile('neto ' + (neto >= 0 ? '' : 'neg'), m(neto), `Valor neto en ${nY} año${nY === 1 ? '' : 's'}`, `${m(tBen)} − ${m(tCos + tInv)}`)
      + tile('ben', m(tBen), nomBen, grupos.length > 1 ? grupos.map(([g]) => App.grupoLabel(g)).join(' · ') : (ben.length ? `${ben.length} concepto${ben.length === 1 ? '' : 's'}` : ''))
      + tile('cos', m(tCos), 'Costos de operación', cos.length ? `${cos.length} concepto${cos.length === 1 ? '' : 's'}` : 'sin costos cargados')
      + tile('inv', tInv ? m(tInv) : '—', 'Inversión', tInv ? `${inv.length} concepto${inv.length === 1 ? '' : 's'}` : 'no requiere');
    const ind = [];
    if (dos != null) ind.push(`<span><b>${m(dos)}</b>a dos años${inc ? ` → Income ${inc}` : ''}</span>`);
    if (App.masInd() && r0.vpn != null && tInv > 0) ind.push(`<span title="Tasa de descuento ${esc(App.num(c.tasa || 0, 2))} %"><b class="${r0.vpn >= 0 ? 'good' : 'bad'}">${m(r0.vpn)}</b>VPN al ${esc(App.num(c.tasa || 0, 1))} %</span>`);
    if (App.masInd() && r0.tir != null && tInv > 0) ind.push(`<span><b>${esc(App.pct(r0.tir))}</b>TIR</span>`);
    if (r0.roi != null) ind.push(`<span><b>${esc(App.pct(r0.roi))}</b>retorno sobre lo gastado</span>`);

    // ---- barras: de dónde sale el valor y en qué se gasta ----
    const barras = (filas, color, total) => {
      const l = filas.map(r => ({ r, v: totalFila(r) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
      if (!l.length) return '';
      const mx = l[0].v, ver = l.slice(0, 6), resto = l.slice(6);
      return `<div class="rs-bars">${ver.map(x => `<div class="rs-b"><span class="rs-bl" title="${esc(x.r.concepto)}">${esc(x.r.concepto)}${x.r.tipo === 'beneficio' ? `<small>${esc(App.catLabel(App.catOf(x.r)))}</small>` : x.r.tipo === 'inversion' ? '<small>Inversión</small>' : ''}</span>
          <span class="rs-bt"><i style="width:${Math.max(2, x.v / mx * 100).toFixed(1)}%;background:${color(x.r)}"></i></span><b>${m(x.v)}</b><em>${esc(App.pct(x.v / total))}</em></div>`).join('')}
        ${resto.length ? `<div class="rs-b mas"><span class="rs-bl">y ${resto.length} concepto${resto.length === 1 ? '' : 's'} más</span><span></span><b>${m(suma(resto.map(x => x.v)))}</b><em></em></div>` : ''}</div>`;
    };
    const colBen = r => App.GRUPO_COL[App.grupoDe(App.catOf(r))] || App.GRUPO_COL.otro;
    const colEgr = r => (r.tipo === 'inversion' ? COL_INV : COL_GASTO);

    // ---- supuestos clave ----
    const S = supuestos(LB);
    const supHTML = S.lista.length
      ? `<ul class="rs-sup">${S.lista.slice(0, 8).map(x => `<li><span><b>${esc(x.lab)}</b>${x.grupo || x.nota ? `<small>${esc([x.grupo, x.nota].filter(Boolean).join(' · '))}</small>` : ''}</span><em>${esc(verValor(x, mon))}</em>${x.calculado ? '<i title="Se calcula con otros supuestos">calculado</i>' : ''}</li>`).join('')}</ul>
        ${S.total > 8 ? `<button class="t-lnk" data-tab-c="h${S.hoja}">Ver los ${S.total} supuestos</button>` : `<button class="t-lnk" data-tab-c="h${S.hoja}">Editar los supuestos</button>`}`
      : String(c.supuestos || '').trim() ? `<p class="rs-txt">${esc(String(c.supuestos).trim())}</p>` : '<p class="rs-txt faint">El caso no tiene una hoja de supuestos. Agréguela al modelo para que se vean aquí.</p>';

    // ---- escenarios ----
    const e0 = Object.assign({}, ESC_DEF, c.escenarios || {});
    const netoDe = a => { const x = Finanzas.calc(Object.assign({}, Finanzas.ajustar(Object.assign({}, caso, { anios: nY }), a), { anios: nY })); return suma(x.netos.slice(0, nY)); };
    const esc3 = [['Pesimista', netoDe(e0.pes), `beneficios ${e0.pes.b >= 0 ? '+' : ''}${e0.pes.b} %, costos ${e0.pes.c >= 0 ? '+' : ''}${e0.pes.c} %`], ['Base', neto, 'tal como está el modelo'], ['Optimista', netoDe(e0.opt), `beneficios ${e0.opt.b >= 0 ? '+' : ''}${e0.opt.b} %, costos ${e0.opt.c >= 0 ? '+' : ''}${e0.opt.c} %`]];
    const mxE = Math.max(1, ...esc3.map(x => Math.abs(x[1])));
    const escHTML = `<div class="rs-esc">${esc3.map(([t, v, s], i) => `<div class="${i === 1 ? 'on' : ''}"><span>${t}</span><b class="${v < 0 ? 'bad' : ''}">${m(v)}</b><span class="rs-bt"><i style="width:${Math.max(2, Math.abs(v) / mxE * 100).toFixed(1)}%;background:${v < 0 ? 'var(--crit)' : 'var(--ink)'}"></i></span><small>${esc(s)}</small></div>`).join('')}</div>`;

    // ---- flujo año a año ----
    const fila = (t, a, cls) => `<tr class="${cls || ''}"><td>${t}</td>${a.map(v => `<td class="${v < 0 ? 'bad' : ''}">${v ? m(v) : '—'}</td>`).join('')}<td><b>${m(suma(a))}</b></td></tr>`;
    const acum = []; cort(f.netos).reduce((s, v, t) => (acum[t] = s + v), 0);
    const flujoHTML = `<div class="rs-tw"><table class="rs-tab${nY > 6 ? ' muchos' : ''}"><thead><tr><th></th>${Array.from({ length: nY }, (_, t) => `<th>${esc(anio(t))}</th>`).join('')}<th>Total</th></tr></thead><tbody>
      ${fila(esc(nomBen), cort(f.beneficios), 'ben')}${fila('Costos', cort(f.costos).map(v => -v), 'cos')}${tInv ? fila('Inversión', cort(f.inversion).map(v => -v), 'inv') : ''}
      ${fila('<b>Flujo neto</b>', cort(f.netos), 'neto')}
      <tr class="acum"><td>Acumulado</td>${acum.map(v => `<td class="${v < 0 ? 'bad' : ''}">${m(v)}</td>`).join('')}<td></td></tr></tbody></table></div>`;

    // ---- contexto ----
    const txt = (k, t) => { const s = String(c[k] || '').trim(); return s ? `<div class="rs-ctx-i"><h4>${t}</h4><p>${esc(s.length > 420 ? s.slice(0, 400).replace(/\s+\S*$/, '') + '…' : s)}</p></div>` : ''; };
    const ctx = txt('problema', 'El problema') + txt('objetivo', 'Qué se logra') + txt('recomendacion', 'Qué se pide al comité') + txt('riesgos', 'Riesgos del caso');

    return `<div class="rs" data-ny="${nY}">
      <header class="rs-h"><div class="rs-k">Resumen del caso de negocio · ${nY} año${nY === 1 ? '' : 's'}${y0 ? `, ${y0}–${y0 + nY - 1}` : ''} · ${esc(mon)}</div>
        <h2>${neto >= 0 ? `Genera ${m(neto)} de valor neto en ${nY} año${nY === 1 ? '' : 's'}` : `Pierde ${m(-neto)} en ${nY} año${nY === 1 ? '' : 's'}`}</h2>
        ${o.hojaFlujo ? `<button class="t-lnk rs-ir" data-tab-c="${esc(o.hojaFlujo)}">Ver y editar el modelo →</button>` : ''}</header>
      <div class="rs-tiles">${tiles}</div>
      ${ind.length ? `<div class="kl rs-ind">${ind.join('')}</div>` : ''}
      <ul class="rs-lect">${L.map(([k, t]) => `<li class="${k}">${t}</li>`).join('')}</ul>
      <section class="rs-s"><h3>El flujo, año a año</h3><div id="rsChart" class="rs-chart"></div>${flujoHTML}</section>
      <div class="rs-2">
        <section class="rs-s"><h3>De dónde sale el valor <small>${m(tBen)}</small></h3>${barras(ben, colBen, tBen) || '<p class="rs-txt faint">Sin beneficios cargados.</p>'}</section>
        <section class="rs-s"><h3>En qué se gasta <small>${m(tCos + tInv)}</small></h3>${barras(cos.concat(inv), colEgr, tCos + tInv) || '<p class="rs-txt faint">Sin costos ni inversión cargados.</p>'}</section>
      </div>
      <div class="rs-2">
        <section class="rs-s"><h3>Supuestos clave</h3>${supHTML}</section>
        <section class="rs-s"><h3>Escenarios <small>valor neto en ${nY} año${nY === 1 ? '' : 's'}</small></h3>${escHTML}<button class="t-lnk" data-tab-c="escenarios">Cambiar los escenarios</button></section>
      </div>
      ${ctx ? `<section class="rs-s rs-ctx">${ctx}</section>` : ''}
    </div>`;
  }

  function pintar(box, c, fl, LB, o) {
    if (!box) return;
    box.innerHTML = html(c, fl, LB, o);
    const ch = box.querySelector('#rsChart');
    // el gráfico solo con los años que tienen cifras (el flujo del libro trae Año 1..N)
    const nY = Number((box.querySelector('.rs') || {}).dataset ? box.querySelector('.rs').dataset.ny : 0) || c.anios;
    if (ch && App.Caso && App.Caso.chart) App.Caso.chart(ch, Object.assign({}, c, { flujos: fl, anios: Math.max(1, nY - 1) }), c.moneda || 'COP');
  }

  App.CasoResumen = { html, pintar, supuestos };
})();
