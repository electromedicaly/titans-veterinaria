// Manual TITANS Veterinaria · servidor de acceso y estadísticas (Cloudflare Worker + D1).
// Enlaces: DB (base D1) y ASSETS (carpeta public).
// Variables: CLAVE, RESPONSABLE, CONTACTO_PRIVACIDAD, INFORME_PARA, INFORME_DE.
// Secretos: ADMIN (clave del panel) y RESEND_API_KEY (correo semanal). La firma de cookies se genera sola.

const DIA = 864e5, TREINTA_DIAS = 30 * DIA, PAUSA_SESION = 30 * 60e3, CONECTADO = 2 * 60e3;
const TZ = "Europe/Madrid";
const PERFILES = { veterinario: "Veterinario/a", fisio: "Fisioterapeuta o rehabilitador/a veterinario", auxiliar: "Auxiliar o técnico veterinario", centro: "Yeguada, hípica o centro ecuestre", propietario: "Propietario, jinete o criador", distribuidor: "Distribuidor / comercial", otro: "Otro" };
const SECCIONES = { inicio: "Portada del manual", visor: "Visor 3D y simulador", s1: "Qué es el TITANS VET", s2: "Los equipos", s3: "Puesta en marcha", s4: "El software", s5: "Programas", s6: "Evaluación y protocolos veterinarios", s7: "Aplicación por zonas (caballo y perro)", s8: "Termografía, ATHOR y otros equipos", s9: "Seguridad y contraindicaciones", s10: "Mantenimiento y solución de problemas", s11: "Formación básica del equipo", s12: "Casos clínicos", s13: "Estudios clínicos", s14: "TITANS VET en tu servicio", s15: "Por qué un veterinario necesita el TITANS VET", s16: "Aplicaciones y resolución de problemas en equinos", s17: "Congresos y formación", s18: "Testimonios y televisión", s19: "Nuevos proyectos y avances técnicos" };
const TIPOS = { seccion: "Secciones abiertas", protocolo: "Protocolos consultados", programa: "Programas cargados en el simulador", aplicacion: "Demostraciones y guías", video: "Vídeos reproducidos", visor3d: "Uso del visor 3D (paciente, escenas, zonas)", idioma: "Cambios de idioma", busqueda: "Búsquedas de programas" };
const DISPOSITIVOS = ["móvil", "tableta", "ordenador"];

// ---------- utilidades ----------
const NOCACHE = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json; charset=utf-8", ...NOCACHE, ...h } });
const html = (t, s = 200, h = {}) => new Response(t, { status: s, headers: { "content-type": "text/html; charset=utf-8", ...NOCACHE, ...h } });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const limpia = (s, n) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const esEmail = e => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120;
const espera = ms => new Promise(r => setTimeout(r, ms));
const dur = s => { s = Math.round(s || 0); return s < 60 ? (s ? s + " s" : "0") : s < 3600 ? Math.round(s / 60) + " min" : Math.floor(s / 3600) + " h " + Math.round(s % 3600 / 60) + " min"; };
const fechaHora = ms => ms ? new Date(ms).toLocaleString("es-ES", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const diaClave = ms => new Date(ms).toLocaleDateString("sv-SE", { timeZone: TZ }); // AAAA-MM-DD
const horaDe = ms => +new Date(ms).toLocaleString("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }) % 24;
const claveOk = (env, c) => norm(c) !== "" && norm(c) === norm(env.CLAVE || "ramason");
async function leerJSON(req) { try { const t = await req.text(); return t.length > 60000 ? {} : JSON.parse(t || "{}"); } catch (e) { return {}; } }
const etiquetaSeccion = v => SECCIONES[v] || v;
const etiquetaPerfil = v => PERFILES[v] || v || "Sin indicar";

// ---------- firma de cookies ----------
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/[+/=]/g, c => ({ "+": "-", "/": "_", "=": "" }[c]));
// La clave de firma de las cookies se genera sola la primera vez y se guarda en la base de datos (no hay que configurarla)
let FIRMA_CACHE = null;
async function secreto(env) {
  if (env.FIRMA) return env.FIRMA;
  if (FIRMA_CACHE) return FIRMA_CACHE;
  let f = await env.DB.prepare("SELECT valor FROM config WHERE clave='firma'").first().catch(() => null);
  if (!f) {
    const nueva = b64(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS config (clave TEXT PRIMARY KEY, valor TEXT)").run();
    await env.DB.prepare("INSERT OR IGNORE INTO config(clave,valor) VALUES('firma',?)").bind(nueva).run();
    f = await env.DB.prepare("SELECT valor FROM config WHERE clave='firma'").first();
  }
  return (FIRMA_CACHE = f.valor);
}
async function firma(env, txt) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(await secreto(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(txt)));
}
const leeCookie = (req, n) => { const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + n + "=([^;]+)")); return m ? decodeURIComponent(m[1]) : ""; };
const cookie = (n, v, edad) => n + "=" + encodeURIComponent(v) + "; Path=/; Max-Age=" + edad + "; HttpOnly; Secure; SameSite=Lax";
async function cookieUsuario(env, uid) { const x = Date.now() + TREINTA_DIAS; return cookie("mf", uid + "|" + x + "|" + await firma(env, "u|" + uid + "|" + x), TREINTA_DIAS / 1000); }
async function usuarioDeCookie(req, env) {
  const [uid, x, f] = leeCookie(req, "mf").split("|");
  if (!uid || !f || !(+x > Date.now())) return null;
  if (f !== await firma(env, "u|" + uid + "|" + x)) return null;
  return await env.DB.prepare("SELECT id,nombre FROM usuarios WHERE id=?").bind(uid).first();
}
async function panelOk(req, env) {
  const [x, f] = leeCookie(req, "mp").split("|");
  if (!env.ADMIN || !f || !(+x > Date.now())) return false;
  return f === await firma(env, "panel|" + x + "|" + env.ADMIN);
}

