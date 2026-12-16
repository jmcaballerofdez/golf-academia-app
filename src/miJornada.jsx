// ═══════════════════════════════════════════════════════════════════
// MI JORNADA (solo superadmin) — fichajes y control de horas de José.
// Es el MISMO archivo en todas las apps de Golf B: si se cambia aquí,
// hay que copiarlo igual en las demás. Todo se guarda en una sola
// colección compartida (clubes/ciudad-real/jornada_superadmin), así que
// se ficha desde cualquier app y se ve lo mismo en todas.
//   · Documentos tipo "fichaje": { entrada, salida (ms o null), appEntrada, appSalida, nota, corregido, historial }
//   · Documentos tipo "dia":     { fecha, clase: vacaciones | festivo | baja | libre, nota }
//   · Documento "config":        { horasSemana, diasVacaciones, desde }
// ═══════════════════════════════════════════════════════════════════
import { useState, useEffect, useMemo } from "react";
import { collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, setDoc } from "firebase/firestore";

const MJ_COL = ["clubes", "ciudad-real", "jornada_superadmin"];
const CLASES_DIA = {
  vacaciones: { txt: "Vacaciones", color: "#2E7D4F" },
  festivo: { txt: "Festivo", color: "#2563EB" },
  baja: { txt: "Baja / permiso", color: "#A97B24" },
  libre: { txt: "Libre por horas extra", color: "#7C3AED" },
};
const CONFIG_DEFECTO = { horasSemana: 40, diasVacaciones: 22, desde: "" };

const p2 = (n) => String(n).padStart(2, "0");
const isoDia = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const diaDe = (ms) => isoDia(new Date(ms));
const horaDe = (ms) => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const fmtHM = (min) => { const s = min < 0 ? "−" : ""; const m = Math.round(Math.abs(min)); return `${s}${Math.floor(m / 60)} h ${p2(m % 60)} min`; };
const fmtH = (min) => (Math.round((min / 60) * 10) / 10).toLocaleString("es-ES") + " h";
const fechaLarga = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
const msDe = (iso, hhmm) => new Date(`${iso}T${hhmm || "00:00"}:00`).getTime();
const lunesDe = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const esLaborable = (d) => d.getDay() !== 0 && d.getDay() !== 6;

