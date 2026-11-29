/* ==========================================================================
   Endo-App UI-Komponenten: Jahres-Heatmap, HTML5 Canvas Labor-Chart, Dossier
   ========================================================================== */
(function (global) {
  "use strict";

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeExternalUrl(rawUrl) {
    const raw = String(rawUrl || "").trim();
    if (!raw) return "";
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
      return "";
    } catch (_err) {
      return "";
    }
  }

  function renderAnnualHeatmap(containerEl, dailyLogs, onSelectDate) {
    if (!containerEl) return;
    const heatItems = global.EndoLogic.getAnnualHeatmapData(dailyLogs);
    const byDate = new Map();
    heatItems.forEach((item) => byDate.set(item.date, item));

    // Referenzdatum: letztes Log-Datum oder heute (Lokalzeit)
    let latestDt = new Date();
    if (heatItems.length) {
      const lastIso = heatItems[heatItems.length - 1].date;
      const parts = lastIso.split("-").map(Number);
      latestDt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    } else {
      latestDt = new Date(Date.UTC(latestDt.getFullYear(), latestDt.getMonth(), latestDt.getDate()));
    }

    const totalDays = 52 * 7; // 364 Tage Raster
    const startDt = new Date(latestDt.getTime() - (totalDays - 1) * 86400000);

    const cellsHtml = [];
    for (let i = 0; i < totalDays; i++) {
      const cur = new Date(startDt.getTime() + i * 86400000);
      const y = cur.getUTCFullYear();
      const m = String(cur.getUTCMonth() + 1).padStart(2, "0");
      const d = String(cur.getUTCDate()).padStart(2, "0");
      const iso = `${y}-${m}-${d}`;
      const found = byDate.get(iso);
      const bucket = found ? found.bucket : 0;
      const title = found
        ? `${iso}: Schmerz ${found.pain_score}/10, Entzündung ${found.inflammation_score}/10, Energie ${found.energy_score}/10`
        : `${iso}: Kein Eintrag`;
      cellsHtml.push(
        `<button type="button" class="heat-cell" data-bucket="${bucket}" data-date="${iso}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"></button>`
      );
    }

    containerEl.innerHTML = cellsHtml.join("");
    if (typeof onSelectDate === "function") {
      containerEl.querySelectorAll(".heat-cell").forEach((cell) => {
        cell.addEventListener("click", () => {
          const iso = cell.getAttribute("data-date");
          if (iso) onSelectDate(iso);
        });
      });
    }
  }

  function renderCycleCompassCanvas(canvasEl, cycleStats) {
    if (!canvasEl || !cycleStats) return;
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvasEl.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width || 560));
    const height = Math.max(150, Math.floor(rect.height || 160));

    canvasEl.width = width * dpr;
    canvasEl.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const bgColor = isDark ? "#2C2428" : "#FAF7F0";
    const gridColor = isDark ? "#42383D" : "#DFD7C8";
    const textColor = isDark ? "#C7BDC1" : "#5C534A";
    const painColor = isDark ? "#DE787E" : "#8F262E";
    const energyColor = isDark ? "#8FBC9C" : "#3B5842";
    const moodColor = isDark ? "#DFA8BE" : "#4A1F33";
    const markerBg = isDark ? "#35212A" : "#F2E7EC";

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);

    const dayMap = cycleStats.per_cycle_day_averages || {};
    const days = Object.keys(dayMap)
      .map(Number)
      .sort((a, b) => a - b);

    if (days.length < 2) {
      ctx.fillStyle = textColor;
      ctx.font = "12px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Ab 2 dokumentierten Zyklustagen erscheint deine persönliche Verlaufskurve.", width / 2, height / 2);
      return;
    }

    const padLeft = 34;
    const padRight = 16;
    const padTop = 22;
    const padBottom = 26;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const maxCycleDay = Math.max(cycleStats.cycle_average_length || 28, days[days.length - 1]);

    // Aktuellen Zyklustag dezent markieren
    if (cycleStats.current_cycle_day) {
      const curX = padLeft + ((cycleStats.current_cycle_day - 1) / Math.max(1, maxCycleDay - 1)) * plotW;
      ctx.fillStyle = markerBg;
      ctx.fillRect(curX - 6, padTop, 12, plotH);
    }

    // Skala 0, 5, 10
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = textColor;
    ctx.font = "10px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "right";
    [0, 5, 10].forEach((val) => {
      const y = padTop + plotH - (val / 10) * plotH;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();
      ctx.fillText(String(val), padLeft - 6, y + 3);
    });

    function drawSeries(key, strokeStyle, dashed) {
      ctx.save();
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = dashed ? 1.6 : 2.2;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      let started = false;
      days.forEach((d) => {
        if (dayMap[d][key] === null || dayMap[d][key] === undefined) return;
        const x = padLeft + ((d - 1) / Math.max(1, maxCycleDay - 1)) * plotW;
        const val = Number(dayMap[d][key] || 0);
        const y = padTop + plotH - (Math.max(0, Math.min(10, val)) / 10) * plotH;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
      ctx.restore();
    }

    drawSeries("avg_energy", energyColor, false);
    drawSeries("avg_mood", moodColor, true);
    drawSeries("avg_pain", painColor, false);

    // X-Achse Beschriftungen & kompakte Legende
    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    [1, 7, 14, 21, maxCycleDay].forEach((d) => {
      if (d <= maxCycleDay) {
        const x = padLeft + ((d - 1) / Math.max(1, maxCycleDay - 1)) * plotW;
        ctx.fillText(`T${d}`, x, height - 8);
      }
    });

    const langRaw = (document.documentElement.getAttribute("lang") || "en").slice(0, 2).toLowerCase();
    const legendLabels = {
      en: { pain: "Pain", energy: "Energy", mood: "Mood" },
      de: { pain: "Schmerz", energy: "Energie", mood: "Mood" },
      it: { pain: "Dolore", energy: "Energia", mood: "Umore" },
    };
    const lbl = legendLabels[langRaw] || legendLabels.en;
    const hasMoodData = days.some(
      (d) => dayMap[d].avg_mood !== null && dayMap[d].avg_mood !== undefined
    );

    ctx.textAlign = "left";
    ctx.fillStyle = painColor;
    ctx.fillText(lbl.pain, padLeft, 13);
    ctx.fillStyle = energyColor;
    ctx.fillText(lbl.energy, padLeft + 62, 13);
    if (hasMoodData) {
      ctx.fillStyle = moodColor;
      ctx.fillText(lbl.mood, padLeft + 124, 13);
    }
  }

  function renderLabCanvas(canvasEl, labEntries, selectedParameter) {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvasEl.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width || 560));
    const height = Math.max(180, Math.floor(rect.height || 210));

    canvasEl.width = width * dpr;
    canvasEl.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const bgColor = isDark ? "#2C2428" : "#FAF7F0";
    const gridColor = isDark ? "#42383D" : "#DFD7C8";
    const textColor = isDark ? "#C7BDC1" : "#5C534A";
    const mainColor = isDark ? "#F3EFE6" : "#241F1B";
    const lineColor = isDark ? "#DFA8BE" : "#4A1F33";
    const dotColor = isDark ? "#DE787E" : "#8F262E";

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);

    const filtered = (Array.isArray(labEntries) ? labEntries : [])
      .filter((x) => !selectedParameter || x.parameter === selectedParameter)
      .slice()
      .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

    if (!filtered.length) {
      ctx.fillStyle = textColor;
      ctx.font = "13px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Keine Messwerte für diesen Parameter vorhanden.", width / 2, height / 2);
      return;
    }

    const padLeft = 48;
    const padRight = 24;
    const padTop = 28;
    const padBottom = 36;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const values = filtered.map((x) => Number(x.value) || 0);
    const minVal = Math.min(0, ...values);
    const maxVal = Math.max(...values, 1) * 1.15;
    const unit = filtered[0].unit || "";

    // Horizontale Hilfslinien
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = textColor;
    ctx.font = "11px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "right";

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      const y = padTop + plotH - ratio * plotH;
      const val = minVal + ratio * (maxVal - minVal);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(1), padLeft - 8, y + 4);
    }

    const points = filtered.map((entry, idx) => {
      const xRatio = filtered.length === 1 ? 0.5 : idx / (filtered.length - 1);
      const yRatio = (Number(entry.value) - minVal) / (maxVal - minVal || 1);
      return {
        x: padLeft + xRatio * plotW,
        y: padTop + plotH - yRatio * plotH,
        entry,
      };
    });

    // Linie zeichnen
    if (points.length > 1) {
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      points.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }

    // Punkte und Beschriftungen zeichnen
    ctx.textAlign = "center";
    points.forEach((pt) => {
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = mainColor;
      ctx.font = "bold 11px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText(`${pt.entry.value} ${unit}`.trim(), pt.x, pt.y - 10);

      ctx.fillStyle = textColor;
      ctx.font = "11px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText(String(pt.entry.date || "").slice(5), pt.x, height - 12);
    });
  }

  function renderDoctorDossier(containerEl, state) {
    if (!containerEl || !state) return;

    const logs = (state.daily_logs || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const last30 = logs.slice(-30);
    const last90 = logs.slice(-90);

    function calcSummary(list) {
      if (!list.length) {
        return {
          count: 0,
          pain: "0.0",
          infl: "0.0",
          energy: "0.0",
          mood: "-",
          sleep: "-",
          sleepHours: "-",
          gutUnruhigPct: "0%",
          highDays: 0,
        };
      }
      const count = list.length;
      const pain = list.reduce((s, x) => s + Number(x.pain_score || 0), 0) / count;
      const infl = list.reduce((s, x) => s + Number(x.inflammation_score || 0), 0) / count;
      const energy = list.reduce((s, x) => s + Number(x.energy_score || 0), 0) / count;
      const moodVals = list.map((x) => x.mood_score).filter((v) => v !== null && v !== undefined).map(Number);
      const sleepVals = list.map((x) => x.sleep_score).filter((v) => v !== null && v !== undefined).map(Number);
      const sleepHoursVals = list.map((x) => x.sleep_hours).filter((v) => v !== null && v !== undefined).map(Number);
      const gutSignals = new Set(["unruhig", "blähbauch", "blaehbauch", "krampf", "durchfall", "verstopfung", "bloated", "cramps"]);
      const gutUnruhigDays = list.filter((x) => {
        const intensity = Number(x.digestion_intensity || 0);
        const tags = Array.isArray(x.digestion_tags) ? x.digestion_tags : [];
        return intensity >= 6 || tags.some((t) => gutSignals.has(String(t).trim().toLowerCase()));
      }).length;
      const highDays = list.filter((x) => Number(x.pain_score || 0) >= 7 || Number(x.inflammation_score || 0) >= 7).length;
      return {
        count,
        pain: pain.toFixed(1),
        infl: infl.toFixed(1),
        energy: energy.toFixed(1),
        mood: moodVals.length ? (moodVals.reduce((s, v) => s + v, 0) / moodVals.length).toFixed(1) : "-",
        sleep: sleepVals.length ? (sleepVals.reduce((s, v) => s + v, 0) / sleepVals.length).toFixed(1) : "-",
        sleepHours: sleepHoursVals.length ? (sleepHoursVals.reduce((s, v) => s + v, 0) / sleepHoursVals.length).toFixed(1) : "-",
        gutUnruhigPct: `${Math.round((gutUnruhigDays / count) * 100)}%`,
        highDays,
      };
    }

    const s30 = calcSummary(last30);
    const s90 = calcSummary(last90);
    const cycleStats = global.EndoLogic.calculateCycleStats(
      logs,
      state.settings && state.settings.cycle_average_length ? state.settings.cycle_average_length : 28
    );
    const correlations = global.EndoLogic.analyzeLagCorrelations(logs, 3).slice(0, 6);
    const experiments = (state.self_experiments || []).map((exp) =>
      global.EndoLogic.evaluateExperiment(exp, logs)
    );
    const flares = (state.flare_ups || []).slice(0, 5);
    const labs = (state.lab_entries || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const openQuestions = (state.doctor_questions || []).filter((q) => !q.is_resolved);
    const measureStats = global.EndoLogic.summarizeMeasureEffectiveness
      ? global.EndoLogic.summarizeMeasureEffectiveness(state.flare_ups || []).slice(0, 4)
      : [];
    const todayStr =
      global.EndoLogic && global.EndoLogic.getLocalIsoDate
        ? global.EndoLogic.getLocalIsoDate()
        : new Date().toISOString().slice(0, 10);

    const phaseOrder = ["menstruation", "follicular", "ovulation", "luteal"];
    const phaseRows = phaseOrder
      .filter((ph) => cycleStats.phase_averages && cycleStats.phase_averages[ph])
      .map((ph) => {
        const stat = cycleStats.phase_averages[ph];
        const label = (global.EndoLogic.PHASE_LABELS_DE && global.EndoLogic.PHASE_LABELS_DE[ph]) || ph;
        const avgMood = stat.avg_mood !== null && stat.avg_mood !== undefined ? `${Number(stat.avg_mood).toFixed(1)} / 10` : "-";
        const avgSleep = stat.avg_sleep !== null && stat.avg_sleep !== undefined ? `${Number(stat.avg_sleep).toFixed(1)} / 10` : "-";
        const gutPct = stat.gut_unruhig_pct !== null && stat.gut_unruhig_pct !== undefined ? `${Math.round(Number(stat.gut_unruhig_pct))}%` : "-";
        return `
          <tr>
            <td><strong>${escapeHtml(label)}</strong></td>
            <td>n=${stat.count}</td>
            <td>${stat.avg_pain.toFixed(1)} / 10</td>
            <td>${stat.avg_inflammation.toFixed(1)} / 10</td>
            <td>${stat.avg_energy.toFixed(1)} / 10</td>
            <td>${escapeHtml(avgMood)}</td>
            <td>${escapeHtml(avgSleep)}</td>
            <td>${escapeHtml(gutPct)}</td>
          </tr>`;
      })
      .join("");

    const measureSummaryText = measureStats.length
      ? measureStats
          .map((m) => `<li><strong>${escapeHtml(m.measure)}:</strong> ${escapeHtml(m.summary_text)}</li>`)
          .join("")
      : `<li>Keine bewerteten Akut-Helfer dokumentiert.</li>`;

    const corrRows = correlations.length
      ? correlations
          .map(
            (c) => `
          <tr>
            <td><strong>${escapeHtml(c.tag)}</strong></td>
            <td>${escapeHtml(c.offset_label)}</td>
            <td>n=${c.n}</td>
            <td>${c.pain_delta >= 0 ? "+" : ""}${c.pain_delta.toFixed(1)}</td>
            <td>${c.inflammation_delta >= 0 ? "+" : ""}${c.inflammation_delta.toFixed(1)}</td>
          </tr>`
          )
          .join("")
      : `<tr><td colspan="5">Noch nicht genügend Einträge für statistische Verzögerungsmuster.</td></tr>`;

    const expRows = experiments.length
      ? experiments
          .map((e) => {
            const d = e.deltas || { pain_delta: 0, inflammation_delta: 0, energy_delta: 0 };
            return `
            <tr>
              <td><strong>${escapeHtml(e.title)}</strong> (${escapeHtml(e.status)})</td>
              <td>${escapeHtml(e.start_date)} bis ${escapeHtml(e.end_date || "laufend")}</td>
              <td>Schmerz ${d.pain_delta >= 0 ? "+" : ""}${Number(d.pain_delta).toFixed(1)} | Entzündung ${d.inflammation_delta >= 0 ? "+" : ""}${Number(d.inflammation_delta).toFixed(1)} | Energie ${d.energy_delta >= 0 ? "+" : ""}${Number(d.energy_delta).toFixed(1)}</td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="3">Keine Selbst-Experimente dokumentiert.</td></tr>`;

    const labRows = labs.length
      ? labs
          .map(
            (l) => `
          <tr>
            <td>${escapeHtml(l.date)}</td>
            <td><strong>${escapeHtml(l.parameter)}</strong></td>
            <td>${escapeHtml(l.value)} ${escapeHtml(l.unit)}</td>
            <td>${escapeHtml(l.reference_range)}</td>
            <td>${escapeHtml(l.notes)}</td>
          </tr>`
          )
          .join("")
      : `<tr><td colspan="5">Keine Laborwerte hinterlegt.</td></tr>`;

    const flareRows = flares.length
      ? flares
          .map(
            (f) => `
          <tr>
            <td>${escapeHtml(String(f.start_timestamp || "").slice(0, 16).replace("T", " "))}</td>
            <td>Start ${escapeHtml(f.initial_pain_score)}/10, Spitze ${escapeHtml(f.peak_pain_score)}/10</td>
            <td>${escapeHtml((f.body_locations || []).join(", "))}</td>
            <td>${escapeHtml((f.applied_measures || []).join(", "))}</td>
          </tr>`
          )
          .join("")
      : `<tr><td colspan="4">Keine akuten Schübe protokolliert.</td></tr>`;

    const questionList = openQuestions.length
      ? openQuestions
          .map((q) => {
            const originTag = q.source_card_id
              ? ` <span style="font-size:8pt; padding:1pt 4pt; border:1px solid #999; border-radius:4pt;">[Gutsy Knowledge Hub: ${escapeHtml(q.category || "Wissen")}]</span>`
              : q.category
              ? ` <span style="font-size:8pt; color:#555;">(${escapeHtml(q.category)})</span>`
              : "";
            return `<li>${escapeHtml(q.question)}${originTag}</li>`;
          })
          .join("")
      : `<li>Keine offenen Fragen hinterlegt.</li>`;

    containerEl.innerHTML = `
      <div class="dossier-page">
        <div class="dossier-header">
          <div>
            <h1 style="font-size: 16pt; margin-bottom: 2pt;">Gutsy Circle Arzttermin-Dossier: Verlaufsbericht</h1>
            <p style="font-size: 9.5pt; color: #555;">Endo-App Strukturierte Eigendokumentation (Hilfe zur Selbsthilfe, kein Medizinprodukt)</p>
          </div>
          <div style="text-align: right; font-size: 9.5pt;">
            <div><strong>Erstellt am:</strong> ${escapeHtml(todayStr)}</div>
            <div><strong>Zyklustag aktuell:</strong> ${escapeHtml(cycleStats.current_cycle_day || "-")} (${escapeHtml(cycleStats.current_phase_label || "-")})</div>
          </div>
        </div>

        <div class="dossier-block card">
          <h2 style="font-size: 11.5pt; margin-bottom: 4pt;">1. Symptom-, Verdauungs-, Schlaf- &amp; Stimmungsübersicht (30 / 90 Tage)</h2>
          <table class="dossier-table">
            <thead>
              <tr>
                <th>Zeitraum</th>
                <th>Tage</th>
                <th>Schmerz (&Oslash;)</th>
                <th>Entzündung (&Oslash;)</th>
                <th>Energie (&Oslash;)</th>
                <th>Mood (&Oslash;)</th>
                <th>Schlaf (&Oslash; / h)</th>
                <th>Verdauung unruhig</th>
                <th>Score &ge; 7</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Letzte 30 Tage</td>
                <td>${s30.count}</td>
                <td>${s30.pain} / 10</td>
                <td>${s30.infl} / 10</td>
                <td>${s30.energy} / 10</td>
                <td>${s30.mood} / 10</td>
                <td>${s30.sleep} (${s30.sleepHours}h)</td>
                <td>${s30.gutUnruhigPct}</td>
                <td>${s30.highDays} Tage</td>
              </tr>
              <tr>
                <td>Letzte 90 Tage</td>
                <td>${s90.count}</td>
                <td>${s90.pain} / 10</td>
                <td>${s90.infl} / 10</td>
                <td>${s90.energy} / 10</td>
                <td>${s90.mood} / 10</td>
                <td>${s90.sleep} (${s90.sleepHours}h)</td>
                <td>${s90.gutUnruhigPct}</td>
                <td>${s90.highDays} Tage</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="dossier-block card">
          <h2 style="font-size: 11.5pt; margin-bottom: 4pt;">1b. Zyklusphasen-Verlauf (Durchschnittswerte inkl. Gut Focus, Mood &amp; Schlaf)</h2>
          <table class="dossier-table">
            <thead>
              <tr>
                <th>Zyklusphase</th>
                <th>Tage</th>
                <th>Schmerz (&Oslash;)</th>
                <th>Entzündung (&Oslash;)</th>
                <th>Energie (&Oslash;)</th>
                <th>Mood (&Oslash;)</th>
                <th>Schlaf (&Oslash;)</th>
                <th>Gut unruhig</th>
              </tr>
            </thead>
            <tbody>${phaseRows || '<tr><td colspan="8">Keine Zyklusdaten vorhanden.</td></tr>'}</tbody>
          </table>
        </div>

        <div class="dossier-block card">
          <h2 style="font-size: 11.5pt; margin-bottom: 4pt;">2. Protokollierte Akut-Schübe (Flare-Ups) &amp; Entlastung</h2>
          <table class="dossier-table">
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Schmerzverlauf</th>
                <th>Lokalisation</th>
                <th>Ergriffene Maßnahmen</th>
              </tr>
            </thead>
            <tbody>${flareRows}</tbody>
          </table>
          <ul style="padding-left: 18pt; margin-top: 6pt; font-size: 9pt;">${measureSummaryText}</ul>
        </div>

        <div class="dossier-block card">
          <h2 style="font-size: 11.5pt; margin-bottom: 4pt;">3. Beobachtete Verzögerungs-Korrelationen (+0h bis +72h)</h2>
          <table class="dossier-table">
            <thead>
              <tr>
                <th>Faktor / Tag</th>
                <th>Zeitversatz</th>
                <th>Stichprobe</th>
                <th>Schmerz-Differenz</th>
                <th>Entzündungs-Differenz</th>
              </tr>
            </thead>
            <tbody>${corrRows}</tbody>
          </table>
        </div>

        <div class="dossier-block card">
          <h2 style="font-size: 11.5pt; margin-bottom: 4pt;">4. Selbst-Experimente (Vorher / Nachher)</h2>
          <table class="dossier-table">
            <thead>
              <tr>
                <th>Experiment</th>
                <th>Zeitraum</th>
                <th>Veränderung gegenüber Baseline</th>
              </tr>
            </thead>
            <tbody>${expRows}</tbody>
          </table>
        </div>

        <div class="dossier-block card">
          <h2 style="font-size: 11.5pt; margin-bottom: 4pt;">5. Dokumentierte Laborwerte</h2>
          <table class="dossier-table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Parameter</th>
                <th>Wert</th>
                <th>Referenz</th>
                <th>Notiz</th>
              </tr>
            </thead>
            <tbody>${labRows}</tbody>
          </table>
        </div>

        <div class="dossier-block card">
          <h2 style="font-size: 11.5pt; margin-bottom: 4pt;">6. Offene Fragen für das Arztgespräch</h2>
          <ul style="padding-left: 18pt; margin-top: 4pt;">${questionList}</ul>
        </div>
      </div>
    `;
  }

  global.EndoCharts = {
    escapeHtml,
    sanitizeExternalUrl,
    renderAnnualHeatmap,
    renderCycleCompassCanvas,
    renderLabCanvas,
    renderDoctorDossier,
  };
})(window);
