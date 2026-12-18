/* ============================================================
   AGENTE «Pregúntele al portafolio»
   Botón siempre a mano (abajo a la derecha) que abre una ventana de chat.
   Responde con Claude desde el servidor (/api/agente) usando solo lo que
   esta persona puede ver: el resumen se arma aquí con sus propios datos.
   ============================================================ */
'use strict';
(function () {
  const { esc } = App;
  let hist = []; try { hist = JSON.parse(sessionStorage.getItem('pf.agente') || '[]'); } catch (e) { hist = []; }
  const guardar = () => { try { sessionStorage.setItem('pf.agente', JSON.stringify(hist.slice(-20))); } catch (e) {} };
  let ocupado = false, win = null;

  // Figura del agente, en puntos gris oscuro y gris claro (el amarillo solo como acento). Dos variantes:
  //  · «galaxia»: un sistema de puntos en espiral con órbitas, que gira en perspectiva.
  //  · «neuronas»: una nube de conocimiento con forma de cerebro: neuronas unidas por conexiones con impulsos que viajan.
  // Esperando: gira despacio y cada tanto forma el logo de Amarilo (trazo delgado). Al escribir: se acelera y se
  // encienden más impulsos. Al pensar: los puntos forman un círculo en órbita y alternan con el logo.
  const Mente = (() => {
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let modo = 'espera', raf = 0, energia = 0, desde = 0, forma = 'base', P = null, E = null;
    let variante = 'neuronas'; // elegida: la nube de neuronas (la galaxia queda solo como alternativa en el código)
    const t0 = performance.now(), TAU = Math.PI * 2;
    // El logo de Amarilo con trazo delgado: una escuadra arriba-izquierda y otra abajo-derecha
    const G = 0.075, enLogo = (x, y) => (x >= -0.6 && x <= -0.6 + G && y >= -0.2 && y <= 0.6) || (x >= -0.6 && x <= 0.42 && y >= 0.6 - G && y <= 0.6) || (x >= 0.6 - G && x <= 0.6 && y >= -0.6 && y <= 0.2) || (x >= -0.42 && x <= 0.6 && y >= -0.6 && y <= -0.6 + G);
    function preparar() {
      if (P) return true;
      let s = 23; const azar = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      const gauss = () => { let u = 0, v = 0; while (!u) u = azar(); while (!v) v = azar(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); };
      const N = 5200, logo = [];
      for (let y = 0.6; y >= -0.6; y -= 0.014) for (let x = -0.6; x <= 0.6; x += 0.014) if (enLogo(x, y)) logo.push([x, y]);
      // tono de cada punto: 45 % gris oscuro, 52 % gris claro, 3 % amarillo
      const tono = () => { const r = azar(); return r < 0.03 ? 2 : r < 0.48 ? 0 : 1; };
      const base = i => { const q = logo[i % logo.length]; return { tam: 0.45 + azar() * 1.0, tono: tono(), ph: azar() * TAU, ra: azar() * TAU, rr: 0.84 + gauss() * 0.03, rh: gauss() * 0.025, lx: q[0], ly: q[1], enL: i < logo.length, x: 0, y: 0, z: 0, vis: 1 }; };
      if (variante === 'galaxia') {
        P = Array.from({ length: N }, (_, i) => {
          const p = base(i), nucleo = i < N * 0.12, orbita = !nucleo && i < N * 0.3;
          if (nucleo) { p.r = Math.abs(gauss()) * 0.12; p.a = azar() * TAU; p.h = gauss() * 0.05; }
          else if (orbita) { const k = i % 3; p.r = [0.42, 0.66, 0.92][k] + gauss() * 0.006; p.a = azar() * TAU; p.h = gauss() * 0.006; p.orb = true; p.tam *= 0.7; }
          else { const br = i % 2; p.r = 0.14 + Math.pow(azar(), 0.8) * 0.9; p.a = br * Math.PI + p.r * 3.6 + gauss() * 0.28 / (0.5 + p.r); p.h = gauss() * 0.025 * (1.1 - p.r); }
          return p;
        });
        // «planetas»: algunos puntos de las órbitas más grandes y oscuros
        P.filter(p => p.orb).slice(0, 7).forEach((p, k) => { p.tam = 3.2 - k * 0.2; p.tono = k === 2 ? 2 : 0; p.planeta = true; });
        E = null;
      } else {
        // nube con forma de cerebro: dos hemisferios (vista de frente y algo de lado), neuronas y conexiones
        const enCerebro = (x, y, z) => { const h = (cx) => ((x - cx) / 0.46) ** 2 + ((y - 0.02) / 0.5) ** 2 + (z / 0.66) ** 2; return Math.min(h(-0.26), h(0.26)) < 1 && Math.abs(x) > 0.025; };
        const nodos = []; while (nodos.length < 95) { const x = (azar() - 0.5) * 1.5, y = (azar() - 0.5) * 1.1, z = (azar() - 0.5) * 1.4; if (enCerebro(x, y, z)) nodos.push([x, y, z]); }
        const aristas = [];
        nodos.forEach((a, i) => { nodos.map((b, j) => [j, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])]).filter(([j, d]) => j !== i && d < 0.42).sort((u, v) => u[1] - v[1]).slice(0, 3).forEach(([j]) => { if (!aristas.some(e => (e[0] === i && e[1] === j) || (e[0] === j && e[1] === i))) aristas.push([i, j]); }); });
        const pts = [];
        nodos.forEach((n, k) => { for (let m = 0; m < 20; m++) pts.push({ n: [n[0] + gauss() * 0.02, n[1] + gauss() * 0.02, n[2] + gauss() * 0.02], nodo: k }); });
        aristas.forEach(([i, j]) => { const a = nodos[i], b = nodos[j], d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), m = Math.max(4, Math.round(d / 0.016)); for (let k = 1; k < m; k++) { const f = k / m; pts.push({ n: [a[0] + (b[0] - a[0]) * f + gauss() * 0.004, a[1] + (b[1] - a[1]) * f + gauss() * 0.004, a[2] + (b[2] - a[2]) * f + gauss() * 0.004], via: true }); } });
        while (pts.length < N) { const x = (azar() - 0.5) * 1.5, y = (azar() - 0.5) * 1.1, z = (azar() - 0.5) * 1.4; if (enCerebro(x, y, z)) pts.push({ n: [x, y, z], polvo: true }); }
        P = pts.slice(0, N).map((q, i) => Object.assign(base(i), q, q.via ? { tam: 0.62, tono: azar() < 0.6 ? 0 : 1 } : q.polvo ? { tam: 0.3 + azar() * 0.4, tono: 1 } : { tam: 0.7 + azar() * 0.9 }));
        E = { nodos, aristas, pulsos: Array.from({ length: 70 }, () => ({ e: Math.floor(azar() * aristas.length), f: azar(), v: 0.25 + azar() * 0.5, am: azar() < 0.2 })) };
      }
      return true;
    }
    function elegir(t) {
      const ciclo = modo === 'piensa' ? [['circulo', 2.6], ['logo', 1.5]] : [['base', 8], ['logo', 2.4]];
      const tot = ciclo.reduce((a, c) => a + c[1], 0); let x = ((t - desde) % tot + tot) % tot;
      for (const [f, d] of ciclo) { if (x < d) return f; x -= d; }
      return ciclo[0][0];
    }
    function cuadro(cv, t, dt) {
      const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
      if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; }
      const W = cv.width, H = cv.height; if (!W || !H) return;
      const g = cv.getContext('2d'), osc = document.documentElement.getAttribute('data-theme') === 'dark';
      g.clearRect(0, 0, W, H);
      const esc = Math.min(W, H) * (variante === 'neuronas' && forma === 'base' ? 0.6 : 0.44), ox = W / 2, oy = H / 2, foco = 3.6;
      const COL = osc ? ['232,229,240', '140,136,156', '255,201,0'] : ['58,55,68', '168,165,178', '232,184,0'];
      const lotes = new Map(), punto = (x, y, r, c, a) => { const k = c + '|' + (Math.round(Math.min(1, a) * 20) / 20); let p = lotes.get(k); if (!p) { p = new Path2D(); lotes.set(k, p); } p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); };
      // vista: la galaxia inclinada y girando; el cerebro girando despacio sobre su eje vertical
      const gal = variante === 'galaxia', incl = gal ? 1.08 + Math.sin(t * 0.17) * 0.1 : 0.22 + Math.sin(t * 0.2) * 0.08;
      const yaw = gal ? t * 0.04 : t * 0.22 + giroExtra, ci = Math.cos(incl), si = Math.sin(incl), cy = Math.cos(yaw), sy = Math.sin(yaw);
      const vista = (X, Y, Z) => { const x1 = X * cy + Z * sy, z1 = -X * sy + Z * cy; return gal ? [x1, Y * ci - z1 * si, Y * si + z1 * ci] : [x1, Y, z1]; };
      const cabeza = (t * 2.3) % TAU, vel = 0.16 * (1 + energia * 2.5);
      for (const p of P) {
        let x, y, z, vis = 1, brillo = 0;
        if (forma === 'logo') { x = p.lx; y = p.ly; z = 0; vis = p.enL ? 1 : 0; }
        else if (forma === 'circulo') { const a = p.ra + t * 0.85; x = Math.cos(a) * p.rr; y = Math.sin(a) * p.rr; z = p.rh; brillo = Math.exp(-(((cabeza - a) % TAU + TAU) % TAU) * 1.5); }
        else if (gal) {
          const a = p.a + t * (p.orb ? vel * 0.6 / (0.3 + p.r) : vel / (0.25 + p.r)), r = p.r * (1 - energia * 0.07 * Math.sin(p.r * 11 - t * 9));
          [x, y, z] = vista(Math.cos(a) * r, p.h, Math.sin(a) * r);
        } else {
          const lat = 1 + Math.sin(t * 1.2 + (p.n[1] * 3)) * 0.012 + energia * 0.03 * Math.sin(t * 8 + p.ph);
          [x, y, z] = vista(p.n[0] * lat, p.n[1] * lat, p.n[2] * lat);
          { const c2 = Math.cos(incl), s2 = Math.sin(incl), yy = y * c2 - z * s2, zz = y * s2 + z * c2; y = yy; z = zz; }
        }
        const v = reduce ? 1 : forma === 'base' && p.vis > 0.95 && Math.abs(x - p.x) < 0.2 ? 0.35 : 0.075; p.x += (x - p.x) * v; p.y += (y - p.y) * v; p.z += (z - p.z) * v; p.vis += (vis - p.vis) * v;
        if (p.vis < 0.04) continue;
        const k = foco / (foco - p.z), sx = ox + p.x * esc * k, sy2 = oy - p.y * esc * k;
        const prof = forma === 'logo' ? 1 : Math.max(0.3, Math.min(1, 0.65 + p.z * 0.5));
        const tono = forma === 'logo' ? (p.ph < 1.8 ? 2 : 0) : brillo > 0.5 ? 2 : p.tono;
        const r = (forma === 'logo' ? 1.15 : p.tam) * (1 + brillo * 0.7) * esc / 240 * k;
        const tw = 0.8 + 0.2 * Math.sin(t * 2.1 + p.ph);
        punto(sx, sy2, r, COL[tono], (tono === 1 ? 0.6 : 0.88) * prof * tw * p.vis + brillo * 0.2);
      }
      // impulsos que viajan por las conexiones (más al escribir)
      if (E && forma === 'base') {
        const activos = Math.round(18 + energia * 52);
        E.pulsos.slice(0, activos).forEach(q => {
          q.f += dt * q.v * (1 + energia * 2); if (q.f >= 1) { q.f = 0; q.e = Math.floor(Math.random() * E.aristas.length); }
          const [i, j] = E.aristas[q.e], a = E.nodos[i], b = E.nodos[j];
          let [x, y, z] = vista(a[0] + (b[0] - a[0]) * q.f, a[1] + (b[1] - a[1]) * q.f, a[2] + (b[2] - a[2]) * q.f);
          const c2 = Math.cos(incl), s2 = Math.sin(incl), yy = y * c2 - z * s2, zz = y * s2 + z * c2;
          const k = foco / (foco - zz);
          punto(ox + x * esc * k, oy - yy * esc * k, esc / 130 * k, q.am ? COL[2] : COL[0], 0.95);
        });
      }
      lotes.forEach((pth, llave) => { const [c, a] = llave.split('|'); g.fillStyle = `rgba(${c},${a})`; g.fill(pth); });
    }
    let ult = 0, giroExtra = 0;
    function ciclo() {
      raf = 0; const cvs = document.querySelectorAll('.ag-win canvas.ag-mente'); if (!cvs.length || !preparar()) return;
      const ahora = performance.now(), t = reduce ? 0 : (ahora - t0) / 1000, dt = Math.min(0.05, ult ? (ahora - ult) / 1000 : 0.016); ult = ahora;
      energia *= 0.97; giroExtra += dt * energia * 0.9; forma = reduce ? (modo === 'piensa' ? 'circulo' : 'base') : elegir(t);
      cvs.forEach(cv => cuadro(cv, t, dt));
      if (!reduce) raf = requestAnimationFrame(ciclo);
    }
    const andar = () => { if (!raf) raf = requestAnimationFrame(ciclo); };
    return {
      modo: m => { if (m !== modo) { modo = m; desde = (performance.now() - t0) / 1000; } andar(); },
      excitar: () => { energia = Math.min(1, energia + 0.35); if (modo === 'espera' && forma === 'logo') desde = (performance.now() - t0) / 1000; andar(); },
      andar, parar: () => { if (raf) cancelAnimationFrame(raf); raf = 0; },
    };
  })();

  const m = v => (v ? App.moneyShort(v) : '$0');
  // Resumen del portafolio que la persona puede ver (un invitado solo recibe sus iniciativas)
  /* ---------- Alcance: de qué es la consulta ----------
     En la página de una iniciativa, el agente lee solo esa iniciativa (rápido y con pocos tokens); en las demás páginas, todo el portafolio.
     «fijo» lo cambia la persona: 'todo' (todo el portafolio aunque esté en una iniciativa) o { pid } («hacerlo desde aquí»). Al cambiar de página vuelve a seguir la página. */
  let fijo = null;
  const SECC = { cronograma: 'Cronograma', caso: 'Caso de negocio', riesgos: 'Riesgos', valor: 'Captura y OKR', info: 'Información general' };
  function alcance() {
    const m0 = /^#\/proyectos\/([^/?]+)(?:\/([a-z]+))?/.exec(location.hash), enPag = m0 && App.byId('projects', decodeURIComponent(m0[1]));
    if (fijo === 'todo') return { tipo: 'todo', enPag: !!enPag };
    const p = fijo && fijo.pid ? App.byId('projects', fijo.pid) : enPag;
    if (!p) return { tipo: 'todo', enPag: false };
    const sec = fijo && fijo.pid ? '' : (m0[2] && SECC[m0[2]] ? m0[2] : '');
    return { tipo: 'iniciativa', pid: p.id, nombre: App.projectName(p), sec, seccion: SECC[sec] || '', enPag: !!enPag, aqui: !!(fijo && fijo.pid) };
  }
  function contexto(alc) {
    alc = alc || alcance();
    if (alc.tipo === 'iniciativa') return contextoIniciativa(alc);
    const Y = +App.d.today().slice(0, 4), ec = App.estadoCol(), L = [];
    let D = null; try { D = App.Dash.datos({ anio: Y, estado: '', tipo: '', alcance: 'todos' }); } catch (e) { D = null; }
    const filas = new Map(D ? D.filas.map(f => [f.p.id, f]) : []);
    const ps = App.projectsSorted().filter(p => !App.esEjemplo(p));
    if (D) L.push(`Totales ${Y} (aproximados): capturado ${m(D.captadoY)}; proyectado en el año ${m(D.proyectadoY)}. Iniciativas: ${ps.length}.`);
    for (const p of ps) L.push(bloque(p, filas.get(p.id), Y));
    return contextoResto(L, ps, null);
  }
  // Solo la iniciativa de la página: su ficha, su cronograma, su caso y la lista corta de las demás (solo nombres, para reconocerlas)
  function contextoIniciativa(alc) {
    const p = App.byId('projects', alc.pid), Y = +App.d.today().slice(0, 4);
    let f = null; try { const D = App.Dash.datos({ anio: Y, estado: '', tipo: '', alcance: 'todos' }); f = D.filas.find(x => x.p.id === p.id) || null; } catch (e) { f = null; }
    const ec = App.estadoCol(), otras = App.projectsSorted().filter(x => !App.esEjemplo(x) && x.id !== p.id);
    const L = [`ALCANCE DE ESTA CONSULTA: solo la iniciativa «${App.projectName(p)}»${alc.seccion ? ', página ' + alc.seccion : ''}. No hay datos de las demás iniciativas.`, bloque(p, f, Y)];
    L.push('Otras iniciativas del portafolio (solo nombre y fase; sus datos no están en esta consulta): ' + otras.map(x => `${x.id} · ${App.projectName(x)}${ec ? ' (' + ((x.props || {})[ec.id] || 'sin fase') + ')' : ''}`).join(' | '));
    return contextoResto(L, [p], { p, sec: alc.sec });
  }
  // Ficha resumida de una iniciativa: fase, cronograma, caso, valor, riesgos, novedades e información general
  function bloque(p, f, Y) {
    const ec = App.estadoCol(), prop = (id) => { const v = (p.props || {})[id]; return Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v); };
    {
      const pl = App.planOf(p.id), caso = App.caseOf(p.id), rr = App.Riesgos ? App.Riesgos.resumen(p) : null;
      const o = [`## id=${p.id} · ${App.projectName(p)}`];
      o.push([`fase: ${ec ? prop(ec.id) || 'sin fase' : '—'}`, prop('tipo_valor') && `tipo de valor: ${prop('tipo_valor')}`, prop('revision_dgv') && `revisión DGV: ${prop('revision_dgv')}`,
        prop('habilitadores') && `habilitadores: ${prop('habilitadores')}`, prop('realizadores') && `realizadores: ${prop('realizadores')}`].filter(Boolean).join('; '));
      if (p.frase) o.push('qué es: ' + p.frase);
      o.push(pl.acts.length ? `cronograma: ${pl.acts.length} actividades, avance ${pl.avance} %, ${pl.atrasadas || 0} atrasadas${pl.fin ? ', termina ' + pl.fin : ''}` : 'cronograma: sin actividades');
      const vc = Number((p.props || {}).valor_crear) || 0, dos = caso && App.Avance && window.Finanzas ? App.Avance.dosAnios(Finanzas.calc(caso)) : 0;
      o.push([vc ? `valor a crear/capturar (Notion): ${m(vc)}` : '', caso ? `caso de negocio${caso.origen === 'ice' ? ' preliminar (desde el ICE)' : ''}${dos ? ': ' + m(dos) + ' a dos años' : ''}` : 'sin caso de negocio',
        f ? `capturado ${Y} aprox.: ${m(f.cap)}` : '', f && f.desde ? `capturando desde ${f.desde}` : '', App.iceOf(p) != null ? `ICE ${App.num(App.iceOf(p), 1)}` : ''].filter(Boolean).join('; '));
      if (rr && rr.n) o.push(`riesgos abiertos: ${rr.n} (${rr.criticos} críticos, ${rr.altos} altos): ` + App.Riesgos.lista(p).filter(r => r.estado !== 'Cerrado').sort((a, b) => App.Riesgos.actual(b) - App.Riesgos.actual(a)).map(r => `${r.titulo || 'sin título'} (nivel ${App.Riesgos.actual(r) || 'sin evaluar'}${r.dueno ? ', dueño ' + r.dueno : ''})`).join(' | '));
      const nv = App.Novedades ? App.Novedades.lista(p.id).slice(0, 40) : [];
      const actN = id => { const x = id && App.byId('activities', id); return x ? ` [sobre la actividad «${x.name}», a:${String(x.id).slice(0, 8)}]` : ''; };
      if (nv.length) o.push('novedades y comentarios generales de la iniciativa (de la más reciente a la más antigua): ' + nv.map(n => `${n.fecha} ${App.Novedades.TIPOS[n.tipo] || ''}: ${n.texto}${n.tipo === 'auto' ? '' : ' (' + (n.autor || '') + ')'}${actN(n.activity_id)}`).join(' || '));
      // Información general: todos los campos con contenido, con el nombre de su columna
      const campos = App.S.columns.filter(c => c.type !== 'title').map(c => [c.name, prop(c.id)]).filter(([, v]) => v && v !== 'false').map(([n, v]) => `${n}: ${v.slice(0, 400)}`);
      if (campos.length) o.push('información general: ' + campos.join('; '));
      if (p.aprendizajes) o.push('aprendizajes: ' + String(p.aprendizajes).slice(0, 800));
      const ses = App.S.sessions.filter(s => (s.proyectos || []).includes(p.id) && s.fecha >= App.d.today() && s.estado !== 'Cancelada').map(s => s.fecha).sort()[0];
      if (ses) o.push('próximo comité: ' + ses);
      return o.join('\n');
    }
  }
  // det = { p, sec }: la iniciativa con todo el detalle para cambiarla (ids de actividades y libro del caso)
  function contextoResto(L, ps, det) {
    const prox = App.S.sessions.filter(s => s.fecha >= App.d.today() && s.estado !== 'Cancelada').sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 6);
    if (prox.length) L.push('Próximos comités: ' + prox.map(s => `${s.fecha} ${App.Agenda ? App.Agenda.tituloOf(s) : 'Comité'} (${(s.proyectos || []).length} iniciativas)`).join('; '));
    // Columnas del portafolio (para cambiar campos de una iniciativa)
    L.push('Columnas del portafolio (id: nombre, tipo, opciones): ' + App.S.columns.filter(c => c.type !== 'title').map(c => `${c.id}: ${c.name}, ${c.type}${(c.options || []).length ? ', opciones: ' + c.options.slice(0, 20).map(o => o.name).join(' / ') : ''}`).join(' || '));
    // La iniciativa abierta en pantalla: su libro del caso (celdas con fórmulas y resultados) y su cronograma (con ids)
    // Cronogramas completos de todas las iniciativas: cada actividad con su referencia corta (a:xxxxxxxx) para citarla como fuente
    const hoyC = App.d.today();
    const estadoAct = x => (x.avance || 0) >= 100 ? 'completada' : x.fin && x.fin < hoyC ? 'atrasada' : x.inicio && x.inicio <= hoyC ? 'en curso' : 'por iniciar';
    const crono = ps.map(p => {
      const acts = App.actsOf(p.id); if (!acts.length) return '';
      const secs = (App.S.sections || []).filter(x => x.project_id === p.id), sec = new Map(secs.map(x => [x.id, x]));
      const ruta = id => { const r = []; let x = sec.get(id), k = 0; while (x && k++ < 5) { r.unshift(x.name); x = sec.get(x.parent_id); } return r.join(' › '); };
      const orden = new Map(secs.slice().sort((a, b) => (a.position || 0) - (b.position || 0)).map((x, i) => [x.id, i]));
      const ls = acts.slice().sort((a, b) => (orden.get(a.section_id) ?? 999) - (orden.get(b.section_id) ?? 999) || (a.position || 0) - (b.position || 0))
        .map(x => `- [a:${String(x.id).slice(0, 8)}] ${ruta(x.section_id) ? ruta(x.section_id) + ' › ' : ''}${x.name || 'sin nombre'} | ${x.inicio || '¿?'} → ${x.fin || '¿?'} | ${x.avance || 0} % | ${estadoAct(x)}${x.hito ? ' | HITO' : ''}${x.responsable ? ' | resp.: ' + x.responsable : ''}${x.entregable ? ' | entregable: ' + x.entregable : ''}${x.real_fin ? ' | terminó: ' + x.real_fin : ''}${x.notas ? ' | notas: ' + String(x.notas).slice(0, 300) : ''}${(x.comentarios || []).length ? ' | comentarios (nubecita): ' + x.comentarios.slice().sort((u, v) => String(u.createdAt).localeCompare(String(v.createdAt))).slice(-15).map(n => `${String(n.createdAt || '').slice(0, 10)} ${n.autor || ''}: ${String(n.texto || '').replace(/\s+/g, ' ').slice(0, 400)}`).join(' // ') : ''}`);
      return `## Cronograma de id=${p.id} · ${App.projectName(p)}${p.fecha_meta ? ' (fecha meta ' + p.fecha_meta + ')' : ''}\n` + ls.join('\n');
    }).filter(Boolean);
    if (crono.length) L.push('# CRONOGRAMAS DETALLADOS (actividad | inicio → fin | avance | estado | hito | responsable | entregable | notas | comentarios de la nubecita)\n' + crono.join('\n\n'));
    const abierta = det && det.p;
    if (abierta) {
      L.push(`# INICIATIVA CON DETALLE PARA CAMBIOS: id=${abierta.id} · ${App.projectName(abierta)}`);
      const caso = App.caseOf(abierta.id);
      // en la página del cronograma no hace falta el libro del caso, y en la del caso no hacen falta los ids del cronograma
      if (caso && det.sec !== 'cronograma') { try { L.push('## Libro del caso de negocio (dirección=contenido → resultado)\n' + libroTexto(caso)); } catch (e) {} }
      const secs = (App.S.sections || []).filter(x => x.project_id === abierta.id).sort((a, b) => (a.position || 0) - (b.position || 0));
      const acts = App.actsOf(abierta.id).slice().sort((a, b) => (a.position || 0) - (b.position || 0));
      if (det.sec !== 'caso' && (secs.length || acts.length)) L.push('## Cronograma (con ids para cambiarlo)\nEtapas: ' + secs.map(x => `${x.id}=${x.name}`).join(' | ') + '\nActividades (id | etapa | nombre | inicio | fin | avance | responsable):\n' + acts.map(a => [a.id, a.section_id || '', a.name || '', a.inicio || '', a.fin || '', (a.avance || 0) + '%', a.responsable || ''].join(' | ')).join('\n'));
      // Riesgos con su id (para editarlos) y la captura registrada por mes y categoría
      const rk = App.Riesgos ? App.Riesgos.lista(abierta) : [];
      L.push('## Riesgos (id | título | categoría | estado | probabilidad×impacto | área | vínculo)\n' + (rk.length ? rk.map(r => [r.id, r.titulo || '', r.categoria || '', r.estado || 'Abierto', `${r.p || 0}×${r.i || 0}`, r.area || '', r.vinculo || 'general'].join(' | ')).join('\n') : 'sin riesgos'));
      if (caso) { const cats = [...new Set((caso.flujos || []).filter(x => x.tipo === 'beneficio').map(x => App.catOf ? App.catOf(x) : x.categoria).filter(Boolean))];
        L.push(`## Captura de valor: categorías del caso: ${cats.join(', ') || 'ahorro'}. Registrado (mes | categoría | valor): ` + ((caso.captado || []).slice().sort((a, b) => String(a.mes).localeCompare(b.mes)).map(x => `${x.mes} | ${x.categoria} | ${x.valor}`).join('; ') || 'nada')); }
      L.push('Hojas del libro del caso (para [[ver:id/caso/h:…]]): Resumen' + (caso && caso.libro && Array.isArray(caso.libro.hojas) ? ', ' + caso.libro.hojas.map(h => h.nombre).join(', ') : ''));
    } else L.push('Consulta sobre todo el portafolio: aquí no están los ids de las actividades ni el libro de ningún caso. Para cambiar un cronograma o un caso, ofrezca abrir su página o hacerlo desde aquí.');
    return L.join('\n\n').slice(0, 340000);
  }

  const numTxt = v => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v));
  function libroTexto(c) {
    const lb = c.libro && Array.isArray(c.libro.hojas) && c.libro.hojas.length ? c.libro : App.LibroUI.desdeFlujos(c), E = App.Libro.crear(lb), out = [];
    lb.hojas.forEach((h, hi) => {
      out.push(`### Hoja «${h.nombre}»${lb.flujo && lb.flujo.hoja === hi ? ' (es la hoja del flujo: las filas con «flujo:» alimentan el valor del sitio)' : ''}`);
      h.filas.forEach((f, r) => {
        const cs = (f.c || []).map((v, k) => (v === '' || v == null ? '' : `${App.Libro.dir(r, k)}=${typeof v === 'string' && v[0] === '=' ? v + ' → ' + numTxt(E.val(hi, r, k)) : typeof v === 'number' ? numTxt(v) : JSON.stringify(v)}`)).filter(Boolean);
        if (cs.length) out.push(`fila ${r + 1} [${f.t}${f.n ? ', ' + f.n : ''}${f.rol ? ', flujo: ' + f.rol : ''}]: ${cs.join(' | ')}`);
      });
    });
    return out.join('\n');
  }

  /* ---------- Cambios propuestos por el agente (solo administradores; se aplican con su clic) ---------- */
  const apiAg = (m, u, b) => fetch(u, { method: m, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Portafolio': '1', 'X-Agente': '1' }, body: JSON.stringify(b) })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Error ' + r.status); return j; });
  const nomP = id => { const p = App.byId('projects', id); return p ? App.projectName(p) : 'iniciativa desconocida'; };
  const CAMPOS_ACT = ['name', 'inicio', 'fin', 'avance', 'responsable', 'section_id', 'hito', 'entregable', 'notas'];
  const copia = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const CAMPOS_RK = ['titulo', 'categoria', 'vinculo', 'area', 'respuesta', 'estado', 'p', 'i'];
  // Aplica los cambios elegidos. Antes guarda cómo estaba todo (prop.undo) para que «Deshacer» lo devuelva tal cual.
  async function aplicarCambios(prop) {
    const sel = prop.cambios.map((c, k) => ({ c, k })).filter(x => prop.sel[x.k] !== false);
    const libros = new Map(), plan = new Map(), props = new Map(), riesgos = new Map(), capt = new Map(), res = prop.res = {};
    const U = { casos: {}, plan: {}, props: {}, riesgos: {} };
    const fallo = (k, e) => { res[k] = e.message || String(e); };
    const snapCaso = (caso, campo) => { const u = U.casos[caso.id] || (U.casos[caso.id] = {}); if (!(campo in u)) u[campo] = copia(caso[campo] == null ? null : caso[campo]); };
    for (const { c, k } of sel) {
      try {
        const p = App.byId('projects', c.project_id); if (!p) throw new Error('No encontré la iniciativa');
        if (c.tipo === 'celda' || c.tipo === 'insertar_fila' || c.tipo === 'borrar_fila') {
          const caso = App.caseOf(p.id); if (!caso) throw new Error('La iniciativa no tiene caso de negocio');
          let G = libros.get(caso.id);
          if (!G) { snapCaso(caso, 'libro'); snapCaso(caso, 'flujos'); G = { caso, lb: copia(caso.libro && Array.isArray(caso.libro.hojas) && caso.libro.hojas.length ? caso.libro : App.LibroUI.desdeFlujos(caso)), ks: [] }; libros.set(caso.id, G); }
          const h = G.lb.hojas.findIndex(x => App.Libro.norm(x.nombre) === App.Libro.norm(c.hoja || '')); if (h < 0) throw new Error(`No existe la hoja «${c.hoja}»`);
          const F = G.lb.hojas[h].filas;
          if (c.tipo === 'celda') {
            const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,5})$/.exec(String(c.celda || '').trim()); if (!m) throw new Error('Celda inválida: ' + c.celda);
            const r = +m[2] - 1, col = App.Libro.colNum(m[1]);
            while (F.length <= r) F.push({ t: 'vacia', c: [] });
            const f = F[r]; if (f.t === 'vacia') f.t = 'dato'; f.c = f.c || []; while (f.c.length <= col) f.c.push('');
            const v = App.LibroUI.leer(c.valor == null ? '' : String(c.valor), f.n);
            if (typeof v === 'string' && v[0] === '=') App.Libro.arbol(v.slice(1)); // fórmula mal escrita: no se aplica
            f.c[col] = v;
          } else if (c.tipo === 'insertar_fila') {
            const r = Math.max(0, Math.min(F.length, (+c.fila || F.length + 1) - 1));
            App.Libro.insertarFila(G.lb, h, r, F[r] || F[r - 1]);
            const f = F[r]; if (c.tipo_fila) f.t = c.tipo_fila; if (c.formato) f.n = c.formato; if (c.flujo) f.rol = c.flujo;
            if (Array.isArray(c.valores)) f.c = c.valores.map(x => App.LibroUI.leer(x == null ? '' : String(x), f.n));
          } else {
            const r = (+c.fila || 0) - 1; if (r < 0 || r >= F.length) throw new Error('Esa fila no existe');
            App.Libro.eliminarFila(G.lb, h, r);
          }
          G.ks.push(k);
        } else if (c.tipo === 'actividad_editar' || c.tipo === 'actividad_crear') {
          const d = {}; Object.entries(c.campos || {}).forEach(([x, v]) => { if (CAMPOS_ACT.includes(x)) d[x] = v; });
          if (d.avance != null) d.avance = Math.max(0, Math.min(100, Math.round(Number(d.avance) || 0)));
          let lst = plan.get(p.id); if (!lst) { lst = { up: [], ks: [] }; plan.set(p.id, lst); }
          const up = U.plan[p.id] || (U.plan[p.id] = { up: [], rem: [] });
          if (c.tipo === 'actividad_editar') {
            const a = App.byId('activities', c.activity_id); if (!a || a.project_id !== p.id) throw new Error('Esa actividad no es de esta iniciativa');
            if (!up.up.some(x => x.id === a.id)) { const o = { id: a.id }; Object.keys(d).forEach(x => { o[x] = a[x] === undefined ? null : copia(a[x]); }); up.up.push(o); }
            else { const o = up.up.find(x => x.id === a.id); Object.keys(d).forEach(x => { if (!(x in o)) o[x] = a[x] === undefined ? null : copia(a[x]); }); }
            lst.up.push({ id: a.id, ...d });
          } else {
            const secs = (App.S.sections || []).filter(x => x.project_id === p.id).sort((a, b) => (a.position || 0) - (b.position || 0));
            if (!d.section_id) { if (!secs.length) throw new Error('El cronograma no tiene etapas: cree una primero'); d.section_id = secs[secs.length - 1].id; }
            if (!d.name) throw new Error('Falta el nombre de la actividad');
            const pos = App.actsOf(p.id).reduce((mx, a) => Math.max(mx, a.position || 0), 0) + 1 + lst.up.length;
            const nid = App.uid(); lst.up.push({ id: nid, position: pos, ...d }); up.rem.push(nid);
          }
          lst.ks.push(k);
        } else if (c.tipo === 'iniciativa_campo') {
          let o = props.get(p.id); if (!o) { o = { props: {}, top: {}, ks: [] }; props.set(p.id, o); }
          const u = U.props[p.id] || (U.props[p.id] = { props: {}, top: {} });
          if (c.columna === 'frase') { if (!('frase' in u.top)) u.top.frase = p.frase || ''; o.top.frase = String(c.valor || '').slice(0, 500); o.ks.push(k); continue; }
          const col = App.S.columns.find(x => x.id === c.columna); if (!col) throw new Error('No existe la columna ' + c.columna);
          let v = c.valor;
          if (col.type === 'number') v = v === '' || v == null ? null : App.parseNum(String(v));
          else if (col.type === 'multi' || col.type === 'people') v = Array.isArray(v) ? v : String(v || '').split(',').map(x => x.trim()).filter(Boolean);
          else if (col.type === 'check') v = v === true || /^(s[ií]|true|1|x)$/i.test(String(v));
          else v = v == null ? '' : String(v);
          if (!(col.id in u.props)) { const a = (p.props || {})[col.id]; u.props[col.id] = a === undefined ? null : copia(a); }
          o.props[col.id] = v; o.ks.push(k);
        } else if (c.tipo === 'riesgo_crear' || c.tipo === 'riesgo_editar') {
          let o = riesgos.get(p.id); if (!o) { if (!U.riesgos[p.id]) U.riesgos[p.id] = copia(p.riesgos || []); o = { l: copia(App.Riesgos ? App.Riesgos.lista(p) : p.riesgos || []), ks: [] }; riesgos.set(p.id, o); }
          const d = {}; Object.entries(c.campos || {}).forEach(([x, v]) => { if (CAMPOS_RK.includes(x)) d[x] = v; });
          ['p', 'i'].forEach(x => { if (d[x] != null) d[x] = Math.max(1, Math.min(5, Math.round(Number(d[x]) || 1))); });
          ['titulo', 'area', 'respuesta', 'vinculo', 'categoria', 'estado'].forEach(x => { if (d[x] != null) d[x] = String(d[x]).slice(0, x === 'respuesta' ? 2000 : 300); });
          if (d.estado && !['Abierto', 'Mitigado', 'Cerrado'].includes(d.estado)) delete d.estado;
          if (c.tipo === 'riesgo_crear') { if (!d.titulo) throw new Error('Falta el título del riesgo');
            o.l.push({ id: App.uid(), titulo: d.titulo, categoria: d.categoria || 'ejecucion', p: d.p || 0, i: d.i || 0, rp: 0, ri: 0, respuesta: d.respuesta || '', acciones: [], estado: 'Abierto', creado: App.d.today(), area: d.area || '', vinculo: d.vinculo || 'general' }); }
          else { const r = o.l.find(x => x.id === c.riesgo_id); if (!r) throw new Error('No encontré ese riesgo'); Object.assign(r, d); }
          o.ks.push(k);
        } else if (c.tipo === 'captura_mes') {
          const caso = App.caseOf(p.id); if (!caso) throw new Error('La iniciativa no tiene caso de negocio');
          const ym = String(c.mes || ''); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw new Error('Mes inválido: ' + ym);
          if (ym > App.d.today().slice(0, 7)) throw new Error('Ese mes aún no llega');
          const cat = String(c.categoria || '').trim(); if (!cat) throw new Error('Falta la categoría');
          const v = Number(c.valor); if (!isFinite(v) || v < 0) throw new Error('Valor inválido');
          let o = capt.get(caso.id); if (!o) { snapCaso(caso, 'captado'); o = { caso, l: copia(caso.captado || []), ks: [] }; capt.set(caso.id, o); }
          o.l = o.l.filter(x => !(x.mes === ym && x.categoria === cat)); if (v > 0) o.l.push({ mes: ym, categoria: cat, valor: v });
          o.ks.push(k);
        } else throw new Error('Tipo de cambio desconocido');
      } catch (e) { fallo(k, e); }
    }
    const lote = async (ks, fn) => { const vivos = ks.filter(k => res[k] == null); if (!vivos.length) return; try { await fn(); vivos.forEach(k => { res[k] = 'ok'; }); } catch (e) { vivos.forEach(k => fallo(k, e)); } };
    for (const [id, G] of libros) await lote(G.ks, () => apiAg('PATCH', '/api/cases/' + id, { libro: G.lb, flujos: App.Libro.flujos(G.lb) }));
    for (const [id, o] of capt) await lote(o.ks, () => apiAg('PATCH', '/api/cases/' + id, { captado: o.l }));
    for (const [pid, x] of plan) await lote(x.ks, () => apiAg('POST', '/api/plan/' + pid, { activities: { upsert: x.up } }));
    for (const [pid, x] of props) await lote(x.ks, () => apiAg('PATCH', '/api/projects/' + pid, Object.assign({}, x.top, Object.keys(x.props).length ? { props: x.props } : {})));
    for (const [pid, x] of riesgos) await lote(x.ks, () => apiAg('PATCH', '/api/projects/' + pid, { riesgos: x.l }));
    prop.estado = 'aplicado';
    const n = Object.values(res).filter(v => v === 'ok').length;
    if (n) prop.undo = U;
    // Queda como novedad en cada iniciativa tocada, para que el equipo sepa qué cambió y quién lo pidió
    if (n && App.Novedades) { const pids = [...new Set(sel.filter(x => res[x.k] === 'ok').map(x => x.c.project_id))];
      for (const pid of pids) { const nk = sel.filter(x => res[x.k] === 'ok' && x.c.project_id === pid).length;
        try { await App.Novedades.crear(pid, `Cambios con el agente (${nk}): ${prop.resumen || 'ajustes propuestos y aplicados desde «Pregúntele al portafolio»'}`.slice(0, 1900), 'avance'); } catch (e) {} } }
    try { await App.reload(); } catch (e) {}
    return n;
  }
  // Devuelve todo a como estaba antes de «Aplicar»
  async function deshacerCambios(prop) {
    const U = prop.undo; if (!U) return false;
    const err = [];
    const t = async fn => { try { await fn(); } catch (e) { err.push(e.message || String(e)); } };
    for (const [id, u] of Object.entries(U.casos)) await t(() => apiAg('PATCH', '/api/cases/' + id, u));
    for (const [pid, u] of Object.entries(U.plan)) await t(() => apiAg('POST', '/api/plan/' + pid, { activities: { upsert: u.up, remove: u.rem } }));
    for (const [pid, u] of Object.entries(U.props)) await t(() => apiAg('PATCH', '/api/projects/' + pid, Object.assign({}, u.top, Object.keys(u.props).length ? { props: u.props } : {})));
    for (const [pid, l] of Object.entries(U.riesgos)) await t(() => apiAg('PATCH', '/api/projects/' + pid, { riesgos: l }));
    try { await App.reload(); } catch (e) {}
    if (err.length) throw new Error(err[0]);
    prop.estado = 'deshecho'; delete prop.undo; return true;
  }
  function propHTML(x, i) {
    const pr = x.prop; if (!pr) return '';
    const n = pr.cambios.length, nSel = pr.cambios.filter((c, k) => pr.sel[k] !== false).length, ok = pr.res ? Object.values(pr.res).filter(v => v === 'ok').length : 0;
    const TIPO = { celda: 'Caso', insertar_fila: 'Caso', borrar_fila: 'Caso', actividad_editar: 'Cronograma', actividad_crear: 'Cronograma', iniciativa_campo: 'Ficha', riesgo_crear: 'Riesgos', riesgo_editar: 'Riesgos', captura_mes: 'Captura' };
    return `<div class="ag-prop"><div class="ag-pt"><b>Propuesta de cambio${n === 1 ? '' : 's'} · ${n}</b>${pr.resumen ? `<span>${esc(pr.resumen)}</span>` : ''}</div><ul>${pr.cambios.map((c, k) => {
      const r = pr.res && pr.res[k];
      return `<li class="${r === 'ok' ? 'ok' : r ? 'mal' : ''}"><label><input type="checkbox" data-pk="${i}:${k}" ${pr.sel[k] !== false ? 'checked' : ''} ${pr.estado !== 'pendiente' ? 'disabled' : ''}><span><em>${TIPO[c.tipo] || ''} · ${esc(nomP(c.project_id))}</em>${esc(c.descripcion || '')}${r && r !== 'ok' ? `<small>No se aplicó: ${esc(r)}</small>` : ''}</span></label></li>`; }).join('')}</ul>
      ${pr.estado === 'pendiente' ? `<p class="ag-pv">Lo que está a la vista en la página y cambiaría se ve rayado en amarillo.</p><div class="ag-pb"><button class="btn primary sm" data-ap="${i}" ${nSel ? '' : 'disabled'}>Aplicar ${nSel === n ? (n === 1 ? 'el cambio' : 'todo') : nSel + ' de ' + n}</button><button class="btn sm" data-dp="${i}">Descartar</button></div>`
        : pr.estado === 'aplicando' ? '<div class="ag-pe">Aplicando…</div>' : pr.estado === 'deshaciendo' ? '<div class="ag-pe">Deshaciendo…</div>'
        : `<div class="ag-pe">${pr.estado === 'aplicado' ? `✓ Aplicado${ok === nSel ? '' : `: ${ok} de ${nSel}`}. Quedó como novedad de la iniciativa.${pr.undo ? ` <button class="btn sm" data-ag-undo="${i}">Deshacer</button>` : ''}` : pr.estado === 'deshecho' ? 'Deshecho: todo volvió a como estaba.' : 'Descartado: no se cambió nada.'}</div>`}</div>`;
  }

  // Texto de la respuesta: negritas, listas y nombres de iniciativa que se abren
  // Al abrir una fuente que es una actividad: se espera a que el cronograma pinte, se lleva la fila a la vista y se resalta
  function enfocar(ref) {
    let n = 0; const paso = () => {
      const tr = document.querySelector(`tr[data-a^="${CSS.escape(ref)}"]`);
      if (!tr) { if (n++ < 30) setTimeout(paso, 150); return; }
      tr.scrollIntoView({ block: 'center', behavior: 'smooth' }); tr.classList.remove('ag-foco'); void tr.offsetWidth; tr.classList.add('ag-foco');
      setTimeout(() => tr.classList.remove('ag-foco'), 4000);
    };
    setTimeout(paso, 200);
  }
  /* ---------- Llevar a la respuesta: abrir la página y señalar el dato ---------- */
  const llevarOn = () => App.store.get('ag.llevar', true) !== false;
  function quitarMarcas(cls = 'ag-marca') { document.querySelectorAll('.' + cls).forEach(x => x.classList.remove(cls)); }
  // Espera a que la página pinte lo que se busca (hasta ~4 s) y lo señala
  function esperar(buscar, hecho) { let n = 0; const paso = () => { const r = buscar(); if (r && (!Array.isArray(r) || r.length)) return hecho(Array.isArray(r) ? r : [r]); if (n++ < 28) setTimeout(paso, 150); }; setTimeout(paso, 120); }
  function marcar(els) { quitarMarcas(); els.forEach(x => x.classList.add('ag-marca')); els[0].scrollIntoView({ block: 'center', behavior: 'smooth' }); pintarNav(); }
  // DESTINO → { hash, buscar, antes }
  function destino(d) {
    d = String(d || '').trim();
    if (d === 'tablero') return { hash: '#/tablero' };
    let m = /^portafolio:(.+)$/.exec(d);
    if (m) { const ids = m[1].split(',').map(x => x.trim()).filter(x => App.byId('projects', x)).slice(0, 12); return { hash: '#/proyectos', buscar: () => ids.map(id => document.querySelector(`tr[data-pid="${CSS.escape(id)}"]`)).filter(Boolean) }; }
    m = /^([A-Za-z0-9_-]{6,64})\/(cronograma|caso|riesgos|valor|info)(?:\/([ahr]):(.+))?$/.exec(d);
    if (!m || !App.byId('projects', m[1])) return null;
    const [, id, tab, k, ref] = m, hash = `#/proyectos/${id}/${tab === 'valor' ? 'valor/captura' : tab}`;
    if (k === 'a') return { hash, buscar: () => document.querySelector(`tr[data-a^="${CSS.escape(ref.slice(0, 8))}"]`) };
    if (k === 'r') return { hash, buscar: () => document.querySelector(`[data-rk-abrir="${CSS.escape(ref)}"]`) };
    if (k === 'h') { const nh = App.Libro ? App.Libro.norm(ref) : ref.toLowerCase();
      return { hash, buscar: () => { const b = [...document.querySelectorAll('[data-tab-c]')].find(x => (App.Libro ? App.Libro.norm(x.textContent.trim()) : x.textContent.trim().toLowerCase()) === nh); if (b && !b.classList.contains('on')) { b.click(); return null; } return b; } }; }
    return { hash };
  }
  const mismoLugar = h => { const a = location.hash.split('?')[0].replace(/\/$/, ''), b = h.replace(/\/$/, ''); return a === b || (/\/cronograma$/.test(b) && a === b.replace(/\/cronograma$/, '')) || (/\/valor\/captura$/.test(b) && a === b.replace(/\/captura$/, '')); };
  function llevar(i) {
    const x = hist[i]; if (!x || !x.ver) return;
    const D = destino(x.ver.d); if (!D) return;
    const aqui = mismoLugar(D.hash);
    x.nav = { aqui, volver: aqui ? null : location.hash || '#/tablero', t: x.ver.t };
    if (!aqui) App.go(D.hash);
    if (D.buscar) esperar(D.buscar, marcar);
    guardar(); pintar(true);
  }
  function navHTML(x, i) {
    if (!x.ver || x.err) return '';
    if (!x.nav) return `<div class="ag-nav"><button class="ag-ir" data-ag-llevar-i="${i}">Ver en la página: ${esc(x.ver.t)}</button></div>`;
    const marca = !!document.querySelector('.ag-marca');
    return `<div class="ag-nav">${x.nav.aqui ? 'Le señalé en esta página' : 'Le abrí'} <b>${esc(x.nav.t)}</b>${x.nav.volver ? ` · <button class="t-lnk" data-ag-volver="${i}">‹ Volver a donde estaba</button>` : ''}${marca ? ' · <button class="t-lnk" data-ag-quitar>Quitar resaltado</button>' : ''}</div>`;
  }
  function pintarNav() { if (win) pintar(true); }
  // Vista previa en la página de lo que cambiaría una propuesta pendiente (rayado amarillo)
  let prevT = 0;
  function previsualizar() {
    clearTimeout(prevT); prevT = setTimeout(() => {
      quitarMarcas('ag-prev');
      const x = hist.slice().reverse().find(h => h.prop && h.prop.estado === 'pendiente'); if (!x || !win) return;
      x.prop.cambios.forEach((c, k) => { if (x.prop.sel[k] === false) return; let q = [];
        if (c.tipo === 'actividad_editar' && c.activity_id) q = [`tr[data-a^="${CSS.escape(String(c.activity_id).slice(0, 8))}"]`];
        else if (c.tipo === 'riesgo_editar' && c.riesgo_id) q = [`[data-rk-abrir="${CSS.escape(c.riesgo_id)}"]`];
        else if (c.tipo === 'iniciativa_campo' && c.columna) q = [`[data-ig-col="${CSS.escape(c.columna)}"]`, `td[data-id="${CSS.escape(c.project_id || '')}"][data-col="${CSS.escape(c.columna)}"]`, c.columna === 'frase' ? '[data-h=frase]' : ''];
        else if (c.tipo === 'captura_mes' && c.mes) q = [`.vl-cm[data-mes="${CSS.escape(c.mes)}"]`];
        q.filter(Boolean).forEach(sel => document.querySelectorAll(sel).forEach(el => el.classList.add('ag-prev')));
      });
    }, 250);
  }
  let obs = null;
  function vigilar(on) { if (obs) { obs.disconnect(); obs = null; } if (!on) return quitarMarcas('ag-prev'); const m = document.getElementById('main'); if (!m) return; obs = new MutationObserver(() => { if (hist.some(h => h.prop && h.prop.estado === 'pendiente')) previsualizar(); }); obs.observe(m, { childList: true, subtree: true }); }

  function formato(t) {
    let h = esc(String(t || '').replace(/\n?\[\[ver:[^\]\n]*\]\]?/g, '').replace(/\n?\[\[ver:[^\n]*$/, '')).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/\[\[([A-Za-z0-9_-]{6,64})\/(cronograma|caso|riesgos|valor|info)(?:\/a:([A-Za-z0-9_-]{4,64}))?\|([^\]\n]{1,200})\]\]/g, (_, id, tab, act, n) => App.byId('projects', id)
        ? `<a class="ag-ini ag-src" href="#/proyectos/${id}/${tab === 'valor' ? 'valor/captura' : tab}"${act ? ` data-foco="${act}"` : ''} title="Abrir de dónde sale el dato">${n}</a>` : n)
      .replace(/\[\[aqui:([A-Za-z0-9_-]{6,64})\|([^\]\n]{1,160})\]\]/g, (_, id, n) => App.byId('projects', id) ? `<button class="ag-ir" data-ag-aqui="${id}">${n}</button>` : n)
      .replace(/\[\[todo\|([^\]\n]{1,160})\]\]/g, (_, n) => `<button class="ag-ir" data-ag-todo>${n}</button>`)
      .replace(/\[\[([A-Za-z0-9_-]{6,64})\|([^\]\n]{1,160})\]\]/g, (_, id, n) => App.byId('projects', id) ? `<a class="ag-ini" href="#/proyectos/${id}">${n}</a>` : n);
    const out = []; let lista = false;
    for (const l of h.split('\n')) {
      const li = /^\s*(?:[-•*]|\d+\.)\s+(.*)$/.exec(l);
      if (li) { if (!lista) { out.push('<ul>'); lista = true; } out.push(`<li>${li[1]}</li>`); continue; }
      if (lista) { out.push('</ul>'); lista = false; }
      // un enlace solo en su renglón («Ir al cronograma de…») se ve como botón, igual que «Hacerlo desde aquí»
      if (/^\s*<a class="ag-ini[^"]*"[^>]*>[^<]*<\/a>\s*$/.test(l)) { out.push(l.replace('class="ag-ini', 'class="ag-ir ag-ini')); continue; }
      out.push(l.trim() ? (/^\s*(?:<b>)?Fuentes?:/.test(l) ? `<p class="ag-fuente">${l.replace(/<\/?b>/g, '')}</p>` : `<p>${l}</p>`) : '');
    }
    if (lista) out.push('</ul>');
    return out.join('');
  }

  const SUG = () => alcance().tipo === 'iniciativa' ? (alcance().sec === 'caso' ? ['¿Cuál es el valor a dos años y de dónde sale?', '¿Qué supuestos pesan más en el caso?', '¿Cuánto se ha captado frente a lo esperado?', 'Suba el margen al 30 % y dígame cómo cambia el valor']
      : ['¿Qué está atrasado y quién lo tiene?', '¿Cuándo termina y qué falta para llegar?', '¿Qué dicen las últimas novedades?', 'Corra una semana las actividades atrasadas'])
    : App.esInvitado() ? ['¿Cómo van mis iniciativas?', '¿Qué está atrasado en el cronograma?', '¿Qué novedades hay esta semana?', '¿Qué riesgos tengo abiertos?']
    : ['¿Cuánto valor llevamos capturado este año?', '¿Qué iniciativas tienen bloqueos?', '¿Qué debería revisar el próximo comité?', 'En la iniciativa abierta, corra una semana las actividades atrasadas'];
  const leyendo = () => { const a = alcance(); return a.tipo === 'iniciativa' ? `Leyendo «${a.nombre}»…` : 'Leyendo el portafolio…'; };
  // Barra de alcance, arriba de la caja de texto: de qué es la consulta, y cómo ampliarla o acotarla
  function alcHTML() {
    const a = alcance();
    if (a.tipo === 'iniciativa') return `<span class="ag-alc-t" title="El agente lee solo esta iniciativa: responde más rápido y gasta menos">Consulta sobre <b>${esc(a.seccion ? a.seccion + ' · ' : '')}${esc(a.nombre)}</b></span><button class="t-lnk" data-ag-alc="todo" title="Preguntar sobre todas las iniciativas">Todo el portafolio</button>`;
    return `<span class="ag-alc-t">Consulta sobre <b>todo el portafolio</b></span>${a.enPag ? '<button class="t-lnk" data-ag-alc="pagina" title="Preguntar solo sobre la iniciativa abierta">Solo esta página</button>' : ''}`;
  }
  function pintarAlc() { const x = win && win.querySelector('.ag-alc'); if (x) x.innerHTML = alcHTML(); }
  function pintar(sinBajar) {
    pintarAlc();
    if (!win) return;
    const b = win.querySelector('.ag-b'), top = b.scrollTop;
    b.innerHTML = hist.length ? hist.map(x => x.rol === 'usuario' ? `<div class="ag-q">${esc(x.texto)}</div>` : `<div class="ag-r ${x.err ? 'err' : ''}">${formato(x.texto) || (x.prop ? '' : '<span class="ag-pen"><canvas class="ag-mente mini" aria-hidden="true"></canvas><span>${esc(leyendo())}</span></span>')}</div>${propHTML(x, hist.indexOf(x))}${navHTML(x, hist.indexOf(x))}`).join('')
      : `<div class="ag-hola"><canvas class="ag-mente" aria-hidden="true"></canvas><b>Pregúntele al portafolio</b><p>${App.S.agenteActivo ? 'Consulto el portafolio y propongo cambios en los casos de negocio, los cronogramas y el Portafolio. Nada cambia hasta que usted lo aplique.' : 'Estoy en desarrollo y pronto estaré listo. Podré consultar el portafolio y proponer cambios en los casos de negocio, los cronogramas y el Portafolio.'}</p><div class="ag-sug">${SUG().map(s => `<button data-ag-sug>${esc(s)}</button>`).join('')}</div></div>`;
    b.scrollTop = sinBajar ? top : b.scrollHeight;
    previsualizar();
    Mente.andar();
    win.querySelector('[data-ag-nueva]').hidden = !hist.length;
  }
  async function preguntar(q) {
    q = String(q || '').trim(); if (!q || ocupado) return;
    ocupado = true; win.classList.add('ocupado'); Mente.modo('piensa');
    const previo = hist.filter(x => !x.err).map(x => ({ rol: x.rol, texto: x.texto + (x.prop ? `\n[Propuse ${x.prop.cambios.length} cambios: ${x.prop.estado === 'aplicado' ? 'el usuario los aplicó' : x.prop.estado === 'descartado' ? 'el usuario los descartó' : 'aún sin decidir'}]` : '') }));
    hist.push({ rol: 'usuario', texto: q }); const r = { rol: 'agente', texto: '' }; hist.push(r); pintar();
    try {
      const res = await fetch('/api/agente', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Portafolio': '1' }, body: JSON.stringify((() => { const a = alcance(); return { pregunta: q, historial: previo, contexto: contexto(a), alcance: { tipo: a.tipo, nombre: a.nombre || '', id: a.pid || '', pagina: a.seccion || '', aqui: !!a.aqui } }; })()) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'El agente no respondió (' + res.status + ')'); }
      const rd = res.body.getReader(), dec = new TextDecoder();
      for (;;) { const { done, value } = await rd.read(); if (done) break; r.texto += dec.decode(value, { stream: true }); if (!r.texto.includes('\u0000')) pintar(); }
      r.texto += dec.decode();
      const iP = r.texto.indexOf('\u0000PROPUESTA');
      if (iP >= 0) { try { const pr = JSON.parse(r.texto.slice(iP + 10)); if (pr && Array.isArray(pr.cambios) && pr.cambios.length) r.prop = { resumen: pr.resumen || '', cambios: pr.cambios.slice(0, 60), sel: pr.cambios.map(() => true), estado: 'pendiente' }; } catch (e) {} r.texto = r.texto.slice(0, iP).trim(); }
      const mv = /\[\[ver:([^|\]\n]{2,400})\|([^\]\n]{1,160})\]\]/.exec(r.texto);
      if (mv) r.ver = { d: mv[1].trim(), t: mv[2].trim() };
      r.texto = r.texto.replace(/\n?\[\[ver:[^\]\n]*\]\]/g, '').trim();
      if (!r.texto.trim() && !r.prop) throw new Error('El agente no devolvió respuesta. Intente de nuevo.');
    } catch (e) { r.texto = e.message; r.err = true; }
    ocupado = false; win.classList.remove('ocupado'); Mente.modo('espera'); guardar(); pintar();
    if (r.ver && !r.err && llevarOn() && window.innerWidth >= 760) llevar(hist.indexOf(r));
    const ta = win.querySelector('textarea'); if (ta) ta.focus();
  }
  function abrir() {
    if (!App.esAdmin()) return; // el agente es solo para administradores
    if (win) { win.querySelector('textarea').focus(); return; }
    win = document.createElement('section'); win.className = 'ag-win'; win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', 'Pregúntele al portafolio');
    win.innerHTML = `<header><b>Pregúntele al portafolio</b>${App.S.agenteActivo ? '' : '<span class="ag-dev" title="El agente está en desarrollo: pronto estará listo">En desarrollo</span>'}<span class="sp"></span><button class="t-lnk" data-ag-nueva title="Empezar una conversación nueva">Nueva</button><button class="ag-x" data-ag-x aria-label="Cerrar">✕</button></header>
      <div class="ag-b" aria-live="polite"></div>
      <div class="ag-alc"></div>
      <form class="ag-f"><textarea rows="1" maxlength="2000" placeholder="Escriba su pregunta…" aria-label="Pregunta"></textarea><button class="btn primary sm" type="submit" aria-label="Enviar">Enviar</button></form>
      <div class="ag-nota"><label class="ag-llevar" title="Al responder, abre la página donde está el dato y lo señala"><input type="checkbox" data-ag-llevar ${llevarOn() ? 'checked' : ''}> Llevarme a la respuesta</label><span>Los cambios solo se hacen cuando usted los aplica.</span></div>`;
    document.getElementById('app').appendChild(win);
    document.getElementById('agBtn').classList.add('on');
    document.body.classList.add('ag-dock'); vigilar(true);
    win.onchange = e => { const t = e.target.closest('[data-ag-llevar]'); if (t) App.store.set('ag.llevar', !!t.checked); };
    const ta = win.querySelector('textarea');
    ta.oninput = () => { Mente.excitar(); ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; };
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); win.querySelector('form').requestSubmit(); } if (e.key === 'Escape') cerrar(); };
    win.querySelector('form').onsubmit = e => { e.preventDefault(); const q = ta.value; ta.value = ''; ta.oninput(); preguntar(q); };
    win.onclick = e => {
      if (e.target.closest('[data-ag-x]')) return cerrar();
      if (e.target.closest('[data-ag-nueva]')) { if (ocupado) return; hist = []; guardar(); return pintar(); }
      const s = e.target.closest('[data-ag-sug]'); if (s) return preguntar(s.textContent);
      const al = e.target.closest('[data-ag-alc]'); if (al) { fijo = al.dataset.agAlc === 'todo' ? 'todo' : null; return pintar(); }
      // «Hacerlo desde aquí» / «Buscar en todo el portafolio»: se cambia el alcance y se repite la última pregunta
      const ult = () => { const u = hist.filter(x => x.rol === 'usuario').pop(); return u && u.texto; };
      const aq = e.target.closest('[data-ag-aqui]'); if (aq) { fijo = { pid: aq.dataset.agAqui }; pintar(); const q = ult(); if (q) preguntar(q); return; }
      const td = e.target.closest('[data-ag-todo]'); if (td) { fijo = 'todo'; pintar(); const q = ult(); if (q) preguntar(q); return; }
      const pk = e.target.closest('[data-pk]'); if (pk) { const [i, k] = pk.dataset.pk.split(':').map(Number); const pr = hist[i] && hist[i].prop; if (pr && pr.estado === 'pendiente') { pr.sel[k] = pk.checked; guardar(); pintar(); } return; }
      const li = e.target.closest('[data-ag-llevar-i]'); if (li) { if (window.innerWidth < 760) cerrar(); return llevar(+li.dataset.agLlevarI); }
      const vv = e.target.closest('[data-ag-volver]'); if (vv) { const x = hist[+vv.dataset.agVolver]; if (x && x.nav && x.nav.volver) { App.go(x.nav.volver); quitarMarcas(); x.nav.volver = null; guardar(); pintar(true); } return; }
      if (e.target.closest('[data-ag-quitar]')) { quitarMarcas(); return pintar(true); }
      const un = e.target.closest('[data-ag-undo]'); if (un) { const pr = hist[+un.dataset.agUndo].prop; if (!pr || !pr.undo) return; pr.estado = 'deshaciendo'; pintar(true);
        return deshacerCambios(pr).then(() => { App.toast('Cambios deshechos'); }, err => { pr.estado = 'aplicado'; App.toast('No se pudo deshacer: ' + err.message, true); }).then(() => { guardar(); pintar(true); App.render(); }); }
      const dp = e.target.closest('[data-dp]'); if (dp) { const pr = hist[+dp.dataset.dp].prop; pr.estado = 'descartado'; guardar(); return pintar(); }
      const ap = e.target.closest('[data-ap]'); if (ap) { const pr = hist[+ap.dataset.ap].prop; if (pr.estado !== 'pendiente') return; pr.estado = 'aplicando'; pintar();
        return aplicarCambios(pr).then(n => { guardar(); pintar(); App.toast(n ? `Aplicado${n === 1 ? '' : 's'} ${n} cambio${n === 1 ? '' : 's'}` : 'No se pudo aplicar ningún cambio', !n); if (n) App.render(); }); }
      const fo = e.target.closest('[data-foco]'); if (fo) enfocar(fo.dataset.foco);
      if (e.target.closest('.ag-ini') && window.innerWidth < 760) cerrar();
    };
    pintar(); ta.focus();
  }
  function cerrar() { if (!win) return; Mente.parar(); win.remove(); win = null; document.body.classList.remove('ag-dock'); vigilar(false); quitarMarcas(); const b = document.getElementById('agBtn'); if (b) { b.classList.remove('on'); b.focus(); } }

  // Ícono: el cuadro de Amarilo hecho de puntos (una escuadra amarilla, otra clara) que titilan
  function icono() {
    // Un cerebro de línea, con sinapsis que titilan
    const lado = m => `<path d="M14 6.2c-1.1-1.8-3.1-2.6-5-2-1.6.5-2.7 2-2.8 3.6-1.7.5-2.8 2.1-2.7 3.9.1 1 .5 1.8 1.1 2.4-.8.8-1.2 2-1.1 3.2.2 1.8 1.6 3.2 3.3 3.5.4 1.9 2 3.3 4 3.3 1.1 0 2.1-.5 2.8-1.2" transform="${m ? 'matrix(-1 0 0 1 28 0)' : ''}"/>`;
    return `<svg class="ag-ico" viewBox="0 0 28 28" aria-hidden="true"><g class="cb">${lado(false)}${lado(true)}<path d="M14 6.2v18.5"/><path d="M9.7 10.6c1.2.2 2.2 1.1 2.5 2.3M18.3 10.6c-1.2.2-2.2 1.1-2.5 2.3M8 16.3c1.3-.4 2.7 0 3.6 1M20 16.3c-1.3-.4-2.7 0-3.6 1"/></g>`
      + [[9.7, 10.6, 0], [18.3, 10.6, .5], [8, 16.3, 1], [20, 16.3, 1.5], [14, 13, .8], [11.6, 20.6, 1.2], [16.4, 20.6, .3]].map(([x, y, d]) => `<circle cx="${x}" cy="${y}" r="1.25" class="sn" style="animation-delay:${d}s"/>`).join('') + '</svg>';
  }
  function montar() {
    const app = document.getElementById('app'); if (!app || document.getElementById('agBtn')) return;
    app.insertAdjacentHTML('beforeend', `<button class="ag-btn" id="agBtn" type="button" title="Pregúntele al portafolio">${icono()}<span>Preguntar</span></button>`);
    document.getElementById('agBtn').onclick = () => (win ? cerrar() : abrir());
  }
  window.addEventListener('hashchange', () => { fijo = null; if (win && !ocupado) pintar(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
  App.Agente = { abrir, cerrar, contexto, alcance, formato, aplicarCambios };
})();
