// ============================================================
// RIESGOS SUGERIDOS (se usa en el navegador y en el servidor)
// Para iniciativas en planeación (Fase 1) y ejecución (Fase 2). Salen de su fase, de lo que dicen
// su nombre, su frase y su área, de su caso de negocio y de su cronograma.
// ============================================================
(function (root) {
  'use strict';
  // [patrón en el texto, tipo, riesgo, probabilidad, impacto, acción]
  const TEMAS = [
    [/oracle|erp|sap\b|m[oó]dulo|plataforma|software|sistema|aplicativo|integraci|portal|digital|automatiz/i, 'tecnologia', 'La integración con los sistemas actuales se demora o no funciona como se espera', 3, 4, 'Hacer una prueba de integración temprana con TI y definir un plan B si falla'],
    [/\bia\b|\bai\b|inteligencia artificial|modelo|datos|data|anal[ií]tica|predic/i, 'tecnologia', 'Los datos no tienen la calidad o el volumen que el modelo necesita', 3, 4, 'Revisar calidad y disponibilidad de los datos antes de construir el modelo'],
    [/\bia\b|\bai\b|datos personales|cliente|cartera|cobranza|contact/i, 'regulatorio', 'Uso de datos personales sin cumplir Habeas Data o la política de seguridad de la información', 2, 4, 'Validar con Jurídico y Seguridad de la información el tratamiento de datos'],
    [/negociaci|proveedor|compras|precio|sourcing|contrat|licitaci/i, 'ejecucion', 'Los proveedores no aceptan las condiciones negociadas o no las cumplen', 3, 3, 'Negociar con al menos dos proveedores por categoría y dejar acuerdos firmados'],
    [/sociedad|\bsas\b|jur[ií]dic|legal|norma|tribut|fiscal|niif|licencia|permiso|regulator/i, 'regulatorio', 'Trámites legales, tributarios o de registro se demoran más de lo previsto', 3, 4, 'Armar con Jurídico y Tributaria el calendario de trámites con holgura'],
    [/obra|construc|costos generales|planeaci[oó]n de los costos|est[aá]ndar/i, 'adopcion', 'Las obras no adoptan el nuevo estándar y siguen trabajando como antes', 3, 3, 'Acordar con gerentes de obra un piloto y medir su uso cada mes'],
    [/cliente|comprador|cartera|cobranza|venta|atenci[oó]n|experiencia/i, 'reputacion', 'El cambio afecta la experiencia de los clientes y aumentan las quejas', 2, 3, 'Probar con un grupo pequeño de clientes y medir quejas antes de ampliar'],
    [/energ[ií]a|solar|sostenib|ambient/i, 'regulatorio', 'Permisos de la red o de la copropiedad se demoran', 3, 3, 'Iniciar los permisos en paralelo con el diseño'],
  ];
  // d = { fase: 1|2, texto, conCaso, casoEstado, nActs, atrasadas, existentes: [títulos] }
  function sugerir(d) {
    if (d.fase !== 1 && d.fase !== 2) return [];
    const out = [], add = (categoria, titulo, p, i, accion) => out.push({ categoria, titulo, p, i, accion });
    if (d.fase === 1) {
      if (!d.conCaso) add('financiero', 'Sin caso de negocio, el comité no tiene con qué aprobar la iniciativa', 4, 4, 'Armar el caso de negocio con beneficios, inversión y supuestos');
      else if ((d.casoEstado || 'Borrador') !== 'Aprobado') add('financiero', 'Los beneficios del caso no están sustentados con datos y el comité no lo aprueba', 3, 4, 'Validar los supuestos clave del caso con Finanzas antes del comité');
      add('adopcion', 'El alcance cambia durante la planeación por falta de un patrocinador que decida', 3, 3, 'Confirmar el patrocinador y dejar el alcance acordado por escrito');
      if (!d.nActs) add('ejecucion', 'Sin cronograma, el arranque se demora y no se ve el avance', 4, 3, 'Cargar el cronograma con fechas y responsables');
    } else {
      const n = d.atrasadas || 0;
      if (n) add('ejecucion', `El cronograma ya tiene ${n} actividad${n === 1 ? '' : 'es'} atrasada${n === 1 ? '' : 's'}: la salida en vivo puede correrse`, n >= 5 ? 5 : 4, 4, 'Replanear con el equipo las actividades atrasadas y la ruta crítica');
      add('adopcion', 'Los usuarios del piloto no adoptan la solución y los resultados no se pueden validar', 3, 4, 'Definir indicadores de éxito del piloto y revisarlos cada semana con los usuarios');
      add('financiero', 'El valor del piloto resulta menor al proyectado en el caso', 3, 4, 'Medir el valor del piloto mes a mes y compararlo con el caso');
    }
    TEMAS.forEach(([re, c, t, p, i, a]) => { if (re.test(d.texto || '') && !out.some(o => o.titulo === t)) add(c, t, p, i, a); });
    if (!out.some(o => o.categoria === 'ejecucion')) add('ejecucion', 'El equipo no tiene tiempo suficiente porque comparte la iniciativa con su operación diaria', 3, 3, 'Asignar dedicación y un responsable por frente de trabajo');
    const ya = new Set((d.existentes || []).map(t => String(t || '').trim().toLowerCase()));
    // un riesgo de atrasos ya registrado (con otro número) cuenta como el mismo
    const yaAtraso = [...ya].some(t => /actividad(es)? atrasada/.test(t));
    return out.filter(o => !ya.has(o.titulo.toLowerCase()) && !(yaAtraso && /actividad(es)? atrasada/.test(o.titulo))).slice(0, 6);
  }
  // Un riesgo sugerido listo para guardar: evaluado antes de mitigar, con una acción a 30 días
  function armar(s, { id, accionId, hoy, mas30, responsable }) {
    return { id, titulo: s.titulo, categoria: s.categoria, p: s.p, i: s.i, rp: 0, ri: 0, respuesta: 'mitigar', estado: 'Abierto', creado: hoy, sugerido: true, dueno: responsable || '',
      acciones: [{ id: accionId, texto: s.accion, responsable: responsable || '', fecha: mas30, hecha: false }] };
  }
  const api = { TEMAS, sugerir, armar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RiesgosReglas = api;
})(this);
