// ============================================================
// EXPORTACIÓN PLANA para el data lake / Power BI
// Cada «tabla» sale como filas planas (JSON o CSV), lista para que
// Data Factory, Fabric o Databricks la copien al lago.
// ============================================================
const Finanzas = require('../public/js/finanzas');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
// El ICE se calcula con el mismo código que usa la pantalla (public/js/ice.js), para que el lago
// y el portafolio muestren la misma prioridad. Se carga una vez y se le pasan los datos del exporte.
const ICE_SRC = fs.readFileSync(path.join(__dirname, '../public/js/ice.js'), 'utf8');
function iceDe(d) {
  const App = {
    caseOf: id => d.cases.find(c => c.project_id === id) || null,
    planOf: id => { const a = d.activities.filter(x => x.project_id === id); return { ini: a.map(x => x.inicio).filter(Boolean).sort()[0] || null, fin: a.map(x => x.fin || x.inicio).filter(Boolean).sort().pop() || null }; },
    moneyShort: v => String(Math.round(v)),
  };
  vm.runInNewContext(ICE_SRC, { App, Finanzas });
  return App.ICE;
}
// Listas de registros guardados (flujos, captado, compromisos): se ignoran filas dañadas
const regs = v => (Array.isArray(v) ? v : []).filter(x => x && typeof x === 'object');
const valores = fl => (Array.isArray(fl.valores) ? fl.valores : []);

const TABLAS = ['proyectos', 'actividades', 'casos', 'flujos', 'captado', 'sesiones', 'compromisos', 'comites'];
const CATS = { ahorro: 'Costos directos', ingresos: 'Más ventas', velocidad: 'Ventas más rápidas', retencion: 'Ventas aseguradas', eficiencia: 'Personal', tiempo: 'Tiempo liberado', riesgo: 'Cartera y riesgos', otro: 'Por cuantificar' };

