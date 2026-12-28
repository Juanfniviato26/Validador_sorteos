/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 40 · Cierre del mes: turnos del plan y turnos de la operación
   ──────────────────────────────────────────────────────────────────────────
   Dos hojas del Excel de cierre, por día de la semana (lunes con lunes…), contadas en DÍAS, no en "veces":
   1. TURNOS DEL PLAN (la proyección): por horario, cuándo está ("todos los lunes (4 de 4)", "1 de 4 lunes",
      "12 de 30 días del mes"), cuántas personas lo hacen, qué vuelos cubre SIEMPRE (en al menos el 75 % de sus
      días) y cuáles a veces, y qué hacer, en este orden:
        · Eliminar: en el 75 % o más de sus días sus vuelos cupieron en el tiempo libre de otros turnos.
        · Sustituir: otro horario que ya existe ese día de la semana (en el plan o en la operación) cubre sus
          vuelos con menos horas.
        · Acortar: 50 % o más de grasa y al menos 1 h sin vuelos al inicio o al final.
        · Mantener: lo demás; dice qué vuelos quedarían sin cubrir sin él.
   2. PROY. VS OPER. (TURNOS): horarios de la programación separados en solo en la operación (los que usa la
      base y el plan no tiene: "Agregar al plan" si los usó en la mitad o más de esos días, si no "Vigilar"),
      solo en la proyección (con qué los cambió la base) y en los dos con distinta cantidad.
      La persona se empareja por su registro del personal (cédula), igual que en Comparar.
   Usa:  analizarDiaCierre (30), tiempos / infoCelda (14), opProgPersonas (33), llaveProgFila / claseProg /
         vuelosSorteoPorPersona (38), DSEM_L, dowISO, relleno, borde.
   Deja: turnosDelPlan, hojaTurnosDelPlan, hojaTurnosProyOper.
   ══════════════════════════════════════════════════════════════════════════ */

// Horario escrito siempre igual ("5 A 13" y "05:00 A 13:00" son el mismo), sin el curso.
const canonH = t => {
  const L = leerDia(t),
    T = (L.curso ? leerDia(L.turno).t : L.t) || tiempos(t);
  return T ? `${SC.hhmm(T.ini % 1440)} A ${SC.hhmm(T.fin % 1440)}` : SC.up(String(t || "").trim());
};

const PL_DOW = ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"];

// Valor del medio de una lista de números.
const medianaN = l => {
  const s = l.slice().sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)) : 0;
};

const horasCierre = h => `${Math.round(h * 10) / 10} h`.replace(".", ",");

const COL_REC = {
  "Mantener": "FFE5F4E4",
  "Sustituir": "FFDCEBFB",
  "Acortar": "FFFFF1C2",
  "Eliminar": "FFFBEBEB",
  "Agregar al plan": "FFEEEDFE",
  "Vigilar": "FFEFEFEF"
};

const cuandoCierre = (m, de, dw) => (m === de ? `Todos los ${PL_DOW[dw]} (${m} de ${de})` : `${m} de ${de} ${PL_DOW[dw]}`);

// Días del mes por día de la semana (para "de cuántos")
const diasDelMesPorDow = () => {
  const o = {};
  diasDelMes().forEach(d => (o[dowISO(fechaISO(APP.rec.mes, d))] ||= []).push(d));
  return o;
};

// Horarios que usó la operación (programación de la copia), por día de la semana: [[dow, horario]]
function horariosOperacionPorDow() {
  const X = opProgPersonas();
  if (!X) return [];
  const out = new Set();
  X.filas.forEach(f =>
    Object.entries(f.celdas || {}).forEach(([iso, c]) => {
      if (enMes(iso) && c && claseProg(c.t) === "turno") out.add(`${dowISO(iso)}|${canonH(c.t)}`);
    })
  );
  return [...out].map(k => {
    const [dw, h] = k.split("|");
    return [+dw, h];
  });
}

