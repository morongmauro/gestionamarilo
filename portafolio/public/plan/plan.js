// ============================================================
// HOJA DE PLAN DE TRABAJO, compartida entre la app y el enlace
// Una sola forma de pintar el plan: áreas (fases) con color, ID tipo
// Excel, responsable, entregable, fechas plan y reales, días hábiles,
// % avance, estado y cronograma con zoom (día, semana, mes).
//
// La página que la usa define estas funciones globales (las que no
// defina simplemente no aparecen):
//   planOnPatch(id, cambios)       guardar cambios de una actividad
//   planOnOpen(id)                 abrir el detalle de una actividad
//   planOnAdd(sectionId, input)    agregar actividad en un área
//   planOnProposal(id, aceptar)    aceptar / descartar una propuesta
//   planOnTask(accion, id, extra)  tareas: open, done, reopen, link, unlink
//   planOnSection(accion, id)      áreas: rename, off, on, remove
//   planSetOpt(clave, valor)       cambiar filtros / zoom / columnas
// ============================================================
(function () {
  const DAYMS = 86400000;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / DAYMS);
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MES_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const fCorta = iso => iso ? `${Number(iso.slice(8, 10))} ${MES[Number(iso.slice(5, 7)) - 1]}` : '';
  const AREA_COLORS = ['#6C8EF5', '#F0875A', '#3FB592', '#AE7BEA', '#E3AE24', '#40AED6', '#E86B98', '#86BA52'];

  // ---------- Calendario laboral Colombia (espejo de lib/calendario.js) ----------
  const cacheFest = {};
  function festivos(y) {
    if (cacheFest[y]) return cacheFest[y];
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const p2 = n => String(n).padStart(2, '0');
    const pas = `${y}-${p2(Math.floor((h + l - 7 * m + 114) / 31))}-${p2((h + l - 7 * m + 114) % 31 + 1)}`;
    const lunes = iso => { const dow = new Date(iso + 'T12:00:00Z').getUTCDay(); return dow === 1 ? iso : addDays(iso, (8 - dow) % 7); };
    const f2 = (mm, dd) => `${y}-${p2(mm)}-${p2(dd)}`;
    cacheFest[y] = new Set([f2(1, 1), f2(5, 1), f2(7, 20), f2(8, 7), f2(12, 8), f2(12, 25), addDays(pas, -3), addDays(pas, -2),
      lunes(f2(1, 6)), lunes(f2(3, 19)), lunes(f2(6, 29)), lunes(f2(8, 15)), lunes(f2(10, 12)), lunes(f2(11, 1)), lunes(f2(11, 11)),
      lunes(addDays(pas, 39)), lunes(addDays(pas, 60)), lunes(addDays(pas, 68))]);
    return cacheFest[y];
  }
  const esHabil = iso => { const dow = new Date(iso + 'T12:00:00Z').getUTCDay(); return dow !== 0 && dow !== 6 && !festivos(Number(iso.slice(0, 4))).has(iso); };
  const habilDesde = iso => { let x = iso; while (!esHabil(x)) x = addDays(x, 1); return x; };
  function finHabil(ini, dur) { let x = habilDesde(ini), n = 1; while (n < Math.max(1, dur)) { x = addDays(x, 1); if (esHabil(x)) n++; } return x; }
  function diasHabiles(ini, fin) { if (!ini || !fin || fin < ini) return 0; let n = 0; for (let x = ini; x <= fin; x = addDays(x, 1)) if (esHabil(x)) n++; return n; }
  function sumarHabiles(iso, n) { let x = iso, paso = n < 0 ? -1 : 1, falta = Math.abs(n); while (falta > 0) { x = addDays(x, paso); if (esHabil(x)) falta--; } return x; }
  function difHabiles(d, h) { if (!d || !h || d === h) return 0; return h > d ? diasHabiles(addDays(d, 1), h) : -diasHabiles(addDays(h, 1), d); }
  function moverRango(ini, fin, n) {
    if (ini && fin) { const dur = Math.max(1, diasHabiles(ini, fin)); const ni = habilDesde(sumarHabiles(habilDesde(ini), n)); return { ini: ni, fin: finHabil(ni, dur) }; }
    const nuevo = habilDesde(sumarHabiles(habilDesde(ini || fin), n));
    return { ini: ini ? nuevo : null, fin: fin ? nuevo : null };
  }

  // ---------- Fechas en cascada (espejo del servidor) ----------
  const finEf = a => a.realEnd || a.deadline || null;
  const terminada = a => !!a.realEnd || (a.pctComplete || 0) >= 100;
  // Todo lo que depende de `id` se corre `delta` días hábiles (adelante o atrás)
  // ---------- Tipos de precedencia (igual que el servidor) ----------
  //   FC fin → comienzo (en serie), CC empiezan al tiempo, FF terminan al tiempo, CF termina cuando empiece la otra
  //   d = desfase (+ después, − antes), u = 'h' días hábiles o 'c' días corridos (calendario)
  const TIPOS_DEP = ['FC', 'CC', 'FF', 'CF'];
  const NOMBRE_TIPO = { FC: 'Empieza cuando termine (en serie)', CC: 'Empiezan al tiempo (en paralelo)', FF: 'Terminan al tiempo', CF: 'Termina cuando empiece la otra' };
  function tipoDep(a, pid) {
    const x = (a && a.depTipos && a.depTipos[pid]) || {};
    return { t: TIPOS_DEP.includes(x.t) ? x.t : 'FC', d: Math.round(Number(x.d) || 0), u: x.u === 'c' ? 'c' : 'h' };
  }
  const iniEf = a => a.realStart || a.startDate || a.deadline || null;
  const desplazar = (iso, n, u) => (!n ? iso : u === 'c' ? addDays(iso, n) : sumarHabiles(iso, n));
  const habilAntes = iso => { let x = iso; while (!esHabil(x)) x = addDays(x, -1); return x; };
  function inicioMinimo(a, p, dur) {
    const { t, d, u } = tipoDep(a, p.id);
    const n = Math.max(1, dur || 1);
    const atras = f => habilDesde(n > 1 ? sumarHabiles(habilDesde(f), -(n - 1)) : f);
    if (t === 'CC' || t === 'CF') {
      const i = iniEf(p); if (!i) return null;
      const x = desplazar(u === 'c' ? i : habilDesde(i), d, u);
      return t === 'CC' ? habilDesde(x) : atras(x);
    }
    const f = finEf(p); if (!f) return null;
    if (t === 'FF') return atras(desplazar(f, d, u));
    return habilDesde(u === 'c' ? addDays(f, 1 + d) : sumarHabiles(f, 1 + d));
  }
  // El desfase que deja a «a» empezando en `ini` (y terminando en `fin`) sin cambiar el tipo ni la unidad.
  // Así se puede correr una barra a mano y la precedencia se conserva (p. ej. queda «FC+5»).
  function desfasePara(a, p, ini, fin) {
    const { t, u } = tipoDep(a, p.id);
    const dif = (x, y) => (u === 'c' ? dayDiff(x, y) : difHabiles(x, y));
    if (t === 'CC' || t === 'CF') {
      const i = iniEf(p); if (!i) return null;
      const base = u === 'c' ? i : habilDesde(i);
      return t === 'CC' ? dif(base, ini) : dif(base, fin);
    }
    const f = finEf(p); if (!f) return null;
    if (t === 'FF') return dif(f, fin);
    return dif(f, ini) - 1;
  }
  // Etiqueta corta de una precedencia: «1.2», «1.3 CC», «1.4 FF+2», «1.5 FC+5c» (c = días corridos)
  function etiquetaDep(a, pid, cod) {
    const { t, d, u } = tipoDep(a, pid);
    return `${cod}${t !== 'FC' || d ? ' ' + t : ''}${d ? (d > 0 ? '+' : '') + d + (u === 'c' ? 'c' : '') : ''}`;
  }
  // En palabras: «Empieza 5 días corridos después de que termine 1.2»
  function textoDep(t, d, u, cod) {
    const cuanto = d ? `${Math.abs(d)} día${Math.abs(d) === 1 ? '' : 's'} ${u === 'c' ? 'corrido' : 'hábil'}${Math.abs(d) === 1 ? '' : u === 'c' ? 's' : 'es'} ${d > 0 ? 'después' : 'antes'} de que` : 'cuando';
    const quien = cod || 'la otra';
    if (t === 'CC') return d ? `Empieza ${cuanto} empiece ${quien}` : `Empieza al tiempo con ${quien}`;
    if (t === 'FF') return d ? `Termina ${cuanto} termine ${quien}` : `Termina al tiempo con ${quien}`;
    if (t === 'CF') return `Termina ${cuanto} empiece ${quien}`;
    return d ? `Empieza ${cuanto} termine ${quien}` : `Empieza cuando termine ${quien}`;
  }
  // Lee «1.2», «1.3 CC», «1.4 FF-2», «1.5 FC+5c» (lo que se copia de la columna de precedencias)
  function leerDeps(txt, codigos) {
    const ids = [], tipos = {};
    String(txt || '').split(/[,;]+/).map(x => x.trim()).filter(Boolean).forEach(tok => {
      const m = tok.match(/^(\S+?)(?:\s+(FC|CC|FF|CF))?\s*([+-]\s*\d+)?\s*([ch])?$/i);
      if (!m) return;
      const id = codigos[m[1]]; if (!id || ids.includes(id)) return;
      ids.push(id);
      const t = (m[2] || 'FC').toUpperCase(), d = m[3] ? Number(m[3].replace(/\s/g, '')) : 0;
      if (t !== 'FC' || d) tipos[id] = d && (m[4] || '').toLowerCase() === 'c' ? { t, d, u: 'c' } : { t, d };
    });
    return { dependsOnIds: ids, depTipos: tipos };
  }
  function cascada(acts, id, delta, deltaIni) {
    if (!delta && !deltaIni) return 0;
    const dIni = deltaIni === undefined ? delta : deltaIni;
    const suc = new Map(acts.map(a => [a.id, []]));
    acts.forEach(a => (a.dependsOnIds || []).forEach(p => { if (suc.has(p) && p !== a.id) suc.get(p).push(a); }));
    // Las que empiezan al tiempo siguen al inicio; las demás, al fin
    const vistas = new Set([id]), cola = (suc.get(id) || []).map(a => [a, ['CC', 'CF'].includes(tipoDep(a, id).t) ? dIni : delta]);
    let n = 0;
    while (cola.length) {
      const [a, d] = cola.shift();
      if (vistas.has(a.id) || !d) continue;
      vistas.add(a.id);
      if (terminada(a)) continue;
      if (a.startDate || a.deadline) { const r = moverRango(a.startDate, a.deadline, d); a.startDate = r.ini; a.deadline = r.fin; n++; }
      (suc.get(a.id) || []).forEach(x => cola.push([x, d]));
    }
    return n;
  }
  // Nada arranca antes del día hábil siguiente al fin de lo que lo condiciona
  function adelantar(acts) {
    const byId = new Map(acts.map(a => [a.id, a])), estado = {};
    let n = 0;
    const resolver = a => {
      if (estado[a.id]) return;
      estado[a.id] = 1;
      let min = null;
      const dur = a.duracion || (a.startDate && a.deadline ? diasHabiles(a.startDate, a.deadline) : 1);
      (a.dependsOnIds || []).forEach(pid => {
        const p = byId.get(pid); if (!p || p.id === a.id) return;
        resolver(p);
        const m = inicioMinimo(a, p, dur);
        if (m && (!min || m > min)) min = m;
      });
      const ini = a.startDate || a.deadline;
      // Solo duración (sin fechas): arranca al terminar lo que la condiciona
      if (min && !ini && a.duracion > 0 && !terminada(a)) {
        a.startDate = min; a.deadline = finHabil(min, a.duracion); n++;
      } else if (min && ini && ini < min && !terminada(a)) {
        const r = moverRango(a.startDate, a.deadline, difHabiles(habilDesde(ini), min));
        a.startDate = r.ini; a.deadline = r.fin; n++;
      }
      estado[a.id] = 2;
    };
    acts.forEach(resolver);
    return n;
  }
  // Aplica cambios a una actividad del modelo local con las mismas reglas del servidor
  // Las fechas reales solo las pone el usuario (nunca se inventan).
  // Lo único automático: poner el fin real deja el avance en 100%.
  function amarrarReal(a, cambios) {
    if (cambios.realEnd && cambios.pctComplete === undefined) { a.pctComplete = 100; a.status = 'completada'; }
  }
  // Duración en días hábiles: la guardada o la que dan las fechas
  const duracionDe = a => a.duracion || (a.startDate && a.deadline ? diasHabiles(a.startDate, a.deadline) : null);
  // Misma regla del servidor: con duración, el inicio deja el fin como consecuencia;
  // cambiar la duración recalcula el fin; poner el fin a mano actualiza la duración.
  function reglaDuracion(a, cambios, durAntes) {
    let nueva;
    if (cambios.duracion !== undefined) {
      const n = Math.round(Number(cambios.duracion));
      nueva = n >= 1 && n <= 999 ? n : null;
      a.duracion = nueva;
    }
    const dur = nueva !== undefined ? nueva : durAntes;
    const ponenFin = cambios.deadline !== undefined;
    if (dur && !ponenFin && (cambios.startDate !== undefined || nueva !== undefined) && a.startDate) {
      a.startDate = habilDesde(a.startDate);
      a.deadline = finHabil(a.startDate, dur);
    }
    if (ponenFin && a.deadline && a.startDate && nueva === undefined) a.duracion = diasHabiles(a.startDate, a.deadline);
    if (cambios.startDate === null && !ponenFin && nueva === undefined && dur) { a.deadline = null; a.duracion = dur; }
  }
  function aplicarLocal(acts, id, cambios, today) {
    const a = acts.find(x => x.id === id); if (!a) return 0;
    const antes = finEf(a), antesIni = iniEf(a);
    const durAntes = duracionDe(a);
    Object.assign(a, cambios);
    reglaDuracion(a, cambios, durAntes);
    amarrarReal(a, cambios);
    // Al cambiar sus precedencias o su tipo, se programa según ellas (exacto)
    if ((cambios.dependsOnIds !== undefined || cambios.depTipos !== undefined) && cambios.startDate === undefined && !terminada(a) && !a.realStart) {
      const dur = duracionDe(a) || 1;
      let min = null;
      (a.dependsOnIds || []).forEach(pid => { const p = acts.find(x => x.id === pid); if (!p) return; const m = inicioMinimo(a, p, dur); if (m && (!min || m > min)) min = m; });
      if (min) { a.startDate = min; a.deadline = finHabil(min, dur); }
    }
    const toca = ['startDate', 'deadline', 'realStart', 'realEnd', 'dependsOnIds', 'pctComplete', 'duracion', 'depTipos'].some(k => cambios[k] !== undefined);
    if (!toca) return 0;
    const despues = finEf(a), despuesIni = iniEf(a);
    const n = cascada(acts, id, antes && despues ? difHabiles(antes, despues) : 0, antesIni && despuesIni ? difHabiles(antesIni, despuesIni) : 0);
    return n + adelantar(acts);
  }

  // ---------- Estado como en el Excel ----------
  function estado(a, today) {
    const pct = a.pctComplete || 0;
    if (pct >= 100 || a.realEnd) return 'Completada';
    if (a.deadline && today > a.deadline) return 'Atrasada';
    if (a.realStart || pct > 0 || (a.startDate && today >= a.startDate)) return 'En curso';
    return 'Por iniciar';
  }
  const estHtml = e => `<span class="pl-est ${e.replace(' ', '-')}">${e}</span>`;
  const has = fn => typeof window[fn] === 'function';

  // ---------- Escala del cronograma ----------
  const ZOOM = { dia: 26, semana: 9, mes: 2.4 };
  const lunesDe = iso => { const dow = new Date(iso + 'T12:00:00Z').getUTCDay(); return addDays(iso, dow === 0 ? -6 : 1 - dow); };
  // «ajustar»: todo el cronograma cabe en el ancho disponible (sin moverse a los lados)
  function escala(fechas, today, zoom, ancho) {
    const orden = [...fechas, today].filter(Boolean).sort();
    let ini = orden[0], fin = orden[orden.length - 1];
    if (zoom === 'ajustar') {
      ini = lunesDe(addDays(ini, -2)); // el fin ya trae el mes siguiente a la meta completo
      const dias = dayDiff(ini, fin) + 1;
      const ppd = Math.max(1.2, (ancho || 700) / dias);
      return { ini, fin, ppd, dias, W: Math.round(dias * ppd), x: iso => (dayDiff(ini, iso)) * ppd, modo: ppd * 7 >= 30 ? 'semana' : 'mes' };
    }
    const ppd = ZOOM[zoom] || ZOOM.semana;
    if (zoom === 'mes') { ini = ini.slice(0, 8) + '01'; const f = new Date(fin.slice(0, 8) + '01T12:00:00Z'); f.setUTCMonth(f.getUTCMonth() + 1); fin = addDays(f.toISOString().slice(0, 10), -1); }
    else { ini = lunesDe(addDays(ini, -3)); fin = addDays(lunesDe(fin), 13); }
    if (dayDiff(ini, fin) < 7 * 12) fin = addDays(ini, 7 * 12 - 1);
    const dias = dayDiff(ini, fin) + 1;
    return { ini, fin, ppd, dias, W: Math.round(dias * ppd), x: iso => (dayDiff(ini, iso)) * ppd, modo: zoom };
  }
  function escalaHead(E, today, zoomPedido) {
    const zoom = E.modo || zoomPedido;
    let top = '', bot = '';
    // Meses (arriba) o años (en zoom mes)
    for (let d = E.ini; d <= E.fin;) {
      const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
      const sig = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
      const x0 = E.x(d), x1 = E.x(sig > E.fin ? addDays(E.fin, 1) : sig);
      if (zoom === 'mes') bot += `<span class="pl-sc-b" style="left:${x0}px;width:${x1 - x0}px">${MES[m - 1]}</span>`;
      else top += `<span class="pl-sc-t" style="left:${x0}px;width:${x1 - x0}px">${x1 - x0 < 90 ? MES[m - 1] : MES_L[m - 1]}${(m === 1 || d === E.ini) && x1 - x0 >= 60 ? ' ' + String(y).slice(2) : ''}</span>`;
      d = sig;
    }
    if (zoom === 'mes') {
      for (let y = Number(E.ini.slice(0, 4)); y <= Number(E.fin.slice(0, 4)); y++) {
        const a = `${y}-01-01` < E.ini ? E.ini : `${y}-01-01`, b = `${y}-12-31` > E.fin ? E.fin : `${y}-12-31`;
        top += `<span class="pl-sc-t" style="left:${E.x(a)}px;width:${E.x(addDays(b, 1)) - E.x(a)}px">${y}</span>`;
      }
    } else if (zoom === 'semana') {
      const hoyL = lunesDe(today);
      let n = 1;
      for (let w = E.ini; w <= E.fin; w = addDays(w, 7), n++) {
        bot += `<span class="pl-sc-b${w === hoyL ? ' now' : ''}" style="left:${E.x(w)}px;width:${Math.min(7 * E.ppd, E.W - E.x(w))}px" title="Semana ${n}, lunes ${fCorta(w)}">${Number(w.slice(8, 10))}</span>`;
      }
    } else {
      for (let d = E.ini; d <= E.fin; d = addDays(d, 1)) {
        const dow = new Date(d + 'T12:00:00Z').getUTCDay();
        bot += `<span class="pl-sc-b${d === today ? ' now' : ''}${esHabil(d) ? '' : ' off'}" style="left:${E.x(d)}px;width:${E.ppd}px" title="${fCorta(d)}">${Number(d.slice(8, 10))}<em>${'DLMMJVS'[dow]}</em></span>`;
      }
    }
    return `<div class="pl-scale" style="width:${E.W}px">${top}${bot}<span class="pl-sc-hoy" style="left:${E.x(today) + E.ppd / 2}px" title="Hoy">${Number(today.slice(8, 10))}</span></div>`;
  }
  // Fondo de cada carril: franjas suaves por semana (o fin de semana en zoom día) + hoy
  function carrilFondo(E, today, zoomPedido) {
    const zoom = E.modo || zoomPedido;
    let bg = '';
    if (zoom === 'semana') bg = `background-image:repeating-linear-gradient(90deg,transparent 0 ${7 * E.ppd}px,var(--pl-shade) ${7 * E.ppd}px ${14 * E.ppd}px)`;
    else if (zoom === 'dia') bg = `background-image:repeating-linear-gradient(90deg,transparent 0 ${5 * E.ppd}px,var(--pl-shade) ${5 * E.ppd}px ${7 * E.ppd}px)`;
    const semana = zoom !== 'mes' ? `<span class="pl-now" style="left:${E.x(zoom === 'dia' ? today : lunesDe(today))}px;width:${(zoom === 'dia' ? 1 : 7) * E.ppd}px"></span>` : '';
    return { style: bg, capas: semana + `<span class="pl-hoy" style="left:${E.x(today) + E.ppd / 2}px"></span>` };
  }

  // ---------- Agrupación: por etapa (fases del plan) o por área responsable ----------
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const respDe = a => (a.responsables && a.responsables.length) ? a.responsables : (a.responsable ? String(a.responsable).split(',').map(x => x.trim()).filter(Boolean) : []);
  // Cada persona / área tiene siempre el mismo tono (avatares y grupos coinciden)
  function colorDe(nombre) {
    let h = 0; for (const ch of norm(nombre)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return AREA_COLORS[h % AREA_COLORS.length];
  }
  // Los códigos (1, 1.1…) salen siempre de las etapas, agrupe como agrupe
  // Etapas en orden: cada etapa seguido de sus subetapas
  function ordenSecciones(sections) {
    const todas = [...(sections || [])].sort((a, b) => a.position - b.position);
    const ids = new Set(todas.map(x => x.id));
    const esHijo = x => x.parentId && x.parentId !== x.id && ids.has(x.parentId) && !todas.find(p => p.id === x.parentId).parentId;
    const out = [];
    todas.filter(x => !esHijo(x)).forEach(t => { out.push(t); todas.filter(c => esHijo(c) && c.parentId === t.id).forEach(c => out.push(c)); });
    todas.forEach(x => { if (!out.includes(x)) out.push(x); });
    return out;
  }
  function etapas(model) {
    const secs = ordenSecciones(model.sections);
    const acts = model.activities || [];
    const orden = (a, b) => (a.position || 0) - (b.position || 0);
    const esSub = x => !!(x.parentId && secs.some(p => p.id === x.parentId && !p.parentId));
    const gs = secs.map(x => ({ key: x.id, id: x.id, name: x.name, sec: x, padre: esSub(x) ? x.parentId : null, acts: acts.filter(a => a.sectionId === x.id).sort(orden) }));
    // Color: cada etapa principal el suyo; los subetapas heredan el de su etapa
    let ci = 0;
    gs.forEach(g => { if (!g.padre) g.color = (g.sec && g.sec.color) || AREA_COLORS[ci++ % AREA_COLORS.length]; });
    gs.forEach(g => { if (g.padre) g.color = (gs.find(p => p.id === g.padre) || {}).color || '#9A9384'; });
    const huerf = acts.filter(a => !a.sectionId || !secs.some(x => x.id === a.sectionId)).sort(orden);
    if (huerf.length) gs.push({ key: '_otras', id: null, name: 'Otras', sec: null, padre: null, color: '#9A9384', acts: huerf });
    // Una etapa cuyo nombre empieza con «0 ·» se numera 0 (arranque); las demás siguen 1, 2, 3…
    // Subetapas: 1.1, 1.2… y sus actividades 1.1.1, 1.1.2…
    let n = 0, primera = true;
    gs.forEach(g => {
      if (g.sec && g.sec.enabled === false) return;
      if (g.padre) return;
      const cero = /^0\s*[·.:\-–]\s*/.test(g.name);
      if (cero) g.name = g.name.replace(/^0\s*[·.:\-–]\s*/, '');
      const num = cero && primera ? 0 : ++n;
      primera = false;
      g.cod = String(num);
      const hijos = gs.filter(h => h.padre === g.id && !(h.sec && h.sec.enabled === false));
      hijos.forEach((h, k) => {
        h.cod = `${num}.${k + 1}`;
        h.acts.forEach((a, i) => { a._cod = `${h.cod}.${i + 1}`; a._etapa = `${g.name} › ${h.name}`; });
      });
      g.hijos = hijos.map(h => h.id);
      g.acts.forEach((a, i) => { a._cod = `${num}.${hijos.length + i + 1}`; a._etapa = g.name; });
      // Para los totales de la etapa: sus actividades y las de sus subetapas
      g.todas = [...g.acts, ...hijos.reduce((l, h) => l.concat(h.acts), [])];
    });
    gs.forEach(g => { if (!g.todas) g.todas = g.acts; });
    return gs;
  }
  // Área de un nombre: si es un involucrado del proyecto, su área; si no, el nombre mismo (p. ej. «Jurídica»)
  // Áreas de los responsables de una actividad (sin repetir)
  const listaNombres = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(x => String(x || '').trim()).filter(Boolean);
  function areasActividad(a, miembros) {
    if (a.area) return listaNombres(a.area); // elegida a mano
    const out = [];
    respDe(a).forEach(r => {
      const m = (miembros || []).find(x => norm(x.nombre) === norm(r));
      const area = m ? m.area : ((miembros || []).some(x => norm(x.area) === norm(r)) ? r : null);
      if (area && !out.some(x => norm(x) === norm(area))) out.push(area);
    });
    return out;
  }
  function areaDe(nombre, miembros) {
    const m = (miembros || []).find(x => norm(x.nombre) === norm(nombre));
    return m ? (m.area || 'Sin área') : nombre;
  }
  function porArea(model, gsEtapas) {
    const orden = [];
    gsEtapas.forEach(g => { if (!(g.sec && g.sec.enabled === false)) g.acts.forEach(a => orden.push(a)); });
    const mapa = new Map();
    orden.forEach(a => {
      const r0 = respDe(a)[0];
      const nombre = a.area ? listaNombres(a.area)[0] : r0 ? areaDe(r0, model.miembros) : 'Sin responsable';
      const k = 'a:' + norm(nombre);
      if (!mapa.has(k)) mapa.set(k, { key: k, id: null, name: nombre, sec: null, area: true, color: nombre === 'Sin responsable' ? '#9A9384' : colorDe(nombre), acts: [] });
      mapa.get(k).acts.push(a);
    });
    return [...mapa.values()].sort((x, y) => (x.name === 'Sin responsable') - (y.name === 'Sin responsable') || x.name.localeCompare(y.name));
  }

  // Área responsable: la elegida a mano va sólida; la automática (de los involucrados), tenue
  function celdaArea(a, editable) {
    const mi = ultimoModelo && ultimoModelo.miembros;
    const manual = !!a.area;
    const ar = areasActividad(a, mi);
    const chips = ar.map(x => `<span class="pl-arp${manual ? '' : ' auto'}" style="--c:${colorDe(x)}">${esc(x)}</span>`).join('');
    const vacio = `<span class="pl-mut">${editable ? 'Elegir…' : '—'}</span>`;
    return editable
      ? `<td class="pl-arc pl-pick" tabindex="0" data-pick="area" data-act="${a.id}" title="${manual ? 'Área elegida a mano' : ar.length ? 'Automática: sale del área de los responsables. Clic para elegirla a mano' : 'Elegir de la lista de áreas de los involucrados'}">${chips || vacio}<i class="pl-caret">▾</i></td>`
      : `<td class="pl-arc">${chips || vacio}</td>`;
  }

  // ---------- Lista desplegable para responsables y áreas (involucrados del proyecto) ----------
  let sel = null, selCtx = null;
  function opcionesPick(tipo, a) {
    const m = ultimoModelo || {}, mi = m.miembros || [];
    const out = [];
    const add = (valor, sub, grupo) => { if (valor && !out.some(o => norm(o.valor) === norm(valor))) out.push({ valor, sub, grupo }); };
    if (tipo === 'deps') {
      // Todas las actividades menos ella misma y las que dependen de ella (crearían un ciclo)
      const acts = m.activities || [], hijos = new Map(acts.map(x => [x.id, []]));
      acts.forEach(x => (x.dependsOnIds || []).forEach(p => { if (hijos.has(p)) hijos.get(p).push(x.id); }));
      const prohibidas = new Set([a.id]), cola = [a.id];
      while (cola.length) (hijos.get(cola.shift()) || []).forEach(h => { if (!prohibidas.has(h)) { prohibidas.add(h); cola.push(h); } });
      etapas(m).forEach(g => g.acts.forEach(x => {
        if (prohibidas.has(x.id)) return;
        out.push({ valor: x.id, etiqueta: `${x._cod || ''}, ${x.name}`, sub: x.deadline ? `termina ${fCorta(x.deadline)}` : 'sin fechas', grupo: `${g.cod != null ? g.cod + ', ' : ''}${g.name}` });
      }));
      return out;
    }
    if (tipo === 'resp') {
      mi.forEach(x => add(x.nombre, [x.area, x.rol].filter(Boolean).join(', '), 'Involucrados'));
      // Áreas como responsable (p. ej. «Jurídica») y nombres ya usados en el plan
      [...new Set(mi.map(x => x.area).filter(Boolean))].forEach(ar => add(ar, 'Área', 'Áreas'));
      (m.activities || []).forEach(y => respDe(y).forEach(r => add(r, 'ya usado en el plan', 'Otros')));
    } else {
      mi.forEach(x => add(x.area, mi.filter(y => norm(y.area) === norm(x.area)).map(y => y.nombre).join(', '), 'Áreas de los involucrados'));
      (m.activities || []).forEach(y => listaNombres(y.area).forEach(r => add(r, 'ya usada en el plan', 'Otras')));
    }
    return out;
  }
  // Ventanas flotantes: junto a lo que las abrió y siempre dentro de la pantalla. Abren hacia donde haya
  // más espacio y, si no caben enteras, se recortan a ese espacio y se desplazan por dentro.
  // Si su contenido cambia (se cargan comentarios, se filtra la lista), se vuelven a acomodar solas.
  function ubicar(el, ancla, gap = 6) {
    el._ancla = ancla; el._gap = gap;
    const r = typeof ancla === 'function' ? ancla() : ancla.getBoundingClientRect ? (ancla.isConnected ? ancla.getBoundingClientRect() : null) : ancla;
    if (!r) return;
    const M = 10, W = window.innerWidth, H = window.innerHeight;
    el.style.maxHeight = 'none'; const nat = el.offsetHeight; el.style.maxHeight = '';
    const css = parseFloat(getComputedStyle(el).maxHeight), h = Math.min(nat, isNaN(css) ? nat : css);
    const abajo = H - M - (r.bottom + gap), arriba = r.top - gap - M;
    let top, alto = h;
    if (h <= abajo) top = r.bottom + gap;
    else if (h <= arriba) top = r.top - gap - h;
    else if (Math.max(abajo, arriba) >= 180) { alto = Math.max(abajo, arriba); top = abajo >= arriba ? r.bottom + gap : M; }
    else { alto = Math.min(h, H - 2 * M); top = Math.max(M, H - M - alto); }
    if (alto < h) el.style.maxHeight = Math.floor(alto) + 'px';
    const w = el.offsetWidth;
    el.style.left = Math.max(M, Math.min(r.left, W - M - w)) + 'px'; el.style.top = Math.round(top) + 'px';
    if (!el._obs && window.MutationObserver) {
      let raf = 0;
      el._obs = new MutationObserver(ms => {
        if (ms.every(m => m.type === 'attributes' && m.target === el)) return;
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (el.isConnected && el._ancla && getComputedStyle(el).display !== 'none') ubicar(el, el._ancla, el._gap); });
      });
      el._obs.observe(el, { childList: true, subtree: true, characterData: true });
    }
  }
  const punto = (x, y) => ({ left: x, right: x, top: y, bottom: y });
  function pintarSel() {
    if (!sel || !selCtx) return;
    const { tipo, a, elegidos } = selCtx;
    const q = norm(sel.querySelector('input.pl-sel-q') ? sel.querySelector('input.pl-sel-q').value : '');
    const todas = opcionesPick(tipo, a);
    const etq = v => { const o = todas.find(x => x.valor === v); return o ? (o.etiqueta || o.valor) : v; };
    const ops = todas.filter(o => !q || norm(o.etiqueta || o.valor).includes(q) || norm(o.sub || '').includes(q));
    if (tipo !== 'deps') elegidos.forEach(v => { if (!ops.some(o => norm(o.valor) === norm(v)) && (!q || norm(v).includes(q))) ops.unshift({ valor: v, sub: 'elegido', grupo: 'Elegidos' }); });
    let grupo = null, html = '';
    ops.forEach((o, i) => {
      if (o.grupo !== grupo) { grupo = o.grupo; html += `<div class="pl-sel-g">${esc(grupo)}</div>`; }
      const on = elegidos.some(v => norm(v) === norm(o.valor));
      html += `<button class="pl-sel-o${on ? ' on' : ''}" data-v="${esc(o.valor)}"><i></i><span><b>${esc(o.etiqueta || o.valor)}</b>${o.sub ? `<em>${esc(o.sub)}</em>` : ''}</span></button>`;
    });
    const qOrig = sel.querySelector('input.pl-sel-q') ? sel.querySelector('input.pl-sel-q').value.trim() : '';
    const nuevo = tipo !== 'deps' && qOrig && !ops.some(o => norm(o.valor) === norm(qOrig)) ? `<button class="pl-sel-o nuevo" data-v="${esc(qOrig)}"><i>＋</i><span><b>Agregar «${esc(qOrig)}»</b><em>${tipo === 'resp' ? 'nombre que no está en Involucrados' : 'área nueva'}</em></span></button>` : '';
    sel.querySelector('.pl-sel-l').innerHTML = (html || nuevo ? html + nuevo : `<div class="pl-sel-v">${(ultimoModelo && (ultimoModelo.miembros || []).length) ? 'Nada coincide' : 'Aún no hay involucrados: regístralos en «Involucrados» o escribe un nombre'}</div>`);
    const rel = sel.querySelector('.pl-sel-rel');
    if (rel) {
      rel.innerHTML = elegidos.length ? `<div class="pl-rel-t">Cómo se relaciona con cada una</div>` + elegidos.map(v => {
        const x = tipoDep({ depTipos: selCtx.tipos }, v), cod = etq(v).split(', ')[0];
        return `<div class="pl-rel" data-id="${esc(v)}" data-cod="${esc(cod)}"><b title="${esc(etq(v))}">${esc(cod)}</b>
          <select class="pl-rlt" title="Tipo de precedencia">${TIPOS_DEP.map(t => `<option value="${t}"${x.t === t ? ' selected' : ''}>${t}, ${NOMBRE_TIPO[t]}</option>`).join('')}</select>
          <span class="pl-rel-d"><select class="pl-rls" title="¿Después o antes?"><option value="1"${x.d >= 0 ? ' selected' : ''}>+ después</option><option value="-1"${x.d < 0 ? ' selected' : ''}>− antes</option></select>
          <input type="number" min="0" max="730" value="${Math.abs(x.d) || ''}" placeholder="0" title="Cuántos días de desfase">
          <select class="pl-rlu" title="Días hábiles (sin fines de semana ni festivos) o corridos (calendario)"><option value="h"${x.u !== 'c' ? ' selected' : ''}>días hábiles</option><option value="c"${x.u === 'c' ? ' selected' : ''}>días corridos</option></select></span>
          <em class="pl-rel-x">${esc(textoDep(x.t, x.d, x.u, cod))}</em></div>`;
      }).join('') + '<div class="pl-rel-n">Ej.: «FC + 5 días corridos» = empieza 5 días de calendario después de que termine, «FF − 2 hábiles» = termina 2 días hábiles antes. Si corres la barra en el Gantt, el desfase se ajusta solo.</div>' : '';
    }
    sel.querySelector('.pl-sel-chips').innerHTML = elegidos.length
      ? elegidos.map(v => `<span class="pl-sel-chip">${esc(tipo === 'deps' ? etq(v).split(', ')[0] : v)}<button data-quitar="${esc(v)}" title="Quitar">×</button></span>`).join('')
      : `<span class="pl-mut">${tipo === 'area' ? 'Automática (según los responsables)' : tipo === 'deps' ? 'No depende de ninguna: puede arrancar cuando quiera' : 'Sin responsable'}</span>`;
  }
  function abrirSel(celda) {
    const m = ultimoModelo || {};
    const a = (m.activities || []).find(x => x.id === celda.dataset.act); if (!a) return;
    const tipo = celda.dataset.pick;
    cerrarSel(false);
    const actuales = tipo === 'resp' ? respDe(a) : tipo === 'deps' ? [...(a.dependsOnIds || [])] : listaNombres(a.area);
    const tipos = tipo === 'deps' ? JSON.parse(JSON.stringify(a.depTipos || {})) : null;
    selCtx = { tipo, a, elegidos: [...actuales], tipos, inicial: JSON.stringify(tipo === 'deps' ? [actuales, tiposLimpios(tipos, actuales)] : actuales) };
    sel = document.createElement('div'); sel.className = 'pl-selpop' + (tipo === 'deps' ? ' ancho' : '');
    sel.innerHTML = `<div class="pl-sel-h">${tipo === 'resp' ? 'Responsables' : tipo === 'deps' ? 'Precedencias' : 'Área responsable'}, <span>${esc(a._cod || '')} ${esc(a.name)}</span></div>
      <div class="pl-sel-chips"></div>${tipo === 'deps' ? '<div class="pl-sel-rel"></div>' : ''}
      <input class="pl-sel-q" placeholder="${tipo === 'resp' ? 'Buscar o escribir un nombre…' : tipo === 'deps' ? 'Buscar por número o nombre…' : 'Buscar o escribir un área…'}">
      <div class="pl-sel-l"></div>
      <div class="pl-sel-f">${tipo === 'area' ? '<button data-auto="1" title="Volver a sacarla de los responsables">↺ Automática</button>' : tipo === 'deps' ? '<span class="pl-mut">Marca de cuáles depende y elige cómo</span>' : '<span class="pl-mut">Puedes elegir varios</span>'}<button class="ok" data-listo="1">Listo</button></div>`;
    document.body.appendChild(sel);
    pintarSel(); // primero se llena, luego se ubica (si no, la lista larga se sale de la pantalla)
    ubicar(sel, celda, 4);
    const q = sel.querySelector('input.pl-sel-q');
    q.addEventListener('input', pintarSel);
    q.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        const prim = sel.querySelector('.pl-sel-o');
        if (q.value.trim() && prim) prim.click(); else cerrarSel(true);
      }
      if (ev.key === 'Escape') { ev.stopPropagation(); cerrarSel(false); }
      if (ev.key === 'Backspace' && !q.value && selCtx.elegidos.length) { selCtx.elegidos.pop(); pintarSel(); }
    });
    sel.addEventListener('mousedown', ev => { if (ev.target !== q && !ev.target.closest('.pl-rel')) ev.preventDefault(); });
    const leerRel = ev => {
      const fila = ev.target.closest && ev.target.closest('.pl-rel'); if (!fila || !selCtx.tipos) return;
      const t = fila.querySelector(".pl-rlt").value, u = fila.querySelector(".pl-rlu").value;
      const d = Math.abs(Math.round(Number(fila.querySelector('input').value) || 0)) * Number(fila.querySelector(".pl-rls").value);
      selCtx.tipos[fila.dataset.id] = { t, d, u };
      const x = fila.querySelector('.pl-rel-x'); if (x) x.textContent = textoDep(t, d, u, fila.dataset.cod);
    };
    sel.addEventListener('change', leerRel);
    sel.addEventListener('input', leerRel);
    sel.addEventListener('click', ev => {
      const o = ev.target.closest('.pl-sel-o'), qu = ev.target.closest('[data-quitar]');
      if (o) {
        const v = o.dataset.v, i = selCtx.elegidos.findIndex(x => norm(x) === norm(v));
        if (i >= 0) selCtx.elegidos.splice(i, 1); else selCtx.elegidos.push(v);
        q.value = ''; pintarSel(); q.focus();
      } else if (qu) {
        selCtx.elegidos = selCtx.elegidos.filter(x => norm(x) !== norm(qu.dataset.quitar)); pintarSel(); q.focus();
      } else if (ev.target.closest('[data-auto]')) { selCtx.elegidos = []; cerrarSel(true); }
      else if (ev.target.closest('[data-listo]')) cerrarSel(true);
    });
    setTimeout(() => q.focus(), 20);
  }
  // Al cerrar se guarda (si cambió): la hoja se repinta sola
  // Solo se guardan las que no son «en serie sin desfase»
  function tiposLimpios(tipos, ids) {
    const out = {};
    (ids || []).forEach(id => { const x = tipoDep({ depTipos: tipos || {} }, id); if (x.t !== 'FC' || x.d) out[id] = x.d && x.u === 'c' ? { t: x.t, d: x.d, u: 'c' } : { t: x.t, d: x.d }; });
    return out;
  }
  function cerrarSel(guardar) {
    if (!sel) return;
    const ctx = selCtx;
    sel.remove(); sel = null; selCtx = null;
    if (!guardar || !ctx || !has('planOnPatch')) return;
    if (ctx.tipo === 'deps') {
      const tipos = tiposLimpios(ctx.tipos, ctx.elegidos);
      if (JSON.stringify([ctx.elegidos, tipos]) === ctx.inicial) return;
      window.planOnPatch(ctx.a.id, { dependsOnIds: ctx.elegidos.slice(), depTipos: tipos });
      return;
    }
    if (JSON.stringify(ctx.elegidos) === ctx.inicial) return;
    window.planOnPatch(ctx.a.id, ctx.tipo === 'resp' ? { responsables: ctx.elegidos.join(', ') } : { area: ctx.elegidos.join(', ') || null });
  }
  document.addEventListener('click', ev => {
    const c = ev.target.closest && ev.target.closest('.pl-pick[data-pick]');
    if (c) { abrirSel(c); return; }
    // (la lista se repinta al elegir: el botón pulsado ya no está dentro, por eso se mira el recorrido del clic)
    if (sel && !ev.composedPath().includes(sel)) cerrarSel(true);
  });
  document.addEventListener('keydown', ev => {
    if (ev.target.closest && ev.target.closest('.pl-rel') && ev.key === 'Enter') { ev.preventDefault(); cerrarSel(true); return; }
    // Enter o espacio sobre la celda también abre la lista
    const c = ev.target.closest && ev.target.closest('.pl-pick[data-pick]');
    if (c && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); abrirSel(c); }
  });

  // Avatares con iniciales; en la columna de responsable van también los nombres
  function avatares(nombres) {
    if (!nombres.length) return '';
    const ini = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const vis = nombres.slice(0, 3).map(n => `<span class="pl-av" style="background:${colorDe(n)}" title="${esc(n)}">${esc(ini(n))}</span>`).join('');
    return `<span class="pl-avs">${vis}${nombres.length > 3 ? `<span class="pl-av mas">+${nombres.length - 3}</span>` : ''}</span>`;
  }

  // Menú «Columnas»: mostrar u ocultar cada una (se recuerda por vista y por navegador)
  function columnasHtml(opts, cols, base) {
    if (!cols) return '';
    const full = opts.vista === 'tabla';
    const lista = [['rs', 'Responsable', cols.rs], ['ar', 'Área', cols.area], ['en', 'Entregable', cols.entregable],
      ['fechas', full ? 'Inicio y fin' : 'Cronograma (fechas)', cols.fechas], ['real', 'Fechas reales', cols.real],
      ['dias', 'Duración', cols.dias], ['p', 'Avance', cols.p], ['e', 'Estado', cols.e], ['dp', 'Depende de', cols.deps]];
    if (base) lista.push(['lb', 'Línea base', cols.base], ['dv', 'Desvío', cols.desvio]);
    const hay = Object.keys(anchosCol).length;
    return `<div class="pl-colsmenu"><span class="pl-ol">Columnas, ${full ? 'tabla completa' : 'vista Gantt'}</span>
      ${lista.map(([k, l, on]) => `<button class="pl-colchip${on ? ' on' : ''}" onclick="planSetOpt('colvis','${k}:${on ? 0 : 1}')" title="${on ? 'Ocultar' : 'Mostrar'} «${l}»"><i></i>${l}</button>`).join('')}
      ${hay ? `<button class="pl-optbtn" onclick="planSetOpt('anchosReset',1)" title="Volver al ancho normal de todas las columnas">↺ Anchos originales</button>` : ''}
      <span class="pl-mut">Para ensanchar o angostar una columna, arrastra el borde derecho de su título.</span></div>`;
  }
  let ultFiltros = null;
  function filtrosHtml(model, opts, gs, cols, base) {
    const today = model.today;
    const agr = opts.agrupar === 'area' ? 'area' : 'etapa';
    const vivas = gs.filter(g => !(g.sec && g.sec.enabled === false) && !g.padre);
    const chip = g => {
      const ac = g.todas || g.acts;
      const avg = ac.length ? Math.round(ac.reduce((s, a) => s + (a.pctComplete || 0), 0) / ac.length) : 0;
      const tarde = ac.filter(a => estado(a, today) === 'Atrasada').length;
      const on = opts.grupo === g.key;
      return `<button class="pl-chip${on ? ' on' : ''}" style="--c:${g.color}" onclick="planSetOpt('grupo',${on ? 'null' : `'${esc(g.key)}'`})"><i></i>${esc(g.name)}<span class="n">${ac.length}, ${avg}%${tarde ? `, <b>${tarde} atrasada${tarde > 1 ? 's' : ''}</b>` : ''}</span></button>`;
    };
    const personas = [];
    (model.activities || []).forEach(a => respDe(a).forEach(r => { if (!personas.some(p => norm(p) === norm(r))) personas.push(r); }));
    personas.sort((a, b) => a.localeCompare(b));
    const seg = (k, v, l, actual, tip) => `<button class="${actual === v ? 'on' : ''}" onclick="planSetOpt('${k}','${v}')"${tip ? ` title="${tip}"` : ''}>${l}</button>`;
    // Interruptor con nombre claro de lo que muestra u oculta
    const sw = (on, accion, l, tip) => `<button class="pl-sw${on ? ' on' : ''}" onclick="${accion}" title="${tip}"><i></i>${l}</button>`;
    const full = opts.vista === 'tabla';
    const opciones = `<div class="pl-opts">
        ${opts.segVista ? '' : `<div class="pl-og"><span class="pl-ol">Vista</span>
          <div class="pl-seg">${seg('vista', 'gantt', 'Gantt', opts.vista || 'gantt', 'Lo esencial y el cronograma a la vista')}${seg('vista', 'tabla', '▤ Tabla completa', opts.vista || 'gantt', 'Todas las columnas: área, entregable, fechas reales, dependencias…')}</div></div>`}
        <div class="pl-og"><span class="pl-ol">Agrupar por</span>
          <div class="pl-seg">${seg('agrupar', 'etapa', 'Etapa', agr, 'Etapas del plan (1, 2, 3…)')}${seg('agrupar', 'area', 'Área responsable', agr, 'Área de cada responsable (según los involucrados)')}</div></div>
        <div class="pl-og"><span class="pl-ol">Escala del cronograma</span>
          <div class="pl-seg">${seg('zoom', 'ajustar', 'Todo', opts.zoom, 'Todo el cronograma en el ancho de la pantalla')}${seg('zoom', 'dia', 'Día', opts.zoom)}${seg('zoom', 'semana', 'Semana', opts.zoom)}${seg('zoom', 'mes', 'Mes', opts.zoom)}</div></div>
        <div class="pl-og pl-og-sw"><span class="pl-ol">Mostrar</span>
          <div class="pl-sws">
            ${sw(opts.lineas !== false, `planSetOpt('lineas',${opts.lineas === false})`, 'Líneas de relación', 'Flechas entre actividades que dependen una de otra')}
            ${sw(!!opts.panel, `planSetOpt('panel',${!opts.panel})`, 'Panel de involucrados', 'Lista lateral de personas y áreas con lo que tiene cada una')}
            ${opts.owner ? sw(!!opts.tareas, `planSetOpt('tareas',${!opts.tareas})`, 'Tareas del día a día', 'Las microtareas vinculadas, debajo de cada actividad') : ''}
          </div></div>
      </div>`;
    const filtro = `<div class="pl-filt">
        <span class="pl-ol">Filtrar</span>
        <select class="pl-sel" onchange="planSetOpt('resp',this.value)" title="Ver solo lo de un responsable">
          <option value="">👤 Todos los responsables</option>
          ${personas.map(p => `<option value="${esc(p)}"${norm(opts.resp) === norm(p) ? ' selected' : ''}>${esc(p)}</option>`).join('')}
        </select>
        <div class="pl-areas">
          <button class="pl-chip todas${opts.grupo ? '' : ' on'}" onclick="planSetOpt('grupo',null)">${agr === 'area' ? 'Todas las áreas' : 'Todas las etapas'}</button>
          ${vivas.map(chip).join('')}
        </div>
      </div>`;
    const colsBtn = `<button class="pl-optbtn${opts.verCols ? ' on' : ''}" onclick="planSetOpt('verCols',${!opts.verCols})" title="Mostrar u ocultar columnas">▤ Columnas</button>`;
    if (!opts.compacto) return opciones + `<div class="pl-bar-r" style="margin:0 0 8px">${colsBtn}</div>` + (opts.verCols ? columnasHtml(opts, cols, base) : '') + filtro;
    // Modo compacto (enlace para directivos): una barra delgada y las opciones escondidas
    const solo = opts.plegadas === '*';
    const prom = g => { const ac = g.todas || g.acts; return ac.length ? Math.round(ac.reduce((q, a) => q + (a.pctComplete || 0), 0) / ac.length) : 0; };
    // Filtros con el formato de todo el sitio: botón con nombre y valor; su lista se despliega debajo.
    // Columnas y Vista también se despliegan debajo (como pestañas), no hacia el lado.
    const grupoAct = vivas.find(g => g.key === opts.grupo), respAct = personas.find(p => norm(p) === norm(opts.resp));
    ultFiltros = { agr, grupos: vivas.map(g => ({ v: g.key, t: g.name, n: prom(g) + ' %' })), personas };
    const fdd = (k, label, valor, on, tit) => `<button type="button" class="fdd${on ? ' on' : ''}" data-plf="${k}" aria-haspopup="listbox" title="${tit}"><span>${label}</span>${valor ? `<em>${esc(valor)}</em>` : ''}</button>`;
    const abierto = opts.verCols ? 'cols' : opts.verOpciones ? 'vista' : '';
    return `<div class="pl-bar-c pl-bar-fil">
        ${fdd('grupo', agr === 'area' ? 'Área' : 'Etapa', grupoAct ? grupoAct.name : 'Todas', !!grupoAct, `Ver una sola ${agr === 'area' ? 'área' : 'etapa'}`)}
        ${fdd('resp', 'Responsable', respAct || 'Todos', !!respAct, 'Ver solo lo de un responsable')}
          <button type="button" class="fdd fsw${solo ? ' on' : ''}" aria-pressed="${solo}" onclick="planSetOpt('soloEtapas',${!solo})" title="${solo ? 'Volver a ver todas las actividades' : 'Ver solo el resumen de cada etapa (vista macro)'}">${solo ? 'Ver actividades' : 'Solo etapas'}</button>
          <button type="button" class="fdd${abierto === 'cols' ? ' abierta' : ''}" onclick="planSetOpt('verOpciones',false);planSetOpt('verCols',${!opts.verCols})" title="Mostrar u ocultar columnas"><span>Columnas</span></button>
          <button type="button" class="fdd${abierto === 'vista' ? ' abierta' : ''}" onclick="planSetOpt('verCols',false);planSetOpt('verOpciones',${!opts.verOpciones})" title="${opts.segVista ? 'Agrupación, escala y qué mostrar' : 'Gantt o tabla, agrupación, escala y qué mostrar'}">${opts.segVista ? '<span>Opciones</span>' : `<span>Vista</span><em>${full ? 'Tabla' : 'Gantt'}</em>`}</button>
        <div class="pl-bar-r">
          ${opts.barraExtra || ''}
        </div>
        ${abierto ? `<div class="pl-ddp" data-pl-ddp>${abierto === 'cols' ? columnasHtml(opts, cols, base) : `<div class="pl-opts-c">${opciones}</div>`}</div>` : ''}
      </div>`;
  }

  function celdaFecha(a, campo, editable, extra) {
    const v = a[campo] || '';
    const txt = v ? fCorta(v) : '—';
    if (!editable) return `<td class="pl-d${v ? '' : ' vacio'}${extra || ''}">${txt}</td>`;
    return `<td class="pl-d${extra || ''}"><button class="pl-date${v ? '' : ' vacio'}" data-v="${v}" data-campo="${campo}" onclick="Plan.pickDate(this,'${a.id}','${campo}')" title="${v ? 'Cambiar fecha' : 'Poner fecha'}">${v ? txt : '＋'}</button></td>`;
  }
  // «5 – 9 oct» / «28 sep – 2 oct»
  function rangoTxt(i, f) {
    if (!i && !f) return '';
    if (!i || !f || i === f) return fCorta(i || f);
    return i.slice(0, 7) === f.slice(0, 7) ? `${Number(i.slice(8, 10))} – ${fCorta(f)}` : `${fCorta(i)} – ${fCorta(f)}`;
  }
  // Píldora de cronograma como en Monday: se llena con el tiempo transcurrido
  function pildoraRango(i, f, today, est, color, click) {
    if (!i && !f) return '<span class="pl-mut">sin fechas</span>';
    const a = i || f, b = f || i;
    let p = today < a ? 0 : today > b ? 100 : Math.round((dayDiff(a, today) + 1) / (dayDiff(a, b) + 1) * 100);
    const col = est === 'Completada' ? 'var(--good)' : est === 'Atrasada' ? 'var(--crit)' : color;
    if (est === 'Completada') p = 100;
    return `<span class="pl-tlp" style="--c:${col};--p:${p}%"${click || ''} title="${fCorta(a)} → ${fCorta(b)}"><b>${rangoTxt(i, f)}</b></span>`;
  }
  // Batería de estados del grupo
  function bateria(acts, today) {
    const n = { Completada: 0, 'En curso': 0, Atrasada: 0, 'Por iniciar': 0 };
    acts.forEach(a => { n[estado(a, today)]++; });
    const tot = acts.length || 1;
    const tip = Object.entries(n).filter(([, v]) => v).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ');
    return `<span class="pl-bat" title="${tip}">${Object.entries(n).filter(([, v]) => v).map(([k, v]) => `<i class="${k.replace(' ', '-')}" style="width:${v / tot * 100}%"></i>`).join('')}</span>`;
  }
  // Desvío contra la línea base, en días hábiles (+ = va tarde)
  function desvio(a) {
    if (!a.baselineEnd) return null;
    const f = finEf(a); if (!f) return null;
    return difHabiles(a.baselineEnd, f);
  }
  const desvioHtml = d => d == null ? '<span class="pl-mut">—</span>'
    : d === 0 ? '<span class="pl-dv ok">a tiempo</span>'
    : `<span class="pl-dv ${d > 0 ? 'late' : 'ok'}" title="${d > 0 ? 'Días hábiles de atraso' : 'Días hábiles de adelanto'} contra la línea base">${d > 0 ? '+' : '−'}${Math.abs(d)}d</span>`;

  // ---------- Panel de involucrados (para que todos estén enterados) ----------
  function involucradosHtml(model, opts) {
    const today = model.today, en7 = addDays(today, 7);
    const stats = new Map();
    const statDe = nombre => {
      const k = norm(nombre);
      if (!stats.has(k)) stats.set(k, { nombre, total: 0, hechas: 0, tarde: 0, pronto: 0 });
      return stats.get(k);
    };
    (model.activities || []).forEach(a => respDe(a).forEach(r => {
      const p = statDe(r), est = estado(a, today);
      p.total++;
      if (est === 'Completada') p.hechas++;
      else if (est === 'Atrasada') p.tarde++;
      else if (a.deadline && a.deadline <= en7) p.pronto++;
    }));
    const miembros = model.miembros || [];
    const on = n => norm(opts.resp) === norm(n);
    const ini = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const fila = (nombre, sub) => {
      const p = stats.get(norm(nombre)) || { total: 0, hechas: 0, tarde: 0, pronto: 0 };
      return `<button class="pl-per${on(nombre) ? ' on' : ''}" onclick="planSetOpt('resp',${on(nombre) ? "''" : `'${esc(nombre).replace(/'/g, "\\'")}'`})" title="Ver solo lo de ${esc(nombre)}">
        <span class="pl-av" style="background:${colorDe(nombre)}">${esc(ini(nombre))}</span>
        <span class="pl-per-t"><b>${esc(nombre)}</b><span>${sub ? esc(sub) + ', ' : ''}${p.total ? `${p.hechas}/${p.total} listas` : 'sin actividades'}${p.tarde ? `, <em class="late">${p.tarde} atrasada${p.tarde > 1 ? 's' : ''}</em>` : ''}${p.pronto ? `, <em class="soon">${p.pronto} vence${p.pronto > 1 ? 'n' : ''} pronto</em>` : ''}</span></span>
      </button>`;
    };
    let html = '';
    if (miembros.length) {
      // Involucrados agrupados por su área
      const areas = new Map();
      miembros.forEach(m => { const k = m.area || 'Sin área'; if (!areas.has(k)) areas.set(k, []); areas.get(k).push(m); });
      html += [...areas.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([area, ms]) =>
        `<div class="pl-side-a" style="--c:${colorDe(area)}"><i></i>${esc(area)}</div>${ms.map(m => fila(m.nombre, m.rol)).join('')}`).join('');
    }
    // Responsables que no están en la lista de involucrados (p. ej. un área escrita tal cual)
    const esMiembro = n => miembros.some(m => norm(m.nombre) === norm(n));
    const otros = [...stats.values()].filter(p => !esMiembro(p.nombre)).sort((x, y) => y.tarde - x.tarde || y.total - x.total);
    if (otros.length) html += `${miembros.length ? '<div class="pl-side-a"><i></i>Otros responsables</div>' : ''}${otros.map(p => fila(p.nombre)).join('')}`;
    if (!html) return '';
    return `<aside class="pl-side">
      <div class="pl-side-h">Involucrados <span class="pl-mut">${miembros.length || stats.size}</span></div>
      ${html}
    </aside>`;
  }

  // Indicador de notas y tareas de una actividad (abre su panel)
  // Nubecita de comentarios + tareas + acciones de fila (solo en el editor)
  function notasTareasBtn(a) {
    const m = ultimoModelo || {};
    const nC = (m.notas || []).filter(n => n.activityId === a.id).length;
    const ts = (m.tasks || []).filter(t => t.activityId === a.id);
    const nH = ts.filter(t => t.kanbanStatus === 'done').length;
    const cmt = `<button class="pl-cmt${nC ? '' : ' vacio'}" data-cmt="${a.id}" title="${nC ? `${nC} comentario${nC === 1 ? '' : 's'}` : 'Comentar esta actividad'}">${nube(nC)}</button>`;
    const tar = ts.length ? `<button class="pl-nb" onclick="planOnDetalle('${a.id}')" title="Tareas de esta actividad">☑ ${nH}/${ts.length}</button>` : '';
    return cmt + tar + accionesFila(a);
  }
  // Dibujo de la nubecita: llena con el número de comentarios, o solo el contorno si no hay
  const NUBE = 'M7.5 17h12a5 5 0 0 0 .9-9.92A7 7 0 0 0 7.2 6.6 5.2 5.2 0 0 0 7.5 17z';
  const nube = n => `<svg viewBox="0 0 26 18" aria-hidden="true"><path d="${NUBE}"/></svg>${n ? `<b>${n > 99 ? '99+' : n}</b>` : ''}`;
  // ＋ insertar fila debajo, eliminar (al pasar el mouse por la fila)
  function accionesFila(a) {
    return has('planOnRow') ? `<span class="pl-ra"><button onclick="planOnRow('insertar-debajo','${a.id}')" title="Insertar una fila debajo (Ctrl+Enter)">＋</button><button onclick="planOnRow('eliminar','${a.id}')" title="Eliminar esta fila">×</button></span>` : '';
  }
  // Día (en Bogotá) de un comentario
  const diaDe = iso => { const d = iso ? new Date(iso) : new Date(); try { return (isNaN(d) ? new Date() : d).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }); } catch (e) { return String(iso || '').slice(0, 10); } };

  // Duración editable: fin = inicio + N días hábiles (sin inicio, arranca el próximo día hábil)
  let ultimoModelo = null;
  let ultimasClaves = [];
  // Duración: se guarda aunque no haya fechas. Con inicio, el fin sale solo;
  // sin inicio, se programa al terminar sus precedentes (si los tiene).
  function cambiarDuracion(id, valor) {
    const n = Math.round(Number(valor));
    if (!ultimoModelo) return;
    if (String(valor).trim() !== '' && !(n >= 1 && n <= 999)) return;
    window.planOnPatch(id, { duracion: String(valor).trim() === '' ? null : n });
  }

  // ---------- Ancho de cada columna (lo elige cada persona; se guarda en el navegador) ----------
  const CW_KEY = 'planColWV1';
  let anchosCol = {};
  try { anchosCol = JSON.parse(localStorage.getItem(CW_KEY) || '{}') || {}; } catch (e) { anchosCol = {}; }
  const guardarAnchos = () => { try { localStorage.setItem(CW_KEY, JSON.stringify(anchosCol)); } catch (e) {} };
  const selCol = (n, suf) => [`.pl thead th:nth-child(${n})`, `.pl tr.pl-act>td:nth-child(${n})`, `.pl tr.pl-area:not(.off)>td:nth-child(${n})`].map(x => x + (suf || '')).join(',');
  const anchoCss = (n, w) => `${selCol(n)}{width:${w}px;min-width:${w}px;max-width:${w}px;overflow:hidden;text-overflow:ellipsis}` +
    `${selCol(n, ' .pl-tlp')},${selCol(n, ' .pl-est')},${selCol(n, ' .pl-bat')},${selCol(n, ' .pl-tx')}{min-width:0!important;max-width:100%}`;
  // Repinta la hoja (la página decide cómo) y redibuja las flechas
  const rehacer = () => { if (has('planOnAncho')) window.planOnAncho(true); dibujarLineas(); };
  document.addEventListener('mousedown', ev => {
    const h = ev.target.closest && ev.target.closest('.pl-cw');
    if (!h || ev.button !== 0) return;
    ev.preventDefault(); ev.stopPropagation();
    const th = h.parentElement, n = [...th.parentElement.children].indexOf(th) + 1, k = h.dataset.col;
    const zf = zoomDe(th), x0 = ev.clientX, w0 = th.getBoundingClientRect().width / zf; // con zoom, los px del mouse se pasan a px de la tabla
    let live = document.getElementById('pl-colw-live');
    if (!live) { live = document.createElement('style'); live.id = 'pl-colw-live'; document.head.appendChild(live); }
    document.body.classList.add('pl-resizing');
    let w = Math.round(w0), movio = false;
    const mover = e => {
      if (Math.abs(e.clientX - x0) > 2) movio = true;
      if (!movio) return;
      w = Math.max(30, Math.min(700, Math.round(w0 + (e.clientX - x0) / zf)));
      live.textContent = anchoCss(n, w);
    };
    const soltar = () => {
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      document.body.classList.remove('pl-resizing');
      if (!movio) return;
      anchosCol[k] = w; guardarAnchos();
      rehacer(); live.textContent = '';
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
  });
  document.addEventListener('dblclick', ev => {
    const h = ev.target.closest && ev.target.closest('.pl-cw');
    if (!h) return;
    delete anchosCol[h.dataset.col]; guardarAnchos(); rehacer();
  });

  // ---------- Ancho de la columna «Actividad» (lo elige cada persona) ----------
  const NM_DEF = 300, NM_MIN = 160, NM_MAX = 900, NM_KEY = 'planNmW';
  let anchoNm = null;
  try { const g = Number(localStorage.getItem(NM_KEY)); if (g >= NM_MIN && g <= NM_MAX) anchoNm = g; } catch (e) {}
  function fijarAnchoNm(w, guardarlo) {
    anchoNm = w == null ? null : Math.round(Math.min(NM_MAX, Math.max(NM_MIN, w)));
    const html = document.documentElement;
    if (anchoNm == null) { html.classList.remove('pl-nmv'); html.style.removeProperty('--pl-nm'); }
    else { html.classList.add('pl-nmv'); html.style.setProperty('--pl-nm', anchoNm + 'px'); }
    if (guardarlo) try { anchoNm == null ? localStorage.removeItem(NM_KEY) : localStorage.setItem(NM_KEY, String(anchoNm)); } catch (e) {}
  }
  if (anchoNm != null) fijarAnchoNm(anchoNm, false);
  const alTerminarAncho = () => { dibujarLineas(); if (has('planOnAncho')) window.planOnAncho(); };
  document.addEventListener('mousedown', ev => {
    const h = ev.target.closest && ev.target.closest('.pl-resz');
    if (!h) return;
    ev.preventDefault();
    const th = h.parentElement, zf = zoomDe(th), x0 = ev.clientX, w0 = th.getBoundingClientRect().width / zf;
    document.body.classList.add('pl-resizing');
    let movio = false;
    const mover = e => { if (Math.abs(e.clientX - x0) > 2) movio = true; if (movio) fijarAnchoNm(w0 + (e.clientX - x0) / zf, false); };
    const soltar = () => {
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      document.body.classList.remove('pl-resizing');
      // Un clic sin arrastrar no redibuja (así el doble clic sí llega)
      if (movio) { fijarAnchoNm(anchoNm, true); alTerminarAncho(); }
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
  });
  document.addEventListener('dblclick', ev => {
    const h = ev.target.closest && ev.target.closest('.pl-resz');
    if (!h) return;
    const tabla = h.closest('table');
    if (anchoNm != null && anchoNm > NM_DEF) { fijarAnchoNm(null, true); alTerminarAncho(); return; } // segundo doble clic: vuelve al normal
    // Mide el nombre más largo (sin recortar) y ajusta la columna a él
    const med = document.createElement('span');
    med.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:650 12px Montserrat,sans-serif';
    document.body.appendChild(med);
    let max = 0;
    tabla.querySelectorAll('td.pl-c-nm').forEach(td => {
      const el = td.querySelector('.pl-in.nm,.pl-tx.nm,.pl-an'); if (!el) return;
      med.textContent = el.value || el.textContent || '';
      max = Math.max(max, med.getBoundingClientRect().width + (td.querySelector('.pl-an') ? 60 : 0));
    });
    med.remove();
    fijarAnchoNm(Math.min(600, max + 56), true); alTerminarAncho(); // más ancho: arrastrando
  });
  // Toque en celular: también se puede arrastrar
  document.addEventListener('touchstart', ev => {
    const h = ev.target.closest && ev.target.closest('.pl-resz');
    if (!h) return;
    const th = h.parentElement, zf = zoomDe(th), x0 = ev.touches[0].clientX, w0 = th.getBoundingClientRect().width / zf;
    const mover = e => { e.preventDefault(); fijarAnchoNm(w0 + (e.touches[0].clientX - x0) / zf, false); };
    const soltar = () => { h.removeEventListener('touchmove', mover); h.removeEventListener('touchend', soltar); fijarAnchoNm(anchoNm, true); alTerminarAncho(); };
    h.addEventListener('touchmove', mover, { passive: false }); h.addEventListener('touchend', soltar);
  }, { passive: true });

  // ============================================================
  // EDICIÓN TIPO EXCEL (editor: vista Gantt y vista Tabla)
  //   ↑ ↓ / Enter / Shift+Enter: moverse entre filas, Esc: deshacer la celda
  //   Alt+↑ / Alt+↓: mover la fila, Ctrl+Enter: insertar fila debajo
  //   Clic derecho: insertar, duplicar, mover, eliminar, ⠿: arrastrar la fila
  //   Pegar varias líneas: llena hacia abajo (o crea filas en «＋ Actividad»)
  // Las páginas responden con window.planOnRow(accion, id, extra) y window.planOnPegarFilas(secId, filas).
  // ============================================================
  const GRID = '.pl, .ptable';
  const partir = key => { const i = key.indexOf(':'); return [key.slice(0, i), key.slice(i + 1)]; };
  function filasDe(grid) { return [...grid.querySelectorAll('tr[data-row]')]; }
  function celdaVecina(el, paso) {
    const grid = el.closest(GRID); if (!grid) return null;
    const [id, campo] = partir(el.dataset.cell);
    const filas = filasDe(grid);
    let i = filas.findIndex(f => f.dataset.row === id);
    for (i += paso; i >= 0 && i < filas.length; i += paso) {
      const c = filas[i].querySelector(`[data-cell="${filas[i].dataset.row}:${campo}"]`);
      if (c) return c.dataset.cell;
    }
    return null;
  }
  function enfocar(key, seleccionar) {
    const el = key && document.querySelector(`[data-cell="${key}"]`);
    if (!el) return;
    el.focus();
    if (seleccionar && el.select && el.type !== 'date') try { el.select(); } catch (e) {}
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  // Guarda lo escrito en la celda antes de moverse (la hoja se repinta al guardar)
  function confirmar(el) {
    if (el.tagName !== 'SELECT' && el.value !== el.dataset.orig) {
      el.dataset.orig = el.value;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  document.addEventListener('focusin', ev => {
    const el = ev.target;
    if (el && el.dataset && el.dataset.cell && el.closest(GRID)) el.dataset.orig = el.value;
  });
  document.addEventListener('keydown', ev => {
    const el = ev.target;
    if (!el || !el.dataset || !el.dataset.cell || !el.closest(GRID)) return;
    const [id] = partir(el.dataset.cell);
    const k = ev.key;
    if (ev.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) {
      if (!has('planOnRow') || !el.closest('tr[data-row]')) return;
      ev.preventDefault();
      const key = el.dataset.cell;
      confirmar(el);
      window.planOnRow(k === 'ArrowUp' ? 'subir' : 'bajar', id);
      setTimeout(() => enfocar(key, false), 0);
      return;
    }
    if (k === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      if (!has('planOnRow')) return;
      ev.preventDefault(); confirmar(el);
      window.planOnRow('insertar-debajo', id);
      return;
    }
    if (k === 'Escape') {
      if (el.dataset.orig != null && el.tagName !== 'SELECT') el.value = el.dataset.orig;
      el.blur(); ev.stopPropagation();
      return;
    }
    const vertical = k === 'Enter' || ((k === 'ArrowUp' || k === 'ArrowDown') && el.tagName !== 'SELECT' && el.type !== 'date');
    if (!vertical) return;
    ev.preventDefault();
    const paso = k === 'ArrowUp' || (k === 'Enter' && ev.shiftKey) ? -1 : 1;
    const destino = celdaVecina(el, paso);
    confirmar(el);
    if (destino) enfocar(destino, true);
    else if (k === 'Enter') el.blur();
  });
  // Pegar desde Excel
  const lineas = txt => txt.replace(/\r/g, '').split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim() !== '');
  document.addEventListener('paste', ev => {
    const el = ev.target;
    if (!el || el.tagName !== 'INPUT') return;
    const txt = (ev.clipboardData || window.clipboardData).getData('text') || '';
    const ls = lineas(txt);
    // En «＋ Actividad…»: cada línea es una actividad nueva (Nombre, Responsable, Días)
    if (el.dataset.secAdd !== undefined && has('planOnPegarFilas') && (ls.length > 1 || txt.includes('\t'))) {
      ev.preventDefault();
      window.planOnPegarFilas(el.dataset.secAdd || null, ls.map(l => l.split('\t').map(x => x.trim())));
      return;
    }
    // Un bloque con columnas (de Excel o de aquí): se pega desde esta celda hacia la derecha y abajo
    if (el.dataset.cell && el.closest(GRID) && txt.includes('\t') && el.closest('td')) {
      ev.preventDefault();
      const tip = bloque && bloque.tsv.replace(/\s+$/, '') === txt.replace(/\r/g, '').replace(/\s+$/, '') ? bloque.tipados : null;
      pegarMatriz(matrizDe(txt), el.closest('td'), tip);
      return;
    }
    // En una celda: varias líneas llenan hacia abajo, como en Excel
    if (!el.dataset.cell || !el.closest(GRID) || ls.length < 2) return;
    ev.preventDefault();
    const claves = [el.dataset.cell];
    let k = el.dataset.cell;
    for (let i = 1; i < ls.length; i++) { k = celdaVecina(document.querySelector(`[data-cell="${k}"]`), 1); if (!k) break; claves.push(k); }
    claves.forEach((c, i) => {
      const x = document.querySelector(`[data-cell="${c}"]`);
      if (!x) return;
      x.value = ls[i].split('\t')[0].trim();
      x.dataset.orig = x.value;
      x.dispatchEvent(new Event('change', { bubbles: true }));
    });
    if (claves.length < ls.length) aviso(`Se pegaron ${claves.length} de ${ls.length} líneas: no hay más filas debajo`);
  });
  function aviso(t) { if (has('toast')) window.toast(t, false); }

  // Arrastrar una fila por su asa ⠿ (a otra fila o al título de una etapa)
  document.addEventListener('mousedown', ev => {
    const h = ev.target.closest && ev.target.closest('.pl-drag');
    if (!h || ev.button !== 0 || !has('planOnRow')) return;
    const fila = h.closest('tr[data-row]'), grid = h.closest(GRID);
    if (!fila || !grid) return;
    ev.preventDefault();
    const id = fila.dataset.row;
    let marca = null, destino = null;
    fila.classList.add('pl-moviendo');
    document.body.classList.add('pl-arrastrando');
    const limpiar = () => { if (marca) marca.classList.remove('pl-drop-antes', 'pl-drop-despues', 'pl-drop-dentro'); marca = null; };
    const mover = e => {
      limpiar(); destino = null;
      const bajo = document.elementFromPoint(e.clientX, e.clientY);
      const tr = bajo && bajo.closest && bajo.closest('tr[data-row], tr[data-sec]');
      if (!tr || !grid.contains(tr) || tr === fila) return;
      const r = tr.getBoundingClientRect();
      if (tr.dataset.sec) { marca = tr; tr.classList.add('pl-drop-dentro'); destino = { sec: tr.dataset.sec }; return; }
      const despues = e.clientY > r.top + r.height / 2;
      marca = tr; tr.classList.add(despues ? 'pl-drop-despues' : 'pl-drop-antes');
      destino = { destino: tr.dataset.row, despues };
    };
    const soltar = () => {
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      limpiar(); fila.classList.remove('pl-moviendo'); document.body.classList.remove('pl-arrastrando');
      if (destino) window.planOnRow('mover', id, destino);
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
  });

  // Arrastrar una etapa por su asa ⠿ sobre el título de otra etapa:
  //   borde de arriba → queda ANTES, borde de abajo → queda DESPUÉS (reordenar)
  //   centro de una etapa principal → queda DENTRO, como su subetapa
  // Una etiqueta junto al cursor dice qué va a pasar al soltar.
  document.addEventListener('mousedown', ev => {
    const h = ev.target.closest && ev.target.closest('.pl-sdrag');
    if (!h || ev.button !== 0 || !has('planOnSection')) return;
    const fila = h.closest('tr[data-sec]'), grid = h.closest(GRID);
    if (!fila || !grid) return;
    ev.preventDefault();
    const id = fila.dataset.sec, conHijos = fila.dataset.hijos === '1', padreSrc = fila.dataset.padre || '';
    const nombreDe = tr => { const n = tr.querySelector('.pl-an'); return n ? n.textContent.trim() : 'la etapa'; };
    let marca = null, destino = null;
    fila.classList.add('pl-moviendo'); document.body.classList.add('pl-arrastrando');
    const hint = document.createElement('div'); hint.className = 'pl-dhint'; document.body.appendChild(hint);
    const limpiar = () => { if (marca) marca.classList.remove('pl-drop-antes', 'pl-drop-despues', 'pl-drop-dentro'); marca = null; };
    const mover = e => {
      limpiar(); destino = null; hint.classList.remove('on');
      const bajo = document.elementFromPoint(e.clientX, e.clientY);
      const tr = bajo && bajo.closest && bajo.closest('tr[data-sec]');
      if (!tr || !grid.contains(tr) || tr === fila) return;
      const dst = tr.dataset.sec, nivel = tr.dataset.nivel;
      if (tr.dataset.padre === id) return;                 // sus propios subetapas
      if (nivel === '1' && conHijos) return;               // con subetapas no baja de nivel
      const r = tr.getBoundingClientRect(), fr = (e.clientY - r.top) / r.height;
      const puedeDentro = nivel === '0' && !conHijos && padreSrc !== dst;
      const zona = puedeDentro ? (fr < .3 ? 'antes' : fr > .7 ? 'despues' : 'dentro') : (fr < .5 ? 'antes' : 'despues');
      marca = tr; tr.classList.add('pl-drop-' + zona);
      destino = { zona, sec: dst };
      const nm = nombreDe(tr);
      hint.textContent = zona === 'dentro' ? `Meter dentro de «${nm}» (subetapa)` : zona === 'antes' ? `Mover antes de «${nm}»` : `Mover después de «${nm}»${nivel === '0' ? ' y todo su contenido' : ''}`;
      hint.style.left = (e.clientX + 14) + 'px'; hint.style.top = (e.clientY + 12) + 'px';
      hint.classList.add('on');
    };
    const soltar = () => {
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      limpiar(); hint.remove(); fila.classList.remove('pl-moviendo'); document.body.classList.remove('pl-arrastrando');
      if (!destino) return;
      if (destino.zona === 'dentro') window.planOnSection('anidar', id, destino.sec);
      else window.planOnSection('mover', id, { destino: destino.sec, despues: destino.zona === 'despues' });
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
  });

  // Clic derecho sobre una fila: menú de acciones
  let menu = null;
  const cerrarMenu = () => { if (menu) { menu.remove(); menu = null; } };
  document.addEventListener('contextmenu', ev => {
    const fila = ev.target.closest && ev.target.closest('tr[data-row]');
    if (!fila || !fila.closest(GRID) || !has('planOnRow')) return;
    ev.preventDefault(); cerrarMenu();
    const id = fila.dataset.row;
    const it = (acc, txt, atajo, cls) => `<button data-acc="${acc}" class="${cls || ''}"><span>${txt}</span>${atajo ? `<kbd>${atajo}</kbd>` : ''}</button>`;
    menu = document.createElement('div');
    menu.className = 'pl-menu';
    menu.innerHTML = it('insertar-arriba', '↥ Insertar fila arriba') + it('insertar-debajo', '↧ Insertar fila debajo', 'Ctrl+Enter') + it('duplicar', '⧉ Duplicar fila') +
      '<hr>' + it('subir', '▲ Subir', 'Alt+↑') + it('bajar', '▼ Bajar', 'Alt+↓') +
      '<hr>' + it('detalle', '☰ Notas y tareas') + it('eliminar', 'Eliminar fila', '', 'peligro');
    document.body.appendChild(menu);
    ubicar(menu, punto(ev.clientX, ev.clientY), 0);
    menu.addEventListener('click', e => {
      const b = e.target.closest('button[data-acc]'); if (!b) return;
      cerrarMenu(); window.planOnRow(b.dataset.acc, id);
    });
  });
  document.addEventListener('click', e => { if (menu && !menu.contains(e.target)) cerrarMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarMenu(); });
  window.addEventListener('blur', cerrarMenu);

  // ============================================================
  // COMENTARIOS: nubecita en la fila y en el cronograma
  //   Pasar el mouse: historial, Clic: lo deja abierto para comentar
  //   Cada comentario se puede convertir en tarea de la actividad.
  // La página responde con window.planOnComentario(accion, actividadId, datos) → Promise
  // ============================================================
  let pop = null, popId = null, popFijo = false, popT = null;
  const hoyBog = () => diaDe(new Date().toISOString());
  const fechaCmt = iso => {
    const d = new Date(iso); if (isNaN(d)) return 'recién';
    const f = d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' });
    const h = d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
    return /^12:00/.test(h) ? f : `${f}, ${h}`; // los de fecha elegida no llevan hora
  };
  function esTarea(n, tareas) {
    const t0 = norm(n.texto).slice(0, 60);
    return tareas.some(t => norm(t.title || '').slice(0, 60) === t0);
  }
  function pintarPop() {
    if (!pop || !popId) return;
    const m = ultimoModelo || {};
    const a = (m.activities || []).find(x => x.id === popId);
    if (!a) { cerrarPop(); return; }
    // Trazabilidad: en orden cronológico, el más reciente abajo (junto a la caja para escribir)
    const cs = (m.notas || []).filter(n => n.activityId === popId).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
    const lista0 = pop.querySelector('.pl-pop-l');
    const alFondo = !lista0 || lista0.dataset.n !== String(cs.length) || lista0.scrollTop + lista0.clientHeight >= lista0.scrollHeight - 8;
    const ts = (m.tasks || []).filter(t => t.activityId === popId);
    const borrador = pop.querySelector('textarea') ? pop.querySelector('textarea').value : '';
    pop.innerHTML = `<div class="pl-pop-h"><div><span class="pl-pop-cod">${a._cod || ''}</span>${esc(a.name)}</div><button data-acc="cerrar" title="Cerrar">×</button></div>
      ${cs.length ? `<div class="pl-pop-n">💬 ${cs.length} comentario${cs.length === 1 ? '' : 's'}, del más antiguo al más reciente</div>` : ''}
      <div class="pl-pop-l${cs.length ? ' linea' : ''}" data-n="${cs.length}">${cs.length ? cs.map((n, k) => `<div class="pl-pc${k === cs.length - 1 ? ' ult' : ''}">
          <div class="pl-pc-f"><span>${fechaCmt(n.createdAt)}</span><span class="pl-pc-a">${esTarea(n, ts) ? '<em>✓ ya es tarea</em>' : `<button data-acc="tarea" data-n="${n.id}" title="Crear una tarea de esta actividad con este texto">→ Tarea</button>`}<button data-acc="borrar" data-n="${n.id}" title="Borrar comentario">×</button></span></div>
          <div class="pl-pc-t">${esc(n.texto).replace(/\n/g, '<br>')}</div></div>`).join('')
        : '<div class="pl-pop-v">Sin comentarios todavía. Escribe el primero 👇</div>'}</div>
      <div class="pl-pop-add">
        <textarea rows="2" placeholder="Escribe un comentario… (Enter guarda, Shift+Enter: otra línea)">${esc(borrador)}</textarea>
        <div class="pl-pop-r"><input type="date" value="${hoyBog()}" title="Fecha del comentario (por defecto hoy)"><button data-acc="agregar" class="ok">Comentar</button></div>
      </div>
      <div class="pl-pop-f"><span>${ts.length ? `☑ ${ts.filter(t => t.kanbanStatus === 'done').length}/${ts.length} tareas` : ''}</span>${has('planOnDetalle') ? '<button data-acc="detalle">Abrir bitácora y tareas →</button>' : ''}</div>`;
    const lista = pop.querySelector('.pl-pop-l');
    if (lista && alFondo) lista.scrollTop = lista.scrollHeight;
  }
  function abrirPop(id, ancla, fijo) {
    clearTimeout(popT);
    if (!pop) {
      pop = document.createElement('div'); pop.className = 'pl-pop';
      document.body.appendChild(pop);
      pop.addEventListener('mouseenter', () => clearTimeout(popT));
      pop.addEventListener('mouseleave', () => { if (!popFijo) popT = setTimeout(cerrarPop, 250); });
      pop.addEventListener('focusin', () => { popFijo = true; pop.classList.add('fijo'); });
      pop.addEventListener('click', ev => {
        const b = ev.target.closest('button[data-acc]'); if (!b) return;
        const acc = b.dataset.acc;
        if (acc === 'cerrar') return cerrarPop();
        if (acc === 'detalle') { const i = popId; cerrarPop(); return window.planOnDetalle && window.planOnDetalle(i); }
        if (acc === 'agregar') return enviarCmt();
        accionCmt(acc, { noteId: b.dataset.n }, b);
      });
      pop.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' && !ev.shiftKey && ev.target.tagName === 'TEXTAREA') { ev.preventDefault(); enviarCmt(); }
        if (ev.key === 'Escape') cerrarPop();
      });
    }
    if (popId !== id) { pop.innerHTML = ''; }
    popId = id; popFijo = !!fijo;
    pop.classList.toggle('fijo', popFijo);
    pintarPop();
    pop.style.visibility = 'hidden'; pop.classList.add('on');
    ubicar(pop, ancla.getBoundingClientRect()); pop.style.visibility = '';
    if (fijo) setTimeout(() => { const t = pop.querySelector('textarea'); if (t) t.focus(); }, 30);
  }
  function cerrarPop() { clearTimeout(popT); if (pop) { pop.classList.remove('on', 'fijo'); pop.innerHTML = ''; } popId = null; popFijo = false; }
  async function accionCmt(acc, datos, boton) {
    if (!has('planOnComentario') || !popId) return;
    if (boton) boton.disabled = true;
    try { await window.planOnComentario(acc, popId, datos); } catch (e) {}
    pintarPop();
  }
  function enviarCmt() {
    const t = pop && pop.querySelector('textarea'), f = pop && pop.querySelector('input[type=date]');
    const texto = t ? t.value.trim() : '';
    if (!texto) { if (t) t.focus(); return; }
    t.value = '';
    accionCmt('agregar', { texto, fecha: f && f.value || null }).then(() => { const n = pop && pop.querySelector('textarea'); if (n) n.focus(); });
  }
  document.addEventListener('mouseover', ev => {
    const b = ev.target.closest && ev.target.closest('[data-cmt]');
    if (!b || popFijo) return;
    clearTimeout(popT);
    popT = setTimeout(() => abrirPop(b.dataset.cmt, b, false), 280);
  });
  document.addEventListener('mouseout', ev => {
    const b = ev.target.closest && ev.target.closest('[data-cmt]');
    if (!b || popFijo) return;
    if (pop && pop.contains(ev.relatedTarget)) return;
    clearTimeout(popT);
    popT = setTimeout(() => { if (!popFijo) cerrarPop(); }, 250);
  });
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('[data-cmt]');
    if (b) { ev.preventDefault(); abrirPop(b.dataset.cmt, b, true); return; }
    if (pop && popId && !ev.composedPath().includes(pop) && !(ev.target.closest && ev.target.closest('.pl-menu'))) cerrarPop();
  });

  // ============================================================
  // VISTA DEPENDENCIAS: al pasar el mouse por el NOMBRE o la BARRA de una
  // actividad se resalta su cadena de precedentes y sale una ficha pequeña.
  // ============================================================
  let reqT = null, reqCard = null, reqId = null;
  function cadenaDe(id) {
    const acts = (ultimoModelo && ultimoModelo.activities) || [], byId = new Map(acts.map(a => [a.id, a]));
    const vistos = new Set(), out = [];
    const ir = (aid, nivel) => (byId.get(aid) ? byId.get(aid).dependsOnIds || [] : []).forEach(pid => {
      if (vistos.has(pid) || !byId.has(pid)) return;
      vistos.add(pid); out.push({ act: byId.get(pid), nivel }); ir(pid, nivel + 1);
    });
    ir(id, 0);
    return out;
  }
  function ocultarCadena() {
    clearTimeout(reqT); reqId = null;
    if (reqCard) reqCard.classList.remove('on');
    document.querySelectorAll('table.pl-foco').forEach(t => t.classList.remove('pl-foco'));
    document.querySelectorAll('tr.pl-up,tr.pl-self').forEach(t => t.classList.remove('pl-up', 'pl-self'));
    document.querySelectorAll('svg.pl-links path.up').forEach(p => p.classList.remove('up'));
  }
  function mostrarCadena(id, ancla) {
    ocultarCadena(); reqId = id;
    const tabla = ancla.closest('table'), canvas = tabla.parentElement;
    const a = ((ultimoModelo && ultimoModelo.activities) || []).find(x => x.id === id); if (!a) return;
    const cadena = cadenaDe(id), ids = new Set(cadena.map(x => x.act.id));
    tabla.classList.add('pl-foco');
    tabla.querySelectorAll('tr.pl-act[data-a]').forEach(tr => { if (tr.dataset.a === id) tr.classList.add('pl-self'); else if (ids.has(tr.dataset.a)) tr.classList.add('pl-up'); });
    canvas.querySelectorAll('svg.pl-links path[data-de]').forEach(pth => { if (ids.has(pth.dataset.de) && (ids.has(pth.dataset.a) || pth.dataset.a === id)) pth.classList.add('up'); });
    if (!cadena.length) return; // sin precedentes: solo se resalta la fila
    const today = ultimoModelo.today;
    if (!reqCard) { reqCard = document.createElement('div'); reqCard.className = 'pl-reqcard'; document.body.appendChild(reqCard); }
    const listas = cadena.filter(x => estado(x.act, today) === 'Completada').length;
    reqCard.innerHTML = `<div class="pl-rq-h"><b>${a._cod || ''}</b> ${esc(a.name)}, necesita antes:</div>
      <div class="pl-rq-l">${cadena.map(({ act, nivel }) => { const e = estado(act, today); return `<div class="pl-rq-r ${e.replace(' ', '-')}" style="padding-left:${10 + nivel * 12}px"><i></i><b>${act._cod || ''}</b><span>${esc(act.name)}</span><em>${act.deadline ? fCorta(act.deadline) : ''}</em></div>`; }).join('')}</div>
      <div class="pl-rq-f">${listas} de ${cadena.length} listas</div>`;
    reqCard.classList.add('on');
    ubicar(reqCard, ancla.getBoundingClientRect());
  }
  // Sobre el número (ID) de la actividad: se resalta su cadena de precedentes.
  // No va en el nombre ni en el cronograma para no estorbar al editar o al crear flechas.
  const SEL_CADENA = 'table.pl tr.pl-act td.pl-c-id';
  document.addEventListener('mouseover', ev => {
    const t = ev.target.closest && ev.target.closest(SEL_CADENA);
    if (!t) return;
    const tr = t.closest('tr.pl-act'), id = tr && tr.dataset.a;
    if (!id || id === reqId) { clearTimeout(reqT); return; }
    const act = ((ultimoModelo && ultimoModelo.activities) || []).find(x => x.id === id);
    if (!act || !(act.dependsOnIds || []).length || flPop) return; // sin precedentes no hay cadena que mostrar
    clearTimeout(reqT);
    reqT = setTimeout(() => mostrarCadena(id, t), 280);
  });
  document.addEventListener('mouseout', ev => {
    const t = ev.target.closest && ev.target.closest(SEL_CADENA);
    if (!t) return;
    const hacia = ev.relatedTarget && ev.relatedTarget.closest && ev.relatedTarget.closest(SEL_CADENA);
    if (hacia && hacia.closest('tr.pl-act') === t.closest('tr.pl-act')) return;
    clearTimeout(reqT); reqT = setTimeout(ocultarCadena, 200);
  });
  document.addEventListener('scroll', () => { if (reqId) ocultarCadena(); }, true);

  // ---------- Flechas editables en el plan de trabajo ----------
  //  , Arrastrar el punto del final de una barra hasta otra actividad: crea la precedencia
  //  , Clic en una flecha: ficha para cambiar el tipo y el desfase, o quitarla
  document.addEventListener('mousedown', ev => {
    const h = ev.target.closest && ev.target.closest('.pl-lk[data-src]');
    if (!h || ev.button !== 0 || !has('planOnPatch')) return;
    ev.preventDefault(); ev.stopPropagation(); ocultarCadena();
    const src = h.dataset.src, r0 = h.getBoundingClientRect(), x0 = r0.left + r0.width / 2, y0 = r0.top + r0.height / 2;
    const linea = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    linea.setAttribute('class', 'pl-lk-tmp');
    linea.innerHTML = '<line /><circle r="5" />';
    document.body.appendChild(linea);
    const ln = linea.querySelector('line'), ci = linea.querySelector('circle');
    let marca = null, destino = null;
    document.body.classList.add('pl-conectando');
    const limpiar = () => { if (marca) marca.classList.remove('pl-lk-dest'); marca = null; };
    const mover = e => {
      ln.setAttribute('x1', x0); ln.setAttribute('y1', y0); ln.setAttribute('x2', e.clientX); ln.setAttribute('y2', e.clientY);
      ci.setAttribute('cx', e.clientX); ci.setAttribute('cy', e.clientY);
      limpiar(); destino = null;
      const bajo = document.elementFromPoint(e.clientX, e.clientY);
      const tr = bajo && bajo.closest && bajo.closest('tr.pl-act[data-a]');
      if (tr && tr.dataset.a !== src) { marca = tr; tr.classList.add('pl-lk-dest'); destino = tr.dataset.a; }
    };
    const soltar = () => {
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      limpiar(); linea.remove(); document.body.classList.remove('pl-conectando');
      if (!destino) return;
      const acts = (ultimoModelo && ultimoModelo.activities) || [];
      const b = acts.find(x => x.id === destino), a = acts.find(x => x.id === src);
      if (!b || !a) return;
      if ((b.dependsOnIds || []).includes(src)) { aviso(`«${b._cod || b.name}» ya depende de «${a._cod || a.name}»`); return; }
      // ¿crearía un ciclo? (si «a» ya depende, directa o indirectamente, de «b»)
      const byId = new Map(acts.map(x => [x.id, x])), vistos = new Set(), pila = [src];
      while (pila.length) { const id = pila.pop(); if (id === destino) { aviso('Esa precedencia crearía un ciclo'); return; } if (vistos.has(id)) continue; vistos.add(id); ((byId.get(id) || {}).dependsOnIds || []).forEach(p => pila.push(p)); }
      window.planOnPatch(destino, { dependsOnIds: [...(b.dependsOnIds || []), src] });
      if (has('toast')) window.toast(`✓ ${b._cod || ''} ahora depende de ${a._cod || ''}`);
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
    mover(ev);
  });
  let flPop = null, flCtx = null;
  function cerrarFlecha(guardar) {
    if (!flPop) return;
    const ctx = flCtx; flPop.remove(); flPop = null; flCtx = null;
    document.querySelectorAll('svg.pl-links path.sel').forEach(p => p.classList.remove('sel'));
    if (!guardar || !ctx || !has('planOnPatch')) return;
    const b = ctx.b, ids = [...(b.dependsOnIds || [])];
    const tipos = tiposLimpios(Object.assign({}, b.depTipos || {}, { [ctx.a.id]: ctx.x }), ids);
    if (JSON.stringify(tipos) === JSON.stringify(tiposLimpios(b.depTipos || {}, ids))) return;
    window.planOnPatch(b.id, { dependsOnIds: ids, depTipos: tipos });
  }
  function abrirFlecha(pth, ev) {
    const acts = (ultimoModelo && ultimoModelo.activities) || [];
    const b = acts.find(x => x.id === pth.dataset.a), a = acts.find(x => x.id === pth.dataset.de);
    if (!a || !b) return;
    cerrarFlecha(true); ocultarCadena();
    const x = tipoDep(b, a.id), cod = a._cod || a.name;
    flCtx = { a, b, x };
    document.querySelectorAll(`svg.pl-links path[data-de="${a.id}"][data-a="${b.id}"]:not(.hit)`).forEach(p => p.classList.add('sel'));
    flPop = document.createElement('div'); flPop.className = 'pl-selpop pl-flpop';
    flPop.innerHTML = `<div class="pl-sel-h" title="${esc(`${a._cod || ''} ${a.name} → ${b._cod || ''} ${b.name}`)}">Flecha, <span><b>${esc(a._cod || '')}</b> ${esc(a.name)} <i>→</i> <b>${esc(b._cod || '')}</b> ${esc(b.name)}</span></div>
      <div class="pl-rel" data-id="${esc(a.id)}" data-cod="${esc(cod)}"><b title="${esc(a.name)}">${esc(a._cod || '')}</b>
        <select class="pl-rlt" title="Tipo de precedencia">${TIPOS_DEP.map(t => `<option value="${t}"${x.t === t ? ' selected' : ''}>${t}, ${NOMBRE_TIPO[t]}</option>`).join('')}</select>
        <span class="pl-rel-d"><select class="pl-rls" title="¿Después o antes?"><option value="1"${x.d >= 0 ? ' selected' : ''}>+ después</option><option value="-1"${x.d < 0 ? ' selected' : ''}>− antes</option></select>
        <input type="number" min="0" max="730" value="${Math.abs(x.d) || ''}" placeholder="0" title="Cuántos días de desfase">
        <select class="pl-rlu" title="Días hábiles (sin fines de semana ni festivos) o corridos (calendario)"><option value="h"${x.u !== 'c' ? ' selected' : ''}>días hábiles</option><option value="c"${x.u === 'c' ? ' selected' : ''}>días corridos</option></select></span>
        <em class="pl-rel-x">${esc(textoDep(x.t, x.d, x.u, cod))}</em></div>
      <div class="pl-sel-f"><button class="pl-fl-quitar" data-quitar-fl="1" title="Borrar esta precedencia">Quitar flecha</button><button class="ok" data-listo="1">Listo</button></div>`;
    document.body.appendChild(flPop);
    ubicar(flPop, { left: ev.clientX - 20, right: ev.clientX, top: ev.clientY - 12, bottom: ev.clientY }, 12);
    const leer = () => {
      const f = flPop.querySelector('.pl-rel');
      const t = f.querySelector('.pl-rlt').value, u = f.querySelector('.pl-rlu').value;
      const d = Math.abs(Math.round(Number(f.querySelector('input').value) || 0)) * Number(f.querySelector('.pl-rls').value);
      flCtx.x = { t, d, u };
      f.querySelector('.pl-rel-x').textContent = textoDep(t, d, u, cod);
    };
    flPop.addEventListener('change', leer); flPop.addEventListener('input', leer);
    flPop.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); cerrarFlecha(true); } if (e.key === 'Escape') { e.stopPropagation(); cerrarFlecha(false); } });
    flPop.addEventListener('click', e => {
      if (e.target.closest('[data-listo]')) return cerrarFlecha(true);
      if (e.target.closest('[data-quitar-fl]')) {
        const ctx = flCtx; cerrarFlecha(false);
        const ids = (ctx.b.dependsOnIds || []).filter(i => i !== ctx.a.id);
        window.planOnPatch(ctx.b.id, { dependsOnIds: ids, depTipos: tiposLimpios(ctx.b.depTipos || {}, ids) });
        if (has('toast')) window.toast(`Flecha quitada: ${ctx.b._cod || ''} ya no depende de ${ctx.a._cod || ''}`);
      }
    });
  }
  document.addEventListener('click', ev => {
    const pth = ev.target.closest && ev.target.closest('svg.pl-links.editable path.hit');
    if (pth && has('planOnPatch')) { ev.stopPropagation(); abrirFlecha(pth, ev); return; }
    if (flPop && !ev.composedPath().includes(flPop)) cerrarFlecha(true);
  }, true);
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && flPop) cerrarFlecha(false); });

  // ============================================================
  // COPIAR VALORES COMO EN EXCEL
  //  , Agarradera ■ en la esquina de la celda: arrástrala hacia abajo o
  //     hacia arriba y el valor se copia en esas filas (misma columna).
  //  , Ctrl+C / Ctrl+V de una celda a otra de la misma columna (también
  //     responsables, área, precedencias y fechas).
  //  , Ctrl+D: copia el valor de la celda de arriba.
  // La página aplica los cambios con window.planOnRelleno(items) (o planOnPatch).
  // ============================================================
  const CAMPO_CELDA = { name: 'name', responsables: 'responsables', resp: 'responsables', entregable: 'entregable', ent: 'entregable',
    pct: 'pctComplete', dur: 'duracion', start: 'startDate', end: 'deadline', notes: 'notes', sec: 'sectionId' };
  const NOMBRE_CAMPO = { name: 'nombre', responsables: 'responsables', area: 'área', deps: 'precedencias', entregable: 'entregable', pctComplete: 'avance',
    duracion: 'duración', startDate: 'inicio', deadline: 'fin', realStart: 'inicio real', realEnd: 'fin real', notes: 'nota', sectionId: 'etapa' };
  // Qué celda es: actividad y campo
  function celdaInfo(el) {
    const td = el && el.closest && el.closest('td');
    const tr = td && td.closest('tr[data-row]');
    if (!tr || !tr.closest(GRID)) return null;
    let campo = null;
    if (td.dataset.pick) campo = td.dataset.pick === 'resp' ? 'responsables' : td.dataset.pick === 'deps' ? 'deps' : td.dataset.pick === 'area' ? 'area' : null;
    else {
      const inp = td.querySelector('[data-cell]'), btn = td.querySelector('button.pl-date[data-campo]');
      if (inp) campo = CAMPO_CELDA[inp.dataset.cell.slice(inp.dataset.cell.indexOf(':') + 1)] || null;
      else if (btn) campo = btn.dataset.campo;
    }
    return campo ? { id: tr.dataset.row, campo, td, tr } : null;
  }
  const actDe = id => ((ultimoModelo && ultimoModelo.activities) || []).find(a => a.id === id);
  function valorDe(id, campo) {
    const a = actDe(id); if (!a) return undefined;
    if (campo === 'deps') return { dependsOnIds: [...(a.dependsOnIds || [])], depTipos: JSON.parse(JSON.stringify(a.depTipos || {})) };
    const v = a[campo];
    return Array.isArray(v) ? [...v] : v === undefined ? null : v;
  }
  function cambiosCon(campo, valor, destino) {
    if (campo === 'deps') {
      const ids = valor.dependsOnIds.filter(x => x !== destino), tipos = {};
      ids.forEach(x => { if (valor.depTipos[x]) tipos[x] = valor.depTipos[x]; });
      return { dependsOnIds: ids, depTipos: tipos };
    }
    return { [campo]: valor };
  }
  function aplicarRelleno(campo, valor, destinos) {
    const items = destinos.map(id => ({ id, cambios: cambiosCon(campo, valor, id) }));
    if (!items.length) return;
    if (has('planOnRelleno')) window.planOnRelleno(items, NOMBRE_CAMPO[campo] || campo);
    else if (has('planOnPatch')) items.forEach(x => window.planOnPatch(x.id, x.cambios));
  }
  // Agarradera
  let fh = null, fhInfo = null;
  function ocultarFh() { if (fh) fh.style.display = 'none'; fhInfo = null; }
  document.addEventListener('mouseover', ev => {
    if (document.body.classList.contains('pl-rellenando')) return;
    if (fh && ev.target === fh) return;
    const info = celdaInfo(ev.target);
    if (!info || !(has('planOnRelleno') || has('planOnPatch'))) { if (fh && !(ev.target.closest && ev.target.closest('.pl-fh'))) ocultarFh(); return; }
    if (!fh) {
      fh = document.createElement('div'); fh.className = 'pl-fh';
      fh.title = 'Arrastra hacia abajo o hacia arriba para copiar este valor';
      document.body.appendChild(fh);
    }
    fhInfo = info;
    const r = info.td.getBoundingClientRect();
    fh.style.left = (r.right - 5) + 'px'; fh.style.top = (r.bottom - 5) + 'px'; fh.style.display = 'block';
  });
  document.addEventListener('scroll', () => { if (!document.body.classList.contains('pl-rellenando')) ocultarFh(); }, true);
  document.addEventListener('mousedown', ev => {
    if (!fh || ev.target !== fh || !fhInfo || ev.button !== 0) return;
    ev.preventDefault(); ev.stopPropagation();
    const origen = fhInfo, col = origen.td.cellIndex;
    const filas = [...origen.tr.parentElement.closest('table').querySelectorAll('tr[data-row]')];
    const i0 = filas.indexOf(origen.tr);
    let marcadas = [], destino = i0;
    document.body.classList.add('pl-rellenando');
    origen.td.classList.add('pl-fill-org');
    const pintar = () => {
      marcadas.forEach(td => td.classList.remove('pl-fill-rango')); marcadas = [];
      const [a, b] = destino < i0 ? [destino, i0 - 1] : [i0 + 1, destino];
      for (let i = a; i <= b; i++) { const td = filas[i] && filas[i].children[col]; if (td) { td.classList.add('pl-fill-rango'); marcadas.push(td); } }
    };
    const mover = e => {
      const bajo = document.elementFromPoint(e.clientX, e.clientY);
      const tr = bajo && bajo.closest && bajo.closest('tr[data-row]');
      if (tr && filas.includes(tr)) { destino = filas.indexOf(tr); pintar(); }
      fh.style.top = (e.clientY - 4) + 'px';
    };
    const soltar = () => {
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      document.body.classList.remove('pl-rellenando');
      origen.td.classList.remove('pl-fill-org');
      const ids = marcadas.map(td => td.closest('tr').dataset.row);
      marcadas.forEach(td => td.classList.remove('pl-fill-rango'));
      ocultarFh();
      if (ids.length) aplicarRelleno(origen.campo, valorDe(origen.id, origen.campo), ids);
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
  });
  // Ctrl+C / Ctrl+V / Ctrl+D
  let portapapeles = null;
  document.addEventListener('keydown', ev => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.shiftKey) return;
    const k = ev.key.toLowerCase();
    if (k !== 'c' && k !== 'v' && k !== 'd') return;
    const info = celdaInfo(ev.target);
    if (!info) return;
    const esTexto = ev.target.tagName === 'INPUT' && (ev.target.type === 'text' || ev.target.type === '' || ev.target.type === 'search');
    if (k === 'c') {
      if (esTexto && ev.target.selectionStart !== ev.target.selectionEnd) { portapapeles = null; return; } // copiar parte del texto: lo normal
      portapapeles = { campo: info.campo, valor: valorDe(info.id, info.campo), desde: info.id };
      const a = actDe(info.id);
      const txt = textoCelda(info.td);
      bloque = { tsv: txt, tipados: [[{ campo: info.campo, valor: portapapeles.valor }]] };
      try { navigator.clipboard.writeText(txt); } catch (e) {}
      if (!esTexto) ev.preventDefault();
      if (has('toast')) window.toast(`Copiado: ${NOMBRE_CAMPO[info.campo] || info.campo} de «${a ? (a._cod || a.name) : ''}», pégalo con Ctrl+V en otra fila`);
      return;
    }
    if (k === 'v') {
      if (!portapapeles || esTexto) return; // en casillas de texto, el pegado normal (y el de varias líneas)
      ev.preventDefault();
      if (portapapeles.campo !== info.campo) { aviso(`Lo copiado es ${NOMBRE_CAMPO[portapapeles.campo] || portapapeles.campo}: pégalo en esa misma columna`); return; }
      aplicarRelleno(info.campo, portapapeles.valor, [info.id]);
      return;
    }
    // Ctrl+D: el valor de la fila de arriba
    ev.preventDefault();
    const filas = [...info.tr.parentElement.closest('table').querySelectorAll('tr[data-row]')];
    const arriba = filas[filas.indexOf(info.tr) - 1];
    if (!arriba) { aviso('No hay una fila arriba de donde copiar'); return; }
    aplicarRelleno(info.campo, valorDe(arriba.dataset.row, info.campo), [info.id]);
  });

  // ============================================================
  // SELECCIONAR CELDAS (como en Excel)
  //   Clic y arrastrar, o clic y Shift+clic: marca un bloque de celdas.
  //   Ctrl+C copia el bloque (se puede pegar en Excel), Ctrl+V pega un bloque
  //   (de aquí o de Excel) desde la primera celda marcada, Supr lo borra, Esc suelta.
  // ============================================================
  let rango = null, bloque = null;
  const tdsDe = tabla => [...tabla.querySelectorAll('tr[data-row]')];
  function puntoDe(td) {
    const tr = td && td.closest('tr[data-row]'), tabla = tr && tr.closest(GRID);
    if (!tabla || td.classList.contains('pl-tl')) return null;
    return { tabla, fila: tdsDe(tabla).indexOf(tr), col: td.cellIndex };
  }
  function celdasRango() {
    if (!rango || !rango.a.tabla.isConnected) return [];
    const filas = tdsDe(rango.a.tabla), out = [];
    const [f1, f2] = [Math.min(rango.a.fila, rango.b.fila), Math.max(rango.a.fila, rango.b.fila)];
    const [c1, c2] = [Math.min(rango.a.col, rango.b.col), Math.max(rango.a.col, rango.b.col)];
    for (let f = f1; f <= f2; f++) {
      const fila = [];
      for (let c = c1; c <= c2; c++) { const td = filas[f] && filas[f].children[c]; if (td && !td.classList.contains('pl-tl')) fila.push(td); }
      out.push(fila);
    }
    return out;
  }
  function pintarRango() {
    document.querySelectorAll('.pl-csel').forEach(td => td.classList.remove('pl-csel', 'pl-csel-a'));
    const c = celdasRango();
    if (nCeldas() > 1) c.forEach(f => f.forEach(td => td.classList.add('pl-csel')));
    if (c[0] && c[0][0]) c[0][0].classList.add('pl-csel', 'pl-csel-a');
  }
  function soltarRango() { rango = null; pintarRango(); }
  const nCeldas = () => celdasRango().reduce((n, f) => n + f.length, 0);
  const codigosModelo = () => { const m = {}; ((ultimoModelo && ultimoModelo.activities) || []).forEach(a => { if (a._cod) m[a._cod] = a.id; }); return m; };
  const dmy = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
  function leerFecha(t) {
    t = String(t || '').trim().toLowerCase();
    if (!t || t === '—' || t === '-') return null;
    const ok = (y, m, d) => { const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const x = new Date(iso + 'T12:00:00Z'); return !isNaN(x) && x.toISOString().slice(0, 10) === iso ? iso : undefined; };
    let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return ok(m[1], m[2], m[3]);
    m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/); if (m) return ok(m[3].length === 2 ? '20' + m[3] : m[3], m[2], m[1]);
    m = t.match(/^(\d{1,2})\s*(?:de\s+)?([a-zé]{3})[a-zé]*\.?(?:\s*(?:de\s+)?(\d{4}))?$/);
    if (m && MES.includes(m[2])) return ok(m[3] || String((ultimoModelo && ultimoModelo.today) || new Date().toISOString()).slice(0, 4), MES.indexOf(m[2]) + 1, m[1]);
    return undefined;
  }
  // Lo que se ve/copía de una celda (texto, como en Excel)
  function textoCelda(td) {
    const info = celdaInfo(td);
    if (!info) return (td.innerText || '').replace(/\s+/g, ' ').replace(/▾/g, '').trim();
    const a = actDe(info.id); if (!a) return '';
    const cod = id => { const x = actDe(id); return x ? x._cod || '' : ''; };
    switch (info.campo) {
      case 'deps': return (a.dependsOnIds || []).filter(cod).map(id => etiquetaDep(a, id, cod(id))).join(', ');
      case 'responsables': return respDe(a).join(', ');
      case 'duracion': return String(duracionDe(a) || '');
      case 'startDate': case 'deadline': case 'realStart': case 'realEnd': return dmy(a[info.campo]);
      case 'sectionId': { const sx = ((ultimoModelo && ultimoModelo.sections) || []).find(x => x.id === a.sectionId); return sx ? sx.name : ''; }
      default: return a[info.campo] == null ? '' : String(a[info.campo]);
    }
  }
  // Texto → cambio para esa columna (undefined = no se puede, se salta)
  function cambioDesdeTexto(campo, txt, id) {
    const t = String(txt == null ? '' : txt).trim();
    switch (campo) {
      case 'name': return t ? { name: t } : undefined;
      case 'responsables': return { responsables: listaNombres(t) };
      case 'area': return { area: t || null };
      case 'entregable': case 'notes': return { [campo]: t };
      case 'pctComplete': { const n = Number(t.replace('%', '').replace(',', '.')); return t && isFinite(n) ? { pctComplete: Math.max(0, Math.min(100, Math.round(n))) } : undefined; }
      case 'duracion': { if (!t) return { duracion: null }; const n = Math.round(Number(t.replace(',', '.'))); return n >= 1 && n <= 999 ? { duracion: n } : undefined; }
      case 'startDate': case 'deadline': case 'realStart': case 'realEnd': { const f = leerFecha(t); return f === undefined ? undefined : { [campo]: f }; }
      case 'deps': { const r = leerDeps(t, codigosModelo()); return cambiosCon('deps', r, id); }
      case 'sectionId': { const sx = ((ultimoModelo && ultimoModelo.sections) || []).find(x => norm(x.name) === norm(t)); return sx ? { sectionId: sx.id } : undefined; }
    }
    return undefined;
  }
  const VACIO = { responsables: [], area: null, entregable: '', notes: '', duracion: null, startDate: null, deadline: null, realStart: null, realEnd: null };
  function guardarCeldas(porId, mensaje) {
    let items = Object.entries(porId).filter(([, c]) => Object.keys(c).length).map(([id, cambios]) => ({ id, cambios }));
    if (!items.length) { aviso('Nada que pegar en esas celdas'); return; }
    // Primero las que van antes en la cadena: así una fecha pegada no empuja a otra pegada en el mismo bloque
    const enLote = new Set(items.map(x => x.id)), nivel = {};
    const prof = (id, vistos) => {
      if (nivel[id] !== undefined) return nivel[id];
      if (vistos.has(id)) return 0;
      vistos.add(id);
      const c = porId[id] || {}, a = actDe(id) || {};
      const deps = (c.dependsOnIds || a.dependsOnIds || []).filter(x => enLote.has(x));
      return (nivel[id] = deps.length ? 1 + Math.max(...deps.map(x => prof(x, vistos))) : 0);
    };
    items.forEach(x => prof(x.id, new Set()));
    items = items.map((x, i) => [x, i]).sort((u, v) => nivel[u[0].id] - nivel[v[0].id] || u[1] - v[1]).map(x => x[0]);
    if (has('planOnRelleno')) window.planOnRelleno(items, 'celdas', mensaje);
    else if (has('planOnPatch')) items.forEach(x => window.planOnPatch(x.id, x.cambios));
  }
  // Pega una matriz de textos desde la celda `td` (o llena todo el bloque marcado si es un solo valor)
  function pegarMatriz(matriz, td, tipados) {
    const p = puntoDe(td); if (!p) return;
    const filas = tdsDe(p.tabla), porId = {};
    let destinos;
    const marcadas = celdasRango();
    if (matriz.length === 1 && matriz[0].length === 1 && nCeldas() > 1) destinos = marcadas.map(f => f.map(td2 => [td2, 0, 0]));
    else {
      const ini = marcadas[0] && marcadas[0][0] ? puntoDe(marcadas[0][0]) : p;
      destinos = matriz.map((fila, i) => fila.map((_, j) => { const tr = filas[ini.fila + i]; return [tr && tr.children[ini.col + j], i, j]; }));
    }
    let n = 0;
    destinos.forEach(f => f.forEach(([celda, i, j]) => {
      const info = celda && celdaInfo(celda); if (!info) return;
      const tip = tipados && tipados[i] && tipados[i][j];
      const c = tip && tip.campo === info.campo ? cambiosCon(info.campo, JSON.parse(JSON.stringify(tip.valor)), info.id) : cambioDesdeTexto(info.campo, matriz[i][j], info.id);
      if (!c) return;
      porId[info.id] = Object.assign(porId[info.id] || {}, c); n++;
    }));
    // Inicio + duración con el fin vacío: el fin sale solo
    Object.values(porId).forEach(c => { if (c.deadline === null && c.startDate && c.duracion) delete c.deadline; });
    guardarCeldas(porId, `✓ ${n} celda${n === 1 ? '' : 's'} pegada${n === 1 ? '' : 's'}`);
  }
  const matrizDe = txt => { const ls = txt.replace(/\r/g, '').replace(/\n+$/, '').split('\n'); return ls.map(l => l.split('\t')); };
  function copiarRango() {
    const c = celdasRango(); if (!c.length) return null;
    const textos = c.map(f => f.map(textoCelda));
    bloque = { tsv: textos.map(f => f.join('\t')).join('\n'), tipados: c.map(f => f.map(td => { const i = celdaInfo(td); return i ? { campo: i.campo, valor: valorDe(i.id, i.campo) } : null; })) };
    return bloque.tsv;
  }
  document.addEventListener('mousedown', ev => {
    if (ev.button !== 0) return;
    const td = ev.target.closest && ev.target.closest('td');
    const p = td && !ev.target.closest('.pl-drag, .pl-sdrag, .pl-fh, [data-mov], .pl-lk, .pl-ra, .pl-selpop') ? puntoDe(td) : null;
    if (!p) { if (rango && !(ev.target.closest && ev.target.closest('.pl-selpop, .pl-fh'))) soltarRango(); return; }
    if (ev.shiftKey && rango && rango.a.tabla === p.tabla) {
      ev.preventDefault();
      const el = document.activeElement; if (el && el.dataset && el.dataset.cell) { confirmar(el); el.blur(); }
      rango.b = p; pintarRango(); sinClick = true; setTimeout(() => { sinClick = false; }, 300);
      return;
    }
    rango = { a: p, b: p }; pintarRango();
    let arrastra = false;
    const mover = e => {
      const bajo = document.elementFromPoint(e.clientX, e.clientY);
      const td2 = bajo && bajo.closest && bajo.closest('td'), q = td2 && puntoDe(td2);
      if (!q || q.tabla !== p.tabla) return;
      if (!arrastra && q.fila === p.fila && q.col === p.col) return;
      if (!arrastra) {
        arrastra = true; document.body.classList.add('pl-seleccionando');
        const el = document.activeElement; if (el && el.dataset && el.dataset.cell) { confirmar(el); el.blur(); }
      }
      try { window.getSelection().removeAllRanges(); } catch (er) {}
      rango.b = q; pintarRango();
    };
    const soltar = () => {
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      document.body.classList.remove('pl-seleccionando');
      if (arrastra) { sinClick = true; setTimeout(() => { sinClick = false; }, 0); }
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
  });
  // Al moverse con el teclado, la celda marcada se suelta
  document.addEventListener('focusin', ev => { if (rango && nCeldas() < 2 && !(ev.target.closest && ev.target.closest('.pl-csel, .pl-selpop'))) soltarRango(); });
  // Con varias celdas marcadas: copiar, pegar, borrar, soltar
  const enCasilla = () => { const el = document.activeElement; return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable); };
  document.addEventListener('keydown', ev => {
    if (!rango || nCeldas() < 2 || enCasilla()) return;
    const k = ev.key;
    if (k === 'Escape') { soltarRango(); return; }
    if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'c') {
      const tsv = copiarRango();
      try { navigator.clipboard.writeText(tsv); } catch (e) {}
      if (has('toast')) window.toast(`Copiadas ${nCeldas()} celdas, pégalas con Ctrl+V aquí o en Excel`);
      return;
    }
    if ((k === 'Delete' || k === 'Backspace') && has('planOnPatch')) {
      ev.preventDefault();
      const porId = {};
      celdasRango().forEach(f => f.forEach(td => {
        const info = celdaInfo(td); if (!info) return;
        const c = info.campo === 'deps' ? { dependsOnIds: [], depTipos: {} } : info.campo in VACIO ? { [info.campo]: Array.isArray(VACIO[info.campo]) ? [] : VACIO[info.campo] } : null;
        if (c) porId[info.id] = Object.assign(porId[info.id] || {}, c);
      }));
      guardarCeldas(porId, '✓ Celdas borradas');
      soltarRango();
    }
  });
  // Con la lista desplegable abierta (clic en responsables, área o precedencias) y sin escribir nada,
  // Ctrl+C copia esa celda y Ctrl+V pega lo copiado en ella
  function celdaDeLista() {
    const el = document.activeElement;
    if (!el || !el.classList.contains('pl-sel-q') || el.value || !selCtx) return null;
    return document.querySelector(`.pl-pick[data-pick="${selCtx.tipo}"][data-act="${selCtx.a.id}"]`);
  }
  document.addEventListener('keydown', ev => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== 'c') return;
    const td = celdaDeLista(); if (!td) return;
    const p = puntoDe(td), info = celdaInfo(td); if (!p || !info) return;
    rango = { a: p, b: p };
    const tsv = copiarRango();
    portapapeles = { campo: info.campo, valor: valorDe(info.id, info.campo), desde: info.id };
    cerrarSel(false); pintarRango();
    try { navigator.clipboard.writeText(tsv); } catch (e) {}
    if (has('toast')) window.toast(`Copiado: ${NOMBRE_CAMPO[info.campo] || info.campo}, pégalo con Ctrl+V en otra celda`);
  });
  document.addEventListener('copy', ev => {
    if (!rango || nCeldas() < 2 || enCasilla()) return;
    const tsv = (bloque && bloque.tsv) || copiarRango();
    ev.clipboardData.setData('text/plain', tsv); ev.preventDefault();
  });
  document.addEventListener('paste', ev => {
    if (!(has('planOnRelleno') || has('planOnPatch'))) return;
    const txt = (ev.clipboardData || window.clipboardData).getData('text') || (bloque && bloque.tsv) || '';
    const tdLista = celdaDeLista();
    if (tdLista && txt) {
      // Un bloque, o lo que se copió de aquí: va a la celda (si no, el texto sirve para buscar en la lista)
      const deAqui = bloque && bloque.tsv.replace(/\s+$/, '') === txt.replace(/\r/g, '').replace(/\s+$/, '');
      if (!deAqui && !/[\t\n]/.test(txt.trim())) return;
      const p = puntoDe(tdLista); if (!p) return;
      ev.preventDefault(); cerrarSel(false);
      rango = { a: p, b: p };
      pegarMatriz(matrizDe(txt), tdLista, deAqui ? bloque.tipados : null);
      soltarRango();
      return;
    }
    if (!rango || enCasilla()) return;
    if (!txt) return;
    ev.preventDefault();
    const tip = bloque && bloque.tsv.replace(/\s+$/, '') === txt.replace(/\r/g, '').replace(/\s+$/, '') ? bloque.tipados : null;
    const c = celdasRango();
    if (c[0] && c[0][0]) pegarMatriz(matrizDe(txt), c[0][0], tip);
    soltarRango();
  });

  // ============================================================
  // CORRER BARRAS EN EL GANTT (editor)
  //   Arrastrar la barra: la corre conservando la duración.
  //   Arrastrar un borde: cambia el inicio o el fin.
  //   Las precedencias no se pierden: el desfase se recalcula para que quede
  //   justo donde la soltaste (p. ej. «FC+5»), y lo que depende de ella se corre.
  // ============================================================
  let escalaActual = null, sinClick = false;
  document.addEventListener('click', ev => { if (sinClick) { sinClick = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
  function nuevosDesfases(a, ni, nf) {
    const tipos = JSON.parse(JSON.stringify(a.depTipos || {})), cambios = [];
    (a.dependsOnIds || []).forEach(pid => {
      const p = actDe(pid); if (!p) return;
      const d0 = desfasePara(a, p, ni, nf); if (d0 === null) return;
      const x = tipoDep(a, pid), d = Math.max(-730, Math.min(730, d0));
      tipos[pid] = { t: x.t, d, u: x.u };
      if (d !== x.d) cambios.push(etiquetaDep({ depTipos: tipos }, pid, p._cod || p.name));
    });
    return { tipos: tiposLimpios(tipos, a.dependsOnIds || []), cambios };
  }
  document.addEventListener('mousedown', ev => {
    if (ev.button !== 0 || !escalaActual) return;
    const bar = ev.target.closest && ev.target.closest('[data-mov][data-id]');
    if (!bar || !has('planOnPatch')) return;
    const a = actDe(bar.dataset.id); if (!a) return;
    const ini = a.startDate || a.deadline, fin = a.deadline || a.startDate; if (!ini) return;
    ev.preventDefault();
    const E = escalaActual, hito = bar.classList.contains('pl-ms');
    const modo = ev.target.classList.contains('pl-bh') ? (ev.target.classList.contains('l') ? 'ini' : 'fin') : 'mover';
    const dur = Math.max(1, diasHabiles(ini, fin)), x0 = ev.clientX, zf = zoomDe(bar.closest('table') || bar);
    let ni = ini, nf = fin, movio = false, tip = null;
    const pintar = () => {
      if (hito) bar.style.left = (E.x(ni) + E.ppd / 2) + 'px';
      else { bar.style.left = E.x(ni) + 'px'; bar.style.width = Math.max(E.ppd, E.x(addDays(nf, 1)) - E.x(ni)) + 'px'; }
      const { tipos, cambios } = nuevosDesfases(a, ni, nf);
      const deps = (a.dependsOnIds || []).map(pid => { const p = actDe(pid); return p ? etiquetaDep({ depTipos: tipos }, pid, p._cod || '') : ''; }).filter(Boolean);
      tip.innerHTML = `<b>${esc(a._cod || '')}</b> ${fCorta(ni)} → ${fCorta(nf)}, ${diasHabiles(ni, nf)} día${diasHabiles(ni, nf) === 1 ? '' : 's'} hábil${diasHabiles(ni, nf) === 1 ? '' : 'es'}${deps.length ? `<br><span>Depende de: ${esc(deps.join(', '))}</span>` : ''}${cambios.length ? '<br><em>Se ajusta el desfase</em>' : ''}`;
    };
    const mover = e => {
      const dd = Math.round((e.clientX - x0) / (E.ppd * zf));
      if (!movio && Math.abs(e.clientX - x0) < 4) return;
      if (!movio) {
        movio = true;
        document.body.classList.add('pl-moviendo');
        bar.classList.add('pl-arrastrada');
        tip = document.createElement('div'); tip.className = 'pl-dragtip'; document.body.appendChild(tip);
      }
      if (modo === 'mover') { ni = habilDesde(addDays(ini, dd)); nf = hito ? ni : finHabil(ni, dur); }
      else if (modo === 'ini') { ni = habilDesde(addDays(ini, dd)); if (ni > fin) ni = habilAntes(fin); nf = fin; }
      else { nf = habilAntes(addDays(fin, dd)); if (nf < ini) nf = habilDesde(ini); ni = ini; }
      pintar();
      tip.style.left = Math.min(window.innerWidth - 260, e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 16) + 'px';
    };
    const soltar = () => {
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      if (!movio) return;
      sinClick = true; setTimeout(() => { sinClick = false; }, 0);
      document.body.classList.remove('pl-moviendo');
      bar.classList.remove('pl-arrastrada');
      if (tip) tip.remove();
      if (ni === ini && nf === fin) return;
      const { tipos, cambios } = nuevosDesfases(a, ni, nf);
      const patch = { startDate: ni, deadline: nf };
      if ((a.dependsOnIds || []).length) patch.depTipos = tipos;
      window.planOnPatch(a.id, patch);
      if (has('toast')) window.toast(`${a._cod || ''} ${fCorta(ni)} → ${fCorta(nf)}${cambios.length ? ', precedencia: ' + cambios.join(', ') : ''}`);
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
  });

  // ---------- Escala «Todo»: mide lo que ocupan las columnas para que el cronograma quepa exacto ----------
  let fijoMedido = null;
  function medirAjuste(raiz) {
    const w = (raiz || document).querySelector('.pl-wrap');
    const t = w && w.querySelector('table.pl'), lane = t && t.querySelector('.pl-lane');
    if (!lane) return null;
    fijoMedido = t.offsetWidth - lane.offsetWidth;
    return Math.max(360, w.clientWidth - fijoMedido - 2);
  }
  // Ancho para el cronograma antes de dibujar: con la medida anterior si la hay
  function anchoAjuste(anchoWrap, estimadoFijo) {
    const w = document.querySelector('.pl-wrap');
    const total = w ? w.clientWidth : anchoWrap;
    return Math.max(360, total - (fijoMedido != null ? fijoMedido + 2 : estimadoFijo));
  }

  // ---------- Texto completo al pasar el mouse por una celda recortada ----------
  let tip = null, tipEl = null, sinTitulo = [];
  const SEL_TIP = '.pl .pl-in, .pl .pl-tx, .pl .pl-tt, .pl .pl-an';
  function quitarTip() {
    if (tip) tip.classList.remove('on');
    sinTitulo.forEach(([x, t]) => x.setAttribute('title', t)); // devuelve el globo nativo
    sinTitulo = []; tipEl = null;
  }
  document.addEventListener('mouseover', ev => {
    const el = ev.target.closest && ev.target.closest(SEL_TIP);
    if (el === tipEl) return;
    quitarTip();
    if (!el || el.type === 'number' || el.type === 'date') return;
    const texto = (el.tagName === 'INPUT' ? el.value : el.textContent || '').trim();
    if (!texto || el.scrollWidth <= el.clientWidth + 1) return; // cabe completo: no hace falta
    if (!tip) { tip = document.createElement('div'); tip.className = 'pl-tip'; document.body.appendChild(tip); }
    // El nombre lleva también el entregable, si lo tiene
    const wrap = el.closest('.pl-nmw');
    const tw = wrap ? wrap.getAttribute('title') || '' : '';
    const extra = tw.includes(' → ') ? tw.split(' → ').slice(1).join(' → ').split(', ')[0] : '';
    tip.innerHTML = `${esc(texto)}${extra ? `<small>Entregable: ${esc(extra)}</small>` : ''}`;
    // Sin el globo nativo encima mientras se ve este
    [el, wrap].forEach(x => { if (x && x.hasAttribute('title')) { sinTitulo.push([x, x.getAttribute('title')]); x.removeAttribute('title'); } });
    tipEl = el;
    const r = el.getBoundingClientRect();
    tip.style.left = Math.max(12, Math.min(r.left, window.innerWidth - tip.offsetWidth - 12)) + 'px';
    const arriba = r.bottom + tip.offsetHeight + 10 > window.innerHeight;
    tip.style.top = (arriba ? r.top - tip.offsetHeight - 6 : r.bottom + 6) + 'px';
    tip.classList.add('on');
  });
  document.addEventListener('scroll', quitarTip, true);
  document.addEventListener('focusin', quitarTip);

  // Zoom de la vista (CSS zoom de quien la contiene): cuánto mide en pantalla 1 px de la tabla
  const zoomDe = el => { const r = el && el.getBoundingClientRect().width, w = el && el.offsetWidth; return r && w ? r / w : 1; };
  // ---------- Líneas de relación (dependencias) sobre el cronograma ----------
  function dibujarLineas(raiz) {
    const cont = raiz || document;
    cont.querySelectorAll('svg.pl-links').forEach(svg => {
      let deps = [];
      try { deps = JSON.parse(svg.dataset.deps || '[]'); } catch (e) {}
      const canvas = svg.parentElement;
      const cr = canvas.getBoundingClientRect();
      svg.setAttribute('width', canvas.scrollWidth);
      svg.setAttribute('height', canvas.scrollHeight);
      const caja = id => {
        const el = canvas.querySelector(`[data-id="${id}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { l: r.left - cr.left, r: r.right - cr.left, y: r.top - cr.top + r.height / 2 };
      };
      let paths = '', golpes = '';
      deps.forEach(([de, a, tipo]) => {
        const p = caja(de), q = caja(a);
        if (!p || !q) return;
        let d;
        if (tipo === 'CC') {
          // Empiezan al tiempo: de inicio a inicio
          const x1 = p.l, y1 = p.y, x2 = q.l - 3, y2 = q.y, xo = Math.min(x1, x2) - 10;
          d = `M${x1},${y1} H${xo} V${y2} H${x2}`;
        } else if (tipo === 'CF') {
          // Termina cuando empiece la otra: de inicio a fin
          const x1 = p.l, y1 = p.y, x2 = q.r + 3, y2 = q.y, xo = Math.min(x1, q.l) - 10;
          d = `M${x1},${y1} H${xo} V${(y1 + y2) / 2} H${Math.max(x2, p.l) + 10} V${y2} H${x2}`;
        } else if (tipo === 'FF') {
          // Terminan al tiempo: de fin a fin
          const x1 = p.r, y1 = p.y, x2 = q.r + 3, y2 = q.y, xo = Math.max(x1, x2) + 10;
          d = `M${x1},${y1} H${xo} V${y2} H${x2}`;
        } else {
          const x1 = p.r, y1 = p.y, x2 = q.l - 3, y2 = q.y;
          const codo = Math.max(x1 + 8, Math.min(x2 - 8, x1 + 14));
          d = x2 - 8 > x1
            ? `M${x1},${y1} H${codo} V${y2} H${x2}`
            : `M${x1},${y1} H${x1 + 8} V${(y1 + y2) / 2} H${x2 - 10} V${y2} H${x2}`;
        }
        paths += `<path data-de="${de}" data-a="${a}" d="${d}" />`;
        if (svg.classList.contains('editable')) {
          const cod = id => { const x = ((ultimoModelo && ultimoModelo.activities) || []).find(y => y.id === id); return x ? (x._cod || x.name) : ''; };
          golpes += `<path class="hit" data-de="${de}" data-a="${a}" d="${d}"><title>${esc(cod(de))} → ${esc(cod(a))}, clic para cambiar el tipo o quitarla</title></path>`;
        }
      });
      svg.innerHTML = `<defs><marker id="pl-flecha" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="pl-flecha"/></marker></defs>${paths.replace(/<path /g, '<path marker-end="url(#pl-flecha)" ')}${golpes}`;
    });
  }

  function render(model, opts) {
    const today = model.today;
    const gsEt = etapas(model);
    const agr = opts.agrupar === 'area' ? 'area' : 'etapa';
    const gs = agr === 'area' ? porArea(model, gsEt) : gsEt;
    ultimasClaves = gs.map(g => g.key);
    if (opts.grupo && !gs.some(g => g.key === opts.grupo)) opts.grupo = null;
    const editable = !!opts.editable;
    const base = !!model.lineaBase;
    // Vista «gantt»: lo esencial y el cronograma a la vista. «tabla»: todas las columnas.
    // «deps»: dependencias (números, colores, flechas y la cadena de precedentes al pasar el mouse)
    const full = opts.vista === 'tabla';
    const esDeps = opts.vista === 'deps';
    const c0 = opts.cols || {};
    // Columnas a la vista: cada persona elige cuáles ver en cada vista (menú «Columnas»)
    const vk = full ? 'tabla' : esDeps ? 'deps' : 'gantt';
    const cv = (opts.colsVis && opts.colsVis[vk]) || {};
    const vis = (k, def) => cv[k] !== undefined ? !!cv[k] : !!def;
    const own = editable && !!opts.owner;
    const cols = {
      entregable: vis('en', full && c0.entregable), real: vis('real', full && c0.real), deps: vis('dp', esDeps || (full && c0.deps)),
      dias: vis('dias', editable || full || esDeps), area: vis('ar', !esDeps && (full || own)), base: base && vis('lb', full), desvio: base && vis('dv', full), full,
      rs: vis('rs', true), fechas: vis('fechas', true), p: vis('p', !esDeps), e: vis('e', true), esDeps,
    };
    ultimoModelo = model;
    const tareas = opts.owner && opts.tareas ? (model.tasks || []) : [];
    const tareasDe = id => tareas.filter(t => t.activityId === id)
      .sort((x, y) => (x.kanbanStatus === 'done') - (y.kanbanStatus === 'done') || (x.dueDate || '9').localeCompare(y.dueDate || '9'));
    const codigo = {}; gsEt.forEach(g => g.acts.forEach(a => { codigo[a.id] = a._cod; }));
    const pasaResp = a => !opts.resp || respDe(a).some(r => norm(r).includes(norm(opts.resp)));

    const fechas = [];
    (model.activities || []).forEach(a => ['startDate', 'deadline', 'realStart', 'realEnd', 'baselineStart', 'baselineEnd'].forEach(k => { if (a[k]) fechas.push(a[k]); }));
    tareas.forEach(t => { if (t.activityId && t.dueDate) fechas.push(t.dueDate); });
    // La escala llega hasta el fin del mes siguiente a la fecha meta (o al último fin si no hay meta):
    // meta a finales de noviembre → se ve diciembre completo
    const ref = model.fechaMeta || fechas.slice().sort().pop();
    if (ref) {
      const [y, m] = ref.split('-').map(Number);
      fechas.push(ref, addDays(`${m >= 11 ? y + 1 : y}-${String(m >= 11 ? m - 10 : m + 2).padStart(2, '0')}-01`, -1));
    }
    const zoom = opts.zoom || 'semana';
    const E = escala(fechas, today, zoom, opts.anchoTL);
    escalaActual = E;
    const fondo = carrilFondo(E, today, zoom);
    const meta = model.fechaMeta || null;
    if (meta && meta >= E.ini && meta <= E.fin) fondo.capas += `<span class="pl-meta" style="left:${E.x(addDays(meta, 1))}px" title="Fecha meta: ${fCorta(meta)}"></span>`;
    const carril = contenido => `<td class="pl-tl"><div class="pl-lane" style="width:${E.W}px;${fondo.style}">${fondo.capas}${contenido}</div></td>`;

    const nCols0 = (full ? 7 : 6) + (cols.dias ? 1 : 0) + (cols.area ? 1 : 0) + (cols.entregable ? 1 : 0) + (cols.base ? 1 : 0) + (cols.real ? 2 : 0) + (cols.desvio ? 1 : 0) + (cols.deps ? 1 : 0);
    // Responsable, fechas, avance y estado siempre se pintan; si están ocultas, las esconde el estilo
    const nCols = Math.max(3, nCols0 - (cols.rs ? 0 : 1) - (cols.fechas ? 0 : (full ? 2 : 1)) - (cols.p ? 0 : 1) - (cols.e ? 0 : 1));
    const lbI = base ? 'Inicio proy.' : 'Inicio', lbF = base ? 'Fin proy.' : 'Fin';
    const head = `<thead><tr>
      <th class="pl-sk pl-c-id" data-col="id">ID</th><th class="pl-sk pl-c-nm" data-col="nm">Actividad<span class="pl-resz" title="Arrastra para ensanchar o angostar la columna, doble clic: ajustar a los nombres (otro doble clic: volver al ancho normal)"></span></th><th class="pl-c-rs" data-col="rs">Responsable</th>
      ${cols.area ? `<th class="pl-c-ar" data-col="ar" title="Elígela de la lista de áreas de «Involucrados». Si la dejas en automática, sale del área de cada responsable">${full ? 'Área responsable' : 'Área'}</th>` : ''}
      ${cols.entregable ? '<th class="pl-c-en" data-col="en">Entregable / resultado</th>' : ''}
      ${cols.base ? '<th class="pl-c-lb" data-col="lb" title="Fechas congeladas al fijar la línea base: no se mueven">Línea base</th>' : ''}
      ${full ? `<th class="pl-c-d" data-col="ini" title="${base ? 'Inicio proyectado: se recalcula solo con las fechas reales y las dependencias' : 'Inicio planeado'}">${lbI}</th>
      <th class="pl-c-d" data-col="fin" title="${base ? 'Fin proyectado: se recalcula solo con las fechas reales y las dependencias' : 'Fin planeado'}">${lbF}</th>`
      : `<th class="pl-c-tl" data-col="tl" title="${base ? 'Fechas proyectadas (se recalculan con lo real y las dependencias)' : 'Fechas planeadas'}">${base ? 'Cronograma proy.' : 'Cronograma'}</th>`}
      ${cols.real ? '<th class="pl-c-d real" data-col="rini" title="Cuándo empezó de verdad">Inicio real</th><th class="pl-c-d real" data-col="rfin" title="Cuándo terminó de verdad (la da por completada)">Fin real</th>' : ''}
      ${cols.dias ? `<th class="pl-c-n" data-col="dias" title="Duración en días hábiles (sin fines de semana ni festivos de Colombia)${editable ? '. Ponla aunque no haya fechas: con inicio, el fin sale solo y lo que depende se corre en cascada' : ''}">Duración</th>` : ''}
      ${cols.desvio ? '<th class="pl-c-dv" data-col="dv" title="Días hábiles de diferencia entre el fin (real o proyectado) y la línea base">Desvío</th>' : ''}
      <th class="pl-c-p${full ? '' : ' corta'}" data-col="p">Avance</th><th class="pl-c-e" data-col="e">Estado</th>
      ${cols.deps ? '<th class="pl-c-dp" data-col="dp">Depende de</th>' : ''}
      <th class="pl-tl-h">${escalaHead(E, today, zoom).replace(/<\/div>$/, meta && meta >= E.ini && meta <= E.fin ? `<span class="pl-sc-meta" style="left:${E.x(addDays(meta, 1))}px">Meta ${fCorta(meta)}</span></div>` : '</div>')}</th>
    </tr></thead>`;
    // Asa para cambiar el ancho de cada columna (menos ID y Actividad, que tiene la suya)
    const headF = head.replace(/(<th\b[^>]*data-col="(?!id"|nm")([a-z]+)"[^>]*>)([\s\S]*?)<\/th>/g,
      (m0, abre, k, cont) => `${abre}${cont}<span class="pl-cw" data-col="${k}" title="Arrastra para ensanchar o angostar, doble clic: ancho normal"></span></th>`);
    // Estilo de columnas: ocultas y anchos elegidos (por posición en la tabla)
    const ocultasK = new Set([...(cols.rs ? [] : ['rs']), ...(cols.fechas ? [] : ['ini', 'fin', 'tl']), ...(cols.p ? [] : ['p']), ...(cols.e ? [] : ['e'])]);
    let cssCols = '';
    [...head.matchAll(/<th\b[^>]*?data-col="([a-z]+)"/g)].map(x => x[1]).forEach((k, i) => {
      if (ocultasK.has(k)) cssCols += `${selCol(i + 1)}{display:none}`;
      else if (k !== 'id' && k !== 'nm' && anchosCol[k]) cssCols += anchoCss(i + 1, anchosCol[k]);
    });

    const estaPlegada = k => opts.plegadas === '*' || (Array.isArray(opts.plegadas) && opts.plegadas.includes(k));
    const filas = gs.map(g => {
      if (opts.grupo && g.key !== opts.grupo && g.padre !== opts.grupo) return '';
      if (g.padre && estaPlegada(g.padre)) return ''; // etapa contraído: tampoco sus subetapas
      const plegada = estaPlegada(g.key);
      if (g.sec && g.sec.enabled === false) {
        return ''; // «no aplica» ya no existe: esos etapas se borran
      }
      const filasActs = g.acts.filter(pasaResp);
      // Los totales de la etapa incluyen sus subetapas
      const acts = (g.todas || g.acts).filter(pasaResp);
      if (opts.resp && !acts.length) return '';
      const fs = []; acts.forEach(a => { if (a.startDate) fs.push(a.startDate); if (a.deadline) fs.push(a.deadline); }); fs.sort();
      const fI = fs[0] || null, fF = fs[fs.length - 1] || null;
      const avg = acts.length ? Math.round(acts.reduce((s, a) => s + (a.pctComplete || 0), 0) / acts.length) : 0;
      const hechas = acts.filter(a => estado(a, today) === 'Completada').length;
      const estA = acts.length ? (avg >= 100 ? 'Completada' : fF && today > fF ? 'Atrasada' : fI && today >= fI ? 'En curso' : 'Por iniciar') : '';
      const tools = opts.owner && g.id && agr === 'etapa' ? `<span class="pl-tools"><button onclick="planOnSection('rename','${g.id}')" title="Renombrar">✎</button>${g.padre ? `<button onclick="planOnSection('sacar','${g.id}')" title="Sacarla de la etapa: queda como etapa">⇱ sacar</button>` : ''}</span>${editable ? `<button class="pl-sdel" onclick="planOnSection('remove','${g.id}')" title="Eliminar ${g.padre ? 'la subetapa' : 'la etapa'} y sus actividades">×</button>` : ''}` : '';
      const sdrag = editable && opts.owner && agr === 'etapa' && g.id ? `<span class="pl-sdrag" title="Arrastra para cambiar el orden: suéltalo arriba o abajo de otra etapa${g.hijos && g.hijos.length ? '' : ', o en su centro para volverlo subetapa'}">⠿</span>` : '';
      const sum = fI ? `<span class="pl-sum" style="left:${E.x(fI)}px;width:${Math.max(6, E.x(addDays(fF, 1)) - E.x(fI))}px;--c:${g.color}"><i style="width:${avg}%"></i></span>` : '';
      const dvs = acts.map(desvio).filter(d => d != null);
      const dvMax = dvs.length ? Math.max(...dvs) : null;
      const areaRow = `<tr class="pl-area${g.padre ? ' sub' : ''}" style="--c:${g.color}"${editable && opts.owner && agr === 'etapa' && g.id ? ` data-sec="${g.id}" data-nivel="${g.padre ? 1 : 0}"${g.padre ? ` data-padre="${g.padre}"` : ''}${gs.some(h => h.padre === g.id) ? ' data-hijos="1"' : ''}` : ''}>
        <td class="pl-sk pl-c-id">${sdrag}<span class="pl-acod">${g.area ? esc(g.name.slice(0, 1).toUpperCase()) : (g.cod || '')}</span></td>
        <td class="pl-sk pl-c-nm"><div class="pl-anw"><button class="pl-fold" onclick="planSetOpt('plegar','${esc(g.key)}')" title="${plegada ? 'Ver sus actividades' : 'Contraer esta etapa'}">${plegada ? '▸' : '▾'}</button><span class="pl-an" title="${esc(g.name)}">${esc(g.name)}</span><span class="pl-mut">${hechas}/${acts.length}, ${avg}%</span>${tools}</div></td>
        <td></td>${cols.area ? '<td></td>' : ''}${cols.entregable ? '<td></td>' : ''}${cols.base ? '<td></td>' : ''}
        ${full ? `<td class="pl-d b">${fCorta(fI)}</td><td class="pl-d b">${fCorta(fF)}</td>`
          : `<td class="pl-tlc">${fI ? pildoraRango(fI, fF, today, estA, g.color) : ''}${base && dvMax != null && dvMax > 0 ? ' ' + desvioHtml(dvMax) : ''}</td>`}${cols.real ? '<td></td><td></td>' : ''}
        ${cols.dias ? `<td class="pl-n">${fI ? diasHabiles(fI, fF) : ''}</td>` : ''}
        ${cols.desvio ? `<td>${dvMax != null && dvMax > 0 ? desvioHtml(dvMax) : ''}</td>` : ''}
        <td class="pl-p${full ? '' : ' corta'}">${full ? `<span class="pl-pbar" style="--c:${g.color}"><i style="width:${avg}%"></i></span>` : ''}<b>${avg}%</b></td>
        <td class="pl-stc">${acts.length ? bateria(acts, today) : ''}</td>${cols.deps ? '<td></td>' : ''}
        ${carril(sum)}
      </tr>`;
      const actRows = plegada ? '' : filasActs.map(a => filaActividad(a, g, today, E, carril, editable, opts, cols, codigo, base) +
        tareasDe(a.id).map(t => filaTarea(t, today, E, carril, nCols)).join('')).join('');
      const add = !plegada && opts.owner && editable && agr === 'etapa' && !(g.hijos && g.hijos.length) ? `<tr class="pl-add"><td class="pl-sk pl-c-id"></td><td class="pl-sk pl-c-nm"><input placeholder="＋ Actividad en ${esc(g.name)}, o pega filas de Excel" data-sec-add="${g.id || ''}" onkeydown="if(event.key==='Enter')planOnAdd('${g.id || ''}',this)"></td><td colspan="${nCols - 2}"></td>${carril('')}</tr>` : '';
      return areaRow + actRows + add;
    }).join('');
    const addArea = opts.owner && editable && agr === 'etapa' && !opts.grupo && !opts.resp ? `<tr class="pl-add"><td class="pl-sk pl-c-id"></td><td class="pl-sk pl-c-nm"><input placeholder="＋ Nueva etapa" onkeydown="if(event.key==='Enter')planOnAdd('__area__',this)"></td><td colspan="${nCols - 2}"></td>${carril('')}</tr>` : '';

    const vacio = (model.activities || []).length ? '' : `<div class="pl-vacio">${opts.vacioHtml || 'Aún no hay actividades en este plan.'}</div>`;
    const leyenda = `<div class="pl-ley">
      <span><i class="sw plan"></i>${base ? 'Proyectado' : 'Planeado'}</span><span><i class="sw av"></i>Avance</span><span><i class="sw ok"></i>Completado</span>
      <span><i class="sw late"></i>Atrasado</span>${base ? '<span><i class="sw lb"></i>Línea base</span>' : ''}<span><i class="sw real"></i>Ejecución real</span><span><i class="sw ms"></i>Hito (un solo día)</span>
      <span><i class="sw hoy"></i>Hoy</span><span class="pl-mut">Días hábiles sin fines de semana ni festivos de Colombia${opts.owner ? ', ID morado = ruta crítica' : ''}</span>
    </div>`;
    const deps = [];
    if (opts.lineas !== false || esDeps) (model.activities || []).forEach(a => (a.dependsOnIds || []).forEach(p => deps.push([p, a.id, tipoDep(a, p).t])));
    const tabla = `<style id="pl-colstyle">${cssCols}</style><div class="pl-wrap" id="pl-wrap"><div class="pl-canvas"><table class="pl${esDeps ? ' pl-deps' : ''}">${headF}<tbody>${filas}${addArea}</tbody></table><svg class="pl-links${editable && opts.owner && has('planOnPatch') ? ' editable' : ''}" data-deps='${esc(JSON.stringify(deps))}'></svg></div></div>`;
    const panel = opts.panel ? involucradosHtml(model, opts) : '';
    return `${filtrosHtml(model, opts, gs, cols, base)}<div class="pl-div"></div>${vacio}
      ${panel ? `<div class="pl-layout"><div class="pl-main">${tabla}</div>${panel}</div>` : tabla}
      ${leyenda}${opts.owner ? sueltasHtml(model, gsEt) : ''}`;
  }

  function filaActividad(a, g, today, E, carril, editable, opts, cols, codigo, base) {
    const est = estado(a, today);
    const resp = respDe(a).join(', ');
    const pct = a.pctComplete || 0;
    const ini = a.startDate || a.deadline, fin = a.deadline || a.startDate;
    const dv = desvio(a);
    const tip = esc(`${a._cod}, ${a.name}${ini ? `, ${fCorta(ini)} → ${fCorta(fin)}` : ''}, ${pct}%, ${est}${resp ? ', ' + resp : ''}${a.entregable ? ', Entregable: ' + a.entregable : ''}${a.baselineEnd ? `, Línea base: ${fCorta(a.baselineStart)} → ${fCorta(a.baselineEnd)}` : ''}`);
    let barra = '';
    if (a.baselineStart || a.baselineEnd) {
      const bi = a.baselineStart || a.baselineEnd, bf = a.baselineEnd || a.baselineStart;
      barra += `<span class="pl-lb" style="left:${E.x(bi)}px;width:${Math.max(E.ppd, E.x(addDays(bf, 1)) - E.x(bi))}px" title="Línea base: ${fCorta(bi)} → ${fCorta(bf)}"></span>`;
    }
    if (ini) {
      const x0 = E.x(ini), w = Math.max(E.ppd, E.x(addDays(fin, 1)) - x0);
      const cls = est === 'Completada' ? ' ok' : est === 'Atrasada' ? ' late' : '';
      const click = has('planOnOpen') && opts.owner ? ` onclick="planOnOpen('${a.id}')"` : '';
      // En el editor la barra se corre con el mouse (y sus bordes cambian inicio o fin)
      const mov = editable && opts.owner && has('planOnPatch') ? ' data-mov="1"' : '';
      const tipMov = mov ? esc(', Arrástrala para correrla; sus bordes cambian el inicio o el fin') : '';
      barra += ini === fin
        ? `<span class="pl-ms${cls}" data-id="${a.id}"${mov} style="left:${x0 + E.ppd / 2}px;--c:${g.color}" title="${tip}${tipMov}"${click}></span>`
        : `<span class="pl-b${cls}${w < 34 ? ' mini' : ''}" data-id="${a.id}"${mov} style="left:${x0}px;width:${w}px;--c:${g.color}" title="${tip}${tipMov}"${click}><i style="width:${pct}%"></i>${mov && w >= 30 ? '<b class="pl-bh l"></b><b class="pl-bh r"></b>' : ''}</span>`;
      if (editable && opts.owner && has('planOnPatch') && opts.lineas !== false) {
        barra += `<span class="pl-lk" data-src="${a.id}" style="left:${ini === fin ? x0 + E.ppd / 2 + 8 : x0 + w + 2}px" title="Arrastra hasta otra actividad: «${esc(a.name)}» debe terminar antes de que ella empiece"></span>`;
      }
    }
    if (a.realStart) {
      const rf = a.realEnd || today;
      if (rf >= a.realStart) barra += `<span class="pl-real${a.realEnd ? '' : ' abierta'}" style="left:${E.x(a.realStart)}px;width:${Math.max(E.ppd, E.x(addDays(rf, 1)) - E.x(a.realStart))}px" title="Real: ${fCorta(a.realStart)} → ${a.realEnd ? fCorta(a.realEnd) : 'en curso'}"></span>`;
    }
    if (opts.owner && has('planOnComentario')) {
      const porDia = {};
      ((ultimoModelo && ultimoModelo.notas) || []).filter(n => n.activityId === a.id).forEach(n => { const d = diaDe(n.createdAt); porDia[d] = (porDia[d] || 0) + 1; });
      Object.keys(porDia).forEach(d => {
        if (d < E.ini || d > E.fin) return;
        barra += `<span class="pl-nube" data-cmt="${a.id}" style="left:${E.x(d) + E.ppd / 2}px" title="${porDia[d]} comentario${porDia[d] > 1 ? 's' : ''}, ${fCorta(d)}">${porDia[d] > 1 ? porDia[d] : ''}</span>`;
      });
    }
    const cp = opts.owner && a.critical ? ` style="color:${a.criticaEnRiesgo ? 'var(--cp-late-ink)' : 'var(--cp-ink)'}"` : '';
    const idCell = has('planOnOpen') && opts.owner
      ? `<button class="pl-cod"${cp} onclick="planOnOpen('${a.id}')" title="Abrir detalle (dependencias, notas)">${a._cod}</button>`
      : `<span class="pl-cod">${a._cod}</span>`;
    const inp = (campo, valor, ph, cls) => editable
      ? `<input class="pl-in ${cls || ''}" data-cell="${a.id}:${campo}" value="${esc(valor)}" placeholder="${ph}" title="${esc(valor)}"${campo === 'responsables' ? ' list="dl-personas"' : ''} onchange="planOnPatch('${a.id}',{${campo}:this.value.trim()})">`
      : `<span class="pl-tx ${cls || ''}" title="${esc(valor)}">${esc(valor) || '<span class="pl-mut">—</span>'}</span>`;
    const deps = (a.dependsOnIds || []).filter(id => codigo[id]).map(id => etiquetaDep(a, id, codigo[id])).join(', ');
    const depsTxt = (a.dependsOnIds || []).filter(id => codigo[id]).map(id => { const x = tipoDep(a, id); return textoDep(x.t, x.d, x.u, codigo[id]); }).join(', ');
    const dias = duracionDe(a) || '';
    const pctCell = !cols.full
      ? (editable
        ? `<td class="pl-p corta"><input type="number" min="0" max="100" step="5" class="pl-in pct" data-cell="${a.id}:pct" value="${pct}" onchange="planOnPatch('${a.id}',{pctComplete:Number(this.value)})"><span class="pl-mut">%</span></td>`
        : `<td class="pl-p corta"><b>${pct}%</b></td>`)
      : editable
        ? `<td class="pl-p"><span class="pl-pbar" style="--c:${g.color}"><i style="width:${pct}%"></i></span><input type="number" min="0" max="100" step="5" class="pl-in pct" data-cell="${a.id}:pct" value="${pct}" onchange="planOnPatch('${a.id}',{pctComplete:Number(this.value)})"><span class="pl-mut">%</span></td>`
        : `<td class="pl-p"><span class="pl-pbar" style="--c:${g.color}"><i style="width:${pct}%"></i></span><b>${pct}%</b></td>`;
    // Una propuesta ocupa la columna de estado: quién la hizo y, para el dueño, aceptar / descartar
    const estCell = a.propuesta
      ? `<td class="pl-propc"><span class="pl-prop" title="Propuesta desde el enlace compartido${a.propuestaPor ? ' por ' + esc(a.propuestaPor) : ''}">Propuesta</span>${opts.owner ? `<button class="pl-mini ok" onclick="planOnProposal('${a.id}',true)" title="Aceptar en el plan">✓</button><button class="pl-mini" onclick="planOnProposal('${a.id}',false)" title="Descartar">✕</button>` : (a.propuestaPor ? `<span class="pl-mut">${esc(a.propuestaPor)}</span>` : '')}</td>`
      : `<td class="pl-stc">${estHtml(est)}</td>`;
    const lb = a.baselineStart || a.baselineEnd ? `${fCorta(a.baselineStart)} → ${fCorta(a.baselineEnd)}` : '<span class="pl-mut">nueva</span>';
    // En la vista Gantt el desvío acompaña al fin; en la tabla tiene su columna
    const dvChip = !cols.desvio && dv ? ` ${desvioHtml(dv)}` : '';
    const mueve = editable && opts.owner && opts.agrupar !== 'area';
    return `<tr class="pl-act${a.propuesta ? ' prop' : ''}" style="--c:${g.color}" data-a="${a.id}"${editable && opts.owner ? ` data-row="${a.id}"` : ''}>
      <td class="pl-sk pl-c-id">${mueve ? '<span class="pl-drag" title="Arrastra para mover la fila, clic derecho: más opciones">⠿</span>' : ''}${idCell}</td>
      <td class="pl-sk pl-c-nm"><div class="pl-nmw" title="${esc(a.name + (a.entregable ? ' → ' + a.entregable : '') + (opts.agrupar === 'area' && a._etapa ? ', ' + a._etapa : ''))}">${inp('name', a.name, 'Actividad', 'nm')}${opts.owner && has('planOnDetalle') ? notasTareasBtn(a) : (opts.owner && editable && has('planOnRow') ? accionesFila(a) : '')}</div></td>
      ${editable && opts.owner
        ? `<td class="pl-rs pl-pick" tabindex="0" data-pick="resp" data-act="${a.id}" title="Elegir responsables de la lista de involucrados">${avatares(respDe(a))}<span class="pl-tx rs">${esc(resp) || '<span class="pl-mut">Elegir…</span>'}</span><i class="pl-caret">▾</i></td>`
        : `<td class="pl-rs">${avatares(respDe(a))}<span class="pl-tx rs" title="${esc(resp)}">${esc(resp) || '<span class="pl-mut">—</span>'}</span></td>`}
      ${cols.area ? celdaArea(a, editable && opts.owner) : ''}
      ${cols.entregable ? `<td>${inp('entregable', a.entregable || '', '—', 'en')}</td>` : ''}
      ${cols.base ? `<td class="pl-lbc" title="Congelada: no se mueve">${lb}</td>` : ''}
      ${cols.full ? celdaFecha(a, 'startDate', editable) + celdaFecha(a, 'deadline', editable, est === 'Atrasada' ? ' late' : '')
        : `<td class="pl-tlc">${!a.startDate && !a.deadline && a.duracion ? `<span class="pl-mut${editable ? ' pl-tlv' : ''}" title="Tiene duración pero aún no fechas: ponle inicio, o una precedencia con fecha, y se programa sola"${editable ? fechasAttr(a) : ''}>⏱ ${a.duracion} d, sin fechas</span>` : (editable && !a.propuesta ? (a.startDate || a.deadline ? pildoraRango(a.startDate, a.deadline, today, est, g.color, fechasAttr(a)) : `<button class="pl-tlv"${fechasAttr(a)}>＋ Poner fechas</button>`) : pildoraRango(a.startDate, a.deadline, today, est, g.color, has('planOnOpen') && opts.owner ? ` onclick="planOnOpen('${a.id}')" role="button"` : ''))}${dvChip}${ultimoModelo && ultimoModelo.fechaMeta && a.deadline && a.deadline > ultimoModelo.fechaMeta && est !== 'Completada' ? `<span class="pl-pasa" title="Termina después de la fecha meta (${fCorta(ultimoModelo.fechaMeta)})">⚑</span>` : ''}</td>`}
      ${cols.real ? celdaFecha(a, 'realStart', editable, ' real') + celdaFecha(a, 'realEnd', editable, ' real') : ''}
      ${cols.dias ? (editable
        ? `<td class="pl-n"><input type="number" min="1" max="999" class="pl-in pct dur" data-cell="${a.id}:dur" value="${dias}" placeholder="—" title="Duración en días hábiles. Con inicio, el fin sale solo; sin fechas, queda la duración y se programa al terminar sus precedentes" onchange="Plan.cambiarDuracion('${a.id}',this.value)"></td>`
        : `<td class="pl-n">${dias}</td>`) : ''}
      ${cols.desvio ? `<td>${desvioHtml(dv)}</td>` : ''}
      ${pctCell}
      ${estCell}
      ${cols.deps ? (editable && opts.owner && has('planOnPatch')
        ? `<td class="pl-dp pl-pick" tabindex="0" data-pick="deps" data-act="${a.id}" title="${esc(depsTxt || 'De qué actividades depende y cómo: en serie, empiezan al tiempo, terminan al tiempo, con desfase')}">${deps || '<span class="pl-mut">Elegir…</span>'}<i class="pl-caret">▾</i></td>`
        : `<td class="pl-dp" title="${esc(depsTxt)}">${deps || '<span class="pl-mut">—</span>'}</td>`) : ''}
      ${carril(barra)}
    </tr>`;
  }

  function filaTarea(t, today, E, carril, nCols) {
    const hecha = t.kanbanStatus === 'done', vencida = !hecha && t.dueDate && t.dueDate < today;
    const est = hecha ? '<span class="pl-est Completada">Hecha</span>' : vencida ? '<span class="pl-est Atrasada">Vencida</span>' : t.kanbanStatus === 'doing' ? '<span class="pl-est En-curso">En curso</span>' : '<span class="pl-est Por-iniciar">Por hacer</span>';
    const dot = t.dueDate ? `<span class="pl-tdot${hecha ? ' ok' : vencida ? ' late' : ''}" style="left:${E.x(t.dueDate) + E.ppd / 2}px" title="${esc(t.title)}, ${fCorta(t.dueDate)}"></span>` : '';
    return `<tr class="pl-task${hecha ? ' hecha' : ''}">
      <td class="pl-sk pl-c-id"><button class="pl-chk${hecha ? ' on' : ''}" title="${hecha ? 'Reabrir' : 'Marcar hecha'}" onclick="planOnTask('${hecha ? 'reopen' : 'done'}','${t.id}')"></button></td>
      <td class="pl-sk pl-c-nm"><span class="pl-tt" onclick="planOnTask('open','${t.id}')" title="${esc(t.title)}">↳ ${esc(t.title)}</span><button class="pl-x" title="Desvincular de esta actividad" onclick="planOnTask('unlink','${t.id}')">×</button></td>
      <td colspan="${nCols - 2}">${est}<span class="pl-mut">${t.dueDate ? 'vence ' + fCorta(t.dueDate) : 'sin fecha'}${t.tipoGestion && t.tipoGestion !== 'Propia' ? ', ' + esc(t.tipoGestion) : ''}</span></td>
      ${carril(dot)}
    </tr>`;
  }

  // Tareas del proyecto sin actividad: se vinculan solo a mano
  function sueltasHtml(model, gs) {
    const sueltas = (model.tasks || []).filter(t => !t.activityId && t.kanbanStatus !== 'done');
    const acts = []; gs.forEach(g => g.acts.forEach(a => acts.push(a)));
    if (!sueltas.length || !acts.length) return '';
    const opts = '<option value="">Vincular a…</option>' + acts.map(a => `<option value="${a.id}">${a._cod || ''}, ${esc(a.name)}</option>`).join('');
    return `<details class="pl-sueltas"><summary>Tareas de la iniciativa sin vincular a una actividad <span class="pl-mut">· ${sueltas.length}</span></summary>
      ${sueltas.map(t => `<div class="row"><span class="tt" onclick="planOnTask('open','${t.id}')">${esc(t.title)}${t.dueDate ? ` <span class="pl-mut">· ${fCorta(t.dueDate)}</span>` : ''}</span><select class="pl-sel" onchange="if(this.value)planOnTask('link','${t.id}',this.value)">${opts}</select></div>`).join('')}
    </details>`;
  }

  // Fechas desde la vista Gantt: clic en la píldora del cronograma → recuadro con Inicio y Fin
  const fechasAttr = a => ` data-fechas="${a.id}" data-i="${a.startDate || ''}" data-f="${a.deadline || ''}" data-n="${esc(a.name || '')}" role="button" tabindex="0" title="Clic para cambiar las fechas"`;
  let fpop = null, fpopId = null;
  function cerrarFechas() { if (fpop) fpop.classList.remove('on'); fpopId = null; }
  function abrirFechas(el) {
    const id = el.dataset.fechas;
    if (!fpop) {
      fpop = document.createElement('div'); fpop.className = 'pl-pop pl-fpop'; document.body.appendChild(fpop);
      fpop.addEventListener('change', ev => {
        const k = ev.target.dataset.k; if (!k || !fpopId) return;
        window.planOnPatch(fpopId, { [k]: ev.target.value || null });
        // la hoja se vuelve a dibujar: se leen las fechas como quedaron (las dependencias pueden mover el fin)
        setTimeout(() => { const n = document.querySelector(`[data-fechas="${fpopId}"]`); if (n && fpop) { fpop.querySelector('[data-k=startDate]').value = n.dataset.i; fpop.querySelector('[data-k=deadline]').value = n.dataset.f; fpop.querySelector('.pl-fp-d').textContent = durTxt(n.dataset.i, n.dataset.f); } }, 60);
      });
      fpop.addEventListener('click', ev => {
        if (ev.target.closest('[data-fx]')) return cerrarFechas();
        if (ev.target.closest('[data-fdet]')) { const i = fpopId; cerrarFechas(); return window.planOnDetalle && window.planOnDetalle(i); }
      });
      fpop.addEventListener('keydown', ev => { if (ev.key === 'Escape') cerrarFechas(); });
      document.addEventListener('mousedown', ev => { if (fpopId && !fpop.contains(ev.target) && !ev.target.closest('[data-fechas]')) cerrarFechas(); });
    }
    fpopId = id;
    const i = el.dataset.i, f = el.dataset.f;
    fpop.innerHTML = `<div class="pl-pop-h"><span>Fechas de «${esc(el.dataset.n)}»</span><button data-fx title="Cerrar" aria-label="Cerrar">✕</button></div>
      <div class="pl-fp">
        <label>Inicio<input type="date" data-k="startDate" value="${i}"></label>
        <label>Fin<input type="date" data-k="deadline" value="${f}"></label>
      </div>
      <div class="pl-fp-d">${durTxt(i, f)}</div>
      <div class="pl-pop-n">Se guarda al cambiar la fecha. Si otras actividades dependen de esta, se corren solas.</div>
      ${has('planOnDetalle') ? '<div class="pl-fp-pie"><button data-fdet>Abrir el detalle de la actividad</button></div>' : ''}`;
    fpop.style.visibility = 'hidden'; fpop.classList.add('on');
    ubicar(fpop, el.getBoundingClientRect()); fpop.style.visibility = '';
    const foco = fpop.querySelector(i ? '[data-k=deadline]' : '[data-k=startDate]'); if (foco) foco.focus();
  }
  const durTxt = (i, f) => (i && f && f >= i ? `Duración: ${diasHabiles(i, f)} días hábiles` : i && f ? 'El fin quedó antes del inicio: revíselo' : 'Sin ' + (!i && !f ? 'fechas' : !i ? 'inicio' : 'fin'));
  document.addEventListener('click', ev => { const el = ev.target.closest && ev.target.closest('[data-fechas]'); if (el) { ev.preventDefault(); abrirFechas(el); } });
  document.addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.dataset && ev.target.dataset.fechas) { ev.preventDefault(); abrirFechas(ev.target); } });

  // Selector de fecha: abre el calendario nativo sin ocupar espacio en la fila
  function pickDate(btn, id, campo) {
    const r = btn.getBoundingClientRect();
    const inp = document.createElement('input');
    inp.type = 'date';
    inp.value = btn.dataset.v || '';
    inp.className = 'pl-picker';
    inp.style.left = r.left + 'px';
    inp.style.top = r.bottom + 'px';
    document.body.appendChild(inp);
    let hecho = false;
    const cerrar = () => { if (!hecho) { hecho = true; setTimeout(() => inp.remove(), 0); } };
    inp.addEventListener('change', () => {
      const v = inp.value || null;
      cerrar();
      if (v !== (btn.dataset.v || null)) window.planOnPatch(id, { [campo]: v });
    });
    inp.addEventListener('blur', () => setTimeout(cerrar, 200));
    inp.focus();
    try { inp.showPicker(); } catch (e) { inp.classList.add('visible'); }
  }

  document.addEventListener('mousedown', ev => {
    const d = document.querySelector('[data-pl-ddp]'); if (!d || !window.planSetOpt) return;
    if (d.contains(ev.target) || (ev.target.closest && ev.target.closest('.pl-bar-r'))) return;
    window.planSetOpt('verCols', false); window.planSetOpt('verOpciones', false);
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && document.querySelector('[data-pl-ddp]') && window.planSetOpt) { window.planSetOpt('verCols', false); window.planSetOpt('verOpciones', false); } });
  window.Plan = {
    render, estado, pickDate, duracionDe, tipoDep, etiquetaDep, textoDep, desfasePara, leerDeps, aplicarLocal, adelantar, cascada, colorDe, respDe, norm, fCorta, dibujarLineas, cambiarDuracion, areasActividad,
    etapas, ordenSecciones, nube, medirAjuste, anchoAjuste, enfocar, pintarComentarios: pintarPop,
    filtros: () => ultFiltros,
    // La vista Tabla del editor no pasa por render(): le presta su modelo a la nubecita
    usarModelo(m) { ultimoModelo = m; },
    // Ancho extra que tomó la columna «Actividad» (para que la escala «Todo» siga cabiendo)
    extraNombre: () => (anchoNm == null ? 0 : anchoNm - NM_DEF),
    cal: { esHabil, habilDesde, finHabil, diasHabiles, sumarHabiles, difHabiles, moverRango },
    colores: AREA_COLORS,
    // Preferencias por persona (se guardan en el navegador)
    opciones(clave, base) {
      let o = Object.assign({ vista: 'gantt', zoom: 'semana', agrupar: 'etapa', grupo: null, resp: '', tareas: true, cols: { entregable: true, real: true, deps: true } }, base || {});
      try { const g = JSON.parse(localStorage.getItem(clave) || 'null'); if (g) { o = Object.assign(o, g, { cols: Object.assign({}, o.cols, g.cols || {}) }); } } catch (e) {}
      if (o.vista === 'deps') o.vista = 'gantt'; // la vista «Dependencias» ya no existe: las flechas se editan en el plan
      return o;
    },
    guardar(clave, o) { try { localStorage.setItem(clave, JSON.stringify({ vista: o.vista, zoom: o.zoom, agrupar: o.agrupar, panel: o.panel, lineas: o.lineas, tareas: o.tareas, cols: o.cols, colsVis: o.colsVis })); } catch (e) {} },
    cambiar(o, k, v) {
      if (k === 'col') o.cols[v] = !o.cols[v];
      else if (k === 'colvis') {
        const [ck, on] = String(v).split(':'), vk = o.vista === 'tabla' ? 'tabla' : o.vista === 'deps' ? 'deps' : 'gantt';
        o.colsVis = o.colsVis || {}; o.colsVis[vk] = Object.assign({}, o.colsVis[vk], { [ck]: on === '1' });
      }
      else if (k === 'vista') o.vista = v === 'deps' ? 'gantt' : v;
      else if (k === 'anchosReset') { anchosCol = {}; guardarAnchos(); }
      else if (k === 'agrupar') { o.agrupar = v; o.grupo = null; o.plegadas = []; }
      else if (k === 'soloEtapas') o.plegadas = v ? '*' : [];
      else if (k === 'plegar') {
        // Contraer / expandir una etapa (si estaban todas contraídas, se abre solo esa)
        let l = o.plegadas === '*' ? ultimasClaves.slice() : (Array.isArray(o.plegadas) ? o.plegadas.slice() : []);
        l = l.includes(v) ? l.filter(x => x !== v) : [...l, v];
        o.plegadas = l;
      }
      else o[k] = v;
      return o;
    },
  };
})();
