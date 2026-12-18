/* Armar con IA: el caso de negocio, el cronograma, los riesgos o la captura de valor de una iniciativa.
   La IA lee lo que el portafolio sabe (la misma información del agente) y devuelve un borrador.
   El borrador se revisa en pantalla; solo se guarda cuando el administrador da «Aplicar». */
(function () {
  const { esc } = App;
  const TIPOS = {
    caso: { boton: 'Armar caso de negocio con IA', titulo: 'Caso de negocio', ejemplo: 'Ej.: horizonte de 3 años; la licencia cuesta 4 millones al mes; el piloto es solo en Bogotá.' },
    cronograma: { boton: 'Armar cronograma con IA', titulo: 'Cronograma', ejemplo: 'Ej.: arrancar en enero; el piloto dura 6 semanas; Jurídico debe aprobar el contrato.' },
    riesgos: { boton: 'Armar riesgos con IA', titulo: 'Riesgos', ejemplo: 'Ej.: enfocarse en adopción y datos; el proveedor es nuevo.' },
    captura: { boton: 'Armar captura de valor con IA', titulo: 'Captura de valor', ejemplo: 'Ej.: el valor se mide cada trimestre con el reporte de cartera.' },
  };
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const NIVEL = ['', 'muy baja', 'baja', 'media', 'alta', 'muy alta'];
  const m = v => App.moneyShort(Math.round(Number(v) || 0));
  const fecha = d => (d ? App.d.fmtShort(d) : '');
  let estado = null; // { tipo, pid, datos, t0, timer }
  // Partes de la iniciativa a las que la IA puede atar un riesgo: fases, etapas y actividades del cronograma
  function partes(pid) {
    const secs = (App.S.sections || []).filter(x => x.project_id === pid).sort((a, b) => (a.position || 0) - (b.position || 0));
    const acts = App.actsOf(pid).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    return [1, 2, 3].map(f => ({ v: 'fase:' + f, t: window.Fases ? Fases.deId(f).nombre : 'Fase ' + f, g: 'Una fase' }))
      .concat(secs.map(x => ({ v: 'sec:' + x.id, t: x.name || 'Etapa', g: 'Una etapa del cronograma' })))
      .concat(acts.map(x => ({ v: 'act:' + x.id, t: x.name || 'Actividad', g: 'Una actividad del cronograma' })));
  }

  function barra(tipo, pid) {
    if (!App.esAdmin() || !TIPOS[tipo]) return '';
    return `<div class="ia-bar"><span class="tag-ia">IA</span><span class="ia-bar-t">${tipo === 'cronograma' && App.actsOf(pid).length ? 'Proponga lo que le falta al cronograma' : tipo === 'riesgos' && (App.byId('projects', pid) || {}).riesgos && (App.byId('projects', pid).riesgos || []).length ? 'Proponga riesgos que aún no están' : 'Arme un primer borrador con lo que el portafolio sabe de esta iniciativa'}</span><button class="btn sm ia-btn" data-armar-ia="${tipo}" data-pid="${esc(pid)}">${TIPOS[tipo].boton}</button></div>`;
  }

  // Botón de la barra de cada pestaña (sin recuadro aparte): mismo formato que los filtros
  function boton(tipo, pid) {
    if (!App.esAdmin() || !TIPOS[tipo]) return '';
    const p = App.byId('projects', pid) || {};
    const hay = tipo === 'cronograma' ? App.actsOf(pid).length : tipo === 'riesgos' ? (p.riesgos || []).length : tipo === 'caso' ? !!App.caseOf(pid) : false;
    const tit = hay ? 'Proponer con IA lo que falta, con lo que el portafolio sabe de esta iniciativa' : TIPOS[tipo].boton + ': un primer borrador con lo que el portafolio sabe de esta iniciativa';
    return `<button class="fdd fsw ia-b" data-armar-ia="${tipo}" data-pid="${esc(pid)}" title="${esc(tit)}"><span class="tag-ia">IA</span> ${hay ? 'Proponer' : 'Armar'}</button>`;
  }

  function abrir(tipo, pid) {
    if (!App.S.agenteActivo) return App.toast('La IA aún no está activa en el sitio. Se enciende cuando se configure la conexión del agente en Vercel.');
    const p = App.byId('projects', pid); if (!p) return;
    estado = { tipo, pid, datos: null };
    App.openDrawer(`<div class="ia-dr" data-ia-dr><header class="ia-dr-h"><span class="tag-ia">IA</span><div><b>${esc(TIPOS[tipo].titulo)} con IA</b><small>${esc(App.projectName(p))}</small></div><span class="sp"></span><button class="t-lnk" data-ia-cerrar aria-label="Cerrar">Cerrar</button></header><div class="ia-dr-b"></div></div>`, { onClose: () => { if (estado && estado.timer) clearInterval(estado.timer); estado = null; } });
    pedir();
  }
  const cuerpo = () => App.$('.ia-dr .ia-dr-b');

  function pedir() {
    const b = cuerpo(); if (!b || !estado) return;
    const T = TIPOS[estado.tipo];
    b.innerHTML = `<p class="ia-intro">La IA lee lo que el portafolio sabe de esta iniciativa (ficha, fase, equipo, novedades, comentarios, cronograma, caso, riesgos e ICE) y de las demás iniciativas, y arma un borrador. Usted lo revisa antes de guardarlo.</p>
      ${estado.tipo === 'riesgos' ? alcanceHTML() : ''}
      <label class="ia-lbl">Indicaciones <span class="faint">(opcional)</span><textarea class="fld" data-ia-ind rows="3" maxlength="3000" placeholder="${esc(T.ejemplo)}">${esc(estado.ind || '')}</textarea></label>
      <div class="row"><button class="btn primary" data-ia-armar>Armar borrador</button></div>`;
  }

  function alcanceHTML() {
    const ps = partes(estado.pid), a = estado.alcance || { modo: 'todo', vinculo: '' };
    const grupos = [...new Set(ps.map(x => x.g))];
    const op = (v, t, sub) => `<label class="ia-op"><input type="radio" name="ia-alc" value="${v}" ${a.modo === v ? 'checked' : ''}><span><b>${t}</b><small>${sub}</small></span></label>`;
    return `<div class="ia-alc"><b class="ia-alc-t">¿Qué riesgos quiere armar?</b>
      ${op('todo', 'Todos los riesgos de la iniciativa', 'La IA revisa la iniciativa completa y ata cada riesgo a lo que corresponda: la iniciativa en general, una fase, una etapa o una actividad, con su área.')}
      ${op('parte', 'Los riesgos de una parte del cronograma', 'Usted elige una fase, una etapa o una actividad y la IA arma solo los riesgos de esa parte.')}
      <select class="fld ia-parte" data-ia-parte ${a.modo === 'parte' ? '' : 'hidden'}>${grupos.map(g => `<optgroup label="${esc(g)}">${ps.filter(x => x.g === g).map(x => `<option value="${esc(x.v)}" ${a.vinculo === x.v ? 'selected' : ''}>${esc(x.t)}</option>`).join('')}</optgroup>`).join('')}</select>
      ${op('general', 'Solo riesgos generales', 'Los que no dependen de una etapa: presupuesto, proveedor, adopción, regulación.')}</div>`;
  }
  async function armar() {
    const b = cuerpo(); if (!b || !estado) return;
    const ta = b.querySelector('[data-ia-ind]'); estado.ind = ta ? ta.value.trim() : estado.ind || '';
    if (estado.tipo === 'riesgos') { const r = b.querySelector('input[name=ia-alc]:checked'), sel = b.querySelector('[data-ia-parte]'); estado.alcance = { modo: r ? r.value : 'todo', vinculo: r && r.value === 'parte' && sel ? sel.value : '' }; }
    const yo = estado; yo.t0 = Date.now();
    b.innerHTML = `<div class="ia-carga"><span class="ia-spin" aria-hidden="true"></span><div><b>Armando el borrador…</b><small data-ia-seg>Leyendo el portafolio</small></div></div><p class="faint ia-nota">Suele tardar entre 30 segundos y 2 minutos. Puede seguir en otra pestaña del navegador; no cierre este panel.</p>`;
    yo.timer = setInterval(() => { const s = App.$('[data-ia-seg]'); if (s) { const n = Math.round((Date.now() - yo.t0) / 1000); s.textContent = n < 8 ? 'Leyendo el portafolio' : `Pensando el borrador · ${n} s`; } }, 1000);
    let texto = '';
    try {
      const res = await fetch('/api/ia/armar', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Portafolio': '1' },
        body: JSON.stringify({ tipo: yo.tipo, project_id: yo.pid, indicaciones: yo.ind, alcance: yo.tipo === 'riesgos' ? Object.assign({ partes: partes(yo.pid).map(x => x.v + ' = ' + x.t) }, yo.alcance) : undefined, contexto: App.Agente && App.Agente.contexto ? App.Agente.contexto() : '' }) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'La IA no respondió (' + res.status + ')'); }
      const rd = res.body.getReader(), dec = new TextDecoder();
      for (;;) { const { done, value } = await rd.read(); if (done) break; texto += dec.decode(value, { stream: true }); }
      texto += dec.decode();
      const iE = texto.indexOf('\u0000ERROR'); if (iE >= 0) throw new Error(texto.slice(iE + 6) || 'La IA no pudo armar el borrador.');
      const iR = texto.indexOf('\u0000RESULTADO'); if (iR < 0) throw new Error('La respuesta de la IA se cortó. Intente de nuevo.');
      const r = JSON.parse(texto.slice(iR + 10));
      if (estado !== yo) return;
      yo.datos = r.datos || {};
    } catch (e) {
      if (estado !== yo) return;
      clearInterval(yo.timer);
      const bb = cuerpo(); if (bb) bb.innerHTML = `<div class="ia-err"><b>No se pudo armar el borrador</b><p>${esc(e.message)}</p></div><div class="row"><button class="btn primary" data-ia-armar>Intentar de nuevo</button><button class="btn" data-ia-volver>Cambiar las indicaciones</button></div>`;
      return;
    }
    clearInterval(yo.timer);
    vista();
  }

  // ---------- Vista previa de cada borrador ----------
  const lista = (t, xs) => (xs && xs.length ? `<div class="ia-sec"><b>${t}</b><ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
  function vistaCaso(d) {
    const fl = (d.flujos || []).filter(f => f && f.concepto);
    const n = Math.max(1, ...fl.map(f => (f.valores || []).length)), ini = Number(d.anio_inicio) || +App.d.today().slice(0, 4);
    const caso = { anios: n - 1, tasa: d.tasa || 12, flujos: fl.map(f => ({ tipo: f.tipo, valores: f.valores })) };
    let F = null; try { F = Finanzas.calc(caso); } catch (e) { F = null; }
    const sum = t => fl.filter(f => f.tipo === t).reduce((a, f) => a + (f.valores || []).reduce((x, y) => x + (Number(y) || 0), 0), 0);
    const fila = f => `<tr class="t-${esc(f.tipo)}"><td><b>${esc(f.concepto)}</b><small>${esc(f.tipo === 'beneficio' ? App.catLabel(f.categoria) : f.tipo === 'inversion' ? 'Inversión' : 'Costo')}</small>${f.calculo ? `<div class="ia-calc">${esc(f.calculo)}</div>` : ''}</td>${Array.from({ length: n }, (_, k) => `<td class="num">${(f.valores || [])[k] ? (f.tipo === 'beneficio' ? '' : '−') + m(f.valores[k]) : '<span class="faint">—</span>'}</td>`).join('')}</tr>`;
    const orden = ['beneficio', 'costo', 'inversion'];
    return `<p class="ia-res">${esc(d.resumen || '')}</p>
      <div class="ia-kpis"><span><small>Beneficios</small><b>${m(sum('beneficio'))}</b></span><span><small>Costos e inversión</small><b>${m(sum('costo') + sum('inversion'))}</b></span>${F ? `<span><small>VPN al ${esc(String(d.tasa || 12))} %</small><b>${m(F.vpn)}</b></span>` : ''}<span><small>Confianza</small><b class="ia-conf ${esc(d.confianza || 'media')}">${esc(d.confianza || 'media')}</b></span></div>
      <p class="ia-gv"><button class="t-lnk" data-guia-valor>Cómo se clasifica y se suma el valor</button></p><div class="ia-tbl-w"><table class="lst ia-tbl"><thead><tr><th>Concepto</th>${Array.from({ length: n }, (_, k) => `<th class="num">${ini + k}</th>`).join('')}</tr></thead><tbody>${fl.slice().sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo)).map(fila).join('')}</tbody></table></div>
      ${(d.supuestos || []).length ? `<div class="ia-sec"><b>Supuestos</b><table class="lst ia-sup"><tbody>${d.supuestos.map(s => `<tr><td>${esc(s.supuesto)}</td><td><b>${esc(s.valor)}</b></td><td class="faint">${esc(s.fuente)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${[['Problema u oportunidad', d.problema], ['Objetivo', d.objetivo], ['Alcance', d.alcance], ['Fuera del alcance', d.fuera_alcance], ['Beneficios cualitativos', d.beneficios_cual], ['Riesgos', d.riesgos], ['Recomendación', d.recomendacion]].filter(x => x[1]).map(([t, v]) => `<div class="ia-sec"><b>${t}</b><p>${esc(v)}</p></div>`).join('')}`;
  }
  function vistaCrono(d) {
    const et = (d.etapas || []).filter(e => e && (e.actividades || []).length);
    const n = et.reduce((a, e) => a + e.actividades.length, 0), todas = et.flatMap(e => e.actividades);
    const ini = todas.map(a => a.inicio).sort()[0], fin = todas.map(a => a.fin).sort().pop();
    return `<p class="ia-res">${esc(d.resumen || '')}</p>
      <div class="ia-kpis"><span><small>Etapas</small><b>${et.length}</b></span><span><small>Actividades</small><b>${n}</b></span><span><small>Hitos</small><b>${todas.filter(a => a.hito).length}</b></span><span><small>Fechas</small><b>${esc(fecha(ini))} – ${esc(fecha(fin))}</b></span></div>
      <div class="ia-tbl-w"><table class="lst ia-tbl"><thead><tr><th>Actividad</th><th>Responsable</th><th>Inicio</th><th>Fin</th><th class="num">Días</th></tr></thead><tbody>${et.map(e => `<tr class="ia-et"><td colspan="5">${esc(e.nombre)}</td></tr>${e.actividades.map(a => `<tr><td>${a.hito ? '<span class="ia-hito" title="Hito">◆</span> ' : ''}<b>${esc(a.nombre)}</b>${a.entregable ? `<small>${esc(a.entregable)}</small>` : ''}</td><td>${esc(a.responsable || '')}</td><td>${esc(fecha(a.inicio))}</td><td>${esc(fecha(a.fin))}</td><td class="num">${a.duracion || ''}</td></tr>`).join('')}`).join('')}</tbody></table></div>
      ${lista('Supuestos', d.supuestos)}`;
  }
  function vtxt(v) {
    const al = (estado && estado.alcance) || {}, ps = partes(estado.pid), x = ps.find(q => q.v === String(v || ''));
    if (al.modo === 'general') return 'La iniciativa en general';
    const y = x || (al.modo === 'parte' ? ps.find(q => q.v === al.vinculo) : null);
    return y ? ({ 'Una fase': '', 'Una etapa del cronograma': 'Etapa: ', 'Una actividad del cronograma': 'Actividad: ' }[y.g] || '') + y.t : 'La iniciativa en general';
  }
  function vistaRiesgos(d) {
    const rs = (d.riesgos || []).filter(r => r && r.titulo);
    const niv = r => { const x = r.p * r.i; return x >= 15 ? ['alto', 'Alto'] : x >= 8 ? ['medio', 'Medio'] : ['bajo', 'Bajo']; };
    return `<p class="ia-res">${esc(d.resumen || '')}</p>
      <div class="ia-rs">${rs.map(r => { const [c, t] = niv(r); return `<div class="ia-r"><span class="ia-niv ${c}">${t}</span><div><b>${esc(r.titulo)}</b><small class="ia-vinc">${esc(vtxt(r.vinculo))}${r.area ? ' · ' + esc(r.area) : ''}</small><p><span class="faint">Causa:</span> ${esc(r.causa)}</p><p><span class="faint">Consecuencia:</span> ${esc(r.consecuencia)}</p><p class="faint">Probabilidad ${esc(NIVEL[r.p] || '')} · impacto ${esc(NIVEL[r.i] || '')} · ${esc(r.respuesta)}</p><p class="ia-acc"><b>Acción:</b> ${esc(r.accion)} ${r.area ? `<span class="faint">· ${esc(r.area)}</span>` : ''}</p></div></div>`; }).join('')}</div>`;
  }
  function vistaCaptura(d) {
    const cada = d.frecuencia === 'anual' ? `una vez al año, en ${MESES[(Number(d.mes) || 12) - 1]}` : { mensual: 'cada mes', trimestral: 'cada trimestre', semestral: 'cada semestre' }[d.frecuencia] || d.frecuencia;
    const cuanto = d.modo === 'fijo' && Number(d.monto) > 0 ? `${m(d.monto)} de ${App.catLabel(d.categoria)}` : 'Lo que dice el caso de negocio';
    const md = (d.medicion || []).filter(x => x && x.indicador);
    return `<p class="ia-res">${esc(d.resumen || '')}</p>
      <div class="ia-kpis"><span><small>Cuánto</small><b>${esc(cuanto)}</b></span><span><small>Cada cuánto</small><b>${esc(cada)}</b></span><span><small>Desde</small><b>${esc(d.desde || '—')}</b></span><span><small>Durante</small><b>${esc(String(d.hasta || ''))} año${d.hasta === 1 ? '' : 's'} del caso</b></span></div>
      ${md.length ? `<div class="ia-sec"><b>Cómo se mide</b><div class="ia-tbl-w"><table class="lst ia-tbl"><thead><tr><th>Indicador</th><th>Cómo se calcula</th><th>Línea base</th><th>Meta</th><th>Fuente</th><th>Cada cuánto</th><th>Responsable</th></tr></thead><tbody>${md.map(x => `<tr><td><b>${esc(x.indicador)}</b></td><td>${esc(x.calculo)}</td><td>${esc(x.linea_base)}</td><td>${esc(x.meta)}</td><td>${esc(x.fuente)}</td><td>${esc(x.frecuencia)}</td><td>${esc(x.responsable)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  }
  function aviso() {
    const { tipo, pid } = estado;
    if (tipo === 'caso' && App.caseOf(pid)) return '<p class="ia-av">Esta iniciativa ya tiene caso de negocio. Al aplicar, el flujo y los textos del caso se reemplazan por este borrador y el caso vuelve a Borrador.</p>';
    if (tipo === 'cronograma' && App.actsOf(pid).length) return '<p class="ia-av">Las actividades se agregan al final del cronograma actual; no se borra nada.</p>';
    if (tipo === 'riesgos') return '<p class="ia-av">Los riesgos se agregan a los que ya tiene la iniciativa.</p>';
    if (tipo === 'captura' && !App.caseOf(pid)) return '<p class="ia-av">Para guardar el plan de captura la iniciativa necesita un caso de negocio. Arme primero el caso.</p>';
    return '';
  }
  function vista() {
    const b = cuerpo(); if (!b || !estado) return;
    const d = estado.datos, V = { caso: vistaCaso, cronograma: vistaCrono, riesgos: vistaRiesgos, captura: vistaCaptura }[estado.tipo];
    const bloqueado = estado.tipo === 'captura' && !App.caseOf(estado.pid);
    b.innerHTML = `<div class="ia-borr">${V(d)}${lista('Por validar antes de darlo por bueno', d.por_validar)}</div>${aviso()}
      <div class="row ia-acc-row"><button class="btn primary" data-ia-aplicar ${bloqueado ? 'disabled' : ''}>Aplicar</button><button class="btn" data-ia-volver>Volver a armar</button><span class="sp"></span><span class="faint">Nada se guarda hasta que dé «Aplicar».</span></div>`;
  }

  // ---------- Aplicar ----------
  const lineas = xs => (xs || []).filter(Boolean).map(x => '• ' + x).join('\n');
  async function aplicar() {
    const { tipo, pid, datos: d } = estado, p = App.byId('projects', pid);
    if (tipo === 'caso') {
      const fl = (d.flujos || []).filter(f => f && f.concepto);
      const n = Math.max(2, ...fl.map(f => (f.valores || []).length));
      const flujos = fl.map(f => ({ id: App.uid(), concepto: f.concepto, tipo: f.tipo, categoria: f.tipo === 'beneficio' ? f.categoria : '', valores: Array.from({ length: n }, (_, k) => Math.round(Number((f.valores || [])[k]) || 0)) }));
      const textos = { problema: d.problema, objetivo: d.objetivo, alcance: d.alcance, fuera_alcance: d.fuera_alcance, beneficios_cual: d.beneficios_cual, riesgos: d.riesgos, recomendacion: d.recomendacion,
        supuestos: (d.supuestos || []).map(s => `• ${s.supuesto}: ${s.valor}${s.fuente ? ` (${s.fuente})` : ''}`).join('\n'),
        consideraciones: [d.resumen, fl.filter(f => f.calculo).map(f => `• ${f.concepto}: ${f.calculo}`).join('\n'), (d.por_validar || []).length ? 'Por validar:\n' + lineas(d.por_validar) : ''].filter(Boolean).join('\n\n') };
      const base = { origen: 'ia', estado: 'Borrador', anio_inicio: Number(d.anio_inicio) || +App.d.today().slice(0, 4), anios: n - 1, tasa: Number(d.tasa) || 12, flujos, libro: null, estimado_firma: '' };
      const c = App.caseOf(pid);
      if (c) { if (!confirm('Se reemplazan el flujo y los textos del caso de negocio actual por este borrador. ¿Continuar?')) return false; await App.patch('cases', c.id, Object.assign(base, textos)); }
      else await App.create('cases', Object.assign(PlantillaCaso.nuevo(pid, base.anio_inicio, App.uid), base, textos));
      return 'Caso de negocio armado con IA: revíselo y ajústelo';
    }
    if (tipo === 'cronograma') {
      const secs = App.S.sections.filter(s => s.project_id === pid), acts = App.actsOf(pid);
      let ps = secs.reduce((a, s) => Math.max(a, Number(s.position) || 0), 0), pa = acts.reduce((a, x) => Math.max(a, Number(x.position) || 0), 0), k = 0;
      for (const e of (d.etapas || []).filter(e => e && (e.actividades || []).length)) {
        const s = await App.create('sections', { project_id: pid, name: e.nombre, position: ++ps, enabled: true });
        for (const a of e.actividades) {
          await App.create('activities', { project_id: pid, section_id: s.id, name: a.nombre, responsable: a.responsable || '', inicio: a.inicio, fin: a.fin, duracion: a.duracion, avance: 0, hito: !!a.hito, entregable: a.entregable || '', position: ++pa,
            notas: k++ === 0 && (d.supuestos || []).length ? 'Supuestos del cronograma (IA):\n' + lineas(d.supuestos) : '' });
        }
      }
      return 'Cronograma armado con IA: revise fechas y responsables';
    }
    if (tipo === 'riesgos') {
      const ok = new Set(partes(pid).map(x => x.v)), al = estado.alcance || {}, vinc = v => al.modo === 'general' ? '' : al.modo === 'parte' && ok.has(al.vinculo) && !ok.has(String(v || '')) ? al.vinculo : ok.has(String(v || '')) ? String(v) : '';
      const hoy = App.d.today(), nuevos = (d.riesgos || []).filter(r => r && r.titulo).map(r => ({
        id: App.uid(), titulo: r.titulo, causa: r.causa || '', consecuencia: r.consecuencia || '', categoria: r.categoria, p: r.p, i: r.i, rp: 0, ri: 0, respuesta: r.respuesta || 'mitigar', estado: 'Abierto', creado: hoy, sugerido: true, origen: 'ia', vinculo: vinc(r.vinculo), area: String(r.area || '').trim().slice(0, 80),
        acciones: r.accion ? [{ id: App.uid(), texto: r.accion, hecha: false }] : [] }));
      await App.patch('projects', pid, { riesgos: (p.riesgos || []).concat(nuevos) });
      return `${nuevos.length} riesgo${nuevos.length === 1 ? '' : 's'} agregado${nuevos.length === 1 ? '' : 's'}`;
    }
    if (tipo === 'captura') {
      const c = App.caseOf(pid); if (!c) return false;
      const fijo = d.modo === 'fijo' && Number(d.monto) > 0;
      const plan = { frecuencia: d.frecuencia, mes: Number(d.mes) || 12, hasta: Math.max(1, Number(d.hasta) || c.anios || 5), monto: fijo ? Math.round(Number(d.monto)) : null, categoria: fijo ? d.categoria : null,
        desde: /^\d{4}-\d{2}$/.test(d.desde || '') ? d.desde : null, activo: true, origen: 'ia', medicion: (d.medicion || []).filter(x => x && x.indicador) };
      await App.patch('cases', c.id, { plan_captura: plan });
      if (/^\d{4}(-\d{2})?$/.test(d.captura_hasta || '') && !p.captura_hasta) await App.patch('projects', pid, { captura_hasta: d.captura_hasta });
      return 'Plan de captura armado con IA';
    }
    return false;
  }

  document.addEventListener('click', e => {
    const bt = e.target.closest('[data-armar-ia]');
    if (bt) { e.preventDefault(); return abrir(bt.dataset.armarIa, bt.dataset.pid); }
    if (!e.target.closest('[data-ia-dr]') || !estado) return;
    if (e.target.closest('[data-ia-cerrar]')) return App.closeDrawer();
    if (e.target.closest('[data-ia-armar]')) return armar();
    if (e.target.closest('[data-ia-volver]')) return pedir();
    const ap = e.target.closest('[data-ia-aplicar]');
    if (ap) { ap.disabled = true; App.guard(async () => { try { const msg = await aplicar(); if (msg) { App.closeDrawer(); App.toast(msg); App.render(); } else ap.disabled = false; } catch (err) { ap.disabled = false; throw err; } }); }
  });

  App.ArmarIA = { barra, boton, abrir };
  document.addEventListener('change', e => { if (e.target.name === 'ia-alc') { const sel = App.$('.ia-dr [data-ia-parte]'); if (sel) sel.hidden = e.target.value !== 'parte'; } });
})();
