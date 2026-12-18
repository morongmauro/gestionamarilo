/* ============================================================
   CRONOGRAMA, el mismo plan de trabajo de la app de gestión
   La hoja (public/plan/plan.js + plan.css) es copia exacta de la de la
   app de gestión: se ve y se comporta igual (etapas y subetapas,
   ID 1.1.1, días hábiles de Colombia, precedencias FC/CC/FF/CF con
   desfase, fechas en cascada, ruta crítica, línea base, fechas reales,
   arrastrar barras y flechas, edición tipo Excel, comentarios…).
   Este archivo es el «anfitrión»: le pasa los datos del portafolio,
   guarda lo que cambie (POST /api/plan/:proyecto) y pone lo que en la
   app de gestión hace la página: deshacer, línea base, fecha meta,
   involucrados, mesa de trabajo y el detalle de cada actividad.
   ============================================================ */
'use strict';
(function () {
  const { $, esc } = App;
  const P = window.Plan;
  const LS = 'pf.planOpts', LS_PORT = 'pf.planOptsPortafolio';
  const opts = P.opciones(LS, { owner: true, editable: true, panel: false, compacto: true });
  const optsPort = P.opciones(LS_PORT, { owner: false, editable: false, panel: false, compacto: true, zoom: 'mes' });
  opts.compacto = optsPort.compacto = true;
  // En la vista Gantt, Área y Duración quedan ocultas mientras nadie las pida: así el cronograma se ve sin desplazarse.
  // Siguen en el menú «Columnas» y en la vista «Tabla completa».
  [opts, optsPort].forEach(o => { if (!o.colsVis || !o.colsVis.gantt) o.colsVis = Object.assign({}, o.colsVis, { gantt: { ar: false, dias: false } }); });

  let cur = null;          // { el, pid (null = todo el portafolio), M (modelo), ro }
  let guardando = 0, cola = Promise.resolve();
  const pila = [];         // deshacer: fotos de actividades y etapas
  let undoSuspendido = 0;
  let mesa = false;
  const clonar = x => JSON.parse(JSON.stringify(x));
  const hoy = () => App.d.today();
  const addDays = (iso, n) => App.d.add(iso, n);
  const dayDiff = (a, b) => App.d.diff(a, b);
  const toast = (m, ok = true) => App.toast(String(m).replace(/^⚠\s*/, ''), ok === false);
  const optsDe = () => (cur && cur.pid ? opts : optsPort);
  const editable = () => !!(cur && cur.pid && !cur.ro && !(cur.M && cur.M.cerrado && !cur.abrir) && document.body.contains(cur.el));

  /* ---------- Del portafolio al modelo de la hoja (y de vuelta) ---------- */
  const lista = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(x => String(x || '').trim()).filter(Boolean);
  function aModelo(a) {
    const resp = lista(a.responsable);
    return {
      id: a.id, projectId: a.project_id, name: a.name || '', sectionId: a.section_id || null, position: a.position ?? 0,
      responsables: resp, responsable: resp.join(', ') || null,
      startDate: a.inicio || null, deadline: a.fin || null, duracion: a.duracion || null,
      pctComplete: Math.max(0, Math.min(100, a.avance || 0)),
      dependsOnIds: (a.deps || []).slice(), depTipos: clonar(a.dep_tipos || {}),
      realStart: a.real_ini || null, realEnd: a.real_fin || null, baselineStart: a.base_ini || null, baselineEnd: a.base_fin || null,
      entregable: a.entregable || '', area: a.area || null, notes: a.notas || '',
    };
  }
  function aNativo(m) {
    return {
      section_id: m.sectionId || null, name: String(m.name || '').trim() || 'Actividad', responsable: lista(m.responsables && m.responsables.length ? m.responsables : m.responsable).join(', '),
      inicio: m.startDate || null, fin: m.deadline || null, avance: Math.max(0, Math.min(100, Math.round(Number(m.pctComplete) || 0))),
      hito: !!(m.startDate && m.startDate === m.deadline), position: m.position ?? 0, duracion: m.duracion || null,
      deps: (m.dependsOnIds || []).filter(Boolean), dep_tipos: m.depTipos || {},
      real_ini: m.realStart || null, real_fin: m.realEnd || null, base_ini: m.baselineStart || null, base_fin: m.baselineEnd || null,
      entregable: m.entregable || '', area: m.area || '', notas: m.notes || '',
    };
  }
  const aModeloSec = s => ({ id: s.id, name: s.name || 'Etapa', position: s.position ?? 0, parentId: s.parent_id || null, enabled: s.enabled !== false });
  const aNativoSec = m => ({ name: String(m.name || '').trim() || 'Etapa', position: m.position ?? 0, parent_id: m.parentId || null, enabled: m.enabled !== false });

  function modelo(pid) {
    const p = App.byId('projects', pid) || {};
    const nat = App.S.activities.filter(a => a.project_id === pid);
    const notas = [];
    nat.forEach(a => (a.comentarios || []).forEach(n => notas.push(Object.assign({}, n, { activityId: a.id }))));
    const M = {
      pid, sections: (App.S.sections || []).filter(s => s.project_id === pid).map(aModeloSec), activities: nat.map(aModelo),
      tasks: [], notas, miembros: p.miembros || [], lineaBase: p.linea_base_at || null, fechaMeta: p.fecha_meta || null, today: hoy(),
      cerrado: App.cerrada(p),
    };
    recalcular(M);
    return M;
  }

  /* ---------- Estado, ruta crítica e indicadores (igual que la app de gestión) ---------- */
  function esperado(a, t) {
    if (!a.startDate || !a.deadline || a.deadline < a.startDate) return null;
    return Math.max(0, Math.min(100, Math.round((dayDiff(a.startDate, t) + 1) / (dayDiff(a.startDate, a.deadline) + 1) * 100)));
  }
  function derivar(a, t) {
    const done = (a.pctComplete || 0) >= 100 || !!a.realEnd;
    a.status = done ? 'completada' : (a.pctComplete || 0) > 0 ? 'en_curso' : 'pendiente';
    a.diasRestantes = a.deadline ? dayDiff(t, a.deadline) : null;
    a.alerta = !done && a.deadline ? (a.diasRestantes < 0 ? 'retraso' : a.diasRestantes <= 7 ? 'proximidad' : null) : null;
    a.estadoEfectivo = done ? 'completada' : a.alerta === 'retraso' ? 'retrasada' : a.status;
    a.pctEsperado = esperado(a, t);
  }
  function rutaCritica(list) {
    list.forEach(a => { a.critical = false; a.slack = null; a.criticaEnRiesgo = false; });
    const fechas = []; list.forEach(a => { if (a.startDate) fechas.push(a.startDate); if (a.deadline) fechas.push(a.deadline); });
    if (!fechas.length) return;
    fechas.sort(); const origen = fechas[0];
    const byId = new Map(list.map(a => [a.id, a]));
    const preds = new Map(list.map(a => [a.id, (a.dependsOnIds || []).filter(x => byId.has(x) && x !== a.id)]));
    const succs = new Map(list.map(a => [a.id, []]));
    preds.forEach((ids, id) => ids.forEach(pid => succs.get(pid).push(id)));
    const dur = a => (a.startDate && a.deadline && a.deadline >= a.startDate ? dayDiff(a.startDate, a.deadline) + 1 : 1);
    const ancla = a => (a.startDate ? dayDiff(origen, a.startDate) : a.deadline ? dayDiff(origen, a.deadline) - dur(a) + 1 : null);
    const es = {}, ef = {}, e1 = {};
    const adelante = a => {
      if (e1[a.id] === 'listo') return;
      if (e1[a.id] === 'visitando') { es[a.id] = es[a.id] || 0; ef[a.id] = es[a.id] + dur(a) - 1; return; }
      e1[a.id] = 'visitando';
      let ini = ancla(a); if (ini == null) ini = 0;
      preds.get(a.id).forEach(pid => { adelante(byId.get(pid)); ini = Math.max(ini, ef[pid] + 1); });
      es[a.id] = ini; ef[a.id] = ini + dur(a) - 1; e1[a.id] = 'listo';
    };
    list.forEach(adelante);
    const fin = Math.max(...list.map(a => ef[a.id]));
    const lf = {}, ls = {}, e2 = {};
    const atras = a => {
      if (e2[a.id] === 'listo') return;
      if (e2[a.id] === 'visitando') { lf[a.id] = lf[a.id] != null ? lf[a.id] : fin; ls[a.id] = lf[a.id] - dur(a) + 1; return; }
      e2[a.id] = 'visitando';
      const hijos = succs.get(a.id); let f = hijos.length ? Infinity : fin;
      hijos.forEach(sid => { atras(byId.get(sid)); f = Math.min(f, ls[sid] - 1); });
      if (!isFinite(f)) f = fin;
      lf[a.id] = f; ls[a.id] = f - dur(a) + 1; e2[a.id] = 'listo';
    };
    list.forEach(atras);
    list.forEach(a => {
      const suelta = !a.startDate && !a.deadline && !preds.get(a.id).length && !succs.get(a.id).length;
      const holgura = ls[a.id] - es[a.id];
      a.slack = suelta ? null : holgura;
      a.critical = !suelta && holgura <= 0;
      a.criticaEnRiesgo = a.critical && a.estadoEfectivo !== 'completada' && (a.alerta === 'retraso' || (a.pctEsperado != null && a.pctComplete < a.pctEsperado - 15));
    });
  }
  function resumen(acts, t) {
    const conPlan = acts.map(a => a.pctEsperado).filter(v => v != null), crit = acts.filter(a => a.critical);
    const fins = acts.map(a => a.deadline).filter(Boolean).sort();
    return {
      today: t, total: acts.length, completadas: acts.filter(a => a.status === 'completada').length,
      avance: acts.length ? Math.round(acts.reduce((s, a) => s + (a.pctComplete || 0), 0) / acts.length) : 0,
      avanceEsperado: conPlan.length ? Math.round(conPlan.reduce((s, v) => s + v, 0) / conPlan.length) : null,
      rutaCritica: crit.length, rutaCriticaEnRiesgo: crit.filter(a => a.criticaEnRiesgo).length,
      fechaFinal: fins.length ? fins[fins.length - 1] : null,
      retrasos: acts.filter(a => a.alerta === 'retraso').length, proximas: acts.filter(a => a.alerta === 'proximidad').length,
    };
  }
  function recalcular(M) {
    M.today = hoy();
    M.activities.forEach(a => derivar(a, M.today));
    rutaCritica(M.activities);
    // Iniciativa cerrada o cancelada: el cronograma queda cerrado; nada se marca atrasado, próximo ni en riesgo
    if (M.cerrado) M.activities.forEach(a => { a.alerta = null; if (a.estadoEfectivo === 'retrasada') a.estadoEfectivo = a.status; a.pctEsperado = null; a.criticaEnRiesgo = false; });
    M.summary = resumen(M.activities, M.today);
  }

  /* ---------- Guardar: lo que cambió, en una sola petición y en orden ---------- */
  function diferencias(pid, M) {
    const out = { activities: { upsert: [], remove: [] }, sections: { upsert: [], remove: [] } };
    const par = [['activities', App.S.activities, M.activities, aNativo, aModelo], ['sections', App.S.sections || [], M.sections, aNativoSec, aModeloSec]];
    par.forEach(([coll, nativos, modelos, aN, aM]) => {
      const nat = new Map(nativos.filter(x => x.project_id === pid).map(x => [x.id, x]));
      modelos.forEach(m => {
        const n = aN(m), viejo = nat.get(m.id);
        if (!viejo) { out[coll].upsert.push(Object.assign({ id: m.id }, n)); return; }
        const v = aN(aM(viejo)), c = {};
        Object.keys(n).forEach(k => { if (JSON.stringify(n[k]) !== JSON.stringify(v[k])) c[k] = n[k]; });
        if (Object.keys(c).length) out[coll].upsert.push(Object.assign({ id: m.id }, c));
      });
      nat.forEach((x, id) => { if (!modelos.some(m => m.id === id)) out[coll].remove.push(id); });
    });
    return out;
  }
  const vacio = c => !c.activities.upsert.length && !c.activities.remove.length && !c.sections.upsert.length && !c.sections.remove.length;
  function aplicarEnEstado(pid, c) {
    [['activities', 'activities'], ['sections', 'sections']].forEach(([coll, k]) => {
      let l = App.S[k] || [];
      c[coll].upsert.forEach(u => {
        const d = l.find(x => x.id === u.id);
        if (d) Object.assign(d, u); else l.push(Object.assign({ project_id: pid, comentarios: [] }, u));
      });
      l = l.filter(x => !c[coll].remove.includes(x.id));
      App.S[k] = l;
    });
  }
  function marcar(d) {
    guardando = Math.max(0, guardando + d);
    const el = $('#plan-saving'); if (el) el.style.opacity = guardando ? '1' : '0';
  }
  function planConFoco() {
    const el = document.activeElement;
    return !!(el && el.closest && el.closest('#plan-body') && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName));
  }
  function enviar(pid, c, registrar) {
    if (vacio(c)) return cola;
    marcar(1);
    cola = cola.then(async () => {
      try {
        const r = await App.api('POST', '/api/plan/' + pid, Object.assign({ registrar: registrar !== false }, c));
        // Solo con la última respuesta en camino: así no se pisa lo que aún va de viaje
        if (guardando === 1) {
          App.S.activities = App.S.activities.filter(a => a.project_id !== pid).concat(r.activities);
          App.S.sections = (App.S.sections || []).filter(s => s.project_id !== pid).concat(r.sections);
          if (cur && cur.pid === pid && !planConFoco() && JSON.stringify(diferencias(pid, cur.M)) !== JSON.stringify({ activities: { upsert: [], remove: [] }, sections: { upsert: [], remove: [] } })) { cur.M = modelo(pid); pintar(); }
        }
      } catch (e) {
        App.toast('No se guardó: ' + e.message, true);
        if (App.reload) await App.reload();
      } finally { marcar(-1); }
    });
    return cola;
  }
  // Un cambio: foto para deshacer → se aplica al modelo → se pinta → se guarda por detrás
  function hacer(desc, fn, { undo = true, registrar = true } = {}) {
    if (!editable()) return;
    if (undo) pushUndo(desc);
    const r = fn(cur.M);
    recalcular(cur.M);
    const c = diferencias(cur.pid, cur.M);
    aplicarEnEstado(cur.pid, c);
    pintar();
    enviar(cur.pid, c, registrar);
    return r;
  }

  /* ---------- Deshacer (cambio por cambio, como en la app de gestión) ---------- */
  function pushUndo(desc) {
    if (!cur || !cur.pid || undoSuspendido) return;
    pila.push({ desc, pid: cur.pid, acts: clonar(App.S.activities.filter(a => a.project_id === cur.pid)), secs: clonar((App.S.sections || []).filter(s => s.project_id === cur.pid)) });
    if (pila.length > 40) pila.shift();
  }
  function deshacer() {
    if (!editable()) return;
    const i = pila.map(x => x.pid).lastIndexOf(cur.pid);
    if (i < 0) { toast('No hay cambios para deshacer en esta iniciativa', false); return; }
    const e = pila.splice(i, 1)[0], pid = e.pid;
    // El modelo vuelve a ser la foto; las diferencias contra lo actual se guardan de una
    const nat = App.S.activities.filter(a => a.project_id === pid);
    const M = cur.M;
    M.activities = e.acts.map(aModelo);
    M.sections = e.secs.map(aModeloSec);
    recalcular(M);
    const c = diferencias(pid, M);
    aplicarEnEstado(pid, c);
    // los comentarios de lo que vuelve siguen en la foto
    e.acts.forEach(a => { const d = App.S.activities.find(x => x.id === a.id); if (d && !nat.some(x => x.id === a.id)) d.comentarios = a.comentarios || []; });
    cur.M = modelo(pid);
    pintar();
    enviar(pid, c, true);
    toast('↶ Deshecho: ' + e.desc);
  }
  document.addEventListener('keydown', ev => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.key.toLowerCase() !== 'z' || !editable()) return;
    const t = ev.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    if (App.drawerOpen() || App.popOpen()) return;
    ev.preventDefault(); deshacer();
  });

  /* ---------- Orden de filas y etapas ---------- */
  function ordenadas(M) {
    const secs = P.ordenSecciones(M.sections), out = [], pos = (x, y) => (x.position || 0) - (y.position || 0);
    secs.forEach(s => M.activities.filter(a => a.sectionId === s.id).sort(pos).forEach(a => out.push(a)));
    M.activities.filter(a => !a.sectionId || !secs.some(s => s.id === a.sectionId)).sort(pos).forEach(a => out.push(a));
    return out;
  }
  const numerar = l => l.forEach((a, i) => { a.position = i; });
  const quitarDeps = (M, ids) => M.activities.forEach(x => {
    if (!(x.dependsOnIds || []).some(y => ids.includes(y))) return;
    x.dependsOnIds = x.dependsOnIds.filter(y => !ids.includes(y));
    const t = Object.assign({}, x.depTipos || {}); ids.forEach(y => delete t[y]); x.depTipos = t;
  });
  function normalizar(c) {
    const o = Object.assign({}, c);
    if (o.responsables !== undefined) { o.responsables = lista(o.responsables); o.responsable = o.responsables.join(', ') || null; }
    if (o.pctComplete !== undefined) o.pctComplete = Math.max(0, Math.min(100, Number(o.pctComplete) || 0));
    if (o.name !== undefined) o.name = String(o.name).trim();
    if (o.dependsOnIds !== undefined) o.dependsOnIds = (o.dependsOnIds || []).filter(Boolean);
    if (o.area !== undefined) o.area = o.area ? String(o.area).trim() || null : null;
    return o;
  }
  const nuevaAct = (M, extra) => Object.assign({ id: App.uid(), projectId: M.pid, name: 'Nueva actividad', sectionId: null, position: 0, responsables: [], responsable: null, startDate: null, deadline: null, duracion: null, pctComplete: 0, dependsOnIds: [], depTipos: {}, realStart: null, realEnd: null, baselineStart: null, baselineEnd: null, entregable: '', area: null, notes: '' }, extra);
  const enfocarLuego = key => setTimeout(() => P.enfocar(key, true), 30);

  /* ---------- Lo que la hoja le pide a la página (mismos nombres que en la app de gestión) ---------- */
  window.toast = (m, ok) => toast(m, ok);
  window.planSetOpt = (k, v) => {
    if (!(cur && cur.pid) && k === 'plegar' && /^p:/.test(v)) { const id = v.slice(2), ab = optsPort.abiertas || (optsPort.abiertas = []), i = ab.indexOf(id); if (i < 0) ab.push(id); else ab.splice(i, 1); }
    const o = optsDe(); P.cambiar(o, k, v); P.guardar(cur && cur.pid ? LS : LS_PORT, o); pintar(); };
  window.planOnAncho = forzar => { if (forzar || optsDe().zoom === 'ajustar') pintar(); };
  window.planOnPatch = (id, cambios) => {
    if (!editable()) return;
    const a = cur.M.activities.find(x => x.id === id); if (!a) return;
    if (cambios.name !== undefined && !String(cambios.name).trim()) { toast('El nombre no puede quedar vacío', false); pintar(); return; }
    let movidas = 0;
    hacer(`cambio en «${a.name}»`, M => { movidas = P.aplicarLocal(M.activities, id, normalizar(cambios), M.today); });
    if (movidas) toast(`✓ Guardado, ${movidas} fecha${movidas === 1 ? '' : 's'} corrida${movidas === 1 ? '' : 's'} por dependencias`);
  };
  // Copiar un valor a varias filas (agarradera, Ctrl+V, Ctrl+D): un solo «deshacer» para todo
  window.planOnRelleno = (items, campo, mensaje) => {
    if (!editable() || !items.length) return;
    hacer(campo === 'celdas' ? `pegar celdas en ${items.length} fila${items.length === 1 ? '' : 's'}` : `copiar ${campo || 'valores'} en ${items.length} fila${items.length === 1 ? '' : 's'}`,
      M => items.forEach(x => P.aplicarLocal(M.activities, x.id, normalizar(x.cambios), M.today)));
    toast(mensaje || `✓ ${campo ? campo.charAt(0).toUpperCase() + campo.slice(1) : 'Valor'} copiado en ${items.length} fila${items.length === 1 ? '' : 's'}`);
  };
  window.planOnRow = (acc, id, x) => {
    if (!editable()) return;
    const M = cur.M, a = M.activities.find(y => y.id === id); if (!a) return;
    if (acc === 'detalle') return window.planOnDetalle(id);
    if (acc === 'subir' || acc === 'bajar') {
      const l = ordenadas(M), her = l.filter(y => (y.sectionId || '') === (a.sectionId || ''));
      const i = her.indexOf(a), j = i + (acc === 'subir' ? -1 : 1);
      if (j < 0 || j >= her.length) { toast(acc === 'subir' ? 'Ya es la primera de su etapa' : 'Ya es la última de su etapa', false); return; }
      [her[i], her[j]] = [her[j], her[i]];
      let k = 0;
      return hacer('mover filas', () => numerar(l.map(y => ((y.sectionId || '') === (a.sectionId || '') ? her[k++] : y))));
    }
    if (acc === 'eliminar') {
      if (!confirm(`¿Eliminar la actividad «${a.name}»?\n\nPuedes deshacerlo con «↶ Deshacer» (Ctrl+Z).`)) return;
      hacer(`eliminar «${a.name}»`, M2 => { M2.activities = M2.activities.filter(y => y.id !== id); quitarDeps(M2, [id]); });
      return toast('Eliminada');
    }
    if (acc === 'mover') {
      const l = ordenadas(M), resto = l.filter(y => y.id !== id);
      let idx, sec;
      if (x && x.destino) { const t = resto.findIndex(y => y.id === x.destino); if (t < 0) return; idx = t + (x.despues ? 1 : 0); sec = resto[t].sectionId || null; }
      else if (x && x.sec) { sec = x.sec; idx = resto.findIndex(y => y.sectionId === sec); if (idx < 0) idx = resto.length; }
      else return;
      resto.splice(idx, 0, a);
      return hacer('mover filas', () => { a.sectionId = sec; numerar(resto); });
    }
    if (acc === 'insertar-arriba' || acc === 'insertar-debajo' || acc === 'duplicar') {
      const debajo = acc !== 'insertar-arriba', dup = acc === 'duplicar';
      const n = nuevaAct(M, { sectionId: a.sectionId || null, name: dup ? a.name + ' (copia)' : 'Nueva actividad' });
      if (dup) Object.assign(n, { responsables: a.responsables.slice(), responsable: a.responsable, entregable: a.entregable, area: a.area, startDate: a.startDate, deadline: a.deadline, duracion: a.duracion, dependsOnIds: a.dependsOnIds.slice(), depTipos: clonar(a.depTipos || {}) });
      else if (a.startDate || a.deadline) {
        // Un día hábil: debajo arranca al terminar la de arriba; arriba arranca con ella
        n.startDate = debajo ? P.cal.habilDesde(addDays(a.deadline || a.startDate, 1)) : (a.startDate || a.deadline);
        n.deadline = n.startDate; n.duracion = 1;
      }
      hacer(dup ? `duplicar «${a.name}»` : 'insertar fila', M2 => {
        const l = ordenadas(M2), t = l.indexOf(a);
        l.splice(debajo ? t + 1 : t, 0, n); M2.activities.push(n); numerar(l);
      });
      enfocarLuego(`${n.id}:name`);
      toast(dup ? '✓ Fila duplicada' : '✓ Fila insertada, escribe el nombre');
    }
  };
  // Pegar varias filas de Excel en «＋ Actividad»: Nombre, Responsable, Días hábiles
  window.planOnPegarFilas = (sectionId, filas) => {
    if (!editable()) return;
    const validas = filas.filter(f => f[0]);
    if (!validas.length) return;
    if (validas.length > 1 && !confirm(`¿Crear ${validas.length} actividades con lo que pegaste?\n(columnas: nombre, responsable, días hábiles)`)) return;
    hacer(`pegar ${validas.length} fila${validas.length === 1 ? '' : 's'}`, M => {
      let pos = M.activities.reduce((m, a) => Math.max(m, a.position || 0), -1);
      validas.forEach(f => {
        const dias = parseInt(f[2], 10), resp = lista(f[1]);
        M.activities.push(nuevaAct(M, { sectionId: sectionId || null, name: String(f[0]).slice(0, 500), position: ++pos, responsables: resp, responsable: resp.join(', ') || null, duracion: dias > 0 && dias <= 999 ? dias : null }));
      });
      P.adelantar(M.activities);
    });
    toast(`✓ ${validas.length} actividad${validas.length === 1 ? '' : 'es'} pegada${validas.length === 1 ? '' : 's'}`);
  };
  window.planOnAdd = (sectionId, inp) => {
    if (!editable()) return;
    const name = String(inp.value || '').trim(); if (!name) return;
    if (sectionId === '__area__') {
      const id = App.uid();
      hacer(`crear etapa «${name}»`, M => {
        const pos = M.sections.filter(s => !s.parentId).reduce((m, s) => Math.max(m, s.position || 0), -1) + 1;
        M.sections.push({ id, name: name.slice(0, 200), position: pos, parentId: null, enabled: true });
      });
      toast('✓ Etapa agregado');
      setTimeout(() => { const i = document.querySelector(`[data-sec-add="${id}"]`); if (i) i.focus(); }, 30);
      return;
    }
    hacer(`agregar «${name}»`, M => {
      const pos = M.activities.reduce((m, a) => Math.max(m, a.position || 0), -1) + 1;
      M.activities.push(nuevaAct(M, { sectionId: sectionId || null, name: name.slice(0, 500), position: pos }));
    });
    setTimeout(() => { const i = document.querySelector(`[data-sec-add="${sectionId || ''}"]`); if (i) i.focus(); }, 30);
  };
  window.planOnSection = (acc, id, extra) => {
    if (!editable()) return;
    const M = cur.M, sc = M.sections.find(x => x.id === id); if (!sc) return;
    if (acc === 'rename') {
      const n = prompt(sc.parentId ? 'Nombre de la subetapa:' : 'Nombre de la etapa:', sc.name);
      if (n === null || !n.trim() || n.trim() === sc.name) return;
      return hacer(`renombrar «${sc.name}»`, () => { sc.name = n.trim().slice(0, 200); });
    }
    if (acc === 'remove') {
      const hijos = M.sections.filter(x => x.parentId === id).map(x => x.id), todas = [id, ...hijos];
      const ids = M.activities.filter(a => todas.includes(a.sectionId)).map(a => a.id);
      if (!confirm(`¿Eliminar ${sc.parentId ? 'la subetapa' : 'la etapa'} «${sc.name}»${ids.length ? ` y sus ${ids.length} actividad${ids.length === 1 ? '' : 'es'}` : ''}${hijos.length ? ` (con ${hijos.length} subetapa${hijos.length === 1 ? '' : 's'})` : ''}?\n\nPuedes deshacerlo con «↶ Deshacer».`)) return;
      hacer(`eliminar etapa «${sc.name}»`, M2 => { M2.sections = M2.sections.filter(x => !todas.includes(x.id)); M2.activities = M2.activities.filter(a => !ids.includes(a.id)); quitarDeps(M2, ids); });
      return toast(`Etapa eliminada${ids.length ? ` con ${ids.length} actividad${ids.length === 1 ? '' : 'es'}` : ''}`);
    }
    if (acc === 'sacar') {
      return hacer('sacar subetapa', M2 => {
        const padre = M2.sections.find(x => x.id === sc.parentId);
        const tops = M2.sections.filter(x => !x.parentId).sort((a, b) => a.position - b.position);
        const i = padre ? tops.indexOf(padre) : tops.length - 1;
        sc.parentId = null; tops.splice(i + 1, 0, sc); tops.forEach((x, k) => { x.position = k; });
      });
    }
    if (acc === 'anidar') {
      const pa = M.sections.find(x => x.id === extra); if (!pa || pa.parentId || pa.id === id) return;
      if (M.sections.some(x => x.parentId === id)) { toast('Ese etapa tiene subetapas: no puede quedar dentro de otro', false); return; }
      const sueltas = M.activities.filter(a => a.sectionId === pa.id);
      if (!confirm(`¿Meter «${sc.name}» como subetapa de «${pa.name}»?${sueltas.length ? `\n\nLas ${sueltas.length} actividades que ya tiene «${pa.name}» quedan juntas en una subetapa nueva (le pones nombre ahora).` : ''}`)) return;
      let nombre = null;
      if (sueltas.length) { nombre = prompt(`Nombre de la subetapa con las actividades que ya tenía «${pa.name}»:`, pa.name); if (nombre === null) return; }
      hacer(`meter «${sc.name}» en «${pa.name}»`, M2 => {
        const her = M2.sections.filter(x => x.parentId === pa.id).sort((a, b) => a.position - b.position);
        if (sueltas.length) {
          const g = { id: App.uid(), name: (nombre || '').trim() || pa.name, position: 0, parentId: pa.id, enabled: true };
          M2.sections.push(g); her.unshift(g);
          sueltas.forEach(a => { a.sectionId = g.id; });
        }
        sc.parentId = pa.id; her.push(sc); her.forEach((x, k) => { x.position = k; });
        M2.sections.filter(x => !x.parentId).sort((a, b) => a.position - b.position).forEach((x, k) => { x.position = k; });
      });
      return toast(`✓ «${sc.name}» ahora es subetapa de «${pa.name}»`);
    }
    if (acc === 'mover') {
      const destino = extra && extra.destino, despues = !!(extra && extra.despues), dst = M.sections.find(x => x.id === destino);
      if (!dst || destino === id) return;
      const padre = dst.parentId || null;
      if (padre === id || (padre && M.sections.some(x => x.parentId === id))) { toast('Ese etapa tiene subetapas: solo se puede mover entre etapas principales', false); return; }
      hacer(`mover «${sc.name}»`, M2 => {
        const her = M2.sections.filter(x => (x.parentId || null) === padre && x.id !== id).sort((a, b) => a.position - b.position);
        const i = her.indexOf(dst); her.splice(despues ? i + 1 : i, 0, sc);
        sc.parentId = padre; her.forEach((x, k) => { x.position = k; });
      });
      return toast(`✓ «${sc.name}» ${despues ? 'después' : 'antes'} de «${dst.name}»`);
    }
  };
  // Comentarios (nubecita): se guardan aparte, sin pisar lo que otros escriben al tiempo
  window.planOnComentario = async (acc, actId, x) => {
    if (!cur || !cur.pid) return;
    try {
      if (acc === 'agregar') {
        if (cur.ro) { toast('Tu rol es de solo consulta', false); return; }
        const r = await App.api('POST', `/api/activities/${actId}/comentarios`, { texto: x.texto, fecha: x.fecha || null });
        const d = App.byId('activities', actId); if (d) d.comentarios = r.activity.comentarios || [];
        cur.M.notas.push(Object.assign({}, r.nota, { activityId: actId }));
        toast('✓ Comentario guardado');
      } else if (acc === 'borrar') {
        if (!confirm('¿Borrar este comentario?')) return;
        const r = await App.api('DELETE', `/api/activities/${actId}/comentarios/${x.noteId}`);
        const d = App.byId('activities', actId); if (d) d.comentarios = r.activity.comentarios || [];
        cur.M.notas = cur.M.notas.filter(n => n.id !== x.noteId);
      }
    } catch (e) { toast(e.message, false); }
    if (!planConFoco()) pintar();
    if (App.drawerOpen() && detalleId === actId) detalle(actId);
  };

  /* ---------- Detalle de una actividad (panel lateral) ---------- */
  let detalleId = null;
  window.planOnOpen = id => window.planOnDetalle(id);
  window.planOnDetalle = id => { detalleId = id; detalle(id); };
  function detalle(id) {
    if (!cur) return;
    const M = cur.M, a = M.activities.find(x => x.id === id); if (!a) return;
    P.etapas(M);
    const est = P.estado(a, M.today), ro = !editable();
    const cods = {}; M.activities.forEach(x => { cods[x.id] = x._cod || ''; });
    const deps = (a.dependsOnIds || []).filter(d => cods[d] != null).map(d => { const t = P.tipoDep(a, d); return `<span class="dep-chip" title="${esc(P.textoDep(t.t, t.d, t.u, cods[d]))}">${esc(P.etiquetaDep(a, d, cods[d]))}</span> <span class="muted">${esc((M.activities.find(x => x.id === d) || {}).name || '')}</span>`; });
    const cs = (M.notas || []).filter(n => n.activityId === id).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
    const f = v => (v ? esc(App.d.fmt(v)) : '—');
    const html = `<div class="d-top"><span class="faint" style="font-size:11.5px;font-weight:700">${esc(a._cod || '')}, ${esc(a._etapa || 'Sin etapa')}</span><button class="x" data-x="1" title="Cerrar (Esc)">✕</button></div><h2>${esc(a.name)}</h2>
      <div class="pd-meta"><span class="pl-est ${est.replace(' ', '-')}">${est}</span><span>${a.pctComplete || 0}% de avance</span>${a.critical ? '<span class="cp-chip">Ruta crítica</span>' : ''}</div>
      <div class="props pd-props">
        <div class="k">Plan</div><div class="v">${f(a.startDate)} → ${f(a.deadline)}${P.duracionDe(a) ? `, ${P.duracionDe(a)} días háb.` : ''}</div>
        <div class="k">Real</div><div class="v">${a.realStart || a.realEnd ? `${f(a.realStart)} → ${f(a.realEnd)}` : '—'}</div>
        ${a.baselineStart || a.baselineEnd ? `<div class="k">Línea base</div><div class="v">${f(a.baselineStart)} → ${f(a.baselineEnd)}</div>` : ''}
        <div class="k">Responsable</div><div class="v">${esc(P.respDe(a).join(', ') || '—')}</div>
        <div class="k">Área</div><div class="v">${esc(P.areasActividad(a, M.miembros).join(', ') || '—')}</div>
        <div class="k">Entregable</div><div class="v">${esc(a.entregable || '—')}</div>
        <div class="k">Depende de</div><div class="v">${deps.join('<br>') || '—'}</div>
      </div>
      <h4>Notas</h4>
      <textarea class="fld" id="pdNotas" rows="4" ${ro ? 'readonly' : ''} placeholder="${ro ? '' : 'Contexto, acuerdos, enlaces…'}">${esc(a.notes || '')}</textarea>
      <h4>Comentarios, ${cs.length}</h4>
      <div class="pd-cmts">${cs.map(n => `<div class="pd-c"><div class="faint">${esc(n.autor || '')}, ${esc(App.d.fmt(String(n.createdAt).slice(0, 10)))}${!ro ? ` <button class="lnk" data-borrar="${n.id}">borrar</button>` : ''}</div><div>${esc(n.texto).replace(/\n/g, '<br>')}</div></div>`).join('') || '<div class="faint">Sin comentarios todavía.</div>'}</div>
      ${ro ? '' : '<textarea class="fld" id="pdCmt" rows="2" placeholder="Escribe un comentario… (Ctrl+Enter guarda)"></textarea><div style="margin-top:6px"><button class="btn primary sm" data-cmt="1">Comentar</button></div>'}`;
    const d = App.openDrawer(html, { onClose: () => { detalleId = null; } });
    d.addEventListener('click', ev => {
      if (ev.target.closest('[data-x]')) return App.closeDrawer();
      const b = ev.target.closest('[data-borrar]'); if (b) return window.planOnComentario('borrar', id, { noteId: b.dataset.borrar });
      if (ev.target.closest('[data-cmt]')) enviarCmt();
    });
    const enviarCmt = () => { const t = $('#pdCmt', d); if (!t || !t.value.trim()) return; const v = t.value.trim(); t.value = ''; window.planOnComentario('agregar', id, { texto: v }); };
    const ta = $('#pdCmt', d); if (ta) ta.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); enviarCmt(); } });
    const notas = $('#pdNotas', d);
    if (!ro) notas.addEventListener('change', () => { if (notas.value !== (a.notes || '')) window.planOnPatch(id, { notes: notas.value }); });
  }

  /* ---------- Involucrados del proyecto (nombre, área, rol) ---------- */
  function involucrados(pidX) {
    const pid = pidX || (cur && cur.pid); if (!pid) return;
    const p = App.byId('projects', pid); if (!p) return;
    const ro = pidX ? !App.canEdit() : !editable();
    let ms = clonar(p.miembros || []);
    const fila = (m, i) => `<tr data-i="${i}"><td><input class="fld" data-k="nombre" value="${esc(m.nombre || '')}" list="pdGente" ${ro ? 'readonly' : ''} placeholder="Nombre"></td><td><input class="fld" data-k="area" value="${esc(m.area || '')}" list="pdAreas" ${ro ? 'readonly' : ''} placeholder="Área"></td><td><input class="fld" data-k="rol" value="${esc(m.rol || '')}" ${ro ? 'readonly' : ''} placeholder="Rol"></td>${ro ? '' : '<td><button class="btn sm" data-q="1" title="Quitar">✕</button></td>'}</tr>`;
    const pintarLista = () => {
      const areas = [...new Set(ms.map(m => m.area).filter(Boolean))];
      return `<datalist id="pdGente">${(App.S.people || []).map(x => `<option value="${esc(x.name)}">`).join('')}</datalist><datalist id="pdAreas">${areas.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        <table class="lst pd-inv"><thead><tr><th>Nombre</th><th>Área</th><th>Rol</th>${ro ? '' : '<th></th>'}</tr></thead><tbody>${ms.map(fila).join('') || `<tr><td colspan="4" class="faint">Aún no hay involucrados.</td></tr>`}</tbody></table>
        ${ro ? '' : '<div style="margin-top:10px;display:flex;gap:8px"><button class="btn" data-add="1">+ Agregar persona</button><span class="sp"></span><button class="btn primary" data-ok="1">Guardar</button></div>'}`;
    };
    const d = App.openDrawer(`<div class="d-top"><span class="faint" style="font-size:11.5px;font-weight:700">${esc(App.projectName(p))}</span><button class="x" data-x="1" title="Cerrar (Esc)">✕</button></div><h2>Involucrados</h2>
      <p class="muted" style="font-size:12.5px;margin:0 0 12px">Quiénes participan y de qué área son. Con esto, el plan colorea por área, sugiere responsables y deja agrupar por «Área responsable».</p><div id="pdInv">${pintarLista()}</div>`);
    const leer = () => { $$('#pdInv tbody tr[data-i]').forEach(tr => { const m = ms[Number(tr.dataset.i)]; tr.querySelectorAll('input[data-k]').forEach(i => { m[i.dataset.k] = i.value.trim(); }); }); };
    const $$ = (s) => Array.from(d.querySelectorAll(s));
    d.addEventListener('click', ev => {
      if (ev.target.closest('[data-x]')) return App.closeDrawer();
      if (ro) return;
      if (ev.target.closest('[data-add]')) { leer(); ms.push({ nombre: '', area: '', rol: '' }); $('#pdInv', d).innerHTML = pintarLista(); const l = $$('#pdInv input[data-k=nombre]'); if (l.length) l[l.length - 1].focus(); }
      const q = ev.target.closest('[data-q]'); if (q) { leer(); ms.splice(Number(q.closest('tr').dataset.i), 1); $('#pdInv', d).innerHTML = pintarLista(); }
      const okb = ev.target.closest('[data-ok]');
      if (okb && !okb.disabled) {
        okb.disabled = true; leer();
        const limpios = ms.filter(m => m.nombre).map(m => ({ nombre: m.nombre.slice(0, 120), area: (m.area || '').slice(0, 120), rol: (m.rol || '').slice(0, 120) }));
        App.guard(async () => { await App.patch('projects', p.id, { miembros: limpios }); App.closeDrawer(); toast('✓ Involucrados guardados'); if (pidX) App.render(); else if (cur && cur.pid === p.id) { cur.M = modelo(p.id); pintar(); } }).finally(() => { okb.disabled = false; });
      }
    });
  }

  /* ---------- Línea base y fecha meta ---------- */
  function fijarLineaBase(otraVez) {
    if (!editable()) return;
    const msg = otraVez
      ? '¿Volver a fijar la línea base con las fechas proyectadas de hoy? La línea base anterior se reemplaza y el desvío vuelve a cero.'
      : '¿Fijar la línea base? Las fechas planeadas de hoy quedan congeladas. Desde ahí, lo que se mueve es lo proyectado (por fechas reales y dependencias) y se ve el desvío contra lo pactado.';
    if (!confirm(msg)) return;
    const pid = cur.pid, at = new Date().toISOString();
    hacer('fijar línea base', M => { M.activities.forEach(a => { a.baselineStart = a.startDate || null; a.baselineEnd = a.deadline || null; }); M.lineaBase = at; });
    App.patch('projects', pid, { linea_base_at: at }).then(() => { toast('Línea base fijada'); pintar(); }).catch(() => {});
  }
  function quitarLineaBase() {
    if (!editable() || !confirm('¿Quitar la línea base? Se pierde la comparación contra lo pactado.')) return;
    const pid = cur.pid;
    hacer('quitar línea base', M => { M.activities.forEach(a => { a.baselineStart = null; a.baselineEnd = null; }); M.lineaBase = null; });
    App.patch('projects', pid, { linea_base_at: null }).then(() => { toast('Línea base quitada'); pintar(); }).catch(() => {});
  }
  // Cronograma desde la app de gestión: misma estructura (etapas, subetapas, actividades,
  // precedencias, responsables, línea base, fecha meta e involucrados). Se trae con un enlace compartido;
  // de ahí en adelante se gestiona aquí. Las propuestas sin aprobar del enlace no se traen.
  function traerDeGestion(btn) {
    if (!editable()) return;
    const pid = cur.pid, M = cur.M, hay = M.activities.length + M.sections.length;
    const pop = App.openPop(btn, `<div class="lbl">Traer el cronograma de la app de gestión</div>
      <div style="padding:0 10px 4px;font-size:12.5px" class="faint">Pega el enlace compartido (gestionamarilo.vercel.app/share/…). Se trae completo y desde ahí se sigue gestionando aquí.</div>
      <div style="padding:0 10px"><input class="fld" data-g="url" placeholder="https://gestionamarilo.vercel.app/share/…" style="width:100%"></div>
      ${hay ? `<label class="mi" style="cursor:pointer;font-size:12.5px"><input type="checkbox" data-g="reemplazar" checked style="width:auto"> Reemplazar lo que ya tiene este cronograma (${M.activities.length} actividades)</label>` : ''}
      <div data-g="msg" style="padding:0 10px;font-size:12.5px"></div>
      <div class="row" style="justify-content:flex-end;padding:4px 10px 8px"><button class="btn primary sm" data-g="ok">Traer cronograma</button></div>`, { width: 400 });
    pop.onclick = e => {
      const ok = e.target.closest('[data-g=ok]'); if (!ok || ok.disabled) return;
      const url = pop.querySelector('[data-g=url]').value.trim(), reemplazar = !!(pop.querySelector('[data-g=reemplazar]') || {}).checked;
      const msg = pop.querySelector('[data-g=msg]'); ok.disabled = true; msg.textContent = 'Leyendo el enlace…';
      App.guard(async () => {
        try {
          const d = await App.api('POST', '/api/importar/gestion', { url });
          const acts = d.activities.filter(a => !a.propuesta), props = d.activities.length - acts.length;
          if (hay && !reemplazar && !confirm('Se agregará al cronograma actual sin borrar nada. ¿Seguir?')) { ok.disabled = false; msg.textContent = ''; return; }
          const c = {
            sections: { upsert: d.sections.map(x => Object.assign({ id: x.id }, aNativoSec(x))), remove: reemplazar ? M.sections.map(x => x.id).filter(id => !d.sections.some(y => y.id === id)) : [] },
            activities: { upsert: acts.map(x => Object.assign({ id: x.id }, aNativo(x))), remove: reemplazar ? M.activities.map(x => x.id).filter(id => !acts.some(y => y.id === id)) : [] },
          };
          const r = await App.api('POST', '/api/plan/' + pid, Object.assign({ registrar: true }, c));
          App.S.activities = App.S.activities.filter(a => a.project_id !== pid).concat(r.activities);
          App.S.sections = (App.S.sections || []).filter(x => x.project_id !== pid).concat(r.sections);
          // Involucrados (sin repetir), fecha meta y línea base
          const p = App.byId('projects', pid), ms = (p.miembros || []).slice();
          d.miembros.forEach(m => { if (m && m.nombre && !ms.some(x => P.norm(x.nombre) === P.norm(m.nombre))) ms.push({ nombre: String(m.nombre).slice(0, 120), area: String(m.area || '').slice(0, 120), rol: String(m.rol || '').slice(0, 120) }); });
          const patch = { miembros: ms };
          if (d.project.fechaMeta) patch.fecha_meta = d.project.fechaMeta;
          if (d.project.lineaBaseAt) patch.linea_base_at = d.project.lineaBaseAt;
          await App.patch('projects', pid, patch);
          App.closePop(true);
          toast(`✓ Cronograma traído: ${d.sections.length} etapas y ${acts.length} actividades${props ? ` (${props} propuestas sin aprobar no se trajeron)` : ''}`);
          App.render(); // la ficha, el avance de fase y el cronograma se actualizan juntos
        } catch (ex) { msg.innerHTML = `<span style="color:var(--crit)">${esc(ex.message)}</span>`; ok.disabled = false; }
      });
    };
  }
  /* ---------- Subir un cronograma desde Excel (o CSV) ----------
     Columnas que reconoce (en cualquier orden, con estos nombres o parecidos): Etapa, Actividad, Responsable,
     Inicio, Fin, Duración (días), Avance (%), Hito, Entregable. Si no hay columna Etapa, una fila con nombre
     y sin fechas se toma como etapa (así exportan muchos Gantt). */
  const PLANTILLA_CRONO = 'Etapa;Actividad;Responsable;Inicio;Fin;Avance;Hito;Entregable\n0. Arranque;Kick off;Ana Pérez;2026-12-01;2026-12-01;0;sí;Equipo y alcance acordados\n0. Arranque;Plan de trabajo;Ana Pérez;2026-12-02;2026-12-15;0;;Cronograma validado\n1. Diseño;Levantamiento de requisitos;Juan Gómez;2026-12-16;2027-01-20;0;;Documento de requisitos\n';
  function fechaDe(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5); return d.toISOString().slice(0, 10); }
    const t = String(v).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    return null;
  }
  function leerCrono(filas) {
    const N = x => P.norm(String(x == null ? '' : x));
    const RX = { etapa: /etapa|capitulo|fase|grupo|seccion|entregable principal/, act: /actividad|tarea|nombre|descripcion/, resp: /responsable|dueno|encargad|asignad/, ini: /inicio|comienzo|desde|start/, fin: /^fin|fin$|termino|hasta|vence|finaliza|end/, dur: /duracion|dias/, av: /avance|progreso|complet|%/, hito: /hito/, ent: /entregable|resultado esperado/ };
    let h = -1, col = {};
    for (let i = 0; i < Math.min(20, filas.length) && h < 0; i++) {
      const f = (filas[i] || []).map(N); const c = {};
      f.forEach((t, j) => { if (!t) return; for (const k of Object.keys(RX)) if (c[k] == null && RX[k].test(t) && !(k === 'etapa' && RX.act.test(t)) && !(k === 'ent' && c.etapa === j)) { c[k] = j; break; } });
      if (c.act != null) { h = i; col = c; }
    }
    if (h < 0) return null;
    const val = (f, k) => (col[k] == null ? null : f[col[k]]);
    const secs = [], acts = []; let sec = null, pos = 0;
    const secDe = nombre => { let x = secs.find(z => P.norm(z.name) === P.norm(nombre)); if (!x) { x = { id: App.uid(), name: String(nombre).trim().slice(0, 200), position: secs.length, parent_id: null, enabled: true }; secs.push(x); pos = 0; } return x; };
    filas.slice(h + 1).forEach(f => {
      const nombre = val(f, 'act'); if (nombre == null || String(nombre).trim() === '') { if (col.etapa != null && val(f, 'etapa')) sec = secDe(val(f, 'etapa')); return; }
      const ini = fechaDe(val(f, 'ini')), fin = fechaDe(val(f, 'fin'));
      if (col.etapa != null && val(f, 'etapa')) sec = secDe(val(f, 'etapa'));
      else if (col.etapa == null && !ini && !fin && val(f, 'resp') == null) { sec = secDe(nombre); return; }
      let av = val(f, 'av'); av = av == null || av === '' ? 0 : typeof av === 'number' ? (av <= 1 ? av * 100 : av) : Number(String(av).replace('%', '').replace(',', '.')) || 0;
      const hv = N(val(f, 'hito')), hito = /^(si|x|1|true|hito)$/.test(hv) || (!!ini && ini === fin && col.hito == null);
      const dur = Number(val(f, 'dur')) || null;
      acts.push({ id: App.uid(), section_id: sec ? sec.id : null, name: String(nombre).trim().slice(0, 300), responsable: String(val(f, 'resp') || '').trim().slice(0, 200), inicio: ini || fin, fin: fin || ini, avance: Math.max(0, Math.min(100, Math.round(av))), hito, position: pos++, duracion: dur, deps: [], dep_tipos: {}, entregable: String(val(f, 'ent') || '').trim().slice(0, 300), area: '', notas: '' });
    });
    const NOMC = { etapa: 'Etapa', act: 'Actividad', resp: 'Responsable', ini: 'Inicio', fin: 'Fin', dur: 'Duración', av: 'Avance', hito: 'Hito', ent: 'Entregable' };
    return acts.length ? { secs, acts, cols: Object.keys(col).map(k => NOMC[k] || k) } : null;
  }
  function subirExcel(btn) {
    if (!editable()) return;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.csv';
    inp.onchange = () => App.guard(async () => {
      const file = inp.files[0]; if (!file) return;
      if (file.size > 3 * 1024 * 1024) return toast('El archivo pasa de 3 MB', false);
      let hojas;
      if (/\.csv$/i.test(file.name)) { const t = await file.text(), sep = (t.split('\n')[0].match(/;/g) || []).length >= (t.split('\n')[0].match(/,/g) || []).length ? ';' : ','; hojas = [{ nombre: file.name, filas: t.split(/\r?\n/).map(l => l.split(sep).map(x => x.replace(/^"|"$/g, '').trim() || null)) }]; }
      else if (/\.xlsx$/i.test(file.name)) {
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
        toast('Leyendo el Excel…'); hojas = (await App.api('POST', '/api/excel/leer', { archivo: b64 })).hojas;
      } else return toast('Suba un archivo .xlsx o .csv', false);
      const cand = hojas.map(hj => ({ hj, r: leerCrono(hj.filas) })).filter(x => x.r).sort((a, b) => b.r.acts.length - a.r.acts.length);
      if (!cand.length) return toast('No encontré una fila de títulos con «Actividad». Use la plantilla («⋯ Más › Plantilla de cronograma»).', false);
      const { hj, r } = cand[0], pid = cur.pid, M = cur.M, hay = M.activities.length + M.sections.length;
      const pop = App.openPop(btn, `<div class="lbl">Subir cronograma desde Excel</div>
        <div style="padding:0 12px 6px;font-size:13px;line-height:1.5">En la hoja <b>${esc(hj.nombre)}</b> encontré <b>${r.secs.length}</b> etapa${r.secs.length === 1 ? '' : 's'} y <b>${r.acts.length}</b> actividad${r.acts.length === 1 ? '' : 'es'} (${r.acts.filter(a => a.hito).length} hitos).<br><span class="faint">Columnas leídas: ${esc(r.cols.join(', '))}. Las dependencias se agregan después arrastrando las flechas.</span></div>
        ${hay ? `<label class="mi" style="cursor:pointer;font-size:12.5px"><input type="checkbox" data-x="reemplazar" checked style="width:auto"> Reemplazar lo que ya tiene (${M.activities.length} actividades)</label>` : ''}
        <div class="row" style="justify-content:flex-end;padding:4px 10px 8px"><button class="btn primary sm" data-x="ok">Cargar cronograma</button></div>`, { width: 400 });
      pop.onclick = e => { const ok = e.target.closest('[data-x=ok]'); if (!ok || ok.disabled) return; ok.disabled = true;
        const reemplazar = !!(pop.querySelector('[data-x=reemplazar]') || {}).checked;
        App.guard(async () => {
          const c = { sections: { upsert: r.secs, remove: reemplazar ? M.sections.map(x => x.id) : [] }, activities: { upsert: r.acts, remove: reemplazar ? M.activities.map(x => x.id) : [] } };
          const res = await App.api('POST', '/api/plan/' + pid, Object.assign({ registrar: true }, c));
          App.S.activities = App.S.activities.filter(a => a.project_id !== pid).concat(res.activities);
          App.S.sections = (App.S.sections || []).filter(x => x.project_id !== pid).concat(res.sections);
          App.closePop(true); toast(`✓ Cronograma cargado: ${r.secs.length} etapas y ${r.acts.length} actividades`); App.render();
        });
      };
    });
    inp.click();
  }
  function plantillaCrono() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + PLANTILLA_CRONO], { type: 'text/csv;charset=utf-8' })); a.download = 'plantilla-cronograma.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  function fechaMeta(btn) {
    if (!editable()) return;
    const pid = cur.pid, p = App.byId('projects', pid);
    App.editDate(btn, p.fecha_meta || null, v => {
      App.patch('projects', pid, { fecha_meta: v || null }).then(() => { if (cur && cur.pid === pid) { cur.M.fechaMeta = v || null; pintar(); } }).catch(() => {});
    });
  }

  /* ---------- Mesa de trabajo: el cronograma a pantalla completa ---------- */
  function toggleMesa(on) {
    const antes = mesa;
    mesa = on === undefined ? !mesa : !!on;
    document.documentElement.classList.toggle('mesa', mesa);
    if (antes !== mesa) pintar();
  }
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && mesa && !App.drawerOpen() && !App.popOpen() && !document.querySelector('.pl-selpop')) toggleMesa(false); });
  window.addEventListener('hashchange', () => { if (mesa) toggleMesa(false); });

  /* ---------- Cabecera: guardado, línea base, indicadores y botones ---------- */
  const fmt = v => (v ? App.d.fmt(v) : '—');
  function kpis(M) {
    const s = M.summary; if (!s || !s.total) return '';
    const dif = M.fechaMeta && s.fechaFinal && !M.cerrado ? P.cal.difHabiles(M.fechaMeta, s.fechaFinal) : null; // cerrado: no se compara contra la meta
    const delta = s.avanceEsperado != null ? s.avance - s.avanceEsperado : null;
    return `<span class="mesa-kpis">
      <span title="Promedio del avance de las actividades vs. lo que deberían llevar hoy según sus fechas"><b>${s.avance}%</b> avance${s.avanceEsperado != null ? `, plan ${s.avanceEsperado}%${delta < -10 ? ' <em style="color:var(--crit-ink)">▼</em>' : ''}` : ''}</span>
      <span>Fin <b>${esc(fmt(s.fechaFinal))}</b>${M.fechaMeta ? `, meta ${esc(fmt(M.fechaMeta))}${dif != null ? ` <em style="color:${dif > 0 ? 'var(--crit)' : 'var(--good)'}">${dif > 0 ? `+${dif} háb.` : dif < 0 ? `${dif} háb.` : 'justo'}</em>` : ''}` : ''}</span>
      <span><b>${s.completadas}/${s.total}</b> listas</span>
      ${s.retrasos ? `<span style="color:var(--crit-ink)"><b>${s.retrasos}</b> atrasada${s.retrasos === 1 ? '' : 's'}</span>` : ''}
      ${s.rutaCritica ? `<span title="Actividades sin holgura: si una se atrasa, se atrasa toda la iniciativa" style="color:${s.rutaCriticaEnRiesgo ? 'var(--cp-late-ink)' : 'var(--cp-ink)'}"><b>${s.rutaCritica}</b> en ruta crítica${s.rutaCriticaEnRiesgo ? ` (${s.rutaCriticaEnRiesgo} en riesgo)` : ''}</span>` : ''}
    </span>`;
  }
  function cabecera() {
    const M = cur.M, ed = editable(), p = cur.pid ? App.byId('projects', cur.pid) : null;
    const n = pila.filter(x => x.pid === cur.pid).length;
    const lbF = p && M.lineaBase ? new Date(M.lineaBase).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    // Arriba solo la línea de cifras; los botones van al final de la barra de filtros (como en Riesgos y el Portafolio)
    return `<div class="plan-head-l">${kpis(M)}${p && M.lineaBase ? `<span class="lb-chip" title="Las fechas de la línea base no se mueven: se compara contra ellas. Se cambia en «⋯ Más».">Línea base del ${esc(lbF)}</span>` : ''}<span id="plan-saving" class="saving-dot" style="opacity:${guardando ? 1 : 0}">guardando…</span></div>`;
  }
  function acciones() {
    const ed = editable(), p = cur.pid ? App.byId('projects', cur.pid) : null;
    const n = pila.filter(x => x.pid === cur.pid).length;
    const enFicha = !!cur.el.closest('#pTab'); // en la ficha la novedad se escribe arriba, en el encabezado
    return `<span class="plan-acc" data-plan-acc>
        ${p && ed && App.ArmarIA ? App.ArmarIA.boton('cronograma', p.id) : ''}
        ${p && ed ? `<button class="btn sm ic" data-ph="undo" ${n ? '' : 'disabled'} title="${n ? 'Deshacer: ' + esc(pila.filter(x => x.pid === cur.pid).slice(-1)[0].desc) + ' (Ctrl+Z)' : 'Nada que deshacer'}" aria-label="Deshacer">↶</button>` : ''}
        ${p && App.Novedades && !App.store.get('nv.panel', true) ? `<button class="btn sm" data-ph="nvver" title="Mostrar el panel de novedades">Novedades${App.Novedades.lista(p.id).length ? ' ' + App.Novedades.lista(p.id).length : ''}</button>` : ''}
        ${p && ed && App.Novedades && !enFicha ? '<button class="btn amarillo sm" data-ph="novedad" title="Contar qué avanzó, qué está bloqueado o qué se decidió">+ Novedad</button>' : ''}
        ${App.zoomCtl('crono')}
        ${mesa ? '<button class="btn sm mesa-btn on" data-ph="mesa" title="Volver a la vista normal (Esc)">✕ Salir de mesa</button>' : `<button class="btn sm" data-ph="mas" aria-haspopup="menu">⋯ Más</button>`}
        ${p && ed ? '<button class="btn primary sm" data-ph="nueva">+ Actividad</button>' : ''}
      </span>`;
  }

  /* ---------- Pintar ---------- */
  function pintar() {
    if (!cur || !document.body.contains(cur.el)) return;
    const o = optsDe();
    o.owner = o.editable = editable();
    const head = $('.plan-head', cur.el), body = $('#plan-body', cur.el);
    avisoCerrado();
    if (cur.pid && !(cur.M.activities || []).length && !(cur.M.sections || []).length && !cur.armar) {
      head.innerHTML = '';
      body.innerHTML = editable() ? `<div class="cr-vacio"><div class="cr-ill" aria-hidden="true"><i></i><i></i><i></i></div><div><h3>Esta iniciativa aún no tiene cronograma</h3>
        <p>La forma más rápida es subir el Excel con las actividades. También puede empezar a mano con la primera etapa.</p>
        <div class="cr-acc"><button class="btn amarillo" data-cv="excel">Subir Excel</button><button class="btn ghost" data-cv="etapa">Crear la primera etapa</button><button class="t-lnk" data-cv="plantilla">Descargar plantilla</button></div></div></div>`
        : '<div class="cr-vacio"><div><h3>Esta iniciativa aún no tiene cronograma</h3><p>Cuando el equipo lo cargue aparecerá aquí.</p></div></div>';
      body.onclick = e => { const b = e.target.closest('[data-cv]'); if (!b) return; const k = b.dataset.cv;
        if (k === 'excel') subirExcel(b); if (k === 'plantilla') plantillaCrono();
        if (k === 'etapa') { cur.armar = true; pintar(); const i = [...cur.el.querySelectorAll('tr.pl-add input')].find(x => /Nueva etapa/.test(x.placeholder)); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } } };
      return;
    }
    body.onclick = null;
    // Fila 2: la parte de la sección (Gantt o Tabla), con el mismo selector de las demás secciones de la ficha
    head.innerHTML = App.seg('Ver como', [['gantt', 'Gantt'], ['tabla', 'Tabla completa']], o.vista === 'tabla' ? 'tabla' : 'gantt', 'data-ph-vista') + cabecera();
    o.segVista = true;
    const wrap = $('#pl-wrap', body), keep = wrap ? [wrap.scrollLeft, wrap.scrollTop] : null;
    o.barraExtra = acciones();
    o.vacioHtml = cur.pid ? (editable() ? 'Escriba el nombre de la primera etapa abajo («＋ Nueva etapa») y Enter. También puede pegar filas copiadas de Excel.' : 'Aún no hay actividades en este plan.') : 'Aún no hay actividades en ninguna iniciativa.';
    const ancho = (body.clientWidth || cur.el.clientWidth || 1100) - (o.panel ? 236 : 0);
    o.anchoTL = P.anchoAjuste(ancho, (o.vista === 'tabla' ? 1300 : 700) + P.extraNombre());
    body.style.zoom = App.zoomDe('crono'); body.style.setProperty('--plz', App.zoomDe('crono'));
    body.innerHTML = P.render(cur.M, o);
    if (o.zoom === 'ajustar') { const a = P.medirAjuste(body); if (a && Math.abs(a - o.anchoTL) > 3) { o.anchoTL = a; body.innerHTML = P.render(cur.M, o); } }
    const n = $('#pl-wrap', body); if (n && keep) { n.scrollLeft = keep[0]; n.scrollTop = keep[1]; } else if (n) irAHoy(n);
    requestAnimationFrame(() => P.dibujarLineas());
    if (cur.pid && App.Novedades) App.Novedades.marcar(cur.el, cur.pid);
  }
  // Iniciativa cerrada o cancelada: el cronograma queda cerrado (solo consulta y sin alertas). Quien edita puede abrirlo para corregir algo.
  function avisoCerrado() {
    const av = $('.plan-cerrado', cur.el); if (!av) return;
    const p = cur.pid && App.byId('projects', cur.pid);
    if (!p || !cur.M.cerrado) { av.hidden = true; av.innerHTML = ''; return; }
    const fase = App.faseK(p) === 'cancelada' ? 'cancelada' : 'cerrada', puede = !cur.ro;
    av.hidden = false; av.classList.toggle('abierto', !!cur.abrir);
    av.innerHTML = cur.abrir
      ? `<i class="ico ico-alerta" aria-hidden="true"></i><span><b>Editando un cronograma cerrado.</b> La iniciativa sigue ${fase}: sus fechas no generan alertas ni atrasos.</span><button class="btn sm" data-pc="cerrar">Listo, volver a cerrar</button>`
      : `<i class="ico ico-ok" aria-hidden="true"></i><span><b>Cronograma cerrado.</b> La iniciativa está ${fase}: sus actividades quedan como registro y no generan alertas, atrasos ni avisos de próximos hitos.${puede ? '' : ' Solo consulta.'}</span>${puede ? '<button class="btn sm ghost" data-pc="abrir" title="Para corregir algo puntual. Para reactivarla, cambie la fase de la iniciativa.">Editar de todos modos</button>' : ''}`;
  }
  // Al abrir el cronograma, la línea de tiempo queda sobre hoy: hoy se ve cerca del borde izquierdo del Gantt, con unos días antes
  function irAHoy(wrap) {
    const hoy = wrap.querySelector('.pl-hoy'); if (!hoy) return;
    const z = Number(App.zoomDe('crono')) || 1, W = wrap.getBoundingClientRect();
    // lo que queda fijo a la izquierda (ID y Actividad) tapa parte de la vista
    const fijas = [...wrap.querySelectorAll('thead th.pl-sk')].reduce((m, th) => Math.max(m, (th.getBoundingClientRect().right - W.left) / z), 0);
    const x = (hoy.getBoundingClientRect().left - W.left) / z + wrap.scrollLeft, visible = wrap.clientWidth - fijas;
    if (visible < 160) return;
    const ahora = x - wrap.scrollLeft; if (ahora >= fijas + 40 && ahora <= wrap.clientWidth - 80) return; // hoy ya se ve
    wrap.scrollLeft = Math.max(0, x - fijas - visible * 0.25);
  }
  function montar(el, pid, M) {
    cur = { el, pid, M, ro: !App.puedeRegistrar() };
    el.innerHTML = `<div class="pf-plan${pid ? '' : ' port'}"><div class="plan-cerrado" hidden></div><div class="plan-head"></div><div id="plan-body"></div></div>`;
    // Filtros del cronograma (Etapa o Área, Responsable): la misma lista desplegable de todo el sitio
    $('#plan-body', el).addEventListener('click', ev => {
      const b = ev.target.closest('[data-plf]'); if (!b) return;
      const F = P.filtros && P.filtros(); if (!F) return;
      const o = optsDe();
      if (b.dataset.plf === 'grupo') return App.fddLista(b, { titulo: F.agr === 'area' ? 'Área' : 'Etapa', ops: [{ v: '', t: F.agr === 'area' ? 'Todas las áreas' : 'Todas las etapas' }, ...F.grupos], sel: o.grupo || '', ancho: 320, onPick: v => window.planSetOpt('grupo', v || null) });
      if (b.dataset.plf === 'resp') return App.fddLista(b, { titulo: 'Responsable', ops: [{ v: '', t: 'Todos' }, ...F.personas.map(p => ({ v: p, t: p }))], sel: F.personas.find(p => P.norm(p) === P.norm(o.resp)) || '', ancho: 280, onPick: v => window.planSetOpt('resp', v) });
    });
    $('.plan-cerrado', el).addEventListener('click', ev => { const b = ev.target.closest('[data-pc]'); if (!b) return; cur.abrir = b.dataset.pc === 'abrir'; pintar(); });
    el.addEventListener('click', ev => {
      const sv = ev.target.closest('[data-ph-vista]'); if (sv) return window.planSetOpt('vista', sv.dataset.phVista);
      const b = ev.target.closest('[data-ph]'); if (!b || b.disabled) return;
      const a = b.dataset.ph;
      if (a === 'undo') deshacer();
      if (a === 'nvver') { App.store.set('nv.panel', true); return App.render(); }
      if (a === 'novedad') return App.Novedades.editor(b, cur.pid, null);
      if (a === 'lb') fijarLineaBase(false);
      if (a === 'lb-otra') fijarLineaBase(true);
      if (a === 'lb-quitar') quitarLineaBase();
      if (a === 'meta') fechaMeta(b);
      if (a === 'inv') involucrados();
      if (a === 'gestion') traerDeGestion(b);
      if (a === 'mesa') toggleMesa();
      if (a === 'nueva') { // lleva al renglón «＋ Actividad» de la etapa elegida (o de la última) y lo deja listo para escribir
        const ins = [...cur.el.querySelectorAll('tr.pl-add input')]; const act = ins.filter(i => /Actividad/.test(i.placeholder)); const i = act[act.length - 1] || ins[ins.length - 1];
        if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } else toast('Primero cree una etapa abajo («＋ Nueva etapa»)', false);
      }
      if (a === 'mas') {
        const M = cur.M, p = cur.pid ? App.byId('projects', cur.pid) : null, ed = editable(), it = [];
        if (p && ed) { it.push({ id: 'excel', label: 'Subir Excel' }); it.push({ id: 'gestion', label: 'Traer de la app de gestión' }); it.push({ id: 'plantilla', label: 'Plantilla de cronograma (Excel)' }); }
        if (p && ed) { if (M.lineaBase) { it.push({ id: 'lb-otra', label: 'Volver a fijar la línea base' }); it.push({ id: 'lb-quitar', label: 'Quitar la línea base' }); } else it.push({ id: 'lb', label: 'Fijar línea base' }); }
        if (p) { it.push({ id: 'meta', label: (p.fecha_meta ? 'Fecha meta: ' + App.d.fmtShort(p.fecha_meta) : 'Fecha meta') }); it.push({ id: 'inv', label: 'Involucrados' + ((p.miembros || []).length ? ', ' + p.miembros.length : '') }); }
        if (p) { it.push('-'); it.push({ id: 'pdf', label: 'Descargar PDF' }); it.push({ id: 'xlsx', label: 'Exportar a Excel' }); if (App.esAdmin()) it.push({ id: 'enlace', label: 'Compartir enlace de solo lectura' }); }
        it.push('-'); it.push({ id: 'mesa', label: 'Mesa de trabajo (pantalla completa)' }); if (p) it.push({ id: 'ayuda', label: 'ⓘ Cómo se usa el cronograma' });
        return App.menu(b, it, m => {
          if (m === 'excel') subirExcel(b); if (m === 'plantilla') plantillaCrono(); if (m === 'gestion') traerDeGestion(b); if (m === 'lb') fijarLineaBase(false); if (m === 'lb-otra') fijarLineaBase(true); if (m === 'lb-quitar') quitarLineaBase();
          if (m === 'pdf') return App.Exportar.pdf('cronograma', p.id); if (m === 'xlsx') return App.Exportar.cronogramaXlsx(p.id); if (m === 'enlace') return App.Exportar.compartir(b, p.id, 'cronograma');
          if (m === 'meta') fechaMeta(b); if (m === 'inv') involucrados(); if (m === 'mesa') toggleMesa();
          if (m === 'ayuda') App.openPop(b, '<div class="lbl">Cómo se usa</div><div style="padding:0 12px 12px;font-size:13px;line-height:1.55">Todo se edita aquí mismo y se guarda solo. Si mueves el fin de una actividad, lo que depende de ella se corre en cascada (días hábiles, sin fines de semana ni festivos de Colombia). Flechas: arrastra el punto del final de una barra hasta otra actividad para conectarlas; haz clic en una flecha para cambiarla o quitarla. Ctrl+Z deshace.</div>', { width: 360 });
        }, 270);
      }
    });
    pintar();
  }
  // Un proyecto: el plan completo, editable
  function render(el, pid) { montar(el, pid, modelo(pid)); }

  // Todo el portafolio: cada proyecto es una etapa y sus etapas, subetapas (solo lectura)
  function modeloPortafolio(pids) {
    const sections = [], activities = [], notas = [], miembros = [];
    let base = null;
    pids.forEach((pid, i) => {
      const p = App.byId('projects', pid), M = modelo(pid), raiz = 'p:' + pid;
      // Un solo color para todas las iniciativas: así el color de las barras solo dice el estado
      // (verde completada, rojo atrasada); la fase va escrita antes del nombre
      sections.push({ id: raiz, name: faseTxt(p) + App.projectName(p), position: i, parentId: null, enabled: true, color: '#7C6BB0' });
      const tops = new Map();
      M.sections.forEach(s => { tops.set(s.id, s.parentId && M.sections.some(x => x.id === s.parentId) ? s.parentId : s.id); });
      P.ordenSecciones(M.sections).filter(s => tops.get(s.id) === s.id).forEach((s, k) => sections.push({ id: s.id, name: s.name, position: k, parentId: raiz, enabled: s.enabled }));
      M.activities.forEach(a => { a.sectionId = a.sectionId && tops.has(a.sectionId) ? tops.get(a.sectionId) : raiz; activities.push(a); });
      notas.push(...M.notas); (M.miembros || []).forEach(m => { if (!miembros.some(x => P.norm(x.nombre) === P.norm(m.nombre))) miembros.push(m); });
      if (M.lineaBase) base = M.lineaBase;
    });
    const M = { pid: null, sections, activities, tasks: [], notas, miembros, lineaBase: base, fechaMeta: null, today: hoy() };
    M.summary = resumen(activities, M.today);
    return M;
  }
  const FASE_TXT = { 1: 'F1', 2: 'F2', 3: 'F3', cerrada: 'Cerrada', pausa: 'En pausa', cancelada: 'Cancelada' };
  const faseTxt = p => { const t = FASE_TXT[App.faseK(p)]; return t ? `${t} · ` : ''; };
  // Vista de todas: cada iniciativa es una sola fila (plegada); con ▸ se ven sus etapas
  function renderPortafolio(el, pids) {
    const ab = Array.isArray(optsPort.abiertas) ? optsPort.abiertas : (optsPort.abiertas = []);
    if (optsPort.plegadas !== '*') optsPort.plegadas = (Array.isArray(optsPort.plegadas) ? optsPort.plegadas : []).filter(k => !/^p:/.test(k)).concat(pids.filter(id => !ab.includes(id)).map(id => 'p:' + id));
    montar(el, null, modeloPortafolio(pids));
  }

  // Mientras se arrastra, se elige en una lista o se guarda, la sincronización no repinta encima
  function ocupado() {
    return guardando > 0 || !!document.querySelector('.pl-selpop, .pl-pop.fijo, .pl-picker, .pl-menu, body.pl-arrastrando, body.pl-resizing, body.pl-seleccionando');
  }

  /* ---------- Sección «Cronograma» ---------- */
  const LS_SEL = 'cron.sel';
  function seccion(main, params) {
    const ps = App.projectsSorted();
    const ec = App.estadoCol();
    const filtro = App.store.get('cron.estado', '');
    let pid = params[0] && App.byId('projects', params[0]) ? params[0] : null;
    if (!params[0] && !pid) { const g = App.store.get(LS_SEL, null); if (g && App.byId('projects', g)) pid = g; }
    if (params[0] === 'todos') pid = null;
    App.store.set(LS_SEL, pid || 'todos');
    // Solo las iniciativas activas («¿Revisión DGV?»: SI, si el filtro está puesto) y, en la vista de todo el portafolio, solo las que tienen cronograma
    const visibles = ps.filter(p => App.enAlcance(p) && !App.esEjemplo(p) && (!filtro || !ec || (p.props || {})[ec.id] === filtro));
    const conPlan = visibles.filter(p => App.S.activities.some(a => a.project_id === p.id)), sinPlan = visibles.filter(p => !conPlan.includes(p));
    const acts = App.S.activities.filter(a => conPlan.some(p => p.id === a.project_id));
    const late = acts.filter(a => a.fin && a.fin < hoy() && (a.avance || 0) < 100 && !a.real_fin).length;
    const actual = pid ? App.byId('projects', pid) : null;
    const nCon = conPlan.length, chev = '<svg class="cr-chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
    main.innerHTML = `<div class="pg-top"><button class="burger" data-act="burger" aria-label="Menú">☰</button><div class="cr-tit">${actual
          ? `<a class="cr-volver" href="#/cronograma/todos">‹ Cronogramas</a><h1>${esc(App.projectName(actual))}${ec && (actual.props || {})[ec.id] ? ` <span class="pill cl-${App.optColor(ec, actual.props[ec.id])}">${esc(actual.props[ec.id])}</span>` : ''} <button type="button" class="fdd fsw cr-cambiar" data-cr="elegir" aria-haspopup="listbox"><span>Cambiar de iniciativa</span>${chev}</button></h1>`
          : `<h1>Cronogramas${filtro ? ` · ${esc(filtro)}` : ''}</h1><span class="cr-sub">${nCon ? `${nCon} iniciativa${nCon === 1 ? '' : 's'} con cronograma · haga clic en una para ver o editar el suyo` : 'Aún no hay iniciativas con cronograma'}</span>`}</div>
        <span class="sp"></span>${pid ? `<a class="btn ghost sm" href="#/proyectos/${pid}">Abrir la ficha de la iniciativa</a>` : ''}</div>
      ${actual ? '' : `<div class="pf-bar cr-bar">
        ${App.fdd('elegir', 'Iniciativa', 'Todas', { attr: 'data-cr', title: 'Abrir el cronograma de una iniciativa' })}
        ${ec ? App.fdd('fase', 'Fase', filtro || 'Todas', { on: !!filtro, attr: 'data-cr' }) : ''}
      </div>`}
      ${actual || nCon ? ''
        : `<section class="t-card"><div class="t-vacio"><b>Aún no hay cronogramas${filtro ? ' en esta fase' : ''}.</b><br>Abra una iniciativa para armar el suyo, pegarlo desde Excel o traerlo de la app de gestión.<br><button class="btn primary sm" data-cr="elegir" style="margin-top:10px">Elegir iniciativa</button></div></section>`}
      <div id="gBox"></div>
      ${!pid && sinPlan.length ? `<details class="cr-sin"><summary>${sinPlan.length} iniciativa${sinPlan.length === 1 ? '' : 's'} sin cronograma</summary><div>${sinPlan.map(p => `<a href="#/cronograma/${p.id}">${esc(App.projectName(p))}</a>`).join('')}</div></details>` : ''}`;
    main.onclick = e => {
      const an = !pid && e.target.closest('.pf-plan.port .pl-an');
      if (an) { const fo = an.closest('tr') && an.closest('tr').querySelector('.pl-fold'), mm = fo && (fo.dataset.planClick || fo.getAttribute('onclick') || '').match(/'p:([^']+)'/); if (mm) return App.go('#/cronograma/' + mm[1]); }
      const f = e.target.closest('[data-cr=fase]'); if (f) return App.fddLista(f, { titulo: 'Fase', ops: [{ v: '', t: 'Todas' }, ...(ec.options || []).map(o => ({ v: o.name, t: o.name }))], sel: filtro, ancho: 300, onPick: v => { App.store.set('cron.estado', v); App.render(); } });
      const b = e.target.closest('[data-cr=elegir]'); if (!b) return;
      const otras = ps.filter(p => !visibles.includes(p) && !App.esEjemplo(p)), sin = sinPlan.concat(otras.filter(p => !App.S.activities.some(a => a.project_id === p.id))), con2 = conPlan.concat(otras.filter(p => App.S.activities.some(a => a.project_id === p.id)));
      App.fddLista(b, { titulo: 'Iniciativa', buscar: true, ancho: 340, sel: pid || 'todos',
        ops: [{ v: 'todos', t: 'Todas las iniciativas', sub: 'Una fila por iniciativa', n: conPlan.length },
          ...con2.map((p, i) => ({ v: p.id, t: App.projectName(p), sub: `${App.planOf(p.id).avance} % de avance`, sep: i === 0 })),
          ...sin.map((p, i) => ({ v: p.id, t: App.projectName(p), sub: 'Sin cronograma: ábralo para armarlo', sep: i === 0 }))],
        onPick: v => App.go('#/cronograma/' + v) });
    };

    $('.burger', main).onclick = App.toggleSide;
    if (pid) render($('#gBox', main), pid); else if (conPlan.length) renderPortafolio($('#gBox', main), conPlan.map(p => p.id));
  }

  window.addEventListener('resize', () => { if (cur && document.body.contains(cur.el)) { if (optsDe().zoom === 'ajustar') pintar(); else P.dibujarLineas(); } });

  App.PlanHost = { involucrados, lineas: () => requestAnimationFrame(() => P.dibujarLineas()), render, renderPortafolio, ocupado, deshacer, modelo, aModelo, aNativo };
  App.views.cronograma = { render: seccion };
})();
