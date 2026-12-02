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

  /* ---------- pestaña de la iniciativa ----------
     Sigue el ciclo de la buena práctica (ISO 31000 / PMI): 1 qué puede pasar, 2 qué tan grave es,
     3 qué vamos a hacer, 4 seguimiento. Arriba, lo que hay que mirar hoy; abajo, la lista del más alto al más bajo.
     La matriz grande queda como «mapa de calor», para analizar o presentar. */
  const S = { abierto: null, mapa: false, sug: false, pid: null };
  const REVISION = 30; // días entre revisiones de riesgos
  const P_W = ['', 'Muy baja', 'Baja', 'Media', 'Alta', 'Casi segura'], I_W = ['', 'Mínimo', 'Menor', 'Moderado', 'Mayor', 'Grave'];
  const RESP_W = [['mitigar', 'Reducirlo'], ['transferir', 'Trasladarlo'], ['aceptar', 'Aceptarlo'], ['evitar', 'Evitarlo']];
  const EST_W = [['Abierto', 'Abierto'], ['En tratamiento', 'En tratamiento'], ['Materializado', 'Pasó'], ['Cerrado', 'Cerrado']];
  const GUIA = { cr: 'atender ya: plan con fecha y seguimiento semanal', a: 'plan de respuesta y seguimiento cercano', m: 'vigilar y revisar cada mes', b: 'aceptable: solo vigilar' };
  const SEM = { cr: 'Crítico', a: 'Alto', m: 'Medio', b: 'Bajo' };
  const ultRev = r => r.revisado || r.creado || null;
  const proxRev = r => (ultRev(r) ? App.d.add(ultRev(r), REVISION) : hoy());
  const duenoDe = r => r.dueno || ((r.acciones || []).find(a => a.responsable) || {}).responsable || '';
  const hace = f => { if (!f) return 'sin revisar'; const n = App.d.diff(f, hoy()); return n <= 0 ? 'revisado hoy' : n === 1 ? 'revisado ayer' : `revisado hace ${n} días`; };
  const atencion = r => activo(r) && actual(r) >= 10;
  function semaforo(r) {
    if (!activo(r)) return '<span class="rk-sem ok"><i></i>Cerrado</span>';
    const v = actual(r); if (!v) return '<span class="rk-sem nv"><i></i>Sin evaluar</span>';
    const [c] = nivelDe(v); return `<span class="rk-sem ${c}"><i></i>${SEM[c]}</span>`;
  }
  function tendencia(r) {
    if (!activo(r)) return r.estado === 'Cerrado' ? 'ya no aplica' : '';
    if (r.respuesta === 'aceptar') return 'se acepta y se vigila';
    const a = val(r.p, r.i), d = val(r.rp, r.ri);
    if (a && d && d < a) return `baja a ${SEM[nivelDe(d)[0]]} al cumplir el plan`;
    return a && !(r.acciones || []).length ? 'sin plan de respuesta' : '';
  }
  function accionHTML(r) {
    const pa = proxima(r);
    if (!pa) return r.respuesta === 'aceptar' ? `<span>Sin acción: se acepta y se vigila</span>${r.disparador ? `<small>señal: ${esc(r.disparador)}</small>` : ''}` : activo(r) && actual(r) >= 15 ? '<span>Falta definir qué se va a hacer</span><small class="r">crítico sin acciones</small>' : '<span class="faint">Sin acciones pendientes</span>';
    const venc = pa.fecha && pa.fecha < hoy(), n = pa.fecha ? App.d.diff(pa.fecha, hoy()) : 0;
    return `<span>${esc(pa.texto || 'Acción sin texto')}</span>${pa.fecha ? `<small class="${venc ? 'r' : ''}">${venc ? `vencida hace ${n} día${n === 1 ? '' : 's'}` : `vence ${esc(App.d.fmtShort(pa.fecha))}`}${pa.responsable ? ' · ' + esc(pa.responsable) : ''}</small>` : ''}`;
  }
  const ordenar = rs => rs.slice().sort((a, b) => (activo(b) - activo(a)) || (actual(b) - actual(a)) || String(a.titulo || '').localeCompare(String(b.titulo || '')));

  function render(box, pid) {
    const p = App.byId('projects', pid); if (!p) return;
    if (S.pid !== pid) { S.pid = pid; S.abierto = null; S.mapa = false; S.sug = false; }
    const ro = !App.puedeRegistrar(), rs = lista(p), act = rs.filter(activo);
    const nAt = act.filter(atencion).length, venc = act.reduce((a, r) => a + vencidas(r).length, 0), ok = rs.filter(r => !activo(r) || (actual(r) && actual(r) < 10)).length;
    const pr = act.map(proxRev).sort()[0] || null, prVenc = pr && pr < hoy();
    const sug = ro ? [] : sugerencias(p);
    const fila = r => `<div class="rk-row ${S.abierto === r.id ? 'on' : ''} ${activo(r) ? '' : 'off'}" data-rk-abrir="${r.id}"><div class="rk-nv">${semaforo(r)}<small>${esc(tendencia(r))}</small></div>
        <div class="rk-tx"><b>${esc(r.titulo || 'Sin título')}</b><small>${esc(catLabel(r.categoria))}${duenoDe(r) ? ' · dueño: ' + esc(duenoDe(r)) : ' · sin dueño'}</small></div>
        <div class="rk-ac">${accionHTML(r)}</div><div class="rk-st">${esc((EST_W.find(e => e[0] === (r.estado || 'Abierto')) || ['', r.estado])[1])}<small class="${activo(r) && proxRev(r) < hoy() ? 'r' : ''}">${activo(r) ? hace(ultRev(r)) : esc(App.d.fmtShort(r.revisado || r.creado || hoy()))}</small></div><span class="rk-chev" aria-hidden="true">${S.abierto === r.id ? '˄' : '˅'}</span></div>`;
    box.innerHTML = `<div class="rk-k">
        <div class="${nAt ? 'r' : ''}"><b>${nAt}</b><span>requieren atención<br>(nivel alto o crítico hoy)</span></div>
        <div class="${venc ? 'r' : ''}"><b>${venc}</b><span>acciones vencidas<br>de los planes de respuesta</span></div>
        <div class="${prVenc ? 'r' : ''}"><b>${pr ? esc(prVenc ? 'Atrasada' : App.d.fmtShort(pr)) : '—'}</b><span>${pr ? (prVenc ? `revisión de riesgos pendiente<br>(se revisan cada ${REVISION} días)` : `próxima revisión de riesgos<br>(cada ${REVISION} días)`) : 'próxima revisión<br>sin riesgos activos'}</span></div>
        <div class="ok"><b>${ok}</b><span>bajo control<br>(nivel medio, bajo o cerrado)</span></div></div>
      ${sug.length ? `<div class="rk-aviso"><span>Hay <b>${sug.length} riesgo${sug.length === 1 ? '' : 's'} sugerido${sug.length === 1 ? '' : 's'}</b> para esta iniciativa según su fase y su tema.</span><span class="sp"></span><button class="btn sm" data-rk-versug>${S.sug ? 'Ocultar' : 'Revisar sugeridos'}</button></div>${S.sug ? sugeridosHTML(p, ro) : ''}` : ''}
      <div class="rk-bar2"><h3>${rs.length ? 'Riesgos, del más alto al más bajo' : 'Riesgos'}</h3><span class="sp"></span>${act.length ? `<button class="btn sm" data-rk-mapa>${S.mapa ? 'Ocultar mapa de calor' : 'Ver mapa de calor'}</button>` : ''}${ro ? '' : '<button class="btn primary sm" data-rk="nuevo">+ Riesgo</button>'}</div>
      ${S.mapa ? mapaHTML(p) : ''}
      ${rs.length ? `<div class="rk-rows">${ordenar(rs).map(r => fila(r) + (S.abierto === r.id ? detalleHTML(p, r, ro) : '')).join('')}</div>`
        : `<div class="t-card t-pad"><div class="t-vacio"><b>Esta iniciativa aún no tiene riesgos identificados.</b><br>${sug.length ? 'Revise los sugeridos o empiece' : 'Empiece'} con «+ Riesgo»: le mostramos preguntas guía por categoría.</div></div>`}
      <datalist id="rkPersonas">${(App.S.people || []).map(u => `<option value="${esc(u.name)}">`).join('')}</datalist>`;

    const guardar = (id, fn, repintar = true) => { const l = JSON.parse(JSON.stringify(lista(App.byId('projects', pid)))); const x = l.find(q => q.id === id); if (!x) return; fn(l, x); return App.guard(async () => { await App.patch('projects', pid, { riesgos: l }); if (repintar) render(box, pid); }); };
    box.onclick = e => {
      const t = e.target;
      if (t.closest('[data-rk-mapa]')) { S.mapa = !S.mapa; return render(box, pid); }
      if (t.closest('[data-rk-versug]')) { S.sug = !S.sug; return render(box, pid); }
      const md = t.closest('[data-rk-mapa-sel]'); if (md) { S.abierto = md.dataset.rkMapaSel; return render(box, pid); }
      const ab = t.closest('[data-rk-abrir]'); if (ab) { S.abierto = S.abierto === ab.dataset.rkAbrir ? null : ab.dataset.rkAbrir; return render(box, pid); }
      if (ro) return;
      const sg = t.closest('[data-rk-sug], [data-rk-sug-todos]');
      if (sg) { const l = sugerencias(App.byId('projects', pid)), cuales = sg.dataset.rkSug != null ? [l[+sg.dataset.rkSug]].filter(Boolean) : l;
        return App.guard(async () => { const n = await agregarSugeridos(pid, cuales); App.toast(n === 1 ? 'Riesgo agregado' : `Se agregaron ${n} riesgos`); if (!sugerencias(App.byId('projects', pid)).length) S.sug = false; render(box, pid); }); }
      const det = t.closest('[data-rk-det]'); if (!det) { const b0 = t.closest('[data-rk=nuevo]'); if (b0) return nuevo(b0, pid, id => { S.abierto = id; render(box, pid); }); return; }
      const id = det.dataset.rkDet, r = lista(App.byId('projects', pid)).find(q => q.id === id); if (!r) return;
      const ps = t.closest('[data-rk-paso]'); if (ps) { const [k, n] = ps.dataset.rkPaso.split(':'); return guardar(id, (l, x) => { x[k] = Number(n); }); }
      const rp = t.closest('[data-rk-resp]'); if (rp) return guardar(id, (l, x) => { x.respuesta = x.respuesta === rp.dataset.rkResp ? '' : rp.dataset.rkResp; });
      const es = t.closest('[data-rk-est]'); if (es) return guardar(id, (l, x) => { x.estado = es.dataset.rkEst; x.revisado = hoy(); x.revisado_por = (App.S.me || {}).name || ''; });
      const hc = t.closest('[data-rk-hecha]'); if (hc) return guardar(id, (l, x) => { x.acciones[+hc.dataset.rkHecha].hecha = hc.checked; });
      const da = t.closest('[data-rk-del-a]'); if (da) return guardar(id, (l, x) => { x.acciones.splice(+da.dataset.rkDelA, 1); });
      const cr = t.closest('[data-rk-crono]'); if (cr) return pasarCronograma(pid, r, +cr.dataset.rkCrono, () => render(box, pid));
      if (t.closest('[data-rk-rev]')) return guardar(id, (l, x) => { x.revisado = hoy(); x.revisado_por = (App.S.me || {}).name || ''; }).then(() => App.toast('Riesgo marcado como revisado hoy'));
      const b = t.closest('[data-rk]'); if (!b) return;
      if (b.dataset.rk === 'accion') return guardar(id, (l, x) => { x.acciones = x.acciones || []; x.acciones.push({ id: App.uid(), texto: '', responsable: duenoDe(x), fecha: App.d.add(hoy(), 30), hecha: false }); });
      if (b.dataset.rk === 'borrar') { if (!confirm(`¿Eliminar el riesgo «${r.titulo || 'sin título'}»?`)) return; return guardar(id, l => { l.splice(l.findIndex(q => q.id === id), 1); S.abierto = null; }); }
    };
    box.onchange = e => {
      if (ro) return;
      const t = e.target, det = t.closest('[data-rk-det]'); if (!det) return; const id = det.dataset.rkDet;
      if (t.dataset.rkF) { let v = t.value; if (t.dataset.rkF === 'costo') { v = App.Hoja.parseQty(v); if (v == null) { App.toast('No entendí el costo: escriba p. ej. 500M o 1.200.000.000', true); return; } } return guardar(id, (l, x) => { x[t.dataset.rkF] = v; }, ['categoria', 'costo', 'titulo', 'dueno'].includes(t.dataset.rkF)); }
      if (t.dataset.rkA) { const [k, f] = t.dataset.rkA.split(':'); return guardar(id, (l, x) => { x.acciones[+k][f] = t.value; }, f === 'fecha'); }
    };
  }

  // El riesgo abierto, en los 4 pasos del ciclo
  function detalleHTML(p, r, ro) {
    const dos = (() => { const c = App.caseOf(p.id); const f = c && c.moneda !== 'USD' ? Finanzas.calc(c) : null; return f && App.Avance ? App.Avance.dosAnios(f) : 0; })();
    const sugI = Number(r.costo) > 0 && dos > 0 ? (q => (q >= 0.3 ? 5 : q >= 0.15 ? 4 : q >= 0.05 ? 3 : q >= 0.01 ? 2 : 1))(Number(r.costo) / dos) : null;
    const txt = (k, lbl, ph) => `<label class="rk-l">${lbl}</label>${ro ? `<p>${esc(r[k] || '—')}</p>` : `<textarea class="rk-in" data-rk-f="${k}" rows="2" placeholder="${ph}">${esc(r[k] || '')}</textarea>`}`;
    const opc = (campo, v, W) => `<div class="rk-opc">${[1, 2, 3, 4, 5].map(n => `<button class="${v === n ? 'on' : ''}" data-rk-paso="${campo}:${n}" ${ro ? 'disabled' : ''}>${W[n]}</button>`).join('')}</div>`;
    const v = val(r.p, r.i), vr = val(r.rp, r.ri), c = v ? nivelDe(v)[0] : null;
    const mini = `<div class="rk-mini" aria-hidden="true">${[5, 4, 3, 2, 1].map(pp => [1, 2, 3, 4, 5].map(ii => `<i class="${nivelDe(pp * ii)[0]} ${r.p === pp && r.i === ii ? 'x' : ''} ${r.rp === pp && r.ri === ii ? 'y' : ''}"></i>`).join('')).join('')}</div>`;
    return `<div class="rk-det2" data-rk-det="${r.id}">
      <div class="rk-paso"><h4><em>1</em>Qué puede pasar</h4>
        ${ro ? `<p><b>${esc(r.titulo || '')}</b></p>` : `<label class="rk-l">El riesgo, en una frase</label><input class="rk-in" data-rk-f="titulo" value="${esc(r.titulo || '')}">`}
        <label class="rk-l">Tipo</label>${ro ? `<p>${esc(catLabel(r.categoria))}</p>` : `<select class="rk-in" data-rk-f="categoria">${CATS.map(([k, l]) => `<option value="${k}" ${r.categoria === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`}
        ${txt('causa', 'Por qué podría pasar', 'La causa')}${txt('consecuencia', 'Si pasa', 'Qué le pasa a la iniciativa')}${txt('disparador', 'Señal de alerta', 'Qué avisa que está empezando a pasar')}</div>
      <div class="rk-paso"><h4><em>2</em>Qué tan grave es</h4>
        <label class="rk-l">Probabilidad de que pase</label>${opc('p', r.p, P_W)}
        <label class="rk-l">Impacto si pasa</label>${opc('i', r.i, I_W)}
        <label class="rk-l">Costo si pasa (opcional)</label>${ro ? `<p>${r.costo ? esc(App.moneyShort(Number(r.costo))) : '—'}</p>` : `<input class="rk-in" data-rk-f="costo" inputmode="decimal" value="${r.costo ? esc(App.num(Number(r.costo))) : ''}" placeholder="p. ej. 500M">${sugI && sugI !== r.i ? `<button class="t-lnk" data-rk-paso="i:${sugI}">Según el caso, el impacto sería «${I_W[sugI]}»: usarlo</button>` : ''}`}
        <div class="rk-res2">${mini}<div><label class="rk-l">Resultado</label>${v ? `<p><b>${SEM[c]}</b>: ${GUIA[c]}</p>` : '<p class="faint">Elija probabilidad e impacto</p>'}</div></div></div>
      <div class="rk-paso"><h4><em>3</em>Qué vamos a hacer</h4>
        <div class="rk-opc">${RESP_W.map(([k, l]) => `<button class="${r.respuesta === k ? 'on' : ''}" data-rk-resp="${k}" ${ro ? 'disabled' : ''}>${l}</button>`).join('')}</div>
        <label class="rk-l">Acciones</label>
        ${(r.acciones || []).map((a, k) => `<div class="rk-acc ${a.hecha ? 'ok' : ''}"><input type="checkbox" data-rk-hecha="${k}" ${a.hecha ? 'checked' : ''} ${ro ? 'disabled' : ''} aria-label="Hecha"><div class="rk-acc-c">
          ${ro ? `<span>${esc(a.texto || '')}</span><small>${esc(a.responsable || '')}${a.fecha ? ' · ' + esc(App.d.fmtShort(a.fecha)) : ''}</small>` : `<input class="rk-in" data-rk-a="${k}:texto" value="${esc(a.texto || '')}" placeholder="Qué se va a hacer"><div class="rk-acc-f"><input class="rk-in" data-rk-a="${k}:responsable" value="${esc(a.responsable || '')}" placeholder="Responsable" list="rkPersonas"><input class="rk-in" type="date" data-rk-a="${k}:fecha" value="${esc(a.fecha || '')}"></div>`}
          <div class="rk-acc-m">${!a.hecha && a.fecha && a.fecha < hoy() ? '<b class="r">vencida</b>' : ''}${ro ? '' : a.act_id ? '<span class="faint">✓ en el cronograma</span>' : `<button class="t-lnk" data-rk-crono="${k}">Pasar al cronograma</button>`}${ro ? '' : `<button class="t-lnk rk-q" data-rk-del-a="${k}">Quitar</button>`}</div></div></div>`).join('') || '<p class="faint">Sin acciones todavía.</p>'}
        ${ro ? '' : '<button class="t-lnk" data-rk="accion">+ Acción</button>'}
        ${r.respuesta && r.respuesta !== 'aceptar' ? `<label class="rk-l">Si se cumple el plan, la probabilidad queda</label>${opc('rp', r.rp, P_W)}<label class="rk-l">y el impacto</label>${opc('ri', r.ri, I_W)}${vr ? `<p>Queda en <b>${SEM[nivelDe(vr)[0]]}</b></p>` : ''}` : ''}</div>
      <div class="rk-paso"><h4><em>4</em>Seguimiento</h4>
        <label class="rk-l">Estado</label><div class="rk-opc">${EST_W.map(([k, l]) => `<button class="${(r.estado || 'Abierto') === k ? 'on' : ''}" data-rk-est="${k}" ${ro ? 'disabled' : ''}>${l}</button>`).join('')}</div>
        <label class="rk-l">Dueño del riesgo</label>${ro ? `<p>${esc(duenoDe(r) || '—')}</p>` : `<input class="rk-in" data-rk-f="dueno" value="${esc(r.dueno || '')}" placeholder="${esc(duenoDe(r) || 'Quién lo vigila')}" list="rkPersonas">`}
        <label class="rk-l">Última revisión</label><p>${ultRev(r) ? esc(App.d.fmtShort(ultRev(r))) + (r.revisado_por ? ', ' + esc(r.revisado_por) : r.revisado ? '' : ' (al crearlo)') : '—'}</p>
        ${activo(r) ? `<label class="rk-l">Próxima revisión</label><p class="${proxRev(r) < hoy() ? 'r' : ''}">${esc(App.d.fmtShort(proxRev(r)))}${proxRev(r) < hoy() ? ', atrasada' : ''}</p>` : ''}
        ${ro ? '' : '<button class="btn sm" data-rk-rev>Marcar revisado hoy</button><button class="t-lnk rk-borrar" data-rk="borrar">Eliminar este riesgo</button>'}</div>
    </div>`;
  }
  // Mapa de calor de la iniciativa: dónde queda cada riesgo hoy (después de mitigar, si ya se evaluó)
  function mapaHTML(p) {
    const act = lista(p).filter(activo).filter(r => actual(r));
    const pos = r => (r.rp > 0 && r.ri > 0 ? [r.rp, r.ri] : [r.p, r.i]);
    return `<div class="t-card t-pad rk-mapa"><div class="rk-tt">Mapa de calor: dónde está cada riesgo hoy</div><div class="rk-mz">${[5, 4, 3, 2, 1].map(pp => `<div class="rk-ax">${P_W[pp]}</div>` + [1, 2, 3, 4, 5].map(ii => `<div class="rk-c ${nivelDe(pp * ii)[0]}">${act.filter(r => { const [a, b] = pos(r); return a === pp && b === ii; }).map(r => `<span class="rk-dot inh" data-rk-mapa-sel="${r.id}" title="${esc(r.titulo || '')}">${codigo(p, r)}</span>`).join('')}</div>`).join('')).join('')}
      <div></div>${[1, 2, 3, 4, 5].map(ii => `<div class="rk-ax">${I_W[ii]}</div>`).join('')}</div><div class="rk-ejes"><span>↑ Probabilidad</span><span>Impacto →</span></div></div>`;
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

  // Página de Riesgos: primero lo que requiere atención en todo el portafolio
  const SP = { todos: false, mapa: false };
  function seccion(main) {
    const ps = App.projectsSorted().filter(p => App.enAlcance(p) && !App.esEjemplo(p));
    const todos = ps.flatMap(p => lista(p).filter(activo).map(r => ({ p, r, v: actual(r) }))).sort((a, b) => b.v - a.v || App.projectName(a.p).localeCompare(App.projectName(b.p)));
    const at = todos.filter(x => x.v >= 10), resto = todos.filter(x => x.v < 10);
    const venc = todos.reduce((a, x) => a + vencidas(x.r).length, 0);
    const sinRev = ps.filter(p => lista(p).filter(activo).some(r => proxRev(r) < hoy())).length;
    const sinR = ps.filter(p => [1, 2].includes(fasePlan(p)) && !lista(p).filter(activo).length);
    const puede = App.puedeRegistrar() && !App.esInvitado(), nSug = puede ? sinR.filter(p => sugerencias(p).length).length : 0;
    const fila = x => `<div class="rk-row rk-prow" data-rk-ir="${x.p.id}" data-rk-r="${x.r.id}"><div class="rk-nv">${semaforo(x.r)}<small>${esc(tendencia(x.r))}</small></div>
      <div class="rk-ini"><b>${esc(App.projectName(x.p))}</b><small>${(f => (f ? 'Fase ' + f : ''))(fasePlan(x.p))}</small></div>
      <div class="rk-tx"><b>${esc(x.r.titulo || 'Sin título')}</b><small>${esc(catLabel(x.r.categoria))}${duenoDe(x.r) ? ' · dueño: ' + esc(duenoDe(x.r)) : ' · sin dueño'}</small></div>
      <div class="rk-ac">${accionHTML(x.r)}</div><div class="rk-st">${esc((EST_W.find(e => e[0] === (x.r.estado || 'Abierto')) || ['', x.r.estado])[1])}<small class="${proxRev(x.r) < hoy() ? 'r' : ''}">${hace(ultRev(x.r))}</small></div><span class="rk-chev" aria-hidden="true">›</span></div>`;
    main.innerHTML = `<div class="pg-top"><button class="burger" data-act="burger" aria-label="Menú">☰</button><h1>Riesgos del portafolio</h1><span class="sp"></span></div>
      <div class="rk-k">
        <div class="${at.length ? 'r' : ''}"><b>${at.length}</b><span>riesgos requieren atención<br>en ${new Set(at.map(x => x.p.id)).size} iniciativa${new Set(at.map(x => x.p.id)).size === 1 ? '' : 's'}</span></div>
        <div class="${venc ? 'r' : ''}"><b>${venc}</b><span>acciones vencidas<br>de los planes de respuesta</span></div>
        <div class="${sinRev ? 'r' : ''}"><b>${sinRev}</b><span>iniciativas con riesgos<br>sin revisar hace más de ${REVISION} días</span></div>
        <div><b>${sinR.length}</b><span>iniciativas en Fase 1 y 2<br>sin riesgos identificados</span></div></div>
      ${nSug ? `<div class="rk-aviso"><span><b>${nSug} iniciativa${nSug === 1 ? '' : 's'}</b> en planeación o ejecución aún no tiene${nSug === 1 ? '' : 'n'} riesgos.</span><span class="sp"></span><button class="btn sm" data-rk-proponer>Sugerir riesgos</button></div>` : ''}
      <div class="rk-bar2"><h3>Lo que requiere atención</h3><span class="sp"></span>${todos.length ? `<button class="btn sm" data-rk-pmapa>${SP.mapa ? 'Ocultar mapa de calor' : 'Ver mapa de calor'}</button>` : ''}</div>
      ${SP.mapa ? portafolioHTML(ps) : ''}
      <div class="rk-rows">${at.length ? at.map(fila).join('') : '<div class="t-card t-pad"><div class="t-vacio">Ningún riesgo en nivel alto o crítico. 👌</div></div>'}</div>
      ${resto.length ? `<button class="rk-mas" data-rk-todos>${SP.todos ? 'Ocultar' : 'Ver'} los ${resto.length} riesgos medios, bajos o sin evaluar ${SP.todos ? '˄' : '˅'}</button>${SP.todos ? `<div class="rk-rows">${resto.map(fila).join('')}</div>` : ''}` : ''}`;
    main.onclick = e => {
      if (e.target.closest('.burger')) return App.toggleSide();
      if (e.target.closest('[data-rk-proponer]')) return proponerTodos(e.target.closest('[data-rk-proponer]'));
      if (e.target.closest('[data-rk-pmapa]')) { SP.mapa = !SP.mapa; return seccion(main); }
      if (e.target.closest('[data-rk-todos]')) { SP.todos = !SP.todos; return seccion(main); }
      const ir = e.target.closest('[data-rk-ir]'); if (ir) { if (ir.dataset.rkR) { S.pid = ir.dataset.rkIr; S.abierto = ir.dataset.rkR; S.mapa = false; S.sug = false; } App.go('#/proyectos/' + ir.dataset.rkIr + '/riesgos'); }
    };
  }
  App.views.riesgos = { render: seccion };
  App.Riesgos = { render, alertas, resumen, actual, nivelDe, portafolioHTML, lista, sugerencias, agregarSugeridos, proponerTodos };
})();
