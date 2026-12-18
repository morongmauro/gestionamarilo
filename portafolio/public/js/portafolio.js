/* ============================================================
   PORTAFOLIO, vista Resumen (la que abre por defecto)
   - Dos listas para hacer zoom: por OKR y por tipo de valor.
     Clic en una fila = filtro (se quita con ✕).
   - Una fila por iniciativa con lo que se mira para decidir:
     etapa, OKR, tipo de valor, ICE, avance contra lo esperado,
     cronograma (clic → cronograma) y caso de negocio (clic → caso).
   - Editar celdas sigue en «Tabla completa» (la tabla tipo Notion).
   ============================================================ */
'use strict';
(function () {
  const { $, esc } = App;
  const R = Object.assign({ okr: null, cat: '', fx: [], q: '', alertas: false, modo: 'tabla', grupo: 'fase', orden: 'ice', dir: -1, cerr: {} }, App.store.get('portafolio', {}));
  // Antes: una sola fase («etapa») y las inactivas ocultas. Ahora se ven todas y el filtro de fases es una lista de casillas («fx»: las que se quitan)
  if (!Array.isArray(R.fx)) R.fx = []; delete R.etapa; delete R.inact;
  const guardar = () => App.store.set('portafolio', { graf: R.graf, okr: R.okr, cat: R.cat, fx: R.fx, alertas: R.alertas, modo: R.modo, grupo: R.grupo, orden: R.orden, dir: R.dir, cerr: R.cerr });
  const m = v => App.moneyShort(v);
  const ORDEN_CAT = ['ingresos', 'velocidad', 'retencion', 'ahorro', 'eficiencia', 'tiempo', 'riesgo', 'otro'];

  // Avance esperado a hoy según las fechas del plan (ponderado por duración, como el avance real)
  function esperadoHoy(acts) {
    const hoy = App.d.today(); let w = 0, s = 0;
    acts.forEach(a => {
      if (!a.inicio || !a.fin) return;
      const dur = Math.max(1, App.d.diff(a.inicio, a.fin) + 1);
      const k = hoy < a.inicio ? 0 : hoy >= a.fin ? 1 : (App.d.diff(a.inicio, hoy) + 1) / dur;
      w += dur; s += dur * k * 100;
    });
    return w ? Math.round(s / w) : null;
  }

  // Buscar: cualquier dato de la iniciativa (nombre, personas, fase, OKR, tipo de valor, descripción…), sin tildes ni mayúsculas;
  // con varias palabras, deben estar todas
  const sinT = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function coincide(r) {
    const q = sinT(R.q).trim(); if (!q) return true;
    const p = r.p, txt = sinT([App.projectName(p), p.frase, p.area, ...(r.okrs || []), ...Object.values(p.props || {}).map(v => (Array.isArray(v) ? v.join(' ') : typeof v === 'object' ? '' : v)), ...(p.miembros || []).map(m => m.nombre)].join(' '));
    // con números o palabras muy cortas («fase 2») se busca la frase tal cual; si no, todas las palabras en cualquier orden
    const ws = q.split(/\s+/);
    return txt.includes(q) || (!ws.some(w => w.length < 3 || /^\d+$/.test(w)) && ws.every(w => txt.includes(w)));
  }
  function filas() {
    const d = App.Dash.datos({ anio: null, estado: '', tipo: '', alcance: 'todos', conEjemplo: true });
    const sg = App.Dash.senales(d), alerta = new Map(sg.map(z => [z.x.p.id, z.out.filter(o => o.sev >= 2).sort((a, b) => b.sev - a.sev)]));
    const tv = App.S.columns.find(c => c.id === 'tipo_valor') || App.S.columns.find(c => /tipo de valor/i.test(c.name));
    return {
      d, rows: d.filas.map(x => {
        const porCat = Object.fromEntries(ORDEN_CAT.map(k => [k, d.anios.reduce((a, y) => a + x.anual(k, y), 0)]));
        let cats = ORDEN_CAT.filter(k => porCat[k] > 0);
        if (!cats.length && tv && (x.p.props || {})[tv.id]) cats = ORDEN_CAT.filter(k => [].concat(x.p.props[tv.id]).flatMap(v => String(v).split(/\s*,\s*/)).some(v => App.catDeTipoValor(v) === k));
        const pl = App.planOf(x.p.id), f = x.caso && x.caso.moneda !== 'USD' ? Finanzas.calc(x.caso) : null;
        return { x, p: x.p, okrs: App.okrsDe(x.p), cats, porCat, valor: ORDEN_CAT.reduce((a, k) => a + porCat[k], 0), pl, esp: esperadoHoy(pl.acts), f, al: alerta.get(x.p.id) || [] };
      }),
    };
  }
  const pasaFiltros = (r, sinOkr, sinCat) => (sinOkr || R.okr == null || (R.okr === '' ? !r.okrs.length : r.okrs.includes(R.okr)))
    && (sinCat || !R.cat || r.cats.includes(R.cat))
    && !R.fx.includes(faseK(r))
    && (!R.alertas || r.al.length)
    && (!R.ia || App.esIA(r.p))
    && coincide(r);

  /* ---------- listas para hacer zoom ---------- */
  // limpio = para el Tablero: sin los filtros del Portafolio y sin marcar nada; el clic abre el Portafolio ya filtrado
  function lentes(rows, limpio) {
    const pf = limpio ? () => true : pasaFiltros;
    // OKR: cuenta con los demás filtros puestos (menos el de OKR); el valor se reparte entre los OKR de cada iniciativa
    const base = rows.filter(r => pf(r, true, false));
    const okr = new Map();
    base.forEach(r => (r.okrs.length ? r.okrs : ['']).forEach(o => { const z = okr.get(o) || { n: 0, v: 0 }; z.n++; z.v += r.valor / Math.max(1, r.okrs.length); okr.set(o, z); }));
    const lo = [...okr.entries()].sort((a, b) => (a[0] === '') - (b[0] === '') || b[1].v - a[1].v || a[0].localeCompare(b[0]));
    const maxO = Math.max(1, ...lo.map(([, z]) => z.v));
    const baseC = rows.filter(r => pf(r, false, true));
    const lc = ORDEN_CAT.map(k => ({ k, n: baseC.filter(r => r.cats.includes(k)).length, v: baseC.reduce((a, r) => a + r.porCat[k], 0) })).filter(z => z.n);
    const maxC = Math.max(1, ...lc.map(z => z.v));
    const fila = (cls, attr, on, chip, nombre, n, v, max, color) => `<button class="pf-lr ${cls} ${on ? 'on' : ''}" ${attr} aria-pressed="${on}">${chip}<span class="nm" title="${esc(nombre)}">${esc(nombre)}</span><span class="cnt">${n} inic.</span><span class="b"><i style="width:${v / max * 100}%;${color ? `background:${color}` : ''}"></i></span><span class="v">${v ? esc(m(v)) : '—'}</span></button>`;
    return `<div class="pf-lentes">
      <section class="t-card pf-lente"><h3>Por OKR <small>${limpio ? 'clic: abre el Portafolio con esas iniciativas' : 'clic para ver solo esas iniciativas'}</small></h3>
        ${lo.length ? lo.slice(0, 8).map(([o, z]) => fila('', `data-okr="${esc(o)}"`, !limpio && R.okr === o, `<span class="pf-okr ${o ? '' : 'sin'}">${o ? 'OKR' : '—'}</span>`, o || 'Sin OKR asignado', z.n, z.v, maxO)).join('') : '<div class="t-vacio">Ninguna iniciativa tiene OKR todavía (columna «OKRs» del portafolio).</div>'}
        ${lo.length > 8 ? `<div class="pf-mas">y ${lo.length - 8} OKR más: búscalos con el buscador</div>` : ''}</section>
      <section class="t-card pf-lente"><h3>Por tipo de valor <small>cómo se captura el beneficio</small></h3>
        ${lc.length ? lc.map(z => fila('cat', `data-cat="${z.k}"`, !limpio && R.cat === z.k, `<span class="pf-dot" style="background:var(--cat-${z.k})"></span>`, App.catLabel(z.k), z.n, z.v, maxC, `var(--cat-${z.k})`)).join('') : '<div class="t-vacio">Aún no hay tipos de valor: salen de los beneficios del caso o de la columna «Tipo de valor».</div>'}
        <div class="pf-mas">Una iniciativa puede capturar de varias formas: cuenta en cada una.</div></section></div>`;
  }

  // Fuera de fase (en pausa, cerrada o cancelada): sin alertas ni avisos de cronograma
  const inactiva = r => { const fa = window.Fases && Fases.de(r.x.estado); return fa && fa.fuera ? 1 : 0; };
  // Al final de la lista van solo las cerradas y canceladas; las que están en pausa se ven con las demás
  const alFinal = r => { const k = window.Fases ? Fases.clasificar(r.x.estado) : null; return k === 'cerrada' || k === 'cancelada' ? 1 : 0; };
  // Fase de cada fila para el filtro: 1, 2, 3, pausa, cerrada, cancelada o «sin»
  const faseK = r => { const k = window.Fases ? Fases.clasificar(r.x.estado) : null; return k == null ? 'sin' : String(k); };
  const FASE_ORD = ['1', '2', '3', 'pausa', 'cerrada', 'cancelada', 'sin'];
  const faseNom = k => (k === 'sin' ? 'Sin fase' : ((window.Fases && Fases.deId(/^\d$/.test(k) ? +k : k)) || {}).nombre || k);
  const faseCorto = k => (k === 'sin' ? 'Sin fase' : ((window.Fases && Fases.deId(/^\d$/.test(k) ? +k : k)) || {}).corto || k);
  const sinDatos = r => !inactiva(r) && !r.pl.acts.length && !r.x.caso;
  const dosAnios = r => (r.f && App.Avance ? App.Avance.dosAnios(r.f) : 0);
  const cubre = r => { const b = (r.f && r.f.beneficios) || [], t = b.findIndex(v => v > 0); if (t < 0) return 0; let u = t; b.forEach((v, i) => { if (v > 0) u = i; }); return u - t + 1; };
  // Valor a 5 o 10 años: si el caso solo tiene valor en menos años, se dice a cuántos aplica en vez de repetir la misma cifra
  const celdaHz = (r, n) => { const k = cubre(r), v = r.f && App.Avance ? App.Avance.enAnios(r.f, n) : 0;
    const nota = r.x.caso && k && k < n ? `<small class="pf-hz" title="El caso solo tiene valor en ${k} año${k === 1 ? '' : 's'}">aplica a ${k} año${k === 1 ? '' : 's'}</small>` : '';
    // Si la cifra sería la misma de la columna anterior (2 o 5 años), no se repite
    if (nota && k <= (n === 5 ? 2 : 5)) return `<td class="n">${nota.replace('pf-hz', 'pf-hz solo')}</td>`;
    return `<td class="n">${v ? `<span class="pf-v10" title="Beneficios de los primeros ${n} años del caso${r.x.caso && r.x.caso.origen === 'estimado' ? ' (estimado)' : ''}">${esc(m(v))}</span>` : '<span class="faint">—</span>'}${nota}</td>`; };
  // Captura frente al valor a dos años: lo registrado en la captura de valor del caso (en pesos) y cuánto está verificado
  // Valor captado a la fecha (aprox.), el mismo cálculo del Tablero: mes a mes, hasta el mes pasado, lo registrado a mano
  // o, si no hay registro, lo que dijo el caso (o el valor a crear/capturar) desde que la iniciativa escaló. Se actualiza solo cada mes.
  // Inicio del escalamiento: desde ese mes cuenta la captura de valor (lo guardado, o lo que el sitio deduce)
  const escala = r => { const d = r.x.desde || null; if (!d) return null; const c = r.x.caso, fijo = !!(r.p.escala_desde || (c && c.plan_captura && c.plan_captura.desde));
    return { d, fijo, activa: d < App.d.today().slice(0, 7) }; };
  const mesAno = d => `${App.d.MES3[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
  const capCache = new WeakMap();
  const captura = r => {
    if (capCache.has(r)) return capCache.get(r);
    const x = r.x, PV = App.periodoValor(), out = { cap: 0, ver: 0, g: App.grupoCeros(), desde: x.desde || null };
    if (x.captado) for (let y = PV.d; y <= PV.h; y++) App.CATS.forEach(c => { const v = x.captado(c.id, y) || 0; out.cap += v; out.g[App.grupoDe(c.id)] += v; out.ver += (x.capVer ? x.capVer(c.id, y) : 0) || 0; });
    capCache.set(r, out); return out;
  };
  const capPct = r => { const meta = dosAnios(r), k = captura(r); return meta > 0 && k.cap > 0 ? Math.round(k.cap / meta * 100) : null; };
  // «Laura Martínez» → «Laura M.»
  const nombreCorto = n => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[1][0].toUpperCase()}.` : p[0] || ''; };

  /* ---------- ordenar y agrupar ---------- */
  // Cada columna sabe por qué valor se ordena; lo vacío siempre queda al final
  const ORDEN = {
    nombre: { t: 'nombre', v: r => App.projectName(r.p).toLowerCase(), dir: 1 },
    okr: { t: 'OKR', v: r => (r.okrs[0] || '').toLowerCase() || null, dir: 1 },
    tipo: { t: 'tipo de valor', v: r => (r.cats[0] ? App.catLabel(r.cats[0]).toLowerCase() : null), dir: 1 },
    ice: { t: 'ICE', v: r => r.x.ice, dir: -1 },
    avance: { t: 'avance', v: r => (App.escalada(r.p) ? 100 : r.pl.acts.length ? r.pl.avance : null), dir: -1 },
    fin: { t: 'fecha de fin', v: r => r.pl.fin || null, dir: 1 },
    valor: { t: 'valor a dos años', v: r => dosAnios(r) || r.valor || null, dir: -1 },
    escala: { t: 'inicio del escalamiento', v: r => (escala(r) || {}).d || null, dir: 1 },
    captura: { t: 'valor captado a la fecha', v: r => { const p = capPct(r); return p != null ? p : captura(r).cap ? 0.001 : null; }, dir: -1 },
    valor5: { t: 'valor a 5 años', v: r => (r.f && App.Avance ? App.Avance.enAnios(r.f, 5) : 0) || null, dir: -1 },
    valor10: { t: 'valor a 10 años', v: r => (r.f && App.Avance ? App.Avance.enAnios(r.f, 10) : 0) || r.valor || null, dir: -1 },
    riesgos: { t: 'riesgo más alto', v: r => rkDe(r.p).max || (rkDe(r.p).n ? 0.5 : null), dir: -1 },
    alertas: { t: 'alertas', v: r => (r.al.length ? r.al[0].sev * 100 + r.al.length : sinDatos(r) ? 0.5 : inactiva(r) ? null : 0), dir: -1 },
  };
  function ordenar(l) {
    const o = ORDEN[R.orden] || ORDEN.ice, dir = R.dir === 1 ? 1 : -1;
    const cmp = (a, b) => { const x = o.v(a), y = o.v(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir; };
    // Las cerradas y canceladas siempre van al final
    return l.slice().sort((a, b) => alFinal(a) - alFinal(b) || cmp(a, b) || App.projectName(a.p).localeCompare(App.projectName(b.p)));
  }
  const GRUPOS = {
    fase: { t: 'por fase', de: r => { const k = window.Fases ? Fases.clasificar(r.x.estado) : null; const fa = k != null && Fases.deId(k); return fa ? { k: String(k), t: fa.nombre, o: FASE_ORD.indexOf(String(k)) } : { k: 'sin', t: r.x.estado || 'Sin fase', o: 99 }; } },
    okr: { t: 'por OKR', de: r => (r.okrs[0] ? { k: r.okrs[0], t: r.okrs[0], o: 0 } : { k: '', t: 'Sin OKR asignado', o: 1 }) },
    tipo: { t: 'por tipo de valor', de: r => (r.cats[0] ? { k: r.cats[0], t: App.catLabel(r.cats[0]), o: ORDEN_CAT.indexOf(r.cats[0]) } : { k: '', t: 'Sin tipo de valor', o: 99 }) },
  };
  // Columnas de lista que alguien usa (Gerencia, Vicepresidencia, Palanca…): también sirven para agrupar
  const colsGrupo = () => App.S.columns.filter(c => (c.type === 'select' || c.type === 'multi') && c !== App.estadoCol() && !['tipo_valor', 'ice_os', 'revision_dgv'].includes(c.id) && !App.colVacia(c));
  const grupoDe = k => { if (GRUPOS[k]) return GRUPOS[k]; const c = k && k.startsWith('col:') ? App.S.columns.find(x => 'col:' + x.id === k) : null;
    return c ? { t: 'por ' + c.name.toLowerCase(), de: r => { let v = (r.p.props || {})[c.id]; if (Array.isArray(v)) v = v[0]; return v ? { k: String(v), t: String(v), o: 0 } : { k: '', t: 'Sin ' + c.name.toLowerCase(), o: 1 }; } } : null; };
  function cuerpo(vis) {
    const l = ordenar(vis), g = grupoDe(R.grupo);
    if (!g) return l.map(filaHTML).join('');
    const mapa = new Map();
    l.forEach(r => { const z = g.de(r); if (!mapa.has(z.k)) mapa.set(z.k, { z, rows: [] }); mapa.get(z.k).rows.push(r); });
    return [...mapa.values()].sort((a, b) => a.z.o - b.z.o || a.z.t.localeCompare(b.z.t)).map(({ z, rows }) => {
      const id = R.grupo + ':' + z.k, cerrado = !!(R.cerr || {})[id], v = rows.reduce((a, r) => a + (dosAnios(r) || 0), 0), al = rows.filter(r => r.al.length).length;
      return `<tr class="pf-grp" data-grp="${esc(id)}" role="button" aria-expanded="${!cerrado}"><td colspan="${colsVis().length + 1}"><b>${cerrado ? '▸' : '▾'} ${R.grupo === 'fase' && App.estadoCol() ? `<span class="pill cl-${App.optColor(App.estadoCol(), rows[0].x.estado) || 'gris'}">${esc(z.t)}</span>` : esc(z.t)}</b><small>${rows.length} ${rows.length === 1 ? 'iniciativa' : 'iniciativas'}${v ? `, ${esc(m(v))} a dos años` : ''}${al ? `, <span class="r">${al} con alertas</span>` : ''}</small></td></tr>${cerrado ? '' : rows.map(filaHTML).join('')}`;
    }).join('');
  }

  /* ---------- tabla ---------- */
  function mini(r) {
    const pl = r.pl;
    if (App.escalada(r.p)) return `<span class="pf-oper" title="Implementada en el negocio: el cronograma queda como registro y se sigue por la captura de valor">En operación${(() => { const d0 = r.p.escala_desde || (pl.fin && pl.fin <= App.d.today() ? pl.fin : ''), d = /^\d{4}$/.test(d0) ? d0 + '-07' : d0; return d ? `<small>desde ${esc(App.d.MES3[+d.slice(5, 7) - 1])} ${d.slice(2, 4)}</small>` : ''; })()}</span>`;
    if (!pl.ini) return `<span class="faint" title="${esc(App.sinPlan(r.p).largo)}">${inactiva(r) ? '—' : 'Sin cronograma'}</span>`;
    const y0 = +App.d.today().slice(0, 4), a = `${y0}-01-01`, b = `${y0 + 1}-12-31`, tot = App.d.diff(a, b);
    const pos = iso => Math.max(0, Math.min(1, App.d.diff(a, iso < a ? a : iso > b ? b : iso) / tot));
    const x0 = pos(pl.ini) * 100, x1 = pos(pl.fin) * 100, hoy = pos(App.d.today()) * 100;
    const tarde = pl.atrasadas > 0;
    return `<span class="pf-gantt ${tarde ? 'tarde' : ''}" title="${esc(App.d.fmt(pl.ini))} – ${esc(App.d.fmt(pl.fin))}"><i style="left:${x0}%;width:${Math.max(1.5, x1 - x0)}%"><b style="width:${pl.avance}%"></b></i><u style="left:${hoy}%"></u><em style="left:50%"></em></span><span class="pf-fin ${tarde ? 'tarde' : ''}">${esc(App.d.MES3[+pl.fin.slice(5, 7) - 1])} ${pl.fin.slice(2, 4)}</span>`;
  }
  const diasSinCambio = p => { const c = App.caseOf(p.id), u = [p.updated_at || p.created_at || '', c ? c.updated_at || '' : '', ...App.actsOf(p.id).map(x => x.updated_at || '')].sort().pop(); return u ? Math.round((Date.now() - new Date(u)) / 864e5) : 0; };
  function filaHTML(r) {
    const ec = App.estadoCol(), est = r.x.estado, ice = r.x.ice;
    const okr = r.okrs.length ? `<span class="pf-okrs" title="${esc(r.okrs.join('\n'))}"><span class="t">${esc(r.okrs[0])}</span>${r.okrs.length > 1 ? `<em>+${r.okrs.length - 1}</em>` : ''}</span>` : '<span class="faint">—</span>';
    // Las columnas que son datos se editan aquí mismo; las calculadas solo se muestran
    const edA = id => { const c = id === 'estado' ? App.estadoCol() : App.S.columns.find(x => x.id === id); return c && App.canEdit() ? ` class="pf-ed" data-pedit="${r.p.id}" data-col="${c.id}" title="Doble clic para editar"` : ''; };
    const todos = esc(r.cats.map(App.catLabel).join(', '));
    const tipos = r.cats.length ? `<span class="pf-tv" style="--c:var(--cat-${r.cats[0]})" title="${todos}">${esc(App.catLabel(r.cats[0]))}</span>${r.cats.length > 1 ? `<span class="pf-mas2" title="${todos}">+${r.cats.length - 1}</span>` : ''}` : '<span class="faint">—</span>';
    const av = App.escalada(r.p) ? '<span class="pf-impl" title="Fase 3: implementada en el negocio">✓ Implementado</span>' : r.pl.acts.length ? `<span class="pf-av"><span class="t"><i style="width:${r.pl.avance}%"></i>${r.esp != null ? `<u style="left:${r.esp}%" title="Esperado a hoy: ${r.esp} %"></u>` : ''}</span><b>${r.pl.avance} %</b></span>` : '<span class="faint">—</span>';
    const v2 = dosAnios(r);
    const c0 = r.x.caso, estimable = App.canEdit() && (!c0 || c0.origen === 'estimado' || c0.origen === 'ice');
    const lapiz = estimable ? `<button class="pf-est-ed" data-est-ed="${r.p.id}" title="${c0 && c0.origen === 'estimado' ? 'Cambiar el valor estimado' : 'Dar un valor estimado (a 2, 5 o 10 años): se arma un caso de negocio general'}">✎</button>` : '';
    const caso = (r.x.caso ? `<span class="pf-caso" title="Valor a dos años: beneficios de los dos primeros años del caso${r.valor ? `, total del caso ${esc(m(r.valor))}` : ''}${r.f && r.f.vpn != null && r.f.totalInversion ? `, VPN ${esc(m(r.f.vpn))}` : ''}"><b>${v2 ? esc(m(v2)) : r.valor ? esc(m(r.valor)) : '—'}</b>${r.x.caso.origen === 'estimado' ? `<span class="pill pf-est cl-gris" title="${esc((() => { const e = App.Estimado.norm(r.p.estimado); return e ? `Estimado: ${m(e.anual)} al año desde ${e.desde}, ${e.duracion} año${e.duracion === 1 ? '' : 's'}${e.por ? ', por ' + e.por : ''}` : 'Caso estimado'; })())}">Estimado</span>` : r.x.caso.origen === 'ice' ? '<span class="pill pf-est cl-amarillo" title="Aún no hay caso de negocio: la cifra es el valor global del ICE (Income a dos años), armado como caso preliminar">Solo valor global</span>' : '<span class="pill pf-est cl-verde" title="Tiene caso de negocio hecho, con sus cifras año a año">Caso hecho</span>'} <span class="pf-go">↗</span></span>`
      : r.valor ? `<span class="pf-caso"><b>${esc(m(r.valor))}</b><span class="pill pf-est cl-amarillo" title="Sin caso de negocio: la cifra es el valor global del Income a dos años">Solo valor global</span></span>` : '<span class="faint">Sin caso</span>') + lapiz;
    const al = r.al[0];
    const C = {
      nombre: `<td class="pf-nm"><button class="pf-rev" data-rev="${r.p.id}" title="Revisar esta iniciativa: valor, captura y cronograma, sin salir del Portafolio">Revisar</button><a href="#/proyectos/${r.p.id}"><b>${esc(App.projectName(r.p))}</b></a>${App.tagIA(r.p)}${App.tagEjemplo(r.p)}${(() => { const dd = diasSinCambio(r.p); return dd > 30 && !inactiva(r) ? `<small class="pf-viejo" title="Última edición del avance, el caso o la captura">sin cambios hace ${dd} días</small>` : ''; })()}</td>`,
      fase: `<td class="pf-fase-c">${ec ? `<button class="pf-fase" data-fase-ed="${r.p.id}" ${App.canEdit() ? '' : 'disabled'} title="${esc(est || 'Sin fase')}${App.canEdit() ? ', doble clic para cambiarla' : ''}"><span class="pill cl-${App.optColor(ec, est) || 'gris'}">${esc(est ? est.replace(/\s*·.*$/, '') : 'Sin fase')}</span></button>` : ''}</td>`,
      habilitadores: `${['habilitadores'].map(k => { const c = App.S.columns.find(x => x.id === k); const v = (r.p.props || {})[k]; return `<td class="pf-per-c ${c && App.canEdit() ? 'pf-ed' : ''}" ${c && App.canEdit() ? `data-pedit="${r.p.id}" data-col="${c.id}" title="Doble clic para editar"` : ''}>${c && v && (!Array.isArray(v) || v.length) ? App.Tabla.renderValue(c, v) : '<span class="faint">—</span>'}</td>`; }).join('')}`,
      realizadores: `${['realizadores'].map(k => { const c = App.S.columns.find(x => x.id === k); const v = (r.p.props || {})[k]; return `<td class="pf-per-c ${c && App.canEdit() ? 'pf-ed' : ''}" ${c && App.canEdit() ? `data-pedit="${r.p.id}" data-col="${c.id}" title="Doble clic para editar"` : ''}>${c && v && (!Array.isArray(v) || v.length) ? App.Tabla.renderValue(c, v) : '<span class="faint">—</span>'}</td>`; }).join('')}`,
      okr: `<td${edA('okrs')}>${okr}</td>`, tipo: `<td${edA('tipo_valor')}><div class="pf-tvs">${tipos}${App.canEdit() && App.S.columns.some(c => c.id === 'tipo_valor') ? `<button class="pf-tv-ed" data-tv-ed="${r.p.id}" title="Elegir el tipo de valor de esta iniciativa">✎</button>` : ''}</div></td>`,
      ice: `<td class="n ${App.canEdit() ? 'pf-ed' : ''}" ${App.canEdit() ? `data-ice-ed="${r.p.id}" title="Doble clic para editar el ICE (Income, confianza, esfuerzo)"` : ''}>${ice == null ? '<span class="faint">—</span>' : `<b>${esc(App.num(ice, 1))}</b>`}</td>`,
      avance: `<td class="pf-calc" title="Se calcula del cronograma">${av}</td>`,
      fin: `<td class="pf-calc" title="Se calcula del cronograma"><span class="pf-crono">${mini(r)}</span></td>`,
      valor: `<td class="pf-calc" title="Se calcula del caso de negocio (o del Income si no hay caso)">${caso}</td>`,
      escala: (() => { const e = escala(r), ed = App.esAdmin() ? ` data-esc-ed="${r.p.id}"` : '';
        if (!e) return `<td class="pf-calc" title="Se marca al pasar la iniciativa a Fase 3 (escalamiento): desde ese mes empieza a contar la captura de valor"><span class="faint">—</span></td>`;
        const soloA = /^\d{4}$/.test(r.p.escala_desde || '');
        return `<td class="pf-calc ${ed ? 'pf-ed' : ''}"${ed} title="${soloA ? 'Solo se sabe el año: la captura se cuenta desde julio (mitad del año). ' : e.fijo ? '' : 'Fecha deducida: confírmela. '}Desde este mes cuenta la captura de valor${ed ? '. Doble clic para cambiarla' : ''}"><span class="pf-esc"><b>${esc(soloA ? r.p.escala_desde : mesAno(e.d))}</b>${soloA ? '<small>solo el año</small>' : ''}${r.p.captura_hasta ? `<small>hasta ${esc(/^\d{4}$/.test(r.p.captura_hasta) ? r.p.captura_hasta : mesAno(r.p.captura_hasta))}</small>` : e.activa ? '<small class="ok">captura activa</small>' : '<small>suma al cerrar el mes</small>'}${e.fijo ? '' : '<small class="pc">por confirmar</small>'}</span></td>`; })(),
      captura: (() => { const k = captura(r), meta = dosAnios(r), pc = capPct(r);
        const mesD = k.desde ? `${App.d.MES3[+k.desde.slice(5, 7) - 1]} ${k.desde.slice(0, 4)}` : '';
        const tip = `Captado a la fecha, aprox.: ${m(k.cap)}${App.GRUPO_IDS.filter(g => k.g[g]).map(g => `\n${App.grupoLabel(g)} ${m(k.g[g])}`).join('')}${mesD ? `\nCuenta desde ${mesD} (escalamiento), mes a mes hasta el mes pasado` : ''}${k.ver ? `\nVerificado ${m(k.ver)}` : ''}${meta ? `\nValor a dos años ${m(meta)}` : ''}\nLo registrado a mano en la captura, o si no, lo que proyecta su caso.`;
        if (!k.cap) return `<td class="pf-calc" title="${k.desde ? 'Escaló este mes: empieza a sumar el mes entrante' : 'Empieza a sumar cuando la iniciativa pasa a Fase 3 (escalamiento) o registra captura'}"><span class="faint">${k.desde ? '$0' : '—'}</span></td>`;
        return `<td class="pf-calc" title="${esc(tip)}"><a class="pf-cap" href="#/proyectos/${r.p.id}/valor/captura">${pc != null ? `<span class="t"><i style="width:${Math.min(100, pc)}%"></i>${k.ver && meta ? `<u style="width:${Math.min(100, Math.round(k.ver / meta * 100))}%"></u>` : ''}</span>` : ''}<span class="v"><b>${esc(m(k.cap))}</b>${pc != null ? `<small>${pc} %</small>` : ''}</span></a></td>`; })(),
      valor5: celdaHz(r, 5),
      valor10: celdaHz(r, 10),
      riesgos: (() => { const k = rkDe(r.p); if (!k.n) return `<td class="pf-calc" title="Doble clic: revisar">${App.puedeRegistrar() ? '<span class="faint">Sin riesgos</span>' : '<span class="faint">—</span>'}</td>`;
        const nv = k.max ? App.Riesgos.nivelDe(k.max) : null;
        return `<td class="pf-calc" title="${esc(k.top.map(x => '• ' + (x.titulo || 'Riesgo') + (App.Riesgos.actual(x) ? ' (' + App.Riesgos.nivelDe(App.Riesgos.actual(x))[1] + ')' : '')).join('\n'))}\nDoble clic: revisar">${nv ? `<span class="rk-niv ${nv[0]}">${nv[1]}</span>` : '<span class="faint">sin evaluar</span>'} <span class="faint">${k.n} ${k.n === 1 ? 'activo' : 'activos'}</span></td>`; })(),
      alertas: `<td class="pf-calc">${al ? `<span class="pf-al ${al.sev >= 3 ? 'crit' : 'warn'}" title="${esc(r.al.map(o => '• ' + o.txt).join('\n'))}">${al.sev >= 3 ? '●' : '▲'} ${esc(cortoAlerta(al.txt))}${r.al.length > 1 ? ` <em>+${r.al.length - 1}</em>` : ''}</span>` : (() => { const av = App.Avance && App.Avance.de(r.p); return av && av.listo ? `<span class="pf-listo" title="Cumple los criterios: confirme el cambio de fase en su ficha">Lista para ${esc(av.sig.corto)}</span>` : inactiva(r) ? '<span class="faint">—</span>' : sinDatos(r) ? '<span class="pf-sd" title="No tiene cronograma ni caso de negocio: no hay con qué medir si va bien">Sin datos</span>' : `<span class="pf-ok" title="Sin alertas en lo que tiene cargado">✓ Al día</span>${!r.x.caso ? '<small class="pf-falta">falta el caso</small>' : !r.pl.acts.length ? '<small class="pf-falta">falta el cronograma</small>' : ''}`; })()}</td>`,
      sponsor: (() => { const s = r.p.sponsor || {}, cs = r.x.caso && r.x.caso.sponsor, ed = App.canEdit() ? ` class="pf-ed" data-sp-ed="${r.p.id}" title="Doble clic para escribir el sponsor (nombre y cargo)"` : '';
        return `<td${ed}>${s.nombre ? `<span class="pf-sp"><b>${esc(s.nombre)}</b>${s.cargo ? `<small>${esc(s.cargo)}</small>` : ''}</span>` : cs ? `<span class="pf-sp"><b>${esc(cs)}</b><small>según el caso de negocio</small></span>` : '<span class="faint">—</span>'}</td>`; })(),
      novedad: (() => { const N = App.Novedades, n = N ? N.ultimaPersona(r.p.id) || N.ultima(r.p.id) : null, ed = App.puedeRegistrar() ? ` data-nv-ed-pf="${r.p.id}"` : '';
        if (!n) return `<td class="pf-nv-c ${ed ? 'pf-ed' : ''}"${ed} title="${ed ? 'Doble clic para escribir la novedad' : ''}"><span class="faint">—</span></td>`;
        const act = n.activity_id && N.actNombre(n.activity_id);
        return `<td class="pf-nv-c ${ed ? 'pf-ed' : ''}"${ed} title="${esc(n.texto)}${ed ? '\n\nDoble clic para escribir una nueva' : ''}"><span class="pf-nv ${n.tipo === 'auto' ? 'auto' : ''}"><span class="t">${N.tipoHTML(n)} ${esc(n.texto)}</span><small>${esc(N.fechaTxt(n.fecha))}${n.tipo === 'auto' ? ', automática' : n.autor ? ', ' + esc(n.autor) : ''}${act ? ' · ' + esc(act) : ''}</small></span></td>`; })(),
    };
    return `<tr data-pid="${r.p.id}\" class="${inactiva(r) ? 'pf-inact' : ''}">${colsVis().map(k => C[k] != null ? C[k] : celdaProp(k, r)).join('')}</tr>`;
  }
  const corto = e => { const f = window.Fases && Fases.de(e); if (f) return f.corto; const mm = /^(L\d)\b/i.exec(e); return mm ? mm[1].toUpperCase() : e; };
  const cortoAlerta = t => t.replace(/ en el cronograma$/, '').replace(/^(\d+) actividad(?:es)? atrasadas?$/, (_, n) => n + (n === '1' ? ' atrasada' : ' atrasadas')).replace(/^1 compromiso de comité vencido$/, 'Compromiso vencido').replace(/^Captura (rezagada|por debajo): (\d+)%.*/, 'Captura al $2 %').replace(/^Termina (\d+) días? hábil(es)? después de la fecha meta$/, 'Meta +$1 días').replace(/ de comité vencidos?$/, ' vencido').replace(/^(\d+) actividad(es)? de la ruta crítica en riesgo$/, 'Ruta crítica en riesgo');
  const COLS_PER = ['habilitadores', 'realizadores'];
  // Columnas del Resumen. Las «p:<id>» son columnas del portafolio (atributos de la iniciativa): se editan en la celda.
  const BASE = [['nombre', 'Iniciativa'], ['fase', 'Fase'], ['habilitadores', 'Habilitadores'], ['realizadores', 'Realizadores'], ['sponsor', 'Sponsor'], ['okr', 'OKR'], ['tipo', 'Tipo de valor'], ['ice', 'ICE'], ['avance', 'Avance'], ['fin', 'Cronograma'], ['valor', 'Valor a 2 años'], ['valor5', 'Valor a 5 años'], ['valor10', 'Valor a 10 años'], ['escala', 'Inicio escalamiento'], ['captura', 'Captado a la fecha'], ['alertas', 'Alertas'], ['riesgos', 'Riesgos'], ['novedad', 'Última novedad']];
  const POR_DEFECTO = BASE.map(b => b[0]);
  const colsVis = () => { const v = App.S.vistaPf && Array.isArray(App.S.vistaPf.cols) ? App.S.vistaPf.cols : POR_DEFECTO;
    // Una columna nueva del sitio entra sola después de su vecina, salvo que la vista guardada ya la conociera
    const conoc = App.S.vistaPf && Array.isArray(App.S.vistaPf.conocidas) ? App.S.vistaPf.conocidas : ['nombre', 'fase', 'habilitadores', 'realizadores', 'okr', 'tipo', 'ice', 'avance', 'fin', 'valor', 'alertas'];
    let v2 = v.slice(); BASE.forEach((b, i) => { if (!conoc.includes(b[0]) && !v2.includes(b[0])) { const ant = BASE[i - 1] && v2.indexOf(BASE[i - 1][0]); v2.splice(ant >= 0 ? ant + 1 : v2.length, 0, b[0]); } });
    const ok = v2.filter(k => BASE.some(b => b[0] === k) || (k.startsWith('p:') && App.S.columns.some(c => c.id === k.slice(2))));
    return ok.includes('nombre') ? ok : ['nombre'].concat(ok); };
  const nombreCol = k => { const b = BASE.find(x => x[0] === k); if (b) return b[1]; const c = App.S.columns.find(x => 'p:' + x.id === k); return c ? c.name : k; };
  function celdaProp(k, r) {
    const c = App.S.columns.find(x => 'p:' + x.id === k); if (!c) return '<td></td>';
    const v = (r.p.props || {})[c.id], vacio = v == null || v === '' || (Array.isArray(v) && !v.length);
    return `<td class="pf-prop ${App.canEdit() ? 'ed' : ''}" data-pedit="${r.p.id}" data-col="${c.id}" title="${App.canEdit() ? 'Doble clic para editar' : ''}">${vacio ? '<span class="faint">—</span>' : App.Tabla.renderValue(c, v)}</td>`;
  }
  const guardarVista = cols => { const conocidas = BASE.map(b => b[0]); App.S.vistaPf = { cols, conocidas }; App.api('PUT', '/api/config/vista-portafolio', { cols, conocidas }).then(v => { App.S.vistaPf = v; }).catch(e => App.toast(e.message || 'No se pudo guardar', true)); };
  function panelColumnas(anchor, main) {
    const vis = colsVis(), props = App.S.columns.filter(c => c.type !== 'title' && !COLS_PER.includes(c.id) && c !== App.estadoCol());
    const fila = (k, t, fija) => `<label class="pc-f"><input type="checkbox" data-pc="${esc(k)}" ${vis.includes(k) ? 'checked' : ''} ${fija ? 'disabled' : ''}><span>${esc(t)}</span>${vis.includes(k) && !fija ? `<span class="pc-ord"><button data-pc-m="${esc(k)}:-1" title="Mover a la izquierda">‹</button><button data-pc-m="${esc(k)}:1" title="Mover a la derecha">›</button></span>` : ''}</label>`;
    const p = App.openPop(anchor, `<div class="lbl">Columnas del Resumen</div><div class="pc-l">${BASE.map(([k, t]) => fila(k, t, k === 'nombre')).join('')}</div>
      <div class="lbl">Atributos de la iniciativa</div><div class="pc-l">${props.map(c => fila('p:' + c.id, c.name)).join('') || '<div class="hint">No hay más columnas.</div>'}</div>
      ${App.canEdit() ? '<div class="pc-pie"><button class="t-lnk" data-pc-nueva>+ Agregar una columna</button><span class="faint">Se ve igual para todos</span></div>' : ''}
      ${Object.keys(ANCHOS()).length ? '<div class="pc-pie"><button class="t-lnk" data-pc-anchos>Volver al ancho automático de las columnas</button></div>' : ''}`, { width: 300, nofocus: true });
    const aplicar = cols => { guardarVista(cols); render(main); panelColumnas($('[data-pf=cols]', main) || anchor, main); };
    p.onchange = e => { const k = e.target.dataset.pc; if (!k || !App.canEdit()) return; const v = colsVis().filter(x => x !== k); aplicar(e.target.checked ? v.concat(k) : v); };
    p.onclick = e => {
      const mv = e.target.closest('[data-pc-m]'); if (mv && App.canEdit()) { e.preventDefault(); const [k, d] = [mv.dataset.pcM.slice(0, mv.dataset.pcM.lastIndexOf(':')), +mv.dataset.pcM.split(':').pop()]; const v = colsVis().slice(), i = v.indexOf(k), j = i + d; if (j < 1 || j >= v.length) return; v.splice(i, 1); v.splice(j, 0, k); return aplicar(v); }
      if (e.target.closest('[data-pc-anchos]')) { App.store.set('pf.anchos', {}); App.closePop(true); return render(main); }
      if (e.target.closest('[data-pc-nueva]')) { App.closePop(true); const antes = App.S.columns.map(c => c.id); App.Tabla.openAddColumn(anchor);
        const espera = setInterval(() => { const nueva = App.S.columns.find(c => !antes.includes(c.id)); if (nueva) { clearInterval(espera); guardarVista(colsVis().concat('p:' + nueva.id)); render(main); } }, 300); setTimeout(() => clearInterval(espera), 60000); }
    };
  }
  // Filtro de fases: una casilla por fase, con cuántas iniciativas tiene; todas marcadas = sin filtro
  function panelFases(anchor, main) {
    const todas = filas().rows.filter(r => !App.esEjemplo(r.p) && App.enAlcance(r.p));
    const n = k => todas.filter(r => faseK(r) === k).length, ks = FASE_ORD.filter(k => n(k) || R.fx.includes(k));
    // Se marcan las fases que se ven; todas marcadas = sin filtro
    return App.fddLista(anchor, { titulo: 'Fases que se ven', multi: true, ancho: 300, ops: ks.map(k => ({ v: k, t: faseNom(k), n: n(k), sep: k === 'pausa' })),
      sel: ks.filter(k => !R.fx.includes(k)), atajos: [{ t: 'Ver todas', v: ks }, { t: 'Solo F1, F2 y F3', v: ks.filter(k => /^[123]$/.test(k)) }],
      pie: 'Las cerradas y canceladas van al final de la lista.',
      onPick: l => { R.fx = FASE_ORD.filter(k => !l.includes(k)); guardar(); render(main); } });
  }
  // Desde el Tablero: abrir el Portafolio con una fase
  function filtrarFase(k) { R.fx = FASE_ORD.filter(x => x !== String(k)); guardar(); App.go('#/proyectos'); }
  function responsables(p) {
    const v = p.props || {}; const n = [].concat(v.habilitadores || [], v.realizadores || []).filter(Boolean);
    return n.slice(0, 2);
  }

  const OPC_GRUPO = () => [['fase', 'por fase'], ...colsGrupo().map(c => ['col:' + c.id, 'por ' + c.name.toLowerCase()]), ['okr', 'por OKR'], ['tipo', 'por tipo de valor'], ['', 'sin agrupar']];
  const mostrarTxt = fuera => { const l = [R.alertas && 'con alertas', R.ia && 'de IA', App.dgvHay() && !App.soloDgv() && 'con archivadas'].filter(Boolean); return l.length ? l.join(', ') : App.dgvHay() && fuera ? 'Activas' : 'Todas'; };
  // Filtros de la barra: todos se despliegan hacia abajo, con el mismo formato
  function abrirFiltro(b, main, rows, fuera) {
    const k = b.dataset.fdd, re = () => render(main);
    if (k === 'fase') return panelFases(b, main);
    if (k === 'okr') {
      const okrs = [...new Set(rows.flatMap(r => r.okrs))].sort((a, c) => a.localeCompare(c));
      return App.fddLista(b, { titulo: 'OKR', ops: [{ v: '', t: 'Todos los OKR', n: rows.length }, ...okrs.map(o => ({ v: o, t: o, n: rows.filter(r => r.okrs.includes(o)).length })), { v: '__sin', t: 'Sin OKR asignado', n: rows.filter(r => !r.okrs.length).length, sep: true }], sel: R.okr == null ? '' : R.okr === '' ? '__sin' : R.okr, ancho: 320,
        onPick: v => { R.okr = v === '' ? null : v === '__sin' ? '' : v; guardar(); re(); } });
    }
    if (k === 'cat') return App.fddLista(b, { titulo: 'Tipo de valor', ops: [{ v: '', t: 'Todos', n: rows.length }, ...ORDEN_CAT.filter(c => rows.some(r => r.cats.includes(c))).map(c => ({ v: c, t: App.catLabel(c), n: rows.filter(r => r.cats.includes(c)).length }))], sel: R.cat || '',
      pie: `<button class="t-lnk" data-guia-valor>¿Qué tipo de valor es?</button>${App.canEdit() && App.S.columns.some(c => c.id === 'tipo_valor') ? '<button class="t-lnk" data-tv-revisar>Revisar tipos de valor</button>' : ''}`,
      onPick: v => { R.cat = v; guardar(); re(); } });
    if (k === 'mostrar') {
      const ops = [{ v: 'alertas', t: 'Solo con alertas', sub: 'Atrasos, riesgos críticos o compromisos vencidos', n: rows.filter(r => r.al.length).length }, { v: 'ia', t: 'Solo de IA', n: rows.filter(r => App.esIA(r.p)).length }];
      if (App.dgvHay()) ops.push({ v: 'arch', t: 'Incluir las archivadas', sub: 'Las que están fuera del foco DGV', n: fuera, sep: true });
      return App.fddLista(b, { titulo: 'Mostrar', multi: true, ops, sel: [R.alertas && 'alertas', R.ia && 'ia', App.dgvHay() && !App.soloDgv() && 'arch'].filter(Boolean),
        onPick: l => { R.alertas = l.includes('alertas'); R.ia = l.includes('ia'); if (App.dgvHay() && l.includes('arch') === App.soloDgv()) App.store.set('alcance.dgv', l.includes('arch') ? 'todas' : 'si'); guardar(); re(); } });
    }
    if (k === 'grupo') return App.fddLista(b, { titulo: 'Agrupar', ops: OPC_GRUPO().map(([v, t]) => ({ v, t: t[0].toUpperCase() + t.slice(1) })), sel: R.grupo || '', onPick: v => { R.grupo = v; guardar(); re(); } });
    if (k === 'orden') {
      const oAct = ORDEN[R.orden] ? R.orden : 'ice';
      return App.fddLista(b, { titulo: 'Ordenar por', ops: Object.entries(ORDEN).map(([v, o]) => ({ v, t: o.t[0].toUpperCase() + o.t.slice(1) })), sel: oAct, ancho: 280, buscar: false,
        pie: `<span>Sentido</span><button class="t-lnk${R.dir === 1 ? '' : ' on'}" data-dir="-1">De mayor a menor ↓</button><button class="t-lnk${R.dir === 1 ? ' on' : ''}" data-dir="1">De menor a mayor ↑</button>`,
        onPie: e => { const d = e.target.closest('[data-dir]'); if (!d) return false; R.dir = +d.dataset.dir; guardar(); App.closePop(true); re(); },
        onPick: v => { R.orden = v; R.dir = ORDEN[v].dir; guardar(); re(); } });
    }
    if (k === 'vista') return App.fddLista(b, { titulo: 'Vista', multi: true, ops: [{ v: 'graf', t: 'Minigráficas arriba', sub: 'Por OKR y por tipo de valor, de lo filtrado' }], sel: R.graf ? ['graf'] : [],
      pie: '<button class="t-lnk" data-cols>Elegir y ordenar columnas…</button>',
      onPie: e => { if (!e.target.closest('[data-cols]')) return false; App.closePop(true); setTimeout(() => panelColumnas($('[data-fdd=vista]', main) || b, main), 0); },
      onPick: l => { R.graf = l.includes('graf'); guardar(); re(); } });
  }

  function render(main) {
    const { d, rows: conEj } = filas();
    const todas = conEj.filter(r => !App.esEjemplo(r.p)), ejs = conEj.filter(r => App.esEjemplo(r.p));
    // Iniciativas activas: las que tienen «¿Revisión DGV?» en SI. Las demás se ocultan mientras el filtro esté puesto.
    const rows = todas.filter(r => App.enAlcance(r.p)), fuera = todas.length - rows.length;
    const vis = ordenar(rows.filter(r => pasaFiltros(r)));
    ULT.orden = vis.map(r => r.p.id).concat(ejs.map(r => r.p.id)); ULT.filas = new Map(conEj.map(r => [r.p.id, r]));
    const oAct = ORDEN[R.orden] ? R.orden : 'ice';
    const th = (k, lbl, sm, cls) => `<th class="pf-ord ${cls || ''} ${oAct === k ? 'on' : ''}" data-ord="${k}" title="Clic para ordenar por ${ORDEN[k].t}" aria-sort="${oAct === k ? (R.dir === 1 ? 'ascending' : 'descending') : 'none'}">${lbl}<i>${oAct === k ? (R.dir === 1 ? '▴' : '▾') : ''}</i>${sm ? `<small>${sm}</small>` : ''}</th>`;
    const ec = App.estadoCol();
    const nAl = rows.filter(r => r.al.length).length, total = rows.reduce((a, r) => a + r.valor, 0);
    const chips = [
      R.okr != null ? `<button class="pf-chip" data-quitar="okr">OKR, ${esc(R.okr || 'Sin OKR asignado')} ✕</button>` : '',
      R.cat ? `<button class="pf-chip" data-quitar="cat">${esc(App.catLabel(R.cat))} ✕</button>` : '',
      R.alertas ? '<button class="pf-chip" data-quitar="alertas">Solo con alertas ✕</button>' : '',
      R.ia ? '<button class="pf-chip" data-quitar="ia">Solo de IA ✕</button>' : '',
      R.fx.length ? `<button class="pf-chip" data-quitar="fx" title="Quitar el filtro: ver todas las fases">Fases: ${esc(FASE_ORD.filter(k => !R.fx.includes(k) && rows.some(r => faseK(r) === k)).map(faseCorto).join(', ') || 'ninguna')} ✕</button>` : '',
    ].join('');
    const actPf = R.modo === 'mapa' ? 'mapa' : R.modo === 'riesgos' ? 'riesgos' : R.modo === 'cargar' ? 'cargar' : 'resumen';
    main.innerHTML = `${App.pfHead(actPf, `${App.zoomCtl()}${App.canEdit() ? '<a class="btn ghost sm" href="#/papelera" title="Lo eliminado en los últimos 30 días">Papelera</a>' : ''}<button class="btn ghost sm" data-pf="pdf" title="La tabla tal como se ve, en PDF">PDF</button><button class="btn ghost sm" data-pf="csv">Exportar a Excel</button>${App.canEdit() ? '<button class="btn primary sm" data-pf="nuevo">+ Nueva iniciativa</button>' : ''}`)}
      <div class="kl pf-kl"><span><b>${rows.length}</b>iniciativas</span><span title="Iniciativas en Fase 1, Fase 2 y Fase 3">${[1, 2, 3].map(k => `<b>${rows.filter(r => window.Fases && Fases.clasificar(r.x.estado) === k).length}</b>F${k}`).join(', ')}</span><span><b class="${nAl ? 'r' : ''}">${nAl}</b>con alertas</span><span title="Iniciativas de inteligencia artificial"><b>${rows.filter(r => App.esIA(r.p)).length}</b>de IA</span><span><b>${rows.filter(sinDatos).length}</b>sin datos</span><span><b>${esc(m(total))}</b>valor proyectado, ${rows.filter(r => r.valor > 0).length} de ${rows.length} con cifras</span><span title="Suma de lo captado a la fecha por cada iniciativa (aprox.): es la misma cifra del Tablero"><b>${esc(m(rows.reduce((a, r) => a + captura(r).cap, 0)))}</b>captado a la fecha, aprox.</span></div>
      <div class="pf-bar pf-bar-f"><label class="search"><span>⌕</span><input id="pfq" type="search" placeholder="Buscar por nombre, persona, fase, OKR o cualquier dato…" aria-label="Buscar en el portafolio" value="${esc(R.q)}"></label>
        ${ec ? App.fdd('fase', 'Fase', R.fx.length ? FASE_ORD.filter(k => !R.fx.includes(k) && rows.some(r => faseK(r) === k)).map(faseCorto).join(', ') || 'ninguna' : 'Todas', { on: R.fx.length, title: 'Elegir qué fases ver' })
          + App.fdd('okr', 'OKR', R.okr == null ? 'Todos' : R.okr || 'Sin OKR asignado', { on: R.okr != null })
          + App.fdd('cat', 'Tipo de valor', R.cat ? App.catLabel(R.cat) : 'Todos', { on: !!R.cat }) : ''}
        ${App.fdd('mostrar', 'Mostrar', mostrarTxt(fuera), { on: R.alertas || R.ia || (App.dgvHay() && !App.soloDgv()), title: 'Solo con alertas, solo de IA o incluir las archivadas' })}
        <span class="sp"></span>
        ${App.fdd('grupo', 'Agrupar', (OPC_GRUPO().find(([k]) => k === (R.grupo || '')) || [, 'sin agrupar'])[1])}
        ${App.fdd('orden', 'Ordenar', ORDEN[oAct].t + (R.dir === 1 ? ' ↑' : ' ↓'))}
        ${App.fdd('vista', 'Vista', null, { title: 'Columnas y minigráficas' })}
      </div>
      ${chips ? `<div class="pf-chips">${chips}<button class="t-lnk" data-pf="limpiar">Quitar todos los filtros</button></div>` : ''}
      ${R.graf && R.modo !== 'riesgos' && R.modo !== 'cargar' ? lentes(rows) : ''}
      ${R.modo === 'cargar' ? viejasHTML() + cargaHTML(vis) : R.modo === 'riesgos' && App.Riesgos ? App.Riesgos.portafolioHTML(vis.map(r => r.p)) : R.modo === 'mapa' ? mapaHTML(visMapa(vis)) : `<section class="t-card pf-tbl-card"><div class="pf-wrap"><table class="pf-tbl">
        <thead><tr>${colsVis().map(k => ({ nombre: th('nombre', 'Iniciativa'), fase: '<th>Fase</th>', habilitadores: '<th>Habilitadores</th>', realizadores: '<th>Realizadores</th>', okr: th('okr', 'OKR'), tipo: th('tipo', 'Tipo de valor'), ice: th('ice', 'ICE', '', 'n'), avance: th('avance', 'Avance', 'real, ┃ esperado'), fin: th('fin', 'Cronograma', `${+d.hoy.slice(0, 4)} – ${+d.hoy.slice(0, 4) + 1}`), valor: th('valor', 'Valor a 2 años', 'caso de negocio'), escala: th('escala', 'Inicio escalamiento', 'desde ahí cuenta la captura'), captura: th('captura', 'Captado a la fecha', 'aprox., % del valor a 2 años'), valor5: th('valor5', 'Valor a 5 años', '', 'n'), valor10: th('valor10', 'Valor a 10 años', '', 'n'), alertas: th('alertas', 'Alertas'), riesgos: th('riesgos', 'Riesgos') })[k] || `<th>${esc(nombreCol(k))}</th>`).join('')}</tr></thead>
        <tbody>${cuerpo(vis)}${(ejV => ejV.length ? `<tr class="pf-grp pf-grp-ej"><td colspan="${colsVis().length + 1}"><b>Ejemplo</b><small>no suma en los totales ni en el tablero</small></td></tr>${ejV.map(filaHTML).join('')}` : '')(ejs.filter(r => pasaFiltros(r)))}${cuerpo(vis) ? '' : `<tr><td colspan="${colsVis().length + 1}"><div class="t-vacio">${rows.length ? 'Ninguna iniciativa cumple estos filtros.' : fuera ? `Ninguna iniciativa está en el foco DGV. <button class="t-lnk" data-pf="dgv">Ver las ${fuera} iniciativas</button>` : 'Aún no hay iniciativas.'}</div></td></tr>`}${App.canEdit() ? `<tr class="pf-add"><td colspan="${colsVis().length + 1}"><input data-pf-nueva placeholder="+ Nueva iniciativa: escriba el nombre y presione Enter" aria-label="Nueva iniciativa"></td></tr>` : ''}</tbody></table></div>
        <div class="t-pie t-pie-row"><span class="t-tag">${vis.length} de ${rows.length} iniciativas, ordenadas por ${ORDEN[oAct].t}${R.okr != null ? `, OKR «${esc(R.okr || 'sin asignar')}»` : ''}${fuera ? `, <button class="t-lnk" data-pf="dgv">${fuera} archivadas ocultas (fuera del foco DGV)</button>` : ''}</span><span class="t-tag">Clic en una celda: la selecciona (Ctrl+C y Ctrl+V copian y pegan, flechas para moverse) · doble clic: edita o abre la revisión · clic en un encabezado ordena</span></div></section>`}`;
    const svg = $('#pfMapa', main); if (svg) dibujarMapa(svg, visMapa(vis), main);
    const q = $('#pfq', main);
    q.oninput = () => { R.q = q.value; const pos = q.selectionStart; render(main); const n = $('#pfq', main); n.focus(); n.setSelectionRange(pos, pos); };
    // Arrastrar el encabezado de una columna la cambia de lugar, para todos
    const ths = [...main.querySelectorAll('.pf-tbl:not(.dc-t) thead th')];
    colsVis().forEach((k, i) => { const t = ths[i]; if (!t) return; t.dataset.pfcol = k; if (App.canEdit() && k !== 'nombre') { t.draggable = true; t.title = (t.title ? t.title + '. ' : '') + 'Arrastre para cambiar la columna de lugar'; } });
    let arr = null; const limpia = () => main.querySelectorAll('th.col-ant,th.col-des,th.col-drag').forEach(x => x.classList.remove('col-ant', 'col-des', 'col-drag'));
    main.ondragstart = e => { if (document.body.classList.contains('pf-rszando')) return e.preventDefault(); const t = e.target.closest && e.target.closest('th[data-pfcol]'); if (!t || !t.draggable) return; arr = t.dataset.pfcol; t.classList.add('col-drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', arr); } catch (x) { /* */ } };
    main.ondragend = () => { arr = null; limpia(); };
    main.ondragover = e => { if (!arr) return; const t = e.target.closest('th[data-pfcol]'); if (!t || t.dataset.pfcol === 'nombre') return; e.preventDefault(); const r = t.getBoundingClientRect(); main.querySelectorAll('th.col-ant,th.col-des').forEach(x => x.classList.remove('col-ant', 'col-des')); if (t.dataset.pfcol !== arr) t.classList.add(e.clientX < r.left + r.width / 2 ? 'col-ant' : 'col-des'); };
    main.ondrop = e => { if (!arr) return; const t = e.target.closest('th[data-pfcol]'); const de = arr; arr = null; limpia(); if (!t || t.dataset.pfcol === de || t.dataset.pfcol === 'nombre') return; e.preventDefault();
      const v = colsVis().filter(k => k !== de), r = t.getBoundingClientRect(), j = v.indexOf(t.dataset.pfcol); v.splice(e.clientX < r.left + r.width / 2 ? j : j + 1, 0, de); guardarVista(v); App.toast('Orden de columnas guardado para todos'); render(main); };
    marcarCeldas(main);
    anchos(main);
    main.ondblclick = e => { const celda = e.target.closest('.pf-tbl tr[data-pid] > td'); if (!celda || e.target.closest('a,button:not([data-fase-ed]),input,select')) return; seleccionar(celda); accionCelda(celda, main); };
    main.onclick = e => {
      if (e.target.closest('.pf-rsz') || Date.now() - rszAt < 400) return;
      // Clic en una celda: se selecciona (como en Excel). Clic otra vez o doble clic: se edita, o se abre la revisión
      const celda = e.target.closest('.pf-tbl tr[data-pid] > td'), fe0 = e.target.closest('[data-fase-ed]');
      if (e.target.closest('[data-rev]')) { e.stopPropagation(); return revisar(e.target.closest('[data-rev]').dataset.rev, main); }
      if (celda && (fe0 || !e.target.closest('a,button,input,select,label'))) { e.stopPropagation(); const ya = SEL.td === celda; seleccionar(celda); if (ya) accionCelda(celda, main); return; }
      const pe = e.target.closest('[data-pedit]'); if (pe) { e.stopPropagation(); if (App.canEdit()) App.Tabla.openEditor(pe, pe.dataset.pedit, pe.dataset.col); return; }
      const fe = e.target.closest('[data-fase-ed]'); if (fe) { e.stopPropagation(); if (App.canEdit() && App.estadoCol()) App.Tabla.openEditor(fe, fe.dataset.faseEd, App.estadoCol().id); return; }
      if (e.target.closest('.burger')) return App.toggleSide();
      const ok = e.target.closest('[data-okrs]');
      if (ok) { const p = App.byId('projects', ok.dataset.okrs), l = App.okrsDe(p);
        const pp = App.openPop(ok, `<div class="lbl">OKR de ${esc(App.projectName(p))}</div><ul class="okr-lista">${l.map(o => `<li><span>${esc(o)}</span><button class="t-lnk" data-okr-ver="${esc(o)}">Ver las iniciativas con este OKR</button></li>`).join('')}</ul>`, { width: 300, nofocus: true });
        pp.onclick = ev => { const b = ev.target.closest('[data-okr-ver]'); if (!b) return; App.closePop(true); R.okr = b.dataset.okrVer; guardar(); render(main); };
        return; }
      const o = e.target.closest('[data-okr]'); if (o) { R.okr = R.okr === o.dataset.okr ? null : o.dataset.okr; guardar(); return render(main); }
      const c = e.target.closest('[data-cat]'); if (c) { R.cat = R.cat === c.dataset.cat ? '' : c.dataset.cat; guardar(); return render(main); }
      const qq = e.target.closest('[data-quitar]'); if (qq) { if (qq.dataset.quitar === 'okr') R.okr = null; else if (qq.dataset.quitar === 'fx') R.fx = []; else R[qq.dataset.quitar] = ''; guardar(); return render(main); }
      const md = e.target.closest('[data-modo]'); if (md) { R.modo = md.dataset.modo; guardar(); return render(main); }
      const v = e.target.closest('[data-vista-pf]'); if (v) return App.Tabla.setView(v.dataset.vistaPf);
      const or = e.target.closest('[data-ord]'); if (or) { const k = or.dataset.ord; if (R.orden === k) R.dir = R.dir === 1 ? -1 : 1; else { R.orden = k; R.dir = ORDEN[k].dir; } guardar(); return render(main); }
      const ir = e.target.closest('[data-rk-ir]'); if (ir) return App.go('#/proyectos/' + ir.dataset.rkIr + '/riesgos');
      const tve = e.target.closest('[data-tv-ed]'); if (tve) { e.stopPropagation(); e.preventDefault(); const c = App.S.columns.find(x => x.id === 'tipo_valor'); return c && App.GuiaValor.editarTipo(tve, tve.dataset.tvEd, c); }
      const ee = e.target.closest('[data-est-ed]'); if (ee) { e.stopPropagation(); e.preventDefault(); return editarEstimado(ee, ee.dataset.estEd, main); }
      const ic = e.target.closest('[data-ice-ed]'); if (ic) { e.stopPropagation(); const pp = App.byId('projects', ic.dataset.iceEd); if (pp && App.canEdit() && App.Proyecto.iceEditor) App.Proyecto.iceEditor(ic, pp); return; }
      // la fila ya no abre la iniciativa: solo el nombre (es un enlace); lo demás se edita en la celda
      const gr = e.target.closest('[data-grp]'); if (gr && !e.target.closest('a,button')) { R.cerr = Object.assign({}, R.cerr); if (R.cerr[gr.dataset.grp]) delete R.cerr[gr.dataset.grp]; else R.cerr[gr.dataset.grp] = true; guardar(); return render(main); }
      const mf = e.target.closest('[data-mf]'); if (mf) { R.mapaF = mf.dataset.mf; guardar(); return render(main); }
      const fb = e.target.closest('[data-fdd]'); if (fb) return abrirFiltro(fb, main, rows, fuera);
      const b = e.target.closest('[data-pf]'); if (!b) return;
      if (b.dataset.pf === 'limpiar') { R.okr = null; R.cat = ''; R.fx = []; R.alertas = false; R.ia = false; R.q = ''; guardar(); return render(main); }
      if (b.dataset.pf === 'fases') return panelFases(b, main);
      if (b.dataset.pf === 'cols') return panelColumnas(b, main);
      if (b.dataset.pf === 'graf') { R.graf = !R.graf; guardar(); return render(main); }
      if (b.dataset.pf === 'dgv') { App.store.set('alcance.dgv', App.soloDgv() ? 'todas' : 'si'); return render(main); }
      if (b.dataset.pf === 'dir') { R.dir = R.dir === 1 ? -1 : 1; guardar(); return render(main); }
      if (b.dataset.pf === 'alertas') { R.alertas = !R.alertas; guardar(); return render(main); }
      if (b.dataset.pf === 'ia') { R.ia = !R.ia; guardar(); return render(main); }
      if (b.dataset.pf === 'csv') return csv(vis);
      if (b.dataset.pf === 'pdf') return App.Exportar.pdfVista('Portafolio', `${vis.length} iniciativas${R.q ? ', búsqueda «' + R.q + '»' : ''}`, [main.querySelector('.pf-kl'), main.querySelector('.pf-tbl') || main.querySelector('.pf-mapa') || main.querySelector('.pf-rank')], 'portafolio');
      if (b.dataset.pf === 'nuevo') App.guard(async () => { const c = App.dgvCol(), si = c && App.soloDgv() ? ((c.options || []).find(o => /^s[ií]$/i.test(o.name)) || { name: 'SI' }).name : null; const p = await App.create('projects', { props: si ? { [c.id]: si } : {} }); App.go('#/proyectos/' + p.id); });
    };
    main.onkeydown = e => { const inp = e.target.closest && e.target.closest('[data-pf-nueva]'); if (!inp || e.key !== 'Enter') return; const nombre = inp.value.trim(); if (!nombre) return; inp.disabled = true;
      App.guard(async () => { const tc = App.titleCol(), c = App.dgvCol(), si = c && App.soloDgv() ? ((c.options || []).find(o => /^s[ií]$/i.test(o.name)) || { name: 'SI' }).name : null; await App.create('projects', { props: Object.assign({ [tc.id]: nombre }, si ? { [c.id]: si } : {}) }); App.toast(`«${nombre}» creada`); render(main); setTimeout(() => { const n = main.querySelector('[data-pf-nueva]'); if (n) n.focus(); }, 50); }); };
    main.onchange = e => {
      if (e.target.hasAttribute('data-pf-okr')) { const v = e.target.value; R.okr = v === '' ? null : v === '__sin' ? '' : v; guardar(); render(main); }
      if (e.target.hasAttribute('data-pf-cat')) { R.cat = e.target.value; guardar(); render(main); }
      if (e.target.hasAttribute('data-pf-grupo')) { R.grupo = e.target.value; guardar(); render(main); }
      if (e.target.hasAttribute('data-pf-orden')) { R.orden = e.target.value; R.dir = ORDEN[R.orden].dir; guardar(); render(main); }
    };
  }

  /* ---------- mapa ICE: cuadrantes ---------- */
  // Eje X: Income (valor a dos años, escala de la Oficina). Eje Y: ICE.
  // Línea vertical: umbral de la Oficina (Income 3). Línea horizontal: ICE mediano del portafolio.
  const COLOR_FASE = { 1: '#5B9BEA', 2: '#F08A5D', 3: '#3FC293' };
  const colorFase = e => { const f = window.Fases && Fases.de(e); return f && COLOR_FASE[f.id] || '#B9B5C6'; };
  // El mapa tiene su propio filtro por fase (además de los filtros del Portafolio)
  const visMapa = vis => (R.mapaF ? vis.filter(r => window.Fases && String(Fases.clasificar(r.x.estado)) === R.mapaF) : vis);
  const cortaTxt = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  function mapaHTML(vis) {
    const pts = vis.map(r => ({ r, d: App.ICE.detalle(r.p) })).filter(z => z.d.ice != null && z.d.income != null).sort((a, b) => b.d.ice - a.d.ice);
    const sin = vis.length - pts.length, ec = App.estadoCol();
    const chip = (k, t) => `<button class="pf-tg ${(R.mapaF || '') === k ? 'on' : ''}" data-mf="${k}">${t}</button>`;
    return `<section class="t-card t-pad pf-mapa">
      <div class="pf-mh"><div class="pf-mf">${chip('', 'Todas')}${chip('1', 'Fase 1')}${chip('2', 'Fase 2')}${chip('3', 'Fase 3')}</div>
        <div class="t-lgd"><span><i style="background:#5B9BEA"></i>Fase 1</span><span><i style="background:#F08A5D"></i>Fase 2</span><span><i style="background:#3FC293"></i>Fase 3</span><span><i style="background:#B9B5C6"></i>Fuera del flujo</span><span>Un número dentro del punto: varias iniciativas en el mismo lugar</span></div></div>
      <div class="pf-mg"><svg id="pfMapa" class="t-viz" height="480" role="img" aria-label="Iniciativas por ICE e Income"></svg>
        <ol class="pf-rank" aria-label="Iniciativas por ICE, de mayor a menor"><li class="h"><span>Por ICE, de mayor a menor</span><b>ICE</b></li>${pts.map((z, k) => `<li data-pid="${z.r.p.id}"><a href="#/proyectos/${z.r.p.id}/valor/ice"><em>${k + 1}</em><span class="nm" title="${esc(App.projectName(z.r.p))}">${esc(App.projectName(z.r.p))}</span><i style="background:${colorFase(z.r.x.estado)}"></i><b>${esc(App.num(z.d.ice, 1))}</b></a></li>`).join('') || '<li class="faint">Ninguna con ICE en esta fase.</li>'}</ol></div>
      <div class="t-pie"><span class="t-tag">${pts.length} en el mapa${sin ? `, ${sin} sin ICE no aparecen` : ''}. Pase el mouse por un nombre de la lista para ubicarla en el mapa.</span></div></section>`;
  }
  function dibujarMapa(svg, vis, main) {
    const W = svg.clientWidth || 900, H = 480, L = 56, R2 = 16, T = 30, B = 46;
    const FIB = App.ICE.FIB, pts = vis.map(r => ({ r, d: App.ICE.detalle(r.p) })).filter(z => z.d.ice != null && z.d.income != null);
    const band = (W - L - R2) / FIB.length;
    const tk = (hi => { const raw = hi / 4, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), st = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => raw <= k) || 10 * mag; const o = []; for (let v = 0; v <= hi + st * 0.999; v += st) o.push(Math.round(v / st) * st); return o; })(Math.max(10, ...pts.map(z => z.d.ice)));
    const top = tk.at(-1), y = v => T + (1 - v / top) * (H - T - B);
    const xs = FIB.map((_, i) => L + band * i + band / 2);
    const ices = pts.map(z => z.d.ice).sort((a, b) => a - b), med = ices.length ? ices[Math.floor(ices.length / 2)] : top / 2;
    const xU = L + band * 2, yM = y(med);
    let h = '';
    // cuadrantes, con su nombre en minúscula y una frase de qué hacer
    const q = (x0, y0, x1, y1, fill, t1, t2, anchor, tx, ty) => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${fill}"/><text x="${tx}" y="${ty}" text-anchor="${anchor}" class="pf-q">${t1}</text><text x="${tx}" y="${ty + 14}" text-anchor="${anchor}" class="pf-q2">${t2}</text>`;
    h += q(xU, T, W - R2, yM, 'rgba(63,194,147,.08)', 'Priorizar', 'mucho valor y alto ICE', 'end', W - R2 - 8, T + 16);
    h += q(L, T, xU, yM, 'rgba(91,155,234,.07)', 'Ganancia rápida', 'poco valor, fácil y seguro', 'start', L + 8, T + 16);
    h += q(xU, yM, W - R2, H - B, 'rgba(240,138,93,.07)', 'Replantear cómo', 'mucho valor, ICE bajo', 'end', W - R2 - 8, yM + 30);
    h += q(L, yM, xU, H - B, 'rgba(22,11,41,.035)', 'Cuestionar', 'poco valor y bajo ICE', 'start', L + 8, yM + 30);
    h += tk.map(v => `<line x1="${L}" x2="${W - R2}" y1="${y(v)}" y2="${y(v)}" class="t-grid"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="t-ax">${v}</text>`).join('');
    h += xs.map((x, i) => `<text x="${x}" y="${H - B + 16}" text-anchor="middle" class="t-ax">${FIB[i]}</text>`).join('');
    h += `<text x="${(L + W - R2) / 2}" y="${H - 6}" text-anchor="middle" class="t-ax on">Income, valor a dos años (escala 1 a 55)</text><text transform="translate(14 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" class="t-ax on">ICE</text>`;
    h += `<line x1="${xU}" x2="${xU}" y1="${T}" y2="${H - B}" class="pf-umbral"/><text x="${xU + 6}" y="${T - 8}" class="pf-q2">umbral de la Oficina (Income 3)</text>`;
    h += `<line x1="${L}" x2="${W - R2}" y1="${yM}" y2="${yM}" class="pf-umbral"/><text x="${W - R2 - 4}" y="${yM - 5}" text-anchor="end" class="pf-q2">ICE mediano ${App.num(med, 1)}</text>`;
    // Las que caen en el mismo punto (igual Income e ICE) se juntan en una burbuja con su número
    const grupos = new Map(); pts.forEach(z => { const k = z.d.income + '|' + Math.round(z.d.ice * 10); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(z); });
    const gs = [...grupos.values()].map(l => ({ l, d: l[0].d, r: Math.min(18, 7 + (l.length - 1) * 2.5) }));
    // en la misma franja de Income se reparten a lo ancho para no taparse
    const porI = {}; gs.forEach(g => { (porI[g.d.income] = porI[g.d.income] || []).push(g); });
    Object.entries(porI).forEach(([inc, l]) => { const i = FIB.indexOf(+inc); l.sort((a, b) => a.d.ice - b.d.ice).forEach((g, k) => { const off = l.length > 1 ? (k / (l.length - 1) - 0.5) * Math.min(band * 0.7, l.length * 16) : 0; g.x = xs[i] + off; g.y = y(g.d.ice); }); });
    const fase = l => { const f = l.map(z => colorFase(z.r.x.estado)); return f.every(c => c === f[0]) ? f[0] : '#8E83A8'; };
    gs.forEach(g => { const nm = g.l.map(z => App.projectName(z.r.p)), tip = `${nm.map(esc).join('\n')}\nICE ${App.num(g.d.ice, 1)}, Income ${g.d.income}`;
      const pids = g.l.map(z => z.r.p.id).join(',');
      h += g.l.length === 1
        ? `<a href="#/proyectos/${g.l[0].r.p.id}/valor/ice"><circle data-pids="${pids}" cx="${g.x}" cy="${g.y}" r="${g.r}" fill="${fase(g.l)}" stroke="var(--card)" stroke-width="2"><title>${tip}</title></circle></a>`
        : `<g class="pf-bur" data-grupo="${pids}"><circle data-pids="${pids}" cx="${g.x}" cy="${g.y}" r="${g.r}" fill="${fase(g.l)}" stroke="var(--card)" stroke-width="2"><title>${tip}\nClic para ver cuáles</title></circle><text x="${g.x}" y="${g.y + 4}" text-anchor="middle" class="pf-n">${g.l.length}</text></g>`; });
    // Nombres: se ponen donde caben, sin taparse entre sí ni tapar puntos; el resto aparece al pasar el mouse
    // los rótulos de los cuadrantes y de las líneas también ocupan su lugar
    const rot = (tx, ty, an, t1, t2) => { const w = Math.max(t1.length * 7, t2.length * 5.8); const x0 = an === 'start' ? tx : an === 'end' ? tx - w : tx - w / 2; return [x0 - 2, ty - 13, x0 + w + 2, ty + 18]; };
    const fijos = [rot(W - R2 - 8, T + 16, 'end', 'Priorizar', 'mucho valor y alto ICE'), rot(L + 8, T + 16, 'start', 'Ganancia rápida', 'poco valor, fácil y seguro'), rot(W - R2 - 8, yM + 30, 'end', 'Replantear cómo', 'mucho valor, ICE bajo'), rot(L + 8, yM + 30, 'start', 'Cuestionar', 'poco valor y bajo ICE'),
      [W - R2 - 120, yM - 17, W - R2, yM - 1]];
    const cajas = gs.map(g => [g.x - g.r, g.y - g.r, g.x + g.r, g.y + g.r]).concat(fijos), cruza = b => cajas.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1]);
    gs.slice().sort((a, b) => b.d.ice - a.d.ice).forEach(g => {
      const t = g.l.length === 1 ? cortaTxt(App.projectName(g.l[0].r.p), 24) : `${g.l.length} iniciativas`, w = t.length * 6.3, hh = 13;
      const op = [[g.x + g.r + 4, g.y + 4, 'start'], [g.x - g.r - 4, g.y + 4, 'end'], [g.x, g.y - g.r - 5, 'middle'], [g.x, g.y + g.r + 13, 'middle']];
      for (const [tx, ty, an] of op) { const x0 = an === 'start' ? tx : an === 'end' ? tx - w : tx - w / 2, b = [x0, ty - hh + 2, x0 + w, ty + 2];
        if (b[0] < L || b[2] > W - R2 || b[1] < T || b[3] > H - B) continue;
        if (!cruza(b)) { cajas.push(b); h += `<text x="${tx}" y="${ty}" text-anchor="${an}" class="pf-lbl">${esc(t)}</text>`; break; } } });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = h;
    if (!main) return;
    // la lista y el mapa se señalan entre sí
    const lista = main.querySelector('.pf-rank');
    if (lista) { lista.onmouseover = e => { const li = e.target.closest('li[data-pid]'); svg.querySelectorAll('circle.hl').forEach(c => c.classList.remove('hl')); svg.classList.toggle('foco', !!li); if (li) svg.querySelectorAll('circle[data-pids]').forEach(c => { if (c.dataset.pids.split(',').includes(li.dataset.pid)) c.classList.add('hl'); }); };
      lista.onmouseleave = () => { svg.classList.remove('foco'); svg.querySelectorAll('circle.hl').forEach(c => c.classList.remove('hl')); }; }
    svg.onclick = e => { const g = e.target.closest('[data-grupo]'); if (!g) return; const l = g.dataset.grupo.split(',').map(id => App.byId('projects', id)).filter(Boolean);
      App.openPop(g, `<div class="lbl">${l.length} iniciativas en el mismo punto</div><div class="tv-dl">${l.map(p => `<a class="tv-di" href="#/proyectos/${p.id}/valor/ice"><span class="t">${esc(App.projectName(p))}</span><i class="ico ico-flecha"></i></a>`).join('')}</div>`, { width: 300, nofocus: true }); };
  }

  // Exportar a Excel (.xlsx) lo que se ve en la tabla (con sus filtros)
  function csv(vis) {
    const C = [['Iniciativa', '', 44], ['Fase', '', 26], ['OKR', '', 30], ['Tipo de valor', '', 22], ['ICE', 'num', 8], ['Avance', 'pct', 10], ['Avance esperado', 'pct', 12], ['Inicio', 'fecha', 13], ['Fin', 'fecha', 13], ['Valor a dos años', 'cop', 18], ['Inicio del escalamiento', '', 14], ['Captado a la fecha (aprox.)', 'cop', 18], ['Nuevo negocio captado', 'cop', 16], ['Eficiencia captada', 'cop', 16], ['Verificado', 'cop', 16], ['Captado sobre valor a dos años', 'pct', 14], ['Valor proyectado total', 'cop', 20], ['Estado del caso', '', 16], ['VPN', 'cop', 18], ['TIR', 'pct', 9], ['Alertas', '', 40]];
    const filas = vis.map(r => [App.projectName(r.p), r.x.estado, r.okrs.join(', '), r.cats.map(App.catLabel).join(', '), r.x.ice ?? '', r.pl.acts.length ? r.pl.avance / 100 : '', r.esp != null ? r.esp / 100 : '', r.pl.ini || '', r.pl.fin || '', Math.round(dosAnios(r)) || '', (escala(r) || {}).d || '', Math.round(captura(r).cap) || '', Math.round(captura(r).g.nuevo) || '', Math.round(captura(r).g.efi) || '', Math.round(captura(r).ver) || '', capPct(r) != null ? capPct(r) / 100 : '', Math.round(r.valor) || '', r.x.caso ? r.x.caso.estado || 'Borrador' : '', r.f && r.f.vpn != null ? Math.round(r.f.vpn) : '', r.f && r.f.tir != null ? r.f.tir : '', r.al.length ? r.al.map(o => o.txt).join(', ') : sinDatos(r) ? 'Sin datos' : '']);
    App.Exportar.xlsx('portafolio-' + App.d.today(), [{ nombre: 'Portafolio', columnas: C.map(([t, tipo, ancho]) => ({ t, tipo, ancho })), filas }]);
  }

  // Para el Tablero: el mismo resumen por OKR y por tipo de valor; el clic lleva al Portafolio con ese filtro
  const lentesTablero = () => { const { rows } = filas(); return lentes(rows.filter(r => App.enAlcance(r.p) && !App.esEjemplo(r.p)), true); };
  const filtrar = f => { R.okr = f.okr != null ? f.okr : null; R.cat = f.cat || ''; R.fx = []; R.q = ''; R.alertas = false; R.modo = 'tabla'; R.graf = true; guardar(); App.go('#/proyectos'); };
  // Qué información real tiene y qué le falta a cada iniciativa, por fase (lo que se exige crece con la fase)
  const lleno = v => !(v == null || v === '' || (Array.isArray(v) && !v.length));
  const CHECKS = [
    ['resp', 'Responsables', 1, p => lleno((p.props || {}).habilitadores) || lleno((p.props || {}).realizadores), 'info'],
    ['frase', 'Qué es', 1, p => lleno(p.frase), 'info'],
    ['okr', 'OKR', 1, p => App.okrsDe(p).length > 0, 'valor'],
    ['ice', 'ICE', 1, p => App.ICE.detalle(p).ice != null, 'info'],
    ['caso', 'Caso de negocio', 1, p => { const c = App.caseOf(p.id); return !!(c && c.origen !== 'ice' && (c.flujos || []).some(f => f.tipo === 'beneficio' && (f.valores || []).some(Number))); }, 'caso'],
    ['crono', 'Cronograma', 1, p => App.planOf(p.id).acts.length > 0, 'cronograma'],
    ['riesgos', 'Riesgos', 2, p => (App.Riesgos ? App.Riesgos.lista(p) : []).length > 0, 'riesgos'],
    ['captura', 'Captura de valor', 2, p => { const c = App.caseOf(p.id); return !!(c && (c.captado || []).length); }, 'valor'],
    ['verif', 'Verificado', 3, p => { const c = App.caseOf(p.id); return !!(c && Object.keys(c.validacion || {}).length); }, 'valor'],
  ];
  function viejasHTML() {
    if (!App.aud() || !App.Mejoras || !App.Mejoras.desactualizadosItems) return '';
    const it = App.Mejoras.desactualizadosItems(), Y = new Date().getFullYear();
    const sin = App.Dash ? App.projectsSorted().filter(p => !App.esEjemplo(p) && App.enAlcance(p)).map(p => ({ p, c: App.caseOf(p.id) })).filter(z => z.c && App.Valor && !App.Dash.registra(z.c, Y) && z.c.flujos && (z.c.flujos || []).some(f => f.tipo === 'beneficio' && Number((f.valores || [])[Y - (z.c.anio_inicio || Y)]) > 0))
      .map(z => ({ href: `#/proyectos/${z.p.id}/valor/captura`, t: App.projectName(z.p), s: `falta registrar la captura de ${Y}` })) : [];
    const todo = sin.concat(it);
    return `<section class="pf-viejas"><h3>Para poner al día <small>${todo.length ? `${todo.length} ${todo.length === 1 ? 'cosa' : 'cosas'}` : 'todo al día'}</small></h3>${todo.length ? `<div class="pf-vl">${todo.slice(0, 12).map(x => `<a href="${x.href}"><b>${esc(x.t)}</b><span>${esc(x.s)}</span></a>`).join('')}</div>${todo.length > 12 ? `<p class="faint">y ${todo.length - 12} más</p>` : ''}` : ''}</section>`;
  }
  function cargaHTML(vis) {
    const faseDe = r => (window.Fases ? Fases.clasificar(r.x.estado) : null);
    const grupos = [1, 2, 3].map(k => ({ k, rows: vis.filter(r => faseDe(r) === k && !App.esEjemplo(r.p)) })).filter(g => g.rows.length);
    const sinF = vis.filter(r => ![1, 2, 3].includes(faseDe(r)) && !inactiva(r) && !App.esEjemplo(r.p));
    if (sinF.length) grupos.push({ k: 0, rows: sinF });
    const aplica = (c, k) => c[2] <= Math.max(1, k);
    const fila = (r, k) => { const cs = CHECKS.filter(c => aplica(c, k)), ok = cs.filter(c => c[3](r.p)).length, pc = Math.round(ok / cs.length * 100);
      return { r, pc, html: `<tr><td class="pf-nm"><a href="#/proyectos/${r.p.id}"><b>${esc(App.projectName(r.p))}</b></a></td><td class="n"><b>${pc} %</b></td>${CHECKS.map(c => !aplica(c, k) ? '<td class="dc-na" title="No se exige en esta fase">·</td>' : c[3](r.p) ? `<td class="dc-ok" title="${esc(c[1])}: cargado"><i class="ico ico-ok"></i></td>` : `<td class="dc-no"><a href="#/proyectos/${r.p.id}/${c[4]}" title="Falta: ${esc(c[1])}. Clic para cargarlo">falta</a></td>`).join('')}</tr>` }; };
    const total = grupos.reduce((a, g) => a + g.rows.reduce((q, r) => q + CHECKS.filter(c => aplica(c, g.k) && !c[3](r.p)).length, 0), 0);
    return `<section class="dc"><p class="dc-int">Lo que se exige crece con la fase: en Fase 1 lo básico (responsables, qué es, OKR, ICE, caso y cronograma); en Fase 2 además riesgos y captura de valor; en Fase 3 además lo verificado por Finanzas. Faltan <b>${total}</b> datos en total. Clic en «falta» para ir directo a cargarlo.</p>
      ${grupos.map(g => { const fs = g.rows.map(r => fila(r, g.k)).sort((a, b) => a.pc - b.pc); const prom = Math.round(fs.reduce((a, x) => a + x.pc, 0) / fs.length);
        return `<h3 class="dc-h">${g.k ? `<span class="pill cl-${['', 'azul', 'naranja', 'verde'][g.k]}">Fase ${g.k}</span> ${esc((Fases.deId(g.k) || {}).nombre ? Fases.deId(g.k).nombre.split(' · ')[1] : '')}` : 'Sin fase asignada'}<small>${fs.length} ${fs.length === 1 ? 'iniciativa' : 'iniciativas'}, ${prom} % de la información cargada</small></h3>
          <div class="pf-wrap"><table class="pf-tbl dc-t"><thead><tr><th>Iniciativa</th><th class="n">Completo</th>${CHECKS.map(c => `<th>${esc(c[1])}</th>`).join('')}</tr></thead><tbody>${fs.map(x => x.html).join('')}</tbody></table></div>`; }).join('')}</section>`;
  }
  const setModo = v => { R.modo = v; guardar(); };
  App.Portafolio = { render, lentesTablero, filtrar, filtrarFase, setModo };

  /* ---------- Selección de celdas, copiar y pegar, y revisión ---------- */
  const ULT = { orden: [], filas: new Map() };
  const SEL = { td: null, pid: null, k: null };
  const CLIP = { col: null, raw: undefined, text: '' };
  const editable = td => !!(td && (td.dataset.pedit || td.querySelector('[data-fase-ed]')));
  // Cada celda sabe su fila y su columna (para no perder la selección al redibujar)
  function marcarCeldas(main) {
    const ks = colsVis();
    main.querySelectorAll('.pf-tbl tr[data-pid]').forEach(tr => [...tr.children].forEach((td, i) => { td.dataset.k = ks[i] || ''; }));
    if (SEL.pid) { const td = main.querySelector(`.pf-tbl tr[data-pid="${SEL.pid}"] > td[data-k="${SEL.k}"]`); if (td) { SEL.td = td; td.classList.add('pf-sel'); } else SEL.td = null; }
  }
  function seleccionar(td) {
    document.querySelectorAll('.pf-sel').forEach(x => x.classList.remove('pf-sel'));
    SEL.td = td; SEL.pid = td ? td.parentElement.dataset.pid : null; SEL.k = td ? td.dataset.k : null;
    if (td) { td.classList.add('pf-sel'); td.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  // Qué hace una celda al «abrirla»: editar si se puede; si es una cifra o el cronograma, la revisión
  // Riesgos activos de una iniciativa: cuántos, el nivel más alto y los tres primeros
  function rkDe(p) {
    if (!App.Riesgos) return { n: 0, max: 0, top: [] };
    const l = App.Riesgos.lista(p).filter(x => x.estado !== 'Cerrado').sort((a, b) => (App.Riesgos.actual(b) || 0) - (App.Riesgos.actual(a) || 0));
    return { n: l.length, max: l.length ? App.Riesgos.actual(l[0]) || 0 : 0, top: l.slice(0, 3) };
  }
  function accionCelda(td, main) {
    const pid = td.parentElement.dataset.pid, k = td.dataset.k, fe = td.querySelector('[data-fase-ed]');
    if (td.dataset.escEd) return editarEscala(td, pid, main);
    if (td.dataset.spEd) return editarSponsor(td, pid, main);
    if (td.dataset.nvEdPf && App.Novedades) return App.Novedades.editor(td, pid, null);
    if (td.dataset.iceEd) { const p = App.byId('projects', pid); if (p && App.canEdit() && App.Proyecto.iceEditor) App.Proyecto.iceEditor(td, p); return; }
    if (fe && App.canEdit() && App.estadoCol()) return App.Tabla.openEditor(fe, pid, App.estadoCol().id);
    if (td.dataset.pedit && App.canEdit()) return App.Tabla.openEditor(td, pid, td.dataset.col);
    if (['valor', 'valor5', 'valor10', 'captura', 'escala', 'avance', 'fin', 'alertas', 'riesgos', 'nombre'].includes(k)) return revisar(pid, main, k);
  }
  // Texto de la celda (lo que se copia) y su valor de origen (si es una columna de la iniciativa)
  function copiar(ev) {
    if (!SEL.td) return; const td = SEL.td, p = App.byId('projects', SEL.pid);
    const colId = td.dataset.col || (td.querySelector('[data-fase-ed]') && App.estadoCol() ? App.estadoCol().id : null);
    const raw = colId && p ? (p.props || {})[colId] : undefined;
    const text = raw !== undefined && raw !== null ? (Array.isArray(raw) ? raw.join(', ') : String(raw)) : td.innerText.replace(/\s+/g, ' ').trim();
    Object.assign(CLIP, { col: colId, raw, text });
    ev.clipboardData.setData('text/plain', text); ev.preventDefault();
    App.toast('Copiado: ' + (text.length > 40 ? text.slice(0, 40) + '…' : text || '(vacío)'));
  }
  // Convierte lo pegado al tipo de la columna destino
  function convertir(c, text, raw) {
    const t = String(text == null ? '' : text).trim(), opts = (c.options || []).map(o => o.name), busca = x => opts.find(o => o.toLowerCase() === String(x).trim().toLowerCase());
    if (c.type === 'select') { if (!t) return { v: '' }; const o = busca(Array.isArray(raw) ? raw[0] : t); return o ? { v: o } : { err: `«${t}» no es una opción de «${c.name}»` }; }
    if (c.type === 'multi') { const l = (Array.isArray(raw) ? raw : t.split(/[,;\n]/)).map(x => String(x).trim()).filter(Boolean), ok = l.map(busca).filter(Boolean); return l.length && !ok.length ? { err: `Ninguna de esas opciones existe en «${c.name}»` } : { v: ok }; }
    if (c.type === 'people') return { v: (Array.isArray(raw) ? raw : t.split(/[,;\n]/)).map(x => String(x).trim()).filter(Boolean) };
    if (c.type === 'number') { if (!t) return { v: null }; const n = App.Hoja && App.Hoja.parseQty ? App.Hoja.parseQty(t) : Number(t.replace(/\./g, '').replace(',', '.')); return n == null || isNaN(n) ? { err: `«${t}» no es un número` } : { v: n }; }
    if (c.type === 'date') { if (!t) return { v: null }; let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return { v: m[0] }; m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/); return m ? { v: `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` } : { err: `«${t}» no es una fecha (use AAAA-MM-DD)` }; }
    if (c.type === 'check') return { v: /^(s[ií]|true|x|1|ok)$/i.test(t) };
    return { v: Array.isArray(raw) ? raw.join(', ') : t };
  }
  function pegar(ev) {
    if (!SEL.td) return; const td = SEL.td;
    if (!App.canEdit()) return App.toast('No tiene permiso para editar el Portafolio', true);
    if (td.dataset.spEd || td.dataset.nvEdPf) { const t = ev.clipboardData.getData('text/plain').trim(); ev.preventDefault(); if (!t) return;
      if (td.dataset.spEd) { const [nombre, ...resto] = t.split(/\s*[,;\n–-]\s*/); return App.guard(async () => { await App.patch('projects', SEL.pid, { sponsor: { nombre: nombre.slice(0, 120), cargo: resto.join(', ').slice(0, 160) } }); App.toast('Sponsor pegado'); App.render(); }); }
      return App.guard(async () => { await App.Novedades.crear(SEL.pid, t.slice(0, 2000), 'avance', null); App.toast('Novedad registrada'); App.render(); }); }
    const colId = td.dataset.col || (td.querySelector('[data-fase-ed]') && App.estadoCol() ? App.estadoCol().id : null);
    if (!colId) return App.toast('Esa celda se calcula sola: no se puede pegar ahí', true);
    const c = App.S.columns.find(x => x.id === colId); if (!c) return;
    const text = ev.clipboardData.getData('text/plain'); ev.preventDefault();
    const r = convertir(c, text, CLIP.text === text && CLIP.raw !== undefined ? CLIP.raw : undefined);
    if (r.err) return App.toast(r.err, true);
    App.Tabla.setValue(SEL.pid, colId, r.v).then(() => App.toast('Pegado en «' + c.name + '»'));
  }
  const enPortafolio = () => /^#\/proyectos\/?$/.test(location.hash) && document.querySelector('.pf-tbl');
  const escribiendo = () => { const a = document.activeElement; return a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable); };
  document.addEventListener('copy', ev => { if (enPortafolio() && SEL.td && !escribiendo() && !String(window.getSelection() || '')) copiar(ev); });
  document.addEventListener('paste', ev => { if (enPortafolio() && SEL.td && !escribiendo() && !(App.popOpen && App.popOpen())) pegar(ev); });
  document.addEventListener('keydown', ev => {
    if (!enPortafolio() || !SEL.td || escribiendo() || (App.popOpen && App.popOpen()) || document.querySelector('.drawer-bg')) return;
    const td = SEL.td, tr = td.parentElement, i = [...tr.children].indexOf(td);
    const mover = el => { if (el) { ev.preventDefault(); seleccionar(el); } };
    const filaV = dir => { let t = tr; do { t = dir > 0 ? t.nextElementSibling : t.previousElementSibling; } while (t && !t.matches('tr[data-pid]')); return t; };
    if (ev.key === 'ArrowRight') return mover(td.nextElementSibling);
    if (ev.key === 'ArrowLeft') return mover(td.previousElementSibling);
    if (ev.key === 'ArrowDown') { const t = filaV(1); return mover(t && t.children[i]); }
    if (ev.key === 'ArrowUp') { const t = filaV(-1); return mover(t && t.children[i]); }
    if (ev.key === 'Enter') { ev.preventDefault(); return accionCelda(td, document.getElementById('main')); }
    if (ev.key === 'Escape') { seleccionar(null); SEL.pid = null; }
  });

  // Revisión de una iniciativa sin salir del Portafolio: valor (2, 5, 10 años y flujo por año), captura y cronograma
  function revisar(pid, main, foco) {
    const r = ULT.filas.get(pid); const p = App.byId('projects', pid); if (!r || !p) return;
    const c = r.x.caso, f = r.f, E = App.Estimado, est = E.norm(p.estimado), lst = ULT.orden, idx = lst.indexOf(pid);
    const anios = [2, 5, 10].map(n => ({ n, v: f && App.Avance ? App.Avance.enAnios(f, n) : 0 }));
    const fuente = !c ? (r.valor ? 'Sin caso: cifra del Income' : 'Sin caso de negocio ni valor estimado') : c.origen === 'estimado' && est ? `Estimado: ${m(est.anual)} al año desde ${est.desde}, ${est.arranque === 'gradual' ? 'arranque gradual' : 'completo'}, ${est.duracion} año${est.duracion === 1 ? '' : 's'}${est.por ? ', por ' + est.por : ''}` : c.origen === 'ice' ? 'Caso preliminar desde el ICE' : 'Caso de negocio';
    // flujo por año, por grupo de valor
    const hoyY = +App.d.today().slice(0, 4); let y0 = null; for (let y = hoyY - 8; y <= hoyY + 15; y++) if (App.CATS.some(k => r.x.anual(k.id, y) > 0)) { y0 = y; break; }
    const fl = y0 == null ? [] : Array.from({ length: 10 }, (_, t) => { const y = y0 + t, g = App.grupoCeros(); App.CATS.forEach(k => { g[App.grupoDe(k.id)] += r.x.anual(k.id, y) || 0; }); return { y, g, t: App.GRUPO_IDS.reduce((a, k) => a + g[k], 0) }; });
    const k = captura(r), e = escala(r), pl = r.pl, hoyD = App.d.today();
    const prox = pl.acts.filter(a => (a.avance || 0) < 100 && a.fin).sort((a, b) => a.fin.localeCompare(b.fin)).slice(0, 5);
    const estimable = App.canEdit() && (!c || c.origen === 'estimado' || c.origen === 'ice');
    const html = `<div class="d-top"><div style="display:flex;gap:8px;align-items:center">${idx > 0 ? `<button class="btn sm" data-rv-ir="${lst[idx - 1]}" title="Anterior">‹</button>` : ''}<span class="faint">${idx + 1} de ${lst.length}</span>${idx < lst.length - 1 ? `<button class="btn sm" data-rv-ir="${lst[idx + 1]}" title="Siguiente">›</button>` : ''}</div><button class="x" data-close="1" title="Cerrar">✕</button></div>
      <h2 class="rv-h"><a href="#/proyectos/${pid}">${esc(App.projectName(p))}</a></h2><div class="faint" style="margin:-4px 0 12px">${esc(r.x.estado || 'Sin fase')}</div>
      <section class="rv-s ${foco && /valor/.test(foco) ? 'on' : ''}"><h4>Valor</h4>
        <div class="rv-k">${anios.map(z => `<div><b>${z.v ? esc(m(z.v)) : '—'}</b><span>a ${z.n} años</span></div>`).join('')}</div>
        <p class="faint">${esc(fuente)}</p>
        ${fl.length ? `<div class="rv-fl">${fl.map(z => `<div class="${z.t ? '' : 'z'}"><small>${z.y}</small><b>${z.t ? esc(m(z.t)) : '$0'}</b>${App.GRUPO_IDS.filter(k => z.g[k]).length > 1 ? `<em>${App.GRUPO_IDS.filter(k => z.g[k]).map(k => `${esc(m(z.g[k]))} ${esc(App.grupoLabel(k).toLowerCase())}`).join(' · ')}</em>` : ''}</div>`).join('')}</div>` : ''}
        <div class="rv-acc">${estimable ? `<button class="btn sm" data-rv-est>${c && c.origen === 'estimado' ? 'Cambiar el valor estimado' : 'Dar un valor estimado'}</button>` : ''}${c ? `<a class="btn sm" href="#/proyectos/${pid}/caso">Abrir el caso completo</a>` : ''}</div></section>
      <section class="rv-s ${foco && /captura|escala/.test(foco) ? 'on' : ''}"><h4>Captura de valor</h4>
        ${e ? `<div class="rv-f"><span>Inicio del escalamiento</span><b>${esc(/^\d{4}$/.test(p.escala_desde || '') ? p.escala_desde + ' (solo el año)' : mesAno(e.d))}</b>${App.esAdmin() ? '<button class="t-lnk" data-rv-esc>Cambiar</button>' : ''}</div>` : '<p class="faint">Empieza a contar cuando la iniciativa pasa a Fase 3 (escalamiento).</p>'}
        <div class="rv-f"><span>Captura hasta</span>${App.esAdmin() ? `<input class="fld" data-rv-hasta placeholder="sigue capturando" value="${esc(p.captura_hasta || '')}" style="width:150px"><button class="t-lnk" data-rv-hasta-ok>Guardar</button>` : `<b>${esc(p.captura_hasta || 'sigue capturando')}</b>`}</div>
        <p class="faint" style="font-size:12px">Año (p. ej. 2028) o mes (2028-06) en que deja de capturar. Vacío: sigue capturando.</p>
        <div class="rv-f"><span>Captado a la fecha, aprox.</span><b>${k.cap ? esc(m(k.cap)) : '—'}</b>${k.ver ? `<em class="faint">verificado ${esc(m(k.ver))}</em>` : ''}</div>
        <div class="rv-acc"><a class="btn sm" href="#/proyectos/${pid}/valor/captura">Abrir la captura</a></div></section>
      <section class="rv-s ${foco && /avance|fin/.test(foco) ? 'on' : ''}"><h4>Cronograma</h4>
        ${pl.acts.length ? `<div class="rv-k"><div><b>${App.escalada(p) ? 'Implementado' : pl.avance + ' %'}</b><span>avance</span></div><div><b>${pl.fin ? esc(App.d.fmtShort(pl.fin)) : '—'}</b><span>fin</span></div><div><b class="${pl.atrasadas ? 'r' : ''}">${pl.atrasadas}</b><span>atrasadas</span></div></div>
          ${prox.length ? `<ul class="rv-l">${prox.map(a => `<li class="${a.fin < hoyD ? 'r' : ''}"><span>${esc(App.d.fmtShort(a.fin))}</span>${esc(a.name || 'Actividad')}${a.hito ? ' ◆' : ''}<em>${a.avance || 0} %</em></li>`).join('')}</ul>` : ''}` : '<p class="faint">Sin cronograma.</p>'}
        <div class="rv-acc"><a class="btn sm" href="#/proyectos/${pid}/cronograma">Abrir el cronograma</a></div></section>
      ${(rk => `<section class="rv-s ${foco === 'riesgos' ? 'on' : ''}"><h4>Riesgos</h4>
        ${rk.n ? `<ul class="rv-l rv-rk">${rk.top.map(x => { const v = App.Riesgos.actual(x), nv = v ? App.Riesgos.nivelDe(v) : null; return `<li><span>${nv ? `<span class="rk-niv ${nv[0]}">${nv[1]}</span>` : '<span class="faint">sin evaluar</span>'}</span>${esc(x.titulo || 'Riesgo')}</li>`; }).join('')}</ul>${rk.n > 3 ? `<p class="faint">y ${rk.n - 3} más</p>` : ''}` : '<p class="faint">Sin riesgos activos registrados.</p>'}
        <div class="rv-acc"><a class="btn sm" href="#/proyectos/${pid}/riesgos">${rk.n ? 'Abrir los riesgos' : 'Registrar riesgos'}</a></div></section>`)(rkDe(p))}`;
    const d = App.openDrawer(html, { onClose: () => {} });
    const box = document.querySelector('.drawer');
    box.onclick = ev => {
      if (ev.target.closest('[data-close]')) return App.closeDrawer();
      if (ev.target.closest('a[href^="#/"]')) return App.closeDrawer();
      const ir = ev.target.closest('[data-rv-ir]'); if (ir) return revisar(ir.dataset.rvIr, main, foco);
      if (ev.target.closest('[data-rv-est]')) return editarEstimado(ev.target.closest('[data-rv-est]'), pid, main, () => revisar(pid, main, 'valor'));
      if (ev.target.closest('[data-rv-esc]')) return editarEscala(ev.target.closest('[data-rv-esc]'), pid, main, () => revisar(pid, main, 'captura'));
      if (ev.target.closest('[data-rv-hasta-ok]')) {
        const v = box.querySelector('[data-rv-hasta]').value.trim();
        if (v && !/^\d{4}(-\d{2})?$/.test(v)) return App.toast('Escriba el año (2028) o el mes (2028-06)', true);
        App.guard(async () => { await App.patch('projects', pid, { captura_hasta: v }); App.toast(v ? 'Captura hasta ' + v + ': guardado' : 'Sigue capturando: guardado'); render(main); revisar(pid, main, 'captura'); });
      }
    };
    return d;
  }

  // Valor estimado a mano: cuánto genera en un año, desde cuándo, cómo arranca y cuántos años (se escribe en cada iniciativa)
  function editarEstimado(anchor, pid, main, despues) {
    const p = App.byId('projects', pid), c = App.caseOf(pid), E = App.Estimado, e0 = E.norm(p.estimado) || {};
    if (c && c.origen !== 'estimado' && c.origen !== 'ice') return App.toast('Esta iniciativa ya tiene caso de negocio: el valor sale de ahí', true);
    const fase3 = App.escalada(p), desde0 = p.estimado ? e0.desde : (fase3 && App.Valor && App.Valor.escalaDesde(p, c) ? App.Valor.escalaDesde(p, c).slice(0, 4) : App.d.today().slice(0, 4));
    const dur0 = p.estimado ? e0.duracion : null, comunes = [2, 3, 5, 10];
    const pop = App.openPop(anchor, `<div class="lbl">Valor estimado de «${esc(App.projectName(p))}»</div>
      <div class="pf-estf">
        <label>¿Cuánto genera en un año, cuando ya está andando? <input class="fld" data-e="anual" inputmode="decimal" placeholder="p. ej. 500M" value="${e0.anual ? esc(App.num(e0.anual)) : ''}"></label>
        <div class="pf-est2"><label>Tipo <select class="fld" data-e="grupo">${App.GRUPOS.filter(g => g[0] !== 'otro').map(g => `<option value="${g[0]}" ${(e0.grupo || 'efi') === g[0] ? 'selected' : ''}>${esc(g[1])}</option>`).join('')}</select></label>
          <label>Desde qué año <input class="fld" type="number" data-e="desde" min="2015" max="2045" value="${esc(desde0)}"></label></div>
        <label>¿Cómo arranca? <span class="pf-esto">${[['completo', 'Completo desde el primer año'], ['gradual', 'Gradual (40 %, 80 %, 100 %)']].map(([k, t]) => `<button type="button" data-arr="${k}" class="${(e0.arranque || 'completo') === k ? 'on' : ''}">${t}</button>`).join('')}</span></label>
        <label>¿Cuántos años genera valor? <span class="pf-esto">${comunes.map(n => `<button type="button" data-dur="${n}" class="${dur0 === n ? 'on' : ''}">${n}</button>`).join('')}<input class="fld" type="number" min="1" max="30" data-e="durOtro" placeholder="otro" value="${dur0 && !comunes.includes(dur0) ? dur0 : ''}" style="width:80px"></span></label>
        <label>Quién lo estimó <input class="fld" data-e="por" placeholder="Opcional" value="${esc(e0.por || '')}"></label>
        <div class="pf-esteq" data-e="eq"></div>
        <div style="display:flex;justify-content:flex-end"><button class="btn primary sm" data-e="ok">Guardar y armar el caso</button></div></div>`, { width: 420 });
    let arr = e0.arranque || 'completo', dur = dur0;
    const leer = () => ({ anual: App.Hoja.parseQty(pop.querySelector('[data-e=anual]').value), grupo: pop.querySelector('[data-e=grupo]').value, desde: +pop.querySelector('[data-e=desde]').value || +App.d.today().slice(0, 4), arranque: arr, duracion: dur, por: pop.querySelector('[data-e=por]').value.trim() });
    const pinta = () => {
      const e = leer(), box = pop.querySelector('[data-e=eq]');
      pop.querySelectorAll('[data-arr]').forEach(b => b.classList.toggle('on', b.dataset.arr === arr));
      pop.querySelectorAll('[data-dur]').forEach(b => b.classList.toggle('on', +b.dataset.dur === dur));
      if (!(e.anual > 0) || !dur) { box.innerHTML = `<span class="faint">${!(e.anual > 0) ? 'Escriba cuánto genera en un año' : 'Elija cuántos años genera valor'} para ver el flujo.</span>`; return; }
      const v = E.valores(e), ver = v.slice(0, Math.min(v.length, 10));
      box.innerHTML = `<b>Así queda el flujo del caso</b><div class="pf-estfl">${ver.map((x, k) => `<span class="${x ? '' : 'z'}"><small>${e.desde + k}</small>${x ? esc(m(x)) : '$0'}</span>`).join('')}</div>
        <div class="pf-estac">${[2, 5, 10].map(n => `<span><b>${esc(m(E.suma(e, n)))}</b>a ${n} años</span>`).join('')}</div>`;
    };
    pop.oninput = e => { if (e.target.dataset.e === 'durOtro') { dur = +e.target.value || null; } pinta(); };
    pop.onchange = pinta;
    pop.onclick = ev => {
      const a = ev.target.closest('[data-arr]'); if (a) { arr = a.dataset.arr; return pinta(); }
      const d = ev.target.closest('[data-dur]'); if (d) { dur = +d.dataset.dur; pop.querySelector('[data-e=durOtro]').value = ''; return pinta(); }
      if (!ev.target.closest('[data-e=ok]')) return;
      const e = leer(); if (!(e.anual > 0)) return App.toast('Escriba cuánto genera en un año, p. ej. 500M', true);
      if (!e.duracion) return App.toast('Elija cuántos años genera valor', true);
      if (c && c.origen === 'estimado' && !E.intacto(c) && !confirm('El caso estimado ya fue modificado a mano. ¿Reemplazarlo con este valor?')) return;
      if (c && c.origen === 'ice' && !confirm('Esta iniciativa tiene un caso preliminar armado desde el ICE. ¿Reemplazarlo con este valor estimado?')) return;
      App.guard(async () => {
        const est = { ...e, fecha: App.d.today(), por: e.por || (App.S.me || {}).name || '' };
        await App.patch('projects', pid, { estimado: est });
        const nuevo = E.caso(p, est);
        if (c) { const { project_id, ...resto } = nuevo; await App.patch('cases', c.id, { ...resto, libro: null }); } else await App.create('cases', nuevo);
        App.closePop(true); App.toast('Valor estimado guardado: el flujo del caso quedó armado'); render(main); if (despues) despues();
      });
    };
    pinta();
  }
  // Sponsor de la iniciativa: nombre y cargo
  function editarSponsor(anchor, pid, main) {
    const p = App.byId('projects', pid); if (!p || !App.canEdit()) return;
    const s = p.sponsor || {}, cs = (App.caseOf(pid) || {}).sponsor || '';
    const pop = App.openPop(anchor, `<div class="lbl">Sponsor de «${esc(App.projectName(p))}»</div><div class="pf-spf">
      <label>Nombre<input class="fld" data-sp="nombre" list="pfSpPer" maxlength="120" value="${esc(s.nombre || cs)}" placeholder="Quién patrocina la iniciativa"></label>
      <label>Cargo<input class="fld" data-sp="cargo" maxlength="160" value="${esc(s.cargo || '')}" placeholder="p. ej. Vicepresidente Comercial"></label>
      <datalist id="pfSpPer">${(App.S.people || []).map(u => `<option value="${esc(u.name)}">`).join('')}</datalist>
      <div class="row"><button class="btn primary sm" data-sp="ok">Guardar</button>${s.nombre ? '<button class="btn sm" data-sp="quitar">Quitar</button>' : ''}</div></div>`, { width: 320 });
    pop.querySelector('[data-sp=nombre]').focus();
    const ok = v => App.guard(async () => { await App.patch('projects', pid, { sponsor: v }); App.closePop(true); App.toast(v ? 'Sponsor guardado' : 'Sponsor quitado'); render(main); });
    pop.onclick = e => {
      if (e.target.closest('[data-sp=quitar]')) return ok(null);
      if (!e.target.closest('[data-sp=ok]')) return;
      const nombre = pop.querySelector('[data-sp=nombre]').value.trim(), cargo = pop.querySelector('[data-sp=cargo]').value.trim();
      ok(nombre ? { nombre, cargo } : null);
    };
    pop.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); pop.querySelector('[data-sp=ok]').click(); } };
  }
  // Ancho de cada columna: se arrastra la línea entre encabezados, como en Excel (lo guarda cada persona en su navegador).
  // Doble clic en la línea: vuelve al ancho automático.
  let rszAt = 0;
  const ANCHOS = () => App.store.get('pf.anchos', {}) || {};
  function anchos(main) {
    const tbl = main.querySelector('.pf-tbl:not(.dc-t)'); if (!tbl || !tbl.tHead) return;
    const ths = [...tbl.tHead.rows[0].cells], AN = ANCHOS();
    const fijar = w => { let cg = tbl.querySelector('colgroup'); if (!cg) { cg = document.createElement('colgroup'); tbl.insertBefore(cg, tbl.firstChild); }
      cg.innerHTML = w.map(x => `<col style="width:${x}px">`).join(''); tbl.style.width = w.reduce((a, b) => a + b, 0) + 'px'; tbl.classList.add('pf-fijo'); };
    const natural = () => ths.map(t => t.offsetWidth);
    if (Object.keys(AN).some(k => ths.some(t => t.dataset.pfcol === k))) { const nat = natural(); fijar(ths.map((t, i) => AN[t.dataset.pfcol] || nat[i])); }
    ths.forEach(t => { if (!t.dataset.pfcol || t.querySelector('.pf-rsz')) return; t.insertAdjacentHTML('beforeend', '<span class="pf-rsz" title="Arrastre para cambiar el ancho de la columna. Doble clic: ancho automático" aria-hidden="true"></span>'); });
    tbl.tHead.onpointerdown = e => {
      const h = e.target.closest('.pf-rsz'); if (!h) return; e.preventDefault(); e.stopPropagation();
      const th = h.parentElement, i = ths.indexOf(th), k = th.dataset.pfcol, z = parseFloat(getComputedStyle(document.getElementById('main')).zoom) || 1;
      const w = tbl.classList.contains('pf-fijo') ? [...tbl.querySelectorAll('colgroup col')].map(c => parseFloat(c.style.width)) : natural(); fijar(w);
      const x0 = e.clientX, w0 = w[i]; h.setPointerCapture(e.pointerId); document.body.classList.add('pf-rszando');
      h.onpointermove = ev => { w[i] = Math.max(56, Math.round(w0 + (ev.clientX - x0) / z)); fijar(w); };
      h.onpointerup = () => { h.onpointermove = h.onpointerup = null; document.body.classList.remove('pf-rszando'); rszAt = Date.now();
        const a = ANCHOS(); a[k] = w[i]; App.store.set('pf.anchos', a); App.Portafolio.fijarEncabezado(); };
    };
    tbl.tHead.ondblclick = e => { const h = e.target.closest('.pf-rsz'); if (!h) return; e.stopPropagation(); const a = ANCHOS(); delete a[h.parentElement.dataset.pfcol]; App.store.set('pf.anchos', a); rszAt = Date.now(); render(main); };
  }
  // Cambiar el mes de inicio del escalamiento (solo administradores): desde ahí se recalcula la captura
  function editarEscala(anchor, pid, main, despues) {
    if (!App.esAdmin()) return;
    const p = App.byId('projects', pid), c = App.caseOf(pid), actual = (App.Valor && App.Valor.escalaDesde(p, c)) || App.d.today().slice(0, 7);
    const soloA = /^\d{4}$/.test(p.escala_desde || ''), hoyM = App.d.today().slice(0, 7);
    const pop = App.openPop(anchor, `<div class="lbl">Inicio del escalamiento</div><div style="padding:0 10px 6px;font-size:12.5px" class="faint">Cuándo «${esc(App.projectName(p))}» pasó a Fase 3. Desde ahí cuenta la captura de valor (se suma cada mes cerrado).</div>
      <div style="padding:0 10px 6px;display:flex;flex-direction:column;gap:6px;font-size:13px">
        <label><input type="radio" name="escT" value="mes" ${soloA ? '' : 'checked'}> Sé el mes <input class="fld" type="month" value="${esc(soloA ? '' : actual)}" max="${hoyM}" data-esc-m style="margin-left:6px"></label>
        <label><input type="radio" name="escT" value="anio" ${soloA ? 'checked' : ''}> Solo sé el año <input class="fld" type="number" min="2015" max="${hoyM.slice(0, 4)}" value="${esc(soloA ? p.escala_desde : actual.slice(0, 4))}" data-esc-a style="width:90px;margin-left:6px"></label>
        <span class="faint" style="font-size:12px">Con solo el año, la captura se cuenta desde julio de ese año (mitad del año).</span></div>
      <div style="padding:0 10px 10px;display:flex;justify-content:flex-end"><button class="btn primary sm" data-esc-ok>Guardar</button></div>`, { width: 330 });
    pop.onclick = ev => {
      if (ev.target.closest('[data-esc-m]')) pop.querySelector('input[value=mes]').checked = true;
      if (ev.target.closest('[data-esc-a]')) pop.querySelector('input[value=anio]').checked = true;
      if (!ev.target.closest('[data-esc-ok]')) return;
      const anio = pop.querySelector('input[value=anio]').checked;
      const v = anio ? String(pop.querySelector('[data-esc-a]').value || '').trim() : pop.querySelector('[data-esc-m]').value;
      if (anio ? !/^\d{4}$/.test(v) || v > hoyM.slice(0, 4) : !/^\d{4}-\d{2}$/.test(v) || v > hoyM) return App.toast(anio ? 'Escriba el año, p. ej. 2025' : 'Elija el mes', true);
      App.guard(async () => {
        await App.patch('projects', pid, { escala_desde: v });
        if (c && c.plan_captura && c.plan_captura.desde) await App.patch('cases', c.id, { plan_captura: Object.assign({}, c.plan_captura, { desde: anio ? v + '-07' : v }) });
        App.closePop(true); App.toast('Inicio del escalamiento guardado: la captura se recalculó'); render(main); if (despues) despues();
      });
    };
  }
  // Al bajar por el Portafolio, el encabezado de la tabla se queda arriba (se desplaza con la página, sin otra barra)
  function fijarEncabezado() {
    const t = document.querySelector('#main .pf-tbl'), h = t && t.tHead; if (!h) return;
    const z = parseFloat(getComputedStyle(document.getElementById('main')).zoom) || 1;
    const r = t.getBoundingClientRect(), hh = h.getBoundingClientRect().height;
    const d = Math.max(0, Math.min(-r.top, r.height - hh * 2)) / z;
    h.querySelectorAll('th').forEach(th => { th.style.transform = d ? `translateY(${d}px)` : ''; });
    h.classList.toggle('pegado', d > 0);
  }
  window.addEventListener('scroll', fijarEncabezado, { passive: true });
  window.addEventListener('resize', fijarEncabezado);
  App.Portafolio = Object.assign(App.Portafolio || {}, { fijarEncabezado });
})();