// Agrupa el detalle del cierre por día de la semana y horario, con la recomendación.
function turnosDelPlan(detalle, diasPorDow) {
  const totalDias = Object.values(diasPorDow).reduce((n, l) => n + l.length, 0);
  const diasMesPorH = {},
    G = {};
  for (const x of detalle) {
    const h = canonH(x.horario),
      k = `${x.dow}|${h}`;
    (diasMesPorH[h] ||= new Set()).add(x.d);
    const g = (G[k] ||= { dow: x.dow, horario: h, T: tiempos(h), dias: {} });
    (g.dias[x.d] ||= []).push(x);
  }
  // horarios que sirven para sustituir ese día de la semana: los del plan y los que usó la operación
  const alternos = {};
  Object.values(G).forEach(g => (alternos[g.dow] ||= new Map()).set(g.horario, "del plan"));
  horariosOperacionPorDow().forEach(([dw, h]) => {
    const m = (alternos[dw] ||= new Map());
    if (!m.has(h)) m.set(h, "que usa la operación");
  });
  const hh = s => SC.hhmm((s * 15) % 1440);
  const out = Object.values(G).map(g => {
    const ds = Object.keys(g.dias).sort(),
      m = ds.length,
      de = (diasPorDow[g.dow] || []).length || m,
      pl = PL_DOW[g.dow];
    const pers = ds.map(d => g.dias[d].length),
      tip = medianaN(pers),
      max = Math.max(...pers);
    const xs = ds.flatMap(d => g.dias[d]);
    const grasa = Math.round(xs.reduce((n, x) => n + x.grasa, 0) / xs.length);
    const vd = {};
    ds.forEach(d =>
      new Set(g.dias[d].flatMap(x => x.vuelos)).forEach(c => {
        vd[c] = (vd[c] || 0) + 1;
      })
    );
    const siempre = Object.keys(vd)
      .filter(c => vd[c] / m >= 0.75)
      .sort();
    const aVeces = Object.entries(vd)
      .filter(([, n]) => n / m < 0.75)
      .sort((a, b) => b[1] - a[1])
      .map(([c, n]) => `${c} (${n} de ${m})`);
    const quitable = ds.filter(d => g.dias[d].every(x => x.clase === "Opcional")).length;
    const conV = xs.filter(x => x.vMin !== null && x.vMin !== undefined);
    const vMin = conV.length ? Math.min(...conV.map(x => x.vMin)) : null,
      vMax = conV.length ? Math.max(...conV.map(x => x.vMax)) : null;
    const T = g.T,
      durH = T ? T.dur / 60 : 0;
    let rec,
      exp,
      ahorro = 0;
    if (quitable / m >= 0.75) {
      rec = "Eliminar";
      ahorro = durH * tip;
      exp = conV.length
        ? `Sus vuelos cupieron en el tiempo libre de otros turnos de ese día en ${quitable} de ${m} ${pl}.`
        : "No tuvo vuelos: todo su tiempo fue grasa.";
    } else {
      // sustituir: el horario existente más corto que cubre de la primera a la última franja con vuelos
      let alt = null;
      if (T && vMin !== null) {
        for (const [h2, origen] of alternos[g.dow] || []) {
          if (h2 === g.horario) continue;
          const T2 = tiempos(h2);
          if (!T2 || T2.dur >= T.dur) continue;
          if (T2.ini <= vMin * 15 && T2.fin >= (vMax + 1) * 15 && (!alt || T2.dur < alt.T2.dur)) alt = { h2, origen, T2 };
        }
      }
      if (alt) {
        rec = `Sustituir por ${alt.h2}`;
        ahorro = ((T.dur - alt.T2.dur) / 60) * tip;
        exp = `El ${alt.h2} (${alt.origen}) cubre los mismos vuelos, de ${hh(vMin)} a ${hh(vMax + 1)}, con ${horasCierre((T.dur - alt.T2.dur) / 60)} menos por persona.`;
      } else {
        const a = vMin !== null ? Math.max(T.ini, Math.floor((vMin * 15) / 30) * 30) : null,
          b = vMax !== null ? Math.min(T.fin, Math.ceil(((vMax + 1) * 15) / 30) * 30) : null;
        if (T && a !== null && grasa >= REVISAR_GRASA && T.dur - (b - a) >= 60) {
          const nuevo = `${SC.hhmm(a % 1440)} A ${SC.hhmm(b % 1440)}`;
          rec = `Acortar a ${nuevo}`;
          ahorro = ((T.dur - (b - a)) / 60) * tip;
          exp =
            [
              a > T.ini ? `Antes de las ${SC.hhmm(a % 1440)}` : "",
              b < T.fin ? `${a > T.ini ? "y después" : "Después"} de las ${SC.hhmm(b % 1440)}` : ""
            ]
              .filter(Boolean)
              .join(" ") + ` no tiene vuelos (${grasa} % de grasa).`;
        } else {
          rec = "Mantener";
          const fallas = {};
          xs.forEach(x => {
            if (x.falla) fallas[x.falla] = (fallas[x.falla] || 0) + 1;
          });
          const top = Object.entries(fallas)
            .sort((a2, b2) => b2[1] - a2[1])
            .slice(0, 3)
            .map(([c]) => c);
          exp = top.length
            ? `Sin él quedan sin cubrir ${top.join(", ")}: es necesario en ${m - quitable} de ${m} ${pl}.`
            : `Es necesario en ${m - quitable} de ${m} ${pl}.`;
        }
      }
    }
    return {
      dow: g.dow,
      horario: g.horario,
      ini: T ? T.ini : 0,
      cuando: `${cuandoCierre(m, de, g.dow)} · ${diasMesPorH[g.horario].size} de ${totalDias} días del mes`,
      m,
      de,
      tip,
      max,
      grasa,
      siempre,
      aVeces,
      rec,
      tipo: rec.split(" ")[0],
      exp,
      ahorroDia: (ahorro * m) / de
    };
  });
  return out.sort((a, b) => ((a.dow + 6) % 7) - ((b.dow + 6) % 7) || a.ini - b.ini);
}

