/* ============================================================
   RIESGOS DE CADA INICIATIVA
   Identificar (con preguntas guía), evaluar en la matriz de
   probabilidad × impacto (antes y después de mitigar), responder
   (mitigar, transferir, aceptar, evitar) con un plan de acciones
   con responsable y fecha, y vigilar: lo vencido y lo crítico
   aparece en el Tablero, en el Portafolio y en el comité.
   Se guarda en la iniciativa (campo «riesgos»).
   ============================================================ */
'use strict';
(function () {
  const { $, esc } = App;
  const CATS = [
    ['financiero', 'Financiero', ['¿Qué pasa si los ingresos o ahorros llegan más tarde o más bajos de lo proyectado?', '¿Qué costo puede subir más de lo previsto?', '¿Depende de una tasa, un precio o una tarifa que puede cambiar?']],
    ['regulatorio', 'Regulatorio y tributario', ['¿Necesita permisos, licencias o registros que pueden demorarse?', '¿Un cambio de norma o impuesto afecta el caso?', '¿Hay obligaciones contractuales o legales nuevas?']],
    ['ejecucion', 'Ejecución y proveedores', ['¿Un proveedor o contratista clave puede fallar o demorarse?', '¿El equipo tiene la capacidad y el tiempo para ejecutarlo?', '¿Hay dependencias con otras iniciativas o áreas?']],
    ['adopcion', 'Adopción y cambio', ['¿Los usuarios o clientes pueden no adoptar la solución?', '¿Un área puede resistirse al cambio de proceso?', '¿Falta un patrocinador que empuje la decisión?']],
    ['tecnologia', 'Tecnología y datos', ['¿La tecnología puede no funcionar como se espera o no integrarse?', '¿Los datos necesarios existen y tienen calidad?', '¿Hay riesgos de seguridad de la información?']],
    ['reputacion', 'Reputación y clientes', ['¿Puede afectar la experiencia de clientes o compradores?', '¿Puede generar quejas, reclamos o exposición pública?']],
  ];
  const catLabel = k => (CATS.find(c => c[0] === k) || [k, 'Otro'])[1];
  const RESP = [['mitigar', 'Mitigar'], ['transferir', 'Transferir'], ['aceptar', 'Aceptar'], ['evitar', 'Evitar']];
  const ESTADOS = ['Abierto', 'En tratamiento', 'Materializado', 'Cerrado'];
  const P_TXT = ['', 'muy baja', 'baja', 'media', 'alta', 'casi segura'], I_TXT = ['', 'mínimo', 'menor', 'moderado', 'mayor', 'grave'];
  const nivelDe = v => (v >= 15 ? ['cr', 'Crítico'] : v >= 10 ? ['a', 'Alto'] : v >= 5 ? ['m', 'Medio'] : ['b', 'Bajo']);
  const val = (p, i) => (p > 0 && i > 0 ? p * i : 0);
  // El nivel que manda es el residual (después de mitigar) si ya se evaluó; si no, el de antes
  const actual = r => (r.rp > 0 && r.ri > 0 ? val(r.rp, r.ri) : val(r.p, r.i));
  const activo = r => r.estado !== 'Cerrado';
  const hoy = () => App.d.today();
  const lista = p => (Array.isArray(p && p.riesgos) ? p.riesgos : []);
  const codigo = (p, r) => 'R' + (lista(p).indexOf(r) + 1);
  const vencidas = r => (r.acciones || []).filter(a => !a.hecha && a.fecha && a.fecha < hoy());
  const proxima = r => (r.acciones || []).filter(a => !a.hecha).sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'))[0] || null;
  const badge = v => { if (!v) return '<span class="faint">sin evaluar</span>'; const [c, t] = nivelDe(v); return `<span class="rk-niv ${c}">${t} ${v}</span>`; };

  // Señales para el Tablero, el Portafolio y el comité
  function alertas(p) {
    const out = [];
    lista(p).filter(activo).forEach(r => {
      const v = actual(r), venc = vencidas(r).length;
      if (v >= 15 && !(r.acciones || []).some(a => !a.hecha)) out.push({ sev: 3, txt: `Riesgo crítico sin plan: ${r.titulo || 'sin título'}`, href: `#/proyectos/${p.id}/riesgos` });
      else if (venc) out.push({ sev: v >= 15 ? 3 : 2, txt: `${venc} acción${venc === 1 ? '' : 'es'} de riesgo vencida${venc === 1 ? '' : 's'}: ${r.titulo || ''}`.trim(), href: `#/proyectos/${p.id}/riesgos` });
    });
    return out;
  }
  function resumen(p) {
    const l = lista(p).filter(activo);
    return { n: l.length, criticos: l.filter(r => actual(r) >= 15).length, altos: l.filter(r => actual(r) >= 10 && actual(r) < 15).length, sinEvaluar: l.filter(r => !val(r.p, r.i)).length, vencidas: l.reduce((a, r) => a + vencidas(r).length, 0) };
  }

  /* ---------- Riesgos sugeridos según la fase y el tema de cada iniciativa ----------
     Para las iniciativas en planeación (Fase 1) y ejecución (Fase 2). Salen de su fase, de lo que dice su nombre
     y su frase, de su caso y de su cronograma. Son una propuesta: nada se agrega hasta que alguien lo acepta. */
  const TEMAS = [
    [/oracle|erp|sap\b|m[oó]dulo|plataforma|software|sistema|aplicativo|integraci|portal|digital|automatiz/i, 'tecnologia', 'La integración con los sistemas actuales se demora o no funciona como se espera', 3, 4, 'Hacer una prueba de integración temprana con TI y definir un plan B si falla'],
    [/\bia\b|\bai\b|inteligencia artificial|modelo|datos|data|anal[ií]tica|predic/i, 'tecnologia', 'Los datos no tienen la calidad o el volumen que el modelo necesita', 3, 4, 'Revisar calidad y disponibilidad de los datos antes de construir el modelo'],
    [/\bia\b|\bai\b|datos personales|cliente|cartera|cobranza|contact/i, 'regulatorio', 'Uso de datos personales sin cumplir Habeas Data o la política de seguridad de la información', 2, 4, 'Validar con Jurídico y Seguridad de la información el tratamiento de datos'],
    [/negociaci|proveedor|compras|precio|sourcing|contrat|licitaci/i, 'ejecucion', 'Los proveedores no aceptan las condiciones negociadas o no las cumplen', 3, 3, 'Negociar con al menos dos proveedores por categoría y dejar acuerdos firmados'],
    [/sociedad|\bsas\b|jur[ií]dic|legal|norma|tribut|fiscal|niif|licencia|permiso|regulator/i, 'regulatorio', 'Trámites legales, tributarios o de registro se demoran más de lo previsto', 3, 4, 'Armar con Jurídico y Tributaria el calendario de trámites con holgura'],
    [/obra|construc|costos generales|planeaci[oó]n de los costos|est[aá]ndar/i, 'adopcion', 'Las obras no adoptan el nuevo estándar y siguen trabajando como antes', 3, 3, 'Acordar con gerentes de obra un piloto y medir su uso cada mes'],
    [/cliente|comprador|cartera|cobranza|venta|atenci[oó]n|experiencia/i, 'reputacion', 'El cambio afecta la experiencia de los clientes y aumentan las quejas', 2, 3, 'Probar con un grupo pequeño de clientes y medir quejas antes de ampliar'],
    [/energ[ií]a|solar|sostenib|ambient/i, 'regulatorio', 'Permisos de la red o de la copropiedad se demoran', 3, 3, 'Iniciar los permisos en paralelo con el diseño'],
  ];
  function fasePlan(p) { const ec = App.estadoCol(); return window.Fases && ec ? Fases.clasificar(((p.props || {})[ec.id]) || '') : null; }
  function sugerencias(p) {
    const f = fasePlan(p); if (f !== 1 && f !== 2) return [];
    const texto = [App.projectName(p), p.frase || '', p.area || ''].join(' ');
    const caso = App.caseOf(p.id), pl = App.planOf(p.id), out = [];
    const add = (categoria, titulo, pp, ii, accion) => out.push({ categoria, titulo, p: pp, i: ii, accion });
    if (f === 1) {
      if (!caso) add('financiero', 'Sin caso de negocio, el comité no tiene con qué aprobar la iniciativa', 4, 4, 'Armar el caso de negocio con beneficios, inversión y supuestos');
      else if ((caso.estado || 'Borrador') !== 'Aprobado') add('financiero', 'Los beneficios del caso no están sustentados con datos y el comité no lo aprueba', 3, 4, 'Validar los supuestos clave del caso con Finanzas antes del comité');
      add('adopcion', 'El alcance cambia durante la planeación por falta de un patrocinador que decida', 3, 3, 'Confirmar el patrocinador y dejar el alcance acordado por escrito');
      if (!pl.acts.length) add('ejecucion', 'Sin cronograma, el arranque se demora y no se ve el avance', 4, 3, 'Cargar el cronograma con fechas y responsables');
    } else {
      if (pl.atrasadas) add('ejecucion', `El cronograma ya tiene ${pl.atrasadas} actividad${pl.atrasadas === 1 ? '' : 'es'} atrasada${pl.atrasadas === 1 ? '' : 's'}: la salida en vivo puede correrse`, pl.atrasadas >= 5 ? 5 : 4, 4, 'Replanear con el equipo las actividades atrasadas y la ruta crítica');
      add('adopcion', 'Los usuarios del piloto no adoptan la solución y los resultados no se pueden validar', 3, 4, 'Definir indicadores de éxito del piloto y revisarlos cada semana con los usuarios');
      add('financiero', 'El valor del piloto resulta menor al proyectado en el caso', 3, 4, 'Medir el valor del piloto mes a mes y compararlo con el caso');
    }
    TEMAS.forEach(([re, c, t, pp, ii, a]) => { if (re.test(texto) && !out.some(o => o.titulo === t)) add(c, t, pp, ii, a); });
    if (!out.some(o => o.categoria === 'ejecucion')) add('ejecucion', 'El equipo no tiene tiempo suficiente porque comparte la iniciativa con su operación diaria', 3, 3, 'Asignar dedicación y un responsable por frente de trabajo');
    const ya = new Set(lista(p).map(r => String(r.titulo || '').trim().toLowerCase()));
    return out.filter(o => !ya.has(o.titulo.toLowerCase())).slice(0, 6);
  }
  // Un riesgo sugerido, listo para guardar (evaluado antes de mitigar, con una acción a 30 días y el responsable de la iniciativa)
  function armar(p, s) {
    const v = p.props || {}, resp = [].concat(v.habilitadores || [], v.realizadores || []).filter(Boolean)[0] || '';
    return { id: App.uid(), titulo: s.titulo, categoria: s.categoria, p: s.p, i: s.i, rp: 0, ri: 0, respuesta: 'mitigar', estado: 'Abierto', creado: hoy(), sugerido: true,
      acciones: [{ id: App.uid(), texto: s.accion, responsable: resp, fecha: App.d.add(hoy(), 30), hecha: false }] };
  }
  async function agregarSugeridos(pid, cuales) {
    const p = App.byId('projects', pid); if (!p) return 0;
    const nuevos = cuales.map(s => armar(p, s));
    if (nuevos.length) await App.patch('projects', pid, { riesgos: lista(p).concat(nuevos) });
    return nuevos.length;
  }
  function sugeridosHTML(p, ro) {
    const l = ro ? [] : sugerencias(p); if (!l.length) return '';
    return `<section class="t-card t-pad rk-sug"><div class="rk-sug-h"><div><b>Riesgos sugeridos para esta iniciativa</b><span>Según su fase (${fasePlan(p) === 1 ? 'planeación' : 'ejecución'}), su tema, su caso y su cronograma. Revise y agregue los que apliquen; después puede ajustarlos.</span></div><button class="btn primary sm" data-rk-sug-todos>Agregar los ${l.length}</button></div>
      <ul>${l.map((s, k) => `<li><span class="rk-cat">${esc(catLabel(s.categoria))}</span><span class="t">${esc(s.titulo)}<small>Acción: ${esc(s.accion)}</small></span>${badge(val(s.p, s.i))}<button class="btn sm" data-rk-sug="${k}">Agregar</button></li>`).join('')}</ul></section>`;
  }
  // Para todo el portafolio: las iniciativas en Fase 1 y 2 que aún no tienen riesgos
  function proponerTodos(anchor) {
    const ps = App.projectsSorted().filter(p => App.enAlcance(p) && !App.esEjemplo(p) && [1, 2].includes(fasePlan(p)) && !lista(p).filter(activo).length);
    const items = ps.map(p => ({ p, l: sugerencias(p) })).filter(z => z.l.length);
    if (!items.length) return App.toast('Todas las iniciativas en planeación y ejecución ya tienen riesgos');
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="login-card rk-prop"><h1>Riesgos sugeridos</h1><p>${items.length} iniciativa${items.length === 1 ? '' : 's'} en planeación o ejecución sin riesgos. Desmarque lo que no aplique y agregue el resto: quedan abiertos, evaluados antes de mitigar y con una acción a 30 días.</p>
      <div class="rk-prop-l">${items.map((z, a) => `<div class="rk-prop-p"><b>${esc(App.projectName(z.p))}</b> <span class="faint">${fasePlan(z.p) === 1 ? 'Fase 1' : 'Fase 2'}</span>${z.l.map((s, b) => `<label><input type="checkbox" data-rk-pr="${a}:${b}" checked><span class="rk-cat">${esc(catLabel(s.categoria))}</span>${esc(s.titulo)}</label>`).join('')}</div>`).join('')}</div>
      <div class="rk-prop-b"><button class="btn" data-rk-pr-x>Cancelar</button><button class="btn primary" data-rk-pr-ok>Agregar los marcados</button></div></div>`;
    document.body.appendChild(bg);
    const cerrar = () => { bg.remove(); document.removeEventListener('keydown', esc1); window.removeEventListener('hashchange', cerrar); };
    const esc1 = e => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', esc1); window.addEventListener('hashchange', cerrar);
    bg.onclick = e => {
      if (e.target === bg || e.target.closest('[data-rk-pr-x]')) return cerrar();
      if (!e.target.closest('[data-rk-pr-ok]')) return;
      const marc = [...bg.querySelectorAll('[data-rk-pr]:checked')].map(i => i.dataset.rkPr.split(':').map(Number));
      App.guard(async () => { let n = 0; for (const [a, z] of items.entries()) { const cuales = marc.filter(m => m[0] === a).map(m => z.l[m[1]]); n += await agregarSugeridos(z.p.id, cuales); }
        cerrar(); App.toast(`Se agregaron ${n} riesgos en ${new Set(marc.map(m => m[0])).size} iniciativas`); App.render(); });
    };
  }

  /* ---------- pestaña de la iniciativa ---------- */
  const S = { sel: null, modo: 'antes' };
  function render(box, pid) {
    const p = App.byId('projects', pid); if (!p) return;
    const ro = !App.puedeRegistrar(), rs = lista(p);
    if (!rs.some(r => r.id === S.sel)) S.sel = (rs[0] || {}).id || null;
    const r = rs.find(x => x.id === S.sel) || null, R = resumen(p);
    const dots = (pp, ii) => rs.filter(activo).map(x => {
      const a = S.modo !== 'despues' && x.p === pp && x.i === ii ? `<span class="rk-dot inh ${x.id === S.sel ? 'sel' : ''}" data-rk-sel="${x.id}" title="${esc(x.titulo || '')}, antes de mitigar">${codigo(p, x)}</span>` : '';
      const d = S.modo !== 'antes' && x.rp === pp && x.ri === ii ? `<span class="rk-dot res ${x.id === S.sel ? 'sel' : ''}" data-rk-sel="${x.id}" title="${esc(x.titulo || '')}, después de mitigar">${codigo(p, x)}</span>` : '';
      return a + d; }).join('');
    const celdaSel = r && (S.modo === 'despues' ? [r.rp, r.ri] : [r.p, r.i]);
    const matriz = `<div class="rk-mz">${[5, 4, 3, 2, 1].map(pp => `<div class="rk-ax">${pp}</div>` + [1, 2, 3, 4, 5].map(ii => `<div class="rk-c ${nivelDe(pp * ii)[0]} ${celdaSel && celdaSel[0] === pp && celdaSel[1] === ii ? 'sel' : ''}" data-rk-celda="${pp},${ii}" title="Probabilidad ${pp} (${P_TXT[pp]}) × impacto ${ii} (${I_TXT[ii]}) = ${pp * ii}">${dots(pp, ii)}</div>`).join('')).join('')}
      <div></div>${[1, 2, 3, 4, 5].map(ii => `<div class="rk-ax">${ii}</div>`).join('')}</div>
      <div class="rk-ejes"><span>↑ Probabilidad</span><span>Impacto →</span></div>`;
    const pasos = (campo, v, txts) => `<span class="rk-esc" role="group">${[1, 2, 3, 4, 5].map(n => `<button class="${v >= n ? 'on' : ''}" data-rk-paso="${campo}:${n}" ${ro ? 'disabled' : ''} title="${n}, ${txts[n]}">${n}</button>`).join('')}<em>${v ? txts[v] : 'sin evaluar'}</em></span>`;
    const campo = (k, lbl, ph, multi) => `<div class="rk-f"><label>${lbl}</label>${ro ? `<span>${esc(r[k] || '—')}</span>` : multi ? `<textarea class="rk-in" data-rk-f="${k}" rows="2" placeholder="${ph}">${esc(r[k] || '')}</textarea>` : `<input class="rk-in" data-rk-f="${k}" value="${esc(r[k] || '')}" placeholder="${ph}">`}</div>`;
    const dos = (() => { const c = App.caseOf(pid); const f = c && c.moneda !== 'USD' ? Finanzas.calc(c) : null; return f && App.Avance ? App.Avance.dosAnios(f) : 0; })();
    const sugerido = r && Number(r.costo) > 0 && dos > 0 ? (q => (q >= 0.3 ? 5 : q >= 0.15 ? 4 : q >= 0.05 ? 3 : q >= 0.01 ? 2 : 1))(Number(r.costo) / dos) : null;
    const detalle = !r ? `<section class="t-card t-pad rk-det"><div class="t-vacio">${rs.length ? 'Elija un riesgo de la lista.' : `<b>Esta iniciativa aún no tiene riesgos identificados.</b><br>Empiece con «+ Riesgo»: le mostramos preguntas guía por categoría.${ro ? '' : '<br><button class="btn primary sm" data-rk="nuevo" style="margin-top:10px">+ Riesgo</button>'}`}</div></section>`
      : `<section class="t-card t-pad rk-det">
        <div class="rk-tit"><span class="rk-cod">${codigo(p, r)}</span>${ro ? `<b>${esc(r.titulo || '')}</b>` : `<input class="rk-in rk-titin" data-rk-f="titulo" value="${esc(r.titulo || '')}" placeholder="Qué puede pasar">`}${badge(val(r.p, r.i))}${val(r.rp, r.ri) ? ` <span class="faint">→</span> ${badge(val(r.rp, r.ri))}` : ''}</div>
        <div class="rk-f"><label>Categoría</label>${ro ? `<span>${esc(catLabel(r.categoria))}</span>` : `<select class="rk-in" data-rk-f="categoria">${CATS.map(([k, l]) => `<option value="${k}" ${r.categoria === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`}</div>
        ${campo('causa', 'Causa', 'Por qué podría pasar')}
        ${campo('consecuencia', 'Si pasa', 'Qué le pasa a la iniciativa', false)}
        <div class="rk-f"><label>Costo si pasa</label>${ro ? `<span>${r.costo ? esc(App.moneyShort(Number(r.costo))) : '—'}</span>` : `<span class="rk-costo"><input class="rk-in" data-rk-f="costo" inputmode="decimal" value="${r.costo ? esc(App.num(Number(r.costo))) : ''}" placeholder="Opcional: p. ej. 500M">${sugerido ? `<button class="t-lnk" data-rk-paso="i:${sugerido}">Usar impacto sugerido: ${sugerido}</button>` : dos ? '' : '<em class="faint">con el caso de negocio se sugiere el impacto</em>'}</span>`}</div>
        ${campo('disparador', 'Disparador', 'Qué señal avisa que está pasando')}
        <div class="rk-f"><label>Probabilidad</label>${pasos('p', r.p, P_TXT)}</div>
        <div class="rk-f"><label>Impacto</label>${pasos('i', r.i, I_TXT)}</div>
        <div class="rk-f"><label>Respuesta</label><span class="rk-chips">${RESP.map(([k, l]) => `<button class="rk-chip ${r.respuesta === k ? 'on' : ''}" data-rk-resp="${k}" ${ro ? 'disabled' : ''}>${l}</button>`).join('')}</span></div>
        <div class="rk-plan"><div class="rk-pt">Plan de acción</div>
          ${(r.acciones || []).map((a, k) => `<div class="rk-a ${a.hecha ? 'ok' : ''}"><input type="checkbox" data-rk-hecha="${k}" ${a.hecha ? 'checked' : ''} ${ro ? 'disabled' : ''} aria-label="Hecha">
            ${ro ? `<span class="t">${esc(a.texto || '')}</span>` : `<input class="rk-in t" data-rk-a="${k}:texto" value="${esc(a.texto || '')}" placeholder="Qué se va a hacer">`}
            ${ro ? `<span>${esc(a.responsable || '')}</span>` : `<input class="rk-in w" data-rk-a="${k}:responsable" value="${esc(a.responsable || '')}" placeholder="Responsable" list="rkPersonas">`}
            ${ro ? `<span>${esc(a.fecha || '')}</span>` : `<input class="rk-in f" type="date" data-rk-a="${k}:fecha" value="${esc(a.fecha || '')}">`}
            ${!a.hecha && a.fecha && a.fecha < hoy() ? '<b class="rk-venc">vencida</b>' : ''}
            ${ro ? '' : a.act_id ? '<span class="faint" title="Ya está en el cronograma">✓ en cronograma</span>' : `<button class="t-lnk" data-rk-crono="${k}">Pasar al cronograma</button>`}
            ${ro ? '' : `<button class="rk-x" data-rk-del-a="${k}" title="Quitar acción" aria-label="Quitar acción">✕</button>`}</div>`).join('') || '<div class="faint" style="font-size:13px">Sin acciones todavía.</div>'}
          ${ro ? '' : '<button class="t-lnk" data-rk="accion">+ Acción</button>'}</div>
        <div class="rk-f"><label>Después de mitigar</label><span class="rk-res">${pasos('rp', r.rp, P_TXT).replace('<span class="rk-esc"', '<span class="rk-esc pq"')} <span class="faint">×</span> ${pasos('ri', r.ri, I_TXT).replace('<span class="rk-esc"', '<span class="rk-esc pq"')}</span></div>
        <div class="rk-f"><label>Estado</label>${ro ? `<span>${esc(r.estado || 'Abierto')}</span>` : `<select class="rk-in" data-rk-f="estado">${ESTADOS.map(e => `<option ${(r.estado || 'Abierto') === e ? 'selected' : ''}>${e}</option>`).join('')}</select>`}</div>
        ${ro ? '' : '<div class="rk-pie"><button class="t-lnk rk-borrar" data-rk="borrar">Eliminar este riesgo</button></div>'}
      </section>`;
    const tabla = rs.length ? `<section class="t-card pf-tbl-card rk-lista"><div class="pf-wrap"><table class="pf-tbl"><thead><tr><th>Riesgo</th><th>Nivel <small>antes → después</small></th><th>Respuesta</th><th>Próxima acción</th><th>Responsable</th><th>Estado</th><th aria-hidden="true"></th></tr></thead><tbody>
      ${rs.map(x => { const pa = proxima(x), venc = pa && pa.fecha && pa.fecha < hoy(); return `<tr class="${x.id === S.sel ? 'rk-on' : ''} ${activo(x) ? '' : 'pf-inact'}" data-rk-sel="${x.id}"><td><b>${codigo(p, x)}</b> ${esc(x.titulo || 'Sin título')}<small class="rk-cat">${esc(catLabel(x.categoria))}</small></td>
        <td>${badge(val(x.p, x.i))}${val(x.rp, x.ri) ? ` → ${badge(val(x.rp, x.ri))}` : ''}</td><td>${esc((RESP.find(q => q[0] === x.respuesta) || ['', '—'])[1])}</td>
        <td class="${venc ? 'rk-venc' : ''}">${pa ? `${esc(pa.texto || '')}${pa.fecha ? `, ${venc ? 'vencida ' : ''}${esc(App.d.fmtShort(pa.fecha))}` : ''}` : '<span class="faint">—</span>'}</td><td>${esc((pa && pa.responsable) || '')}</td><td>${esc(x.estado || 'Abierto')}</td><td class="go" aria-hidden="true">›</td></tr>`; }).join('')}
      </tbody></table></div></section>` : '';
    box.innerHTML = `<div class="rk-bar vl-bar">
        <span class="kl"><span><b>${R.n}</b>riesgos activos</span><span title="Nivel actual: después de mitigar si ya se evaluó"><b class="${R.criticos ? 'r' : ''}">${R.criticos}</b>críticos hoy</span><span><b class="${R.vencidas ? 'r' : ''}">${R.vencidas}</b>acciones vencidas</span>${R.sinEvaluar ? `<span><b>${R.sinEvaluar}</b>sin evaluar</span>` : ''}</span><span class="sp"></span>
        <div class="seg" title="Qué puntos se ven en la matriz">${[['antes', 'Antes de mitigar'], ['despues', 'Después'], ['ambos', 'Ambos']].map(([k, l]) => `<button data-rk-modo="${k}" class="${S.modo === k ? 'on' : ''}">${l}</button>`).join('')}</div>${ro ? '' : '<button class="btn primary sm" data-rk="nuevo">+ Riesgo</button>'}</div>
      ${sugeridosHTML(p, ro)}
      <div class="rk-grid"><section class="t-card t-pad"><div class="rk-tt">${r && !ro ? `Haga clic en una celda para evaluar <b>${codigo(p, r)}</b> ${S.modo === 'despues' ? 'después de mitigar' : 'antes de mitigar'}` : 'Matriz de riesgos'}</div>${matriz}
        <div class="rk-ley"><span><i class="rk-dot inh"></i>antes de mitigar</span><span><i class="rk-dot res"></i>después (residual)</span></div></section>${detalle}</div>
      ${tabla}<datalist id="rkPersonas">${(App.S.people || []).map(u => `<option value="${esc(u.name)}">`).join('')}</datalist>`;

    // --- guardar ---
    const guardar = (fn, repintar = true) => { const l = JSON.parse(JSON.stringify(lista(App.byId('projects', pid)))); const x = l.find(q => q.id === S.sel); fn(l, x); return App.guard(async () => { await App.patch('projects', pid, { riesgos: l }); if (repintar) render(box, pid); }); };
    box.onclick = e => {
      const t = e.target;
      const md = t.closest('[data-rk-modo]'); if (md) { S.modo = md.dataset.rkModo; return render(box, pid); }
      const sl = t.closest('[data-rk-sel]'); if (sl && !t.closest('[data-rk-celda]') || sl && t.classList.contains('rk-dot')) { S.sel = sl.dataset.rkSel; if (S.modo === 'ambos') S.modo = 'antes'; return render(box, pid); }
      if (ro) return;
      const sg = t.closest('[data-rk-sug], [data-rk-sug-todos]');
      if (sg) { const l = sugerencias(App.byId('projects', pid)), cuales = sg.dataset.rkSug != null ? [l[+sg.dataset.rkSug]].filter(Boolean) : l;
        return App.guard(async () => { const n = await agregarSugeridos(pid, cuales); App.toast(n === 1 ? 'Riesgo agregado' : `Se agregaron ${n} riesgos`); S.sel = null; render(box, pid); }); }
      const cel = t.closest('[data-rk-celda]'); if (cel && r) { const [pp, ii] = cel.dataset.rkCelda.split(',').map(Number); return guardar((l, x) => { if (S.modo === 'despues') { x.rp = pp; x.ri = ii; } else { x.p = pp; x.i = ii; } }); }
      const ps = t.closest('[data-rk-paso]'); if (ps && r) { const [k, n] = ps.dataset.rkPaso.split(':'); return guardar((l, x) => { x[k] = Number(n); }); }
      const rp = t.closest('[data-rk-resp]'); if (rp && r) return guardar((l, x) => { x.respuesta = x.respuesta === rp.dataset.rkResp ? '' : rp.dataset.rkResp; });
      const hc = t.closest('[data-rk-hecha]'); if (hc && r) return guardar((l, x) => { x.acciones[+hc.dataset.rkHecha].hecha = hc.checked; });
      const da = t.closest('[data-rk-del-a]'); if (da && r) return guardar((l, x) => { x.acciones.splice(+da.dataset.rkDelA, 1); });
      const cr = t.closest('[data-rk-crono]'); if (cr && r) return pasarCronograma(pid, r, +cr.dataset.rkCrono, () => render(box, pid));
      const b = t.closest('[data-rk]'); if (!b) return;
      if (b.dataset.rk === 'nuevo') return nuevo(b, pid, id => { S.sel = id; S.modo = 'antes'; render(box, pid); });
      if (b.dataset.rk === 'accion') return guardar((l, x) => { x.acciones = x.acciones || []; x.acciones.push({ id: App.uid(), texto: '', responsable: '', fecha: '', hecha: false }); });
      if (b.dataset.rk === 'borrar') { if (!confirm(`¿Eliminar el riesgo «${r.titulo || 'sin título'}»?`)) return; return guardar(l => { l.splice(l.findIndex(q => q.id === S.sel), 1); S.sel = null; }); }
    };
    box.onchange = e => {
      if (ro || !r) return;
      const t = e.target;
      if (t.dataset.rkF) { let v = t.value; if (t.dataset.rkF === 'costo') { v = App.Hoja.parseQty(v); if (v == null) { App.toast('No entendí el costo: escriba p. ej. 500M o 1.200.000.000', true); return; } } return guardar((l, x) => { x[t.dataset.rkF] = v; }, ['categoria', 'estado', 'costo', 'titulo'].includes(t.dataset.rkF)); }
      if (t.dataset.rkA) { const [k, f] = t.dataset.rkA.split(':'); return guardar((l, x) => { x.acciones[+k][f] = t.value; }, f === 'fecha'); }
    };
  }

  function nuevo(anchor, pid, listo) {
    const p = App.openPop(anchor, `<div class="lbl">Nuevo riesgo, elija una pregunta guía o escriba el suyo</div>
      <div style="padding:0 10px 8px"><input class="fld" data-n="t" placeholder="Qué puede pasar, en una frase" style="width:100%"></div>
      <div class="rk-guia">${CATS.map(([k, l, qs]) => `<div class="rk-gc"><b>${l}</b>${qs.map(q => `<button class="rk-gq" data-cat="${k}">${esc(q)}</button>`).join('')}</div>`).join('')}</div>
      <div class="row" style="justify-content:flex-end;padding:6px 10px 10px"><button class="btn primary sm" data-n="ok">Crear riesgo</button></div>`, { width: 560 });
    let cat = 'financiero';
    p.onclick = e => {
      const q = e.target.closest('.rk-gq'); if (q) { cat = q.dataset.cat; const inp = p.querySelector('[data-n=t]'); inp.value = ''; inp.placeholder = 'Respuesta a: ' + q.textContent; inp.focus(); p.querySelectorAll('.rk-gq').forEach(x => x.classList.toggle('on', x === q)); return; }
      if (!e.target.closest('[data-n=ok]')) return;
      const titulo = p.querySelector('[data-n=t]').value.trim(); if (!titulo) { App.toast('Escriba qué puede pasar', true); return; }
      const r = { id: App.uid(), titulo: titulo.slice(0, 300), categoria: cat, p: 0, i: 0, rp: 0, ri: 0, respuesta: '', acciones: [], estado: 'Abierto', creado: hoy() };
      App.closePop(true);
      App.guard(async () => { await App.patch('projects', pid, { riesgos: lista(App.byId('projects', pid)).concat(r) }); listo(r.id); });
    };
    setTimeout(() => { const i = p.querySelector('[data-n=t]'); if (i) i.focus(); }, 30);
  }

  // Una acción del plan pasa al cronograma de la iniciativa como actividad
  function pasarCronograma(pid, r, k, listo) {
    const a = (r.acciones || [])[k]; if (!a || !(a.texto || '').trim()) return App.toast('Escriba primero la acción', true);
    const acts = App.S.activities.filter(x => x.project_id === pid), id = App.uid();
    const act = { id, name: `Riesgo: ${a.texto}`.slice(0, 500), responsable: a.responsable || null, inicio: a.fecha || null, fin: a.fecha || null, avance: 0, position: acts.reduce((m, x) => Math.max(m, x.position || 0), -1) + 1, notas: `Acción del plan del riesgo «${r.titulo}»` };
    App.guard(async () => {
      const res = await App.api('POST', '/api/plan/' + pid, { activities: { upsert: [act], remove: [] }, sections: { upsert: [], remove: [] }, registrar: true });
      if (res && res.activities) App.S.activities = App.S.activities.filter(x => x.project_id !== pid).concat(res.activities);
      const l = JSON.parse(JSON.stringify(lista(App.byId('projects', pid)))); const x = l.find(q => q.id === r.id); x.acciones[k].act_id = id;
      await App.patch('projects', pid, { riesgos: l });
      App.toast('Acción agregada al cronograma'); listo();
    });
  }

  /* ---------- vista del portafolio: todos los riesgos ---------- */
  function portafolioHTML(ps) {
    const todos = ps.flatMap(p => lista(p).filter(activo).map(r => ({ p, r, v: actual(r) })));
    const celda = (pp, ii) => todos.filter(x => (x.r.rp > 0 && x.r.ri > 0 ? x.r.rp === pp && x.r.ri === ii : x.r.p === pp && x.r.i === ii));
    const top = todos.filter(x => x.v).sort((a, b) => b.v - a.v).slice(0, 10);
    const sinRiesgos = ps.filter(p => !lista(p).length).length, sinEval = todos.filter(x => !x.v).length;
    return `<div class="rk-grid rk-port"><section class="t-card t-pad"><div class="rk-tt">Todos los riesgos activos, nivel actual (después de mitigar, si ya se evaluó)</div>
        <div class="rk-mz">${[5, 4, 3, 2, 1].map(pp => `<div class="rk-ax">${pp}</div>` + [1, 2, 3, 4, 5].map(ii => { const c = celda(pp, ii); return `<div class="rk-c ${nivelDe(pp * ii)[0]}" title="${esc(c.map(x => App.projectName(x.p) + ': ' + (x.r.titulo || '')).join('\n'))}">${c.length ? `<span class="rk-n">${c.length}</span>` : ''}</div>`; }).join('')).join('')}
        <div></div>${[1, 2, 3, 4, 5].map(ii => `<div class="rk-ax">${ii}</div>`).join('')}</div><div class="rk-ejes"><span>↑ Probabilidad</span><span>Impacto →</span></div>
        <div class="t-pie" style="padding:10px 0 0"><span class="t-tag">${todos.length} riesgos en ${ps.length - sinRiesgos} iniciativas${sinEval ? `, ${sinEval} sin evaluar` : ''}, ${sinRiesgos} iniciativas sin riesgos identificados</span></div></section>
      <section class="t-card pf-tbl-card"><div class="rk-tt" style="padding:14px 16px 0">Los 10 riesgos más altos</div><div class="pf-wrap"><table class="pf-tbl"><thead><tr><th>Iniciativa</th><th>Riesgo</th><th>Nivel</th><th>Próxima acción</th><th aria-hidden="true"></th></tr></thead><tbody>
        ${top.map(x => { const pa = proxima(x.r), venc = pa && pa.fecha && pa.fecha < hoy(); return `<tr data-rk-ir="${x.p.id}"><td class="pf-nm"><b>${esc(App.projectName(x.p))}</b></td><td>${esc(x.r.titulo || '')}</td><td>${badge(x.v)}</td><td class="${venc ? 'rk-venc' : ''}">${pa ? esc(pa.texto || '') + (pa.fecha ? `, ${esc(App.d.fmtShort(pa.fecha))}` : '') : (x.v >= 15 ? '<b class="rk-venc">sin plan</b>' : '<span class="faint">—</span>')}</td><td class="go" aria-hidden="true">›</td></tr>`; }).join('') || '<tr><td colspan="5"><div class="t-vacio">Aún no hay riesgos evaluados. Se identifican en la pestaña «Riesgos» de cada iniciativa.</div></td></tr>'}
      </tbody></table></div></section></div>`;
  }

  function seccion(main) {
    const ps = App.projectsSorted().filter(p => App.enAlcance(p) && !App.esEjemplo(p));
    const todos = ps.flatMap(p => lista(p).filter(activo).map(r => actual(r)));
    const crit = todos.filter(v => v >= 15).length, venc = ps.reduce((a, p) => a + lista(p).filter(activo).reduce((b, r) => b + vencidas(r).length, 0), 0);
    main.innerHTML = `<div class="pg-top"><button class="burger" data-act="burger" aria-label="Menú">☰</button><h1>Riesgos</h1>
      <div class="kl"><span><b>${todos.length}</b>riesgos activos</span><span><b class="${crit ? 'r' : ''}">${crit}</b>críticos</span><span><b class="${venc ? 'r' : ''}">${venc}</b>acciones vencidas</span></div><span class="sp"></span>${App.puedeRegistrar() && !App.esInvitado() ? (() => { const n = ps.filter(p => [1, 2].includes(fasePlan(p)) && !lista(p).filter(activo).length && sugerencias(p).length).length; return n ? `<button class="btn primary sm" data-rk-proponer title="Iniciativas en planeación y ejecución sin riesgos">Sugerir riesgos a ${n} iniciativa${n === 1 ? '' : 's'}</button>` : ''; })() : ''}</div>
      ${portafolioHTML(ps)}
      <div class="t-pie t-pie-row"><span class="t-tag">Clic en un riesgo abre los riesgos de esa iniciativa, con «Siguiente ›» pasa a los de la siguiente</span></div>`;
    main.onclick = e => { if (e.target.closest('.burger')) return App.toggleSide(); if (e.target.closest('[data-rk-proponer]')) return proponerTodos(e.target.closest('[data-rk-proponer]')); const ir = e.target.closest('[data-rk-ir]'); if (ir) App.go('#/proyectos/' + ir.dataset.rkIr + '/riesgos'); };
  }
  App.views.riesgos = { render: seccion };
  App.Riesgos = { render, alertas, resumen, actual, nivelDe, portafolioHTML, lista, sugerencias, agregarSugeridos, proponerTodos };
})();
