/* ==========================================================================
   Endo-App Main Controller & Router (5-Tab Mobile-First PWA)
   ========================================================================== */
(function (global) {
  "use strict";

  const NUTRITION_PRESET_TAGS = [
    "antientzündlich",
    "warmes Frühstück",
    "hafer",
    "gemüsesuppe",
    "omega3",
    "fencheltee",
    "glutenhaltig",
    "zuckerreich",
    "kaffee",
    "stress",
  ];

  const DIGESTION_PRESET_TAGS = [
    "regelmäßig",
    "blähbauch",
    "träge",
    "krämpfe",
    "unruhig",
    "verspannt",
  ];

  const UNRUHIG_DIGESTION_TAGS = new Set([
    "blähbauch",
    "träge",
    "krämpfe",
    "unruhig",
    "verspannt",
  ]);

  const MOOD_PRESET_TAGS = [
    "ruhig",
    "klar",
    "gelassen",
    "sensibel",
    "erschöpft",
    "gereizt",
  ];

  const KNOWLEDGE_CATEGORIES = [
    "all",
    "cycle",
    "gut",
    "nutrition",
    "movement",
    "labs",
    "pain",
    "mind",
    "doctor_visit",
  ];

  const FLARE_LOCATIONS = [
    "Unterleib zentriert",
    "Unterleib links",
    "Unterleib rechts",
    "Unterer Rücken",
    "Beckenboden",
    "Oberschenkel",
  ];

  const FLARE_MEASURES = [
    "Wärmflasche",
    "Wärmepflaster",
    "Kamillentee / Fencheltee",
    "Flachlegen & Ruhe",
    "Atemübung",
    "Beine hochlagern",
  ];

  const CLUSTER_LABELS = {
    all: "Alle Themen",
    bookmarked: "Lesezeichen",
    endometriosis: "Endometriose & Zyklus",
    inflammation: "Entzündung & Darm",
    peritoneal_abdominal: "Bauchfell & Abdomen",
    diagnostic_gap: "Diagnostik-Lücke",
  };

  const RATING_LABELS = {
    strong: "Deutlich",
    some: "Etwas",
    none: "Gar nicht",
  };

  const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

  class EndoAppController {
    constructor() {
      this.db = new global.EndoDB();
      this.state = null;
      this.isLocked = false;
      this.pinFailedAttempts = 0;
      this.pinLockoutUntil = 0;
      this.activeTab = "heute";
      this.musterSubview = "patterns";
      this.radarSubview = "knowledge";
      this.lang = "en";
      this.selectedDate = global.EndoLogic.getLocalIsoDate();
      this.ampelFilter = "all";
      this.ampelSearch = "";
      this.hideRedRecipeConflicts = false;
      this.knowledgeCategory = "all";
      this.knowledgeSearch = "";
      this.studyClusterFilter = "all";
      this.studySearch = "";
      this.selectedLabParam = "CRP";
      this.selectedNutritionTags = new Set(["antientzündlich", "warmes Frühstück"]);
      this.selectedDigestionTags = new Set(["regelmäßig"]);
      this.selectedMoodTags = new Set(["ruhig"]);
      this.selectedFlareLocations = new Set(["Unterleib zentriert"]);
      this.selectedFlareMeasures = new Set(["Wärmflasche", "Flachlegen & Ruhe"]);
      this.currentMeasureRatings = {
        "Wärmflasche": "strong",
        "Flachlegen & Ruhe": "some",
      };
      this.focusMode = false;
      this.lastFocusedBeforeModal = null;
    }

    async init() {
      this.state = await this.db.init();
      const savedLang = (this.state.settings && this.state.settings.language) || "en";
      this.applyLanguage(savedLang, false);
      this.applyTheme((this.state.settings && this.state.settings.theme_mode) || "light");
      this.bindGlobalEvents();
      this.registerServiceWorker();

      const storedHash = this.db.getStoredPinHash(this.state);
      if (storedHash) {
        this.lockAppWithPinModal();
      } else {
        this.unlockAndRender();
      }
    }

    _t(key, fallback) {
      if (global.GutsyI18n) {
        return global.GutsyI18n.t(key, this.lang);
      }
      return fallback || key;
    }

    _locField(item, field) {
      if (global.GutsyI18n) {
        return global.GutsyI18n.getLocalizedField(item, field, this.lang);
      }
      return (item && item[field]) || "";
    }

    async applyLanguage(lang, persist = false) {
      const clean = global.GutsyI18n ? global.GutsyI18n.normLang(lang) : "en";
      this.lang = clean;
      if (global.GutsyI18n) {
        global.GutsyI18n.applyTranslations(clean);
      }
      document.querySelectorAll("[data-lang-select]").forEach((btn) => {
        const isSel = btn.getAttribute("data-lang-select") === clean;
        btn.classList.toggle("active", isSel);
        btn.setAttribute("aria-pressed", String(isSel));
      });
      this.updateModeBadge();
      const curTheme =
        document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      this.applyTheme(curTheme);
      const focusBtn = document.getElementById("btn-focus-toggle");
      if (focusBtn) {
        focusBtn.textContent = this._t(this.focusMode ? "focus_on" : "focus_off");
      }

      if (persist && this.state && this.state.settings) {
        this.state.settings.language = clean;
        await this.persistState(`Language switched to ${clean.toUpperCase()}.`);
      }
      if (!this.isLocked && this.state) {
        this.renderAll();
      }
    }

    lockAppWithPinModal() {
      this.isLocked = true;
      const mainEl = document.getElementById("app-main");
      const navEl = document.getElementById("bottom-tab-nav");
      const printEl = document.getElementById("print-dossier-root");
      if (mainEl) mainEl.inert = true;
      if (navEl) navEl.inert = true;
      if (printEl) printEl.innerHTML = "";

      const modal = document.getElementById("pin-lock-modal");
      if (modal) modal.classList.add("open");
      const inp = document.getElementById("pin-unlock-input");
      if (inp) inp.focus();
    }

    unlockAndRender() {
      this.isLocked = false;
      const mainEl = document.getElementById("app-main");
      const navEl = document.getElementById("bottom-tab-nav");
      if (mainEl) mainEl.inert = false;
      if (navEl) navEl.inert = false;

      const modal = document.getElementById("pin-lock-modal");
      if (modal) modal.classList.remove("open");

      this.prefillTodayForm();
      this.renderAll();
    }

    registerServiceWorker() {
      if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      }
    }

    applyTheme(mode) {
      const clean = mode === "dark" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", clean);
      const btn = document.getElementById("btn-theme-toggle");
      if (btn) {
        btn.textContent = this._t(clean === "dark" ? "theme_light" : "theme_dark");
      }
    }

    toggleFocusMode() {
      this.focusMode = !this.focusMode;
      document.body.classList.toggle("focus-mode", this.focusMode);
      const btn = document.getElementById("btn-focus-toggle");
      if (btn) {
        btn.textContent = this._t(this.focusMode ? "focus_on" : "focus_off");
        btn.setAttribute("aria-pressed", String(this.focusMode));
        btn.classList.toggle("btn-primary", this.focusMode);
      }
    }

    switchMusterSubview(subviewName) {
      const valid = ["patterns", "training", "nutrition"];
      const target = valid.includes(subviewName) ? subviewName : "patterns";
      this.musterSubview = target;
      document.querySelectorAll("[data-muster-subview]").forEach((btn) => {
        const active = btn.getAttribute("data-muster-subview") === target;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      valid.forEach((name) => {
        const panel = document.getElementById(`muster-subview-${name}`);
        if (panel) panel.style.display = name === target ? "block" : "none";
      });
      this.renderMusterTab();
    }

    switchRadarSubview(subviewName) {
      const valid = ["knowledge", "studies", "cms"];
      const target = valid.includes(subviewName) ? subviewName : "knowledge";
      this.radarSubview = target;
      document.querySelectorAll("[data-radar-subview]").forEach((btn) => {
        const active = btn.getAttribute("data-radar-subview") === target;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      valid.forEach((name) => {
        const panel = document.getElementById(`radar-subview-${name}`);
        if (panel) panel.style.display = name === target ? "block" : "none";
      });
      this.renderRadarTab();
    }

    switchTab(tabName) {
      this.activeTab = tabName;
      document.querySelectorAll(".tab-panel").forEach((el) => {
        el.classList.toggle("active", el.id === `tab-${tabName}`);
      });
      document.querySelectorAll(".tab-btn").forEach((btn) => {
        const isActive = btn.getAttribute("data-tab") === tabName;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-selected", String(isActive));
      });
      if (tabName === "heute") {
        this.renderHeuteTab();
      } else if (tabName === "muster") {
        this.renderMusterTab();
      } else if (tabName === "tresor") {
        this.renderTresorTab();
      } else if (tabName === "radar") {
        this.renderRadarTab();
      } else if (tabName === "mehr") {
        this.renderMehrTab();
      }
    }

    async persistState(toastMessage = null) {
      this.state = await this.db.saveState(this.state);
      this.updateModeBadge();
      if (this.db.lastSyncStatus && this.db.lastSyncStatus.conflict) {
        this.showToast(
          "Hinweis: Server-Revision abgewichen (HTTP 409). Lokal gespeichert, bitte bei Bedarf abgleichen."
        );
        return false;
      }
      if (toastMessage) {
        this.showToast(toastMessage);
      }
      return true;
    }

    prefillTodayForm() {
      const todayIso = global.EndoLogic.getLocalIsoDate();
      this.loadDateIntoForm(todayIso);
    }

    loadDateIntoForm(targetIso) {
      const cleanDate = targetIso || global.EndoLogic.getLocalIsoDate();
      this.selectedDate = cleanDate;

      const logs = (this.state.daily_logs || [])
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const exactLog = logs.find((x) => x.date === cleanDate) || null;
      const latestLog = logs.length ? logs[logs.length - 1] : null;
      const avgLen = (this.state.settings && this.state.settings.cycle_average_length) || 28;

      let suggestedCycleDay = 1;
      if (exactLog) {
        suggestedCycleDay = exactLog.cycle_day || 1;
      } else if (latestLog && latestLog.date) {
        const msPerDay = 86400000;
        const dLatest = new Date(`${latestLog.date}T00:00:00Z`).getTime();
        const dTarget = new Date(`${cleanDate}T00:00:00Z`).getTime();
        const diffDays = Math.round((dTarget - dLatest) / msPerDay);
        if (Number.isFinite(diffDays)) {
          suggestedCycleDay = ((((Number(latestLog.cycle_day || 1) - 1 + diffDays) % avgLen) + avgLen) % avgLen) + 1;
        }
      }

      const dateInput = document.getElementById("log-date");
      const cycleInput = document.getElementById("log-cycle-day");
      const digIntInput = document.getElementById("log-digestion-intensity");
      const painInput = document.getElementById("log-pain");
      const inflInput = document.getElementById("log-infl");
      const energyInput = document.getElementById("log-energy");
      const moodInput = document.getElementById("log-mood");
      const sleepInput = document.getElementById("log-sleep");
      const sleepHoursInput = document.getElementById("log-sleep-hours");
      const foodItemsInput = document.getElementById("log-food-items");
      const foodReactionInput = document.getElementById("log-food-reaction");
      const activityInput = document.getElementById("log-activity-type");
      const intensityInput = document.getElementById("log-activity-intensity");
      const noteInput = document.getElementById("log-general-note");

      if (dateInput) dateInput.value = cleanDate;
      if (cycleInput) cycleInput.value = suggestedCycleDay;
      if (digIntInput) {
        digIntInput.value =
          exactLog && exactLog.digestion_intensity !== null && exactLog.digestion_intensity !== undefined
            ? exactLog.digestion_intensity
            : 2;
      }
      if (painInput) painInput.value = exactLog ? exactLog.pain_score : 2;
      if (inflInput) inflInput.value = exactLog ? exactLog.inflammation_score : 2;
      if (energyInput) energyInput.value = exactLog ? exactLog.energy_score : 6;
      if (moodInput) {
        moodInput.value =
          exactLog && exactLog.mood_score !== null && exactLog.mood_score !== undefined
            ? exactLog.mood_score
            : 6;
      }
      if (sleepInput) {
        sleepInput.value =
          exactLog && exactLog.sleep_score !== null && exactLog.sleep_score !== undefined
            ? exactLog.sleep_score
            : 6;
      }
      if (sleepHoursInput) {
        sleepHoursInput.value =
          exactLog && exactLog.sleep_hours !== null && exactLog.sleep_hours !== undefined
            ? exactLog.sleep_hours
            : 7.5;
      }
      if (foodItemsInput) {
        foodItemsInput.value =
          exactLog && Array.isArray(exactLog.food_items) ? exactLog.food_items.join(", ") : "";
      }
      if (foodReactionInput) {
        foodReactionInput.value = exactLog && exactLog.food_reaction ? exactLog.food_reaction : "";
      }
      if (activityInput) activityInput.value = exactLog ? exactLog.activity_type || "Spaziergang" : "Spaziergang";
      if (intensityInput) intensityInput.value = exactLog ? exactLog.activity_intensity || "mild" : "mild";
      if (noteInput) noteInput.value = exactLog ? exactLog.general_note || "" : "";

      if (exactLog && Array.isArray(exactLog.nutrition_tags)) {
        this.selectedNutritionTags = new Set(exactLog.nutrition_tags);
      } else {
        this.selectedNutritionTags = new Set(["antientzündlich", "warmes Frühstück"]);
      }

      if (exactLog && Array.isArray(exactLog.digestion_tags)) {
        this.selectedDigestionTags = new Set(exactLog.digestion_tags);
      } else {
        this.selectedDigestionTags = new Set(["regelmäßig"]);
      }

      if (exactLog && Array.isArray(exactLog.mood_tags) && exactLog.mood_tags.length) {
        this.selectedMoodTags = new Set(exactLog.mood_tags);
      } else {
        this.selectedMoodTags = new Set(["ruhig"]);
      }

      this.updateSliderBadges();
      this.renderTagSelector("nutrition-tag-cloud", NUTRITION_PRESET_TAGS, this.selectedNutritionTags);
      this.renderTagSelector("digestion-tag-cloud", DIGESTION_PRESET_TAGS, this.selectedDigestionTags);
      this.renderTagSelector("mood-tag-cloud", MOOD_PRESET_TAGS, this.selectedMoodTags);
      this.renderDailyLogAlternativesInline();
      this.renderCustomFieldsInputs(exactLog);
      this.renderWeekStrip();
    }

    updateSliderBadges() {
      const pairs = [
        ["log-digestion-intensity", "badge-log-digestion", false],
        ["log-pain", "badge-log-pain", false],
        ["log-infl", "badge-log-infl", false],
        ["log-energy", "badge-log-energy", true],
        ["log-mood", "badge-log-mood", true],
        ["log-sleep", "badge-log-sleep", true],
        ["flare-init-pain", "badge-flare-init", false],
        ["flare-peak-pain", "badge-flare-peak", false],
      ];
      pairs.forEach(([inputId, badgeId, isEnergy]) => {
        const input = document.getElementById(inputId);
        const badge = document.getElementById(badgeId);
        if (!input || !badge) return;
        const val = Number(input.value || 0);
        badge.textContent = `${val} / 10`;
        badge.classList.remove("score-warn", "score-critical");
        input.classList.remove("high-alert");
        if (!isEnergy) {
          if (val >= 7) {
            badge.classList.add("score-critical");
            input.classList.add("high-alert");
          } else if (val >= 4) {
            badge.classList.add("score-warn");
          }
        }
      });
    }

    renderAll() {
      if (this.isLocked) return;
      this.updateModeBadge();
      this.renderHeuteTab();
      this.renderMusterTab();
      this.renderTresorTab();
      this.renderRadarTab();
      this.renderMehrTab();
      global.EndoCharts.renderDoctorDossier(document.getElementById("print-dossier-root"), this.state);
    }

    updateModeBadge() {
      const el = document.getElementById("mode-indicator");
      if (!el) return;
      el.textContent = this._t(this.db.mode === "hybrid" ? "mode_hybrid" : "mode_local");
    }

    /* ==================== TAB 1: HEUTE ==================== */
    renderHeuteTab() {
      const logs = this.state.daily_logs || [];
      const avgLen = (this.state.settings && this.state.settings.cycle_average_length) || 28;
      const stats = global.EndoLogic.calculateCycleStats(logs, avgLen);

      const dayEl = document.getElementById("compass-cycle-day");
      const phaseEl = document.getElementById("compass-phase-label");
      const painAvgEl = document.getElementById("compass-phase-pain");
      const inflAvgEl = document.getElementById("compass-phase-infl");
      const energyAvgEl = document.getElementById("compass-phase-energy");
      const impulseEl = document.getElementById("compass-daily-impulse");

      const dayPrefix = this.lang === "en" ? "Day" : this.lang === "it" ? "Giorno" : "Tag";
      if (dayEl) dayEl.textContent = stats.current_cycle_day ? `${dayPrefix} ${stats.current_cycle_day}` : "Start";
      if (phaseEl) {
        const phaseKey = stats.current_phase ? `phase_${stats.current_phase}` : "";
        phaseEl.textContent = phaseKey ? this._t(phaseKey, stats.current_phase_label) : "Ready";
      }

      const pAvg = (stats.phase_averages && stats.phase_averages[stats.current_phase]) || null;
      if (painAvgEl) painAvgEl.textContent = pAvg ? `${pAvg.avg_pain.toFixed(1)}` : "0.0";
      if (inflAvgEl) inflAvgEl.textContent = pAvg ? `${pAvg.avg_inflammation.toFixed(1)}` : "0.0";
      if (energyAvgEl) energyAvgEl.textContent = pAvg ? `${pAvg.avg_energy.toFixed(1)}` : "0.0";
      if (impulseEl) impulseEl.textContent = stats.daily_impulse;

      this.renderTodayForYouBox(stats);

      global.EndoCharts.renderCycleCompassCanvas(
        document.getElementById("cycle-compass-canvas"),
        stats
      );

      this.renderWeekStrip();
      this.renderTagSelector("nutrition-tag-cloud", NUTRITION_PRESET_TAGS, this.selectedNutritionTags);
      this.renderTagSelector("digestion-tag-cloud", DIGESTION_PRESET_TAGS, this.selectedDigestionTags);
      this.renderTagSelector("mood-tag-cloud", MOOD_PRESET_TAGS, this.selectedMoodTags);
      this.renderDailyLogAlternativesInline();
      const curLog = logs.find((x) => x.date === this.selectedDate) || null;
      this.renderCustomFieldsInputs(curLog);
      this.renderRecentFlaresSummary();
    }

    renderTodayForYouBox(cycleStats) {
      const box = document.getElementById("today-for-you-box");
      if (!box) return;
      const logs = this.state.daily_logs || [];
      const sortedLogs = logs.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const latestLog = sortedLogs.length ? sortedLogs[sortedLogs.length - 1] : null;
      const pacing = global.EndoLogic.analyzePacingPatterns ? global.EndoLogic.analyzePacingPatterns(logs, 3) : null;
      const trRec = global.EndoLogic.recommendPhaseTraining
        ? global.EndoLogic.recommendPhaseTraining(this.state.training_sessions || [], cycleStats, latestLog, pacing)
        : null;
      const correlations = global.EndoLogic.analyzeLagCorrelations ? global.EndoLogic.analyzeLagCorrelations(logs, 3) : [];
      const topKnowledge = global.EndoLogic.selectContextualKnowledgeCards
        ? global.EndoLogic.selectContextualKnowledgeCards(
            this.state.knowledge_cards || [],
            logs,
            this.state.lab_entries || [],
            cycleStats,
            correlations,
            1
          )[0]
        : null;
      const safeRecipes = global.EndoLogic.filterAndAnnotateRecipes
        ? global.EndoLogic.filterAndAnnotateRecipes(
            this.state.flare_recipes || [],
            this.state.ampel_items || [],
            cycleStats.current_phase,
            true
          )
        : [];
      const topRecipe = safeRecipes[0] || (this.state.flare_recipes || [])[0] || null;

      const pills = [];
      const psToday =
        trRec && Array.isArray(trRec.recommended_sessions) && trRec.recommended_sessions.length
          ? trRec.recommended_sessions[0]
          : null;
      if (psToday) {
        pills.push(`
          <div class="today-preview-pill">
            <div class="today-preview-label">${global.EndoCharts.escapeHtml(this._t("sub_training"))} ${trRec.safety_downgrade ? "(Restorative)" : ""}</div>
            <div style="font-size:0.86rem;font-weight:700;">${global.EndoCharts.escapeHtml(this._locField(psToday, "title"))}</div>
            <div class="list-row-meta" style="margin-top:4px;">${global.EndoCharts.escapeHtml(psToday.duration_min || 25)} Min | ${global.EndoCharts.escapeHtml(psToday.style || "Low-Impact")}</div>
            <button type="button" class="btn btn-sm btn-ghost" style="margin-top:8px;" data-jump-target="muster:training">&rarr;</button>
          </div>
        `);
      }
      if (topKnowledge) {
        pills.push(`
          <div class="today-preview-pill">
            <div class="today-preview-label">${global.EndoCharts.escapeHtml(this._t("sub_knowledge_hub"))}</div>
            <div style="font-size:0.86rem;font-weight:700;">${global.EndoCharts.escapeHtml(this._locField(topKnowledge, "title"))}</div>
            <div class="list-row-meta" style="margin-top:4px;">${global.EndoCharts.escapeHtml((topKnowledge.match_reasons || []).join(", "))}</div>
            <button type="button" class="btn btn-sm btn-ghost" style="margin-top:8px;" data-jump-target="radar:knowledge">&rarr;</button>
          </div>
        `);
      }
      if (topRecipe) {
        pills.push(`
          <div class="today-preview-pill">
            <div class="today-preview-label">${global.EndoCharts.escapeHtml(this._t("sub_nutrition"))}</div>
            <div style="font-size:0.86rem;font-weight:700;">${global.EndoCharts.escapeHtml(this._locField(topRecipe, "title"))}</div>
            <div class="list-row-meta" style="margin-top:4px;">${topRecipe.protein_g ? `${global.EndoCharts.escapeHtml(topRecipe.protein_g)} g Protein | ` : ""}${global.EndoCharts.escapeHtml(topRecipe.prep_minutes || 5)} Min</div>
            <button type="button" class="btn btn-sm btn-ghost" style="margin-top:8px;" data-jump-target="muster:nutrition">&rarr;</button>
          </div>
        `);
      }

      box.innerHTML = pills.join("") || `<p class="card-subtitle">Daily module links will appear once logs or knowledge cards exist.</p>`;
      box.querySelectorAll("[data-jump-target]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const [tab, sub] = String(btn.getAttribute("data-jump-target") || "").split(":");
          if (tab === "muster") {
            this.switchTab("muster");
            if (sub) this.switchMusterSubview(sub);
          } else if (tab === "radar") {
            this.switchTab("radar");
            if (sub) this.switchRadarSubview(sub);
          }
        });
      });
    }

    renderDailyLogAlternativesInline() {
      const box = document.getElementById("daily-log-alternatives-inline");
      if (!box || !global.EndoLogic.suggestNeutralAlternatives) return;
      const correlations = global.EndoLogic.analyzeLagCorrelations(this.state.daily_logs || [], 3);
      const alts = global.EndoLogic.suggestNeutralAlternatives(correlations, this.state.ampel_items || [], this.lang);
      if (!alts.length) {
        box.innerHTML = "";
        return;
      }
      const top = alts[0];
      box.innerHTML = `
        <div class="neutral-alt-box">
          <div style="font-size:0.78rem;font-weight:700;color:var(--primary-accent-text);">${global.EndoCharts.escapeHtml(top.observation)}</div>
          <div style="font-size:0.78rem;color:var(--text-muted);margin-top:3px;">${global.EndoCharts.escapeHtml((top.alternatives || []).join(" / "))}</div>
        </div>
      `;
    }

    renderWeekStrip() {
      const container = document.getElementById("week-strip-heute");
      if (!container) return;

      const todayIso = global.EndoLogic.getLocalIsoDate();
      const baseDt = new Date(`${todayIso}T00:00:00`);
      const logsByDate = new Map();
      (this.state.daily_logs || []).forEach((l) => logsByDate.set(l.date, l));

      const weekdays = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
      const pills = [];
      for (let offset = 6; offset >= 0; offset--) {
        const dt = new Date(baseDt.getTime() - offset * 86400000);
        const iso = global.EndoLogic.getLocalIsoDate(dt);
        const dayNum = iso.slice(8, 10);
        const wd = weekdays[dt.getDay()];
        const found = logsByDate.get(iso);
        let bucket = 0;
        if (found) {
          const maxScore = Math.max(Number(found.pain_score || 0), Number(found.inflammation_score || 0));
          bucket = maxScore <= 0 ? 0 : maxScore <= 3 ? 1 : maxScore <= 6 ? 2 : 3;
        }
        const isSelected = iso === this.selectedDate;
        const label = `${wd} ${dayNum}.${iso.slice(5, 7)}. ${found ? `(Schmerz ${found.pain_score}/10)` : "(kein Eintrag)"}`;
        pills.push(`
          <button type="button" class="week-day-pill ${isSelected ? "selected" : ""}" data-week-date="${iso}" aria-pressed="${isSelected}" aria-label="${global.EndoCharts.escapeHtml(label)}">
            <span>${wd}</span>
            <span>${dayNum}</span>
            <span class="week-day-dot" data-bucket="${bucket}" aria-hidden="true"></span>
          </button>
        `);
      }

      container.innerHTML = pills.join("");
      container.querySelectorAll("[data-week-date]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const iso = btn.getAttribute("data-week-date");
          if (iso) this.loadDateIntoForm(iso);
        });
      });
    }

    renderTagSelector(containerId, allTags, selectedSet, highlightedTags = new Set()) {
      const container = document.getElementById(containerId);
      if (!container) return;
      const union = Array.from(new Set([...allTags, ...Array.from(selectedSet)]));
      container.innerHTML = union
        .map((tag) => {
          const isSel = selectedSet.has(tag);
          const isTop = highlightedTags.has(tag);
          const label = isTop ? `${tag} (Top-Helfer)` : tag;
          return `<button type="button" class="tag-chip ${isSel ? "selected" : ""}" aria-pressed="${isSel}" data-tag="${global.EndoCharts.escapeHtml(tag)}">${global.EndoCharts.escapeHtml(label)}</button>`;
        })
        .join("");

      container.querySelectorAll(".tag-chip").forEach((btn) => {
        btn.addEventListener("click", () => {
          const t = btn.getAttribute("data-tag");
          if (selectedSet.has(t)) selectedSet.delete(t);
          else selectedSet.add(t);
          this.renderTagSelector(containerId, allTags, selectedSet, highlightedTags);
          if (containerId === "flare-measures-cloud") {
            this.renderFlareMeasureRatings();
          }
        });
      });
    }

    renderCustomFieldsInputs(targetLog = null) {
      const container = document.getElementById("custom-fields-form-area");
      if (!container) return;
      const fields = ((this.state.settings && this.state.settings.custom_fields) || []).filter(
        (f) => f.enabled
      );
      if (!fields.length) {
        container.innerHTML = `<p class="card-subtitle">Keine aktiven Zusatzfelder (konfigurierbar im Tab "Mehr").</p>`;
        return;
      }

      const targetCustom = (targetLog && targetLog.custom_values) || {};

      container.innerHTML = fields
        .map((f) => {
          const id = global.EndoCharts.escapeHtml(f.id);
          const label = global.EndoCharts.escapeHtml(f.label);
          if (f.type === "boolean") {
            const checked = Boolean(targetCustom[f.id]) ? "checked" : "";
            return `
              <div class="form-group">
                <label class="form-label" for="cf_input_${id}">
                  <span>${label}</span>
                  <input type="checkbox" id="cf_input_${id}" data-cf-id="${id}" data-cf-type="boolean" ${checked} style="width:20px;height:20px;accent-color:var(--primary-accent);" />
                </label>
              </div>`;
          }
          const val = targetCustom[f.id] !== undefined ? Number(targetCustom[f.id]) : 2;
          return `
            <div class="form-group">
              <label class="form-label" for="cf_input_${id}">
                <span>${label} (0 bis 10)</span>
              </label>
              <input type="number" min="0" max="10" class="input" id="cf_input_${id}" data-cf-id="${id}" data-cf-type="scale_10" value="${val}" />
            </div>`;
        })
        .join("");
    }

    renderRecentFlaresSummary() {
      const container = document.getElementById("recent-flares-list");
      if (!container) return;
      const flares = (this.state.flare_ups || []).slice(0, 5);
      if (!flares.length) {
        container.innerHTML = `<p class="card-subtitle">Keine protokollierten Akut-Schübe.</p>`;
        return;
      }
      container.innerHTML = flares
        .map((f) => {
          const ts = String(f.start_timestamp || "").slice(0, 16).replace("T", " ");
          const locs = (f.body_locations || []).join(", ");
          const meas = (f.applied_measures || []).join(", ");
          return `
            <div class="list-row">
              <div>
                <div class="list-row-title">${global.EndoCharts.escapeHtml(ts)} Uhr</div>
                <div class="list-row-meta">Ort: ${global.EndoCharts.escapeHtml(locs || "-")} | geholfen: ${global.EndoCharts.escapeHtml(meas || "-")}</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="badge badge-red">Spitze ${global.EndoCharts.escapeHtml(f.peak_pain_score)}/10</span>
                <button type="button" class="btn btn-sm btn-ghost" data-del-flare="${global.EndoCharts.escapeHtml(f.id)}" aria-label="Schub-Eintrag vom ${global.EndoCharts.escapeHtml(ts)} löschen">&times;</button>
              </div>
            </div>`;
        })
        .join("");

      container.querySelectorAll("[data-del-flare]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-del-flare");
          this.state.flare_ups = (this.state.flare_ups || []).filter((x) => x.id !== id);
          await this.persistState("Schub-Eintrag entfernt.");
          this.renderAll();
        });
      });
    }

    async saveDailyLogFromForm(event) {
      if (event) event.preventDefault();
      const dateVal =
        document.getElementById("log-date").value || global.EndoLogic.getLocalIsoDate();
      const cycleDay = Math.max(
        1,
        Math.min(60, Number(document.getElementById("log-cycle-day").value || 1))
      );
      const painScore = Number(document.getElementById("log-pain").value || 0);
      const inflScore = Number(document.getElementById("log-infl").value || 0);
      const energyScore = Number(document.getElementById("log-energy").value || 5);
      const digIntEl = document.getElementById("log-digestion-intensity");
      const digestionIntensity = digIntEl ? Number(digIntEl.value || 0) : null;
      const moodEl = document.getElementById("log-mood");
      const moodScore = moodEl ? Number(moodEl.value || 6) : null;
      const sleepEl = document.getElementById("log-sleep");
      const sleepScore = sleepEl ? Number(sleepEl.value || 6) : null;
      const sleepHoursEl = document.getElementById("log-sleep-hours");
      const sleepHours = sleepHoursEl && sleepHoursEl.value !== "" ? Number(sleepHoursEl.value) : null;
      const foodItemsEl = document.getElementById("log-food-items");
      const foodItems = foodItemsEl
        ? foodItemsEl.value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const foodReactionEl = document.getElementById("log-food-reaction");
      const foodReaction = foodReactionEl ? foodReactionEl.value.trim() : "";
      const actType = document.getElementById("log-activity-type").value.trim() || "Spaziergang";
      const actIntensity = document.getElementById("log-activity-intensity").value || "mild";
      const note = document.getElementById("log-general-note").value.trim();

      const customValues = {};
      document.querySelectorAll("[data-cf-id]").forEach((el) => {
        const cfId = el.getAttribute("data-cf-id");
        const cfType = el.getAttribute("data-cf-type");
        if (cfType === "boolean") {
          customValues[cfId] = Boolean(el.checked);
        } else {
          customValues[cfId] = Math.max(0, Math.min(10, Number(el.value || 0)));
        }
      });

      const avgLen = (this.state.settings && this.state.settings.cycle_average_length) || 28;
      const phase = global.EndoLogic.determineCyclePhase(cycleDay, avgLen);
      const logs = this.state.daily_logs || [];
      const existingIdx = logs.findIndex((x) => x.id === `log_${dateVal}` || x.date === dateVal);
      const existing = existingIdx >= 0 ? logs[existingIdx] : null;

      const hasUnruhigTag =
        (digestionIntensity !== null && digestionIntensity >= 6) ||
        Array.from(this.selectedDigestionTags).some((t) =>
          UNRUHIG_DIGESTION_TAGS.has(String(t).toLowerCase())
        );

      const newLog = {
        id: existing && existing.id ? existing.id : `log_${dateVal}`,
        date: dateVal,
        cycle_day: cycleDay,
        cycle_phase: phase,
        pain_score: painScore,
        inflammation_score: inflScore,
        energy_score: energyScore,
        mood_score: moodScore,
        mood_tags: Array.from(this.selectedMoodTags),
        sleep_score: sleepScore,
        sleep_hours: sleepHours,
        nutrition_tags: Array.from(this.selectedNutritionTags),
        food_items: foodItems,
        food_reaction: foodReaction,
        nutrition_note: existing && existing.nutrition_note ? existing.nutrition_note : "",
        activity_type: actType,
        activity_intensity: actIntensity,
        digestion_score: hasUnruhigTag ? "unruhig" : "normal",
        digestion_intensity: digestionIntensity,
        digestion_tags: Array.from(this.selectedDigestionTags),
        wellbeing_note: existing && existing.wellbeing_note ? existing.wellbeing_note : "",
        general_note: note,
        custom_values: customValues,
      };

      if (existingIdx >= 0) {
        logs[existingIdx] = newLog;
      } else {
        logs.push(newLog);
      }
      logs.sort((a, b) => String(a.date).localeCompare(String(b.date)));
      this.state.daily_logs = logs;
      this.selectedDate = dateVal;

      await this.persistState(`Tages-Log für ${dateVal} gespeichert.`);
      this.renderAll();
    }

    openFlareModal() {
      const modal = document.getElementById("flare-modal");
      if (!modal) return;
      this.lastFocusedBeforeModal = document.activeElement;

      const topMeasures = new Set(
        (global.EndoLogic.summarizeMeasureEffectiveness
          ? global.EndoLogic.summarizeMeasureEffectiveness(this.state.flare_ups || [])
          : []
        )
          .filter((m) => m.strong_count > 0)
          .slice(0, 3)
          .map((m) => m.measure)
      );

      this.renderTagSelector("flare-locations-cloud", FLARE_LOCATIONS, this.selectedFlareLocations);
      this.renderTagSelector(
        "flare-measures-cloud",
        FLARE_MEASURES,
        this.selectedFlareMeasures,
        topMeasures
      );
      this.renderFlareMeasureRatings();
      this.renderModalRecipesPreview();
      this.updateSliderBadges();
      modal.classList.add("open");

      const closeBtn = document.getElementById("btn-close-flare-modal");
      if (closeBtn) closeBtn.focus();
    }

    closeFlareModal() {
      const modal = document.getElementById("flare-modal");
      if (modal) modal.classList.remove("open");
      if (this.lastFocusedBeforeModal && typeof this.lastFocusedBeforeModal.focus === "function") {
        this.lastFocusedBeforeModal.focus();
        this.lastFocusedBeforeModal = null;
      }
    }

    renderFlareMeasureRatings() {
      const container = document.getElementById("flare-measure-ratings");
      if (!container) return;
      const selected = Array.from(this.selectedFlareMeasures);
      if (!selected.length) {
        container.innerHTML = `<p style="font-size:0.78rem;color:#B8AEA2;">Wähle oben eine Maßnahme aus, um bei Bedarf kurz die Entlastung festzuhalten.</p>`;
        return;
      }

      container.innerHTML = selected
        .map((m) => {
          const curRating = this.currentMeasureRatings[m] || "some";
          const buttons = ["none", "some", "strong"]
            .map((key) => {
              const isAct = curRating === key;
              return `<button type="button" class="rating-btn ${isAct ? "active" : ""}" data-rate-measure="${global.EndoCharts.escapeHtml(m)}" data-rate-value="${key}" aria-pressed="${isAct}">${RATING_LABELS[key]}</button>`;
            })
            .join("");
          return `
            <div class="rating-row">
              <span style="font-size:0.82rem;font-weight:600;color:#F5F1E8;">${global.EndoCharts.escapeHtml(m)}</span>
              <div class="rating-group">${buttons}</div>
            </div>`;
        })
        .join("");

      container.querySelectorAll("[data-rate-measure]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const measure = btn.getAttribute("data-rate-measure");
          const val = btn.getAttribute("data-rate-value");
          this.currentMeasureRatings[measure] = val;
          this.renderFlareMeasureRatings();
        });
      });
    }

    renderModalRecipesPreview() {
      const container = document.getElementById("modal-recipes-preview");
      if (!container) return;
      const recipes = (this.state.flare_recipes || []).slice(0, 4);
      if (!recipes.length) {
        container.innerHTML = `Noch keine schnellen Gerichte in der Schub-Küche gespeichert.`;
        return;
      }
      container.innerHTML = recipes
        .map(
          (r) =>
            `<div style="margin-bottom:6px;"><strong>${global.EndoCharts.escapeHtml(r.title)}</strong> (${global.EndoCharts.escapeHtml(r.prep_minutes || 5)} Min): ${global.EndoCharts.escapeHtml(r.notes || "")}</div>`
        )
        .join("");
    }

    async saveFlareEpisode(event) {
      if (event) event.preventDefault();
      const initPain = Number(document.getElementById("flare-init-pain").value || 7);
      const peakPain = Number(document.getElementById("flare-peak-pain").value || 8);
      const notes = document.getElementById("flare-notes").value.trim();
      const nowIso = new Date().toISOString().replace(/\.\d+Z$/, "Z");

      const ratings = {};
      this.selectedFlareMeasures.forEach((m) => {
        ratings[m] = this.currentMeasureRatings[m] || "some";
      });

      const flare = {
        id: `flare_${global.EndoLogic.getLocalIsoDate()}_${Date.now().toString().slice(-4)}`,
        start_timestamp: nowIso,
        end_timestamp: nowIso,
        initial_pain_score: initPain,
        peak_pain_score: Math.max(initPain, peakPain),
        body_locations: Array.from(this.selectedFlareLocations),
        applied_measures: Array.from(this.selectedFlareMeasures),
        measure_ratings: ratings,
        notes: notes || "Akuter Schub über 1-Tap Notfall-Modus protokolliert.",
      };

      this.state.flare_ups = [flare, ...(this.state.flare_ups || [])];
      await this.persistState("Akut-Schub inklusive Wirkungs-Check gespeichert.");
      this.closeFlareModal();
      this.renderAll();
    }

    /* ==================== TAB 2: MUSTER (FLOW & FUEL) ==================== */
    renderMusterTab() {
      const logs = this.state.daily_logs || [];
      const avgLen = (this.state.settings && this.state.settings.cycle_average_length) || 28;
      const cycleStats = global.EndoLogic.calculateCycleStats(logs, avgLen);

      global.EndoCharts.renderAnnualHeatmap(
        document.getElementById("heatmap-grid"),
        logs,
        (clickedIso) => {
          this.loadDateIntoForm(clickedIso);
          this.switchTab("heute");
          this.showToast(`Day ${clickedIso} loaded into check-in.`);
        }
      );

      const correlations = global.EndoLogic.analyzeLagCorrelations(logs, 3);
      const corrContainer = document.getElementById("correlations-list");
      if (corrContainer) {
        const topCorr = correlations.slice(0, 8);
        if (!topCorr.length) {
          corrContainer.innerHTML = `<p class="card-subtitle">Not enough data points yet (at least 3 occurrences per tag needed).</p>`;
        } else {
          corrContainer.innerHTML = topCorr
            .map((c) => {
              const pDelta = c.pain_delta;
              const iDelta = c.inflammation_delta;
              const isAlert = pDelta >= 1.2 || iDelta >= 1.2;
              const isGood = pDelta <= -0.8 && iDelta <= -0.8;
              const badgeClass = isAlert ? "badge-red" : isGood ? "badge-green" : "";
              const moodPill =
                c.mood_delta !== null && c.mood_delta !== undefined && Math.abs(c.mood_delta) >= 0.4
                  ? `<div style="margin-top:4px;"><span class="badge">Mood ${c.mood_delta >= 0 ? "+" : ""}${Number(c.mood_delta).toFixed(1)}</span></div>`
                  : "";
              return `
                <div class="list-row">
                  <div>
                    <div class="list-row-title">
                      ${global.EndoCharts.escapeHtml(c.tag)}
                      <span class="badge" style="margin-left:6px;">${global.EndoCharts.escapeHtml(c.offset_label)}</span>
                      <span class="badge" style="margin-left:4px;">n=${c.n}</span>
                    </div>
                    <div class="list-row-meta">${global.EndoCharts.escapeHtml(c.neutral_hint)}</div>
                  </div>
                  <div style="text-align:right;white-space:nowrap;">
                    <span class="badge ${badgeClass}">Pain ${pDelta >= 0 ? "+" : ""}${pDelta.toFixed(1)}</span>
                    <div style="margin-top:4px;">
                      <span class="badge ${badgeClass}">Infl. ${iDelta >= 0 ? "+" : ""}${iDelta.toFixed(1)}</span>
                    </div>
                    ${moodPill}
                  </div>
                </div>`;
            })
            .join("");
        }
      }

      this.renderNeutralAlternatives(correlations);
      this.renderPacingAndMeasures();
      this.renderTrainingSection(cycleStats);
      this.renderAmpelSection();
      this.renderRecipesSection(cycleStats);
      this.renderExperimentsSection();
    }

    renderNeutralAlternatives(correlations) {
      const container = document.getElementById("neutral-alternatives-list");
      if (!container || !global.EndoLogic.suggestNeutralAlternatives) return;
      const alts = global.EndoLogic.suggestNeutralAlternatives(
        correlations,
        this.state.ampel_items || [],
        this.lang
      );
      if (!alts.length) {
        container.innerHTML = `<p class="card-subtitle">No strong trigger or coffee pattern detected yet. Keep logging to uncover neutral experiment ideas.</p>`;
        return;
      }
      container.innerHTML = alts
        .map(
          (item, idx) => `
          <div class="neutral-alt-box" style="margin-top:0;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
              <div>
                <div class="list-row-title">${global.EndoCharts.escapeHtml(item.trigger || item.group || "Pattern")}</div>
                <div class="list-row-meta" style="margin-top:4px;">${global.EndoCharts.escapeHtml(item.observation)}</div>
              </div>
              <button type="button" class="btn btn-sm btn-ghost" data-alt-exp="${idx}">Test as Experiment</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
              ${(item.alternatives || [])
                .map((opt) => `<span class="badge">${global.EndoCharts.escapeHtml(opt)}</span>`)
                .join("")}
            </div>
          </div>`
        )
        .join("");

      container.querySelectorAll("[data-alt-exp]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.getAttribute("data-alt-exp"));
          const chosen = alts[idx];
          if (!chosen) return;
          const titleEl = document.getElementById("exp-title");
          const startEl = document.getElementById("exp-start");
          const hypoEl = document.getElementById("exp-hypothesis");
          if (titleEl) {
            titleEl.value = `Test: ${(chosen.alternatives || [chosen.trigger])[0]}`;
          }
          if (startEl && !startEl.value) {
            startEl.value = global.EndoLogic.getLocalIsoDate();
          }
          if (hypoEl) {
            hypoEl.value = chosen.experiment_idea || chosen.observation || "";
          }
          if (titleEl) titleEl.focus();
          this.showToast("Experiment form prefilled below.");
        });
      });
    }

    renderTrainingSection(cycleStats) {
      const bannerEl = document.getElementById("training-recommendation-banner");
      const listEl = document.getElementById("training-sessions-list");
      if (!bannerEl && !listEl) return;

      const logs = (this.state.daily_logs || [])
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const latestLog = logs.length ? logs[logs.length - 1] : null;
      const pacing = global.EndoLogic.analyzePacingPatterns
        ? global.EndoLogic.analyzePacingPatterns(logs, 3)
        : null;
      const sessions = this.state.training_sessions || [];
      const rec = global.EndoLogic.recommendPhaseTraining
        ? global.EndoLogic.recommendPhaseTraining(sessions, cycleStats, latestLog, pacing)
        : null;
      const ps =
        rec && Array.isArray(rec.recommended_sessions) && rec.recommended_sessions.length
          ? rec.recommended_sessions[0]
          : null;

      if (bannerEl && rec && ps) {
        const pTitle = this._locField(ps, "title");
        const pDesc = this._locField(ps, "description");
        const targetPhase = rec.target_phase || rec.current_phase || "luteal";
        const noticeBox = rec.safety_downgrade
          ? `<div class="conflict-banner" style="margin-bottom:8px;">Restorative Downgrade: High pain or low energy check-in detected. Gentle recovery prioritized today.</div>`
          : "";
        bannerEl.innerHTML = `
          ${noticeBox}
          <div class="training-card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
              <div>
                <div class="today-preview-label">Today's Match (${global.EndoCharts.escapeHtml(targetPhase)})</div>
                <div class="list-row-title">${global.EndoCharts.escapeHtml(pTitle)}</div>
                <div class="list-row-meta" style="margin-top:4px;">${global.EndoCharts.escapeHtml(pDesc)}</div>
                <div class="list-row-meta" style="margin-top:4px;">${global.EndoCharts.escapeHtml(rec.reason || "")}</div>
              </div>
              <button type="button" class="btn btn-sm btn-primary" id="btn-apply-training-log">Use in Today's Log</button>
            </div>
          </div>
        `;
        const applyBtn = document.getElementById("btn-apply-training-log");
        if (applyBtn) {
          applyBtn.addEventListener("click", () => {
            const actTypeInput = document.getElementById("log-activity-type");
            const actIntInput = document.getElementById("log-activity-intensity");
            if (actTypeInput) actTypeInput.value = pTitle;
            if (actIntInput) {
              actIntInput.value = ps.intensity === "moderat" ? "moderat" : "mild";
            }
            this.switchTab("heute");
            this.showToast(`Applied "${pTitle}" to Today's Log.`);
          });
        }
      } else if (bannerEl) {
        bannerEl.innerHTML = `<p class="card-subtitle">Add a training session below to activate phase matching.</p>`;
      }

      if (listEl) {
        listEl.innerHTML = sessions.length
          ? sessions
              .map((s) => {
                const sTitle = this._locField(s, "title");
                const sDesc = this._locField(s, "description");
                return `
                  <div class="list-row">
                    <div>
                      <div class="list-row-title">
                        ${global.EndoCharts.escapeHtml(sTitle)}
                        <span class="badge" style="margin-left:6px;">${global.EndoCharts.escapeHtml(s.phase)}</span>
                        <span class="badge badge-green" style="margin-left:4px;">${global.EndoCharts.escapeHtml(s.duration_min || 25)} Min</span>
                      </div>
                      <div class="list-row-meta">${global.EndoCharts.escapeHtml(s.style || "Low-Impact")}${s.focus_area ? ` | ${global.EndoCharts.escapeHtml(s.focus_area)}` : ""}${sDesc ? ` | ${global.EndoCharts.escapeHtml(sDesc)}` : ""}</div>
                    </div>
                    <button type="button" class="btn btn-sm btn-ghost" data-del-training="${global.EndoCharts.escapeHtml(s.id)}" aria-label="Remove session">&times;</button>
                  </div>`;
              })
              .join("")
          : `<p class="card-subtitle">No training sessions yet.</p>`;

        listEl.querySelectorAll("[data-del-training]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-del-training");
            this.state.training_sessions = (this.state.training_sessions || []).filter(
              (x) => x.id !== id
            );
            await this.persistState("Training session removed.");
            this.renderMusterTab();
          });
        });
      }
    }

    renderPacingAndMeasures() {
      const pacingBox = document.getElementById("pacing-summary-box");
      if (pacingBox && global.EndoLogic.analyzePacingPatterns) {
        const pacing = global.EndoLogic.analyzePacingPatterns(this.state.daily_logs || [], 3);
        pacingBox.textContent = pacing.neutral_hint;
      }

      const measureList = document.getElementById("measure-effectiveness-list");
      if (measureList && global.EndoLogic.summarizeMeasureEffectiveness) {
        const stats = global.EndoLogic.summarizeMeasureEffectiveness(this.state.flare_ups || []);
        measureList.innerHTML = stats.length
          ? stats
              .map((m) => {
                const pct = Math.round((m.helpful_rate || 0) * 100);
                const badgeCls = pct >= 70 ? "badge-green" : pct >= 40 ? "badge-yellow" : "";
                return `
                  <div class="list-row">
                    <div>
                      <div class="list-row-title">${global.EndoCharts.escapeHtml(m.measure)}</div>
                      <div class="list-row-meta">${global.EndoCharts.escapeHtml(m.summary_text)}</div>
                    </div>
                    <span class="badge ${badgeCls}">${pct}% entlastend (n=${m.total_rated})</span>
                  </div>`;
              })
              .join("")
          : `<p class="card-subtitle">Noch keine bewerteten Akut-Maßnahmen vorhanden.</p>`;
      }
    }

    renderAmpelSection() {
      const container = document.getElementById("ampel-list");
      if (!container) return;
      const items = (this.state.ampel_items || []).filter((item) => {
        if (this.ampelFilter !== "all" && item.status !== this.ampelFilter) return false;
        if (this.ampelSearch) {
          const q = this.ampelSearch.toLowerCase();
          return (
            String(item.name || "").toLowerCase().includes(q) ||
            String(item.notes || "").toLowerCase().includes(q)
          );
        }
        return true;
      });

      const statusMeta = {
        green: { label: "Grün (Gut verträglich)", cls: "badge-green" },
        yellow: { label: "Gelb (Zyklusabhängig)", cls: "badge-yellow" },
        red: { label: "Rot (Häufiger Trigger)", cls: "badge-red" },
      };

      if (!items.length) {
        container.innerHTML = `<p class="card-subtitle">Keine passenden Einträge in der Ampel-Liste.</p>`;
        return;
      }

      container.innerHTML = items
        .map((item) => {
          const meta = statusMeta[item.status] || statusMeta.green;
          const catLabel = item.category === "activity" ? "Aktivität" : "Ernährung";
          return `
            <div class="list-row">
              <div>
                <div class="list-row-title">${global.EndoCharts.escapeHtml(item.name)} <span class="badge">${catLabel}</span></div>
                <div class="list-row-meta">${global.EndoCharts.escapeHtml(item.notes)}</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="badge ${meta.cls}">${meta.label}</span>
                <button type="button" class="btn btn-sm btn-ghost" data-del-ampel="${global.EndoCharts.escapeHtml(item.id)}" aria-label="Ampel-Eintrag ${global.EndoCharts.escapeHtml(item.name)} entfernen">&times;</button>
              </div>
            </div>`;
        })
        .join("");

      container.querySelectorAll("[data-del-ampel]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-del-ampel");
          this.state.ampel_items = (this.state.ampel_items || []).filter((x) => x.id !== id);
          await this.persistState("Ampel-Eintrag entfernt.");
          this.renderAmpelSection();
        });
      });
    }

    renderRecipesSection(cycleStats = null) {
      const container = document.getElementById("recipes-list");
      if (!container) return;
      const stats =
        cycleStats ||
        global.EndoLogic.calculateCycleStats(
          this.state.daily_logs || [],
          (this.state.settings && this.state.settings.cycle_average_length) || 28
        );
      const rawRecipes = this.state.flare_recipes || [];
      const recipes = global.EndoLogic.filterAndAnnotateRecipes
        ? global.EndoLogic.filterAndAnnotateRecipes(
            rawRecipes,
            this.state.ampel_items || [],
            stats.current_phase,
            this.hideRedRecipeConflicts
          )
        : rawRecipes;

      container.innerHTML = recipes.length
        ? recipes
            .map((r) => {
              const rTitle = this._locField(r, "title");
              const rNotes = this._locField(r, "notes");
              const proteinBadge =
                r.protein_g !== null && r.protein_g !== undefined
                  ? `<span class="protein-badge" style="margin-left:4px;">${global.EndoCharts.escapeHtml(r.protein_g)} g Protein</span>`
                  : "";
              const phaseMatchBadge = r.phase_match
                ? `<span class="badge badge-green" style="margin-left:4px;">Phase Fit</span>`
                : "";
              const hasRedConflict = r.ampel_status === "red_conflict";
              const conflicts = Array.isArray(r.conflicting_ampel_items)
                ? r.conflicting_ampel_items
                : [];
              const conflictBanner = hasRedConflict
                ? `<div class="conflict-banner">Red Traffic Light Check: Matches "${global.EndoCharts.escapeHtml(conflicts.join(", "))}" from your red list.</div>`
                : "";
              return `
                <div class="list-row" style="flex-direction:column;align-items:stretch;">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                    <div>
                      <div class="list-row-title">
                        ${global.EndoCharts.escapeHtml(rTitle)}
                        <span class="badge" style="margin-left:6px;">${global.EndoCharts.escapeHtml(r.prep_minutes || 5)} Min</span>
                        ${proteinBadge}
                        ${phaseMatchBadge}
                      </div>
                      <div class="list-row-meta" style="margin-top:4px;">${global.EndoCharts.escapeHtml(r.cycle_phase_hint || "All Phases")} | ${global.EndoCharts.escapeHtml(rNotes)}</div>
                    </div>
                    <button type="button" class="btn btn-sm btn-ghost" data-del-recipe="${global.EndoCharts.escapeHtml(r.id)}" aria-label="Remove dish ${global.EndoCharts.escapeHtml(rTitle)}">&times;</button>
                  </div>
                  ${conflictBanner}
                </div>`;
            })
            .join("")
        : `<p class="card-subtitle">No matching dishes right now.</p>`;

      container.querySelectorAll("[data-del-recipe]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-del-recipe");
          this.state.flare_recipes = (this.state.flare_recipes || []).filter((x) => x.id !== id);
          await this.persistState("Dish removed from kitchen.");
          this.renderRecipesSection();
        });
      });
    }

    renderExperimentsSection() {
      const container = document.getElementById("experiments-list");
      if (!container) return;
      const logs = this.state.daily_logs || [];
      const exps = (this.state.self_experiments || []).map((e) =>
        global.EndoLogic.evaluateExperiment(e, logs)
      );

      if (!exps.length) {
        container.innerHTML = `<p class="card-subtitle">Noch keine Selbst-Experimente angelegt.</p>`;
        return;
      }

      container.innerHTML = exps
        .map((exp) => {
          const d = exp.deltas || { pain_delta: 0, inflammation_delta: 0, energy_delta: 0 };
          const b = exp.baseline_metrics || { avg_pain: 0, avg_inflammation: 0, avg_energy: 0 };
          const m = exp.experiment_metrics || { avg_pain: 0, avg_inflammation: 0, avg_energy: 0 };
          const statusBadge =
            exp.status === "completed"
              ? `<span class="badge badge-green">Abgeschlossen</span>`
              : `<span class="badge badge-accent">Aktiv</span>`;
          const finishBtn =
            exp.status !== "completed"
              ? `<button type="button" class="btn btn-sm btn-ghost" data-complete-exp="${global.EndoCharts.escapeHtml(exp.id)}" aria-label="Experiment ${global.EndoCharts.escapeHtml(exp.title)} abschließen">Abschließen</button>`
              : "";
          return `
            <div class="card-subtle" style="margin-bottom:10px;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
                <div>
                  <div class="list-row-title">${global.EndoCharts.escapeHtml(exp.title)}</div>
                  <div class="list-row-meta">${global.EndoCharts.escapeHtml(exp.start_date)} bis ${global.EndoCharts.escapeHtml(exp.end_date || "laufend")} (${exp.duration_days || 1} Tage)</div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  ${statusBadge}
                  ${finishBtn}
                  <button type="button" class="btn btn-sm btn-ghost" data-del-exp="${global.EndoCharts.escapeHtml(exp.id)}" aria-label="Experiment ${global.EndoCharts.escapeHtml(exp.title)} löschen">&times;</button>
                </div>
              </div>
              <p class="list-row-meta" style="margin-top:6px;">${global.EndoCharts.escapeHtml(exp.target_hypothesis || "")}</p>
              <div class="kpi-grid" style="margin-top:10px;">
                <div class="kpi-box">
                  <div class="kpi-value" style="font-size:1rem;">${Number(b.avg_pain).toFixed(1)} &rarr; ${Number(m.avg_pain).toFixed(1)}</div>
                  <div class="kpi-label">Schmerz (${d.pain_delta >= 0 ? "+" : ""}${Number(d.pain_delta).toFixed(1)})</div>
                </div>
                <div class="kpi-box">
                  <div class="kpi-value" style="font-size:1rem;">${Number(b.avg_inflammation).toFixed(1)} &rarr; ${Number(m.avg_inflammation).toFixed(1)}</div>
                  <div class="kpi-label">Entzündung (${d.inflammation_delta >= 0 ? "+" : ""}${Number(d.inflammation_delta).toFixed(1)})</div>
                </div>
                <div class="kpi-box">
                  <div class="kpi-value" style="font-size:1rem;">${Number(b.avg_energy).toFixed(1)} &rarr; ${Number(m.avg_energy).toFixed(1)}</div>
                  <div class="kpi-label">Energie (${d.energy_delta >= 0 ? "+" : ""}${Number(d.energy_delta).toFixed(1)})</div>
                </div>
              </div>
            </div>`;
        })
        .join("");

      container.querySelectorAll("[data-complete-exp]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-complete-exp");
          const found = (this.state.self_experiments || []).find((x) => x.id === id);
          if (found) {
            found.status = "completed";
            found.end_date = global.EndoLogic.getLocalIsoDate();
            await this.persistState("Experiment als abgeschlossen markiert.");
            this.renderAll();
          }
        });
      });

      container.querySelectorAll("[data-del-exp]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-del-exp");
          this.state.self_experiments = (this.state.self_experiments || []).filter(
            (x) => x.id !== id
          );
          await this.persistState("Selbst-Experiment gelöscht.");
          this.renderAll();
        });
      });
    }

    /* ==================== TAB 3: TRESOR ==================== */
    renderTresorTab() {
      const labs = this.state.lab_entries || [];
      const params = Array.from(
        new Set(["CRP", "Ferritin", "Vitamin D", ...labs.map((x) => x.parameter)])
      );
      if (!params.includes(this.selectedLabParam)) {
        this.selectedLabParam = params[0] || "CRP";
      }

      const paramBar = document.getElementById("lab-param-bar");
      if (paramBar) {
        paramBar.innerHTML = params
          .map(
            (p) =>
              `<button type="button" class="seg-btn ${p === this.selectedLabParam ? "active" : ""}" aria-pressed="${p === this.selectedLabParam}" data-lab-param="${global.EndoCharts.escapeHtml(p)}">${global.EndoCharts.escapeHtml(p)}</button>`
          )
          .join("");
        paramBar.querySelectorAll("[data-lab-param]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this.selectedLabParam = btn.getAttribute("data-lab-param");
            this.renderTresorTab();
          });
        });
      }

      global.EndoCharts.renderLabCanvas(
        document.getElementById("lab-chart-canvas"),
        labs,
        this.selectedLabParam
      );

      const labList = document.getElementById("lab-entries-list");
      if (labList) {
        const sortedLabs = labs
          .slice()
          .sort((a, b) => String(b.date).localeCompare(String(a.date)));
        labList.innerHTML = sortedLabs
          .map(
            (l) => `
            <div class="list-row">
              <div>
                <div class="list-row-title">${global.EndoCharts.escapeHtml(l.parameter)}: ${global.EndoCharts.escapeHtml(l.value)} ${global.EndoCharts.escapeHtml(l.unit)}</div>
                <div class="list-row-meta">${global.EndoCharts.escapeHtml(l.date)} | Referenz: ${global.EndoCharts.escapeHtml(l.reference_range || "-")} | ${global.EndoCharts.escapeHtml(l.notes || "")}</div>
              </div>
              <button type="button" class="btn btn-sm btn-ghost" data-del-lab="${global.EndoCharts.escapeHtml(l.id)}" aria-label="Laborwert ${global.EndoCharts.escapeHtml(l.parameter)} vom ${global.EndoCharts.escapeHtml(l.date)} löschen">&times;</button>
            </div>`
          )
          .join("");

        labList.querySelectorAll("[data-del-lab]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-del-lab");
            this.state.lab_entries = (this.state.lab_entries || []).filter((x) => x.id !== id);
            await this.persistState("Laborwert entfernt.");
            this.renderTresorTab();
          });
        });
      }

      const notesList = document.getElementById("medical-notes-list");
      if (notesList) {
        const notes = (this.state.medical_notes || [])
          .slice()
          .sort((a, b) => String(b.date).localeCompare(String(a.date)));
        notesList.innerHTML = notes.length
          ? notes
              .map(
                (n) => `
              <div class="list-row">
                <div>
                  <div class="list-row-title">${global.EndoCharts.escapeHtml(n.doctor_type)} <span class="badge">${global.EndoCharts.escapeHtml(n.date)}</span></div>
                  <div class="list-row-meta">${global.EndoCharts.escapeHtml(n.summary)}</div>
                </div>
                <button type="button" class="btn btn-sm btn-ghost" data-del-note="${global.EndoCharts.escapeHtml(n.id)}" aria-label="Befund ${global.EndoCharts.escapeHtml(n.doctor_type)} vom ${global.EndoCharts.escapeHtml(n.date)} löschen">&times;</button>
              </div>`
              )
              .join("")
          : `<p class="card-subtitle">Keine Befunde hinterlegt.</p>`;

        notesList.querySelectorAll("[data-del-note]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-del-note");
            this.state.medical_notes = (this.state.medical_notes || []).filter((x) => x.id !== id);
            await this.persistState("Befund entfernt.");
            this.renderTresorTab();
          });
        });
      }

      const qList = document.getElementById("doctor-questions-list");
      if (qList) {
        const questions = this.state.doctor_questions || [];
        qList.innerHTML = questions.length
          ? questions
              .map((q) => {
                const hubTag = q.source_card_id
                  ? `<span class="badge badge-green" style="margin-left:6px;">Knowledge Hub${q.category ? `: ${global.EndoCharts.escapeHtml(q.category)}` : ""}</span>`
                  : "";
                return `
                  <div class="list-row">
                    <label style="display:flex;align-items:flex-start;gap:10px;cursor:pointer;flex:1;">
                      <input type="checkbox" data-toggle-question="${global.EndoCharts.escapeHtml(q.id)}" ${q.is_resolved ? "checked" : ""} style="margin-top:3px;width:18px;height:18px;accent-color:var(--primary-accent);" />
                      <div>
                        <div class="list-row-title" style="${q.is_resolved ? "text-decoration:line-through;color:var(--text-muted);" : ""}">
                          ${global.EndoCharts.escapeHtml(q.question)}
                          ${hubTag}
                        </div>
                        <div class="list-row-meta">${global.EndoCharts.escapeHtml(q.created_date || "-")}</div>
                      </div>
                    </label>
                    <button type="button" class="btn btn-sm btn-ghost" data-del-question="${global.EndoCharts.escapeHtml(q.id)}" aria-label="Delete question">&times;</button>
                  </div>`;
              })
              .join("")
          : `<p class="card-subtitle">No questions in your checklist yet.</p>`;

        qList.querySelectorAll("[data-toggle-question]").forEach((chk) => {
          chk.addEventListener("change", async () => {
            const id = chk.getAttribute("data-toggle-question");
            const found = (this.state.doctor_questions || []).find((x) => x.id === id);
            if (found) {
              found.is_resolved = Boolean(chk.checked);
              await this.persistState();
              this.renderAll();
            }
          });
        });

        qList.querySelectorAll("[data-del-question]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-del-question");
            this.state.doctor_questions = (this.state.doctor_questions || []).filter(
              (x) => x.id !== id
            );
            await this.persistState("Question removed.");
            this.renderAll();
          });
        });
      }

      const appContainer = document.getElementById("appointments-list");
      if (appContainer) {
        const profiles = this.state.appointment_profiles || [];
        appContainer.innerHTML = profiles.length
          ? profiles
              .map((p) => {
                const safeBooking = global.EndoCharts.sanitizeExternalUrl(p.booking_url);
                const portalBtn = safeBooking
                  ? `<a href="${global.EndoCharts.escapeHtml(safeBooking)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost">Open Link</a>`
                  : "";
                return `
                  <div class="list-row">
                    <div>
                      <div class="list-row-title">${global.EndoCharts.escapeHtml(p.service_name)}</div>
                      <div class="list-row-meta">ZIP ${global.EndoCharts.escapeHtml(p.zip_code)} | ${global.EndoCharts.escapeHtml(p.radius_km)} km</div>
                    </div>
                    <div style="display:flex;gap:6px;align-items:center;">
                      ${portalBtn}
                      <button type="button" class="btn btn-sm btn-ghost" data-del-profile="${global.EndoCharts.escapeHtml(p.id)}" aria-label="Remove appointment profile">&times;</button>
                    </div>
                  </div>`;
              })
              .join("")
          : `<p class="card-subtitle">No care or appointment links saved yet.</p>`;

        appContainer.querySelectorAll("[data-del-profile]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-del-profile");
            this.state.appointment_profiles = (this.state.appointment_profiles || []).filter(
              (x) => x.id !== id
            );
            await this.persistState("Appointment profile removed.");
            this.renderTresorTab();
          });
        });
      }
    }

    /* ==================== TAB 4: RADAR (KNOWLEDGE HUB & STUDIES) ==================== */
    renderRadarTab() {
      this.renderKnowledgeHub();
      this.renderStudiesSection();
    }

    renderKnowledgeHub() {
      const cards = this.state.knowledge_cards || [];
      const logs = this.state.daily_logs || [];
      const labs = this.state.lab_entries || [];
      const avgLen = (this.state.settings && this.state.settings.cycle_average_length) || 28;
      const cycleStats = global.EndoLogic.calculateCycleStats(logs, avgLen);
      const correlations = global.EndoLogic.analyzeLagCorrelations(logs, 3);
      const existingQuestions = this.state.doctor_questions || [];

      const catBar = document.getElementById("knowledge-category-bar");
      if (catBar) {
        catBar.innerHTML = KNOWLEDGE_CATEGORIES.map((cat) => {
          const isAct = this.knowledgeCategory === cat;
          const label = cat === "all" ? this._t("all_categories") : this._t(`cat_${cat}`, cat);
          return `<button type="button" class="seg-btn ${isAct ? "active" : ""}" aria-pressed="${isAct}" data-k-cat="${cat}">${global.EndoCharts.escapeHtml(label)}</button>`;
        }).join("");

        catBar.querySelectorAll("[data-k-cat]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this.knowledgeCategory = btn.getAttribute("data-k-cat");
            this.renderKnowledgeHub();
          });
        });
      }

      const renderCardHtml = (c, isContextual) => {
        const title = this._locField(c, "title");
        const summary = this._locField(c, "summary");
        const askDoctor = this._locField(c, "doctor_question_prompt");
        const catLabel = this._t(`cat_${c.category}`, c.category || "cycle");
        const safeUrl = global.EndoCharts.sanitizeExternalUrl(c.source_url);
        const alreadyAdopted = existingQuestions.some((q) => q.source_card_id === c.id);

        const matchBadges = isContextual && Array.isArray(c.match_reasons)
          ? c.match_reasons
              .map((r) => `<span class="badge badge-yellow">${global.EndoCharts.escapeHtml(r)}</span>`)
              .join(" ")
          : "";

        const sourceHtml = safeUrl
          ? `<div class="source-box">
               <strong>${global.EndoCharts.escapeHtml(this._t("source_label"))}:</strong>
               <a href="${global.EndoCharts.escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${global.EndoCharts.escapeHtml(c.source_label || safeUrl)}</a>
             </div>`
          : `<div class="source-box"><strong>${global.EndoCharts.escapeHtml(this._t("source_label"))}:</strong> ${global.EndoCharts.escapeHtml(c.source_label || "-")}</div>`;

        const doctorBox = askDoctor
          ? `<div class="ask-doctor-box">
               <div style="font-size:0.82rem;"><strong>${global.EndoCharts.escapeHtml(this._t("ask_doctor_label"))}:</strong> ${global.EndoCharts.escapeHtml(askDoctor)}</div>
               <div>
                 <button type="button" class="btn btn-sm ${alreadyAdopted ? "btn-ghost" : "btn-primary"}" data-adopt-question="${global.EndoCharts.escapeHtml(c.id)}" ${alreadyAdopted ? "disabled" : ""}>
                   ${global.EndoCharts.escapeHtml(this._t(alreadyAdopted ? "btn_adopted" : "btn_adopt_question"))}
                 </button>
               </div>
             </div>`
          : "";

        return `
          <article class="knowledge-card ${isContextual ? "contextual" : ""}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <span class="badge badge-accent">${global.EndoCharts.escapeHtml(catLabel)}</span>
                ${matchBadges}
              </div>
              <span class="badge">v${global.EndoCharts.escapeHtml(c.version || "1.0")} | ${global.EndoCharts.escapeHtml(this._t("reviewed_label"))} ${global.EndoCharts.escapeHtml(c.last_reviewed_at || "-")}</span>
            </div>
            <h3 class="list-row-title" style="font-size:0.96rem;">${global.EndoCharts.escapeHtml(title)}</h3>
            <p class="list-row-meta" style="margin-top:6px;line-height:1.45;">${global.EndoCharts.escapeHtml(summary)}</p>
            ${sourceHtml}
            ${doctorBox}
          </article>`;
      };

      const ctxContainer = document.getElementById("contextual-knowledge-list");
      if (ctxContainer && global.EndoLogic.selectContextualKnowledgeCards) {
        const contextualCards = global.EndoLogic.selectContextualKnowledgeCards(
          cards,
          logs,
          labs,
          cycleStats,
          correlations,
          3
        );
        ctxContainer.innerHTML = contextualCards.length
          ? contextualCards.map((c) => renderCardHtml(c, true)).join("")
          : `<p class="card-subtitle">No contextual matches yet.</p>`;
      }

      const libContainer = document.getElementById("knowledge-cards-list");
      if (libContainer) {
        const filtered = cards.filter((c) => {
          if (c.is_archived) return false;
          if (this.knowledgeCategory !== "all" && c.category !== this.knowledgeCategory) {
            return false;
          }
          if (this.knowledgeSearch) {
            const q = this.knowledgeSearch.toLowerCase();
            const blob = `${this._locField(c, "title")} ${this._locField(c, "summary")} ${c.source_label || ""} ${(c.context_triggers || []).join(" ")}`.toLowerCase();
            return blob.includes(q);
          }
          return true;
        });

        libContainer.innerHTML = filtered.length
          ? filtered.map((c) => renderCardHtml(c, false)).join("")
          : `<p class="card-subtitle">No matching knowledge cards found.</p>`;
      }

      document.querySelectorAll("[data-adopt-question]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const cardId = btn.getAttribute("data-adopt-question");
          const card = (this.state.knowledge_cards || []).find((x) => x.id === cardId);
          if (!card) return;
          const qText = this._locField(card, "doctor_question_prompt");
          if (!qText) return;

          this.state.doctor_questions = this.state.doctor_questions || [];
          const exists = this.state.doctor_questions.some((q) => q.source_card_id === card.id);
          if (exists) {
            this.showToast("Question already in Doctor Vault.");
            return;
          }
          this.state.doctor_questions.push({
            id: `q_${Date.now()}`,
            created_date: global.EndoLogic.getLocalIsoDate(),
            question: qText,
            category: card.category || "doctor_visit",
            source_card_id: card.id,
            is_resolved: false,
          });
          await this.persistState("Added to Doctor Vault questions.");
          this.renderAll();
        });
      });
    }

    renderStudiesSection() {
      const clusterBar = document.getElementById("study-cluster-bar");
      if (clusterBar) {
        clusterBar.innerHTML = Object.keys(CLUSTER_LABELS)
          .map(
            (key) =>
              `<button type="button" class="seg-btn ${key === this.studyClusterFilter ? "active" : ""}" aria-pressed="${key === this.studyClusterFilter}" data-study-cluster="${key}">${global.EndoCharts.escapeHtml(CLUSTER_LABELS[key])}</button>`
          )
          .join("");
        clusterBar.querySelectorAll("[data-study-cluster]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this.studyClusterFilter = btn.getAttribute("data-study-cluster");
            this.renderStudiesSection();
          });
        });
      }

      const studiesContainer = document.getElementById("studies-list");
      if (studiesContainer) {
        const filtered = (this.state.studies || []).filter((s) => {
          if (this.studyClusterFilter === "bookmarked" && !s.is_bookmarked) return false;
          if (
            this.studyClusterFilter !== "all" &&
            this.studyClusterFilter !== "bookmarked" &&
            s.topic_cluster !== this.studyClusterFilter
          ) {
            return false;
          }
          if (this.studySearch) {
            const q = this.studySearch.toLowerCase();
            const text = `${s.title || ""} ${s.summary_de || ""} ${(s.matched_keywords || []).join(" ")} ${s.pmid || ""}`.toLowerCase();
            return text.includes(q);
          }
          return true;
        });

        studiesContainer.innerHTML = filtered.length
          ? filtered
              .map((s) => {
                const clusterLabel = CLUSTER_LABELS[s.topic_cluster] || s.topic_cluster || "General";
                const kwBadges = (s.matched_keywords || [])
                  .map((kw) => `<span class="badge">${global.EndoCharts.escapeHtml(kw)}</span>`)
                  .join(" ");
                const safeUrl = global.EndoCharts.sanitizeExternalUrl(s.url);
                const sourceLink = safeUrl
                  ? `<a href="${global.EndoCharts.escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost">PubMed Source &rarr;</a>`
                  : `<span class="badge">Invalid URL</span>`;
                return `
                  <div class="card-subtle" style="margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                      <div>
                        <span class="badge badge-accent">${global.EndoCharts.escapeHtml(clusterLabel)}</span>
                        <span class="badge">PMID: ${global.EndoCharts.escapeHtml(s.pmid)}</span>
                        <span class="badge">${global.EndoCharts.escapeHtml(s.pub_date)}</span>
                      </div>
                      <button type="button" class="btn btn-sm ${s.is_bookmarked ? "btn-primary" : "btn-ghost"}" aria-pressed="${Boolean(s.is_bookmarked)}" data-bookmark-study="${global.EndoCharts.escapeHtml(s.id)}">
                        ${s.is_bookmarked ? "Saved" : "Save"}
                      </button>
                    </div>
                    <div class="list-row-title" style="margin-top:8px;">${global.EndoCharts.escapeHtml(s.title)}</div>
                    <p class="list-row-meta" style="margin-top:4px;">${global.EndoCharts.escapeHtml(s.summary_de)}</p>
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:10px;">
                      <div style="display:flex;gap:4px;flex-wrap:wrap;">${kwBadges}</div>
                      ${sourceLink}
                    </div>
                  </div>`;
              })
              .join("")
          : `<p class="card-subtitle">No studies match this filter.</p>`;

        studiesContainer.querySelectorAll("[data-bookmark-study]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const id = btn.getAttribute("data-bookmark-study");
            const study = (this.state.studies || []).find((x) => x.id === id);
            if (study) {
              study.is_bookmarked = !study.is_bookmarked;
              await this.persistState();
              this.renderStudiesSection();
            }
          });
        });
      }
    }

    /* ==================== TAB 5: MEHR ==================== */
    renderMehrTab() {
      const cycleLenInput = document.getElementById("setting-cycle-length");
      if (cycleLenInput && this.state.settings) {
        cycleLenInput.value = this.state.settings.cycle_average_length || 28;
      }

      const cfList = document.getElementById("custom-fields-config-list");
      if (cfList) {
        const fields = (this.state.settings && this.state.settings.custom_fields) || [];
        cfList.innerHTML = fields.length
          ? fields
              .map(
                (f) => `
              <div class="list-row">
                <div>
                  <div class="list-row-title">${global.EndoCharts.escapeHtml(f.label)}</div>
                  <div class="list-row-meta">Typ: ${f.type === "boolean" ? "Ja / Nein" : "Skala 0 bis 10"}</div>
                </div>
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                  <input type="checkbox" data-toggle-cf="${global.EndoCharts.escapeHtml(f.id)}" ${f.enabled ? "checked" : ""} style="width:18px;height:18px;accent-color:var(--primary-accent);" />
                  <span style="font-size:0.8rem;">Aktiv</span>
                </label>
              </div>`
              )
              .join("")
          : `<p class="card-subtitle">Keine benutzerdefinierten Felder vorhanden.</p>`;

        cfList.querySelectorAll("[data-toggle-cf]").forEach((chk) => {
          chk.addEventListener("change", async () => {
            const id = chk.getAttribute("data-toggle-cf");
            const found = ((this.state.settings && this.state.settings.custom_fields) || []).find(
              (x) => x.id === id
            );
            if (found) {
              found.enabled = Boolean(chk.checked);
              await this.persistState();
              this.renderHeuteTab();
            }
          });
        });
      }

      const pinStatusEl = document.getElementById("pin-status-badge");
      if (pinStatusEl) {
        const storedHash = this.db.getStoredPinHash(this.state);
        const active = Boolean(storedHash);
        pinStatusEl.textContent = active ? "Aktiviert" : "Deaktiviert";
        pinStatusEl.className = `badge ${active ? "badge-green" : ""}`;
      }
    }

    /* ==================== EVENT BINDINGS ==================== */
    bindGlobalEvents() {
      // Bottom Tabs
      document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this.isLocked) return;
          this.switchTab(btn.getAttribute("data-tab"));
        });
      });

      // Top Bar & Subviews & Language
      document.querySelectorAll("[data-lang-select]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const lang = btn.getAttribute("data-lang-select");
          if (lang) await this.applyLanguage(lang, true);
        });
      });

      document.querySelectorAll("[data-muster-subview]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.switchMusterSubview(btn.getAttribute("data-muster-subview"));
        });
      });

      document.querySelectorAll("[data-radar-subview]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.switchRadarSubview(btn.getAttribute("data-radar-subview"));
        });
      });

      const themeBtn = document.getElementById("btn-theme-toggle");
      if (themeBtn) {
        themeBtn.addEventListener("click", async () => {
          const cur =
            document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
          const next = cur === "dark" ? "light" : "dark";
          this.applyTheme(next);
          if (this.state && this.state.settings) {
            this.state.settings.theme_mode = next;
            await this.persistState();
          }
          if (!this.isLocked) {
            if (this.activeTab === "heute") this.renderHeuteTab();
            if (this.activeTab === "tresor") this.renderTresorTab();
          }
        });
      }

      const focusBtn = document.getElementById("btn-focus-toggle");
      if (focusBtn) {
        focusBtn.addEventListener("click", () => this.toggleFocusMode());
      }

      // Datum-Wechsel im Daily-Log laedt passenden Tag
      const logDateInput = document.getElementById("log-date");
      if (logDateInput) {
        logDateInput.addEventListener("change", () => {
          if (logDateInput.value) {
            this.loadDateIntoForm(logDateInput.value);
          }
        });
      }

      // Slider Live-Updates
      [
        "log-digestion-intensity",
        "log-pain",
        "log-infl",
        "log-energy",
        "log-mood",
        "log-sleep",
        "flare-init-pain",
        "flare-peak-pain",
      ].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener("input", () => this.updateSliderBadges());
      });

      // Daily Log Formular
      const logForm = document.getElementById("daily-log-form");
      if (logForm) {
        logForm.addEventListener("submit", (e) => this.saveDailyLogFromForm(e));
      }

      // Eigenen Tag zu Ernaehrung hinzufuegen
      const addTagBtn = document.getElementById("btn-add-custom-tag");
      if (addTagBtn) {
        addTagBtn.addEventListener("click", () => {
          const inp = document.getElementById("input-custom-tag");
          if (!inp || !inp.value.trim()) return;
          const t = inp.value.trim().toLowerCase();
          this.selectedNutritionTags.add(t);
          inp.value = "";
          this.renderTagSelector(
            "nutrition-tag-cloud",
            NUTRITION_PRESET_TAGS,
            this.selectedNutritionTags
          );
        });
      }

      // Flare-Up Modal + Escape + Backdrop Close
      const openFlareBtn = document.getElementById("btn-open-flare-modal");
      if (openFlareBtn) openFlareBtn.addEventListener("click", () => this.openFlareModal());
      const closeFlareBtn = document.getElementById("btn-close-flare-modal");
      if (closeFlareBtn) closeFlareBtn.addEventListener("click", () => this.closeFlareModal());

      const flareModal = document.getElementById("flare-modal");
      if (flareModal) {
        flareModal.addEventListener("click", (e) => {
          if (e.target === flareModal) this.closeFlareModal();
        });
      }
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          const fm = document.getElementById("flare-modal");
          if (fm && fm.classList.contains("open")) {
            this.closeFlareModal();
          }
        }
      });

      const flareForm = document.getElementById("flare-up-form");
      if (flareForm) flareForm.addEventListener("submit", (e) => this.saveFlareEpisode(e));

      // Ampel Filter & Suche & Formular
      document.querySelectorAll("[data-ampel-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.ampelFilter = btn.getAttribute("data-ampel-filter");
          document.querySelectorAll("[data-ampel-filter]").forEach((b) => {
            const act = b === btn;
            b.classList.toggle("active", act);
            b.setAttribute("aria-pressed", String(act));
          });
          this.renderAmpelSection();
        });
      });

      const ampelSearchInput = document.getElementById("ampel-search-input");
      if (ampelSearchInput) {
        ampelSearchInput.addEventListener("input", () => {
          this.ampelSearch = ampelSearchInput.value.trim();
          this.renderAmpelSection();
        });
      }

      const ampelForm = document.getElementById("ampel-add-form");
      if (ampelForm) {
        ampelForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const name = document.getElementById("ampel-name").value.trim();
          if (!name) return;
          const category = document.getElementById("ampel-category").value;
          const status = document.getElementById("ampel-status").value;
          const notes = document.getElementById("ampel-notes").value.trim();
          this.state.ampel_items = this.state.ampel_items || [];
          this.state.ampel_items.unshift({
            id: `amp_${Date.now()}`,
            category,
            name,
            status,
            notes,
          });
          ampelForm.reset();
          await this.persistState("Ampel-Eintrag hinzugefügt.");
          this.renderAmpelSection();
        });
      }

      // Low-Impact Training Formular
      const trainingForm = document.getElementById("training-add-form");
      if (trainingForm) {
        trainingForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const title = document.getElementById("tr-title").value.trim();
          if (!title) return;
          const phase = document.getElementById("tr-phase").value || "luteal";
          const style = document.getElementById("tr-style").value.trim() || "Low-Impact";
          const durationMinutes = Math.max(
            5,
            Math.min(180, Number(document.getElementById("tr-duration").value || 25))
          );
          const intensity = document.getElementById("tr-intensity").value || "mild";
          const notes = document.getElementById("tr-notes").value.trim();
          this.state.training_sessions = this.state.training_sessions || [];
          this.state.training_sessions.unshift({
            id: `tr_${Date.now()}`,
            phase,
            title,
            style,
            duration_min: durationMinutes,
            intensity,
            focus_area: "",
            description: notes,
            max_pain_threshold: 7,
            min_energy_threshold: 3,
          });
          trainingForm.reset();
          document.getElementById("tr-style").value = "Low-Impact";
          document.getElementById("tr-duration").value = "25";
          await this.persistState("Training session added.");
          this.renderMusterTab();
        });
      }

      // Hide red traffic light conflicts toggle
      const hideRedChk = document.getElementById("toggle-hide-red-conflicts");
      if (hideRedChk) {
        hideRedChk.addEventListener("change", () => {
          this.hideRedRecipeConflicts = Boolean(hideRedChk.checked);
          this.renderRecipesSection();
        });
      }

      // Adaptive Protein Kitchen & 5-Minuten-Schub-Kueche Formular
      const recipeForm = document.getElementById("recipe-add-form");
      if (recipeForm) {
        recipeForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const title = document.getElementById("rec-title").value.trim();
          if (!title) return;
          const prepMinutes = Math.max(
            1,
            Math.min(120, Number(document.getElementById("rec-prep").value || 8))
          );
          const proteinEl = document.getElementById("rec-protein");
          const proteinG = proteinEl && proteinEl.value !== "" ? Number(proteinEl.value) : null;
          const phaseHint = document.getElementById("rec-phase").value.trim() || "All Phases";
          const ingEl = document.getElementById("rec-ingredients");
          const ingredients = ingEl
            ? ingEl.value
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean)
            : [];
          const notes = document.getElementById("rec-notes").value.trim();
          this.state.flare_recipes = this.state.flare_recipes || [];
          this.state.flare_recipes.unshift({
            id: `rec_${Date.now()}`,
            title,
            prep_minutes: prepMinutes,
            protein_g: proteinG,
            ingredients,
            cycle_phase_hint: phaseHint,
            notes,
          });
          recipeForm.reset();
          document.getElementById("rec-prep").value = "8";
          await this.persistState("Dish saved to kitchen.");
          this.renderRecipesSection();
        });
      }

      // Selbst-Experiment Formular
      const expForm = document.getElementById("experiment-add-form");
      if (expForm) {
        expForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const title = document.getElementById("exp-title").value.trim();
          if (!title) return;
          const startDate =
            document.getElementById("exp-start").value || global.EndoLogic.getLocalIsoDate();
          const endDate = document.getElementById("exp-end").value || null;
          const hypo = document.getElementById("exp-hypothesis").value.trim();
          this.state.self_experiments = this.state.self_experiments || [];
          this.state.self_experiments.unshift({
            id: `exp_${Date.now()}`,
            title,
            target_hypothesis: hypo,
            start_date: startDate,
            end_date: endDate,
            status: endDate ? "completed" : "active",
          });
          expForm.reset();
          await this.persistState("Selbst-Experiment gespeichert.");
          this.renderMusterTab();
        });
      }

      // Tresor: Arzttermin-Dossier Drucken
      const printBtn = document.getElementById("btn-print-dossier");
      if (printBtn) {
        printBtn.addEventListener("click", () => {
          if (this.isLocked) return;
          global.EndoCharts.renderDoctorDossier(
            document.getElementById("print-dossier-root"),
            this.state
          );
          window.print();
        });
      }

      // Tresor: Laborwert Formular
      const labForm = document.getElementById("lab-add-form");
      if (labForm) {
        labForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const param = document.getElementById("lab-parameter").value.trim();
          const val = Number(document.getElementById("lab-value").value);
          if (!param || Number.isNaN(val)) return;
          const dateVal =
            document.getElementById("lab-date").value || global.EndoLogic.getLocalIsoDate();
          const unit = document.getElementById("lab-unit").value.trim();
          const ref = document.getElementById("lab-ref").value.trim();
          const notes = document.getElementById("lab-notes").value.trim();
          this.state.lab_entries = this.state.lab_entries || [];
          this.state.lab_entries.push({
            id: `lab_${Date.now()}`,
            date: dateVal,
            parameter: param,
            value: val,
            unit,
            reference_range: ref,
            notes,
          });
          this.selectedLabParam = param;
          labForm.reset();
          await this.persistState("Laborwert gespeichert.");
          this.renderTresorTab();
        });
      }

      // Tresor: Befund Formular
      const noteForm = document.getElementById("medical-note-form");
      if (noteForm) {
        noteForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const docType = document.getElementById("note-doctor-type").value.trim();
          const summary = document.getElementById("note-summary").value.trim();
          if (!docType || !summary) return;
          const dateVal =
            document.getElementById("note-date").value || global.EndoLogic.getLocalIsoDate();
          this.state.medical_notes = this.state.medical_notes || [];
          this.state.medical_notes.unshift({
            id: `doc_${Date.now()}`,
            date: dateVal,
            doctor_type: docType,
            summary,
            file_ref: null,
          });
          noteForm.reset();
          await this.persistState("Befund-Notiz gespeichert.");
          this.renderTresorTab();
        });
      }

      // Tresor: Arztfrage Formular
      const qForm = document.getElementById("question-add-form");
      if (qForm) {
        qForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const qText = document.getElementById("question-input").value.trim();
          if (!qText) return;
          this.state.doctor_questions = this.state.doctor_questions || [];
          this.state.doctor_questions.push({
            id: `q_${Date.now()}`,
            created_date: global.EndoLogic.getLocalIsoDate(),
            question: qText,
            is_resolved: false,
          });
          qForm.reset();
          await this.persistState("Frage für den Arztbesuch notiert.");
          this.renderAll();
        });
      }

      // Knowledge Hub Suche, CMS Editor & Batch Import + Studien-Suche
      const knowledgeSearchInput = document.getElementById("knowledge-search-input");
      if (knowledgeSearchInput) {
        knowledgeSearchInput.addEventListener("input", () => {
          this.knowledgeSearch = knowledgeSearchInput.value.trim();
          this.renderKnowledgeHub();
        });
      }

      const cmsForm = document.getElementById("knowledge-cms-form");
      if (cmsForm) {
        cmsForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const title = document.getElementById("cms-title").value.trim();
          const summary = document.getElementById("cms-summary").value.trim();
          const sourceTitle = document.getElementById("cms-source-title").value.trim();
          const rawUrl = document.getElementById("cms-source-url").value.trim();
          const safeUrl = global.EndoCharts.sanitizeExternalUrl(rawUrl);
          if (!title || !summary || !sourceTitle || !safeUrl) {
            this.showToast("Please provide a valid http:// or https:// source URL.");
            return;
          }
          const category = document.getElementById("cms-category").value || "cycle";
          const publisher = document.getElementById("cms-source-publisher").value.trim();
          const sourceYear = document.getElementById("cms-source-year").value.trim();
          const composedLabel = [sourceTitle, publisher, sourceYear].filter(Boolean).join(" | ");
          const askDoctor = document.getElementById("cms-ask-doctor").value.trim();
          const newCard = {
            id: `kh_cms_${Date.now()}`,
            category,
            title,
            summary,
            source_label: composedLabel,
            source_url: safeUrl,
            doctor_question_prompt: askDoctor,
            context_triggers: [],
            is_archived: false,
            version: "1.0",
            last_reviewed_at: global.EndoLogic.getLocalIsoDate(),
          };
          this.state.knowledge_cards = [newCard, ...(this.state.knowledge_cards || [])];
          cmsForm.reset();
          await this.persistState("Knowledge card published locally.");
          this.switchRadarSubview("knowledge");
        });
      }

      const cmsImportInput = document.getElementById("input-knowledge-import-json");
      if (cmsImportInput) {
        cmsImportInput.addEventListener("change", (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          if (file.size > MAX_IMPORT_BYTES) {
            this.showToast("Import rejected: file exceeds 5 MB limit.");
            e.target.value = "";
            return;
          }
          const reader = new FileReader();
          reader.onload = async (ev) => {
            try {
              const parsed = JSON.parse(String(ev.target.result));
              const items = Array.isArray(parsed)
                ? parsed
                : Array.isArray(parsed.knowledge_cards)
                ? parsed.knowledge_cards
                : null;
              if (!items) throw new Error("Expected array or { knowledge_cards: [...] }");
              const existing = new Map(
                (this.state.knowledge_cards || []).map((c) => [c.id, c])
              );
              let importedCount = 0;
              items.forEach((rawCard, idx) => {
                if (!rawCard || !rawCard.title || !rawCard.source_url) return;
                const safeUrl = global.EndoCharts.sanitizeExternalUrl(rawCard.source_url);
                if (!safeUrl) return;
                const cid = String(rawCard.id || `kh_imp_${Date.now()}_${idx}`);
                existing.set(cid, {
                  ...rawCard,
                  id: cid,
                  source_label: String(rawCard.source_label || rawCard.source_title || safeUrl),
                  source_url: safeUrl,
                  doctor_question_prompt: String(
                    rawCard.doctor_question_prompt || rawCard.ask_doctor_prompt || ""
                  ),
                  context_triggers: Array.isArray(rawCard.context_triggers)
                    ? rawCard.context_triggers
                    : [],
                  is_archived: Boolean(rawCard.is_archived),
                  version: String(rawCard.version || "1.0"),
                  last_reviewed_at: rawCard.last_reviewed_at || global.EndoLogic.getLocalIsoDate(),
                });
                importedCount += 1;
              });
              this.state.knowledge_cards = Array.from(existing.values());
              await this.persistState(`Imported ${importedCount} knowledge cards.`);
              this.switchRadarSubview("knowledge");
            } catch (err) {
              this.showToast(`CMS import failed: ${err.message}`);
            } finally {
              e.target.value = "";
            }
          };
          reader.readAsText(file, "utf-8");
        });
      }

      const studySearchInput = document.getElementById("study-search-input");
      if (studySearchInput) {
        studySearchInput.addEventListener("input", () => {
          this.studySearch = studySearchInput.value.trim();
          this.renderStudiesSection();
        });
      }

      const appForm = document.getElementById("appointment-add-form");
      if (appForm) {
        appForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const serviceName = document.getElementById("app-service-name").value.trim();
          if (!serviceName) return;
          const zip = document.getElementById("app-zip").value.trim() || "10115";
          const radius = Number(document.getElementById("app-radius").value || 15);
          const rawUrl = document.getElementById("app-url").value.trim();
          const safeUrl = rawUrl ? global.EndoCharts.sanitizeExternalUrl(rawUrl) : "";
          if (rawUrl && !safeUrl) {
            this.showToast("Please provide a valid http:// or https:// URL.");
            return;
          }
          this.state.appointment_profiles = this.state.appointment_profiles || [];
          this.state.appointment_profiles.push({
            id: `app_prof_${Date.now()}`,
            service_name: serviceName,
            zip_code: zip,
            radius_km: radius,
            booking_url: safeUrl,
            active: true,
          });
          appForm.reset();
          await this.persistState("Care search profile saved.");
          this.renderTresorTab();
        });
      }

      // Mehr: Zykluslaenge & Custom Fields
      const saveCycleBtn = document.getElementById("btn-save-cycle-length");
      if (saveCycleBtn) {
        saveCycleBtn.addEventListener("click", async () => {
          const val = Math.max(
            15,
            Math.min(60, Number(document.getElementById("setting-cycle-length").value || 28))
          );
          this.state.settings = this.state.settings || {};
          this.state.settings.cycle_average_length = val;
          await this.persistState(`Durchschnittliche Zykluslänge auf ${val} Tage gesetzt.`);
          this.renderAll();
        });
      }

      const cfAddForm = document.getElementById("custom-field-add-form");
      if (cfAddForm) {
        cfAddForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const label = document.getElementById("cf-new-label").value.trim();
          if (!label) return;
          const type = document.getElementById("cf-new-type").value;
          const id = `cf_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_${Date.now().toString().slice(-3)}`;
          this.state.settings = this.state.settings || {};
          this.state.settings.custom_fields = this.state.settings.custom_fields || [];
          this.state.settings.custom_fields.push({
            id,
            label,
            type,
            enabled: true,
          });
          cfAddForm.reset();
          await this.persistState(`Tracking-Feld '${label}' angelegt.`);
          this.renderAll();
        });
      }

      // Mehr: PIN-Sperre (PBKDF2 mit Zufalls-Salt)
      const savePinBtn = document.getElementById("btn-save-pin");
      if (savePinBtn) {
        savePinBtn.addEventListener("click", async () => {
          const pinInput = document.getElementById("setting-pin-input");
          const rawPin = pinInput ? pinInput.value.trim() : "";
          if (!/^\d{4}$/.test(rawPin)) {
            this.showToast("Bitte eine genau 4-stellige Ziffern-PIN eingeben.");
            return;
          }
          try {
            const hashed = await this.db.hashPin(rawPin);
            this.db.setStoredPinHash(hashed);
            this.state.settings = this.state.settings || {};
            this.state.settings.pin_hash = hashed;
            this.state.settings.pin_enabled = true;
            if (pinInput) pinInput.value = "";
            await this.persistState("4-stellige PIN-Sperre aktiviert.");
            this.renderMehrTab();
          } catch (err) {
            this.showToast(err.message || "PIN konnte nicht gespeichert werden.");
          }
        });
      }

      const clearPinBtn = document.getElementById("btn-clear-pin");
      if (clearPinBtn) {
        clearPinBtn.addEventListener("click", async () => {
          this.db.setStoredPinHash(null);
          if (this.state.settings) {
            this.state.settings.pin_hash = null;
            this.state.settings.pin_enabled = false;
          }
          await this.persistState("PIN-Sperre deaktiviert.");
          this.renderMehrTab();
        });
      }

      const unlockForm = document.getElementById("pin-unlock-form");
      if (unlockForm) {
        unlockForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = document.getElementById("pin-unlock-error");
          const now = Date.now();
          if (now < this.pinLockoutUntil) {
            const secs = Math.ceil((this.pinLockoutUntil - now) / 1000);
            if (errEl) errEl.textContent = `Zu viele Fehlversuche. Bitte ${secs} Sekunden warten.`;
            return;
          }

          const inp = document.getElementById("pin-unlock-input");
          const entered = inp ? inp.value.trim() : "";
          const storedHash = this.db.getStoredPinHash(this.state);
          const ok = await this.db.verifyPin(entered, storedHash);

          if (ok) {
            this.pinFailedAttempts = 0;
            this.pinLockoutUntil = 0;
            if (inp) inp.value = "";
            if (errEl) errEl.textContent = "";
            // Einmalige automatische Migration von altem SHA-256 Hash auf PBKDF2
            if (storedHash && !storedHash.startsWith("pbkdf2$")) {
              try {
                const upgraded = await this.db.hashPin(entered);
                this.db.setStoredPinHash(upgraded);
                if (this.state.settings) this.state.settings.pin_hash = upgraded;
                await this.persistState();
              } catch (_err) {
                // Ignorieren falls Migration nicht moeglich
              }
            }
            this.unlockAndRender();
          } else {
            this.pinFailedAttempts += 1;
            if (this.pinFailedAttempts >= 3) {
              const penaltySec = Math.min(30, 5 * (this.pinFailedAttempts - 2));
              this.pinLockoutUntil = Date.now() + penaltySec * 1000;
              if (errEl) {
                errEl.textContent = `PIN nicht korrekt. Nächster Versuch in ${penaltySec} Sekunden möglich.`;
              }
            } else if (errEl) {
              errEl.textContent = "PIN nicht korrekt. Bitte erneut versuchen.";
            }
          }
        });
      }

      // Mehr: Daten-Management (Export, Import, Demo, Reset)
      const exportBtn = document.getElementById("btn-export-json");
      if (exportBtn) {
        exportBtn.addEventListener("click", () => {
          this.db.exportAsJsonFile(this.state);
          this.showToast("JSON-Backup wird heruntergeladen (ohne PIN-Hash).");
        });
      }

      const importInput = document.getElementById("input-import-json");
      if (importInput) {
        importInput.addEventListener("change", (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          if (file.size > MAX_IMPORT_BYTES) {
            this.showToast("Import abgelehnt: Datei überschreitet das Limit von 5 MB.");
            e.target.value = "";
            return;
          }
          const reader = new FileReader();
          reader.onload = async (ev) => {
            try {
              const parsed = JSON.parse(String(ev.target.result));
              const normalized = global.EndoDB.normalizeClientState(parsed);
              // Aktuelle lokale PIN-Einstellung schuetzen
              const currentPinHash = this.db.getStoredPinHash(this.state);
              normalized.settings.pin_hash = currentPinHash || null;
              normalized.settings.pin_enabled = Boolean(currentPinHash);
              this.state = normalized;
              await this.persistState("JSON backup imported successfully.");
              await this.applyLanguage((normalized.settings && normalized.settings.language) || "en", false);
              this.applyTheme((normalized.settings && normalized.settings.theme_mode) || "light");
              this.prefillTodayForm();
              this.renderAll();
            } catch (err) {
              this.showToast(`Import failed: ${err.message}`);
            } finally {
              e.target.value = "";
            }
          };
          reader.readAsText(file, "utf-8");
        });
      }

      const demoBtn = document.getElementById("btn-load-demo");
      if (demoBtn) {
        demoBtn.addEventListener("click", async () => {
          this.state = await this.db.loadDemoData();
          await this.applyLanguage((this.state.settings && this.state.settings.language) || "en", false);
          this.prefillTodayForm();
          this.renderAll();
          this.showToast("90-day Gutsy Circle demo data loaded.");
        });
      }

      const resetBtn = document.getElementById("btn-reset-all");
      if (resetBtn) {
        resetBtn.addEventListener("click", async () => {
          const confirmed = window.confirm(
            "Möchtest du wirklich alle lokalen Einträge zurücksetzen? Bitte lade vorher bei Bedarf ein JSON-Backup herunter."
          );
          if (!confirmed) return;
          this.state = await this.db.resetToEmpty();
          this.prefillTodayForm();
          this.renderAll();
          this.showToast("Alle Einträge wurden zurückgesetzt.");
        });
      }

      // Responsive Neuzeichnung der Canvas-Charts bei Fenstergroessenaenderung
      let resizeTimer = null;
      window.addEventListener("resize", () => {
        if (this.isLocked) return;
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          if (this.activeTab === "heute") {
            const avgLen = (this.state.settings && this.state.settings.cycle_average_length) || 28;
            const stats = global.EndoLogic.calculateCycleStats(this.state.daily_logs || [], avgLen);
            global.EndoCharts.renderCycleCompassCanvas(
              document.getElementById("cycle-compass-canvas"),
              stats
            );
          } else if (this.activeTab === "tresor") {
            global.EndoCharts.renderLabCanvas(
              document.getElementById("lab-chart-canvas"),
              this.state.lab_entries || [],
              this.selectedLabParam
            );
          }
        }, 120);
      });
    }

    showToast(message) {
      const toast = document.getElementById("app-toast");
      if (!toast) return;
      toast.textContent = message;
      toast.style.display = "block";
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        toast.style.display = "none";
      }, 3200);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const app = new EndoAppController();
    app.init();
  });
})(window);