// ---------- respuestas de ficheros ----------
function cabecerasSeguras(h) {
  h.set("x-content-type-options", "nosniff"); h.set("referrer-policy", "strict-origin-when-cross-origin");
  h.set("strict-transport-security", "max-age=31536000"); h.set("x-frame-options", "SAMEORIGIN");
  h.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
}
async function servir(req, env, privado) {
  const r = await env.ASSETS.fetch(req), h = new Headers(r.headers), p = new URL(req.url).pathname;
  cabecerasSeguras(h);
  const esHtml = (h.get("content-type") || "").includes("text/html");
  if (privado) {
    h.set("x-robots-tag", "noindex, nofollow");
    if (esHtml) {
      // El manual se guarda en el dispositivo y solo se vuelve a descargar si ha cambiado (se pregunta al servidor en cada visita).
      // Etiqueta débil (Cloudflare quita las fuertes en HTML) y fecha fija derivada de la huella, por si también quita la etiqueta
      const v = env.VERSION_APP || "0", etiqueta = 'W/"app-' + v + '"', fecha = new Date(946684800000 + (parseInt(v.slice(0, 8), 16) || 0) * 1000).toUTCString();
      h.set("cache-control", "private, no-cache"); h.set("etag", etiqueta); h.set("last-modified", fecha);
      const inm = req.headers.get("if-none-match") || "", ims = req.headers.get("if-modified-since") || "";
      if (r.status === 200 && (inm.includes('"app-' + v + '"') || (!inm && ims === fecha))) return new Response(null, { status: 304, headers: h });
    } else h.set("cache-control", /^\/app\/(media\/(video|fonts)\/|vendor\/|media\/(humano|animal)_)/.test(p) ? "private, max-age=2592000" : "private, max-age=604800");
  }
  else if (esHtml) h.set("cache-control", "no-cache");
  else if (r.status === 200) h.set("cache-control", /^\/(portada\/|favicon)/.test(p) ? "public, max-age=604800" : "public, max-age=86400");
  if (/\.mp4$/i.test(p) && r.status === 200) { // vídeos: soporte de saltos (Range) para Safari/iPhone
    h.set("accept-ranges", "bytes");
    const rg = (req.headers.get("range") || "").match(/^bytes=(\d*)-(\d*)$/);
    if (rg && (rg[1] || rg[2])) {
      const buf = await r.arrayBuffer(), n = buf.byteLength;
      const a = rg[1] ? +rg[1] : Math.max(0, n - (+rg[2])), b = rg[1] && rg[2] ? Math.min(+rg[2], n - 1) : n - 1;
      if (a >= n || a > b) return new Response(null, { status: 416, headers: { "content-range": "bytes */" + n } });
      h.set("content-range", "bytes " + a + "-" + b + "/" + n); h.set("content-length", String(b - a + 1));
      return new Response(buf.slice(a, b + 1), { status: 206, headers: h });
    }
  }
  return new Response(r.body, { status: r.status, headers: h });
}

// ---------- API pública (portada y manual) ----------
async function api(req, env, ruta) {
  const DB = env.DB, ahora = Date.now();
  if (req.method !== "POST" && ruta !== "/api/yo") return json({ error: "método" }, 405);

  if (ruta === "/api/clave") {
    const b = await leerJSON(req);
    if (claveOk(env, b.clave)) return json({ ok: true });
    await espera(700); return json({ error: "clave" }, 401);
  }
  if (ruta === "/api/yo") {
    const u = await usuarioDeCookie(req, env);
    return json(u ? { ok: true, nombre: u.nombre } : { ok: false });
  }
  if (ruta === "/api/salir") return json({ ok: true }, 200, { "set-cookie": cookie("mf", "", 0) });

  if (ruta === "/api/buscar") {
    const b = await leerJSON(req);
    if (!claveOk(env, b.clave)) { await espera(700); return json({ error: "clave" }, 401); }
    const em = limpia(b.email, 120).toLowerCase(), nn = norm(limpia(b.nombre, 80)), res = [];
    if (esEmail(em)) {
      const u = await DB.prepare("SELECT id,nombre,ciudad FROM usuarios WHERE email=?1 OR instr(','||otros_emails||',', ','||?1||',')>0 ORDER BY ultima DESC LIMIT 1").bind(em).first();
      if (u) res.push({ ...u, por: "email" });
    }
    if (!res.length && nn.length >= 3) {
      const { results } = await DB.prepare("SELECT id,nombre,ciudad FROM usuarios WHERE nombre_n=? ORDER BY ultima DESC LIMIT 3").bind(nn).all();
      for (const u of results) res.push({ ...u, por: "nombre" });
    }
    return json({ coincidencias: res });
  }

  if (ruta === "/api/registro" || ruta === "/api/entrar") {
    const b = await leerJSON(req);
    if (!claveOk(env, b.clave)) { await espera(700); return json({ error: "clave" }, 401); }
    const nombre = limpia(b.nombre, 80), email = limpia(b.email, 120).toLowerCase(), ciudad = limpia(b.ciudad, 60);
    const perfil = PERFILES[b.perfil] ? b.perfil : "", origen = limpia(b.origen, 40).toLowerCase().replace(/[^a-z0-9_\-.]/g, "");
    if (!b.privacidad) return json({ error: "Debes aceptar el aviso de privacidad para continuar." }, 400);
    let uid;
    if (ruta === "/api/entrar") { // la persona confirma «sí, soy yo»
      const u = await DB.prepare("SELECT id,email,otros_emails,ciudad,perfil,privacidad FROM usuarios WHERE id=?").bind(String(b.id || "")).first();
      if (!u) return json({ error: "No encontramos ese registro. Vuelve a intentarlo." }, 404);
      uid = u.id;
      let otros = u.otros_emails || "";
      if (esEmail(email) && email !== u.email && !otros.split(",").includes(email)) otros = (otros ? otros + "," : "") + email;
      await DB.prepare("UPDATE usuarios SET otros_emails=?, ciudad=CASE WHEN ciudad='' THEN ? ELSE ciudad END, perfil=CASE WHEN perfil='' THEN ? ELSE perfil END, privacidad=CASE WHEN privacidad>0 THEN privacidad ELSE ? END WHERE id=?")
        .bind(otros.slice(0, 600), ciudad, perfil, ahora, uid).run();
    } else { // alta nueva
      if (nombre.length < 2) return json({ error: "Escribe tu nombre." }, 400);
      if (!esEmail(email)) return json({ error: "Escribe un correo electrónico válido." }, 400);
      if (ciudad.length < 2) return json({ error: "Escribe tu ciudad." }, 400);
      uid = crypto.randomUUID();
      await DB.prepare("INSERT INTO usuarios(id,nombre,nombre_n,email,ciudad,perfil,origen,privacidad,alta,ultima) VALUES(?,?,?,?,?,?,?,?,?,?)")
        .bind(uid, nombre, norm(nombre), email, ciudad, perfil, origen, ahora, ahora, ahora).run();
    }
    return json({ ok: true }, 200, { "set-cookie": await cookieUsuario(env, uid) });
  }

  // A partir de aquí hace falta estar dentro (cookie)
  const u = await usuarioDeCookie(req, env);
  if (!u) return json({ error: "sin acceso" }, 401);

  if (ruta === "/api/sesion") {
    const b = await leerJSON(req);
    const disp = DISPOSITIVOS.includes(b.disp) ? b.disp : "ordenador", idioma = limpia(b.idioma, 5), origen = limpia(b.origen, 40).toLowerCase().replace(/[^a-z0-9_\-.]/g, "");
    // Si vuelve antes de 30 min desde el mismo tipo de dispositivo, se continúa la misma sesión (no cuenta como entrada nueva)
    const prev = await DB.prepare("SELECT id FROM sesiones WHERE usuario=? AND dispositivo=? AND ultimo>? ORDER BY ultimo DESC LIMIT 1").bind(u.id, disp, ahora - PAUSA_SESION).first();
    if (prev) return json({ sid: prev.id, continua: true });
    const sid = crypto.randomUUID();
    await DB.batch([
      DB.prepare("INSERT INTO sesiones(id,usuario,inicio,ultimo,dispositivo,idioma,origen) VALUES(?,?,?,?,?,?,?)").bind(sid, u.id, ahora, ahora, disp, idioma, origen),
      DB.prepare("UPDATE usuarios SET entradas=entradas+1, ultima=? WHERE id=?").bind(ahora, u.id)
    ]);
    return json({ sid });
  }

  if (ruta === "/api/latido") {
    const b = await leerJSON(req);
    const s = await DB.prepare("SELECT id,ultimo FROM sesiones WHERE id=? AND usuario=?").bind(String(b.sid || ""), u.id).first();
    if (!s) return json({ error: "sesión" }, 404);
    // Nunca se suma más tiempo del que ha pasado realmente desde el último aviso
    const seg = Math.max(0, Math.min(Math.round(+b.seg || 0), Math.round((ahora - s.ultimo) / 1000) + 20, 900));
    const ops = [
      DB.prepare("UPDATE sesiones SET segundos=segundos+?, ultimo=?, idioma=CASE WHEN ?<>'' THEN ? ELSE idioma END WHERE id=?").bind(seg, ahora, limpia(b.idioma, 5), limpia(b.idioma, 5), s.id),
      DB.prepare("UPDATE usuarios SET segundos=segundos+?, ultima=? WHERE id=?").bind(seg, ahora, u.id)
    ];
    for (const e of (Array.isArray(b.ev) ? b.ev : []).slice(0, 60)) {
      const tipo = String(e && e[0] || ""), valor = limpia(e && e[1], 120), ts = Math.min(ahora, Math.max(ahora - DIA, +(e && e[2]) || ahora));
      if (TIPOS[tipo]) ops.push(DB.prepare("INSERT INTO eventos(sesion,usuario,ts,tipo,valor) VALUES(?,?,?,?,?)").bind(s.id, u.id, ts, tipo, valor));
    }
    await DB.batch(ops);
    return json({ ok: true });
  }
  return json({ error: "ruta" }, 404);
}

