/* ==========================================================================
   Endo-App Client-Side Analyse-Engine & 90-Tage Demo-Generator (ES6)
   1:1 Spiegelung von backend/app/logic.py fuer den serverlosen PWA-Betrieb.
   ========================================================================== */
(function (global) {
  "use strict";

  const LAG_OFFSETS = [
    { hours: 0, days: 0, label: "t+0h" },
    { hours: 24, days: 1, label: "t+24h" },
    { hours: 48, days: 2, label: "t+48h" },
    { hours: 72, days: 3, label: "t+72h" },
  ];

  const PHASE_IMPULSES = {
    menstruation:
      "Zyklusphase Menstruation: In den ersten Zyklustagen zeigen sich häufiger höhere Schmerz- und Entzündungsscores. Plane wenn möglich ruhige Phasen und Wärme ein.",
    follicular:
      "Zyklusphase Follikelphase: Erfahrungsgemäß steigen die Energiewerte in diesem Abschnitt häufig wieder an. Gut geeignet für gleichmäßige, moderate Bewegung.",
    ovulation:
      "Zyklusphase Ovulation: Rund um die Zyklusmitte treten teilweise punktuelle Unterbauch-Signale auf. Beobachte dein eigenes Belastungsgefühl aufmerksam.",
    luteal:
      "Zyklusphase Lutealphase: In der zweiten Zyklushälfte nehmen Spannung und Wärmebedürfnis oft zu. Pacing und regelmäßige Pausen können entlastend wirken.",
  };

  const PHASE_LABELS_DE = {
    menstruation: "Menstruation",
    follicular: "Follikelphase",
    ovulation: "Ovulation",
    luteal: "Lutealphase",
  };

  function toIsoDateStr(dateObj) {
    const y = dateObj.getUTCFullYear();
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getLocalIsoDate(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseIsoDateUTC(str) {
    if (!str || typeof str !== "string") return null;
    const part = str.slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(part);
    if (!match) return null;
    const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  function addDaysIso(isoStr, days) {
    const dt = parseIsoDateUTC(isoStr);
    if (!dt) return null;
    dt.setUTCDate(dt.getUTCDate() + days);
    return toIsoDateStr(dt);
  }

  function safeNum(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function mean(arr) {
    if (!arr || !arr.length) return 0;
    return arr.reduce((acc, v) => acc + v, 0) / arr.length;
  }

  function round2(val) {
    return Math.round((val + Number.EPSILON) * 100) / 100;
  }

  function formatSigned(val, decimals = 1) {
    const num = Number(val) || 0;
    const sign = num >= 0 ? "+" : "";
    return `${sign}${num.toFixed(decimals)}`;
  }

  function extractTags(log) {
    const seen = new Set();
    const out = [];
    ["nutrition_tags", "digestion_tags", "food_items", "mood_tags", "tags"].forEach((field) => {
      const list = log && Array.isArray(log[field]) ? log[field] : [];
      list.forEach((raw) => {
        if (typeof raw === "string" && raw.trim()) {
          const norm = raw.trim().toLowerCase();
          if (!seen.has(norm)) {
            seen.add(norm);
            out.push(norm);
          }
        }
      });
    });
    if (log && typeof log.activity_type === "string" && log.activity_type.trim()) {
      const act = log.activity_type.trim().toLowerCase();
      if (!seen.has(act)) {
        seen.add(act);
        out.push(act);
      }
    }
    return out;
  }

  function analyzeLagCorrelations(dailyLogs, minOccurrences = 3) {
    if (!Array.isArray(dailyLogs) || !dailyLogs.length) return [];

    const logsByDate = new Map();
    dailyLogs.forEach((entry) => {
      const dt = parseIsoDateUTC(entry && entry.date);
      if (dt) {
        logsByDate.set(toIsoDateStr(dt), entry);
      }
    });
    if (!logsByDate.size) return [];

    const sortedDates = Array.from(logsByDate.keys()).sort();
    const allLogs = sortedDates.map((d) => logsByDate.get(d));
    const tagsByDate = new Map();
    const uniqueTagsSet = new Set();

    sortedDates.forEach((d) => {
      const tags = extractTags(logsByDate.get(d));
      tagsByDate.set(d, tags);
      tags.forEach((t) => uniqueTagsSet.add(t));
    });

    const uniqueTags = Array.from(uniqueTagsSet).sort();
    const results = [];

    uniqueTags.forEach((tag) => {
      const triggerDates = sortedDates.filter((d) => tagsByDate.get(d).includes(tag));

      LAG_OFFSETS.forEach((offset) => {
        const exposedDates = new Set();
        const exposedLogs = [];

        triggerDates.forEach((trigDate) => {
          const targetDate = addDaysIso(trigDate, offset.days);
          if (targetDate && logsByDate.has(targetDate) && !exposedDates.has(targetDate)) {
            exposedDates.add(targetDate);
            exposedLogs.push(logsByDate.get(targetDate));
          }
        });

        const nCount = exposedLogs.length;
        if (nCount < minOccurrences) return;

        let baselineLogs = sortedDates
          .filter((d) => !exposedDates.has(d))
          .map((d) => logsByDate.get(d));
        if (!baselineLogs.length) {
          baselineLogs = allLogs;
        }

        const avgPain = round2(mean(exposedLogs.map((x) => safeNum(x.pain_score))));
        const avgInfl = round2(mean(exposedLogs.map((x) => safeNum(x.inflammation_score))));
        const avgEnergy = round2(mean(exposedLogs.map((x) => safeNum(x.energy_score))));

        const basePain = round2(mean(baselineLogs.map((x) => safeNum(x.pain_score))));
        const baseInfl = round2(mean(baselineLogs.map((x) => safeNum(x.inflammation_score))));
        const baseEnergy = round2(mean(baselineLogs.map((x) => safeNum(x.energy_score))));

        const painDelta = round2(avgPain - basePain);
        const inflDelta = round2(avgInfl - baseInfl);
        const energyDelta = round2(avgEnergy - baseEnergy);
        const maxAbsDelta = round2(Math.max(Math.abs(painDelta), Math.abs(inflDelta)));

        const expMood = exposedLogs
          .map((x) => x.mood_score)
          .filter((v) => v !== null && v !== undefined && typeof v !== "boolean" && Number.isFinite(Number(v)))
          .map(Number);
        const baseMood = baselineLogs
          .map((x) => x.mood_score)
          .filter((v) => v !== null && v !== undefined && typeof v !== "boolean" && Number.isFinite(Number(v)))
          .map(Number);
        const avgMood = expMood.length ? round2(mean(expMood)) : null;
        const moodDelta = expMood.length && baseMood.length ? round2(avgMood - mean(baseMood)) : null;

        const expSleep = exposedLogs
          .map((x) => x.sleep_score)
          .filter((v) => v !== null && v !== undefined && typeof v !== "boolean" && Number.isFinite(Number(v)))
          .map(Number);
        const baseSleep = baselineLogs
          .map((x) => x.sleep_score)
          .filter((v) => v !== null && v !== undefined && typeof v !== "boolean" && Number.isFinite(Number(v)))
          .map(Number);
        const avgSleep = expSleep.length ? round2(mean(expSleep)) : null;
        const sleepDelta = expSleep.length && baseSleep.length ? round2(avgSleep - mean(baseSleep)) : null;

        const unruhigCount = exposedLogs.filter(
          (x) => String(x.digestion_score || "").trim().toLowerCase() === "unruhig"
        ).length;
        const gutUnruhigRate = nCount > 0 ? round2(unruhigCount / nCount) : 0;

        const neutralHint =
          `Verzögerungs-Detektiv: An Tagen (${offset.label}) nach '${tag}' lag dein ` +
          `Schmerzscore im Schnitt ${formatSigned(painDelta, 1)} Punkte und dein Entzündungsscore ` +
          `${formatSigned(inflDelta, 1)} Punkte im Vergleich zur Baseline (n=${nCount} Einträge). ` +
          "Beobachte dies weiter.";

        results.push({
          tag,
          offset_hours: offset.hours,
          offset_days: offset.days,
          offset_label: offset.label,
          n: nCount,
          avg_pain: avgPain,
          baseline_pain: basePain,
          pain_delta: painDelta,
          avg_inflammation: avgInfl,
          baseline_inflammation: baseInfl,
          inflammation_delta: inflDelta,
          avg_energy: avgEnergy,
          baseline_energy: baseEnergy,
          energy_delta: energyDelta,
          avg_mood: avgMood,
          mood_delta: moodDelta,
          avg_sleep: avgSleep,
          sleep_delta: sleepDelta,
          gut_unruhig_rate: gutUnruhigRate,
          max_abs_delta: maxAbsDelta,
          neutral_hint: neutralHint,
        });
      });
    });

    results.sort((a, b) => {
      if (b.max_abs_delta !== a.max_abs_delta) return b.max_abs_delta - a.max_abs_delta;
      if (b.n !== a.n) return b.n - a.n;
      if (a.tag !== b.tag) return a.tag.localeCompare(b.tag);
      return a.offset_hours - b.offset_hours;
    });

    return results;
  }

  function determineCyclePhase(cycleDay, cycleLength = 28) {
    const normLen = Math.max(15, Math.min(60, Math.round(safeNum(cycleLength, 28) || 28)));
    const day = Math.max(1, Math.round(safeNum(cycleDay, 1) || 1));

    if (day <= 5) return "menstruation";
    const ovuCenter = Math.max(7, normLen - 14);
    if (day >= ovuCenter - 1 && day <= ovuCenter + 1) return "ovulation";
    if (day < ovuCenter - 1) return "follicular";
    return "luteal";
  }

  function calculateCycleStats(dailyLogs, cycleAverageLength = 28) {
    const cycleLength = Math.max(15, Math.min(60, Math.round(safeNum(cycleAverageLength, 28) || 28)));
    const valid = [];

    (Array.isArray(dailyLogs) ? dailyLogs : []).forEach((entry) => {
      const dt = parseIsoDateUTC(entry && entry.date);
      if (dt) {
        valid.push({ iso: toIsoDateStr(dt), log: entry });
      }
    });

    valid.sort((a, b) => a.iso.localeCompare(b.iso));

    if (!valid.length) {
      return {
        cycle_average_length: cycleLength,
        current_cycle_day: null,
        current_phase: null,
        current_phase_label: "Keine Daten",
        latest_date: null,
        per_cycle_day_averages: {},
        phase_averages: {},
        daily_impulse:
          "Noch keine täglichen Einträge vorhanden. Erfasse deinen ersten Tag, um persönliche Zyklusmuster sichtbar zu machen.",
      };
    }

    const latest = valid[valid.length - 1];
    const currentCycleDay = Math.max(1, Math.round(safeNum(latest.log.cycle_day, 1) || 1));
    const currentPhase = determineCyclePhase(currentCycleDay, cycleLength);

    const byDay = {};
    const byPhase = { menstruation: [], follicular: [], ovulation: [], luteal: [] };

    valid.forEach(({ log }) => {
      const dInt = Math.max(1, Math.round(safeNum(log.cycle_day, 1) || 1));
      const ph = determineCyclePhase(dInt, cycleLength);
      if (!byDay[dInt]) byDay[dInt] = [];
      byDay[dInt].push(log);
      if (!byPhase[ph]) byPhase[ph] = [];
      byPhase[ph].push(log);
    });

    const perCycleDayAverages = {};
    Object.keys(byDay)
      .map(Number)
      .sort((a, b) => a - b)
      .forEach((dInt) => {
        const bucket = byDay[dInt];
        perCycleDayAverages[dInt] = {
          cycle_day: dInt,
          phase: determineCyclePhase(dInt, cycleLength),
          count: bucket.length,
          avg_pain: round2(mean(bucket.map((x) => safeNum(x.pain_score)))),
          avg_inflammation: round2(mean(bucket.map((x) => safeNum(x.inflammation_score)))),
          avg_energy: round2(mean(bucket.map((x) => safeNum(x.energy_score)))),
        };
      });

    const phaseAverages = {};
    ["menstruation", "follicular", "ovulation", "luteal"].forEach((ph) => {
      const bucket = byPhase[ph] || [];
      if (bucket.length) {
        const moodVals = bucket
          .map((x) => x.mood_score)
          .filter((v) => v !== null && v !== undefined && typeof v !== "boolean" && Number.isFinite(Number(v)))
          .map(Number);
        const sleepVals = bucket
          .map((x) => x.sleep_score)
          .filter((v) => v !== null && v !== undefined && typeof v !== "boolean" && Number.isFinite(Number(v)))
          .map(Number);
        const unruhigCount = bucket.filter(
          (x) => String(x.digestion_score || "").trim().toLowerCase() === "unruhig"
        ).length;
        phaseAverages[ph] = {
          count: bucket.length,
          avg_pain: round2(mean(bucket.map((x) => safeNum(x.pain_score)))),
          avg_inflammation: round2(mean(bucket.map((x) => safeNum(x.inflammation_score)))),
          avg_energy: round2(mean(bucket.map((x) => safeNum(x.energy_score)))),
          avg_mood: moodVals.length ? round2(mean(moodVals)) : null,
          avg_sleep: sleepVals.length ? round2(mean(sleepVals)) : null,
          gut_unruhig_pct: Math.round((unruhigCount / bucket.length) * 1000) / 10,
        };
      }
    });

    const pStat = phaseAverages[currentPhase];
    const baseImpulse = PHASE_IMPULSES[currentPhase] || "";
    const dailyImpulse = pStat
      ? `${baseImpulse} Bisheriger Schnitt in dieser Phase (n=${pStat.count}): Schmerz ${pStat.avg_pain.toFixed(1)}/10, Entzündung ${pStat.avg_inflammation.toFixed(1)}/10, Energie ${pStat.avg_energy.toFixed(1)}/10.`
      : baseImpulse;

    return {
      cycle_average_length: cycleLength,
      current_cycle_day: currentCycleDay,
      current_phase: currentPhase,
      current_phase_label: PHASE_LABELS_DE[currentPhase] || currentPhase,
      latest_date: latest.iso,
      per_cycle_day_averages: perCycleDayAverages,
      phase_averages: phaseAverages,
      daily_impulse: dailyImpulse,
    };
  }

  function evaluateExperiment(experiment, dailyLogs) {
    if (!experiment || typeof experiment !== "object") return {};
    const startDt = parseIsoDateUTC(experiment.start_date);
    if (!startDt) return Object.assign({}, experiment);

    const datedLogs = [];
    (Array.isArray(dailyLogs) ? dailyLogs : []).forEach((entry) => {
      const dt = parseIsoDateUTC(entry && entry.date);
      if (dt) datedLogs.push({ dt, iso: toIsoDateStr(dt), log: entry });
    });
    datedLogs.sort((a, b) => a.dt - b.dt);

    const latestDt = datedLogs.length
      ? datedLogs[datedLogs.length - 1].dt
      : parseIsoDateUTC(getLocalIsoDate());
    const rawEndDt = parseIsoDateUTC(experiment.end_date);
    let effectiveEndDt = rawEndDt && rawEndDt >= startDt ? rawEndDt : latestDt;
    if (effectiveEndDt < startDt) effectiveEndDt = new Date(startDt.getTime());

    const msPerDay = 86400000;
    const durationDays = Math.max(1, Math.round((effectiveEndDt - startDt) / msPerDay) + 1);

    const baselineEnd = new Date(startDt.getTime() - msPerDay);
    const baselineStart = new Date(startDt.getTime() - durationDays * msPerDay);

    const baselineLogs = datedLogs
      .filter((x) => x.dt >= baselineStart && x.dt <= baselineEnd)
      .map((x) => x.log);
    const expLogs = datedLogs
      .filter((x) => x.dt >= startDt && x.dt <= effectiveEndDt)
      .map((x) => x.log);

    const fbBase = experiment.baseline_metrics || {};
    const fbExp = experiment.experiment_metrics || {};

    const baselineMetrics = baselineLogs.length
      ? {
          avg_pain: round2(mean(baselineLogs.map((x) => safeNum(x.pain_score)))),
          avg_inflammation: round2(mean(baselineLogs.map((x) => safeNum(x.inflammation_score)))),
          avg_energy: round2(mean(baselineLogs.map((x) => safeNum(x.energy_score)))),
        }
      : {
          avg_pain: round2(safeNum(fbBase.avg_pain)),
          avg_inflammation: round2(safeNum(fbBase.avg_inflammation)),
          avg_energy: round2(safeNum(fbBase.avg_energy)),
        };

    const experimentMetrics = expLogs.length
      ? {
          avg_pain: round2(mean(expLogs.map((x) => safeNum(x.pain_score)))),
          avg_inflammation: round2(mean(expLogs.map((x) => safeNum(x.inflammation_score)))),
          avg_energy: round2(mean(expLogs.map((x) => safeNum(x.energy_score)))),
        }
      : {
          avg_pain: round2(safeNum(fbExp.avg_pain)),
          avg_inflammation: round2(safeNum(fbExp.avg_inflammation)),
          avg_energy: round2(safeNum(fbExp.avg_energy)),
        };

    const painDelta = round2(experimentMetrics.avg_pain - baselineMetrics.avg_pain);
    const inflDelta = round2(experimentMetrics.avg_inflammation - baselineMetrics.avg_inflammation);
    const energyDelta = round2(experimentMetrics.avg_energy - baselineMetrics.avg_energy);

    const title = experiment.title || "Experiment";
    const neutralSummary =
      `Experiment '${title}' (${durationDays} Tage): Schmerz ${formatSigned(painDelta, 2)}, ` +
      `Entzündung ${formatSigned(inflDelta, 2)}, Energie ${formatSigned(energyDelta, 2)} ` +
      "gegenüber dem Vergleichszeitraum davor.";

    return Object.assign({}, experiment, {
      duration_days: durationDays,
      baseline_window: {
        start_date: toIsoDateStr(baselineStart),
        end_date: toIsoDateStr(baselineEnd),
        count: baselineLogs.length,
      },
      experiment_window: {
        start_date: toIsoDateStr(startDt),
        end_date: toIsoDateStr(effectiveEndDt),
        count: expLogs.length,
      },
      baseline_metrics: baselineMetrics,
      experiment_metrics: experimentMetrics,
      deltas: {
        pain_delta: painDelta,
        inflammation_delta: inflDelta,
        energy_delta: energyDelta,
      },
      neutral_summary: neutralSummary,
    });
  }

  function getAnnualHeatmapData(dailyLogs, year = null) {
    const items = [];
    (Array.isArray(dailyLogs) ? dailyLogs : []).forEach((entry) => {
      const dt = parseIsoDateUTC(entry && entry.date);
      if (!dt) return;
      if (year !== null && year !== undefined && dt.getUTCFullYear() !== Number(year)) return;

      const pain = safeNum(entry.pain_score);
      const infl = safeNum(entry.inflammation_score);
      const energy = safeNum(entry.energy_score);
      const combined = Math.max(pain, infl);

      let bucket = 0;
      let severity = "none";
      if (combined <= 0) {
        bucket = 0;
        severity = "none";
      } else if (combined <= 3) {
        bucket = 1;
        severity = "mild";
      } else if (combined <= 6) {
        bucket = 2;
        severity = "moderate";
      } else {
        bucket = 3;
        severity = "severe";
      }

      items.push({
        date: toIsoDateStr(dt),
        pain_score: Math.round(pain),
        inflammation_score: Math.round(infl),
        energy_score: Math.round(energy),
        score: Math.round(combined),
        bucket,
        severity,
        cycle_phase: entry.cycle_phase || null,
      });
    });

    items.sort((a, b) => a.date.localeCompare(b.date));
    return items;
  }

  function summarizeMeasureEffectiveness(flareUps) {
    const stats = {};
    (Array.isArray(flareUps) ? flareUps : []).forEach((flare) => {
      if (!flare || typeof flare !== "object") return;
      const ratings = flare.measure_ratings;
      if (!ratings || typeof ratings !== "object") return;
      Object.keys(ratings).forEach((rawName) => {
        const name = String(rawName || "").trim();
        const rating = String(ratings[rawName] || "").trim().toLowerCase();
        if (!name || !["strong", "some", "none"].includes(rating)) return;
        if (!stats[name]) {
          stats[name] = { total: 0, strong: 0, some: 0, none: 0 };
        }
        stats[name].total += 1;
        stats[name][rating] += 1;
      });
    });

    const results = Object.keys(stats).map((measure) => {
      const counts = stats[measure];
      const helpful = counts.strong + counts.some;
      const helpfulRate = counts.total > 0 ? round2(helpful / counts.total) : 0;
      const summaryText =
        `Bei ${counts.strong} von ${counts.total} bewerteten Schüben als deutlich entlastend ` +
        `und bei ${counts.some} als etwas entlastend dokumentiert.`;
      return {
        measure,
        total_rated: counts.total,
        strong_count: counts.strong,
        some_count: counts.some,
        none_count: counts.none,
        helpful_rate: helpfulRate,
        summary_text: summaryText,
      };
    });

    results.sort((a, b) => {
      if (b.strong_count !== a.strong_count) return b.strong_count - a.strong_count;
      if (b.helpful_rate !== a.helpful_rate) return b.helpful_rate - a.helpful_rate;
      if (b.total_rated !== a.total_rated) return b.total_rated - a.total_rated;
      return a.measure.localeCompare(b.measure);
    });
    return results;
  }

  function analyzePacingPatterns(dailyLogs, minOccurrences = 3) {
    const logsByDate = new Map();
    (Array.isArray(dailyLogs) ? dailyLogs : []).forEach((entry) => {
      const dt = parseIsoDateUTC(entry && entry.date);
      if (dt) logsByDate.set(toIsoDateStr(dt), entry);
    });

    const sortedDates = Array.from(logsByDate.keys()).sort();
    const exposedDates = new Set();
    const exposedNextLogs = [];

    sortedDates.forEach((iso) => {
      const log = logsByDate.get(iso);
      const energy = safeNum(log.energy_score, 5);
      const intensity = String(log.activity_intensity || "").trim().toLowerCase();
      if (energy <= 4 && (intensity === "moderat" || intensity === "intensiv")) {
        const nextIso = addDaysIso(iso, 1);
        if (nextIso && logsByDate.has(nextIso) && !exposedDates.has(nextIso)) {
          exposedDates.add(nextIso);
          exposedNextLogs.push(logsByDate.get(nextIso));
        }
      }
    });

    const nCount = exposedNextLogs.length;
    if (nCount < minOccurrences) {
      return {
        has_pattern: false,
        n: nCount,
        min_occurrences: minOccurrences,
        next_day_avg_pain: null,
        baseline_avg_pain: null,
        pain_delta: null,
        next_day_avg_inflammation: null,
        baseline_avg_inflammation: null,
        inflammation_delta: null,
        neutral_hint:
          `Pacing-Spiegel: Bisher ${nCount} dokumentierte Tage mit niedriger Energie (<=4) ` +
          `und höherer Aktivität inklusive Folgetag (Auswertung ab n=${minOccurrences}).`,
      };
    }

    let baselineLogs = sortedDates
      .filter((d) => !exposedDates.has(d))
      .map((d) => logsByDate.get(d));
    if (!baselineLogs.length) {
      baselineLogs = sortedDates.map((d) => logsByDate.get(d));
    }

    const nextPain = round2(mean(exposedNextLogs.map((x) => safeNum(x.pain_score))));
    const basePain = round2(mean(baselineLogs.map((x) => safeNum(x.pain_score))));
    const nextInfl = round2(mean(exposedNextLogs.map((x) => safeNum(x.inflammation_score))));
    const baseInfl = round2(mean(baselineLogs.map((x) => safeNum(x.inflammation_score))));
    const painDelta = round2(nextPain - basePain);
    const inflDelta = round2(nextInfl - baseInfl);

    return {
      has_pattern: true,
      n: nCount,
      min_occurrences: minOccurrences,
      next_day_avg_pain: nextPain,
      baseline_avg_pain: basePain,
      pain_delta: painDelta,
      next_day_avg_inflammation: nextInfl,
      baseline_avg_inflammation: baseInfl,
      inflammation_delta: inflDelta,
      neutral_hint:
        `Pacing-Spiegel (t+24h): Nach Tagen mit niedriger Energie (<=4/10) und moderater/intensiver ` +
        `Aktivität lag am Folgetag dein Schmerzscore im Schnitt ${formatSigned(painDelta, 1)} Punkte und dein ` +
        `Entzündungsscore ${formatSigned(inflDelta, 1)} Punkte im Vergleich zur übrigen Baseline (n=${nCount} Tage).`,
    };
  }

  const ALTERNATIVE_CATALOG = {
    kaffee: {
      keywords: ["kaffee", "coffee", "espresso", "koffein"],
      alternatives: {
        de: ["Lupinenkaffee", "Mild gebrühter Matcha mit Haferdrink", "Zichorien- oder Kräuteraufguss"],
        en: ["Lupin coffee", "Mild matcha with oat drink", "Roasted chicory or herbal infusion"],
        it: ["Caffe di lupini", "Matcha leggero con bevanda d'avena", "Infuso di cicoria o tisana"],
      },
      experiment: {
        de: "7-Tage-Beobachtung: Kaffee nach dem Frühstück testen oder vorübergehend durch Lupinenkaffee ersetzen.",
        en: "7-day observation: Try coffee after breakfast or swap temporarily for lupin coffee.",
        it: "Osservazione 7 giorni: prova il caffe dopo colazione o sostituiscilo con caffe di lupini.",
      },
    },
    gluten: {
      keywords: ["glutenhaltig", "gluten", "weizen", "brot", "wheat", "pasta"],
      alternatives: {
        de: ["Haferflocken (glutenfrei)", "Buchweizen- oder Quinoa-Porridge", "Reis- oder Hirsegerichte"],
        en: ["Gluten-free rolled oats", "Buckwheat or quinoa porridge", "Warm rice or millet bowls"],
        it: ["Fiocchi d'avena senza glutine", "Porridge di grano saraceno o quinoa", "Piatti caldi di riso o miglio"],
      },
      experiment: {
        de: "14-Tage-Selbst-Experiment: Weizen- und Gluten-Pausen im Tagebuch mit deinem Bauchgefühl vergleichen.",
        en: "14-day self-experiment: Compare wheat-free days with your digestive notes.",
        it: "Esperimento 14 giorni: confronta i giorni senza grano con i tuoi appunti digestivi.",
      },
    },
    zucker: {
      keywords: ["zuckerreich", "zucker", "süß", "fertigsnacks", "sugar"],
      alternatives: {
        de: ["Warme Beeren mit Nussmus", "Datteln mit Mandelmus", "Ungesüßter Kräutertee mit Zimt"],
        en: ["Warm berries with nut butter", "Dates with almond butter", "Cinnamon herbal tea"],
        it: ["Frutti di bosco caldi con crema di mandorle", "Datteri con crema di noci", "Tisana alla cannella"],
      },
      experiment: {
        de: "7-Tage-Beobachtung: Nachmittags-Snacks auf komplexe Kohlenhydrate und Protein umstellen.",
        en: "7-day observation: Pair afternoon snacks with protein and slow-release carbs.",
        it: "Osservazione 7 giorni: abbina gli spuntini pomeridiani a proteine e fibre.",
      },
    },
    milch: {
      keywords: ["milch", "laktose", "sahne", "käse", "dairy"],
      alternatives: {
        de: ["Ungerösteter Haferdrink", "Kokos- oder Mandeljoghurt", "Gekochte, milde Suppen ohne Sahne"],
        en: ["Plain oat drink", "Coconut or almond yogurt", "Mild broth-based warm soups"],
        it: ["Bevanda d'avena semplice", "Yogurt di cocco o mandorla", "Zuppe calde leggere con brodo"],
      },
      experiment: {
        de: "7-Tage-Beobachtung: Pflanzliche Alternativen im Morgengetränk testen und Verdauung notieren.",
        en: "7-day observation: Try plant-based milk alternatives and log digestive comfort.",
        it: "Osservazione 7 giorni: prova alternative vegetali e annota la digestione.",
      },
    },
    hiit: {
      keywords: ["hiit", "intensiv", "sprint"],
      alternatives: {
        de: ["Langsames Lagree / Controlled Low-Impact", "Sanftes Yin-Yoga", "Spaziergang mit Zwerchfell-Atmung"],
        en: ["Slow-burn Lagree / low-impact core", "Restorative yoga", "Gentle walk with diaphragmatic breathing"],
        it: ["Lagree lento / low-impact controllato", "Yoga ristorativo", "Passeggiata con respirazione diaframmatica"],
      },
      experiment: {
        de: "Zyklus-Check: Intensives Training eher in Follikel-/Ovulationsphase legen und in der Lutealphase auf Low-Impact wechseln.",
        en: "Cycle check: Schedule higher effort in follicular days and switch to low-impact in the luteal phase.",
        it: "Verifica ciclo: sposta gli sforzi intensi nella fase follicolare e scegli low-impact in fase luteale.",
      },
    },
  };

  function suggestNeutralAlternatives(correlations, ampelItems, lang = "de") {
    const normLang = ["en", "de", "it"].includes(lang) ? lang : "de";
    const suggestions = [];
    const seenGroups = new Set();

    function matchGroup(text) {
      const low = String(text || "").toLowerCase();
      return (
        Object.keys(ALTERNATIVE_CATALOG).find((key) =>
          ALTERNATIVE_CATALOG[key].keywords.some((kw) => low.includes(kw))
        ) || null
      );
    }

    (Array.isArray(correlations) ? correlations : []).forEach((corr) => {
      const tag = String(corr.tag || "").trim();
      if (!tag) return;
      const pDelta = safeNum(corr.pain_delta);
      const iDelta = safeNum(corr.inflammation_delta);
      const gutRate = safeNum(corr.gut_unruhig_rate);
      if (pDelta < 1.0 && iDelta < 1.0 && gutRate < 0.5) return;

      const groupKey = matchGroup(tag);
      if (!groupKey || seenGroups.has(groupKey)) return;
      seenGroups.add(groupKey);
      const meta = ALTERNATIVE_CATALOG[groupKey];
      const nVal = Number(corr.n || 0);
      const offsetLabel = corr.offset_label || "t+24h";

      let obs = "";
      if (normLang === "en") {
        obs = `Observation: After '${tag}' (${offsetLabel}), pain averaged ${formatSigned(pDelta, 1)} and inflammation ${formatSigned(iDelta, 1)} vs. baseline (n=${nVal}).`;
      } else if (normLang === "it") {
        obs = `Osservazione: Dopo '${tag}' (${offsetLabel}), dolore ${formatSigned(pDelta, 1)} e infiammazione ${formatSigned(iDelta, 1)} rispetto alla base (n=${nVal}).`;
      } else {
        obs = `Beobachtung: Nach '${tag}' (${offsetLabel}) lagen Schmerz ${formatSigned(pDelta, 1)} und Entzündung ${formatSigned(iDelta, 1)} gegenüber deiner Baseline (n=${nVal} Einträge).`;
      }

      suggestions.push({
        trigger: tag,
        group: groupKey,
        observation: obs,
        alternatives: meta.alternatives[normLang].slice(),
        experiment_idea: meta.experiment[normLang],
      });
    });

    (Array.isArray(ampelItems) ? ampelItems : []).forEach((item) => {
      if (String(item.status || "").toLowerCase() !== "red") return;
      const name = String(item.name || "").trim();
      if (!name) return;
      const groupKey = matchGroup(name);
      if (!groupKey || seenGroups.has(groupKey)) return;
      seenGroups.add(groupKey);
      const meta = ALTERNATIVE_CATALOG[groupKey];
      let obs = "";
      if (normLang === "en") obs = `Marked on your red traffic light list: '${name}'.`;
      else if (normLang === "it") obs = `Segnalato nella tua lista rossa personale: '${name}'.`;
      else obs = `Auf deiner roten Ampel-Liste notiert: '${name}'.`;

      suggestions.push({
        trigger: name,
        group: groupKey,
        observation: obs,
        alternatives: meta.alternatives[normLang].slice(),
        experiment_idea: meta.experiment[normLang],
      });
    });

    return suggestions;
  }

  function selectContextualKnowledgeCards(
    cards,
    dailyLogs,
    labEntries,
    cycleStats,
    correlations = null,
    limit = 3
  ) {
    const activeCards = (Array.isArray(cards) ? cards : []).filter(
      (c) => c && typeof c === "object" && !c.is_archived
    );
    if (!activeCards.length) return [];

    const currentPhase = String((cycleStats && cycleStats.current_phase) || "").trim().toLowerCase();
    const sortedLogs = (Array.isArray(dailyLogs) ? dailyLogs : [])
      .filter((x) => parseIsoDateUTC(x && x.date) !== null)
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const recent7 = sortedLogs.slice(-7);
    const recent3 = sortedLogs.slice(-3);

    const recentTags = new Set();
    recent7.forEach((log) => {
      extractTags(log).forEach((t) => recentTags.add(t));
      if (String(log.digestion_score || "").trim().toLowerCase() === "unruhig") {
        recentTags.add("unruhig");
      }
    });
    (Array.isArray(correlations) ? correlations : []).slice(0, 5).forEach((corr) => {
      if (safeNum(corr.pain_delta) >= 1.0 || safeNum(corr.inflammation_delta) >= 1.0) {
        recentTags.add(String(corr.tag || "").toLowerCase());
      }
    });

    const recentMetrics = {};
    if (recent3.length) {
      ["pain_score", "inflammation_score", "energy_score", "sleep_score", "mood_score", "digestion_intensity"].forEach(
        (key) => {
          const vals = recent3
            .map((x) => x[key])
            .filter((v) => v !== null && v !== undefined && typeof v !== "boolean" && Number.isFinite(Number(v)))
            .map(Number);
          if (vals.length) recentMetrics[key] = mean(vals);
        }
      );
    }

    const latestLabs = {};
    (Array.isArray(labEntries) ? labEntries : [])
      .filter((l) => l && typeof l === "object" && l.parameter)
      .slice()
      .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")))
      .forEach((lab) => {
        const param = String(lab.parameter || "").trim().toLowerCase();
        const num = Number(lab.value);
        if (Number.isFinite(num)) latestLabs[param] = num;
      });

    const scored = activeCards.map((card) => {
      const triggers = (card.context_triggers && typeof card.context_triggers === "object") ? card.context_triggers : {};
      let score = 0;
      const reasons = [];

      const trigPhases = (triggers.cycle_phases || []).map((p) => String(p).trim().toLowerCase());
      if (currentPhase && trigPhases.includes(currentPhase)) {
        score += 3;
        reasons.push(PHASE_LABELS_DE[currentPhase] || currentPhase);
      }

      (triggers.lab_conditions || []).forEach((cond) => {
        if (!cond || typeof cond !== "object") return;
        const param = String(cond.parameter || "").trim().toLowerCase();
        const op = String(cond.op || "").trim().toLowerCase();
        const threshold = safeNum(cond.value, 0);
        if (Object.prototype.hasOwnProperty.call(latestLabs, param)) {
          const val = latestLabs[param];
          const matched =
            (op === "lt" && val < threshold) ||
            (op === "lte" && val <= threshold) ||
            (op === "gt" && val > threshold) ||
            (op === "gte" && val >= threshold);
          if (matched) {
            score += 3;
            reasons.push(`Lab: ${cond.parameter} (${val})`);
          }
        }
      });

      const trigTags = (triggers.tags || []).map((t) => String(t).trim().toLowerCase());
      const matchedTags = trigTags.filter((t) => recentTags.has(t));
      if (matchedTags.length) {
        score += Math.min(4, 2 * matchedTags.length);
        reasons.push(`Log: ${matchedTags.slice(0, 2).join(", ")}`);
      }

      (triggers.metric_conditions || []).forEach((cond) => {
        if (!cond || typeof cond !== "object") return;
        const metric = String(cond.metric || "").trim();
        const op = String(cond.op || "").trim().toLowerCase();
        const threshold = safeNum(cond.value, 0);
        if (Object.prototype.hasOwnProperty.call(recentMetrics, metric)) {
          const val = recentMetrics[metric];
          const matched =
            (op === "lt" && val < threshold) ||
            (op === "lte" && val <= threshold) ||
            (op === "gt" && val > threshold) ||
            (op === "gte" && val >= threshold);
          if (matched) {
            score += 2;
            reasons.push(`Trend: ${metric.replace("_score", "")}`);
          }
        }
      });

      return Object.assign({}, card, {
        relevance_score: score,
        match_reasons: reasons,
      });
    });

    scored.sort((a, b) => {
      if (b.relevance_score !== a.relevance_score) return b.relevance_score - a.relevance_score;
      return String(a.id || "").localeCompare(String(b.id || ""));
    });
    return scored.slice(0, Math.max(1, Number(limit) || 3));
  }

  function extractRedAmpelKeywords(ampelItems) {
    const redEntries = [];
    (Array.isArray(ampelItems) ? ampelItems : []).forEach((item) => {
      if (!item || String(item.status || "").toLowerCase() !== "red") return;
      const name = String(item.name || "").trim();
      if (!name) return;
      const lowName = name.toLowerCase();
      const tokens = lowName
        .replace(/-/g, " ")
        .split(/\s+/)
        .map((t) => t.replace(/[.,;:()]/g, ""))
        .filter((t) => t.length >= 4);
      const extra = [];
      if (lowName.includes("gluten") || lowName.includes("brot") || lowName.includes("weizen")) {
        extra.push("gluten", "glutenhaltig", "weizen", "dinkel");
      }
      if (lowName.includes("kaffee")) {
        extra.push("kaffee", "coffee", "koffein");
      }
      if (lowName.includes("fertig") || lowName.includes("zucker")) {
        extra.push("zucker", "fertig", "zuckerreich");
      }
      redEntries.push({
        name,
        keywords: Array.from(new Set([lowName, ...tokens, ...extra])),
      });
    });
    return redEntries;
  }

  function filterAndAnnotateRecipes(
    recipes,
    ampelItems,
    currentPhase = null,
    hideRedConflicts = false
  ) {
    const redEntries = extractRedAmpelKeywords(ampelItems);
    const normPhase = String(currentPhase || "").trim().toLowerCase();
    const annotated = [];

    (Array.isArray(recipes) ? recipes : []).forEach((recipe) => {
      if (!recipe || typeof recipe !== "object") return;
      const haystack = [
        String(recipe.title || "").toLowerCase(),
        String(recipe.notes || "").toLowerCase(),
        (recipe.ingredients || []).map((x) => String(x).toLowerCase()).join(" "),
        (recipe.trigger_tags || []).map((x) => String(x).toLowerCase()).join(" "),
      ].join(" ");

      const conflicts = [];
      redEntries.forEach((red) => {
        if (red.keywords.some((kw) => haystack.includes(kw))) {
          conflicts.push(red.name);
        }
      });

      const ampelStatus = conflicts.length ? "red_conflict" : "compatible";
      if (hideRedConflicts && ampelStatus === "red_conflict") return;

      const phases = (recipe.cycle_phases || []).map((p) => String(p).trim().toLowerCase());
      const phaseMatch = !normPhase || phases.includes("all") || phases.includes(normPhase);

      annotated.push(
        Object.assign({}, recipe, {
          ampel_status: ampelStatus,
          conflicting_ampel_items: conflicts,
          phase_match: phaseMatch,
        })
      );
    });

    annotated.sort((a, b) => {
      const ca = a.ampel_status === "compatible" ? 0 : 1;
      const cb = b.ampel_status === "compatible" ? 0 : 1;
      if (ca !== cb) return ca - cb;
      const pa = a.phase_match ? 0 : 1;
      const pb = b.phase_match ? 0 : 1;
      if (pa !== pb) return pa - pb;
      const protA = safeNum(a.protein_g, 0);
      const protB = safeNum(b.protein_g, 0);
      if (protB !== protA) return protB - protA;
      return String(a.title || "").localeCompare(String(b.title || ""));
    });

    return annotated;
  }

  function recommendPhaseTraining(sessions, cycleStats, latestLog = null, pacingSummary = null) {
    const currentPhase = String((cycleStats && cycleStats.current_phase) || "follicular").trim().toLowerCase();
    const pain = safeNum(latestLog && latestLog.pain_score, 0);
    const infl = safeNum(latestLog && latestLog.inflammation_score, 0);
    const energy = latestLog ? safeNum(latestLog.energy_score, 6) : 6;

    const safetyDowngrade = pain >= 7 || infl >= 7 || energy <= 4;
    const targetPhase = safetyDowngrade ? "flare_restorative" : currentPhase;

    const allSessions = (Array.isArray(sessions) ? sessions : [])
      .filter((s) => s && typeof s === "object")
      .map((s) => Object.assign({}, s));

    let primary = allSessions.filter((s) => String(s.phase || "").trim().toLowerCase() === targetPhase);
    if (!primary.length && safetyDowngrade) {
      primary = allSessions.filter((s) => String(s.intensity || "").trim().toLowerCase() === "restorative");
    }
    if (!primary.length) {
      primary = allSessions.slice(0, 2);
    }

    let reason = "";
    if (safetyDowngrade) {
      reason =
        "Sanfter Pacing-Modus aktiv: Auf Basis deiner aktuellen Schmerz-, Entzündungs- oder Energiewerte stehen heute ruhige, entlastende Restorative-Einheiten im Vordergrund.";
    } else if (pacingSummary && pacingSummary.has_pattern && safeNum(pacingSummary.pain_delta) >= 1.5) {
      reason =
        `Angepasst an ${PHASE_LABELS_DE[currentPhase] || currentPhase}: Dein Pacing-Spiegel zeigt sensiblere Folgetage nach hoher Belastung. Fokus auf kontrolliertes Low-Impact.`;
    } else {
      reason =
        `Passend zur aktuellen Phase (${PHASE_LABELS_DE[currentPhase] || currentPhase}): Gelenkschonende Low-Impact- und Lagree-inspirierte Bewegung im eigenen Tempo.`;
    }

    return {
      current_phase: currentPhase,
      target_phase: targetPhase,
      safety_downgrade: safetyDowngrade,
      reason,
      recommended_sessions: primary,
      all_sessions: allSessions,
    };
  }

  function generateClientDemoData(referenceDateStr = null) {
    const refDt = parseIsoDateUTC(referenceDateStr) || new Date();
    const todayUtc = new Date(Date.UTC(refDt.getUTCFullYear(), refDt.getUTCMonth(), refDt.getUTCDate()));
    const startDt = new Date(todayUtc.getTime() - 89 * 86400000);

    // Deterministischer LCG Zufallsgenerator (Seed 42 fuer Basiswerte, Seed 43 fuer Zusatzfelder)
    let seed = 42;
    function nextRand() {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    }
    let seedExtra = 43;
    function nextRandExtra() {
      seedExtra = (seedExtra * 1664525 + 1013904223) % 4294967296;
      return seedExtra / 4294967296;
    }
    function randUniform(min, max) {
      return min + nextRand() * (max - min);
    }
    function randUniformExtra(min, max) {
      return min + nextRandExtra() * (max - min);
    }
    function clampInt(val, low = 0, high = 10) {
      return Math.max(low, Math.min(high, Math.round(val)));
    }

    const nutritionPool = [
      "antientzündlich",
      "warmes Frühstück",
      "hafer",
      "beeren",
      "gemüsesuppe",
      "fencheltee",
    ];
    const activityPool = [
      ["Spaziergang", "mild"],
      ["Yoga", "mild"],
      ["Dehnen", "mild"],
      ["Pilates", "moderat"],
      ["Ruhetag", "none"],
    ];
    const wellbeingNotes = {
      menstruation: "Ruhiger Tag mit Wärmflasche und viel Ruhe.",
      follicular: "Leichteres Körpergefühl und spürbar mehr Fokus.",
      ovulation: "Mittleres Energielevel, leichtes Ziehen im Unterbauch.",
      luteal: "Höheres Wärmebedürfnis, bewusstes Pacing eingeplant.",
    };

    const glutenTriggerDays = new Set();
    const stressTriggerDays = new Set();
    for (let i = 0; i < 85; i++) {
      if (i % 8 === 2) glutenTriggerDays.add(i);
      if (i % 9 === 4) stressTriggerDays.add(i);
    }

    const dailyLogs = [];
    for (let idx = 0; idx < 90; idx++) {
      const curDt = new Date(startDt.getTime() + idx * 86400000);
      const dateIso = toIsoDateStr(curDt);
      const cycleDay = (idx % 28) + 1;
      const cyclePhase = determineCyclePhase(cycleDay, 28);

      let basePain = 3;
      let baseInfl = 3;
      let baseEnergy = 6;

      if (cyclePhase === "menstruation") {
        basePain = 5.5 + randUniform(-0.6, 0.9);
        baseInfl = 5.0 + randUniform(-0.5, 0.8);
        baseEnergy = 4.0 + randUniform(-0.6, 0.8);
      } else if (cyclePhase === "follicular") {
        basePain = 2.0 + randUniform(-0.5, 0.7);
        baseInfl = 2.2 + randUniform(-0.4, 0.7);
        baseEnergy = 7.4 + randUniform(-0.6, 0.7);
      } else if (cyclePhase === "ovulation") {
        basePain = 3.2 + randUniform(-0.4, 0.7);
        baseInfl = 3.3 + randUniform(-0.4, 0.7);
        baseEnergy = 7.0 + randUniform(-0.5, 0.6);
      } else {
        const prog = (cycleDay - 16) / 12.0;
        basePain = 3.1 + prog * 1.6 + randUniform(-0.4, 0.6);
        baseInfl = 3.3 + prog * 1.5 + randUniform(-0.4, 0.6);
        baseEnergy = 5.6 - prog * 1.1 + randUniform(-0.5, 0.5);
      }

      const nutritionTags = [
        nutritionPool[idx % nutritionPool.length],
        nutritionPool[(idx + 2) % nutritionPool.length],
      ];
      let digestionTags = ["regelmäßig"];
      let digestionScore = "normal";
      let nutritionNote = "Bekömmliche, warme Mahlzeiten über den Tag verteilt.";

      if (glutenTriggerDays.has(idx)) {
        nutritionTags.push("glutenhaltig");
        nutritionNote = "Unterwegs Weizenbrötchen gegessen.";
      }
      if (stressTriggerDays.has(idx)) {
        nutritionTags.push("stress");
        digestionTags.push("stress");
      }

      if (idx >= 45 && idx <= 65) {
        if (!nutritionTags.includes("omega3")) nutritionTags.push("omega3");
        if (!nutritionTags.includes("antientzündlich")) nutritionTags.push("antientzündlich");
        basePain -= 1.4;
        baseInfl -= 1.5;
        baseEnergy += 1.3;
      }

      const inActiveWindow = idx >= 76;
      const magnesiumTaken = inActiveWindow || idx % 3 === 0;
      if (inActiveWindow) {
        basePain -= 0.7;
        baseInfl -= 0.6;
        baseEnergy += 0.6;
      }

      let bloatingLevel = clampInt(baseInfl * 0.8 + randUniform(-0.5, 0.8), 0, 10);
      if (glutenTriggerDays.has(idx - 1)) {
        basePain += 3.2;
        bloatingLevel = 8;
        digestionScore = "unruhig";
        digestionTags = ["blähbauch", "träge"];
      }
      if (stressTriggerDays.has(idx - 2)) {
        baseInfl += 3.3;
        digestionTags.push("verspannt");
      }

      let [activityType, activityIntensity] = activityPool[(idx + cycleDay) % activityPool.length];
      if (cyclePhase === "menstruation" && activityIntensity === "moderat") {
        activityType = "Ruhetag";
        activityIntensity = "none";
      }

      const painScore = clampInt(basePain, 0, 10);
      const inflScore = clampInt(baseInfl, 0, 10);
      const energyScore = clampInt(baseEnergy, 1, 10);

      const moodScore = clampInt(
        energyScore * 0.75 + (10 - painScore) * 0.25 + randUniformExtra(-0.8, 0.8),
        1,
        10
      );
      const sleepScore = clampInt(7.2 - painScore * 0.22 + randUniformExtra(-0.9, 0.9), 1, 10);
      const sleepHours = Math.round(
        Math.max(4.5, Math.min(9.5, 5.2 + sleepScore * 0.35 + randUniformExtra(-0.3, 0.3))) * 10
      ) / 10;

      const moodTags = [];
      if (moodScore >= 7) moodTags.push("ausgeglichen");
      else if (moodScore >= 5) moodTags.push("ruhig");
      else moodTags.push("angespannt");
      if (cyclePhase === "menstruation" && moodScore <= 5) moodTags.push("ruhesuchend");

      const foodItems = ["warmes frühstück"];
      let foodReaction = "";
      if (idx % 12 === 5) {
        foodItems.push("kaffee");
        nutritionTags.push("kaffee");
        digestionScore = "unruhig";
        if (!digestionTags.includes("blähbauch")) digestionTags.push("blähbauch");
        foodReaction = "Nach Kaffee am Morgen leichtes Völlegefühl und Blähungen bemerkt.";
      }

      let digestionIntensity = bloatingLevel;
      if (digestionScore === "unruhig" && digestionIntensity < 6) digestionIntensity = 6;

      dailyLogs.push({
        id: `log_${dateIso}`,
        date: dateIso,
        cycle_day: cycleDay,
        cycle_phase: cyclePhase,
        pain_score: painScore,
        inflammation_score: inflScore,
        energy_score: energyScore,
        mood_score: moodScore,
        mood_tags: moodTags,
        sleep_score: sleepScore,
        sleep_hours: sleepHours,
        digestion_intensity: digestionIntensity,
        food_items: foodItems,
        food_reaction: foodReaction,
        nutrition_tags: Array.from(new Set(nutritionTags)),
        nutrition_note: nutritionNote,
        activity_type: activityType,
        activity_intensity: activityIntensity,
        digestion_score: digestionScore,
        digestion_tags: Array.from(new Set(digestionTags)),
        wellbeing_note: wellbeingNotes[cyclePhase],
        general_note: `Zyklustag ${cycleDay}: Schmerz ${painScore}/10, Entzündung ${inflScore}/10.`,
        custom_values: {
          cf_bloating_level: bloatingLevel,
          cf_magnesium: magnesiumTaken,
        },
      });
    }

    function dateAtIndex(i) {
      return dailyLogs[Math.max(0, Math.min(dailyLogs.length - 1, i))].date;
    }

    const flareUps = [
      {
        id: `flare_${dateAtIndex(15)}_01`,
        start_timestamp: `${dateAtIndex(15)}T07:45:00Z`,
        end_timestamp: `${dateAtIndex(15)}T13:15:00Z`,
        initial_pain_score: 8,
        peak_pain_score: 9,
        body_locations: ["Unterleib zentriert", "Rücken lendenübergreifend"],
        applied_measures: ["Wärmflasche", "Kamillentee", "Flachlegen"],
        measure_ratings: {
          "Wärmflasche": "strong",
          "Kamillentee": "some",
          "Flachlegen": "strong",
        },
        notes: "Starker Schub am Morgen während der späten Lutealphase.",
      },
      {
        id: `flare_${dateAtIndex(41)}_02`,
        start_timestamp: `${dateAtIndex(41)}T14:20:00Z`,
        end_timestamp: `${dateAtIndex(41)}T19:00:00Z`,
        initial_pain_score: 7,
        peak_pain_score: 8,
        body_locations: ["Unterleib rechts", "Beckenboden"],
        applied_measures: ["Wärmepflaster", "Atemübung", "Kurzer Spaziergang danach"],
        measure_ratings: {
          "Wärmepflaster": "strong",
          "Atemübung": "some",
          "Kurzer Spaziergang danach": "none",
        },
        notes: "Deutliches Ziehen am Nachmittag, mit Wärme gut begleitet.",
      },
      {
        id: `flare_${dateAtIndex(78)}_03`,
        start_timestamp: `${dateAtIndex(78)}T09:10:00Z`,
        end_timestamp: `${dateAtIndex(78)}T15:30:00Z`,
        initial_pain_score: 7,
        peak_pain_score: 9,
        body_locations: ["Unterleib komplett", "Unterer Rücken", "Oberschenkel"],
        applied_measures: ["Wärmflasche", "Fencheltee", "Beine hochlagern"],
        measure_ratings: {
          "Wärmflasche": "strong",
          "Fencheltee": "some",
          "Beine hochlagern": "strong",
        },
        notes: "Stärkeres Druckgefühl am ersten Zyklustag.",
      },
    ];

    const rawExperiments = [
      {
        id: "exp_omega3_01",
        title: "3 Wochen Omega-3 (Algenöl)",
        target_hypothesis: "Beobachtung der Schmerz- und Entzündungswerte während 21 Tagen Omega-3-Betonung",
        start_date: dateAtIndex(45),
        end_date: dateAtIndex(65),
        status: "completed",
      },
      {
        id: "exp_waerme_02",
        title: "Abendliche Wärme- und Magnesium-Routine",
        target_hypothesis: "Beobachtung von Abendspannung und Energieverlauf über 14 Tage",
        start_date: dateAtIndex(76),
        end_date: null,
        status: "active",
      },
    ];

    const selfExperiments = rawExperiments.map((exp) => evaluateExperiment(exp, dailyLogs));

    return {
      version: "1.0.0",
      revision: 1,
      last_updated: new Date().toISOString(),
      settings: {
        pin_hash: null,
        pin_enabled: false,
        cycle_average_length: 28,
        theme_mode: "light",
        language: "en",
        custom_fields: [
          {
            id: "cf_bloating_level",
            label: "Blähbauch-Intensität",
            type: "scale_10",
            enabled: true,
          },
          {
            id: "cf_magnesium",
            label: "Magnesium genommen",
            type: "boolean",
            enabled: true,
          },
        ],
        study_radar: {
          topic_clusters: [
            "endometriosis",
            "inflammation",
            "peritoneal_abdominal",
            "diagnostic_gap",
          ],
          custom_queries: [],
        },
      },
      daily_logs: dailyLogs,
      flare_ups: flareUps,
      self_experiments: selfExperiments,
      ampel_items: [
        {
          id: "amp_1",
          category: "nutrition",
          name: "Glutenhaltiges Brot",
          status: "red",
          notes: "In eigenen Notizen häufig 24h danach mit Blähbauch und erhöhtem Schmerzscore dokumentiert.",
        },
        {
          id: "amp_2",
          category: "nutrition",
          name: "Gekochtes Gemüse & Kurkuma-Suppe",
          status: "green",
          notes: "Im Alltag durchgehend gut verträglich dokumentiert.",
        },
        {
          id: "amp_3",
          category: "activity",
          name: "Intensives HIIT-Training",
          status: "yellow",
          notes: "In der Follikelphase gut verträglich, in der späten Lutealphase oft anstrengender.",
        },
        {
          id: "amp_4",
          category: "activity",
          name: "Sanftes Yin-Yoga & Spaziergang",
          status: "green",
          notes: "Über alle Zyklusphasen hinweg angenehm und ausgleichend.",
        },
        {
          id: "amp_5",
          category: "nutrition",
          name: "Stark verarbeitete Fertigsnacks",
          status: "red",
          notes: "Häufig mit unruhiger Verdauung am Folgetag vermerkt.",
        },
      ],
      lab_entries: [
        {
          id: "lab_1",
          date: dateAtIndex(12),
          parameter: "CRP",
          value: 6.8,
          unit: "mg/l",
          reference_range: "< 5.0",
          notes: "Leicht über Referenzbereich während einer akuten Phase.",
        },
        {
          id: "lab_2",
          date: dateAtIndex(72),
          parameter: "CRP",
          value: 2.4,
          unit: "mg/l",
          reference_range: "< 5.0",
          notes: "Im Referenzbereich.",
        },
        {
          id: "lab_3",
          date: dateAtIndex(12),
          parameter: "Ferritin",
          value: 18.0,
          unit: "µg/l",
          reference_range: "30 - 200",
          notes: "Erniedrigt dokumentiert, beim nächsten Termin ansprechen.",
        },
        {
          id: "lab_4",
          date: dateAtIndex(72),
          parameter: "Ferritin",
          value: 29.0,
          unit: "µg/l",
          reference_range: "30 - 200",
          notes: "Anstieg gegenüber Vorwert sichtbar.",
        },
        {
          id: "lab_5",
          date: dateAtIndex(12),
          parameter: "Vitamin D",
          value: 22.0,
          unit: "ng/ml",
          reference_range: "30 - 60",
          notes: "Niedriger Ausgangswert im Spätherbst.",
        },
        {
          id: "lab_6",
          date: dateAtIndex(72),
          parameter: "Vitamin D",
          value: 36.0,
          unit: "ng/ml",
          reference_range: "30 - 60",
          notes: "Innerhalb des Referenzbereichs.",
        },
      ],
      medical_notes: [
        {
          id: "doc_1",
          date: dateAtIndex(20),
          doctor_type: "Gynäkologie",
          summary:
            "Ultraschallkontrolle unauffällig. Hinweis erhalten, zyklische Beschwerdespitzen strukturiert zu dokumentieren und Beckenbodentherapie zu prüfen.",
          file_ref: null,
        },
        {
          id: "doc_2",
          date: dateAtIndex(68),
          doctor_type: "Endometriose-Sprechstunde",
          summary:
            "Ausführliches Anamnesegespräch anhand des eigenen Symptomverlaufs. Verlaufskontrolle in 3 Monaten vereinbart.",
          file_ref: null,
        },
      ],
      doctor_questions: [
        {
          id: "q_1",
          created_date: dateAtIndex(75),
          question: "Ist ein Rezept für spezialisierte Beckenboden-Physiotherapie sinnvoll?",
          is_resolved: false,
        },
        {
          id: "q_2",
          created_date: dateAtIndex(80),
          question: "Wann sollte der Ferritin-Wert zur Verlaufskontrolle erneut bestimmt werden?",
          is_resolved: false,
        },
        {
          id: "q_3",
          created_date: dateAtIndex(84),
          question:
            "Welche diagnostischen Schritte sind bei wiederkehrenden Schüben trotz unauffälligem Ultraschall üblich?",
          is_resolved: false,
        },
      ],
      studies: [
        {
          id: "pub_3459102",
          pmid: "3459102",
          pub_date: "2023-08-15",
          title: "Anti-inflammatory dietary interventions in endometriosis management",
          summary_de:
            "Beobachtungsstudie zu Omega-3-Fettsäuren und Polyphenolen im Zusammenhang mit dokumentierten Schmerz- und Entzündungswerten bei Endometriose.",
          url: "https://pubmed.ncbi.nlm.nih.gov/3459102/",
          is_bookmarked: true,
          matched_keywords: ["endometriosis", "chronic inflammation endometriosis"],
          topic_cluster: "inflammation",
        },
        {
          id: "pub_36874219",
          pmid: "36874219",
          pub_date: "2024-02-10",
          title: "Peritoneal immune environment and visceral pain mechanisms in chronic pelvic pain",
          summary_de:
            "Übersichtsarbeit über peritoneale Entzündungsprozesse, Bauchfellreizungen und viszerale Schmerzweiterleitung im kleinen Becken.",
          url: "https://pubmed.ncbi.nlm.nih.gov/36874219/",
          is_bookmarked: true,
          matched_keywords: ["peritoneal inflammation abdominal pain", "visceral hypersensitivity"],
          topic_cluster: "peritoneal_abdominal",
        },
        {
          id: "pub_35124890",
          pmid: "35124890",
          pub_date: "2023-11-03",
          title: "Diagnostic delay and negative routine imaging in superficial and deep pelvic pain",
          summary_de:
            "Analyse zur Diagnostik-Lücke bei chronischem Beckenschmerz trotz unauffälliger Standardbildgebung und zur Rolle strukturierter Symptomtagebücher.",
          url: "https://pubmed.ncbi.nlm.nih.gov/35124890/",
          is_bookmarked: false,
          matched_keywords: ["diagnostic delay endometriosis", "negative imaging endometriosis"],
          topic_cluster: "diagnostic_gap",
        },
        {
          id: "pub_37219045",
          pmid: "37219045",
          pub_date: "2024-05-19",
          title: "Gut microbiome patterns, mast cell activity, and abdominal bloating",
          summary_de:
            "Explorative Untersuchung zu Zusammenhängen zwischen Darmmikrobiom, Mastzell-Aktivierung und zyklusabhängigem Blähbauch.",
          url: "https://pubmed.ncbi.nlm.nih.gov/37219045/",
          is_bookmarked: false,
          matched_keywords: ["mast cell gut microbiome", "chronic inflammation endometriosis"],
          topic_cluster: "inflammation",
        },
        {
          id: "pub_33981452",
          pmid: "33981452",
          pub_date: "2023-06-28",
          title: "Cycle-adapted movement and autonomic stress regulation in pelvic pain",
          summary_de:
            "Vergleichsbeobachtung zu moderater Bewegung, Entspannungsroutinen und zyklusabhängigem Belastungsempfinden.",
          url: "https://pubmed.ncbi.nlm.nih.gov/33981452/",
          is_bookmarked: true,
          matched_keywords: ["endometriosis", "pelvic pain luteal phase"],
          topic_cluster: "endometriosis",
        },
      ],
      appointment_profiles: [
        {
          id: "app_prof_1",
          service_name: "Osteopathie / Lymphdrainage",
          zip_code: "10115",
          radius_km: 15,
          booking_url: "https://beispiel-praxis.de/termin",
          active: true,
        },
        {
          id: "app_prof_2",
          service_name: "Spezialsprechstunde Endometriose & Beckenboden",
          zip_code: "10115",
          radius_km: 25,
          booking_url: "https://beispiel-zentrum.de/sprechstunde",
          active: true,
        },
      ],
      flare_recipes: [
        {
          id: "rec_1",
          title: "Warmes Hafer-Kurkuma-Porridge",
          prep_minutes: 5,
          protein_g: 18,
          cycle_phase_hint: "Menstruation & Schubtage",
          cycle_phases: ["menstruation", "luteal"],
          ingredients: ["glutenfreie Haferflocken", "Haferdrink", "Hanfsamen", "Kurkuma", "Zimt"],
          trigger_tags: ["hafer", "kurkuma"],
          gut_friendly: true,
          notes: "Zarte Haferflocken mit warmem Haferdrink, 2 EL Hanfsamen, Prise Kurkuma und Zimt.",
          i18n: {
            en: {
              title: "Warm Oat Turmeric Porridge",
              cycle_phase_hint: "Menstruation & flare days",
              notes: "Rolled gluten-free oats simmered with oat drink, 2 tbsp hemp seeds, turmeric and cinnamon.",
            },
            it: {
              title: "Porridge caldo d'avena e curcuma",
              cycle_phase_hint: "Mestruazioni e giorni sensibili",
              notes: "Fiocchi d'avena senza glutine con bevanda d'avena, semi di canapa, curcuma e cannella.",
            },
          },
        },
        {
          id: "rec_2",
          title: "Milde Fenchel-Gemüsesuppe mit roten Linsen",
          prep_minutes: 10,
          protein_g: 19,
          cycle_phase_hint: "Lutealphase",
          cycle_phases: ["luteal", "menstruation"],
          ingredients: ["Fenchel", "Karotten", "rote Linsen", "Olivenöl"],
          trigger_tags: ["fenchel", "linsen"],
          gut_friendly: true,
          notes: "Pürierte Fenchel-Karotten-Suppe mit feinen roten Linsen und Olivenöl, leicht verdaulich.",
          i18n: {
            en: {
              title: "Mild Fennel & Red Lentil Soup",
              cycle_phase_hint: "Luteal phase",
              notes: "Blended fennel and carrot soup with soft red lentils and olive oil, gentle on digestion.",
            },
            it: {
              title: "Vellutata delicata di finocchi e lenticchie rosse",
              cycle_phase_hint: "Fase luteale",
              notes: "Crema di finocchi e carote con lenticchie rosse e olio d'oliva, leggera per l'intestino.",
            },
          },
        },
        {
          id: "rec_3",
          title: "Basmatireis mit gedünsteter Zucchini & Tofu",
          prep_minutes: 10,
          protein_g: 24,
          cycle_phase_hint: "Alle Phasen",
          cycle_phases: ["all"],
          ingredients: ["Basmatireis", "Zucchini", "Naturtofu", "Sesamöl"],
          trigger_tags: ["reis", "tofu"],
          gut_friendly: true,
          notes: "Wenig gewürzt, warm serviert für entscheidungsfreie Tage mit solider Proteinbasis.",
          i18n: {
            en: {
              title: "Basmati Rice with Steamed Zucchini & Tofu",
              cycle_phase_hint: "All phases",
              notes: "Lightly seasoned, served warm for low-decision days with a gentle protein base.",
            },
            it: {
              title: "Riso basmati con zucchine al vapore e tofu",
              cycle_phase_hint: "Tutte le fasi",
              notes: "Poco condito, servito caldo per giorni semplici con un buon apporto proteico.",
            },
          },
        },
        {
          id: "rec_4",
          title: "Quinoa-Bowl mit Ofenlachs oder Tempeh",
          prep_minutes: 15,
          protein_g: 32,
          cycle_phase_hint: "Follikelphase & Ovulation",
          cycle_phases: ["follicular", "ovulation"],
          ingredients: ["Quinoa", "Lachs oder Tempeh", "gedünsteter Brokkoli", "Tahini"],
          trigger_tags: ["quinoa", "omega3"],
          gut_friendly: true,
          notes: "Proteinreiche Erholungs-Bowl für Kraftaufbau nach Low-Impact-Training.",
          i18n: {
            en: {
              title: "Quinoa Bowl with Baked Salmon or Tempeh",
              cycle_phase_hint: "Follicular & Ovulation",
              notes: "High-protein recovery bowl supporting muscle maintenance after low-impact sessions.",
            },
            it: {
              title: "Bowl di quinoa con salmone al forno o tempeh",
              cycle_phase_hint: "Fase follicolare e ovulazione",
              notes: "Bowl ricca di proteine per il recupero muscolare dopo allenamento low-impact.",
            },
          },
        },
        {
          id: "rec_5",
          title: "Buchweizen-Beeren-Protein-Bowl",
          prep_minutes: 7,
          protein_g: 26,
          cycle_phase_hint: "Follikelphase",
          cycle_phases: ["follicular", "ovulation"],
          ingredients: ["Buchweizenflocken", "Kürbiskernprotein", "Heidelbeeren", "Mandelmus"],
          trigger_tags: ["buchweizen", "beeren"],
          gut_friendly: true,
          notes: "Sattmachendes Frühstück mit pflanzlichem Protein, ohne Weizen.",
          i18n: {
            en: {
              title: "Buckwheat Berry Protein Bowl",
              cycle_phase_hint: "Follicular phase",
              notes: "Satiating morning bowl with pumpkin seed protein, blueberries and almond butter.",
            },
            it: {
              title: "Bowl proteica di grano saraceno e mirtilli",
              cycle_phase_hint: "Fase follicolare",
              notes: "Colazione saziante con proteine di semi di zucca, mirtilli e crema di mandorle.",
            },
          },
        },
        {
          id: "rec_6",
          title: "Vollkorn-Weizenpasta mit Erbsen & Ricotta",
          prep_minutes: 12,
          protein_g: 27,
          cycle_phase_hint: "Follikelphase",
          cycle_phases: ["follicular"],
          ingredients: ["Vollkorn-Weizenpasta", "Erbsen", "Ricotta", "Zitrone"],
          trigger_tags: ["gluten", "weizen"],
          gut_friendly: false,
          notes: "Schnelles Protein-Gericht; prüft automatisch deine persönliche Ampel auf Gluten/Weizen.",
          i18n: {
            en: {
              title: "Whole Wheat Pasta with Peas & Ricotta",
              cycle_phase_hint: "Follicular phase",
              notes: "Quick high-protein dish; automatically checked against your red traffic light list.",
            },
            it: {
              title: "Pasta integrale di grano con piselli e ricotta",
              cycle_phase_hint: "Fase follicolare",
              notes: "Piatto proteico veloce; confrontato automaticamente con la tua lista rossa.",
            },
          },
        },
      ],
      knowledge_cards: [
        {
          id: "kc_ferritin_inflammation",
          category: "labs",
          title: "Ferritin bei Entzündungen gemeinsam mit CRP betrachten",
          summary: "Ferritin zeigt die Eisenspeicher an, verhält sich aber gleichzeitig als Akute-Phase-Protein. Bei Entzündungen im Körper können Ferritin-Werte höher erscheinen, als es die tatsächlichen Eisenspeicher sind. Ein scheinbar normaler Wert kann dann einen niedrigen Eisenstatus überdecken.",
          doctor_question_prompt: "Kann man meinen Ferritinwert zusammen mit einem Entzündungswert (z. B. CRP) ansehen?",
          source_label: "WHO Guideline: Use of ferritin concentrations to assess iron status (2020, ISBN 978-92-4-000012-4)",
          source_url: "https://www.who.int/publications/i/item/9789240000124",
          version: "1.0",
          last_reviewed_at: "2026-11-29",
          context_triggers: {
            cycle_phases: ["menstruation"],
            tags: ["müde", "erschöpfung"],
            lab_conditions: [
              { parameter: "Ferritin", op: "lt", value: 70 },
              { parameter: "CRP", op: "gt", value: 3 },
            ],
            metric_conditions: [{ metric: "energy_score", op: "lte", value: 5 }],
          },
          is_archived: false,
          i18n: {
            en: {
              title: "Reading ferritin alongside inflammation markers like CRP",
              summary: "Ferritin reflects iron stores, yet it also rises as an acute-phase protein during inflammation. Because of this overlap, a ferritin value within the standard range can sometimes mask low iron stores when inflammation is active.",
              doctor_question_prompt: "Can we interpret my ferritin level together with an inflammation marker such as CRP?",
            },
            it: {
              title: "Leggere la ferritina insieme a un valore infiammatorio (CRP)",
              summary: "La ferritina indica le riserve di ferro, ma aumenta anche come proteina di fase acuta durante un'infiammazione. Un valore nella norma puo quindi talvolta mascherare una carenza di ferro.",
              doctor_question_prompt: "Possiamo valutare il mio valore di ferritina insieme a un marcatore di infiammazione come la PCR?",
            },
          },
        },
        {
          id: "kc_gut_fodmap_endo_belly",
          category: "gut",
          title: "Warum Bauchbeschwerden und Blähungen zyklisch schwanken können",
          summary: "Darm und kleines Becken teilen sich übergeordnete Nervenbahnen. Bei anhaltender Reizung kann sich eine erhöhte viszerale Sensibilität zeigen, sodass normale Gasbildung stärker wahrgenommen wird. Studien beschreiben positive Alltagserfahrungen bei vorübergehender FODMAP-Beobachtung.",
          doctor_question_prompt: "Könnte ein zeitlich begrenztes Ernährungsprotokoll (z. B. angepasste FODMAP-Beobachtung) für meine Verdauung sinnvoll sein?",
          source_label: "Moore JS et al., Aust N Z J Obstet Gynaecol 2017 (PubMed PMID: 28303579)",
          source_url: "https://pubmed.ncbi.nlm.nih.gov/28303579/",
          version: "1.0",
          last_reviewed_at: "2026-11-29",
          context_triggers: {
            cycle_phases: ["luteal", "menstruation"],
            tags: ["blähbauch", "unruhig", "glutenhaltig", "kaffee"],
            lab_conditions: [],
            metric_conditions: [{ metric: "digestion_intensity", op: "gte", value: 5 }],
          },
          is_archived: false,
          i18n: {
            en: {
              title: "Why bloating and gut sensitivity can shift across your cycle",
              summary: "The gut and pelvic organs share overlapping nerve pathways. When local sensitivity is heightened, everyday gas or motility changes may feel much stronger. Clinical research reports improved bowel comfort for many participants trialing a structured low-FODMAP approach.",
              doctor_question_prompt: "Would a structured, time-limited low-FODMAP observation or gut-focused nutrition consult make sense for my symptoms?",
            },
            it: {
              title: "Perche gonfiore e sensibilita intestinale possono variare nel ciclo",
              summary: "Intestino e pelvi condividono vie nervose comuni. Studi clinici riportano un miglioramento del comfort digestivo con un'osservazione strutturata low-FODMAP.",
              doctor_question_prompt: "Potrebbe essere utile un diario alimentare mirato o un breve percorso low-FODMAP seguito da uno specialista?",
            },
          },
        },
        {
          id: "kc_coffee_gut_motility",
          category: "nutrition",
          title: "Kaffee und Darmbewegung: Warum die Reaktion sehr individuell ist",
          summary: "Kaffee (auch entkoffeiniert) regt bei vielen Menschen die Darmmotorik innerhalb kurzer Zeit an. Gleichzeitig beeinflussen Zusätze wie Kuhmilch oder Timing (nüchtern vs. nach dem Essen) stark, ob Blähungen entstehen. Ein kurzes 7-Tage-Protokoll macht persönliche Muster sichtbar.",
          doctor_question_prompt: "Gibt es aus Ihrer Sicht Punkte zu Koffein oder Begleitstoffen, die bei meinen Bauchsymptomen relevant sind?",
          source_label: "Systematic GI Motility & IBS Dietary Literature (PubMed PMID: 28303579 / GI Reviews)",
          source_url: "https://pubmed.ncbi.nlm.nih.gov/28303579/",
          version: "1.0",
          last_reviewed_at: "2026-11-29",
          context_triggers: {
            cycle_phases: ["luteal"],
            tags: ["kaffee", "coffee", "blähbauch"],
            lab_conditions: [],
            metric_conditions: [],
          },
          is_archived: false,
          i18n: {
            en: {
              title: "Coffee and gut motility: why individual tolerance varies",
              summary: "Both caffeinated and decaf coffee can stimulate colon motility within minutes. Added dairy, sweeteners, or drinking coffee on an empty stomach often matter just as much as the bean itself. A 7-day log helps clarify your personal pattern.",
              doctor_question_prompt: "Is it worth noting caffeine timing or dairy additives in relation to my digestive flares?",
            },
            it: {
              title: "Caffe e motilita intestinale: perche la tolleranza e personale",
              summary: "Sia il caffe normale sia il decaffeinato stimolano la motilita intestinale. Anche latte o assunzione a digiuno influiscono molto sul gonfiore.",
              doctor_question_prompt: "Vale la pena monitorare l'orario del caffe o eventuali aggiunte in relazione ai miei sintomi intestinali?",
            },
          },
        },
        {
          id: "kc_cycle_phases_overview",
          category: "cycle",
          title: "Mit dem eigenen Zyklus statt gegen ihn planen",
          summary: "Hormonelle Schwankungen zwischen Follikel-, Ovulations-, Luteal- und Menstruationsphase können Belastbarkeit, Regeneration und Bauchgefühl verändern. Eigene Aufzeichnungen über zwei bis drei Zyklen liefern verlässlichere Anhaltspunkte als pauschale Kalender-Regeln.",
          doctor_question_prompt: "Welche zyklusabhängigen Muster aus meinem Tagebuch finden Sie für die weitere Begleitung am aussagekräftigsten?",
          source_label: "ESHRE Guideline: Endometriosis (Becker CM et al., Hum Reprod Open 2022)",
          source_url: "https://doi.org/10.1093/hropen/hoac009",
          version: "1.0",
          last_reviewed_at: "2026-11-29",
          context_triggers: {
            cycle_phases: ["follicular", "ovulation", "luteal", "menstruation"],
            tags: [],
            lab_conditions: [],
            metric_conditions: [],
          },
          is_archived: false,
          i18n: {
            en: {
              title: "Working with your cycle rather than against it",
              summary: "Shifts across follicular, ovulatory, luteal and menstrual days can influence energy, recovery and digestive comfort. Tracking two to three full cycles reveals personal patterns far more accurately than generic calendar assumptions.",
              doctor_question_prompt: "Which cyclical patterns in my log stand out most for our next steps?",
            },
            it: {
              title: "Pianificare con il proprio ciclo invece che contro di esso",
              summary: "Le variazioni ormonali tra le fasi del ciclo possono influenzare energia e comfort addominale. Osservare due o tre cicli aiuta a riconoscere i propri schemi.",
              doctor_question_prompt: "Quali andamenti ciclici del mio diario ritiene piu utili da considerare?",
            },
          },
        },
        {
          id: "kc_low_impact_pelvic_floor",
          category: "movement",
          title: "Sanftes Low-Impact-Training & Beckenboden-Entspannung",
          summary: "Aktuelle systematische Reviews zeigen, dass angepasste Low-Impact-Bewegung und gezielte Beckenboden-Physiotherapie alltägliche Grundschmerzen und Muskelanspannung positiv begleiten können. Besonders an sensiblen Tagen stehen Kontrolle und Entspannung vor maximaler Intensität.",
          doctor_question_prompt: "Wäre eine spezialisierte Beckenboden-Physiotherapie zur Entlastung der Beckenmuskulatur für mich passend?",
          source_label: "Pelvic Floor & Low-Impact Exercise Trials (PubMed PMID: 41006088, 40705433)",
          source_url: "https://pubmed.ncbi.nlm.nih.gov/41006088/",
          version: "1.0",
          last_reviewed_at: "2026-11-29",
          context_triggers: {
            cycle_phases: ["follicular", "ovulation", "luteal"],
            tags: ["verspannt", "pilates", "yoga"],
            lab_conditions: [],
            metric_conditions: [{ metric: "pain_score", op: "gte", value: 4 }],
          },
          is_archived: false,
          i18n: {
            en: {
              title: "Low-impact movement and pelvic floor relaxation",
              summary: "Recent systematic reviews suggest tailored low-impact training and pelvic floor physiotherapy can support baseline pelvic comfort and reduce muscle guarding. Controlled tempo and breathing matter more than high impact on sensitive days.",
              doctor_question_prompt: "Would a referral for specialized pelvic floor physiotherapy be helpful alongside my current routine?",
            },
            it: {
              title: "Movimento low-impact e rilassamento del pavimento pelvico",
              summary: "Recenti revisioni indicano che l'esercizio low-impact e la fisioterapia del pavimento pelvico possono accompagnare positivamente il comfort quotidiano.",
              doctor_question_prompt: "Una fisioterapia mirata del pavimento pelvico potrebbe essere utile nel mio percorso?",
            },
          },
        },
        {
          id: "kc_pain_stage_non_linear",
          category: "pain",
          title: "Warum Schmerzstärke nicht direkt mit Bildgebungs-Stadien zusammenhängt",
          summary: "Die ESHRE-Leitlinie weist ausdrücklich darauf hin, dass die wahrgenommene Schmerzintensität nicht linear mit sichtbaren Befunden in Ultraschall oder OP-Stadien übereinstimmen muss. Auch bei unauffälliger Routine-Bildgebung verdienen deine dokumentierten Beschwerden Aufmerksamkeit.",
          doctor_question_prompt: "Welche weiteren Abklärungsschritte sind sinnvoll, wenn Beschwerden trotz unauffälliger Standardbildgebung anhalten?",
          source_label: "ESHRE Guideline: Endometriosis (2022), Diagnostic Framework",
          source_url: "https://doi.org/10.1093/hropen/hoac009",
          version: "1.0",
          last_reviewed_at: "2026-11-29",
          context_triggers: {
            cycle_phases: ["menstruation", "luteal"],
            tags: ["schmerz", "krämpfe"],
            lab_conditions: [],
            metric_conditions: [{ metric: "pain_score", op: "gte", value: 6 }],
          },
          is_archived: false,
          i18n: {
            en: {
              title: "Why pain intensity does not always mirror imaging results",
              summary: "The 2022 ESHRE guideline emphasizes that symptom severity does not correlate linearly with visible lesion stage. Even when routine ultrasound looks unremarkable, your documented pain patterns remain clinically valid.",
              doctor_question_prompt: "What diagnostic follow-ups make sense if cyclical symptoms persist despite unremarkable routine imaging?",
            },
            it: {
              title: "Perche l'intensita del dolore non riflette sempre gli esami standard",
              summary: "Le linee guida ESHRE sottolineano che la gravita dei sintomi non corrisponde sempre allo stadio visibile. Anche con ecografia nella norma, i sintomi documentati restano rilevanti.",
              doctor_question_prompt: "Quali approfondimenti sono consigliabili se i sintomi ciclici persistono nonostante esami standard nella norma?",
            },
          },
        },
        {
          id: "kc_sleep_mind_pain_loop",
          category: "mind",
          title: "Schlaf, Nervensystem und Schmerzverarbeitung im Zusammenspiel",
          summary: "Studien beobachten eine enge Wechselwirkung zwischen unruhigem Schlaf, psychischer Anspannung und herabgesetzter Schmerzschwelle am Folgetag. Kleine abendliche Entlastungsroutinen und das gemeinsame Erfassen von Schlaf und Stimmung machen diesen Kreislauf erkennbar.",
          doctor_question_prompt: "Gibt es unterstützende Angebote für Schlafqualität und Schmerzverarbeitung im Rahmen einer multimodalen Begleitung?",
          source_label: "de Souza et al. 2023 (PMID: 37209169) & Allaire et al. 2020 (PMID: 32176592)",
          source_url: "https://pubmed.ncbi.nlm.nih.gov/37209169/",
          version: "1.0",
          last_reviewed_at: "2026-11-29",
          context_triggers: {
            cycle_phases: ["luteal"],
            tags: ["stress", "angespannt"],
            lab_conditions: [],
            metric_conditions: [
              { metric: "sleep_score", op: "lte", value: 5 },
              { metric: "mood_score", op: "lte", value: 5 },
            ],
          },
          is_archived: false,
          i18n: {
            en: {
              title: "How sleep quality and nervous system tension interact with pain",
              summary: "Clinical studies describe a bidirectional loop between poor sleep, emotional strain and heightened pain sensitivity the next day. Tracking sleep and mood alongside pain helps spot when recovery needs priority.",
              doctor_question_prompt: "Are there supportive multimodal options for sleep and nervous-system recovery you recommend?",
            },
            it: {
              title: "Sonno, sistema nervoso e percezione del dolore",
              summary: "Diversi studi evidenziano un legame bidirezionale tra sonno disturbato, tensione emotiva e sensibilita al dolore il giorno seguente.",
              doctor_question_prompt: "Esistono percorsi di supporto per migliorare la qualita del sonno e la gestione del dolore?",
            },
          },
        },
        {
          id: "kc_doctor_prep_structured",
          category: "doctor_visit",
          title: "Strukturiert ins Arztgespräch: 3 Kernbeobachtungen statt Zettelchaos",
          summary: "Die diagnostische Verzögerung bei Endometriose beträgt laut Leitlinien oft mehrere Jahre. Eine sachliche 1-bis-2-Seiten-Übersicht mit Zyklustagen, wiederkehrenden Darm- oder Schmerzmustern und bis zu drei klaren Fragen spart Zeit in der Sprechstunde.",
          doctor_question_prompt: "Können wir diese drei Hauptpunkte aus meinem Verlaufsbericht heute gemeinsam priorisieren?",
          source_label: "ESHRE Guideline: Endometriosis (2022), Diagnostic Delay & History Taking",
          source_url: "https://doi.org/10.1093/hropen/hoac009",
          version: "1.0",
          last_reviewed_at: "2026-11-29",
          context_triggers: {
            cycle_phases: ["menstruation", "follicular", "ovulation", "luteal"],
            tags: [],
            lab_conditions: [],
            metric_conditions: [],
          },
          is_archived: false,
          i18n: {
            en: {
              title: "Preparing for appointments with three clear observations",
              summary: "Guidelines note that diagnostic delays often span years. Bringing a calm 1 to 2 page summary of cyclical symptoms, gut patterns, lab values and three focused questions helps make short appointments far more productive.",
              doctor_question_prompt: "Could we review and prioritize these top three observations from my summary today?",
            },
            it: {
              title: "Prepararsi alla visita con tre osservazioni chiare",
              summary: "Portare un riepilogo sintetico di 1 o 2 pagine con andamento del ciclo, sintomi digestivi e tre domande mirate rende il colloquio medico piu efficace.",
              doctor_question_prompt: "Possiamo dare priorita a questi tre punti principali dal mio diario di monitoraggio?",
            },
          },
        },
      ],
      training_sessions: [
        {
          id: "tr_menstruation_restore",
          title: "Sanftes Beckenboden-Release & Atemfluss",
          phase: "menstruation",
          style: "restorative_mobility",
          intensity: "restorative",
          duration_min: 15,
          focus_area: "Beckenboden & unterer Rücken",
          description: "Langsame Zwerchfell-Atmung, sanfte Hüftöffnung und Entlastungshaltungen im Liegen.",
          max_pain_threshold: 8,
          min_energy_threshold: 2,
          i18n: {
            en: {
              title: "Gentle Pelvic Floor Release & Breath Flow",
              focus_area: "Pelvic floor & lower back",
              description: "Slow diaphragmatic breathing, supported hip opening and floor-based release poses.",
            },
            it: {
              title: "Rilascio dolce del pavimento pelvico e respiro",
              focus_area: "Pavimento pelvico e zona lombare",
              description: "Respirazione diaframmatica lenta e posizioni di scarico a terra.",
            },
          },
        },
        {
          id: "tr_follicular_lagree_core",
          title: "Slow-Burn Lagree Core & Glutes (Low-Impact)",
          phase: "follicular",
          style: "lagree_low_impact",
          intensity: "moderat",
          duration_min: 30,
          focus_area: "Tiefer Rumpf & Gesäßmuskulatur",
          description: "Langsame, gelenkschonende Muskelspannung unter konstanter Kontrolle ohne Sprünge.",
          max_pain_threshold: 5,
          min_energy_threshold: 5,
          i18n: {
            en: {
              title: "Slow-Burn Lagree Core & Glutes (Low-Impact)",
              focus_area: "Deep core & glutes",
              description: "Slow, joint-friendly time-under-tension control without high-impact jumping.",
            },
            it: {
              title: "Lagree lento Core & Glutei (Low-Impact)",
              focus_area: "Core profondo e glutei",
              description: "Controllo lento e senza impatti articolari con attenzione alla respirazione.",
            },
          },
        },
        {
          id: "tr_ovulation_lagree_strength",
          title: "Controlled Full-Body Stability (Lagree-Stil)",
          phase: "ovulation",
          style: "lagree_low_impact",
          intensity: "moderat",
          duration_min: 35,
          focus_area: "Ganzkörper-Stabilität & Haltung",
          description: "Fließende, kontrollierte Ganzkörper-Übungen mit ruhigen Übergängen und Bauchraum-Achtsamkeit.",
          max_pain_threshold: 5,
          min_energy_threshold: 5,
          i18n: {
            en: {
              title: "Controlled Full-Body Stability (Lagree-Inspired)",
              focus_area: "Full-body stability & posture",
              description: "Controlled, low-impact full-body strength with smooth transitions and core awareness.",
            },
            it: {
              title: "Stabilita controllata total body (stile Lagree)",
              focus_area: "Stabilita generale e postura",
              description: "Esercizi controllati a basso impatto con transizioni fluide.",
            },
          },
        },
        {
          id: "tr_luteal_low_impact",
          title: "Achtsames Pacing-Pilates & sanfte Dehnung",
          phase: "luteal",
          style: "low_impact_pacing",
          intensity: "mild",
          duration_min: 25,
          focus_area: "Wirbelsäule, Hüfte & leichte Kraft",
          description: "Ruhige Kraft-Ausdauer im mittleren Tempo ohne Pressatmung oder starke Bauchkompression.",
          max_pain_threshold: 6,
          min_energy_threshold: 4,
          i18n: {
            en: {
              title: "Mindful Pacing Pilates & Soft Mobility",
              focus_area: "Spine, hips & light strength",
              description: "Steady, gentle strength work avoiding breath-holding or heavy abdominal pressure.",
            },
            it: {
              title: "Pilates dolce di pacing e mobilita",
              focus_area: "Colonna, anche e forza leggera",
              description: "Lavoro muscolare dolce senza apnee o eccessiva pressione addominale.",
            },
          },
        },
        {
          id: "tr_flare_calm_reset",
          title: "10-Minuten Akut-Pause: Liegen, Wärme & Vagus-Atmung",
          phase: "flare_restorative",
          style: "restorative",
          intensity: "restorative",
          duration_min: 10,
          focus_area: "Nervensystem & Bauchraum-Entlastung",
          description: "Beine hochgelagert, Hände auf den Bauchraum, langes Ausatmen zur ruhigen Entspannung.",
          max_pain_threshold: 10,
          min_energy_threshold: 0,
          i18n: {
            en: {
              title: "10-Minute Flare Reset: Legs Up, Warmth & Breath",
              focus_area: "Nervous system & abdominal ease",
              description: "Supported legs-up rest, warmth and extended exhales to help settle tension.",
            },
            it: {
              title: "Pausa calma 10 minuti: gambe sollevate e respiro",
              focus_area: "Sistema nervoso e distensione addominale",
              description: "Riposo con gambe sollevate, calore e respirazione lenta.",
            },
          },
        },
      ],
    };
  }

  global.EndoLogic = {
    PHASE_LABELS_DE,
    getLocalIsoDate,
    analyzeLagCorrelations,
    determineCyclePhase,
    calculateCycleStats,
    evaluateExperiment,
    getAnnualHeatmapData,
    summarizeMeasureEffectiveness,
    analyzePacingPatterns,
    suggestNeutralAlternatives,
    selectContextualKnowledgeCards,
    filterAndAnnotateRecipes,
    recommendPhaseTraining,
    generateClientDemoData,
  };
})(window);
