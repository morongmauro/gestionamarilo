/* Guía de tipos de valor: cómo se clasifica, se calcula y se suma cada beneficio.
   Se abre desde cualquier elemento con [data-guia-valor] (Portafolio, caso de negocio, menú de tipo de valor, Armar con IA). */
(function () {
  const { esc } = App;
  const dot = id => `<span class="cat-dot cat-${id}"></span>`;
  const PREGUNTAS = [
    ['¿Entra plata que sin la iniciativa no habría entrado?', 'ingresos', 'Más ventas, más conversión, mejor precio, un producto nuevo.'],
    ['¿Evita perder una venta que ya teníamos?', 'retencion', 'Desistimientos evitados, clientes que no se van.'],
    ['¿Deja de salir plata del estado de resultados?', 'ahorro', 'Un proveedor, una licencia o un reproceso que ya no se paga.'],
    ['¿El mismo equipo hace más, o se evita contratar?', 'eficiencia', 'Productividad que se puede expresar en pesos.'],
    ['¿Libera horas de personas?', 'tiempo', 'Solo suma si esas horas se reasignan a algo que vale o evitan contratar. Si no, se reporta en horas y no se suma.'],
    ['¿Evita una pérdida que podía ocurrir?', 'riesgo', 'Multas, castigos de cartera, costo financiero de la mora, fraudes.'],
  ];
  const GRUPOS = [
    ['nuevo', 'Más ingresos', 'Mueve la línea de ventas. Se registra el margen que deja la venta, no la venta completa: es lo que de verdad queda para Amarilo.',
      [['ingresos', 'Unidades o negocios adicionales × valor promedio × margen'], ['retencion', 'Ventas que se iban a caer y no se caen × valor promedio × margen']]],
    ['efi', 'Menos costos', 'Mueve la línea de gastos. Se registra lo que se deja de gastar, en pesos.',
      [['ahorro', 'Costo antes − costo después'], ['eficiencia', 'Costo que se evita (contrataciones, horas extra, tercerización)'], ['tiempo', 'Horas liberadas × costo hora cargado, solo si se reasignan o evitan contratar']]],
    ['perd', 'Pérdida evitada', 'Evita que algo malo cueste plata. Se registra la pérdida esperada que deja de ocurrir.',
      [['riesgo', 'Exposición × reducción de la probabilidad (o del monto) de la pérdida']]],
  ];
  const EJEMPLOS = [
    ['Automatización de cotizaciones', 'Dos filas en el caso: <b>Tiempo liberado</b> de los asesores (si atienden más clientes) y <b>Nuevos ingresos</b> por la mayor conversión (cotizaciones × aumento de conversión × valor del negocio × margen). Si las horas liberadas se usan justamente para vender más, cuente solo la venta: es el mismo beneficio.'],
    ['Riesgo de desistimiento', '<b>Ingresos protegidos</b>: desistimientos evitados × valor del negocio × margen. Si además se ahorran costos de volver a vender la unidad (comisión, publicidad), van como <b>Ahorro</b> en otra fila.'],
    ['Contact Cartera con IA', '<b>Pérdida evitada</b>: el costo financiero de los días de mora que se recortan y los castigos de cartera que se evitan. No es todo el recaudo: esa plata ya era de Amarilo, solo llega antes. Las horas de los analistas van como <b>Eficiencia</b> o <b>Tiempo liberado</b>.'],
  ];
  function html() {
    return `<div class="gv"><header class="ia-dr-h"><div><b>Cómo clasificar y sumar el valor</b><small>Para no sumar peras con manzanas</small></div><span class="sp"></span><button class="t-lnk" data-gv-cerrar>Cerrar</button></header>
      <div class="gv-regla"><b>La regla</b><p>Todo se suma en <b>pesos de utilidad</b>: lo que cambia el resultado de Amarilo. Por eso una venta adicional cuenta por su margen y un ahorro cuenta completo. Lo que no se puede expresar en pesos (horas que no se reasignan, satisfacción, imagen) se reporta aparte y no entra en la suma.</p></div>
      <h3>1. ¿Qué tipo de valor es? Responda en este orden</h3>
      <ol class="gv-p">${PREGUNTAS.map(([q, c, d]) => `<li><b>${esc(q)}</b><span>${dot(c)}${esc(App.catLabel(c))}</span><small>${esc(d)}</small></li>`).join('')}</ol>
      <p class="gv-n">Una iniciativa puede tener varios tipos: una fila por beneficio en el caso de negocio, cada una con su cálculo. Lo que no encaje en ninguno va como <b>Otro</b> y se revisa con la Oficina.</p>
      <h3>2. Cómo se agrupan y cómo se calcula cada uno</h3>
      <div class="gv-g">${GRUPOS.map(([g, t, d, cs]) => `<div class="gv-gr"><div class="gv-gh"><i style="background:${App.GRUPO_COL[g]}"></i><b>${esc(t)}</b></div><p>${esc(d)}</p><table>${cs.map(([c, f]) => `<tr><td>${dot(c)}${esc(App.catLabel(c))}</td><td>${esc(f)}</td></tr>`).join('')}</table></div>`).join('')}</div>
      <h3>3. Cómo se suma</h3>
      <p class="gv-n"><b>Valor total = Más ingresos + Menos costos + Pérdida evitada</b>. El Tablero, el Portafolio y la captura muestran el total y lo abren por grupo, así se ve de dónde viene el valor. Dos cuidados:</p>
      <ul class="gv-l"><li><b>No contar dos veces.</b> Si un mismo efecto aparece en dos tipos (horas que se vuelven ventas), se cuenta una sola vez, en el que llega a pesos.</li><li><b>Cada cifra con su cálculo.</b> Volumen × cambio × valor unitario, con la fuente del dato. Lo estimado se marca como supuesto.</li></ul>
      <h3>4. Ejemplos del portafolio</h3>
      <div class="gv-ej">${EJEMPLOS.map(([t, d]) => `<div><b>${esc(t)}</b><p>${d}</p></div>`).join('')}</div></div>`;
  }
  function abrir() { App.closePop && App.closePop(true); App.openDrawer(html()); }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-guia-valor]')) { e.preventDefault(); return abrir(); }
    if (e.target.closest('[data-gv-cerrar]')) App.closeDrawer();
  });
  App.GuiaValor = { abrir };
})();
