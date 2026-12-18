/* ============================================================
   NÚCLEO, estado compartido, API, fechas, formatos, popover,
   panel lateral y editores genéricos. Lo usan todas las secciones.
   ============================================================ */
'use strict';
const App = window.App = {
  AGENDA: false, // agenda del comité: hoy se maneja en Asana (true la vuelve a mostrar; los datos no se borran)
  S: { me: null, org: '', columns: [], projects: [], activities: [], sections: [], cases: [], sessions: [], committees: [], people: [] },
  views: {},
};

/* ---------- utilidades ---------- */
App.$ = (s, el) => (el || document).querySelector(s);
App.$$ = (s, el) => Array.from((el || document).querySelectorAll(s));
App.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
App.uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
App.initials = n => String(n || '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
App.canEdit = () => !!App.S.me && App.S.me.role !== 'lector' && App.S.me.role !== 'invitado';
// Invitado: solo ve las iniciativas que le compartieron; si «puede registrar», también cronograma, novedades y riesgos
App.esInvitado = () => !!App.S.me && App.S.me.role === 'invitado';
App.puedeRegistrar = () => App.canEdit() || (App.esInvitado() && App.S.me.puede === 'registrar');
App.isAdmin = () => !!App.S.me && App.S.me.role === 'admin';
App.COLORS = ['gris', 'rojo', 'naranja', 'amarillo', 'verde', 'azul', 'morado', 'rosa', 'cafe'];
App.store = {
  get(k, def) { try { const v = JSON.parse(localStorage.getItem('pf.' + k)); return v == null ? def : v; } catch { return def; } },
  set(k, v) { try { localStorage.setItem('pf.' + k, JSON.stringify(v)); } catch {} },
};

/* ---------- avisos ---------- */
let toastT;
App.toast = (msg, err) => {
  const t = App.$('#toast'); t.textContent = msg; t.className = 'on' + (err ? ' err' : '');
  clearTimeout(toastT); toastT = setTimeout(() => (t.className = ''), err ? 5000 : 2200);
};
App.guard = async fn => { try { return await fn(); } catch (e) { console.error(e); App.toast(e.message || 'Error', true); } };

/* ---------- API ---------- */
App.api = async (method, url, body) => {
  const json = body === undefined ? undefined : JSON.stringify(body);
  const r = await fetch(url, {
    method, credentials: 'same-origin',
    keepalive: method !== 'GET' && !!json && json.length < 60000, // termina de guardar aunque se cierre la pestaña
    headers: method === 'GET' ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', 'X-Portafolio': '1' },
    body: json,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/api/auth/')) { App.onLoggedOut && App.onLoggedOut(); }
  if (!r.ok) { const e = new Error(j.error || 'Error ' + r.status); e.status = r.status; throw e; }
  return j;
};

/* ---------- datos ---------- */
App.byId = (coll, id) => App.S[coll].find(x => x.id === id) || null;
App.titleCol = () => App.S.columns.find(c => c.type === 'title') || App.S.columns[0] || { id: 'proyecto' };
App.projectName = p => (p && (p.props || {})[App.titleCol().id]) || 'Iniciativa sin nombre';
// Fase 3 (escalamiento): ya está implementada en el negocio; el cronograma queda como registro y se sigue por la captura de valor
// Fuera de fase: en pausa, cerrada o cancelada. No genera alertas ni avisos de cronograma.
App.faseK = p => { const ec = App.estadoCol(); return window.Fases ? Fases.clasificar(((p && p.props) || {})[ec ? ec.id : ''] || '') : null; };
App.fueraFase = p => { const k = App.faseK(p); return k === 'pausa' || k === 'cerrada' || k === 'cancelada'; };
// Cerrada o cancelada: además, su cronograma queda cerrado (nada atrasado, solo consulta)
App.cerrada = p => { const k = App.faseK(p); return k === 'cerrada' || k === 'cancelada'; };
// ¿La actividad cuenta para avisos (próximos hitos, atrasos)? No, si su iniciativa está fuera de fase
App.actViva = a => { const p = a && App.byId('projects', a.project_id); return !!p && !App.fueraFase(p); };
App.escalada = p => { const ec = App.estadoCol(); return !!(ec && window.Fases && Fases.clasificar(((p && p.props) || {})[ec.id] || '') === 3); };
/* ---------- Valor estimado a mano (cuando no hay caso de negocio) ----------
   Se parte de lo que se sabe: cuánto genera en un año ya andando, desde qué año, cómo arranca y cuántos años genera
   (esto último se escribe a mano en cada iniciativa: el sitio no supone duraciones). Con eso se arma el flujo año por año
   en un caso de negocio general, en borrador; el valor a 2, 5 y 10 años es la suma de ese flujo. */
App.Estimado = (() => {
  const CAT = { nuevo: 'ingresos', efi: 'eficiencia', perd: 'riesgo' };
  const NOMBRE = { nuevo: 'Ventas', efi: 'Menos costos', perd: 'Pérdida evitada' };
  const RAMPA = [0.4, 0.8]; // arranque gradual: 40 % el primer año, 80 % el segundo, 100 % desde el tercero
  // Datos del valor estimado (compatibles con la versión anterior, que guardaba un valor a 2, 5 o 10 años)
  const norm = e => {
    if (!e) return null;
    const anual = Number(e.anual) || (Number(e.monto) && Number(e.anios) ? Number(e.monto) / Number(e.anios) : 0);
    return { anual, grupo: CAT[e.grupo] ? e.grupo : 'efi', desde: Number(e.desde) || +App.d.today().slice(0, 4), arranque: e.arranque === 'gradual' ? 'gradual' : 'completo', duracion: Math.max(1, Math.min(30, Number(e.duracion) || Number(e.anios) || 1)), por: e.por || '' };
  };
  // El flujo: lo que genera cada año (y ceros después, para que se vea dónde termina); siempre al menos 10 años
  const valores = e0 => { const e = norm(e0); const n = Math.max(e.duracion, 10);
    return Array.from({ length: n }, (_, k) => (k >= e.duracion ? 0 : Math.round(e.anual * (e.arranque === 'gradual' && k < RAMPA.length ? RAMPA[k] : 1)))); };
  const suma = (e, n) => valores(e).slice(0, n).reduce((a, v) => a + v, 0);
  const firma = v => v.join(',');
  function caso(p, e0) {
    const e = norm(e0), v = valores(e), m = App.moneyShort;
    const como = `${m(e.anual)} al año desde ${e.desde}, ${e.arranque === 'gradual' ? 'con arranque gradual (40 %, 80 %, 100 %)' : 'completo desde el primer año'}, durante ${e.duracion} año${e.duracion === 1 ? '' : 's'}`;
    return { project_id: p.id, estado: 'Borrador', origen: 'estimado', tasa: 12, anios: v.length - 1, moneda: 'COP', anio_inicio: e.desde,
      supuestos: `Caso estimado: ${como}${e.por ? '. Valor dado por ' + e.por : ''}. Reemplazar con las cifras reales cuando se tengan.`,
      consideraciones: `Valor estimado: ${como}. Acumulado: ${m(suma(e, 2))} a 2 años, ${m(suma(e, 5))} a 5 años y ${m(suma(e, 10))} a 10 años.`,
      estimado_firma: firma(v),
      flujos: [
        { id: App.uid(), concepto: 'Inversión (por definir)', tipo: 'inversion', valores: [] },
        { id: App.uid(), concepto: 'Costos de operación (por definir)', tipo: 'costo', valores: [] },
        { id: App.uid(), concepto: `${NOMBRE[e.grupo]} (estimado)`, tipo: 'beneficio', categoria: CAT[e.grupo], valores: v }] };
  }
  // ¿El caso estimado sigue como se armó? (si alguien lo editó, no se pisa sin preguntar)
  const intacto = c => !!(c && c.origen === 'estimado' && !(c.libro && (c.libro.hojas || []).length) && (c.flujos || []).filter(f => f.tipo === 'beneficio').map(f => (f.valores || []).join(',')).join('|') === c.estimado_firma);
  return { norm, valores, suma, caso, intacto };
})();

App.estadoCol = () => App.S.columns.find(c => c.type === 'select' && /estado|fase/i.test(c.name)) || App.S.columns.find(c => c.type === 'select');
// Cada persona con su color (el mismo en toda la app), para distinguir habilitadores y realizadores
const COLORES_PERSONA = ['azul', 'verde', 'naranja', 'morado', 'rosa', 'amarillo', 'cafe'];
App.colorPersona = n => { const k = String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORES_PERSONA[h % COLORES_PERSONA.length]; };
App.optColor = (c, name) => (c && c.type === 'people' ? App.colorPersona(name) : ((c && c.options || []).find(o => o.name === name) || {}).color || 'gris');
App.projectColor = p => { const c = App.estadoCol(); return c ? App.optColor(c, (p.props || {})[c.id]) : 'gris'; };
// «¿Revisión DGV?» (viene de la tabla de la Oficina): las iniciativas con SI son las activas.
// Mientras el filtro esté puesto, el Portafolio y el Tablero solo cuentan esas. Si ninguna iniciativa tiene el dato, no se filtra nada.
App.dgvCol = () => App.S.columns.find(c => c.id === 'revision_dgv') || App.S.columns.find(c => /revisi[oó]n\s*dgv/i.test(c.name)) || null;
App.dgvValor = p => { const c = App.dgvCol(), v = ((p && p.props) || {})[c ? c.id : 'revision_dgv']; return Array.isArray(v) ? v[0] : v; };
// En el foco DGV: marcada SI, o creada después de la fecha de corte y sin marcar NO (lo nuevo entra solo)
App.dgvSi = p => { const v = App.dgvValor(p); if (v === true || /^\s*s[ií]\s*$/i.test(String(v == null ? '' : v))) return true;
  const vacio = v == null || v === '' || v === false; return vacio && !!App.S.dgvCorte && !!(p && p.created_at) && p.created_at >= App.S.dgvCorte; };
App.dgvHay = () => App.S.projects.some(p => { const v = App.dgvValor(p); return v != null && v !== '' && v !== false; });
App.soloDgv = () => !App.esInvitado() && App.dgvHay() && App.store.get('alcance.dgv', 'si') === 'si';
App.enAlcance = p => !App.soloDgv() || App.dgvSi(p);
// Iniciativa de ejemplo: se ve completo al abrirlo, pero no suma en ningún total ni indicador del portafolio
// Tamaño de la vista del Portafolio (como el zoom del navegador, pero solo ahí). Por defecto 90 %: cabe más.
// Zoom de cada vista (como el del navegador, pero solo ahí y se guarda en este navegador):
// «pf» la tabla del Portafolio y Valor, «libro» las hojas del caso, «crono» los cronogramas. También con Ctrl + rueda del mouse.
App.ZOOMS = [0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 1, 1.1, 1.25, 1.4, 1.6];
const ZK = { pf: ['pf.zoom', 0.9], libro: ['zoom.libro', 1], crono: ['zoom.crono', 1] };
App.zoomDe = (k = 'pf') => { const [key, def] = ZK[k] || ZK.pf, z = Number(App.store.get(key, def)); return App.ZOOMS.includes(z) ? z : def; };
App.zoomPf = () => App.zoomDe('pf');
App.zoomCtl = (k = 'pf') => `<span class="zm" data-zk="${k}" title="Zoom: agrandar o achicar la tabla (también Ctrl + rueda del mouse sobre ella). Se guarda en este navegador"><button data-zoom="-" aria-label="Alejar">−</button><b data-zoom-v="${k}">${Math.round(App.zoomDe(k) * 100)} %</b><button data-zoom="+" aria-label="Acercar">+</button></span>`;
App.zoomAplicar = k => {
  const z = App.zoomDe(k);
  if (k === 'pf') { const m = document.getElementById('main'); if (m && m.style.zoom) { m.style.zoom = z; m.style.setProperty('--z', z); } }
  if (k === 'libro') document.querySelectorAll('table.lb').forEach(t => { t.style.zoom = z; });
  if (k === 'crono') { document.querySelectorAll('#plan-body').forEach(b => { b.style.zoom = z; b.style.setProperty('--plz', z); }); if (App.PlanHost && App.PlanHost.lineas) App.PlanHost.lineas(); }
  document.querySelectorAll(`[data-zoom-v="${k}"]`).forEach(x => { x.textContent = Math.round(z * 100) + ' %'; });
};
App.zoomPaso = (k, dir) => {
  const Z = App.ZOOMS, i = Z.indexOf(App.zoomDe(k)), j = Math.max(0, Math.min(Z.length - 1, i + dir));
  App.store.set((ZK[k] || ZK.pf)[0], Z[j]); App.zoomAplicar(k);
};
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-zoom]'); if (!b) return;
  const k = (b.closest('[data-zk]') || { dataset: { zk: 'pf' } }).dataset.zk;
  App.zoomPaso(k, b.dataset.zoom === '+' ? 1 : -1);
});
// Ctrl + rueda del mouse sobre una tabla: acerca o aleja solo esa tabla (no toda la página)
let ultRueda = 0;
document.addEventListener('wheel', e => {
  if (!e.ctrlKey || !e.target.closest) return;
  const k = e.target.closest('.lb-wrap') ? 'libro' : e.target.closest('#plan-body') ? 'crono' : (e.target.closest('#main') && document.querySelector('#main [data-zk="pf"]')) ? 'pf' : null;
  if (!k) return;
  e.preventDefault();
  const ahora = Date.now(); if (ahora - ultRueda < 120) return; ultRueda = ahora;
  App.zoomPaso(k, e.deltaY < 0 ? 1 : -1);
}, { passive: false });
// Portafolio: título, vistas y acciones siempre en el mismo lugar; al cambiar de vista solo cambia lo de abajo
App.PF_VISTAS = [['resumen', 'Resumen'], ['mapa', 'Mapa ICE'], ['casos', 'Casos de negocio'], ['riesgos', 'Riesgos'], ['cargar', 'Datos por cargar'], ['tabla', 'Tabla completa'], ['tablero', 'Por fase']];
App.pfHead = (act, acciones) => `<div class="pf-head"><div class="pg-top"><button class="burger" data-act="burger" aria-label="Menú">☰</button><h1>Portafolio</h1><span class="sp"></span>${acciones || ''}</div>
  <nav class="pf-vistas" aria-label="Vistas del portafolio">${App.PF_VISTAS.map(([k, t]) => `<button data-pfv="${k}" class="${k === act ? 'on' : ''}" aria-pressed="${k === act}">${t}</button>`).join('')}</nav></div>`;
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-pfv]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const v = b.dataset.pfv;
  // Casos de negocio es una pestaña del Portafolio con su propia dirección (#/casos)
  if (v === 'casos') return App.go('#/casos');
  const enCasos = /^#\/casos/.test(location.hash);
  if (v === 'tabla' || v === 'tablero') { App.Tabla.setView(v); return enCasos && App.go('#/proyectos'); }
  if (App.Portafolio && App.Portafolio.setModo) App.Portafolio.setModo(v === 'resumen' ? 'tabla' : v);
  App.Tabla.setView('resumen'); if (enCasos) App.go('#/proyectos'); else App.render();
}, true);
App.esEjemplo = p => { const x = typeof p === 'string' ? App.byId('projects', p) : p; return !!(x && x.ejemplo); };
// Iniciativas de inteligencia artificial: se marcan a mano (si/no); sin marca, se deduce del nombre (IA, AI, inteligencia artificial…)
App.esIA = p => { if (!p) return false; if (p.ia === 'si') return true; if (p.ia === 'no') return false;
  const n = String(App.projectName(p) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return /\b(ia|ai|genai|llm|gpt|copilot)\b|inteligencia artificial|machine learning|aprendizaje automatico|\bagente(s)? (de |con )?ia\b/i.test(n); };
App.tagIA = p => (App.esIA(p) ? `<span class="tag-ia" title="Iniciativa de inteligencia artificial${p.ia === 'si' ? '' : ' (se deduce del nombre; puede cambiarse en la ficha)'}">IA</span>` : '');
App.tagEjemplo = p => (App.esEjemplo(p) ? '<span class="tag-ej" title="Iniciativa de ejemplo: muestra cómo se ve una iniciativa completa. No suma en los totales ni en el tablero.">Ejemplo</span>' : '');
// Una columna que ninguna iniciativa tiene diligenciada es una columna olvidada: no se muestra (sigue existiendo y se puede
// volver a mostrar desde «Columnas»). No aplica al nombre, la fase ni «¿Revisión DGV?».
App.colVacia = c => !App.S.projects.some(p => { const v = (p.props || {})[c.id]; return v != null && v !== '' && v !== false && !(Array.isArray(v) && !v.length); });
App.colOlvidada = c => c.type !== 'title' && c !== App.estadoCol() && c.id !== 'revision_dgv' && c.hidden === undefined && App.S.projects.length > 0 && App.colVacia(c);
App.caseOf = pid => App.S.cases.find(c => c.project_id === pid) || null;
App.actsOf = pid => App.S.activities.filter(a => a.project_id === pid).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
App.projectsSorted = () => App.S.projects.slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
// Resumen de cronograma de un proyecto: inicio, fin, avance ponderado por duración
App.planOf = pid => {
  const acts = App.actsOf(pid);
  const ini = acts.map(a => a.inicio).filter(Boolean).sort()[0] || null;
  const fin = acts.map(a => a.fin || a.inicio).filter(Boolean).sort().pop() || null;
  let w = 0, s = 0;
  acts.forEach(a => { const d = a.inicio && a.fin ? Math.max(1, App.d.diff(a.inicio, a.fin) + 1) : 1; w += d; s += d * (a.avance || 0); });
  const cerrado = App.cerrada(App.byId('projects', pid)); // cronograma cerrado: nada cuenta como atrasado
  const atrasadas = cerrado ? 0 : acts.filter(a => a.fin && a.fin < App.d.today() && (a.avance || 0) < 100).length;
  return { acts, ini, fin, avance: w ? Math.round(s / w) : 0, atrasadas, cerrado };
};

const replaceIn = (coll, doc) => { const i = App.S[coll].findIndex(x => x.id === doc.id); if (i >= 0) App.S[coll][i] = doc; else App.S[coll].push(doc); };
// Doble clic: una creación idéntica que ya va en camino no se manda dos veces
const creando = new Map();
App.create = (coll, data) => {
  const k = coll + '|' + JSON.stringify(data);
  if (creando.has(k)) return creando.get(k);
  const p = App.api('POST', '/api/' + coll, data).then(doc => { replaceIn(coll, doc); return doc; }).finally(() => creando.delete(k));
  creando.set(k, p);
  return p;
};
// Si dos cambios al mismo registro responden en desorden, solo cuenta la respuesta del último
const turno = {};
// Cambio optimista: se ve de inmediato y se guarda en segundo plano
App.patch = async (coll, id, patch) => {
  const cur = App.byId(coll, id);
  if (cur) { Object.assign(cur, patch, patch.props ? { props: Object.assign({}, cur.props, patch.props) } : {}); }
  const k = coll + '/' + id, n = (turno[k] || 0) + 1; turno[k] = n;
  try { const doc = await App.api('PATCH', `/api/${coll}/${id}`, patch); if (turno[k] === n) replaceIn(coll, doc); return doc; }
  catch (e) { App.toast(e.message, true); App.reload && App.reload(); throw e; }
};
App.remove = async (coll, id) => {
  await App.api('DELETE', `/api/${coll}/${id}`);
  App.S[coll] = App.S[coll].filter(x => x.id !== id);
  if (coll === 'projects') {
    App.S.activities = App.S.activities.filter(a => a.project_id !== id);
    App.S.cases = App.S.cases.filter(c => c.project_id !== id);
    App.S.sessions.forEach(s => { s.proyectos = (s.proyectos || []).filter(p => p !== id); });
  }
  if (coll === 'committees') App.S.sessions.forEach(s => { if (s.comite_id === id) s.comite_id = null; });
};
App.saveColumns = () => App.guard(async () => { const r = await App.api('PUT', '/api/config/columnas', { columns: App.S.columns }); App.S.columns = r.columns; });

/* ---------- fechas (siempre 'AAAA-MM-DD', sin zonas horarias) ---------- */
App.d = {
  MESES: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  MES3: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  DIAS: ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'],
  today() { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; },
  toDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); },
  iso(dt) { return dt.toISOString().slice(0, 10); },
  add(iso, n) { const d = App.d.toDate(iso); d.setUTCDate(d.getUTCDate() + n); return App.d.iso(d); },
  diff(a, b) { return Math.round((App.d.toDate(b) - App.d.toDate(a)) / 86400000); },
  dow(iso) { return (App.d.toDate(iso).getUTCDay() + 6) % 7; }, // 0 = lunes
  fmt(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${parseInt(d)} ${App.d.MES3[parseInt(m) - 1]} ${y}`; },
  fmtShort(iso) { if (!iso) return ''; const [, m, d] = iso.split('-'); return `${parseInt(d)} ${App.d.MES3[parseInt(m) - 1]}`; },
  fmtLong(iso) { if (!iso) return ''; const dt = App.d.toDate(iso); const [y, m, d] = iso.split('-'); return `${['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][dt.getUTCDay()]} ${parseInt(d)} de ${App.d.MESES[parseInt(m) - 1]} de ${y}`; },
  ago(ts) {
    if (!ts) return ''; const s = (Date.now() - new Date(ts)) / 1000;
    if (s < 60) return 'hace un momento'; if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.round(s / 3600)} h`; return new Date(ts).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  },
};

/* ---------- números y dinero ---------- */
App.num = (v, dec = 0) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '' : Number(v).toLocaleString('es-CO', { maximumFractionDigits: dec }));
App.money = (v, moneda) => (v == null || !Number.isFinite(v) ? '—' : (moneda === 'USD' ? 'US$' : '$') + Math.round(v).toLocaleString('es-CO'));
App.moneyShort = (v, moneda) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const p = moneda === 'USD' ? 'US$' : '$', a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e9) return `${s}${p}${(a / 1e9).toLocaleString('es-CO', { maximumFractionDigits: 1 })} mil M`;
  if (a >= 1e6) return `${s}${p}${(a / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`;
  return s + p + Math.round(a).toLocaleString('es-CO');
};
App.pct = v => (v == null || !Number.isFinite(v) ? '—' : (v * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + '%');
// "1.250.000", "1250000", "1,5" → número
App.parseNum = s => {
  s = String(s || '').trim().replace(/[$\s]|US/g, '');
  if (!s) return 0;
  if (/^-?[\d.]+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else s = s.replace(/,/g, '');
  const n = Number(s); return Number.isFinite(n) ? n : 0;
};

/* ---------- versión auditada (prueba): se activa por navegador; la actual sigue intacta ---------- */
App.aud = () => true; // la versión auditada quedó como definitiva
document.documentElement.classList.add('aud');
App.esAdmin = () => !!(App.S && App.S.me && App.S.me.role === 'admin');
App.setAud = on => { try { localStorage.setItem('pf.version', on ? 'auditada' : 'actual'); } catch (e) {} document.documentElement.classList.toggle('aud', !!on); if (App.render) App.render(); };
try { if (localStorage.getItem('pf.version') === 'auditada') document.documentElement.classList.add('aud'); } catch (e) {}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-aud]'); if (!b) return; e.preventDefault(); App.setAud(b.dataset.aud === 'on'); App.toast(b.dataset.aud === 'on' ? 'Versión auditada (prueba). Se vuelve a la actual con el mismo botón.' : 'Versión actual'); });

/* VPN, TIR, payback y ROI: se calculan solos con el flujo del caso; se muestran solo con «Más indicadores» */
App.masInd = () => !!App.store.get('ind.fin', false);
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-ind-mas]'); if (!b) return; e.preventDefault(); App.store.set('ind.fin', !App.masInd()); if (App.render) App.render(); });

/* ---------- popover ---------- */
const pop = () => App.$('#pop');
let popCtx = null, popAnchor = null, popT = null, popRect = null, popObs = null, popRaf = 0;
// Ubica la ventana junto a lo que la abrió y siempre dentro de la pantalla: abre hacia donde haya
// más espacio (abajo o arriba) y, si no cabe entera, se recorta a ese espacio y se desplaza por dentro.
function colocarPop() {
  const p = pop(); if (!p || p.hidden || !popCtx) return;
  const r = popAnchor && popAnchor.isConnected ? popAnchor.getBoundingClientRect() : popRect; if (!r) return;
  if (r.bottom < 0 || r.top > window.innerHeight) return; // lo que la abrió quedó fuera de la vista: no se mueve
  popRect = r;
  const M = 12, W = window.innerWidth, H = window.innerHeight, cover = !!popCtx.cover;
  p.style.maxHeight = 'none'; const nat = p.offsetHeight; p.style.maxHeight = '';
  const css = parseFloat(getComputedStyle(p).maxHeight), h = Math.min(nat, isNaN(css) ? nat : css);
  const ini = cover ? r.top : r.bottom + 4, fin = cover ? r.bottom : r.top - 4;
  const abajo = H - M - ini, arriba = fin - M;
  let top, alto = h;
  if (h <= abajo) top = ini;
  else if (cover) { alto = Math.min(h, H - 2 * M); top = Math.max(M, H - M - alto); }
  else if (h <= arriba) top = fin - h;
  else if (Math.max(abajo, arriba) >= 180) { alto = Math.max(abajo, arriba); top = abajo >= arriba ? ini : M; }
  else { alto = Math.min(h, H - 2 * M); top = Math.max(M, H - M - alto); }
  if (alto < h) p.style.maxHeight = Math.floor(alto) + 'px';
  const w = p.offsetWidth;
  p.style.left = Math.max(M, Math.min(r.left, W - M - w)) + 'px'; p.style.top = Math.round(top) + 'px';
}
window.addEventListener('resize', () => { if (App.popOpen()) colocarPop(); });
App.openPop = (anchor, html, opts = {}) => {
  App.closePop(true);
  const p = pop(); p.innerHTML = html; p.hidden = false; popCtx = opts; popAnchor = anchor;
  popDesde = Date.now(); // al abrir, el navegador puede desplazar algo un instante: eso no la cierra
  // solo las de consulta (sin campos para escribir ni guardado al cerrar) se cierran solas
  popCtx.auto = opts.auto != null ? opts.auto : (!opts.onClose && !App.$('textarea, input, select', p));
  p.onclick = null; p.onchange = null;
  const r = anchor.getBoundingClientRect(); popRect = r;
  p.style.minWidth = (opts.width || Math.max(240, Math.min(r.width, 520))) + 'px';
  colocarPop();
  if (!popObs && window.MutationObserver) { // si el contenido cambia (se llena la lista, se escribe), se vuelve a acomodar
    popObs = new MutationObserver(ms => { if (ms.every(m => m.type === 'attributes' && m.target === p)) return; if (!popRaf) popRaf = requestAnimationFrame(() => { popRaf = 0; colocarPop(); }); });
    popObs.observe(p, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
  }
  const f = App.$('textarea, input:not([type=hidden]):not([type=checkbox]), select', p);
  if (f && !opts.nofocus) { f.focus(); if (f.select && f.type !== 'date' && f.type !== 'time') f.select(); }
  App.$$('.ed').forEach(e => e.classList.remove('ed'));
  if (anchor.classList && (anchor.classList.contains('cell') || anchor.classList.contains('g-c'))) anchor.classList.add('ed');
  return p;
};
App.closePop = cancel => {
  const p = pop(); if (p.hidden) return;
  const ctx = popCtx; popCtx = null; popAnchor = null; clearTimeout(popT); popT = null;
  if (ctx && ctx.onClose) ctx.onClose(!!cancel); // primero guarda (lee el popover), luego lo cierra
  p.hidden = true; p.innerHTML = ''; p.onclick = null; p.onchange = null; p.style.maxHeight = ''; popRect = null;
  App.$$('.ed').forEach(e => e.classList.remove('ed'));
};
App.popOpen = () => !pop().hidden;
document.addEventListener('mousemove', e => {
  if (!popCtx || !popCtx.auto || pop().hidden) return;
  const dentro = pop().contains(e.target) || (popAnchor && popAnchor.isConnected && popAnchor.contains(e.target));
  if (dentro) { clearTimeout(popT); popT = null; }
  else if (!popT) popT = setTimeout(() => { popT = null; if (popCtx && popCtx.auto) App.closePop(true); }, 650);
});
let popDesde = 0;
window.addEventListener('scroll', e => { if (popCtx && popCtx.auto && !pop().hidden && Date.now() - popDesde > 250 && !(e.target instanceof Node && pop().contains(e.target))) App.closePop(true); }, true);
document.addEventListener('mousedown', e => { if (App.popOpen() && !pop().contains(e.target)) App.closePop(false); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (App.popOpen()) { e.preventDefault(); App.closePop(true); }
  else if (App.drawerOpen()) App.closeDrawer();
});

/* ---------- Filtros: un solo estilo en todo el sitio ----------
   Cada filtro es un botón con su nombre y lo elegido («Fase  Todas»). Al hacer clic despliega su lista debajo,
   como una pestaña; nunca se abre hacia el lado. De una opción (se elige y se cierra) o de varias (casillas). */
App.fdd = (k, label, valor, { on, title, attr = 'data-fdd' } = {}) => `<button type="button" class="fdd${on ? ' on' : ''}" ${attr}="${App.esc(k)}" aria-haspopup="listbox"${title ? ` title="${App.esc(title)}"` : ''}><span>${App.esc(label)}</span>${valor != null && valor !== '' ? `<em>${App.esc(valor)}</em>` : ''}</button>`;
// Selector de la parte de una sección (fila 2 de la ficha): segmentos pegados, la parte abierta en blanco.
// items: [[clave, texto, extraHtml?], …] y '|' para un separador. attr: el data-* que lleva la clave.
App.seg = (label, items, on, attr = 'data-seg', cls = '') => `<div class="f2 no-print ${cls}">${label ? `<span class="f2-k">${App.esc(label)}</span>` : ''}<div class="seg" role="tablist">${items.map(x => x === '|' ? '<i aria-hidden="true"></i>' : `<button type="button" role="tab" ${attr}="${App.esc(x[0])}" class="${x[0] === on ? 'on' : ''}" aria-selected="${x[0] === on}">${App.esc(x[1])}${x[2] || ''}</button>`).join('')}</div></div>`;
// o: { titulo, ops: [{ v, t, sub, n, sep }], sel, multi, onPick(v | [v]), atajos: [{ t, v }], pie (html), onPie(e), buscar, ancho }
App.fddLista = (anchor, o) => {
  const esc = App.esc, nn = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  let sel = new Set([].concat(o.multi ? (o.sel || []) : (o.sel == null ? [] : [o.sel])).map(String)), q = '';
  const busca = o.buscar != null ? o.buscar : o.ops.length > 10;
  const fila = x => `${x.sep ? '<div class="sep"></div>' : ''}<button type="button" class="fdd-o${sel.has(String(x.v)) ? ' on' : ''}" data-fv="${esc(x.v)}" role="option" aria-selected="${sel.has(String(x.v))}"><i class="${o.multi ? 'ck' : 'rd'}" aria-hidden="true"></i><span>${esc(x.t)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.n != null ? `<b>${esc(x.n)}</b>` : ''}</button>`;
  const lista = () => { const k = nn(q), l = o.ops.filter(x => !k || nn(x.t).includes(k)); return l.length ? l.map(fila).join('') : '<div class="hint">Nada coincide con la búsqueda</div>'; };
  const p = App.openPop(anchor, `${o.titulo ? `<div class="lbl">${esc(o.titulo)}</div>` : ''}${busca ? '<input type="search" class="fdd-q" placeholder="Buscar en la lista…" aria-label="Buscar en la lista">' : ''}<div class="fdd-l" role="listbox"${o.multi ? ' aria-multiselectable="true"' : ''}>${lista()}</div>${o.atajos && o.atajos.length ? `<div class="fdd-at">${o.atajos.map((a, i) => `<button type="button" class="t-lnk" data-fat="${i}">${esc(a.t)}</button>`).join('')}</div>` : ''}${o.pie ? `<div class="fdd-pie">${o.pie}</div>` : ''}`,
    { width: o.ancho || 260, nofocus: !busca, auto: false });
  p.classList.add('fdd-pop');
  const l = App.$('.fdd-l', p), inp = App.$('.fdd-q', p);
  const repintar = () => { l.innerHTML = lista(); };
  const elegir = v => {
    if (!o.multi) { App.closePop(true); return o.onPick(v); }
    sel.has(String(v)) ? sel.delete(String(v)) : sel.add(String(v));
    repintar(); o.onPick([...sel]);
  };
  if (inp) { inp.oninput = () => { q = inp.value; repintar(); }; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const b = App.$('[data-fv]', l); if (b) elegir(b.dataset.fv); } }; }
  p.onclick = e => {
    const b = e.target.closest('[data-fv]'); if (b) return elegir(b.dataset.fv);
    const a = e.target.closest('[data-fat]'); if (a) { const at = o.atajos[+a.dataset.fat]; if (!o.multi) { App.closePop(true); return o.onPick(at.v); } sel = new Set([].concat(at.v).map(String)); repintar(); return o.onPick([...sel]); }
    if (o.onPie && e.target.closest('.fdd-pie') && o.onPie(e) !== false) return;
  };
  return p;
};
// Al cerrar el popover se le quita la marca de lista de filtro
const _closePop = App.closePop; App.closePop = c => { const p = App.$('#pop'); if (p) p.classList.remove('fdd-pop'); return _closePop(c); };

/* ---------- panel lateral (drawer) ---------- */
let drawerCtx = null;
App.openDrawer = (html, opts = {}) => {
  let bg = App.$('.drawer-bg');
  if (!bg) {
    bg = document.createElement('div'); bg.className = 'drawer-bg' + (App.canEdit() ? '' : ' ro');
    bg.addEventListener('mousedown', e => { if (e.target === bg) App.closeDrawer(); });
    document.body.appendChild(bg);
  }
  bg.innerHTML = `<div class="drawer">${html}</div>`;
  drawerCtx = opts;
  return bg.firstElementChild;
};
App.closeDrawer = () => {
  const bg = App.$('.drawer-bg'); if (!bg) return;
  // guarda el campo con foco antes de cerrar
  if (document.activeElement && bg.contains(document.activeElement)) document.activeElement.blur();
  bg.remove(); const ctx = drawerCtx; drawerCtx = null;
  if (ctx && ctx.onClose) ctx.onClose();
};
App.drawerOpen = () => !!App.$('.drawer-bg');

/* ---------- editores genéricos ---------- */
const autoGrow = ta => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, window.innerHeight * 0.5) + 'px'; };
App.editText = (anchor, value, { multi, log, placeholder, onSave, width } = {}) => {
  const hint = log ? `<div class="row"><button class="btn sm" data-p="hoy">+ Entrada de hoy</button><span class="hint" style="margin:0">Ctrl+Enter guarda, Esc cancela</span></div>` : multi ? `<div class="hint">Ctrl+Enter guarda, Esc cancela</div>` : '';
  const p = App.openPop(anchor, `<textarea rows="${multi ? 5 : 1}" placeholder="${App.esc(placeholder || '')}">${App.esc(value || '')}</textarea>${hint}`,
    { cover: true, width: width || Math.max(anchor.getBoundingClientRect().width, multi ? 420 : 300), onClose: cancel => { if (!cancel) onSave(ta.value.trim()); } });
  const ta = App.$('textarea', p); autoGrow(ta);
  ta.addEventListener('input', () => autoGrow(ta));
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (!multi || e.ctrlKey || e.metaKey)) { e.preventDefault(); App.closePop(false); } });
  const hoy = App.$('[data-p=hoy]', p);
  if (hoy) hoy.addEventListener('click', () => {
    const t = App.d.today(); const pre = `${parseInt(t.slice(8))} ${App.d.MES3[parseInt(t.slice(5, 7)) - 1].toUpperCase()}: `;
    ta.value = pre + (ta.value ? '\n' + ta.value : ''); ta.focus(); ta.setSelectionRange(pre.length, pre.length); autoGrow(ta);
  });
};
App.editNumber = (anchor, value, onSave, { min, max } = {}) => {
  const p = App.openPop(anchor, `<input type="number" step="any" ${min != null ? `min="${min}"` : ''} ${max != null ? `max="${max}"` : ''} value="${value == null ? '' : App.esc(value)}">`,
    { cover: true, onClose: cancel => { if (!cancel) { const x = App.$('input', p).value; onSave(x === '' ? null : Number(x)); } } });
  App.$('input', p).addEventListener('keydown', e => { if (e.key === 'Enter') App.closePop(false); });
};
App.editDate = (anchor, value, onSave, { clear = true } = {}) => {
  const p = App.openPop(anchor, `<input type="date" value="${App.esc(value || '')}">${clear ? '<div class="row"><button class="btn sm" data-p="clear">Sin fecha</button></div>' : ''}`,
    { cover: true, onClose: cancel => { if (!cancel) onSave(App.$('input', p).value || null); } });
  const inp = App.$('input', p);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') App.closePop(false); });
  const c = App.$('[data-p=clear]', p); if (c) c.addEventListener('click', () => { onSave(null); App.closePop(true); });
};
// Lista para elegir (uno o varios): items [{id, label, color}]
App.pickList = (anchor, { items, selected = [], multi = true, onSave, placeholder = 'Buscar…', empty = 'Sin opciones' }) => {
  let sel = selected.slice(), q = '', dirty = false;
  const draw = () => {
    const vis = items.filter(it => !q || it.label.toLowerCase().includes(q.toLowerCase()));
    p.innerHTML = `<input type="text" placeholder="${App.esc(placeholder)}" value="${App.esc(q)}" style="margin-bottom:6px">` +
      (vis.length ? vis.map(it => `<div class="opt" data-id="${App.esc(it.id)}"><span class="ck">${sel.includes(it.id) ? '✓' : ''}</span><span class="pill cl-${it.color || 'gris'}">${App.esc(it.label)}</span></div>`).join('') : `<div class="hint">${App.esc(empty)}</div>`);
    const inp = App.$('input', p); inp.focus(); inp.setSelectionRange(q.length, q.length);
    inp.oninput = () => { q = inp.value; draw(); };
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (vis[0]) toggle(vis[0].id); } };
  };
  const toggle = id => { dirty = true; if (multi) { sel = sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]; draw(); } else { sel = [id]; App.closePop(false); } };
  const p = App.openPop(anchor, '<div></div>', { width: 320, nofocus: true, onClose: cancel => { if (dirty && !cancel) onSave(multi ? sel : sel[0]); else if (dirty && multi) onSave(sel); } });
  p.onclick = e => { const o = e.target.closest('.opt'); if (o) toggle(o.dataset.id); };
  draw();
};
// Menú simple: items [{id,label,danger}]
App.menu = (anchor, items, onPick, width = 220) => {
  const p = App.openPop(anchor, items.map(it => it === '-' ? '<div class="sep"></div>' : it.head ? `<div class="mi-head">${it.head}</div>` : `<button class="mi ${it.danger ? 'danger' : ''}${it.sub ? ' con-sub' : ''}" data-m="${App.esc(it.id)}">${App.esc(it.label)}${it.sub ? `<small>${App.esc(it.sub)}</small>` : ''}</button>`).join(''), { width, nofocus: true });
  p.onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; App.closePop(true); onPick(b.dataset.m); };
};

/* ---------- tipos de valor (beneficios) e ICE ---------- */
// Orden fijo: es el que validó la paleta (cada tipo conserva su color siempre)
// Solo se suman pesos: el tiempo liberado cuenta como valor cuando se convierte en plata (gente reasignada o que no hay que contratar)
App.CATS = [
  { id: 'ahorro', label: 'Costos directos', ayuda: 'Gastos que se dejan de pagar: proveedores, licencias, reprocesos, comisiones, papelería' },
  { id: 'ingresos', label: 'Más ventas', ayuda: 'Ventas que sin la iniciativa no se harían: más unidades, más conversión, mejor precio, un producto nuevo. Cuenta el margen' },
  { id: 'eficiencia', label: 'Personal', ayuda: 'Cargos que no hay que contratar, horas extra o tercerización que se evitan, personas que se reasignan' },
  { id: 'tiempo', label: 'Tiempo liberado', ayuda: 'Horas que se liberan sin mover cargos, llevadas a pesos: horas × costo hora cargado' },
  { id: 'riesgo', label: 'Cartera y riesgos', ayuda: 'Pérdidas que no ocurren: costo financiero de la mora, castigos de cartera, multas, fraudes' },
  { id: 'otro', label: 'Por cuantificar', ayuda: 'Beneficio que todavía no tiene cifra en pesos: hay que llevarlo a pesos en el caso de negocio' },
  { id: 'retencion', label: 'Ventas aseguradas', ayuda: 'Ventas firmadas cuyo dinero aún no llega y que se iban a caer: desistimientos evitados. Cuenta lo que costaría el desistimiento' },
  { id: 'velocidad', label: 'Ventas más rápidas', ayuda: 'Se vende, se escritura o se recauda antes: cuenta el costo financiero que se ahorra (o el margen que entra antes)' }];
// Cuatro grupos para leer y sumar la captura sin mezclar peras con manzanas. La venta es el centro del negocio: tiene su propio grupo
App.GRUPOS = [['nuevo', 'Ventas', ['ingresos', 'velocidad', 'retencion']], ['efi', 'Menos costos', ['ahorro', 'eficiencia', 'tiempo']], ['perd', 'Pérdida evitada', ['riesgo']], ['otro', 'Por cuantificar', ['otro']]];
// Nombres que usó el sitio antes (quedan guardados en iniciativas): se siguen reconociendo
App.CATS_ANTES = { 'Ahorro': 'ahorro', 'Nuevos ingresos': 'ingresos', 'Eficiencia': 'eficiencia', 'Pérdida evitada': 'riesgo', 'Otro': 'otro', 'Ingresos protegidos': 'retencion', 'Ventas retenidas': 'retencion', 'No financiero': 'otro' };
App.GRUPO_IDS = App.GRUPOS.map(g => g[0]);
App.GRUPO_COL = { nuevo: '#F08A5D', efi: '#5B9BEA', perd: '#EE8FB6', otro: '#B9B3C7' };
App.grupoCeros = () => Object.fromEntries(App.GRUPO_IDS.map(k => [k, 0]));
// Periodo del «Valor a crear/capturar»: la cifra de la Oficina es un total por iniciativa para estos años
App.periodoValor = () => { const t = App.S.tablero || {}, d = Number(t.valor_desde) || 2025, h = Number(t.valor_hasta) || 2027; return { d, h, n: Math.max(1, h - d + 1) }; };
App.grupoDe = cat => (App.GRUPOS.find(g => g[2].includes(cat)) || App.GRUPOS.at(-1))[0];
App.grupoLabel = g => (App.GRUPOS.find(x => x[0] === g) || App.GRUPOS.at(-1))[1];
App.catLabel = id => (App.CATS.find(c => c.id === id) || App.CATS.find(c => c.id === 'otro')).label;
App.inferCat = txt => {
  const n = String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/desist|retenc|retenid|asegurad|fuga de cliente|cancelacion|churn|recompra/.test(n)) return 'retencion';
  if (/castigo|cartera vencida|mora\b|costo financiero|fraude|multa|sancion/.test(n)) return 'riesgo';
  if (/velocidad|rotacion|mas rapid|agiliz.*venta|ciclo de venta|tiempo de venta|escritur.*antes|recaud.*antes/.test(n)) return 'velocidad';
  if (/ahorro|reduccion de costo|evita.*costo|menor costo|costo directo/.test(n)) return 'ahorro';
  if (/ingreso|venta|conversion|recaudo|cliente nuevo|revenue|income/.test(n)) return 'ingresos';
  if (/eficien|productiv|automatiz|personal|contratac|headcount|horas extra/.test(n)) return 'eficiencia';
  if (/hora|tiempo|dias|minuto|agil/.test(n)) return 'tiempo';
  if (/riesgo|fraude|multa|cumplim|perdida/.test(n)) return 'riesgo';
  return 'otro';
};
App.catOf = row => row.categoria || App.inferCat(row.concepto);
// «Tipo de valor» del proyecto (columna) → tipo de beneficio, para proyectos sin caso
App.catDeTipoValor = v => { const n = String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return /retenc|retenid|asegurad|protegid|desist/.test(n) ? 'retencion' : /rapid|velocidad|agiliz|rotacion/.test(n) ? 'velocidad' : /ingres|venta/.test(n) ? 'ingresos' : /eficien|personal|productiv/.test(n) ? 'eficiencia'
    : /riesg|cumpl|perdid|cartera/.test(n) ? 'riesgo' : /ahorr|costo/.test(n) ? 'ahorro' : /tiemp/.test(n) ? 'tiempo' : 'otro'; };
// ICE = Impacto × Confianza × Facilidad (cada uno de 1 a 10)
App.iceOf = p => { const v = (p.props || {}); const i = Number(v.impacto), c = Number(v.confianza), f = Number(v.facilidad); return i > 0 && c > 0 && f > 0 ? Math.round(i * c * f) : null; };
// Qué decir cuando una iniciativa no tiene cronograma: depende de su etapa, no es un descuido
App.sinPlan = p => {
  const e = String(((p && p.props) || {})[(App.estadoCol() || {}).id] || '');
  const fase = window.Fases ? Fases.clasificar(e) : null;
  if (fase === 2) return { corto: 'Cronograma pendiente', largo: 'En Fase 2 (ejecución y piloto) sin cronograma registrado.', aplica: true };
  if (fase === 3) return { corto: 'En escalamiento, sin cronograma', largo: 'En Fase 3: se gestiona por la captura de valor, no por cronograma.', aplica: false };
  if (/cancel/i.test(e)) return { corto: 'Cancelada', largo: 'Iniciativa cancelada: no aplica cronograma.', aplica: false };
  if (/standby|paus|suspend|detenid/i.test(e)) return { corto: 'En pausa', largo: 'En pausa: el cronograma se retoma cuando se reactive.', aplica: false };
  if (/realiz|seguim|operac|produc|piloto|escal|cerrad|implement/i.test(e)) return { corto: 'En operación, sin cronograma', largo: 'Ya está en operación o seguimiento: se gestiona por resultados, no por cronograma.', aplica: false };
  if (/idea|propuest/i.test(e)) return { corto: 'Idea, aún sin plan', largo: 'Es una idea: el cronograma se arma cuando se apruebe el caso.', aplica: false };
  if (/planea/i.test(e)) return { corto: 'Plan en construcción', largo: 'En planeación: el cronograma se está armando.', aplica: true };
  return { corto: 'Cronograma pendiente', largo: 'En ejecución sin cronograma registrado.', aplica: true };
};
// Proyecto en realización: su estado dice ejecución, escalamiento, implementación, operación o cerrado, o ya tiene valor captado
App.enRealizacion = p => {
  const ec = App.estadoCol(), e = ec ? String((p.props || {})[ec.id] || '') : '';
  const caso = App.caseOf(p.id);
  return /ejecu|escal|implement|operac|produc|cerrad/i.test(e) || !!(caso && (caso.captado || []).some(x => Number(x.valor)));
};
// Año calendario del «Año 0» de un caso
App.anioCero = c => c.anio_inicio || Number(String(c.created_at || App.d.today()).slice(0, 4));

/* ---------- navegación ---------- */
App.go = hash => { if (location.hash === hash) App.render(); else location.hash = hash; };
