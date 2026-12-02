/* Manual TITANS Veterinaria · medición de uso (By Javier Castillo)
   Cuenta el tiempo activo real y lo que se consulta, y lo envía al servidor cada minuto y al salir.
   No guarda nada del contenido; solo qué secciones, protocolos, programas, paciente y escenas 3D y vídeos se abren. */
(function () {
  "use strict";
  var SEG_PASO = 15, INACTIVO = 120000, ENVIO = 60000;
  var sid = null, seg = 0, cola = [], ultAct = Date.now(), vistos = {}, enviando = false;

  function dispositivo() {
    var ua = navigator.userAgent || "", min = Math.min(screen.width, screen.height);
    if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "tableta";
    if (/Mobi|iPhone|iPod|Android/i.test(ua) || (matchMedia("(pointer:coarse)").matches && min < 600)) return "móvil";
    return "ordenador";
  }
  function idioma() { var s = document.getElementById("selIdioma"); return (s && s.value) || (document.documentElement.lang || "es").slice(0, 2); }
  function origen() { try { return sessionStorage.getItem("mf_o") || ""; } catch (e) { return ""; } }

  // Un mismo elemento solo se anota una vez cada 10 minutos (evita contar dos veces el mismo clic o recarga)
  function anota(tipo, valor) {
    valor = String(valor || "").replace(/\s+/g, " ").trim().slice(0, 120);
    var k = tipo + "|" + valor, t = Date.now();
    if (vistos[k] && t - vistos[k] < 600000) return;
    vistos[k] = t; cola.push([tipo, valor, t]);
    if (cola.length >= 25) envia(false);
  }

  function post(url, datos, salida) {
    var cuerpo = JSON.stringify(datos);
    if (salida && navigator.sendBeacon) { try { if (navigator.sendBeacon(url, new Blob([cuerpo], { type: "text/plain" }))) return Promise.resolve({ ok: true }); } catch (e) {} }
    return fetch(url, { method: "POST", credentials: "same-origin", keepalive: !!salida, headers: { "content-type": "application/json" }, body: cuerpo })
      .then(function (r) { if (r.status === 401) { location.href = "/"; } return r.json().catch(function () { return {}; }).then(function (j) { j._s = r.status; return j; }); });
  }

  function envia(salida) {
    if (!sid || enviando && !salida) return;
    if (!seg && !cola.length) return;
    var datos = { sid: sid, seg: seg, ev: cola.splice(0, 60), idioma: idioma() };
    seg = 0; enviando = true;
    post("/api/latido", datos, salida).then(function (j) {
      enviando = false;
      if (j && j._s === 404) { sid = null; try { sessionStorage.removeItem("mf_sid"); } catch (e) {} inicia(); }
    }, function () { enviando = false; cola = datos.ev.concat(cola); seg += datos.seg; }); // sin conexión: se reintenta en el siguiente envío
  }

  function inicia() {
    try { sid = sessionStorage.getItem("mf_sid"); } catch (e) {}
    if (sid) return;
    post("/api/sesion", { disp: dispositivo(), idioma: idioma(), origen: origen() }).then(function (j) {
      if (j && j.sid) { sid = j.sid; try { sessionStorage.setItem("mf_sid", sid); } catch (e) {} anota("idioma", idioma().toUpperCase()); }
    }, function () { setTimeout(inicia, 15000); });
  }

  // ---- Tiempo activo: solo cuenta con la pestaña visible y actividad en los últimos 2 minutos ----
  ["pointerdown", "keydown", "scroll", "touchstart", "wheel", "mousemove"].forEach(function (ev) {
    addEventListener(ev, function () { ultAct = Date.now(); }, { passive: true, capture: true });
  });
  setInterval(function () { if (!document.hidden && Date.now() - ultAct < INACTIVO) seg += SEG_PASO; }, SEG_PASO * 1000);
  setInterval(function () { envia(false); }, ENVIO);
  document.addEventListener("visibilitychange", function () { if (document.hidden) envia(true); else ultAct = Date.now(); });
  addEventListener("pagehide", function () { envia(true); });

  // ---- Qué se consulta ----
  function texto(el) { return el ? (el.textContent || "").replace(/\s+/g, " ").trim() : ""; }
  // Nombre de un programa a partir de su número (lista del propio manual o fila de la tabla)
  function nombrePrograma(n, b) {
    try { if (typeof PROGRAMAS !== "undefined") { var p = PROGRAMAS.find(function (x) { return x.n === n; }); if (p && (p.nombre || p.nom || p.t)) return p.nombre || p.nom || p.t; } } catch (e) {}
    var tr = b.closest("tr"); if (tr && tr.cells[1]) return texto(tr.cells[1]).split(" · ")[0];
    var art = b.closest("article"); if (art) { var h = art.querySelector(".ph-name,h3,.t,b"); if (h) return texto(h); }
    return "";
  }
  document.addEventListener("click", function (e) {
    var t = e.target; if (!t.closest) return;
    // Secciones: menú, índice y enlaces internos (#s1…#s19, #visor)
    var a = t.closest('a[href^="#"]');
    if (a && a.getAttribute("href").length > 1) anota("seccion", a.getAttribute("href").slice(1));
    var ir = t.closest("[data-ir]"); if (ir) anota("seccion", ir.getAttribute("data-ir"));
    // Programa cargado en el simulador («Cargar en el simulador», «Probar en el simulador»…)
    var pg = t.closest("[data-prog]");
    if (pg) { var n = +pg.getAttribute("data-prog"), nom = nombrePrograma(n, pg); anota("programa", ("0" + n).slice(-2) + (nom ? " · " + nom : "")); }
    // Familia de programas: «Ver sus programas»
    var ca = t.closest("[data-cat]"); if (ca) anota("protocolo", ca.getAttribute("data-cat"));
    // Protocolos de evaluación y tratamiento (cada familia es un artículo .prot)
    var p = t.closest("article.prot");
    if (p) { var nm = p.querySelector(".ph-name"); if (nm) anota("protocolo", texto(nm)); }
    // Demostraciones guiadas y guías rápidas
    var d = t.closest("[data-demo],[data-guia]");
    if (d) { var bb = d.querySelector("b"); anota("aplicacion", bb ? texto(bb) : (texto(d) || d.getAttribute("data-demo") || d.getAttribute("data-guia"))); }
    // Visor 3D: escena elegida, zona, energía o modelo
    var es = t.closest("[data-escena]"); if (es) anota("visor3d", "Escena · " + (texto(es) || es.getAttribute("data-escena")));
    var z = t.closest("[data-z]"); if (z) anota("visor3d", "Zona · " + (texto(z) || z.getAttribute("data-z")));
    var en = t.closest("[data-ver-energia]"); if (en) anota("visor3d", "Energía · " + ({ em: "Alta intensidad", mag: "Magnetoterapia", ind: "Superinductiva", todas: "Todas las energías" }[en.getAttribute("data-ver-energia")] || en.getAttribute("data-ver-energia")));
    var mo = t.closest("[data-modelo]"); if (mo) anota("visor3d", "Modelo · " + (texto(mo) || mo.getAttribute("data-modelo")));
    // Paciente del visor: caballo o perro
    var pa = t.closest("[data-paciente]"); if (pa) anota("visor3d", "Paciente · " + (texto(pa) || pa.getAttribute("data-paciente")));
    // Simulador de pantalla táctil
    if (t.closest("#pantalla")) anota("visor3d", "Simulador de pantalla");
  }, true);
  document.addEventListener("toggle", function (e) {
    var t = e.target; if (!t || t.tagName !== "DETAILS" || !t.open) return;
    var s = t.closest("section[id]"); if (s && t.classList.contains("sec")) anota("seccion", s.id);
  }, true);
  addEventListener("hashchange", function () { var h = location.hash.slice(1); if (h) anota("seccion", h); });
  // Girar o acercar el modelo 3D
  document.addEventListener("pointerdown", function (e) { if (e.target && e.target.id === "gl") anota("visor3d", "Girar o acercar el modelo"); }, true);

  // Vídeos (formación, casos reales, demostraciones); la intro de bienvenida no cuenta
  document.addEventListener("play", function (e) {
    var v = e.target; if (!v || v.tagName !== "VIDEO" || v.closest("#intro")) return;
    var src = (v.currentSrc || v.src || "").split("/").pop().split("?")[0].replace(/\.(mp4|webm)$/i, "").replace(/[-_]/g, " ");
    var caso = v.closest(".caso"), tit = caso ? texto(caso.querySelector(".t")) : "";
    anota("video", v.getAttribute("aria-label") || v.title || tit || src || "vídeo");
  }, true);

  // Búsquedas en el buscador de programas (se anota el texto final, tras 1,5 s sin escribir)
  var bus = document.getElementById("busca"), tb = 0;
  if (bus) bus.addEventListener("input", function () { clearTimeout(tb); tb = setTimeout(function () { var q = bus.value.trim(); if (q.length >= 3) anota("busqueda", q.toLowerCase()); }, 1500); });

  // Idioma
  var sel = document.getElementById("selIdioma");
  if (sel) sel.addEventListener("change", function () { anota("idioma", sel.value.toUpperCase()); envia(false); });

  // Si la página se abre directamente en una sección (#protocolos…), se anota
  if (location.hash.length > 1) anota("seccion", location.hash.slice(1));
  inicia();
})();