// Hoja TURNOS DEL PLAN: una fila de resumen por día de la semana y debajo sus horarios.
function hojaTurnosDelPlan(wb, cab, fila, nomDow, porDow) {
  const ws = wb.addWorksheet("TURNOS DEL PLAN");
  cab(ws, [
    ["Día", 11],
    ["Horario", 15],
    ["Cuándo está", 26],
    ["Personas (normal / máx.)", 11],
    ["Por qué está: vuelos que cubre siempre", 34],
    ["A veces cubre", 30],
    ["Grasa", 8],
    ["Recomendación", 22],
    ["Explicación", 58]
  ]);
  for (const dw of [1, 2, 3, 4, 5, 6, 0]) {
    const l = porDow.filter(x => x.dow === dw);
    if (!l.length) continue;
    const c = t => l.filter(x => x.tipo === t).length,
      ah = l.reduce((n, x) => n + x.ahorroDia, 0);
    const r0 = ws.addRow([
      `${nomDow(dw)} · ${l.length} horarios · Mantener ${c("Mantener")} · Sustituir ${c("Sustituir")} · Acortar ${c("Acortar")} · Eliminar ${c("Eliminar")} · ahorro posible ${horasCierre(ah)} por día`
    ]);
    ws.mergeCells(r0.number, 1, r0.number, 9);
    r0.getCell(1).font = { bold: true };
    r0.getCell(1).fill = relleno("FFE9ECF1");
    for (const x of l) {
      const r = fila(ws, [
        nomDow(dw),
        x.horario,
        x.cuando,
        x.tip === x.max ? `${x.tip}` : `${x.tip} / ${x.max}`,
        x.siempre.join(", ") || "—",
        x.aVeces.join(", ") || "—",
        x.grasa / 100,
        x.rec,
        x.exp
      ]);
      r.getCell(7).numFmt = "0%";
      r.getCell(8).fill = relleno(COL_REC[x.tipo] || "FFFFFFFF");
      r.getCell(8).font = { bold: true };
    }
  }
}

