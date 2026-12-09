/* Guía de tipos de valor: cómo se clasifica, se calcula y se suma cada beneficio.
   Se abre desde cualquier elemento con [data-guia-valor] (Portafolio, caso de negocio, menú de tipo de valor, Armar con IA). */
(function () {
  const { esc } = App;
  const dot = id => `<span class="cat-dot cat-${id}"></span>`;
  const PREGUNTAS = [
    ['¿Se venden unidades que sin la iniciativa no se venderían?', 'ingresos', 'Más conversión, mejor precio, un producto o canal nuevo.'],
    ['¿Se vende, se escritura o se recauda más rápido?', 'velocidad', 'La venta igual iba a ocurrir, pero llega antes: el valor es el costo financiero que se ahorra.'],
    ['¿Evita que se caiga una venta firmada cuyo dinero aún no llega?', 'retencion', 'Desistimientos evitados: la plata es futura (cuotas, crédito, escrituración) y la iniciativa evita que se vaya.'],
    ['¿Deja de pagarse un gasto?', 'ahorro', 'Un proveedor, una licencia, un reproceso, una comisión.'],
    ['¿Evita contratar o permite reasignar personas?', 'eficiencia', 'Cargos, horas extra o tercerización que ya no hacen falta.'],
    ['¿Libera horas sin mover cargos?', 'tiempo', 'Se lleva a pesos con el costo hora cargado de quien las libera.'],
    ['¿Evita una pérdida que podía ocurrir?', 'riesgo', 'Costo financiero de la mora, castigos de cartera, multas, fraudes.'],
  ];
  const GRUPOS = [
    ['nuevo', 'Ventas', 'El centro del negocio. Se registra el margen que deja la venta, no la venta completa: es lo que de verdad queda para Amarilo.',
      [['ingresos', 'Unidades adicionales × valor promedio × margen'], ['velocidad', 'Saldo que llega antes × días ganados × tasa de financiación'], ['retencion', 'Desistimientos evitados × (margen que se pierde si la unidad no se revende + costo de revenderla + costo financiero del tiempo sin vender)']]],
    ['efi', 'Menos costos', 'Mueve la línea de gastos. Se registra lo que se deja de gastar, en pesos, en tres frentes: costos, personal y tiempo.',
      [['ahorro', 'Gasto antes − gasto después'], ['eficiencia', 'Cargos, horas extra o tercerización que se evitan × su costo'], ['tiempo', 'Horas liberadas × costo hora cargado (salario + prestaciones + puesto)']]],
    ['perd', 'Pérdida evitada', 'Evita que algo malo cueste plata. Se registra la pérdida esperada que deja de ocurrir.',
      [['riesgo', 'Exposición × reducción de la probabilidad (o del monto) de la pérdida']]],
  ];
  const EJEMPLOS = [
    ['Automatización de cotizaciones', 'Dos filas en el caso: <b>Tiempo liberado</b> de los asesores (si atienden más clientes) y <b>Más ventas</b> por la mayor conversión (cotizaciones × aumento de conversión × valor del negocio × margen). Si las horas liberadas se usan justamente para vender más, cuente solo la venta: es el mismo beneficio.'],
    ['Riesgo de desistimiento', '<b>Ventas aseguradas</b> (grupo Ventas). La plata de una venta firmada todavía no ha llegado, y un desistimiento no la pierde toda: la unidad vuelve al inventario y se puede revender. Por eso el valor es lo que <i>cuesta</i> el desistimiento: desistimientos evitados × (costo de revender: comisión y pauta + costo financiero de los meses sin vender + descuento o margen que se pierde si se revende más barato o no se alcanza a revender). Si el proyecto además trae ventas nuevas (por ejemplo, porque el cliente satisfecho refiere), eso es otra fila: <b>Más ventas</b>.'],
    ['Contact Cartera con IA', '<b>Cartera y riesgos</b>: el costo financiero de los días de mora que se recortan y los castigos de cartera que se evitan. No es todo el recaudo: esa plata ya era de Amarilo, solo llega antes. Las horas de los analistas van como <b>Personal</b> (si se evita contratar) o <b>Tiempo liberado</b>.'],
  ];
  function html() {
    return `<div class="gv"><header class="ia-dr-h"><div><b>Cómo clasificar y sumar el valor</b><small>Para no sumar peras con manzanas</small></div><span class="sp"></span><button class="t-lnk" data-gv-cerrar>Cerrar</button></header>
      <div class="gv-regla"><b>La regla</b><p>Todo se lleva a <b>pesos de utilidad</b>: lo que cambia el resultado de Amarilo. Una venta adicional cuenta por su margen, un ahorro cuenta completo y las horas liberadas por su costo hora. Lo que todavía no tiene cifra queda como <b>Por cuantificar</b> hasta que el caso de negocio lo lleve a pesos.</p></div>
      <h3>1. ¿Qué tipo de valor es? Responda en este orden</h3>
      <ol class="gv-p">${PREGUNTAS.map(([q, c, d]) => `<li><b>${esc(q)}</b><span>${dot(c)}${esc(App.catLabel(c))}</span><small>${esc(d)}</small></li>`).join('')}</ol>
      <p class="gv-n">Una iniciativa puede tener varios tipos: una fila por beneficio en el caso de negocio, cada una con su cálculo. <b>Cuando trae varios tipos</b> (por ejemplo, ventas nuevas y desistimientos evitados), cada uno va en su fila con su cálculo; el valor de la iniciativa es la suma de sus filas, y en el Tablero cada peso se ve en su grupo.</p>
      <h3>2. Cómo se agrupan y cómo se calcula cada uno</h3>
      <div class="gv-g">${GRUPOS.map(([g, t, d, cs]) => `<div class="gv-gr"><div class="gv-gh"><i style="background:${App.GRUPO_COL[g]}"></i><b>${esc(t)}</b></div><p>${esc(d)}</p><table>${cs.map(([c, f]) => `<tr><td>${dot(c)}${esc(App.catLabel(c))}</td><td>${esc(f)}</td></tr>`).join('')}</table></div>`).join('')}</div>
      <h3>3. Cómo se suma</h3>
      <p class="gv-n"><b>Valor total = Ventas + Menos costos + Pérdida evitada</b>. El Tablero, el Portafolio y la captura muestran el total y lo abren por grupo, así se ve de dónde viene el valor. Dos cuidados:</p>
      <ul class="gv-l"><li><b>No contar dos veces.</b> Si un mismo efecto aparece en dos tipos (horas que se vuelven ventas), se cuenta una sola vez, en el que llega a pesos.</li><li><b>Cada cifra con su cálculo.</b> Volumen × cambio × valor unitario, con la fuente del dato. Lo estimado se marca como supuesto.</li></ul>
      <h3>4. Ejemplos del portafolio</h3>
      <div class="gv-ej">${EJEMPLOS.map(([t, d]) => `<div><b>${esc(t)}</b><p>${d}</p></div>`).join('')}</div></div>`;
  }
  function abrir() { App.closePop && App.closePop(true); App.openDrawer(html()); }

  /* ---------- Elegir el tipo de valor de una iniciativa ---------- */
  // Con caso de negocio: el tipo sale de cada fila de beneficio del caso, así que se elige fila por fila.
  // Sin caso: se elige entre los tipos del sitio y se guarda en la columna «Tipo de valor».
  const ORDEN = () => App.GRUPOS.flatMap(g => g[2]);
  // Un grupo de un solo tipo va sin encabezado (no repite «Pérdida evitada: Cartera y riesgos» como dos niveles)
  const opciones = sel => App.GRUPOS.map(g => { const o = g[2].map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(g[2].length > 1 ? App.catLabel(k) : g[1] === App.catLabel(k) ? g[1] : g[1] + ': ' + App.catLabel(k))}</option>`).join('');
    return g[2].length > 1 ? `<optgroup label="${esc(g[1])}">${o}</optgroup>` : o; }).join('');
  const hojaFlujo = lb => { const F = lb.flujo || {}; return lb.hojas[F.hoja != null ? F.hoja : lb.hojas.length - 1]; };
  const valoresDe = v => [].concat(v || []).flatMap(x => String(x).split(/\s*,\s*/)).filter(Boolean);
  const esEstandar = c => { const std = new Set(App.CATS.map(x => x.label)); return (c.options || []).length && (c.options || []).every(o => std.has(o.name)); };
  function editarTipo(anchor, pid, col, despues) {
    if (!App.canEdit()) return;
    const p = App.byId('projects', pid), caso = App.caseOf(pid); if (!p) return;
    const conLibro = !!(caso && caso.libro && (caso.libro.hojas || []).length);
    const ben = caso ? (conLibro ? App.Libro.flujos(caso.libro) : caso.flujos || []).map((f, i) => ({ f, i })).filter(z => z.f.tipo === 'beneficio') : [];
    const ayudaCol = !esEstandar(col) && App.esAdmin() ? `<div class="tve-old">La columna aún tiene las opciones que vinieron de Notion (${(col.options || []).length}). <button class="t-lnk" data-tve-limpiar>Pasar todas las iniciativas a los tipos del sitio</button></div>` : '';
    let cuerpo;
    if (ben.length) {
      cuerpo = `<p class="tve-p">Esta iniciativa tiene caso de negocio: su tipo de valor sale de cada beneficio del caso.</p>
        ${ben.map((z, j) => `<label class="tve-f"><span>${esc(z.f.concepto)}</span><select class="fld" data-tve-fila="${j}">${opciones(z.f.categoria || App.inferCat(z.f.concepto))}</select></label>`).join('')}
        <a class="t-lnk tve-caso" href="#/proyectos/${pid}/caso">Abrir el caso</a>`;
    } else {
      const act = new Set(valoresDe((p.props || {})[col.id]).map(App.catDeTipoValor));
      cuerpo = `<p class="tve-p">Sin caso de negocio: elija qué tipo de valor genera. Puede marcar varios.</p>
        ${App.GRUPOS.map(g => `<div class="tve-g"><b>${esc(g[1])}</b><div class="tve-cs">${g[2].map(k => { const c = App.CATS.find(x => x.id === k); return `<label class="tve-c" title="${esc(c.ayuda || '')}"><input type="checkbox" value="${k}" ${act.has(k) ? 'checked' : ''}><span>${esc(c.label)}</span></label>`; }).join('')}</div></div>`).join('')}`;
    }
    const pop = App.openPop(anchor, `<div class="lbl">Tipo de valor</div><div class="tve">${cuerpo}${ayudaCol}
      <div class="tve-pie"><button class="t-lnk" data-guia-valor>¿Cuál elijo?</button><span class="sp"></span><button class="btn primary sm" data-tve-ok>Guardar</button></div></div>`, { width: 380 });
    pop.onclick = e => {
      if (e.target.closest('[data-tve-limpiar]')) return limpiarColumna(col, despues);
      if (!e.target.closest('[data-tve-ok]')) return;
      App.guard(async () => {
        if (ben.length) {
          const nuevos = [...pop.querySelectorAll('[data-tve-fila]')].map(s => s.value);
          if (conLibro) {
            const lb = JSON.parse(JSON.stringify(caso.libro)), filas = hojaFlujo(lb).filas.filter(f => f.rol);
            const bens = filas.filter(f => f.rol === 'beneficio'); bens.forEach((f, j) => { if (nuevos[j]) f.cat = nuevos[j]; });
            await App.patch('cases', caso.id, { libro: lb, flujos: App.Libro.flujos(lb) });
          } else {
            const fl = JSON.parse(JSON.stringify(caso.flujos || [])); ben.forEach((z, j) => { fl[z.i].categoria = nuevos[j]; });
            await App.patch('cases', caso.id, { flujos: fl });
          }
        } else {
          const ks = [...pop.querySelectorAll('.tve-c input:checked')].map(i => i.value), labels = ks.map(App.catLabel);
          const c = App.S.columns.find(x => x.id === col.id); c.options = c.options || [];
          let cambio = false; labels.forEach(n => { if (!c.options.some(o => o.name === n)) { c.options.push({ name: n, color: colorDe(n) }); cambio = true; } });
          if (cambio) await App.saveColumns();
          await App.Tabla.setValue(pid, col.id, col.type === 'multi' ? labels : labels[0] || '');
        }
        App.closePop(true); App.toast('Tipo de valor guardado'); App.render(); if (despues) despues();
      });
    };
  }
  const COLOR = { ingresos: 'naranja', velocidad: 'naranja', retencion: 'cafe', ahorro: 'azul', eficiencia: 'verde', tiempo: 'amarillo', riesgo: 'rosa', otro: 'gris' };
  const colorDe = label => COLOR[(App.CATS.find(x => x.label === label) || {}).id] || 'gris';
  // Una sola vez, a pedido del administrador: las opciones de Notion pasan a los tipos del sitio en todas las iniciativas
  function limpiarColumna(col, despues) {
    const ps = App.S.projects.filter(p => valoresDe((p.props || {})[col.id]).length);
    const cambios = ps.map(p => { const ks = [...new Set(valoresDe(p.props[col.id]).map(App.catDeTipoValor))].sort((a, b) => ORDEN().indexOf(a) - ORDEN().indexOf(b)); return { p, antes: valoresDe(p.props[col.id]).join(', '), ks }; });
    const res = {}; cambios.forEach(z => { const k = z.antes + ' → ' + z.ks.map(App.catLabel).join(', '); res[k] = (res[k] || 0) + 1; });
    if (!confirm(`Se cambia el tipo de valor de ${ps.length} iniciativas:\n\n${Object.entries(res).map(([k, n]) => `• ${k} (${n})`).join('\n')}\n\nY la columna queda con los ${ORDEN().length} tipos del sitio. ¿Continuar?`)) return;
    App.guard(async () => {
      const c = App.S.columns.find(x => x.id === col.id);
      c.options = ORDEN().map(k => ({ name: App.catLabel(k), color: COLOR[k] || 'gris' }));
      await App.saveColumns();
      for (const z of cambios) { const labels = z.ks.map(App.catLabel); await App.Tabla.setValue(z.p.id, col.id, col.type === 'multi' ? labels : labels[0] || ''); }
      App.closePop(true); App.toast(`Listo: ${ps.length} iniciativas con los tipos de valor del sitio`); App.render(); if (despues) despues();
    });
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-guia-valor]')) { e.preventDefault(); return abrir(); }
    if (e.target.closest('[data-gv-cerrar]')) App.closeDrawer();
  });
  /* ---------- Revisar el tipo de valor de todas las iniciativas, una por una ---------- */
  const colTV = () => App.S.columns.find(c => c.id === 'tipo_valor') || App.S.columns.find(c => /tipo de valor/i.test(c.name));
  function tiposDe(p, col) {
    const caso = App.caseOf(p.id);
    const ben = caso ? (caso.libro && (caso.libro.hojas || []).length ? App.Libro.flujos(caso.libro) : caso.flujos || []).filter(f => f.tipo === 'beneficio') : [];
    if (ben.length) return { de: 'caso', ks: [...new Set(ben.map(App.catOf))], viejo: [] };
    const vals = col ? valoresDe((p.props || {})[col.id]) : [], std = new Set(App.CATS.map(x => x.label).concat(Object.keys(App.CATS_ANTES || {})));
    return { de: 'columna', ks: [...new Set(vals.map(App.catDeTipoValor))], viejo: vals.filter(v => !std.has(v)) };
  }
  function revisarHTML() {
    const col = colTV(), ps = App.projectsSorted().filter(p => !App.esEjemplo || !App.esEjemplo(p));
    const filas = ps.map(p => ({ p, ...tiposDe(p, col) }));
    const pend = filas.filter(z => z.de === 'columna' && (z.viejo.length || !z.ks.length)), listos = filas.filter(z => !pend.includes(z));
    const fila = z => `<div class="tvr-f"><div class="tvr-n"><b>${esc(App.projectName(z.p))}</b><small>${z.de === 'caso' ? 'Según su caso de negocio' : z.viejo.length ? 'Notion decía: ' + esc(z.viejo.join(', ')) : z.ks.length ? 'Elegido en el sitio' : 'Sin tipo de valor'}</small></div>
      <div class="tvr-t">${z.ks.length ? z.ks.sort((a, b) => ORDEN().indexOf(a) - ORDEN().indexOf(b)).map(k => `<span class="pf-tv" style="--c:var(--cat-${k})">${esc(App.catLabel(k))}</span>`).join('') : '<span class="faint">—</span>'}</div>
      <button class="btn sm" data-tvr-ed="${z.p.id}">${z.de === 'caso' ? 'Ver filas' : 'Elegir'}</button></div>`;
    return `<div class="tvr"><header class="ia-dr-h"><div><b>Revisar tipos de valor</b><small>Iniciativa por iniciativa. <button class="t-lnk" data-guia-valor>¿Cuál elijo?</button></small></div><span class="sp"></span><button class="t-lnk" data-gv-cerrar>Cerrar</button></header>
      ${col && !esEstandar(col) && App.esAdmin() ? `<div class="tve-old">${pend.length ? `${pend.length} iniciativas aún tienen el tipo que vino de Notion. Puede elegir una por una, o <button class="t-lnk" data-tve-limpiar>pasarlas todas de una vez</button> (le muestro el resumen antes).` : `La lista de la columna tiene nombres anteriores de los tipos. <button class="t-lnk" data-tve-limpiar>Actualizarla con los nombres nuevos</button> (le muestro el resumen antes).`}</div>` : ''}
      ${pend.length ? `<h3>Por revisar <span class="faint">${pend.length}</span></h3>${pend.map(fila).join('')}` : ''}
      <h3>${pend.length ? 'Ya con los tipos del sitio' : 'Todas las iniciativas'} <span class="faint">${listos.length}</span></h3>${listos.map(fila).join('')}</div>`;
  }
  function pintarRevisar() { const d = App.$('.tvr'); if (d) d.outerHTML = revisarHTML(); }
  function revisar() { App.openDrawer(revisarHTML()); }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-tv-revisar]')) { e.preventDefault(); return revisar(); }
    const b = e.target.closest('[data-tvr-ed]'); if (b) { e.preventDefault(); const col = colTV(); if (col) editarTipo(b, b.dataset.tvrEd, col, pintarRevisar); return; }
    if (e.target.closest('.tvr [data-tve-limpiar]')) { const col = colTV(); if (col) limpiarColumna(col, pintarRevisar); }
  });
  App.GuiaValor = { abrir, editarTipo, revisar };
})();
