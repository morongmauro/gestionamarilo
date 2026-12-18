/* ============================================================
   RIESGOS DE CADA INICIATIVA
   Identificar (con preguntas guía), evaluar en la matriz de
   probabilidad × impacto (antes y después de mitigar), responder
   (mitigar, transferir, aceptar, evitar) con un plan de acciones,
   y vigilar: lo crítico sin plan aparece en el Tablero, en el
   Portafolio y en el comité. Cada riesgo se ata a una parte de la
   iniciativa (en general, una fase, una etapa o una actividad del
   cronograma) y a un área responsable; no lleva fechas ni personas.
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
  const proxima = r => (r.acciones || []).find(a => !a.hecha && (a.texto || '').trim()) || null;
  // A qué parte de la iniciativa se ata el riesgo: '' (en general), 'fase:2', 'sec:<id de etapa>' o 'act:<id de actividad>'
  const secsDe = pid => (App.S.sections || []).filter(x => x.project_id === pid).sort((a, b) => (a.position || 0) - (b.position || 0));
  function vinculoTxt(p, r) {
    const v = String(r.vinculo || ''), [k, id] = [v.split(':')[0], v.slice(v.indexOf(':') + 1)];
    if (k === 'fase') return 'Fase ' + id;
    if (k === 'sec') { const x = (App.S.sections || []).find(q => q.id === id); return x ? 'Etapa: ' + x.name : 'General'; }
    if (k === 'act') { const x = App.S.activities.find(q => q.id === id); return x ? 'Actividad: ' + x.name : 'General'; }
    return 'General';
  }
  // Áreas conocidas: las de los riesgos ya escritos, el área de cada iniciativa y las áreas de su equipo (no nombres de personas)
  function areas() {
    const s = new Set(), add = x => { x = String(x || '').trim(); if (x && x.length <= 60) s.add(x); };
    App.S.projects.forEach(p => { lista(p).forEach(r => add(r.area)); add(p.area); (p.miembros || []).forEach(m => add(m && m.area)); });
    return [...s].sort((a, b) => a.localeCompare(b, 'es'));
  }
  const subTxt = (p, r) => [catLabel(r.categoria), vinculoTxt(p, r), (r.area || '').trim() || 'sin área'].join(' · ');
  const badge = v => { if (!v) return '<span class="faint">sin evaluar</span>'; const [c, t] = nivelDe(v); return `<span class="rk-niv ${c}">${t} ${v}</span>`; };

  // Señales para el Tablero, el Portafolio y el comité
  function alertas(p) {
    const out = [];
    lista(p).filter(activo).forEach(r => {
      if (actual(r) >= 15 && !(r.acciones || []).some(a => !a.hecha)) out.push({ sev: 3, txt: `Riesgo crítico sin plan: ${r.titulo || 'sin título'}`, href: `#/proyectos/${p.id}/riesgos` });
    });
    return out;
  }
  function resumen(p) {
    const l = lista(p).filter(activo);
    return { n: l.length, criticos: l.filter(r => actual(r) >= 15).length, altos: l.filter(r => actual(r) >= 10 && actual(r) < 15).length, sinEvaluar: l.filter(r => !val(r.p, r.i)).length };
  }

  /* ---------- Riesgos sugeridos según la fase y el tema de cada iniciativa ----------
     Para las iniciativas en planeación (Fase 1) y ejecución (Fase 2). Salen de su fase, de lo que dice su nombre
     y su frase, de su caso y de su cronograma. Son una propuesta: nada se agrega hasta que alguien lo acepta. */
  function fasePlan(p) { const ec = App.estadoCol(); return window.Fases && ec ? Fases.clasificar(((p.props || {})[ec.id]) || '') : null; }
  function sugerencias(p) {
    const caso = App.caseOf(p.id), pl = App.planOf(p.id);
    return RiesgosReglas.sugerir({ fase: fasePlan(p), texto: [App.projectName(p), p.frase || '', p.area || ''].join(' '), conCaso: !!caso,
      nActs: pl.acts.length, atrasadas: pl.atrasadas, existentes: lista(p).map(r => r.titulo) });
  }
  // Un riesgo sugerido, listo para guardar (evaluado antes de mitigar y con una acción), atado a la fase actual de la iniciativa
  function armar(p, s) {
    const r = RiesgosReglas.armar(s, { id: App.uid(), accionId: App.uid(), hoy: hoy() });
    const f = fasePlan(p); if ([1, 2, 3].includes(f)) r.vinculo = 'fase:' + f;
    return r;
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
    bg.innerHTML = `<div class="login-card rk-prop"><h1>Riesgos sugeridos</h1><p>${items.length} iniciativa${items.length === 1 ? '' : 's'} en planeación o ejecución sin riesgos. Desmarque lo que no aplique y agregue el resto: quedan abiertos, evaluados antes de mitigar, con una acción y atados a la fase de la iniciativa.</p>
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
     3 qué vamos a hacer, 4 a qué parte se ata y qué área lo atiende.
     Arriba, una línea con las cifras y la barra de filtros (la misma del Portafolio); debajo, la lista del más alto al más bajo.
     La matriz grande queda como «mapa de calor», para analizar o presentar. */
  const S = { abierto: null, mapa: false, sug: false, pid: null, q: '', nivel: '', vinc: '', area: '', estado: 'activos', grupo: '' };
  const P_W = ['', 'Muy baja', 'Baja', 'Media', 'Alta', 'Casi segura'], I_W = ['', 'Mínimo', 'Menor', 'Moderado', 'Mayor', 'Grave'];
  const RESP_W = [['mitigar', 'Reducirlo'], ['transferir', 'Trasladarlo'], ['aceptar', 'Aceptarlo'], ['evitar', 'Evitarlo']];
  const EST_W = [['Abierto', 'Abierto'], ['En tratamiento', 'En tratamiento'], ['Materializado', 'Pasó'], ['Cerrado', 'Cerrado']];
  const GUIA = { cr: 'atender ya: plan de respuesta y seguimiento semanal', a: 'plan de respuesta y seguimiento cercano', m: 'vigilar y revisar cada mes', b: 'aceptable: solo vigilar' };
  const SEM = { cr: 'Crítico', a: 'Alto', m: 'Medio', b: 'Bajo' };
  const atencion = r => activo(r) && actual(r) >= 10;
  const estTxt = r => (EST_W.find(e => e[0] === (r.estado || 'Abierto')) || ['', r.estado])[1];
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
    const pa = proxima(r), n = (r.acciones || []).filter(a => !a.hecha && (a.texto || '').trim()).length;
    if (!pa) return r.respuesta === 'aceptar' ? `<span>Sin acción: se acepta y se vigila</span>${r.disparador ? `<small>señal: ${esc(r.disparador)}</small>` : ''}` : activo(r) && actual(r) >= 15 ? '<span>Falta definir qué se va a hacer</span><small class="r">crítico sin acciones</small>' : '<span class="faint">Sin acciones pendientes</span>';
    return `<span>${esc(pa.texto)}</span>${n > 1 ? `<small>y ${n - 1} acción${n - 1 === 1 ? '' : 'es'} más</small>` : ''}`;
  }
  const ordenar = rs => rs.slice().sort((a, b) => (activo(b) - activo(a)) || (actual(b) - actual(a)) || String(a.titulo || '').localeCompare(String(b.titulo || '')));
  const NIVELES = [['', 'Todos'], ['at', 'Requieren atención'], ['cr', 'Crítico'], ['a', 'Alto'], ['m', 'Medio'], ['b', 'Bajo'], ['nv', 'Sin evaluar']];
  const ESTADOS_F = [['activos', 'Activos'], ['todos', 'Todos'], ['cerrados', 'Cerrados']];
  const GRUPOS_F = [['', 'Sin agrupar'], ['vinc', 'Por parte de la iniciativa'], ['area', 'Por área'], ['cat', 'Por tipo']];
  const nivelK = r => (actual(r) ? nivelDe(actual(r))[0] : 'nv');

  function render(box, pid) {
    const p = App.byId('projects', pid); if (!p) return;
    if (S.pid !== pid) Object.assign(S, { pid, abierto: null, mapa: false, sug: false, q: '', nivel: '', vinc: '', area: '', estado: 'activos', grupo: '' });
    const ro = !App.puedeRegistrar(), rs = lista(p), act = rs.filter(activo);
    const nAt = act.filter(atencion).length, ok = act.filter(r => actual(r) && actual(r) < 10).length, nv = act.filter(r => !actual(r)).length, cer = rs.length - act.length;
    const sug = ro ? [] : sugerencias(p), ia = App.esAdmin() && App.ArmarIA;
    // Filtros
    const nq = App.norm ? App.norm(S.q) : S.q.toLowerCase(), nrm = t => (App.norm ? App.norm(t) : String(t).toLowerCase());
    const vis = ordenar(rs).filter(r => (S.estado === 'todos' || (S.estado === 'cerrados' ? !activo(r) : activo(r)))
      && (!S.nivel || (S.nivel === 'at' ? atencion(r) : nivelK(r) === S.nivel))
      && (!S.vinc || (S.vinc === 'gen' ? !r.vinculo : r.vinculo === S.vinc))
      && (!S.area || (S.area === '-' ? !(r.area || '').trim() : (r.area || '').trim() === S.area))
      && (!S.q || nrm([r.titulo, r.causa, r.consecuencia, r.area, vinculoTxt(p, r), ...(r.acciones || []).map(a => a.texto)].join(' ')).includes(nq)));
    const vincs = [...new Set(rs.map(r => r.vinculo || 'gen'))], ars = [...new Set(rs.map(r => (r.area || '').trim() || '-'))];
    const vincNom = v => (v === 'gen' ? 'General' : vinculoTxt(p, { vinculo: v }));
    const FIL = {
      nivel: ['Nivel', NIVELES], estado: ['Estado', ESTADOS_F], grupo: ['Agrupar', GRUPOS_F],
      vinc: ['Parte', [['', 'Todas'], ...vincs.map(v => [v, vincNom(v)])]],
      area: ['Área', [['', 'Todas'], ...ars.map(a => [a, a === '-' ? 'Sin área' : a])]],
    };
    const fv = k => (FIL[k][1].find(o => o[0] === S[k]) || FIL[k][1][0])[1];
    const dflt = { estado: 'activos' };
    const fdd = (k, extra) => App.fdd(k, FIL[k][0], fv(k), Object.assign({ on: (S[k] || '') !== (dflt[k] || ''), attr: 'data-rkf' }, extra || {}));
    const fila = r => `<div class="rk-row ${S.abierto === r.id ? 'on' : ''} ${activo(r) ? '' : 'off'}" data-rk-abrir="${r.id}"><div class="rk-nv">${semaforo(r)}<small>${esc(tendencia(r))}</small></div>
        <div class="rk-tx"><b>${esc(r.titulo || 'Sin título')}</b><small>${esc(subTxt(p, r))}</small></div>
        <div class="rk-ac">${accionHTML(r)}</div><div class="rk-st">${esc(estTxt(r))}</div><span class="rk-chev" aria-hidden="true">${S.abierto === r.id ? '˄' : '˅'}</span></div>${S.abierto === r.id ? detalleHTML(p, r, ro) : ''}`;
    const clave = r => (S.grupo === 'vinc' ? vinculoTxt(p, r) : S.grupo === 'area' ? ((r.area || '').trim() || 'Sin área') : catLabel(r.categoria));
    const cuerpo = !S.grupo ? vis.map(fila).join('') : [...new Set(vis.map(clave))].map(g => { const l = vis.filter(r => clave(r) === g); return `<div class="rk-grp"><b>${esc(g)}</b><small>${l.length}</small></div>${l.map(fila).join('')}`; }).join('');
    // Fila 2: qué parte de Riesgos se ve. Fila 3: cifras y una barra (filtros a la izquierda, acciones a la derecha).
    const ver = S.sug && sug.length ? 'sug' : S.mapa && act.length ? 'mapa' : 'lista';
    const segR = App.seg('Ver', [['lista', 'Lista'], act.length ? ['mapa', 'Mapa de calor'] : null, sug.length ? ['sug', 'Sugeridos', ` <span class="n">${sug.length}</span>`] : null].filter(Boolean), ver, 'data-rk-ver');
    box.innerHTML = `${segR}<div class="kl pf-kl rk-kl"><span><b class="${nAt ? 'r' : ''}">${nAt}</b>requieren atención (alto o crítico)</span><span><b>${ok}</b>bajo control</span>${nv ? `<span><b>${nv}</b>sin evaluar</span>` : ''}${cer ? `<span><b>${cer}</b>cerrados</span>` : ''}</div>
      <div class="pf-bar pf-bar-f rk-barf"><label class="search"><span>⌕</span><input data-rk-q type="search" placeholder="Buscar riesgo, acción o área…" aria-label="Buscar riesgo" value="${esc(S.q)}"></label>
        ${fdd('nivel')}${vincs.length > 1 ? fdd('vinc') : ''}${ars.length > 1 ? fdd('area') : ''}${fdd('estado')}
        ${fdd('grupo')}<span class="sp"></span>
        ${ia ? '<button class="fdd fsw" data-rk-ia title="Proponer riesgos con IA, con lo que el portafolio sabe de esta iniciativa"><span class="tag-ia">IA</span> Proponer</button>' : ''}
        ${ro ? '' : '<button class="btn primary sm" data-rk="nuevo">+ Riesgo</button>'}</div>
      ${ver === 'sug' ? sugeridosHTML(p, ro) : ''}
      ${ver === 'mapa' ? mapaHTML(p) : ''}
      ${ver === 'sug' ? '' : rs.length ? (vis.length ? `<div class="rk-rows">${cuerpo}</div>` : '<div class="t-vacio rk-vacio">Ningún riesgo cumple estos filtros.</div>')
        : `<div class="t-vacio rk-vacio"><b>Esta iniciativa aún no tiene riesgos identificados.</b><br>${sug.length ? 'Revise los «Sugeridos» o empiece' : 'Empiece'} con «+ Riesgo»: le mostramos preguntas guía por tipo.</div>`}
      <datalist id="rkAreas">${areas().map(a => `<option value="${esc(a)}">`).join('')}</datalist>`;

    const guardar = (id, fn, repintar = true) => { const l = JSON.parse(JSON.stringify(lista(App.byId('projects', pid)))); const x = l.find(q => q.id === id); if (!x) return; fn(l, x); return App.guard(async () => { await App.patch('projects', pid, { riesgos: l }); if (repintar) render(box, pid); }); };
    const q = box.querySelector('[data-rk-q]');
    q.oninput = () => { S.q = q.value; const pos = q.selectionStart; render(box, pid); const n = box.querySelector('[data-rk-q]'); n.focus(); n.setSelectionRange(pos, pos); };
    box.onclick = e => {
      const t = e.target;
      const fb = t.closest('[data-rkf]'); if (fb) { const k = fb.dataset.rkf; return App.fddLista(fb, { titulo: FIL[k][0], ops: FIL[k][1].map(([v, tx]) => ({ v, t: tx })), sel: S[k] || '', buscar: FIL[k][1].length > 10, onPick: v => { S[k] = v; render(box, pid); } }); }
      const vr = t.closest('[data-rk-ver]'); if (vr) { const v = vr.dataset.rkVer; S.mapa = v === 'mapa'; S.sug = v === 'sug'; return render(box, pid); }
      if (t.closest('[data-rk-mapa]')) { S.mapa = !S.mapa; return render(box, pid); }
      if (t.closest('[data-rk-versug]')) { S.sug = !S.sug; return render(box, pid); }
      if (t.closest('[data-rk-ia]')) return App.ArmarIA.abrir('riesgos', pid);
      const md = t.closest('[data-rk-mapa-sel]'); if (md) { S.abierto = md.dataset.rkMapaSel; return render(box, pid); }
      const ab = t.closest('[data-rk-abrir]'); if (ab) { S.abierto = S.abierto === ab.dataset.rkAbrir ? null : ab.dataset.rkAbrir; return render(box, pid); }
      if (ro) return;
      const sg = t.closest('[data-rk-sug], [data-rk-sug-todos]');
      if (sg) { const l = sugerencias(App.byId('projects', pid)), cuales = sg.dataset.rkSug != null ? [l[+sg.dataset.rkSug]].filter(Boolean) : l;
        return App.guard(async () => { const n = await agregarSugeridos(pid, cuales); App.toast(n === 1 ? 'Riesgo agregado' : `Se agregaron ${n} riesgos`); if (!sugerencias(App.byId('projects', pid)).length) S.sug = false; render(box, pid); }); }
      const det = t.closest('[data-rk-det]'); if (!det) { const b0 = t.closest('[data-rk=nuevo]'); if (b0) return nuevo(b0, pid, id => { S.abierto = id; S.estado = 'activos'; render(box, pid); }); return; }
      const id = det.dataset.rkDet, r = lista(App.byId('projects', pid)).find(x => x.id === id); if (!r) return;
      const ps = t.closest('[data-rk-paso]'); if (ps) { const [k, n] = ps.dataset.rkPaso.split(':'); return guardar(id, (l, x) => { x[k] = Number(n); }); }
      const rp = t.closest('[data-rk-resp]'); if (rp) return guardar(id, (l, x) => { x.respuesta = x.respuesta === rp.dataset.rkResp ? '' : rp.dataset.rkResp; });
      const es = t.closest('[data-rk-est]'); if (es) return guardar(id, (l, x) => { x.estado = es.dataset.rkEst; x.revisado = hoy(); x.revisado_por = (App.S.me || {}).name || ''; });
      const hc = t.closest('[data-rk-hecha]'); if (hc) return guardar(id, (l, x) => { x.acciones[+hc.dataset.rkHecha].hecha = hc.checked; });
      const da = t.closest('[data-rk-del-a]'); if (da) return guardar(id, (l, x) => { x.acciones.splice(+da.dataset.rkDelA, 1); });
      const cr = t.closest('[data-rk-crono]'); if (cr) return pasarCronograma(pid, r, +cr.dataset.rkCrono, () => render(box, pid));
      const b = t.closest('[data-rk]'); if (!b) return;
      if (b.dataset.rk === 'accion') return guardar(id, (l, x) => { x.acciones = x.acciones || []; x.acciones.push({ id: App.uid(), texto: '', hecha: false }); });
      if (b.dataset.rk === 'borrar') { if (!confirm(`¿Eliminar el riesgo «${r.titulo || 'sin título'}»?`)) return; return guardar(id, l => { l.splice(l.findIndex(x => x.id === id), 1); S.abierto = null; }); }
    };
    box.onchange = e => {
      if (ro) return;
      const t = e.target, det = t.closest('[data-rk-det]'); if (!det) return; const id = det.dataset.rkDet;
      if (t.dataset.rkF) { let v = t.value; if (t.dataset.rkF === 'costo') { v = App.Hoja.parseQty(v); if (v == null) { App.toast('No entendí el costo: escriba p. ej. 500M o 1.200.000.000', true); return; } } if (t.dataset.rkF === 'area') v = v.trim().slice(0, 80); return guardar(id, (l, x) => { x[t.dataset.rkF] = v; }, ['categoria', 'costo', 'titulo', 'area', 'vinculo'].includes(t.dataset.rkF)); }
      if (t.dataset.rkA) { const [k, f] = t.dataset.rkA.split(':'); return guardar(id, (l, x) => { x.acciones[+k][f] = t.value; }, false); }
    };
  }

  // Opciones de «A qué parte de la iniciativa aplica»: en general, una fase, una etapa o una actividad del cronograma
  function vinculoSel(p, r) {
    const secs = secsDe(p.id), acts = App.actsOf(p.id).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0)), v = r.vinculo || '';
    const o = (val, t) => `<option value="${esc(val)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`;
    return `<select class="rk-in" data-rk-f="vinculo">${o('', 'La iniciativa en general')}
      <optgroup label="Una fase">${[1, 2, 3].map(f => o('fase:' + f, window.Fases ? Fases.deId(f).nombre : 'Fase ' + f)).join('')}</optgroup>
      ${secs.length ? `<optgroup label="Una etapa del cronograma">${secs.map(x => o('sec:' + x.id, x.name || 'Etapa')).join('')}</optgroup>` : ''}
      ${acts.length ? `<optgroup label="Una actividad del cronograma">${acts.map(x => o('act:' + x.id, x.name || 'Actividad')).join('')}</optgroup>` : ''}</select>`;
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
          ${ro ? `<span>${esc(a.texto || '')}</span>` : `<input class="rk-in" data-rk-a="${k}:texto" value="${esc(a.texto || '')}" placeholder="Qué se va a hacer">`}
          ${ro ? '' : `<div class="rk-acc-m">${a.act_id ? '<span class="faint">✓ en el cronograma</span>' : `<button class="t-lnk" data-rk-crono="${k}">Pasar al cronograma</button>`}<button class="t-lnk rk-q" data-rk-del-a="${k}">Quitar</button></div>`}</div></div>`).join('') || '<p class="faint">Sin acciones todavía.</p>'}
        ${ro ? '' : '<button class="t-lnk" data-rk="accion">+ Acción</button>'}
        ${r.respuesta && r.respuesta !== 'aceptar' ? `<label class="rk-l">Si se cumple el plan, la probabilidad queda</label>${opc('rp', r.rp, P_W)}<label class="rk-l">y el impacto</label>${opc('ri', r.ri, I_W)}${vr ? `<p>Queda en <b>${SEM[nivelDe(vr)[0]]}</b></p>` : ''}` : ''}</div>
      <div class="rk-paso"><h4><em>4</em>Dónde y quién lo atiende</h4>
        <label class="rk-l">Aplica a</label>${ro ? `<p>${esc(vinculoTxt(p, r))}</p>` : vinculoSel(p, r)}
        <label class="rk-l">Área responsable</label>${ro ? `<p>${esc((r.area || '').trim() || '—')}</p>` : `<input class="rk-in" data-rk-f="area" value="${esc(r.area || '')}" placeholder="p. ej. Comercial, TI, Cartera" list="rkAreas">`}
        <label class="rk-l">Estado</label><div class="rk-opc">${EST_W.map(([k, l]) => `<button class="${(r.estado || 'Abierto') === k ? 'on' : ''}" data-rk-est="${k}" ${ro ? 'disabled' : ''}>${l}</button>`).join('')}</div>
        ${ro ? '' : '<button class="t-lnk rk-borrar" data-rk="borrar">Eliminar este riesgo</button>'}</div>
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
    // Entra en la etapa a la que está atado el riesgo (o en la de su actividad), a cargo de su área; las fechas se ponen en el cronograma
    const v = String(r.vinculo || ''), sec = v.startsWith('sec:') ? v.slice(4) : v.startsWith('act:') ? ((App.S.activities.find(x => x.id === v.slice(4)) || {}).section_id || null) : null;
    const act = { id, name: `Riesgo: ${a.texto}`.slice(0, 500), section_id: sec, responsable: (r.area || '').trim() || null, inicio: null, fin: null, avance: 0, position: acts.reduce((m, x) => Math.max(m, x.position || 0), -1) + 1, notas: `Acción del plan del riesgo «${r.titulo}»` };
    App.guard(async () => {
      const res = await App.api('POST', '/api/plan/' + pid, { activities: { upsert: [act], remove: [] }, sections: { upsert: [], remove: [] }, registrar: true });
      if (res && res.activities) App.S.activities = App.S.activities.filter(x => x.project_id !== pid).concat(res.activities);
      const l = JSON.parse(JSON.stringify(lista(App.byId('projects', pid)))); const x = l.find(q => q.id === r.id); x.acciones[k].act_id = id;
      await App.patch('projects', pid, { riesgos: l });
      App.toast('Acción agregada al cronograma: póngale fechas allá'); listo();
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
      <section class="t-card pf-tbl-card"><div class="rk-tt" style="padding:14px 16px 0">Los 10 riesgos más altos</div><div class="pf-wrap"><table class="pf-tbl"><thead><tr><th>Iniciativa</th><th>Riesgo</th><th>Nivel</th><th>Acción</th><th aria-hidden="true"></th></tr></thead><tbody>
        ${top.map(x => { const pa = proxima(x.r); return `<tr data-rk-ir="${x.p.id}"><td class="pf-nm"><b>${esc(App.projectName(x.p))}</b></td><td>${esc(x.r.titulo || '')}<small class="faint" style="display:block">${esc(subTxt(x.p, x.r))}</small></td><td>${badge(x.v)}</td><td>${pa ? esc(pa.texto) : (x.v >= 15 ? '<b class="rk-venc">sin plan</b>' : '<span class="faint">—</span>')}</td><td class="go" aria-hidden="true">›</td></tr>`; }).join('') || '<tr><td colspan="5"><div class="t-vacio">Aún no hay riesgos evaluados. Se identifican en la pestaña «Riesgos» de cada iniciativa.</div></td></tr>'}
      </tbody></table></div></section></div>`;
  }

  // Página de Riesgos: primero lo que requiere atención en todo el portafolio
  const SP = { todos: false, mapa: false };
  function seccion(main) {
    const ps = App.projectsSorted().filter(p => App.enAlcance(p) && !App.esEjemplo(p));
    const todos = ps.flatMap(p => lista(p).filter(activo).map(r => ({ p, r, v: actual(r) }))).sort((a, b) => b.v - a.v || App.projectName(a.p).localeCompare(App.projectName(b.p)));
    const at = todos.filter(x => x.v >= 10), resto = todos.filter(x => x.v < 10);
    const sinArea = todos.filter(x => !(x.r.area || '').trim()).length;
    const sinR = ps.filter(p => [1, 2].includes(fasePlan(p)) && !lista(p).filter(activo).length);
    const puede = App.puedeRegistrar() && !App.esInvitado(), nSug = puede ? sinR.filter(p => sugerencias(p).length).length : 0;
    const fila = x => `<div class="rk-row rk-prow" data-rk-ir="${x.p.id}" data-rk-r="${x.r.id}"><div class="rk-nv">${semaforo(x.r)}<small>${esc(tendencia(x.r))}</small></div>
      <div class="rk-ini"><b>${esc(App.projectName(x.p))}</b><small>${(f => (f ? 'Fase ' + f : ''))(fasePlan(x.p))}</small></div>
      <div class="rk-tx"><b>${esc(x.r.titulo || 'Sin título')}</b><small>${esc(subTxt(x.p, x.r))}</small></div>
      <div class="rk-ac">${accionHTML(x.r)}</div><div class="rk-st">${esc(estTxt(x.r))}</div><span class="rk-chev" aria-hidden="true">›</span></div>`;
    main.innerHTML = `<div class="pg-top"><button class="burger" data-act="burger" aria-label="Menú">☰</button><h1>Riesgos del portafolio</h1><span class="sp"></span></div>
      <div class="kl pf-kl rk-kl"><span><b class="${at.length ? 'r' : ''}">${at.length}</b>requieren atención, en ${new Set(at.map(x => x.p.id)).size} iniciativa${new Set(at.map(x => x.p.id)).size === 1 ? '' : 's'}</span><span><b>${resto.length}</b>medios, bajos o sin evaluar</span>${sinArea ? `<span><b>${sinArea}</b>sin área responsable</span>` : ''}<span><b>${sinR.length}</b>iniciativas en Fase 1 y 2 sin riesgos</span></div>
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
  // Los riesgos de la iniciativa en Excel: uno por fila, con su nivel, a qué parte aplica, el área y el plan
  function excel(pid) {
    const p = App.byId('projects', pid), l = lista(p).slice().sort((a, b) => (actual(b) || 0) - (actual(a) || 0));
    if (!l.length) return App.toast('Esta iniciativa aún no tiene riesgos', true);
    App.Exportar.xlsx('riesgos-' + App.projectName(p), [{ nombre: 'Riesgos', columnas: [{ t: 'Riesgo', ancho: 46 }, { t: 'Tipo', ancho: 22 }, { t: 'Aplica a', ancho: 30 }, { t: 'Área responsable', ancho: 22 }, { t: 'Probabilidad', tipo: 'num', ancho: 12 }, { t: 'Impacto', tipo: 'num', ancho: 10 }, { t: 'Nivel', ancho: 14 }, { t: 'Estado', ancho: 12 }, { t: 'Respuesta', ancho: 14 }, { t: 'Acciones', ancho: 60 }],
      filas: l.map(r => { const v = actual(r); return [r.titulo || '', catLabel(r.categoria), vinculoTxt(p, r), (r.area || '').trim(), r.p || '', r.i || '', v ? `${nivelDe(v)[1]} (${v})` : 'Sin evaluar', r.estado || 'Abierto', r.respuesta || '', (r.acciones || []).filter(a => (a.texto || '').trim()).map(a => (a.hecha ? '[hecha] ' : '') + a.texto).join(' | ')]; }) }]);
  }
  App.Riesgos = { excel, render, alertas, resumen, actual, nivelDe, portafolioHTML, lista, sugerencias, agregarSugeridos, proponerTodos };
})();