// ---------- estadísticas ----------
async function estadisticas(env, desde) {
  const DB = env.DB, ahora = Date.now();
  const [tot, nuevos, ses, ev, conect] = await Promise.all([
    DB.prepare("SELECT COUNT(*) n FROM usuarios").first(),
    DB.prepare("SELECT COUNT(*) n FROM usuarios WHERE alta>=?").bind(desde).first(),
    DB.prepare("SELECT s.usuario,s.inicio,s.segundos,s.dispositivo,s.idioma,s.origen,u.ciudad,u.perfil FROM sesiones s LEFT JOIN usuarios u ON u.id=s.usuario WHERE s.inicio>=? ORDER BY s.inicio LIMIT 50000").bind(desde).all(),
    DB.prepare("SELECT tipo,valor,COUNT(*) veces,COUNT(DISTINCT usuario) personas FROM eventos WHERE ts>=? GROUP BY tipo,valor ORDER BY veces DESC").bind(desde).all(),
    DB.prepare("SELECT u.id,u.nombre,u.ciudad,s.dispositivo,s.ultimo,s.inicio FROM sesiones s JOIN usuarios u ON u.id=s.usuario WHERE s.ultimo>? ORDER BY s.ultimo DESC").bind(ahora - CONECTADO).all()
  ]);
  const S = ses.results, cuenta = (arr, f) => { const m = {}; for (const x of arr) { const k = f(x) || "Sin indicar"; m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const personas = new Set(S.map(s => s.usuario));
  const porPersona = {}; for (const s of S) if (!porPersona[s.usuario]) porPersona[s.usuario] = s;
  const dias = {}; for (const s of S) { const d = diaClave(s.inicio); dias[d] = (dias[d] || 0) + 1; }
  const horas = Array(24).fill(0); for (const s of S) horas[horaDe(s.inicio)]++;
  const conTiempo = S.filter(s => s.segundos > 0);
  const hoy = diaClave(ahora);
  const eventos = {}; for (const r of ev.results) (eventos[r.tipo] = eventos[r.tipo] || []).push(r);
  return {
    usuarios: tot.n, nuevos: nuevos.n, entradas: S.length, activos: personas.size,
    entradasHoy: dias[hoy] || 0,
    tiempoMedio: conTiempo.length ? conTiempo.reduce((a, s) => a + s.segundos, 0) / conTiempo.length : 0,
    tiempoTotal: S.reduce((a, s) => a + (s.segundos || 0), 0),
    dias, horas, eventos, conectados: conect.results,
    dispositivos: cuenta(S, s => s.dispositivo), idiomas: cuenta(S, s => (s.idioma || "").toUpperCase()), origenes: cuenta(S, s => s.origen || "directo"),
    ciudades: cuenta(Object.values(porPersona), s => s.ciudad), perfiles: cuenta(Object.values(porPersona), s => etiquetaPerfil(s.perfil))
  };
}

// ---------- panel de control ----------
const CSS_PANEL = `:root{--bg:#0c0d0f;--sup:#15171b;--sup2:#1b1e23;--lin:#2c3038;--tx:#eef1f5;--mu:#a9b4c3;--ac:#d6dade;--ac2:#9aa2ac}
*{box-sizing:border-box}html{background:#0c0d0f}body{margin:0;background:radial-gradient(ellipse at 50% -10%,#2a2e35 0%,var(--bg) 55%) fixed;color:var(--tx);font:15px/1.5 "IBM Plex Sans",system-ui,sans-serif}
a{color:var(--ac)}h1,h2,h3{font-family:"Josefin Sans",system-ui,sans-serif;font-weight:400;letter-spacing:.02em;margin:0}
.w{max-width:1280px;margin:0 auto;padding:22px 18px 60px}.top{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;justify-content:space-between;margin-bottom:18px}
.top img{height:38px}.top h1{font-size:1.6rem}.top h1 small{display:block;font-size:.8rem;color:var(--mu);letter-spacing:.12em;text-transform:uppercase}
.acc{display:flex;flex-wrap:wrap;gap:8px}.btn{display:inline-block;padding:9px 14px;border-radius:999px;border:1px solid var(--lin);background:var(--sup);color:var(--tx);text-decoration:none;font:inherit;cursor:pointer}
.btn.on,.btn:hover{border-color:var(--ac);color:#fff}.btn.pri{background:linear-gradient(105deg,#8c949e,#e9ecef 45%,#b9c0c8);color:#0a1a33;border:0;font-weight:600}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:14px 0}
.k{background:linear-gradient(150deg,var(--sup2),var(--sup));border:1px solid var(--lin);border-radius:14px;padding:14px 16px}.k b{display:block;font:300 2rem/1.1 "Josefin Sans",system-ui;color:#fff}.k span{color:var(--mu);font-size:.85rem}
.k.vivo b{color:#9fe0a5}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:14px}
.c{background:linear-gradient(150deg,var(--sup2),var(--sup));border:1px solid var(--lin);border-radius:14px;padding:16px 18px;min-width:0}.c h2{font-size:1.15rem;margin-bottom:10px;color:var(--ac)}
.fila{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;margin:6px 0;font-size:.92rem}.fila .bar{grid-column:1/-1;height:7px;border-radius:9px;background:#22262c;overflow:hidden}.fila .bar i{display:block;height:100%;background:linear-gradient(90deg,#9aa2ac,#eef0f3)}
.fila em{font-style:normal;font-weight:400;color:var(--mu);font-size:.82rem}.vacio{color:var(--mu);font-style:italic}
.tw{overflow:auto;max-height:70vh;border:1px solid var(--lin);border-radius:12px;margin-top:10px}table{border-collapse:collapse;width:100%;font-size:.88rem}
th,td{padding:8px 10px;border-bottom:1px solid #22262c;text-align:left;vertical-align:top;white-space:nowrap}th{position:sticky;top:0;background:#0d1a33;color:var(--ac);cursor:pointer;user-select:none}tr:hover td{background:#0e1b35}
td.wrap{white-space:normal;min-width:220px}input[type=search]{width:min(100%,340px);padding:10px 14px;border-radius:999px;border:1px solid var(--lin);background:var(--sup);color:var(--tx);font:inherit}
.aviso{background:#2a2312;border:1px solid #6b5a2c;border-radius:12px;padding:10px 14px;margin:10px 0;color:#f3e6bf;font-size:.9rem}
svg text{fill:var(--mu);font-size:10px;font-family:"IBM Plex Sans",system-ui}.firma{color:var(--mu);margin-top:30px;font-size:.85rem}
@media(max-width:600px){.top h1{font-size:1.25rem}.k b{font-size:1.6rem}}`;
const cabeza = t => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(t)}</title><link rel="icon" href="/portada/icon-192.png"><style>@font-face{font-family:"IBM Plex Sans";font-weight:400;font-display:swap;src:url(/portada/fuentes/ibm-plex-sans-latin-400-normal.woff2) format("woff2")}@font-face{font-family:"IBM Plex Sans";font-weight:600;font-display:swap;src:url(/portada/fuentes/ibm-plex-sans-latin-600-normal.woff2) format("woff2")}@font-face{font-family:"Josefin Sans";font-weight:300;font-display:swap;src:url(/portada/fuentes/josefin-sans-latin-300-normal.woff2) format("woff2")}@font-face{font-family:"Josefin Sans";font-weight:400;font-display:swap;src:url(/portada/fuentes/josefin-sans-latin-400-normal.woff2) format("woff2")}${CSS_PANEL}</style></head><body><div class="w">`;
const pie = `<p class="firma">Manual TITANS Veterinaria · Panel de control · By Javier Castillo</p></div></body></html>`;

function entradaPanel(mal) {
  return html(`${cabeza("TITANS Veterinaria · Panel de control")}<form method="post" action="/panel" class="c" style="max-width:380px;margin:12vh auto 0;text-align:center">
<img src="/portada/ramason.png" alt="RAMASON" style="height:22px;margin:6px 0 16px"><h1 style="font-size:1.4rem;margin-bottom:4px">Panel de control</h1><p style="color:var(--mu);margin:0 0 16px">Manual TITANS Veterinaria · uso y estadísticas</p>
${mal ? '<p style="color:#ff9b8f;font-weight:600">La clave no es correcta.</p>' : ""}
<input type="password" name="clave" placeholder="Clave de administración" autofocus required autocomplete="current-password" style="width:100%;padding:13px;border-radius:12px;border:1px solid var(--lin);background:#081326;color:var(--tx);font:inherit;margin-bottom:12px">
<button class="btn pri" style="width:100%;padding:13px">Entrar</button></form>${pie}`, mal ? 401 : 200);
}

function barras(lista, max = 12) {
  if (!lista.length) return '<p class="vacio">Sin datos en este periodo.</p>';
  const top = lista.slice(0, max), m = Math.max(...top.map(x => x[1]));
  return top.map(([k, v, extra]) => `<div class="fila"><span>${esc(k)}</span><b>${v}${extra ? ` <em>· ${esc(extra)}</em>` : ""}</b><div class="bar"><i style="width:${Math.max(3, v / m * 100)}%"></i></div></div>`).join("") + (lista.length > max ? `<p class="vacio">… y ${lista.length - max} más</p>` : "");
}
function graficoDias(dias, desde) {
  const ahora = Date.now(), n = Math.min(90, Math.max(7, Math.ceil((ahora - desde) / DIA))), datos = [];
  for (let i = n - 1; i >= 0; i--) { const d = diaClave(ahora - i * DIA); datos.push([d, dias[d] || 0]); }
  const m = Math.max(1, ...datos.map(d => d[1])), W = 760, H = 180, bw = W / datos.length;
  const cols = datos.map(([d, v], i) => { const h = v / m * (H - 30); return `<rect x="${(i * bw + 1).toFixed(1)}" y="${(H - 18 - h).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="url(#g)"><title>${d.split("-").reverse().join("/")}: ${v} entradas</title></rect>`; }).join("");
  const marcas = datos.map(([d], i) => (i % Math.ceil(datos.length / 8) === 0) ? `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${d.slice(8)}/${d.slice(5, 7)}</text>` : "").join("");
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Entradas por día"><defs><linearGradient id="g" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#9aa2ac"/><stop offset="1" stop-color="#eef0f3"/></linearGradient></defs><text x="2" y="10">máx. ${m}</text>${cols}${marcas}</svg>`;
}
function graficoHoras(horas) {
  const m = Math.max(1, ...horas), W = 760, H = 120, bw = W / 24;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Entradas por hora">${horas.map((v, i) => { const h = v / m * (H - 26); return `<rect x="${(i * bw + 2).toFixed(1)}" y="${(H - 16 - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="#9aa2ac"><title>${i}:00 · ${v} entradas</title></rect>${i % 3 === 0 ? `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 3}" text-anchor="middle">${i}h</text>` : ""}`; }).join("")}</svg>`;
}

async function panel(req, env, url) {
  const DB = env.DB, ruta = url.pathname;
  if (ruta === "/panel" && req.method === "POST") {
    const f = await req.formData().catch(() => null), c = String(f && f.get("clave") || "").trim();
    if (!env.ADMIN || c !== env.ADMIN) { await espera(900); return entradaPanel(true); }
    const x = Date.now() + TREINTA_DIAS, t = x + "|" + await firma(env, "panel|" + x + "|" + env.ADMIN);
    return new Response(null, { status: 303, headers: { location: "/panel", "set-cookie": cookie("mp", t, TREINTA_DIAS / 1000) } });
  }
  if (url.searchParams.has("salir")) return new Response(null, { status: 303, headers: { location: "/panel", "set-cookie": cookie("mp", "", 0) } });
  if (!(await panelOk(req, env))) return ruta === "/panel" ? entradaPanel(false) : html("Acceso restringido", 401);

  if (ruta === "/panel/borrar" && req.method === "POST") {
    const f = await req.formData().catch(() => null), id = String(f && f.get("id") || "");
    if (id) await DB.batch([DB.prepare("DELETE FROM eventos WHERE usuario=?").bind(id), DB.prepare("DELETE FROM sesiones WHERE usuario=?").bind(id), DB.prepare("DELETE FROM usuarios WHERE id=?").bind(id)]);
    return new Response(null, { status: 303, headers: { location: "/panel?borrado=1#personas" } });
  }

  const COLS = [["nombre", "Nombre"], ["email", "Correo"], ["ciudad", "Ciudad"], ["perfil", "Perfil"], ["origen", "Origen"], ["alta", "Alta"], ["ultima", "Última conexión"], ["entradas", "Entradas"], ["tiempo", "Tiempo total"], ["medio", "Tiempo medio"], ["protocolos", "Protocolos vistos"], ["listaProtocolos", "Cuáles"], ["otros", "Otros correos"]];
  const personasSQL = `SELECT u.*, (SELECT group_concat(valor,' | ') FROM (SELECT DISTINCT valor FROM eventos e WHERE e.usuario=u.id AND e.tipo='protocolo')) protos FROM usuarios u ORDER BY u.ultima DESC`;
  const fila = u => ({ id: u.id, nombre: u.nombre, email: u.email, ciudad: u.ciudad, perfil: etiquetaPerfil(u.perfil), origen: u.origen || "directo", alta: fechaHora(u.alta), ultima: fechaHora(u.ultima), entradas: u.entradas, tiempo: dur(u.segundos), medio: dur(u.entradas ? u.segundos / u.entradas : 0), protocolos: u.protos ? u.protos.split(" | ").length : 0, listaProtocolos: u.protos || "", otros: u.otros_emails || "", _ult: u.ultima, _seg: u.segundos });
  const csv = (nombre, cab, filas) => new Response("﻿" + [cab.join(";"), ...filas.map(f => f.map(v => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(";"))].join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=" + nombre, ...NOCACHE } });

  if (ruta === "/panel.csv") {
    const { results } = await DB.prepare(personasSQL).all();
    return csv("titans-veterinaria-personas.csv", COLS.map(c => c[1]), results.map(fila).map(f => COLS.map(c => f[c[0]])));
  }
  if (ruta === "/panel/sesiones.csv") {
    const { results } = await DB.prepare("SELECT s.*,u.nombre,u.email,u.ciudad FROM sesiones s LEFT JOIN usuarios u ON u.id=s.usuario ORDER BY s.inicio DESC LIMIT 100000").all();
    return csv("titans-veterinaria-sesiones.csv", ["Inicio", "Nombre", "Correo", "Ciudad", "Dispositivo", "Idioma", "Origen", "Tiempo activo (min)"], results.map(s => [fechaHora(s.inicio), s.nombre, s.email, s.ciudad, s.dispositivo, s.idioma, s.origen || "directo", (s.segundos / 60).toFixed(1).replace(".", ",")]));
  }
  if (ruta === "/panel/u") {
    const id = url.searchParams.get("id") || "";
    const u = await DB.prepare("SELECT * FROM usuarios WHERE id=?").bind(id).first();
    if (!u) return html(cabeza("No encontrado") + '<p>Esta persona no existe o se ha borrado.</p><a class="btn" href="/panel">Volver</a>' + pie, 404);
    const [{ results: ses }, { results: ev }, { results: rk }] = await Promise.all([
      DB.prepare("SELECT * FROM sesiones WHERE usuario=? ORDER BY inicio DESC LIMIT 500").bind(id).all(),
      DB.prepare("SELECT sesion,tipo,valor,ts FROM eventos WHERE usuario=? ORDER BY ts LIMIT 5000").bind(id).all(),
      DB.prepare("SELECT tipo,valor,COUNT(*) veces FROM eventos WHERE usuario=? GROUP BY tipo,valor ORDER BY veces DESC").bind(id).all()
    ]);
    const porSes = {}; for (const e of ev) (porSes[e.sesion] = porSes[e.sesion] || []).push(e);
    const grupo = t => { const m = {}; for (const r of rk) if (r.tipo === t) { const k = t === "seccion" ? etiquetaSeccion(r.valor) : r.valor; m[k] = (m[k] || 0) + r.veces; } return Object.entries(m).sort((x, y) => y[1] - x[1]); };
    const resumenSes = s => { const l = porSes[s.id] || [], v = []; const seen = new Set(); for (const e of l) { const k = e.tipo + e.valor; if (seen.has(k)) continue; seen.add(k); if (e.tipo === "idioma") continue; v.push(e.tipo === "seccion" ? etiquetaSeccion(e.valor) :  e.tipo === "busqueda" ? "busca «" + e.valor + "»" : e.valor); } return v.join(" · "); };
    return html(`${cabeza("TITANS Veterinaria · " + u.nombre)}<div class="top"><h1>${esc(u.nombre)}<small>${esc(u.ciudad)} · ${esc(etiquetaPerfil(u.perfil))}</small></h1><div class="acc"><a class="btn" href="/panel">← Volver al panel</a></div></div>
<div class="kpis"><div class="k"><b>${u.entradas}</b><span>Entradas</span></div><div class="k"><b>${dur(u.segundos)}</b><span>Tiempo total activo</span></div><div class="k"><b>${dur(u.entradas ? u.segundos / u.entradas : 0)}</b><span>Tiempo medio por entrada</span></div><div class="k"><b>${grupo("protocolo").length}</b><span>Protocolos consultados</span></div></div>
<div class="c" style="margin-bottom:14px"><p style="margin:0">Correo: <b>${esc(u.email)}</b>${u.otros_emails ? ` · también: ${esc(u.otros_emails.replace(/,/g, ", "))}` : ""}<br>Alta: ${fechaHora(u.alta)} · Última conexión: ${fechaHora(u.ultima)} · Origen: ${esc(u.origen || "directo")} · Aviso de privacidad aceptado: ${u.privacidad ? fechaHora(u.privacidad) : "no consta"}</p></div>
<div class="grid"><div class="c"><h2>Protocolos consultados</h2>${barras(grupo("protocolo"), 40)}</div><div class="c"><h2>Programas cargados en el simulador</h2>${barras(grupo("programa"), 40)}</div><div class="c"><h2>Visor 3D</h2>${barras(grupo("visor3d"), 30)}</div><div class="c"><h2>Secciones abiertas</h2>${barras(grupo("seccion"), 20)}</div><div class="c"><h2>Demostraciones y vídeos</h2>${barras([...grupo("aplicacion"), ...grupo("video")], 30)}</div></div>
<div class="c" style="margin-top:14px"><h2>Historial de entradas (${ses.length})</h2><div class="tw"><table><tr><th>Inicio</th><th>Duración activa</th><th>Dispositivo</th><th>Idioma</th><th>Origen</th><th>Qué consultó</th></tr>${ses.map(s => `<tr><td>${fechaHora(s.inicio)}</td><td>${dur(s.segundos)}</td><td>${esc(s.dispositivo)}</td><td>${esc((s.idioma || "").toUpperCase())}</td><td>${esc(s.origen || "directo")}</td><td class="wrap">${esc(resumenSes(s)) || '<span class="vacio">solo entró</span>'}</td></tr>`).join("")}</table></div></div>
<form method="post" action="/panel/borrar" onsubmit="return confirm('¿Borrar a ${esc(u.nombre).replace(/'/g, "")} y todo su historial? No se puede deshacer.')" style="margin-top:18px"><input type="hidden" name="id" value="${esc(u.id)}"><button class="btn">Borrar a esta persona y sus datos (derecho de supresión)</button></form>${pie}`);
  }

  // Panel principal
  const P = { "7": 7, "30": 30, "90": 90, "365": 365, "todo": 0 }, sel = P[url.searchParams.get("d")] !== undefined ? url.searchParams.get("d") : "30";
  const desde = P[sel] ? Date.now() - P[sel] * DIA : 0;
  const [st, { results: us }] = await Promise.all([estadisticas(env, desde), DB.prepare(personasSQL).all()]);
  const ev = t => { // agrupa por etiqueta (la versión de escritorio y la móvil nombran igual las secciones)
    const m = {}; for (const r of (st.eventos[t] || [])) { const k = t === "seccion" ? etiquetaSeccion(r.valor) : r.valor; const x = m[k] || (m[k] = [k, 0, 0]); x[1] += r.veces; x[2] = Math.max(x[2], r.personas); }
    return Object.values(m).sort((a, b) => b[1] - a[1]).map(x => [x[0], x[1], x[2] + (x[2] === 1 ? " persona" : " personas")]);
  };
  const filas = us.map(fila);
  const avisos = [];
  if (!env.RESPONSABLE || env.RESPONSABLE === "PENDIENTE") avisos.push("Falta indicar el responsable de los datos en el aviso de privacidad (variable RESPONSABLE en wrangler.toml).");
  if (!env.RESEND_API_KEY || !env.INFORME_PARA) avisos.push("El informe semanal por correo aún no está activo (faltan RESEND_API_KEY e INFORME_PARA).");
  const nombresPeriodo = { "7": "7 días", "30": "30 días", "90": "90 días", "365": "12 meses", "todo": "Todo" };
  return html(`${cabeza("TITANS Veterinaria · Panel de control")}
<div class="top"><div style="display:flex;gap:14px;align-items:center"><img src="/portada/insignia.png" alt="RAMASON" style="height:42px"><h1>Uso del manual<small>TITANS Veterinaria · panel de control</small></h1></div>
<div class="acc">${Object.entries(nombresPeriodo).map(([k, v]) => `<a class="btn${k === sel ? " on" : ""}" href="/panel?d=${k}">${v}</a>`).join("")}<a class="btn" href="/panel.csv">Excel personas</a><a class="btn" href="/panel/sesiones.csv">Excel entradas</a><a class="btn" href="/panel?salir">Salir</a></div></div>
${url.searchParams.has("borrado") ? '<div class="aviso">Persona borrada junto con todo su historial.</div>' : ""}${avisos.map(a => `<div class="aviso">${esc(a)}</div>`).join("")}
<div class="kpis">
<div class="k vivo"><b>${st.conectados.length}</b><span>Conectados ahora</span></div>
<div class="k"><b>${st.entradasHoy}</b><span>Entradas hoy</span></div>
<div class="k"><b>${st.entradas}</b><span>Entradas · ${nombresPeriodo[sel]}</span></div>
<div class="k"><b>${st.activos}</b><span>Personas distintas · ${nombresPeriodo[sel]}</span></div>
<div class="k"><b>${st.nuevos}</b><span>Altas nuevas · ${nombresPeriodo[sel]}</span></div>
<div class="k"><b>${st.usuarios}</b><span>Personas registradas (total)</span></div>
<div class="k"><b>${dur(st.tiempoMedio)}</b><span>Tiempo medio por entrada</span></div>
<div class="k"><b>${dur(st.tiempoTotal)}</b><span>Tiempo total de uso</span></div>
</div>
${st.conectados.length ? `<div class="c" style="margin-bottom:14px"><h2>Conectados ahora</h2>${st.conectados.map(c => `<a class="btn" style="margin:3px" href="/panel/u?id=${esc(c.id)}">${esc(c.nombre)} · ${esc(c.ciudad)} · ${esc(c.dispositivo)} · desde ${new Date(c.inicio).toLocaleTimeString("es-ES", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}</a>`).join("")}</div>` : ""}
<div class="grid">
<div class="c" style="grid-column:1/-1"><h2>Entradas por día</h2>${graficoDias(st.dias, desde || Date.now() - 90 * DIA)}</div>
<div class="c"><h2>Protocolos más consultados</h2>${barras(ev("protocolo"), 15)}</div>
<div class="c"><h2>Programas cargados en el simulador</h2>${barras(ev("programa"), 15)}</div>
<div class="c"><h2>Secciones más abiertas</h2>${barras(ev("seccion"), 12)}</div>
<div class="c"><h2>Demostraciones y guías</h2>${barras(ev("aplicacion"), 12)}</div>
<div class="c"><h2>Visor 3D: qué se ve</h2>${barras(ev("visor3d"), 12)}</div>
<div class="c"><h2>Vídeos reproducidos</h2>${barras(ev("video"), 10)}</div>
<div class="c"><h2>Ciudades</h2>${barras(st.ciudades, 12)}</div>
<div class="c"><h2>Perfiles</h2>${barras(st.perfiles)}</div>
<div class="c"><h2>Origen del enlace</h2>${barras(st.origenes)}</div>
<div class="c"><h2>Qué buscan en el buscador de programas</h2>${barras(ev("busqueda"), 12)}</div>
<div class="c"><h2>Dispositivo e idioma</h2>${barras(st.dispositivos)}${barras(st.idiomas)}</div>
<div class="c" style="grid-column:1/-1"><h2>Horas de uso</h2>${graficoHoras(st.horas)}</div>
</div>
<div class="c" id="personas" style="margin-top:14px"><h2>Personas (${filas.length})</h2>
<input type="search" id="fb" placeholder="Buscar por nombre, correo o ciudad…" aria-label="Buscar persona">
<div class="tw"><table id="tb"><thead><tr>${["Nombre", "Correo", "Ciudad", "Perfil", "Origen", "Alta", "Última conexión", "Entradas", "Tiempo total", "Protocolos vistos"].map((c, i) => `<th data-i="${i}">${c}</th>`).join("")}</tr></thead><tbody>
${filas.map(f => `<tr data-k="${esc(norm(f.nombre + " " + f.email + " " + f.ciudad))}"><td><a href="/panel/u?id=${esc(f.id)}">${esc(f.nombre)}</a></td><td>${esc(f.email)}</td><td>${esc(f.ciudad)}</td><td>${esc(f.perfil)}</td><td>${esc(f.origen)}</td><td data-v="${f.alta}">${f.alta}</td><td data-v="${f._ult}">${f.ultima}</td><td data-v="${f.entradas}">${f.entradas}</td><td data-v="${f._seg}">${f.tiempo}</td><td data-v="${f.protocolos}" title="${esc(f.listaProtocolos)}">${f.protocolos}</td></tr>`).join("")}
</tbody></table></div></div>
<script>(function(){var fb=document.getElementById('fb'),tb=document.getElementById('tb'),n=function(s){return s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase()};
fb.oninput=function(){var q=n(fb.value.trim());tb.querySelectorAll('tbody tr').forEach(function(r){r.style.display=!q||r.dataset.k.indexOf(q)>=0?'':'none'})};
tb.querySelectorAll('th').forEach(function(th){var asc=false;th.onclick=function(){asc=!asc;var i=+th.dataset.i,b=tb.tBodies[0],rs=[].slice.call(b.rows);rs.sort(function(x,y){var a=x.cells[i],c=y.cells[i],va=a.dataset.v,vc=c.dataset.v;var r=(va!==undefined&&!isNaN(va))?(+va-+vc):a.textContent.localeCompare(c.textContent,'es');return asc?r:-r});rs.forEach(function(r){b.appendChild(r)})}});
setTimeout(function(){if(!document.hidden&&!fb.value)location.reload()},120000);})();</script>${pie}`);
}

// ---------- aviso de privacidad ----------
function privacidad(env) {
  const R = env.RESPONSABLE && env.RESPONSABLE !== "PENDIENTE" ? env.RESPONSABLE : "[responsable pendiente de indicar]";
  const C = env.CONTACTO_PRIVACIDAD && env.CONTACTO_PRIVACIDAD !== "PENDIENTE" ? env.CONTACTO_PRIVACIDAD : "[correo de contacto pendiente de indicar]";
  return html(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aviso de privacidad · TITANS Veterinaria</title><style>@font-face{font-family:"IBM Plex Sans";font-weight:400;font-display:swap;src:url(/portada/fuentes/ibm-plex-sans-latin-400-normal.woff2) format("woff2")}@font-face{font-family:"Josefin Sans";font-weight:400;font-display:swap;src:url(/portada/fuentes/josefin-sans-latin-400-normal.woff2) format("woff2")}body{margin:0;background:#0c0d0f;color:#e6ebf2;font:16px/1.6 "IBM Plex Sans",system-ui,sans-serif}main{max-width:720px;margin:0 auto;padding:28px 20px 60px}h1{font:400 1.6rem "Josefin Sans",system-ui;color:#fff}h2{font:600 1.05rem system-ui;color:#d6dade;margin-top:1.6em}a{color:#d6dade}</style></head><body><main>
<h1>Aviso de privacidad · Manual TITANS Veterinaria</h1>
<h2>Responsable</h2><p>${esc(R)}. Contacto para cualquier cuestión sobre tus datos: <a href="mailto:${esc(C)}">${esc(C)}</a>.</p>
<h2>Qué datos recogemos</h2><p>Nombre, correo electrónico, ciudad y perfil (opcional), y datos de uso del manual: fecha y hora de cada entrada, tiempo de uso, tipo de dispositivo, idioma, secciones, protocolos, programas y vídeos consultados, y el enlace por el que has llegado.</p>
<h2>Para qué</h2><p>Para conocer el uso real del manual, elaborar estadísticas internas y mejorar el contenido y la formación sobre el equipo TITANS. No usamos los datos para otros fines, no los vendemos ni los cedemos a terceros.</p>
<h2>Base legal</h2><p>Tu consentimiento, que das al marcar la casilla antes de entrar. Puedes retirarlo en cualquier momento.</p>
<h2>Dónde se guardan</h2><p>En los servidores de Cloudflare, proveedor de alojamiento de esta web, con las garantías que establece la normativa europea de protección de datos.</p>
<h2>Cuánto tiempo</h2><p>Mientras uses el manual. Los registros sin actividad durante 24 meses se eliminan automáticamente.</p>
<h2>Tus derechos</h2><p>Puedes pedir acceso, rectificación, supresión, oposición, limitación o portabilidad de tus datos escribiendo a <a href="mailto:${esc(C)}">${esc(C)}</a>. Si consideras que no se han atendido correctamente, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>
<h2>Cookies</h2><p>Solo usamos una cookie técnica imprescindible para recordar que ya has entrado (30 días). No usamos cookies publicitarias.</p>
<p style="margin-top:2em"><a href="/">← Volver al manual</a></p></main></body></html>`, 200, { "cache-control": "no-cache" });
}

// ---------- informe semanal y limpieza ----------
async function informeSemanal(env) {
  // Limpieza: registros sin actividad en 24 meses
  const corte = Date.now() - 730 * DIA;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM eventos WHERE usuario IN (SELECT id FROM usuarios WHERE ultima<?)").bind(corte),
    env.DB.prepare("DELETE FROM sesiones WHERE usuario IN (SELECT id FROM usuarios WHERE ultima<?)").bind(corte),
    env.DB.prepare("DELETE FROM usuarios WHERE ultima<?").bind(corte)
  ]);
  if (!env.RESEND_API_KEY || !env.INFORME_PARA) return;
  const st = await estadisticas(env, Date.now() - 7 * DIA);
  const lista = (l, n = 8) => l.length ? "<ol>" + l.slice(0, n).map(([k, v]) => `<li>${esc(k)}: <b>${v}</b></li>`).join("") + "</ol>" : "<p><i>Sin datos</i></p>";
  const ev = t => (st.eventos[t] || []).map(r => [t === "seccion" ? etiquetaSeccion(r.valor) : r.valor, r.veces]);
  const cuerpo = `<div style="font:15px/1.5 Arial,sans-serif;color:#16181b;max-width:600px">
<h2 style="color:#3a3f47;margin:0 0 4px">Manual TITANS Veterinaria · informe semanal</h2><p style="margin:0 0 16px;color:#5d636b">Últimos 7 días</p>
<table style="border-collapse:collapse;width:100%"><tr>${[["Entradas", st.entradas], ["Personas distintas", st.activos], ["Altas nuevas", st.nuevos], ["Tiempo medio", dur(st.tiempoMedio)]].map(([k, v]) => `<td style="border:1px solid #d6d9dd;padding:10px;text-align:center"><b style="font-size:20px">${v}</b><br><small>${k}</small></td>`).join("")}</tr></table>
<h3 style="color:#3a3f47">Protocolos más consultados</h3>${lista(ev("protocolo"))}<h3 style="color:#3a3f47">Programas cargados en el simulador</h3>${lista(ev("programa"))}
<h3 style="color:#3a3f47">Secciones más abiertas</h3>${lista(ev("seccion"), 6)}
<h3 style="color:#3a3f47">Ciudades</h3>${lista(st.ciudades, 6)}
<h3 style="color:#3a3f47">Origen del enlace</h3>${lista(st.origenes, 6)}
<p>Total de personas registradas: <b>${st.usuarios}</b>. Detalle completo en el panel: /panel</p><p style="color:#5d636b">By Javier Castillo</p></div>`;
  await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ from: env.INFORME_DE || "TITANS Veterinaria <informes@electromedicaly.com>", to: env.INFORME_PARA.split(",").map(s => s.trim()).filter(Boolean), subject: `TITANS Veterinaria · ${st.entradas} entradas esta semana`, html: cuerpo })
  });
}

// ---------- enrutador ----------
export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    try {
      if (p.startsWith("/api/")) return await api(req, env, p);
      if (p === "/panel" || p.startsWith("/panel/") || p === "/panel.csv") return await panel(req, env, url);
      if (p === "/privacidad") return privacidad(env);
      // Direcciones antiguas del manual abierto: pasan por la portada
      if (p === "/index.html" || p === "/movil.html") return Response.redirect(url.origin + "/" + url.search, 302);
      if (p === "/app" || p.startsWith("/app/")) {
        if (!(await usuarioDeCookie(req, env))) {
          if ((req.headers.get("accept") || "").includes("text/html")) return Response.redirect(url.origin + "/" + url.search, 302);
          return new Response("Acceso restringido", { status: 401, headers: NOCACHE });
        }
        return await servir(req, env, true);
      }
      return await servir(req, env, false); // portada y ficheros públicos
    } catch (e) {
      return json({ error: "Error del servidor: " + (e && e.message || e) }, 500);
    }
  },
  async scheduled(evento, env, ctx) { ctx.waitUntil(informeSemanal(env)); }
};