export function MiJornadaVista({ db, app = "", ink = "#1f2a33", soft = "#5C6C62" }) {
  const [docs, setDocs] = useState([]);
  const [error, setError] = useState("");
  const [ahora, setAhora] = useState(Date.now());
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [editando, setEditando] = useState(null); // fichaje en edición o {} para uno nuevo
  const [verAjustes, setVerAjustes] = useState(false);
  const [diaForm, setDiaForm] = useState({ desde: isoDia(new Date()), hasta: "", clase: "vacaciones", nota: "" });
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const u = onSnapshot(collection(db, ...MJ_COL), (s) => { setDocs(s.docs.map((d) => ({ ...d.data(), id: d.id }))); setError(""); },
      (e) => setError(e.code === "permission-denied" ? "Falta publicar la regla de Firestore «jornada_superadmin» en la consola de Firebase." : e.message));
    const t = setInterval(() => setAhora(Date.now()), 30000);
    return () => { u(); clearInterval(t); };
  }, []);

  const config = { ...CONFIG_DEFECTO, ...(docs.find((d) => d.id === "config") || {}) };
  const fichajes = useMemo(() => docs.filter((d) => d.tipo === "fichaje" && d.entrada).sort((a, b) => b.entrada - a.entrada), [docs]);
  const dias = useMemo(() => docs.filter((d) => d.tipo === "dia" && d.fecha), [docs]);
  const abierto = fichajes.find((f) => !f.salida);
  const minDe = (f) => Math.max(0, ((f.salida || ahora) - f.entrada) / 60000);
  const minPorDia = useMemo(() => { const m = {}; fichajes.forEach((f) => { const k = diaDe(f.entrada); m[k] = (m[k] || 0) + minDe(f); }); return m; }, [fichajes, ahora]);
  const diaMarcado = useMemo(() => Object.fromEntries(dias.map((d) => [d.fecha, d])), [dias]);
  const minJornada = (Number(config.horasSemana) || 40) * 60 / 5;
  const primerFichaje = fichajes.length ? diaDe(fichajes[fichajes.length - 1].entrada) : isoDia(new Date());
  const desde = config.desde || primerFichaje;

  // Horas trabajadas y debidas entre dos fechas (incluidas), hasta hoy como máximo.
  function balance(iniIso, finIso) {
    const hoyIso = isoDia(new Date());
    const fin = finIso > hoyIso ? hoyIso : finIso;
    let trabajadas = 0, debidas = 0;
    for (let d = new Date(iniIso + "T12:00:00"); isoDia(d) <= fin; d.setDate(d.getDate() + 1)) {
      const k = isoDia(d);
      trabajadas += minPorDia[k] || 0;
      const marca = diaMarcado[k];
      if (k >= desde && esLaborable(d) && (!marca || marca.clase === "libre")) debidas += minJornada;
    }
    return { trabajadas, debidas, saldo: trabajadas - debidas };
  }
  const hoyIso = isoDia(new Date());
  const lunes = lunesDe(new Date());
  const domingo = new Date(lunes); domingo.setDate(lunes.getDate() + 6);
  const semana = balance(isoDia(lunes), isoDia(domingo));
  const mes = balance(hoyIso.slice(0, 8) + "01", hoyIso);
  const año = balance(`${anio}-01-01`, `${anio}-12-31`);
  const vacDisfrutadas = dias.filter((d) => d.clase === "vacaciones" && d.fecha.startsWith(String(anio)) && esLaborable(new Date(d.fecha + "T12:00:00"))).length;
  const vacPendientes = (Number(config.diasVacaciones) || 0) - vacDisfrutadas;
  const diasExtra = año.saldo / minJornada;

  async function fichar() {
    if (ocupado) return;
    setOcupado(true);
    try {
      if (abierto) await updateDoc(doc(db, ...MJ_COL, abierto.id), { salida: Date.now(), appSalida: app });
      else await addDoc(collection(db, ...MJ_COL), { tipo: "fichaje", entrada: Date.now(), salida: null, appEntrada: app, nota: "", creadoEn: Date.now() });
    } catch (e) { alert("No se pudo fichar: " + e.message); }
    setOcupado(false);
  }
  async function guardarFichaje(f) {
    const entrada = msDe(f.fecha, f.horaEntrada);
    let salida = f.horaSalida ? msDe(f.fecha, f.horaSalida) : null;
    if (salida !== null && salida <= entrada) salida += 24 * 3600000; // salida pasada la medianoche
    if (!f.id) {
      await addDoc(collection(db, ...MJ_COL), { tipo: "fichaje", entrada, salida, appEntrada: app, nota: f.nota || "", corregido: true, creadoEn: Date.now(), historial: [{ en: Date.now(), que: "Añadido a mano" }] });
    } else {
      const antes = fichajes.find((x) => x.id === f.id);
      await updateDoc(doc(db, ...MJ_COL, f.id), { entrada, salida, nota: f.nota || "", corregido: true,
        historial: [...(antes.historial || []), { en: Date.now(), que: `Antes ${diaDe(antes.entrada)} ${horaDe(antes.entrada)}–${antes.salida ? horaDe(antes.salida) : "abierto"}` }] });
    }
    setEditando(null);
  }
  async function borrarFichaje(f) {
    if (!confirm(`¿Borrar el fichaje del ${fechaLarga(diaDe(f.entrada))} (${horaDe(f.entrada)}–${f.salida ? horaDe(f.salida) : "abierto"})?`)) return;
    await deleteDoc(doc(db, ...MJ_COL, f.id));
  }
  async function marcarDias() {
    const ini = diaForm.desde, fin = diaForm.hasta && diaForm.hasta >= ini ? diaForm.hasta : ini;
    let n = 0;
    for (let d = new Date(ini + "T12:00:00"); isoDia(d) <= fin && n < 60; d.setDate(d.getDate() + 1), n++) {
      const k = isoDia(d);
      if (diaForm.clase === "vacaciones" && !esLaborable(d)) continue; // las vacaciones cuentan en días laborables
      await setDoc(doc(db, ...MJ_COL, "dia-" + k), { tipo: "dia", fecha: k, clase: diaForm.clase, nota: diaForm.nota || "" });
    }
    setDiaForm({ ...diaForm, hasta: "", nota: "" });
  }
  async function guardarConfig(c) { await setDoc(doc(db, ...MJ_COL, "config"), c, { merge: true }); setVerAjustes(false); }
  function descargarCSV() {
    const filas = [["Fecha", "Entrada", "Salida", "Horas", "App", "Corregido", "Nota"]];
    [...fichajes].reverse().filter((f) => diaDe(f.entrada).startsWith(String(anio))).forEach((f) =>
      filas.push([diaDe(f.entrada), horaDe(f.entrada), f.salida ? horaDe(f.salida) : "", (minDe(f) / 60).toFixed(2).replace(".", ","), f.appEntrada || "", f.corregido ? "Sí" : "", f.nota || ""]));
    dias.filter((d) => d.fecha.startsWith(String(anio))).sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach((d) => filas.push([d.fecha, "", "", "", "", "", CLASES_DIA[d.clase]?.txt || d.clase]));
    const csv = "﻿" + filas.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `mi-jornada-${anio}.csv`; a.click();
  }

  // Últimos 45 días con actividad, agrupados por día
  const porDia = useMemo(() => {
    const g = {};
    fichajes.forEach((f) => { const k = diaDe(f.entrada); (g[k] ||= []).push(f); });
    dias.forEach((d) => { g[d.fecha] ||= []; });
    return Object.keys(g).sort().reverse().slice(0, 45).map((k) => ({ fecha: k, fichajes: g[k].sort((a, b) => a.entrada - b.entrada) }));
  }, [fichajes, dias]);

  const tarjeta = { background: "#fff", border: "1px solid #E3E7EA", borderRadius: 14, padding: 16, marginBottom: 14, color: ink };
  const btn = (bg, fg = "#fff") => ({ background: bg, color: fg, border: bg === "#fff" ? "1px solid #D5DBE0" : "none", borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" });
  const input = { border: "1px solid #D5DBE0", borderRadius: 8, padding: "7px 9px", fontSize: 13, color: "#1f2a33", background: "#fff" };
  const kpi = (titulo, valor, detalle, color) => (
    <div style={{ ...tarjeta, marginBottom: 0, flex: "1 1 160px" }}>
      <div style={{ fontSize: 12, color: soft, fontWeight: 600 }}>{titulo}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: color || ink, marginTop: 4 }}>{valor}</div>
      {detalle && <div style={{ fontSize: 12, color: soft, marginTop: 3 }}>{detalle}</div>}
    </div>
  );
  const colorSaldo = (m) => (m > 1 ? "#C0392B" : m < -1 ? "#A97B24" : "#2E7D4F");
  const minAbierto = abierto ? minDe(abierto) : 0;

  return (
    <div style={{ color: ink }}>
      <h2 style={{ fontSize: 22, fontWeight: 700, margin: "0 0 4px" }}>⏱ Mi jornada</h2>
      <div style={{ fontSize: 13, color: soft, marginBottom: 14 }}>Tus fichajes, horas extra y vacaciones. Es el mismo registro en todas las apps de Golf B y solo lo ves tú.</div>
      {error && <div style={{ ...tarjeta, background: "#FBE4E1", borderColor: "#E2685C" }}>{error}</div>}

      <div style={{ ...tarjeta, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", borderColor: abierto ? "#2E7D4F" : "#E3E7EA" }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 13, color: soft }}>{abierto ? "Estás trabajando" : "Ahora mismo estás fuera"}</div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{abierto ? `Desde las ${horaDe(abierto.entrada)} · ${fmtHM(minAbierto)}` : `Hoy llevas ${fmtHM(minPorDia[hoyIso] || 0)}`}</div>
          {abierto && minAbierto > 14 * 60 && <div style={{ fontSize: 12, color: "#C0392B", marginTop: 4 }}>Llevas más de 14 h: ¿se te olvidó fichar la salida? Corrígelo abajo con «Editar».</div>}
        </div>
        <button onClick={fichar} disabled={ocupado || !!error} style={{ ...btn(abierto ? "#C0392B" : "#2E7D4F"), fontSize: 16, padding: "14px 26px" }}>{abierto ? "Fichar salida" : "Fichar entrada"}</button>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        {kpi("Esta semana", fmtH(semana.trabajadas), `Jornada ${fmtH(semana.debidas)} · saldo ${fmtHM(semana.saldo)}`, colorSaldo(semana.saldo))}
        {kpi("Este mes", fmtH(mes.trabajadas), `Jornada ${fmtH(mes.debidas)} · saldo ${fmtHM(mes.saldo)}`, colorSaldo(mes.saldo))}
        {kpi(`Horas extra ${anio}`, fmtHM(año.saldo), `${(Math.round(diasExtra * 10) / 10).toLocaleString("es-ES")} días de jornada · trabajadas ${fmtH(año.trabajadas)} de ${fmtH(año.debidas)}`, colorSaldo(año.saldo))}
        {kpi(`Vacaciones ${anio}`, `${vacPendientes} días pendientes`, `Te corresponden ${config.diasVacaciones} · disfrutadas ${vacDisfrutadas}`, vacPendientes > 0 ? "#2E7D4F" : ink)}
      </div>

      <div style={tarjeta}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Marcar vacaciones, festivos o días libres</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <select style={input} value={diaForm.clase} onChange={(e) => setDiaForm({ ...diaForm, clase: e.target.value })}>
            {Object.entries(CLASES_DIA).map(([k, v]) => <option key={k} value={k}>{v.txt}</option>)}
          </select>
          <label style={{ fontSize: 13 }}>Del <input type="date" style={input} value={diaForm.desde} onChange={(e) => setDiaForm({ ...diaForm, desde: e.target.value })} /></label>
          <label style={{ fontSize: 13 }}>al <input type="date" style={input} value={diaForm.hasta} onChange={(e) => setDiaForm({ ...diaForm, hasta: e.target.value })} /></label>
          <input style={{ ...input, flex: 1, minWidth: 120 }} placeholder="Nota (opcional)" value={diaForm.nota} onChange={(e) => setDiaForm({ ...diaForm, nota: e.target.value })} />
          <button style={btn("#1f2a33")} onClick={marcarDias}>Marcar</button>
        </div>
        <div style={{ fontSize: 12, color: soft, marginTop: 6 }}>Vacaciones, festivos y bajas no cuentan como jornada debida. «Libre por horas extra» sí cuenta: así se descuentan de tus horas extra.</div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10, alignItems: "center" }}>
        <button style={btn("#2E7D4F")} onClick={() => setEditando({ fecha: hoyIso, horaEntrada: "08:00", horaSalida: "", nota: "" })}>+ Añadir fichaje olvidado</button>
        <button style={btn("#fff", ink)} onClick={descargarCSV}>Descargar {anio} (Excel)</button>
        <button style={btn("#fff", ink)} onClick={() => setVerAjustes(!verAjustes)}>Ajustes</button>
        <span style={{ flex: 1 }} />
        <select style={input} value={anio} onChange={(e) => setAnio(Number(e.target.value))}>
          {[0, 1, 2].map((i) => new Date().getFullYear() - i).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>

      {verAjustes && <AjustesJornada config={config} desdeDefecto={primerFichaje} onGuardar={guardarConfig} estilos={{ tarjeta, input, btn, soft }} />}
      {editando && <EditorFichaje f={editando} onGuardar={guardarFichaje} onCancelar={() => setEditando(null)} estilos={{ tarjeta, input, btn }} />}

      <div style={tarjeta}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Registros</div>
        {porDia.length === 0 && <div style={{ fontSize: 13, color: soft }}>Aún no hay fichajes. Pulsa «Fichar entrada» al empezar a trabajar.</div>}
        {porDia.map(({ fecha, fichajes: fs }) => {
          const marca = diaMarcado[fecha];
          const tot = minPorDia[fecha] || 0;
          return (
            <div key={fecha} style={{ borderTop: "1px solid #EEF1F3", padding: "8px 0" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <b style={{ minWidth: 110, textTransform: "capitalize" }}>{fechaLarga(fecha)}</b>
                {marca && <span style={{ fontSize: 11, fontWeight: 700, color: "#fff", background: CLASES_DIA[marca.clase]?.color || "#888", borderRadius: 6, padding: "2px 7px" }}>{CLASES_DIA[marca.clase]?.txt || marca.clase}{marca.nota ? " · " + marca.nota : ""}</span>}
                {marca && <span title="Quitar marca" style={{ cursor: "pointer", fontSize: 12, color: soft }} onClick={() => deleteDoc(doc(db, ...MJ_COL, marca.id))}>✕</span>}
                <span style={{ flex: 1 }} />
                {tot > 0 && <b style={{ color: tot > minJornada + 1 ? "#C0392B" : ink }}>{fmtHM(tot)}</b>}
              </div>
              {fs.map((f) => (
                <div key={f.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, padding: "3px 0 3px 12px", flexWrap: "wrap" }}>
                  <span>{horaDe(f.entrada)} – {f.salida ? horaDe(f.salida) : <b style={{ color: "#2E7D4F" }}>en curso</b>}</span>
                  <span style={{ color: soft }}>{fmtHM(minDe(f))}{f.appEntrada ? ` · ${f.appEntrada}` : ""}{f.corregido ? " · corregido" : ""}{f.nota ? ` · ${f.nota}` : ""}</span>
                  <span style={{ flex: 1 }} />
                  <span style={{ cursor: "pointer", color: "#2563EB" }} onClick={() => setEditando({ id: f.id, fecha: diaDe(f.entrada), horaEntrada: horaDe(f.entrada), horaSalida: f.salida ? horaDe(f.salida) : "", nota: f.nota || "" })}>Editar</span>
                  <span style={{ cursor: "pointer", color: soft }} title="Borrar" onClick={() => borrarFichaje(f)}>🗑</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EditorFichaje({ f, onGuardar, onCancelar, estilos }) {
  const [v, setV] = useState(f);
  const [g, setG] = useState(false);
  return (
    <div style={{ ...estilos.tarjeta, borderColor: "#2563EB" }}>
      <div style={{ fontWeight: 700, marginBottom: 8 }}>{f.id ? "Corregir fichaje" : "Añadir fichaje olvidado"}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input type="date" style={estilos.input} value={v.fecha} onChange={(e) => setV({ ...v, fecha: e.target.value })} />
        <label style={{ fontSize: 13 }}>Entrada <input type="time" style={estilos.input} value={v.horaEntrada} onChange={(e) => setV({ ...v, horaEntrada: e.target.value })} /></label>
        <label style={{ fontSize: 13 }}>Salida <input type="time" style={estilos.input} value={v.horaSalida} onChange={(e) => setV({ ...v, horaSalida: e.target.value })} /></label>
        <input style={{ ...estilos.input, flex: 1, minWidth: 120 }} placeholder="Motivo o nota" value={v.nota} onChange={(e) => setV({ ...v, nota: e.target.value })} />
        <button style={estilos.btn("#2563EB")} disabled={g || !v.fecha || !v.horaEntrada} onClick={async () => { setG(true); try { await onGuardar(v); } catch (e) { alert("No se pudo guardar: " + e.message); setG(false); } }}>Guardar</button>
        <button style={estilos.btn("#fff", "#1f2a33")} onClick={onCancelar}>Cancelar</button>
      </div>
      <div style={{ fontSize: 12, color: "#5C6C62", marginTop: 6 }}>Si la salida es más temprana que la entrada, se entiende que saliste pasada la medianoche. Deja la salida vacía si sigues trabajando.</div>
    </div>
  );
}

function AjustesJornada({ config, desdeDefecto, onGuardar, estilos }) {
  const [c, setC] = useState({ horasSemana: config.horasSemana, diasVacaciones: config.diasVacaciones, desde: config.desde || desdeDefecto });
  return (
    <div style={estilos.tarjeta}>
      <div style={{ fontWeight: 700, marginBottom: 8 }}>Ajustes de tu jornada</div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
        <label>Horas por semana <input type="number" style={{ ...estilos.input, width: 70 }} value={c.horasSemana} onChange={(e) => setC({ ...c, horasSemana: e.target.value })} /></label>
        <label>Días de vacaciones al año (laborables) <input type="number" style={{ ...estilos.input, width: 70 }} value={c.diasVacaciones} onChange={(e) => setC({ ...c, diasVacaciones: e.target.value })} /></label>
        <label>Contar jornada desde <input type="date" style={estilos.input} value={c.desde} onChange={(e) => setC({ ...c, desde: e.target.value })} /></label>
        <button style={estilos.btn("#1f2a33")} onClick={() => onGuardar({ horasSemana: Number(c.horasSemana) || 40, diasVacaciones: Number(c.diasVacaciones) || 0, desde: c.desde || "" })}>Guardar</button>
      </div>
      <div style={{ fontSize: 12, color: estilos.soft, marginTop: 6 }}>La jornada debida se cuenta de lunes a viernes desde esa fecha (horas por semana ÷ 5 cada día). Lo trabajado en fin de semana suma como horas extra.</div>
    </div>
  );
}
