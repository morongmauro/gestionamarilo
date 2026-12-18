/* ============================================================
   PÁGINA DEL PROYECTO, todo lo del proyecto en un solo lugar
   Pestañas: Información, Cronograma, Caso de negocio, Comités
   ============================================================ */
'use strict';
(function () {
  const { $, esc } = App;
  // Orden pedido por la Oficina: lo primero al abrir un proyecto es su cronograma; la información general va al final
  // La hoja de cada iniciativa: Valor reúne la captura de valor, los OKR y el ICE
  const TABS = [['cronograma', 'Cronograma'], ['caso', 'Caso de negocio'], ['riesgos', 'Riesgos'], ['valor', 'Valor'], ['info', 'Información general']].concat(App.AGENDA ? [['comites', 'Comités']] : []);
  const SUBV = [['captura', 'Captura de valor'], ['okr', 'OKR']]; // el ICE vive en Información general › Priorización
  const VOLVER = { Portafolio: 'al portafolio', Tablero: 'al tablero', Riesgos: 'a Riesgos' };

  document.addEventListener('keydown', ev => { if (App.Proyecto && App.Proyecto._teclas) App.Proyecto._teclas(ev); });
  function render(main, params) {
    const [id, tab1, sub1] = params;
    const aIce = tab1 === 'ice' || (tab1 === 'valor' && sub1 === 'ice') || (tab1 === 'info' && sub1 === 'ice'); // enlaces viejos al ICE: van a Priorización
    const tab0 = aIce ? 'info' : tab1 === 'captura' || tab1 === 'okr' ? 'valor' : tab1;
    const sub = SUBV.some(x => x[0] === (tab1 === 'valor' ? sub1 : tab1)) ? (tab1 === 'valor' ? sub1 : tab1) : App.store.get('ficha.valor', 'captura');
    if (tab0 === 'valor') App.store.set('ficha.valor', sub);
    const tab = TABS.some(t => t[0] === tab0) ? tab0 : 'cronograma';
    const p = App.byId('projects', id);
    if (!p) { main.innerHTML = `<div class="page-h"><a class="back" href="#/proyectos">← Portafolio</a></div><div class="card-box"><div class="empty-box"><b>Esta iniciativa no existe o fue eliminada</b></div></div>`; return; }
    const ro = !App.canEdit(), roE = !App.puedeRegistrar(), tc = App.titleCol(), ec = App.estadoCol(); // roE: el invitado editor sí edita los datos
    const pl = App.planOf(id), caso = App.caseOf(id), f = caso ? Finanzas.calc(caso) : null;
    const ses = App.S.sessions.filter(s => (s.proyectos || []).includes(id)).sort((a, b) => (a.fecha + (a.hora_ini || '')).localeCompare(b.fecha + (b.hora_ini || '')));
    const prox = ses.find(s => s.fecha >= App.d.today() && s.estado !== 'Cancelada');
    const estado = ec ? (p.props || {})[ec.id] : null;

    // Recorrer iniciativas sin salir de la pestaña: el orden es el de la última lista vista (Portafolio, Casos o Riesgos)
    const L = App.store.get('nav.lista', null);
    const enL = L && Array.isArray(L.ids) && L.ids.includes(id);
    const ids = enL ? L.ids.filter(x => App.byId('projects', x)) : App.projectsSorted().filter(x => (App.enAlcance(x) && !App.esEjemplo(x)) || x.id === id).map(x => x.id);
    const pos = ids.indexOf(id), ant = pos > 0 ? ids[pos - 1] : null, sig = pos >= 0 && pos < ids.length - 1 ? ids[pos + 1] : null;
    const de = App.esInvitado() ? { de: 'Tablero', href: '#/tablero' } : enL ? L : { de: 'Portafolio', href: '#/proyectos' };
    const ir = x => `#/proyectos/${x}${tab === 'cronograma' ? '' : '/' + tab}`;
    const nomb = x => App.projectName(App.byId('projects', x));
    const faseCorta = estado && window.Fases && Fases.de(estado) ? Fases.de(estado).corto.replace(/^F(\d)$/, 'Fase $1') : '';
    const pendCap = caso && App.Valor ? App.Valor.pendientes(caso).length : 0, nOkr = App.okrsDe ? App.okrsDe(p).length : 0;
    const cuenta = k => { if (k === 'cronograma' && pl.acts.length) return `<span class="n">${pl.acts.length}</span>`; if (k === 'comites' && ses.length) return `<span class="n">${ses.length}</span>`;
      if (k === 'valor' && pendCap) return `<span class="n a" title="Capturas recurrentes por confirmar">${pendCap} por confirmar</span>`;
      if (k === 'riesgos' && App.Riesgos) { const q = App.Riesgos.resumen(p), at = q.criticos + q.altos; return at ? `<span class="n r" title="Requieren atención: nivel alto o crítico">${at}</span>` : q.n ? `<span class="n">${q.n}</span>` : ''; } return ''; };
    main.innerHTML = `<div class="ph-nav"><button class="burger" data-act="burger">☰</button><a class="ph-volver" href="${de.href}"><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Volver ${esc(VOLVER[de.de] || 'a ' + de.de)}</a><span class="sp"></span>
        ${ant ? `<a class="ph-ar" href="${ir(ant)}" title="Anterior: ${esc(nomb(ant))} (Alt + ←)" aria-label="Iniciativa anterior">‹</a>` : '<span class="ph-ar off">‹</span>'}<span class="ph-pos">${pos + 1} de ${ids.length}</span>${sig ? `<a class="ph-ar" href="${ir(sig)}" title="Siguiente: ${esc(nomb(sig))} (Alt + →)" aria-label="Iniciativa siguiente">›</a>` : '<span class="ph-ar off">›</span>'}
        <button class="ph-ir" data-nav="elegir" title="Ir a otra iniciativa sin cambiar de pestaña"><i class="ico ico-flecha"></i>Ir a otra iniciativa ▾</button></div>
      <div class="p-head">
        <div class="ph-tit"><h1 class="p-title" data-p="titulo">${esc(App.projectName(p))}</h1>
          ${ec ? `<button class="f-fase" data-p="estado" ${ro ? 'disabled' : ''} title="${ro ? '' : 'Cambiar la fase'}"><span class="pill cl-${App.optColor(ec, estado) || 'gris'}">${esc(estado || 'Sin ' + ec.name.toLowerCase())}</span></button>` : ''}
          ${App.esIA(p) ? `<button class="tag-ia grande" data-p="ia" ${ro ? 'disabled' : ''} title="Iniciativa de inteligencia artificial${ro ? '' : '. Clic para quitar la marca'}">IA</button>` : ''}
          ${App.esEjemplo(p) ? '<span class="ej-txt" title="Iniciativa de ejemplo: muestra cómo se ve una iniciativa completa. No suma en los totales ni en el tablero.">ejemplo, no suma en los totales</span>' : ''}</div>
        <!-- los datos de cada parte (avance, caso, ICE, comités) van en su propia pestaña -->
        ${App.Novedades ? App.Novedades.ultimaHTML(id) : ''}
      </div>
      <nav class="ptabs">${TABS.map(([k, l]) => `<a href="#/proyectos/${id}/${k}" class="${k === tab ? 'on' : ''}">${k === 'valor' && App.aud() ? 'Captura y OKR' : l}${cuenta(k)}</a>`).join('')}${tab === 'comites' ? '' : `<span class="sp"></span><button type="button" class="fdd fsw ph-comp" data-comp aria-haspopup="menu" title="Descargar esta sección en PDF o Excel, o compartirla con un enlace"><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 10V2.5M5 5.2L8 2.3l3 2.9M3.5 8.5v4.2c0 .5.4.8.8.8h7.4c.4 0 .8-.3.8-.8V8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Compartir</span></button>`}</nav>
      <div id="pTab"></div>`;
    const box = $('#pTab', main);
    main.classList.toggle('ficha-caso', tab === 'caso');

    if (tab === 'info') {
      // B5, Los campos del método anterior (Impacto, Confianza y Facilidad de 1 a 10, e Income antiguo) no se muestran
      // junto a los del ICE de la Oficina: quedan guardados y se ven al abrir «campos anteriores».
      const hayIce = App.S.columns.some(c => c.id === 'ice_income');
      const VIEJOS = ['impacto', 'confianza', 'facilidad', 'income'];
      const todas = App.S.columns.filter(c => c.id !== tc.id);
      const utiles = todas.filter(c => !(hayIce && VIEJOS.includes(c.id)));
      const cols = utiles.filter(c => !App.colVacia(c) || c === App.estadoCol() || c.id === 'revision_dgv');
      const vacias = utiles.filter(c => !cols.includes(c));
      const viejas = todas.filter(c => hayIce && VIEJOS.includes(c.id) && (p.props || {})[c.id] != null && (p.props || {})[c.id] !== '');
      const fila = c => { const v = (p.props || {})[c.id]; const vacio = v == null || v === '' || (Array.isArray(v) && !v.length);
        return `<div class="k"><span class="ic">${App.Tabla.TYPES[c.type].icon}</span>${esc(c.name)}</div><div class="v ${vacio && c.type !== 'check' ? 'empty' : ''}" data-col="${c.id}">${vacio && c.type !== 'check' ? `<div class="c-in">${ro ? '—' : 'Vacío'}</div>` : App.Tabla.renderValue(c, v)}</div>`; };
      const okrs = App.okrsDe ? App.okrsDe(p) : [], pr = p.props || {};
      const Y = +App.d.today().slice(0, 4), capY = caso && App.Valor ? App.Valor.capAnio(caso, Y) : 0;
      const proyY = caso && App.Valor && App.Valor.proyAnio ? App.Valor.proyAnio(caso, Y) : 0;
      const dos = caso && App.Avance ? App.Avance.dosAnios(f) : 0;
      // Iniciales con un tono fijo por nombre (siempre el mismo para la misma persona)
      const TONOS = ['#4B3B8F', '#2E6B8A', '#7A5B2E', '#8A3B5B', '#3B7A5B'];
      const ini = n => String(n || '').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase();
      const tono = n => TONOS[[...String(n)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % TONOS.length];
      const chip = (n, extra) => `<span class="ig-pp"><i style="background:${tono(n)}">${esc(ini(n))}</i>${esc(n)}${extra ? ` <small>· ${esc(extra)}</small>` : ''}</span>`;
      const add = (t, attr) => ro ? '' : `<button class="ig-add" ${attr}>${t}</button>`;
      const col = k => App.S.columns.find(c => c.id === k);
      const lista = v => Array.isArray(v) ? v.filter(Boolean) : v ? [v] : [];
      const fr = (k, t, html) => col(k) || k === '_' ? `<span class="ig-k">${esc(t)}</span><span class="ig-v" ${k === '_' ? 'data-ig-inv' : `data-ig-col="${k}"`}>${html}</span>` : '';
      // Bloque «Qué es»
      const tv = lista(pr.tipo_valor);
      const qe = `<section class="ig-blk" id="ig-que"><h3>Qué es</h3>
        <p class="fi-frase ${p.frase ? '' : 'vacia'}" data-h="frase" title="${ro ? '' : 'Clic para editar'}">${p.frase ? esc(p.frase) : (ro ? 'Sin descripción.' : 'Escriba en una frase qué cambia con esta iniciativa…')}</p>
        <div class="ig-fr">${fr('tipo_valor', 'Tipo de valor', tv.map(x => `<span class="ig-tg">${esc(x)}</span>`).join('') + add(tv.length ? '+ Agregar' : 'Elegir…', 'data-ig-ed="tipo_valor"'))}
        ${fr('okrs', 'Aporta a los OKR', okrs.map(o => `<span class="ig-tg">${esc(o)}</span>`).join('') + add(okrs.length ? '+ Agregar' : 'Elegir…', 'data-ig-ed="okrs"'))}</div></section>`;
      // Bloque «Equipo»
      const hab = lista(pr.habilitadores), rea = lista(pr.realizadores), ms = p.miembros || [];
      const eq = `<section class="ig-blk" id="ig-equipo"><h3>Equipo</h3><div class="ig-fr">
        ${fr('habilitadores', 'Habilitadores', hab.map(n => chip(n)).join('') + add(hab.length ? '+ Agregar' : 'Elegir…', 'data-ig-ed="habilitadores"'))}
        ${fr('realizadores', 'Realizadores', rea.map(n => chip(n)).join('') + add(rea.length ? '+ Agregar' : 'Elegir…', 'data-ig-ed="realizadores"'))}
        ${fr('_', 'Equipo de trabajo', ms.map(m => chip(m.nombre, [m.area, (m.rol || '').toLowerCase()].filter(Boolean).join(', '))).join('') + add(ms.length ? 'Editar' : '+ Agregar', 'data-ig-inv'))}</div></section>`;
      // Bloque «Priorización (ICE)»: la cuenta, cada cifra se fija con un clic
      const d = App.ICE.detalle(p) || {};
      const T = (k, v, t) => `<button class="ig-t" data-ig-ice="${k}" ${ro ? 'disabled' : ''} title="${ro ? '' : 'Clic para fijarla a mano o dejarla automática'}"><b>${v == null ? '—' : esc(String(v))}</b><small>${t}</small></button>`;
      // Nota corta: de dónde sale cada cifra («del caso…», «fijada a mano», «sin marcar»)
      const notasIce = (d.notas || []).filter(x => !/^Income inicial/.test(x)).map(x => { const nom = x.split(/[ :]/)[0];
        if (/registrado por la Oficina/.test(x)) return `${nom}: fijado a mano`; if (/^OS/.test(x)) return 'OS: sin marcar, se toma 1 (alineado)';
        const m = x.match(/\((.*)\)$/); return m ? `${nom}: ${m[1].replace(/^beneficios de los dos primeros años del caso: /, 'caso, ').replace(/ \(la iniciativa ya pasó de Fase 1\)/, '')}` : x; }).join(' · ');
      const ice = `<section class="ig-blk" id="ig-ice"><h3>Priorización (ICE)</h3>
        <div class="ig-ice">${T('ice_income', d.income, 'Income')}<span class="op">×</span>${T('ice_confianza', d.conf != null ? d.conf + ' %' : null, 'Confianza')}<span class="op">÷</span>${T('ice_esfuerzo', d.esf != null ? d.esf + ' %' : null, 'Esfuerzo')}<span class="op">×</span>${T('ice_os', d.os != null ? String(d.os).replace('.', ',') : null, 'OS')}<span class="op">=</span><div class="ig-t r"><b>${d.ice == null ? '—' : esc(App.num(d.ice, 1))}</b><small>ICE</small></div></div>
        <p class="ig-nota">${esc(notasIce)}${d.oficina === false ? ' · Income menor a 3: por debajo del umbral de la Oficina' : ''}.${ro ? '' : ' Clic en una cifra para fijarla a mano.'}</p></section>`;
      // Bloque «Seguimiento»: fase, revisión DGV y la trazabilidad como línea de tiempo
      const tz = String(pr.trazabilidad || '').split(/\n+/).map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2})\s*[:·-]\s*(.*)$/); return m ? { f: m[1], t: m[2] } : { f: '', t: x }; });
      const dgvCol = col('revision_dgv'), dgv = pr.revision_dgv;
      const sg = `<section class="ig-blk" id="ig-seg"><h3>Seguimiento</h3><div class="ig-fr">
        ${ec ? fr(ec.id, 'Fase', `<button class="ig-fase" data-p="estado" ${ro ? 'disabled' : ''}><span class="pill cl-${App.optColor(ec, estado) || 'gris'}">${esc(estado || 'Sin fase')}</span></button>`) : ''}
        ${dgvCol ? fr('revision_dgv', dgvCol.name, dgv ? `<button class="ig-tg ig-btn" data-ig-ed="revision_dgv" ${ro ? 'disabled' : ''}>${esc(dgv)}</button>` : add('Elegir…', 'data-ig-ed="revision_dgv"')) : ''}</div>
        ${col('trazabilidad') ? `<div class="ig-tl">${tz.map(z => `<div>${z.f ? `<b>${esc(z.f)}</b>` : '<b></b>'}<span>${esc(z.t)}</span></div>`).join('') || '<div class="vacia"><b></b><span>Sin notas de trazabilidad.</span></div>'}
          ${ro ? '' : `<div class="ig-tl-a"><button class="ig-add" data-ig-tz>+ Agregar nota de trazabilidad</button>${tz.length ? '<button class="t-lnk" data-ig-ed="trazabilidad">editar todas</button>' : ''}</div>`}</div>` : ''}</section>`;
      // Otros campos de la tabla (los que agrega la Oficina), con «+ Agregar» en vez de «Vacío»
      const CONOC = ['estado', 'trazabilidad', 'habilitadores', 'realizadores', 'ice_income', 'ice_confianza', 'ice_esfuerzo', 'ice_os', 'okrs', 'tipo_valor', 'revision_dgv'];
      const otros = cols.filter(c => !CONOC.includes(c.id));
      const filaO = c => { const v = pr[c.id]; const vacio = v == null || v === '' || (Array.isArray(v) && !v.length);
        return `<div class="k"><span class="ic">${App.Tabla.TYPES[c.type].icon}</span>${esc(c.name)}</div><div class="v ${vacio && c.type !== 'check' ? 'empty' : ''}" data-col="${c.id}">${vacio && c.type !== 'check' ? `<div class="c-in">${ro ? '—' : (c.type === 'select' || c.type === 'multi' || c.type === 'people' ? 'Elegir…' : '+ Agregar')}</div>` : App.Tabla.renderValue(c, v)}</div>`; };
      const ot = otros.length ? `<section class="ig-blk" id="ig-otros"><h3>Otros datos</h3><div class="props ${roE ? '' : 'editable'}">${otros.map(filaO).join('')}</div></section>` : '';
      // Columna derecha: las cifras que importan
      const ranking = App.projectsSorted().filter(x => App.enAlcance(x) && !App.esEjemplo(x)).map(x => ({ id: x.id, v: App.iceOf(x) })).filter(x => x.v != null).sort((a, b) => b.v - a.v);
      const puesto = ranking.findIndex(x => x.id === id);
      const kp = `<aside class="ig-kp">
        <div><b>${dos ? esc(App.moneyShort(dos, caso.moneda)) : '—'}</b><span>${caso ? 'valor en los dos primeros años del caso' : 'sin caso de negocio todavía'}</span></div>
        <div><b>${esc(App.moneyShort(capY))}</b><span>capturados en ${Y}${proyY > 0 ? ` · ${Math.round(capY / proyY * 100)} % de lo proyectado` : ''}</span></div>
        <div><b>${d.ice == null ? '—' : esc(App.num(d.ice, 1))}</b><span>ICE${puesto >= 0 ? ` · puesto ${puesto + 1} de ${ranking.length} en el portafolio` : ''}</span></div>
        ${viejas.length ? `<details class="ig-viejas"><summary>${viejas.length} campo${viejas.length === 1 ? '' : 's'} del método anterior</summary><div class="props">${viejas.map(fila).join('')}</div><p class="ig-nota">Quedan guardados; el ICE ya no los usa.</p></details>` : ''}
      </aside>`;
      const kl = `<div class="kl pf-kl fi-kl"><span>Creada <b>${esc(App.d.ago(p.created_at))}</b></span>${p.updated_by_name ? `<span>última edición <b>${esc(p.updated_by_name)}</b>, ${esc(App.d.ago(p.updated_at))}</span>` : ''}${ro ? '' : '<span>Todo se edita en su lugar, con un clic</span>'}</div>`;
      const barra = `<div class="f3-bar">${kl}<span class="sp"></span>${ro ? '' : '<button class="btn sm" data-p="menu">⋯ Más</button>'}</div>`;
      const IRA = [['ig-que', 'Qué es'], ['ig-equipo', 'Equipo'], ['ig-ice', 'Priorización (ICE)'], ['ig-seg', 'Seguimiento']].concat(otros.length ? [['ig-otros', 'Otros datos']] : []);
      box.innerHTML = App.seg('Ir a', IRA, aIce ? 'ig-ice' : 'ig-que', 'data-ig-ir') + barra + `<div class="ig"><div class="ig-a">${qe}${eq}${ice}${sg}${ot}</div>${kp}</div>`;
      if (aIce) requestAnimationFrame(() => { const bl = document.getElementById('ig-ice'); if (bl) bl.scrollIntoView({ block: 'start' }); });
    } else if (tab === 'cronograma') {
      // El cronograma con sus novedades al lado (en pantallas angostas, debajo)
      const abierto = App.store.get('nv.panel', true);
      box.innerHTML = `<div class="cr-grid ${abierto ? '' : 'sin-nv'}"><div id="crPlan"></div><aside class="nv-panel" id="nvPanel" aria-label="Novedades"></aside></div>`;
      App.PlanHost.render($('#crPlan', box), id);
      App.Novedades.panel($('#nvPanel', box), id);
    } else if (tab === 'caso') {
      const at = App.TableroVisual && App.TableroVisual.atipicoDe ? App.TableroVisual.atipicoDe(id) : [];
      if (at.length) setTimeout(() => { const bx = $('#pTab', main); if (bx && !bx.querySelector('.tv-atip')) bx.insertAdjacentHTML('afterbegin', `<div class="tv-atip"><i class="ico ico-alerta"></i><span><b>Revisar las cifras:</b> en ${at.map(z => z.y).join(' y ')} este caso aporta ${at.map(z => App.moneyShort(z.top.v)).join(' y ')}, más de 4 veces lo que suma todo el portafolio en un año normal (${App.moneyShort(at[0].med)}). Confirme que las cifras están en la unidad correcta (pesos o millones).</span></div>`); }, 0);
      App.Caso.editor(box, id);
    } else if (tab === 'valor') {
      box.innerHTML = `${App.seg('Ver', SUBV.map(([k, t]) => [k, t, k === 'okr' && nOkr ? ` <span class="n">${nOkr}</span>` : k === 'captura' && pendCap ? ` <span class="n a">${pendCap} por confirmar</span>` : '']), sub, 'data-vsub')}<div id="pSub"></div>`;
      const sb = $('#pSub', box);
      if (sub === 'okr') App.Valor.okrProyecto(sb, id); else App.Valor.captura(sb, id);
    } else if (tab === 'riesgos') {
      App.Riesgos.render(box, id); // la IA es un botón dentro de la barra de filtros de riesgos
    } else {
      const abiertos = ses.flatMap(s => (s.compromisos || []).filter(k => !k.hecho && (k.texto || '').trim())).length;
      box.innerHTML = `<div class="vl-bar"><div class="vl-res"><span><b>${ses.length}</b>${ses.length === 1 ? 'sesión' : 'sesiones'}</span><span>${prox ? `próximo <b>${esc(App.d.fmtShort(prox.fecha))}</b>` : 'sin comité programado'}</span><span><b>${abiertos}</b>${abiertos === 1 ? 'compromiso abierto' : 'compromisos abiertos'}</span></div><span class="sp"></span>${ro ? '' : '<button class="btn primary sm" data-p="agendar">Agendar en comité</button>'}<a class="btn sm" href="#/agenda">Ver el comité</a></div><div class="card-box">
        ${ses.length ? `<table class="lst"><thead><tr><th>Fecha</th><th>Comité</th><th>Estado</th><th>Temas</th><th>Decisiones</th></tr></thead><tbody>${ses.map(s => `<tr class="clic" data-ses="${s.id}"><td style="white-space:nowrap"><b>${esc(App.d.fmt(s.fecha))}</b><div class="faint" style="font-size:11px">${esc(s.hora_ini || '')}</div></td><td><span class="pill cl-${App.Agenda.colorOf(s)}">${esc(App.Agenda.tituloOf(s))}</span></td><td>${esc(s.estado || 'Programada')}</td><td class="muted" style="max-width:260px">${esc((s.temas || '').slice(0, 140))}</td><td style="max-width:300px">${esc((s.decisiones || '').slice(0, 180))}</td></tr>`).join('')}</tbody></table>`
          : '<div class="empty-box"><b>Esta iniciativa aún no ha pasado por comité</b>Agenda una sesión para presentarlo.</div>'}</div>`;
    }

    App.Proyecto._teclas = ev => { if (!ev.altKey || !/^#\/proyectos\/[^/]+/.test(location.hash) || /input|textarea|select/i.test((document.activeElement || {}).tagName || '')) return; if (ev.key === 'ArrowLeft' && ant) { ev.preventDefault(); App.go(ir(ant)); } if (ev.key === 'ArrowRight' && sig) { ev.preventDefault(); App.go(ir(sig)); } };
    main.onclick = e => {
      if (e.target.closest('.burger')) return App.toggleSide();
      if (e.target.closest('[data-nv-ver]') && tab === 'cronograma') { e.preventDefault(); const pn = $('#nvPanel', main); if (pn) pn.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
      const ne = e.target.closest('[data-nav=elegir]');
      if (ne) return App.pickList(ne, { multi: false, placeholder: 'Buscar iniciativa…', empty: 'No hay iniciativas', selected: [id],
        items: ids.map(x => ({ id: x, label: nomb(x), color: App.projectColor(App.byId('projects', x)) })), onSave: x => { if (x && x !== id) App.go(ir(x)); } });
      const cp = e.target.closest('[data-comp]'); if (cp) return compartirMenu(cp, tab, sub, id);
      const is = e.target.closest('[data-isub]'); if (is) { App.store.set('ficha.info', is.dataset.isub); return App.render(); }
      const vs = e.target.closest('[data-vsub]'); if (vs) return App.go(`#/proyectos/${id}/valor/${vs.dataset.vsub}`);
      const s = e.target.closest('[data-ses]'); if (s) return App.Agenda.openSession(s.dataset.ses);
      const fr = e.target.closest('[data-h=frase]'); if (fr && !roE) return App.editText(fr, p.frase || '', { placeholder: 'En una frase: qué cambia con esta iniciativa', width: 420, onSave: v => App.guard(async () => { await App.patch('projects', id, { frase: String(v || '').slice(0, 500) }); App.render(); }) });
      if (tab === 'info' && !roE) { const v = e.target.closest('.props .v'); if (v && !e.target.closest('a') && (!ro || (v.dataset.col !== (ec && ec.id) && v.dataset.col !== tc.id))) return App.Tabla.openEditor(v, id, v.dataset.col); }
      const irB = e.target.closest('[data-ig-ir]'); if (irB) { const bl = document.getElementById(irB.dataset.igIr); box.querySelectorAll('[data-ig-ir]').forEach(x => x.classList.toggle('on', x === irB)); if (bl) bl.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (tab === 'info' && !roE) {
        if (e.target.closest('[data-ig-inv]') && App.PlanHost) return App.PlanHost.involucrados(id);
        const tzb = e.target.closest('[data-ig-tz]');
        if (tzb) return App.editText(tzb, '', { placeholder: 'Qué pasó, p. ej. «Se aprobó el piloto en comité»', width: 420, onSave: v => { v = String(v || '').trim(); if (!v) return; const hoyS = App.d.today(), fch = `${hoyS.slice(8, 10)}/${hoyS.slice(5, 7)}`, prev = String((p.props || {}).trazabilidad || '').trim();
          App.guard(async () => { await App.patch('projects', id, { props: { trazabilidad: (`${fch}: ${v}` + (prev ? '\n' + prev : '')).slice(0, 4000) } }); App.toast('Nota agregada'); App.render(); }); } });
        const ik = e.target.closest('[data-ig-ice]'); if (ik && !ro) return iceFactor(ik, p, ik.dataset.igIce);
        const ed = e.target.closest('[data-ig-ed]') || (!e.target.closest('[data-p]') && e.target.closest('[data-ig-col]'));
        if (ed) { const k = ed.dataset.igEd || ed.dataset.igCol; if (ro && k === (ec && ec.id)) return; return App.Tabla.openEditor(ed, id, k); }
      }
      const b = e.target.closest('[data-p]'); if (!b || ro) return;
      const a = b.dataset.p;
      if (a === 'titulo') App.Tabla.openEditor(b, id, tc.id);
      if (a === 'estado' && ec) App.Tabla.openEditor(b, id, ec.id);
      if (a === 'ice') return iceEditor(b, p);
      if (a === 'avanzar' && ec) { const nueva = b.dataset.fase; if (!confirm(`¿Pasar «${App.projectName(p)}» a ${nueva}?\n\nQueda como novedad automática. Si lo decidió el comité, regístralo también en la sesión.`)) return;
        return App.guard(async () => { await App.patch('projects', id, { props: { [ec.id]: nueva } }); App.toast('Cambió de fase'); App.render(); }); }
      if (a === 'editar') { App.store.set('ficha.info', 'campos'); return App.render(); }
      if (a === 'agendar') App.Agenda.openNewSession(App.d.add(App.d.today(), 7), { proyectos: [id] });
      if (a === 'ia') return App.guard(async () => { await App.patch('projects', id, { ia: 'no' }); App.toast('Ya no se marca como iniciativa de IA'); App.render(); });
      if (a === 'menu') App.menu(b, [{ id: 'ia', label: App.esIA(p) ? 'Quitar la marca de IA' : 'Marcar como iniciativa de IA' }, { id: 'agenda', label: 'Agendar en comité' }, '-', { id: 'del', label: 'Eliminar iniciativa', danger: true }], m => {
        if (m === 'ia') return App.guard(async () => { const si = !App.esIA(p); await App.patch('projects', id, { ia: si ? 'si' : 'no' }); App.toast(si ? 'Marcada como iniciativa de IA' : 'Ya no se marca como iniciativa de IA'); App.render(); });
        if (m === 'pdf') return App.Exportar.pdf('ficha', id);
        if (m === 'enlace') return App.Exportar.compartir(b, id, 'ficha');
        if (m === 'tabla') App.go('#/proyectos');
        if (m === 'agenda') App.Agenda.openNewSession(App.d.add(App.d.today(), 7), { proyectos: [id] });
        if (m === 'del') confirmDelete(id);
      });
    };
  }

  // «Compartir» de cada sección: PDF, Excel y enlace de solo lectura de lo que se está viendo
  const SEC_TXT = { cronograma: 'el cronograma', caso: 'el caso de negocio', riesgos: 'los riesgos', valor: 'la captura de valor y los OKR', info: 'la ficha completa' };
  function compartirMenu(b, tab, sub, id) {
    const E = App.Exportar, p = App.byId('projects', id), c = App.caseOf(id), nom = App.projectName(p);
    const enlaceTipo = tab === 'cronograma' ? 'cronograma' : tab === 'caso' ? 'caso' : 'ficha';
    const items = [{ head: 'Compartir ' + (SEC_TXT[tab] || 'esta sección') }, { id: 'pdf', label: 'Descargar PDF', sub: 'listo para imprimir o enviar' }, { id: 'xlsx', label: 'Descargar Excel', sub: 'con las cifras para trabajar' }]
      .concat(App.esAdmin() ? ['-', { id: 'enlace', label: 'Enlace de solo lectura', sub: enlaceTipo === 'ficha' && tab !== 'info' ? 'muestra la ficha completa' : 'para quien no tiene usuario' }] : []);
    App.menu(b, items, m => {
      if (m === 'enlace') return E.compartir(b, id, enlaceTipo);
      if (tab === 'caso' && !c) return App.toast('Esta iniciativa aún no tiene caso de negocio', true);
      if (m === 'pdf') {
        if (tab === 'cronograma' || tab === 'caso') return E.pdf(tab, id);
        if (tab === 'riesgos') return E.pdf('riesgos', id);
        if (tab === 'valor') { const t = (SUBV.find(x => x[0] === sub) || SUBV[0])[1]; return E.pdfVista(nom, t, [document.getElementById('pSub')], `${t}-${nom}`); }
        return E.pdf('ficha', id);
      }
      if (m === 'xlsx') {
        if (tab === 'cronograma') return E.cronogramaXlsx(id);
        if (tab === 'caso') { const l = document.createElement('a'); l.href = `/api/cases/${c.id}/excel`; l.download = ''; document.body.appendChild(l); l.click(); l.remove(); return; }
        if (tab === 'riesgos') return App.Riesgos.excel(id);
        if (tab === 'valor') return App.Valor.excel(id);
        return camposXlsx(p);
      }
    }, 260);
  }
  // Información general en Excel: cada campo de la iniciativa con su valor
  function camposXlsx(p) {
    const tc = App.titleCol(), txt = v => v == null ? '' : Array.isArray(v) ? v.map(x => x && typeof x === 'object' ? x.name || x.nombre || '' : x).join(', ') : typeof v === 'boolean' ? (v ? 'Sí' : 'No') : typeof v === 'object' ? (v.name || v.nombre || '') : String(v);
    const filas = [['Iniciativa', App.projectName(p)], ['Qué es', p.frase || '']].concat(App.S.columns.filter(c => c.id !== tc.id).map(c => [c.name, txt((p.props || {})[c.id])]));
    App.Exportar.xlsx('ficha-' + App.projectName(p), [{ nombre: 'Información general', columnas: [{ t: 'Campo', ancho: 34 }, { t: 'Valor', ancho: 70 }], filas }]);
  }

  // Proyectado y captado del año para la ficha (misma regla que el tablero)
  function filaDe(id) {
    try { const d = App.Dash && App.Dash.datos ? App.Dash.datos({ anio: null, estado: '', tipo: '', alcance: 'todos', conEjemplo: true }) : null; return d ? d.filas.find(x => x.p.id === id) || null : null; } catch (e) { return null; }
  }

  // ICE con el método de la Oficina: Income × Confidence ÷ Effort × OS.
  // Cada factor se elige con su escala; «Automático» deja que se calcule del caso y del cronograma.
  function iceVista(box, p, ro) {
    const d = App.ICE.detalle(p) || {}, nl = Array.isArray(d.notas) ? d.notas : [], nt = rx => nl.filter(x => rx.test(x)).join(' · ') || null, n = { income: nt(/^Income/), conf: nt(/^Confianza/), esf: nt(/^Esfuerzo/), os: nt(/^OS/) };
    const F = [['Income', d.income, 'dinero captado o ahorrado a dos años, en escala de 1 a 55', n.income], ['Confianza', d.conf != null ? d.conf + ' %' : null, 'qué tan seguros estamos de lograrlo', n.conf], ['Esfuerzo', d.esf != null ? d.esf + ' %' : null, 'tiempo y recursos que pide (más alto, más esfuerzo)', n.esf], ['OS', d.os, 'alineación con los objetivos del semestre', n.os]];
    box.innerHTML = `<div class="vl-bar"><div class="vl-res"><span><b>${d.ice == null ? '—' : esc(App.num(d.ice, 1))}</b>ICE</span><span>${d.oficina ? 'va a la Oficina de Valor (Income 3 o más)' : d.income != null ? 'por debajo del umbral de la Oficina' : ''}</span></div><span class="sp"></span>${ro ? '' : '<button class="btn primary sm" data-p="ice">Editar ICE</button>'}</div>
      <p class="faint vl-nota">ICE = Income × Confianza ÷ Esfuerzo × OS. Con caso de negocio, el Income sale del caso (el registrado antes queda como Income inicial). Confianza y Esfuerzo que no registre la Oficina se calculan con el caso y el cronograma.</p>
      <div class="ice-f">${F.map(([t, v, s, nota]) => `<div><b>${v == null ? '—' : esc(String(v))}</b><span class="t">${t}</span><small>${esc(s)}</small>${nota ? `<small class="nota">${esc(nota)}</small>` : ''}</div>`).join('')}</div>`;
  }
  // Cada cifra del ICE se fija a mano o se deja automática, desde la misma cuenta
  function iceFactor(anchor, p, k) {
    const I = App.ICE, v = p.props || {};
    const auto = I.detalle({ ...p, props: { ...v, ice_income: null, ice_confianza: null, ice_esfuerzo: null, ice_os: null } }) || {};
    const RANGO = ['≤ $50 M', '$51–200 M', '$201–600 M', '$601 M–1.200 M', '$1.201–2.200 M', '$2.201–4.200 M', '$4.201–8.200 M', '$8.201–16.200 M', '> $16.201 M'];
    const colOS = App.S.columns.find(c => c.id === 'ice_os'), opOS = ((colOS && colOS.options) || []).map(o => o.label || o.name || o);
    const A = { ice_income: auto.income, ice_confianza: auto.conf != null ? auto.conf + ' %' : null, ice_esfuerzo: auto.esf != null ? auto.esf + ' %' : null, ice_os: 1 }[k];
    const head = { ice_income: 'Income: dinero captado o ahorrado a dos años', ice_confianza: 'Confianza en que el impacto se materialice', ice_esfuerzo: 'Esfuerzo: tiempo de implementación', ice_os: 'Alineación con los objetivos del semestre' }[k];
    const ops = k === 'ice_income' ? I.FIB.map((n, i) => ({ id: String(n), label: `${n}`, sub: RANGO[i] }))
      : k === 'ice_os' ? [[0.75, 'No alineado'], [1, 'Alineado'], [1.25, 'Prioridad del semestre']].map(([n, t]) => ({ id: String(n), label: String(n).replace('.', ','), sub: t }))
      : (k === 'ice_confianza' ? [[100, 'total'], [75, 'alta'], [50, 'media'], [25, 'baja']] : [[100, '6 meses o más'], [75, '4 a 6 meses'], [50, '2 a 4 meses'], [25, 'menos de 2 meses']]).map(([n, t]) => ({ id: String(n), label: n + ' %', sub: t }));
    App.menu(anchor, [{ head: App.esc(head) }, { id: '', label: 'Automático', sub: A != null ? `hoy da ${String(A).replace('.', ',')}` : 'sin datos para calcularlo' }, '-', ...ops], val => {
      let nv = val === '' ? null : Number(val);
      if (k === 'ice_os' && nv != null) nv = opOS.find(o => I.leeOS(o) === nv) || String(nv).replace('.', ',');
      App.guard(async () => { await App.patch('projects', p.id, { props: { [k]: nv } }); App.toast('ICE actualizado'); App.render(); });
    }, 260);
  }
  function iceEditor(anchor, p) {
    const I = App.ICE, v = p.props || {};
    const auto = I.detalle({ ...p, props: { ...v, ice_income: null, ice_confianza: null, ice_esfuerzo: null, ice_os: null } });
    const RANGO = ['≤ $50 M', '$51–200 M', '$201–600 M, umbral Oficina', '$601 M–1.200 M', '$1.201–2.200 M', '$2.201–4.200 M', '$4.201–8.200 M', '$8.201–16.200 M', '> $16.201 M'];
    const sel = (k, actual, autoV, ops) => `<select class="fld" data-ice="${k}" style="margin:2px 0 8px"><option value="">Automático${autoV != null ? ', ' + autoV : ', sin datos'}</option>${ops.map(([val, l]) => `<option value="${val}" ${actual != null && String(actual) === String(val) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const osAct = I.leeOS(v.ice_os);
    const pop = App.openPop(anchor, `<div class="lbl">ICE = Income × Confidence ÷ Effort × OS</div>
      <div style="padding:0 10px"><label class="hint" style="margin:0">${auto.income != null && App.caseOf(p.id) ? `Income inicial, la estimación antes del caso. <b>El ICE usa el del caso: ${auto.income}</b>` : 'Income, dinero captado o ahorrado a dos años'}</label>${sel('ice_income', I.fib(v.ice_income), auto.income, I.FIB.map((n, i) => [n, `${n}, ${RANGO[i]}`]))}
      <label class="hint" style="margin:0">Confidence, confianza en que el impacto se materialice</label>${sel('ice_confianza', I.redondeaPct(v.ice_confianza), auto.conf != null ? auto.conf + ' %' : null, [[100, '100 %, total'], [75, '75 %, alta'], [50, '50 %, media'], [25, '25 %, baja']])}
      <label class="hint" style="margin:0">Effort, tiempo y esfuerzo de implementación</label>${sel('ice_esfuerzo', I.redondeaPct(v.ice_esfuerzo), auto.esf != null ? auto.esf + ' %' : null, [[100, '100 %, 6 meses o más'], [75, '75 %, 4 a 6 meses'], [50, '50 %, 2 a 4 meses'], [25, '25 %, menos de 2 meses']])}
      <label class="hint" style="margin:0">OS, alineación con los objetivos del semestre</label>${sel('ice_os', osAct, 1, [[0.75, '0,75, no alineado'], [1, '1, alineado'], [1.25, '1,25, prioridad del semestre']])}
      <div data-ice-res style="font-size:13px;margin:4px 0 8px"></div></div>
      <div class="row" style="justify-content:flex-end;padding:0 10px 8px"><button class="btn primary sm" data-ice-ok>Guardar</button></div>`, { width: 360, nofocus: true });
    const leer = () => { const o = {}; pop.querySelectorAll('[data-ice]').forEach(x => { o[x.dataset.ice] = x.value === '' ? null : Number(x.value); }); return o; };
    const OSN = { 0.75: '0,75, No alineado', 1: '1, Alineado', 1.25: '1,25, Prioridad del semestre' };
    const props = o => ({ ice_income: o.ice_income, ice_confianza: o.ice_confianza, ice_esfuerzo: o.ice_esfuerzo, ice_os: o.ice_os == null ? null : OSN[o.ice_os] });
    const pintar = () => { const d = I.detalle({ ...p, props: { ...v, ...props(leer()) } });
      pop.querySelector('[data-ice-res]').innerHTML = d.ice == null ? `<span class="faint">${App.esc(d.notas[0])}</span>` : `ICE = <b>${App.esc(App.num(d.ice, 1))}</b> <span class="faint">(${d.income} × ${d.conf} % ÷ ${d.esf} % × ${String(d.os).replace('.', ',')})${d.oficina === false ? ', bajo el umbral de la Oficina (Income < 3)' : ''}</span>`; };
    pintar();
    pop.onchange = pintar;
    pop.onclick = e => { if (!e.target.closest('[data-ice-ok]')) return; const ps = props(leer()); App.closePop(true);
      App.guard(async () => { await App.patch('projects', p.id, { props: ps }); App.toast('ICE actualizado'); App.render(); }); };
  }

  function confirmDelete(id) {
    const p = App.byId('projects', id); if (!p) return;
    const n = App.actsOf(id).length, c = App.caseOf(id);
    if (!confirm(`¿Enviar «${App.projectName(p)}» a la papelera?\n\nSe va con sus ${n} actividades${c ? ' y su caso de negocio' : ''}. Se puede restaurar completa durante 30 días desde Portafolio → Papelera.`)) return;
    App.guard(async () => { await App.remove('projects', id); App.toast('Enviada a la papelera. Se puede restaurar durante 30 días.'); App.go('#/proyectos'); });
  }

  App.Proyecto = { render, confirmDelete, iceEditor };
})();