function plano(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(x => (typeof x === 'object' ? JSON.stringify(x) : x)).join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

function build(tabla, d) {
  const cols = d.columns || [];
  const titleCol = cols.find(c => c.type === 'title') || { id: 'proyecto' };
  const nombre = id => { const p = d.projects.find(x => x.id === id); return p ? (p.props || {})[titleCol.id] || '' : ''; };
  const comite = id => { const c = d.committees.find(x => x.id === id); return c ? c.name : ''; };
  const meta = r => ({ creado: r.created_at || '', actualizado: r.updated_at || '', actualizado_por: r.updated_by_name || '' });
  let ICE = null;
  switch (tabla) {
    case 'proyectos': return d.projects.map(p => {
      const o = { proyecto_id: p.id };
      for (const c of cols) o[c.name] = plano((p.props || {})[c.id]);
      const acts = d.activities.filter(a => a.project_id === p.id);
      const ini = acts.map(a => a.inicio).filter(Boolean).sort()[0] || '';
      const fin = acts.map(a => a.fin).filter(Boolean).sort().pop() || '';
      o.inicio_cronograma = ini; o.fin_cronograma = fin;
      o.avance_promedio = acts.length ? Math.round(acts.reduce((s, a) => s + (a.avance || 0), 0) / acts.length) : '';
      const caso = d.cases.find(c => c.project_id === p.id);
      o.estado_caso = caso ? caso.estado || '' : '';
      const ic = (ICE || (ICE = iceDe(d))).detalle(p);
      o.ice = ic.ice ?? ''; o.ice_income = ic.income ?? ''; o.ice_confidence = ic.conf ?? ''; o.ice_effort = ic.esf ?? ''; o.ice_os = ic.os ?? '';
      return Object.assign(o, meta(p));
    });
    case 'actividades': {
      const secs = new Map((d.sections || []).map(x => [x.id, x]));
      const cap = id => { const x = secs.get(id); if (!x) return ''; const pa = x.parent_id && secs.get(x.parent_id); return pa ? `${pa.name} › ${x.name}` : x.name || ''; };
      return d.activities.map(a => ({
        actividad_id: a.id, proyecto_id: a.project_id, proyecto: nombre(a.project_id), capitulo: cap(a.section_id), actividad: a.name || '',
        responsable: a.responsable || '', area: a.area || '', entregable: a.entregable || '', inicio: a.inicio || '', fin: a.fin || '', duracion_habiles: a.duracion ?? '',
        avance: a.avance || 0, hito: a.hito ? 1 : 0, inicio_real: a.real_ini || '', fin_real: a.real_fin || '', inicio_base: a.base_ini || '', fin_base: a.base_fin || '',
        depende_de: (a.deps || []).join(';'), ...meta(a) }));
    }
    case 'casos': return d.cases.map(c => {
      const f = Finanzas.calc(c);
      return { proyecto_id: c.project_id, proyecto: nombre(c.project_id), estado: c.estado || '', sponsor: c.sponsor || '',
        moneda: c.moneda || 'COP', tasa_descuento: c.tasa ?? '', horizonte_anios: f.anios,
        inversion_total: f.totalInversion, costo_total: f.totalCosto, beneficio_total: f.totalBeneficio,
        vpn: f.vpn ?? '', tir: f.tir ?? '', payback_anios: f.payback ?? '', roi: f.roi ?? '',
        problema: c.problema || '', objetivo: c.objetivo || '', alcance: c.alcance || '', riesgos: c.riesgos || '', recomendacion: c.recomendacion || '', ...meta(c) };
    });
    case 'flujos': return d.cases.flatMap(c => regs(c.flujos).filter(fl => fl.tipo !== 'supuesto' && fl.tipo !== 'calculo').flatMap(fl => valores(fl).slice(0, Finanzas.calc(c).anios + 1).map((v, t) => ({
      proyecto_id: c.project_id, proyecto: nombre(c.project_id), concepto: fl.concepto || '', tipo: fl.tipo || '',
      tipo_valor: fl.tipo === 'beneficio' ? CATS[fl.categoria] || '' : '', anio: t, anio_calendario: c.anio_inicio ? c.anio_inicio + t : '', valor: Number(v) || 0 }))));
    case 'captado': return d.cases.flatMap(c => regs(c.captado).map(k => ({
      proyecto_id: c.project_id, proyecto: nombre(c.project_id), mes: k.mes || '', tipo_valor: CATS[k.categoria] || 'Otro', valor: Number(k.valor) || 0 })));
    case 'sesiones': return d.sessions.map(s => ({
      sesion_id: s.id, comite_id: s.comite_id || '', comite: comite(s.comite_id), titulo: s.titulo || '', fecha: s.fecha || '',
      hora_inicio: s.hora_ini || '', hora_fin: s.hora_fin || '', estado: s.estado || '', lugar: s.lugar || '', enlace: s.enlace || '',
      proyectos: (s.proyectos || []).map(nombre).join(', '), temas: s.temas || '', decisiones: s.decisiones || '', ...meta(s) }));
    case 'compromisos': return d.sessions.flatMap(s => regs(s.compromisos).map(k => ({
      sesion_id: s.id, comite: comite(s.comite_id), fecha_sesion: s.fecha || '', compromiso: k.texto || '',
      responsable: k.responsable || '', fecha_compromiso: k.fecha || '', cumplido: k.hecho ? 1 : 0 })));
    case 'comites': return d.committees.map(c => ({ comite_id: c.id, comite: c.name, frecuencia: c.frecuencia || '', descripcion: c.descripcion || '', integrantes: c.integrantes || '', ...meta(c) }));
  }
  return null;
}

// Encabezados fijos por tabla: una tabla vacía igual sale con sus columnas
const META = ['creado', 'actualizado', 'actualizado_por'];
const HEADERS = {
  actividades: ['actividad_id', 'proyecto_id', 'proyecto', 'capitulo', 'actividad', 'responsable', 'area', 'entregable', 'inicio', 'fin', 'duracion_habiles', 'avance', 'hito', 'inicio_real', 'fin_real', 'inicio_base', 'fin_base', 'depende_de', ...META],
  casos: ['proyecto_id', 'proyecto', 'estado', 'sponsor', 'moneda', 'tasa_descuento', 'horizonte_anios', 'inversion_total', 'costo_total', 'beneficio_total', 'vpn', 'tir', 'payback_anios', 'roi', 'problema', 'objetivo', 'alcance', 'riesgos', 'recomendacion', ...META],
  flujos: ['proyecto_id', 'proyecto', 'concepto', 'tipo', 'tipo_valor', 'anio', 'anio_calendario', 'valor'],
  captado: ['proyecto_id', 'proyecto', 'mes', 'tipo_valor', 'valor'],
  sesiones: ['sesion_id', 'comite_id', 'comite', 'titulo', 'fecha', 'hora_inicio', 'hora_fin', 'estado', 'lugar', 'enlace', 'proyectos', 'temas', 'decisiones', ...META],
  compromisos: ['sesion_id', 'comite', 'fecha_sesion', 'compromiso', 'responsable', 'fecha_compromiso', 'cumplido'],
  comites: ['comite_id', 'comite', 'frecuencia', 'descripcion', 'integrantes', ...META],
};
function headersOf(tabla, d) {
  if (tabla === 'proyectos') return ['proyecto_id', ...(d.columns || []).map(c => c.name), 'inicio_cronograma', 'fin_cronograma', 'avance_promedio', 'estado_caso', 'ice', 'ice_income', 'ice_confidence', 'ice_effort', 'ice_os', ...META];
  return HEADERS[tabla];
}

function toCSV(rows, headers) {
  const heads = headers || [...new Set(rows.flatMap(r => Object.keys(r)))];
  if (!heads.length) return '';
  // Un texto que empieza por = + - @ Excel lo ejecuta como fórmula: se antepone ' (los números negativos quedan igual)
  const cell = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [heads.map(cell).join(','), ...rows.map(r => heads.map(h => cell(r[h])).join(','))].join('\r\n');
}

// Archivo .ics (Outlook / Teams) de una sesión de comité
function toICS(s, comiteNombre, proyectos, offset) {
  const off = /^[+-]\d{2}:\d{2}$/.test(offset || '') ? offset : '-05:00';
  const utc = (fecha, hora) => {
    const d = new Date(`${fecha}T${hora || '08:00'}:00${off}`);
    if (isNaN(d)) throw Object.assign(new Error('La sesión tiene una fecha u hora inválida: corrígela antes de descargar el .ics'), { status: 400 });
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  };
  const escI = t => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
  const fold = l => { const out = []; while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); } out.push(l); return out.join('\r\n'); };
  const desc = [s.temas && `Temas:\n${s.temas}`, proyectos.length && `Proyectos:\n- ${proyectos.join('\n- ')}`, s.enlace && `Enlace: ${s.enlace}`].filter(Boolean).join('\n\n');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Portafolio//Comites//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${s.id}@portafolio`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART:${utc(s.fecha, s.hora_ini)}`, `DTEND:${utc(s.fecha, s.hora_fin || addHour(s.hora_ini))}`,
    `SUMMARY:${escI(s.titulo || comiteNombre || 'Comité')}`,
    s.lugar || s.enlace ? `LOCATION:${escI(s.lugar || s.enlace)}` : null,
    desc ? `DESCRIPTION:${escI(desc)}` : null,
    s.estado === 'Cancelada' ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return lines.map(fold).join('\r\n') + '\r\n';
}
function addHour(h) {
  const [H, M] = String(h || '08:00').split(':').map(Number);
  return `${String(Math.min(23, H + 1)).padStart(2, '0')}:${String(M || 0).padStart(2, '0')}`;
}

module.exports = { TABLAS, build, toCSV, toICS, headersOf };