// Hoja PROY. VS OPER. (TURNOS): necesita la copia de la programación de la base.
function hojaTurnosProyOper(wb, cab, fila, nomDow) {
  const X = opProgPersonas();
  if (!X) return false;
  const vs = vuelosSorteoPorPersona(),
    porDowMes = diasDelMesPorDow(),
    G = {};
  const g = (dw, h) =>
    (G[`${dw}|${h}`] ||= {
      dow: dw,
      horario: h,
      ini: (tiempos(h) || { ini: 0 }).ini,
      proy: {},
      oper: {},
      enLugar: {},
      cambioPor: {},
      vuelos: {}
    });
  const opPorLlave = new Map(X.filas.map(f => [llaveProgFila(f), f]));
  const llaves = new Set([...personas().map(p => "P:" + p.id), ...opPorLlave.keys()]);
  const pPorId = Object.fromEntries(personas().map(p => [p.id, p]));
  for (const d of diasDelMes()) {
    const iso = fechaISO(APP.rec.mes, d),
      dw = dowISO(iso);
    for (const k of llaves) {
      if (!k) continue;
      const p = k.startsWith("P:") ? pPorId[k.slice(2)] : null;
      const tp = p ? (infoCelda(p.id, iso) || {}).texto || "" : "";
      const fo = opPorLlave.get(k),
        to = fo && fo.celdas[iso] ? fo.celdas[iso].t : "";
      const hp = claseProg(tp) === "turno" ? canonH(tp) : null,
        ho = claseProg(to) === "turno" ? canonH(to) : null;
      if (hp) {
        const x = g(dw, hp);
        x.proy[d] = (x.proy[d] || 0) + 1;
        if (ho !== hp) {
          const q = ho || { ausencia: "ausencia", descanso: "descanso (D)" }[claseProg(to)] || "sin turno";
          x.cambioPor[q] = (x.cambioPor[q] || 0) + 1;
        }
      }
      if (ho) {
        const x = g(dw, ho);
        x.oper[d] = (x.oper[d] || 0) + 1;
        if (hp !== ho) {
          const q = hp || "— (personas extra)";
          x.enLugar[q] = (x.enLugar[q] || 0) + 1;
        }
        const V = vs(k, iso);
        if (V && V.O) V.O.vuelos.forEach(c => (x.vuelos[c] ||= new Set()).add(d));
      }
    }
  }
  const ws = wb.addWorksheet("PROY. VS OPER. (TURNOS)");
  cab(ws, [
    ["Día", 11],
    ["Grupo", 20],
    ["Horario", 15],
    ["Proyección (días · personas)", 20],
    ["Operación (días · personas)", 20],
    ["Vuelos que cubrió en la operación", 32],
    ["En lugar de / la base lo cambió por", 30],
    ["Recomendación", 16],
    ["Lectura", 56]
  ]);
  const lado = (o, de, dw) => {
    const ds = Object.keys(o);
    return ds.length ? `${cuandoCierre(ds.length, de, dw)} · ${medianaN(Object.values(o))} pers.` : "—";
  };
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
  let filas = 0;
  for (const dw of [1, 2, 3, 4, 5, 6, 0]) {
    const de = (porDowMes[dw] || []).length;
    const l = Object.values(G)
      .filter(x => x.dow === dw)
      .map(x => {
        const nP = Object.keys(x.proy).length,
          nO = Object.keys(x.oper).length;
        const vu = Object.entries(x.vuelos)
          .sort((a, b) => b[1].size - a[1].size)
          .slice(0, 6)
          .map(([c, s]) => `${c} (${s.size} de ${nO})`)
          .join(", ");
        if (nO && !nP) {
          const t = top(x.enLugar),
            rec = nO >= de / 2 ? "Agregar al plan" : "Vigilar",
            lug = t.map(([h, n]) => `${h} (${n})`).join(", ");
          const lect =
            (t[0] && !t[0][0].startsWith("—") ? `La base lo usa en lugar de ${t[0][0]}` : "Personas extra que el plan no trae") +
            (vu ? ` para cubrir ${Object.keys(x.vuelos).slice(0, 3).join(", ")}` : "") +
            "." +
            (rec === "Vigilar" ? ` Solo ${nO} de ${de} ${PL_DOW[dw]}: revisar si se repite el próximo mes.` : "");
          return { g: "Solo en la operación", x, nP, nO, vu, lug, rec, lect, ord: 0 };
        }
        if (nP && !nO) {
          const t = top(x.cambioPor),
            tot = t.reduce((n, [, c]) => n + c, 0),
            lug = t.map(([h, n]) => `${h} (${n})`).join(", ");
          const lect =
            t[0] && t[0][1] / tot >= 0.5 && !/sin turno|ausencia|descanso/.test(t[0][0])
              ? `La base lo reemplaza casi siempre por ${t[0][0]}: conviene cambiarlo en el plan.`
              : "La base no lo usó ese día de la semana.";
          return { g: "Solo en la proyección", x, nP, nO, vu: "", lug, rec: "", lect, ord: 1 };
        }
        const pP = medianaN(Object.values(x.proy)),
          pO = medianaN(Object.values(x.oper));
        if (nP === nO && pP === pO) return null;
        const lect = [
          pO !== pP
            ? `La base trabaja con ${Math.abs(pO - pP)} ${Math.abs(pO - pP) === 1 ? "persona" : "personas"} ${pO < pP ? "menos" : "más"} en este turno.`
            : "",
          nO !== nP ? `Lo usa en ${nO} de ${de} ${PL_DOW[dw]}; el plan lo tiene en ${nP}.` : ""
        ]
          .filter(Boolean)
          .join(" ");
        return { g: "En los dos", x, nP, nO, vu, lug: "", rec: "", lect, ord: 2 };
      })
      .filter(Boolean)
      .sort((a, b) => a.ord - b.ord || a.x.ini - b.x.ini);
    if (!l.length) continue;
    const n = t => l.filter(y => y.g === t).length,
      ag = l.filter(y => y.rec === "Agregar al plan").length,
      vi = l.filter(y => y.rec === "Vigilar").length;
    const r0 = ws.addRow([
      `${nomDow(dw)} · solo en la operación: ${n("Solo en la operación")} (agregar al plan ${ag}, vigilar ${vi}) · solo en la proyección: ${n("Solo en la proyección")} · en los dos con diferencias: ${n("En los dos")}`
    ]);
    ws.mergeCells(r0.number, 1, r0.number, 9);
    r0.getCell(1).font = { bold: true };
    r0.getCell(1).fill = relleno("FFE9ECF1");
    for (const y of l) {
      const r = fila(ws, [
        nomDow(dw),
        y.g,
        y.x.horario,
        lado(y.x.proy, de, dw),
        lado(y.x.oper, de, dw),
        y.vu || "—",
        y.lug || "—",
        y.rec,
        y.lect
      ]);
      if (y.rec) {
        r.getCell(8).fill = relleno(COL_REC[y.rec]);
        r.getCell(8).font = { bold: true };
      }
      filas++;
    }
  }
  if (!filas) ws.addRow(["La operación usó los mismos horarios que la proyección."]);
  return true;
}
