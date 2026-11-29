/* ==========================================================================
   Endo-App Dual-Mode Storage Engine (IndexedDB + LocalStorage + FastAPI Sync)
   ========================================================================== */
(function (global) {
  "use strict";

  const DB_NAME = "EndoAppDB";
  const DB_VERSION = 1;
  const STORE_NAME = "app_state";
  const STATE_KEY = "singleton";
  const LS_FALLBACK_KEY = "endo_app_state_v1";
  const LS_PIN_KEY = "endo_app_pin_hash_v1";

  const LIST_COLLECTIONS = [
    "daily_logs",
    "flare_ups",
    "self_experiments",
    "ampel_items",
    "lab_entries",
    "medical_notes",
    "doctor_questions",
    "studies",
    "appointment_profiles",
    "flare_recipes",
    "knowledge_cards",
    "training_sessions",
  ];

  const SUPPORTED_LANGUAGES = ["en", "de", "it"];

  function isPlainObject(val) {
    return Boolean(val) && typeof val === "object" && !Array.isArray(val);
  }

  function bytesToHex(bytes) {
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function hexToBytes(hex) {
    const clean = String(hex || "");
    if (clean.length % 2 !== 0) return new Uint8Array(0);
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
    }
    return out;
  }

  function timingSafeEqualStr(a, b) {
    const s1 = String(a || "");
    const s2 = String(b || "");
    if (s1.length !== s2.length) return false;
    let diff = 0;
    for (let i = 0; i < s1.length; i++) {
      diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
    }
    return diff === 0;
  }

  class EndoDB {
    constructor() {
      this.db = null;
      this.backendAvailable = false;
      this.mode = "standalone"; // "standalone" oder "hybrid"
      this._saveQueue = Promise.resolve();
      this.lastSyncStatus = { ok: true, conflict: false, status: 200 };
    }

    static emptyState() {
      return {
        version: "1.0.0",
        revision: 0,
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
        daily_logs: [],
        flare_ups: [],
        self_experiments: [],
        ampel_items: [],
        lab_entries: [],
        medical_notes: [],
        doctor_questions: [],
        studies: [],
        appointment_profiles: [],
        flare_recipes: [],
        knowledge_cards: [],
        training_sessions: [],
      };
    }

    static normalizeClientState(raw) {
      if (!isPlainObject(raw)) {
        throw new Error("Datensatz muss ein gültiges JSON-Objekt sein.");
      }
      const base = EndoDB.emptyState();
      const out = JSON.parse(JSON.stringify(base));

      out.version = typeof raw.version === "string" && raw.version.trim() ? raw.version : "1.0.0";
      const parsedRev = Number(raw.revision);
      out.revision = Number.isInteger(parsedRev) && parsedRev >= 0 ? parsedRev : 0;
      out.last_updated = typeof raw.last_updated === "string" ? raw.last_updated : new Date().toISOString();

      if (raw.settings !== undefined && raw.settings !== null) {
        if (!isPlainObject(raw.settings)) {
          throw new Error("Feld 'settings' muss ein Objekt sein.");
        }
        const mergedSettings = Object.assign({}, out.settings, raw.settings);
        const cycleLen = Number(mergedSettings.cycle_average_length);
        if (!Number.isFinite(cycleLen) || cycleLen < 15 || cycleLen > 60) {
          mergedSettings.cycle_average_length = 28;
        } else {
          mergedSettings.cycle_average_length = Math.round(cycleLen);
        }
        mergedSettings.theme_mode = mergedSettings.theme_mode === "dark" ? "dark" : "light";
        const rawLang = String(mergedSettings.language || "en").trim().toLowerCase();
        mergedSettings.language = SUPPORTED_LANGUAGES.includes(rawLang) ? rawLang : "en";
        if (!Array.isArray(mergedSettings.custom_fields)) {
          mergedSettings.custom_fields = out.settings.custom_fields;
        }
        if (!isPlainObject(mergedSettings.study_radar)) {
          mergedSettings.study_radar = out.settings.study_radar;
        }
        out.settings = mergedSettings;
      }

      LIST_COLLECTIONS.forEach((col) => {
        if (raw[col] !== undefined && raw[col] !== null) {
          if (!Array.isArray(raw[col]) || !raw[col].every((item) => isPlainObject(item))) {
            throw new Error(`Feld '${col}' muss eine Liste von Objekten sein.`);
          }
          out[col] = JSON.parse(JSON.stringify(raw[col]));
        }
      });

      return out;
    }

    async openIndexedDB() {
      if (this.db) return this.db;
      if (typeof indexedDB === "undefined") return null;

      return new Promise((resolve) => {
        try {
          const request = indexedDB.open(DB_NAME, DB_VERSION);
          request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME);
            }
          };
          request.onsuccess = (event) => {
            this.db = event.target.result;
            resolve(this.db);
          };
          request.onerror = () => resolve(null);
        } catch (_err) {
          resolve(null);
        }
      });
    }

    async readLocal() {
      const db = await this.openIndexedDB();
      if (db) {
        try {
          const fromIdb = await new Promise((resolve) => {
            const tx = db.transaction([STORE_NAME], "readonly");
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(STATE_KEY);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
          });
          if (fromIdb && typeof fromIdb === "object") {
            return fromIdb;
          }
        } catch (_err) {
          // Fallback auf LocalStorage
        }
      }

      try {
        const raw = localStorage.getItem(LS_FALLBACK_KEY);
        if (raw) {
          return JSON.parse(raw);
        }
      } catch (_err) {
        // Ignorieren
      }
      return null;
    }

    async writeLocal(state) {
      const payload = Object.assign({}, state, {
        last_updated: new Date().toISOString(),
      });

      try {
        localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(payload));
      } catch (_err) {
        // Ignorieren falls Quota erreicht
      }

      const db = await this.openIndexedDB();
      if (db) {
        try {
          await new Promise((resolve) => {
            const tx = db.transaction([STORE_NAME], "readwrite");
            const store = tx.objectStore(STORE_NAME);
            store.put(payload, STATE_KEY);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
          });
        } catch (_err) {
          // Fallback in LocalStorage ist bereits erfolgt
        }
      }
      return payload;
    }

    async probeBackend() {
      if (location.protocol === "file:") {
        this.backendAvailable = false;
        this.mode = "standalone";
        return false;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      try {
        const resp = await fetch("/api/health", {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.status === "ok") {
            this.backendAvailable = true;
            this.mode = "hybrid";
            return true;
          }
        }
      } catch (_err) {
        clearTimeout(timer);
      }
      this.backendAvailable = false;
      this.mode = "standalone";
      return false;
    }

    async init() {
      const localRaw = await this.readLocal();
      let localState = null;
      if (localRaw) {
        try {
          localState = EndoDB.normalizeClientState(localRaw);
        } catch (_err) {
          localState = null;
        }
      }

      const hasBackend = await this.probeBackend();
      if (hasBackend) {
        try {
          const resp = await fetch("/api/export", {
            headers: { Accept: "application/json" },
          });
          if (resp.ok) {
            const serverRaw = await resp.json();
            const serverState = EndoDB.normalizeClientState(serverRaw);
            const serverHasLogs = serverState.daily_logs.length > 0;
            const localHasLogs = Boolean(localState && localState.daily_logs.length > 0);

            if (serverHasLogs && !localHasLogs) {
              await this.writeLocal(serverState);
              return serverState;
            }
            if (serverHasLogs && localHasLogs) {
              const serverTs = Date.parse(serverState.last_updated || "") || 0;
              const localTs = Date.parse(localState.last_updated || "") || 0;
              if (localTs > serverTs) {
                // Lokale Offline-Daten sind neuer: lokalen Stand behalten
                return localState;
              }
              await this.writeLocal(serverState);
              return serverState;
            }
          }
        } catch (_err) {
          // Weiter mit lokalem Speicher
        }
      }

      if (localState && localState.daily_logs.length > 0) {
        return localState;
      }

      // Beim allerersten Start 90-Tage Demo-Daten initialisieren
      const demo = global.EndoLogic.generateClientDemoData();
      await this.saveState(demo);
      return demo;
    }

    async saveState(nextState) {
      const task = this._saveQueue.then(async () => {
        const expectedRevision =
          typeof nextState.revision === "number" && Number.isInteger(nextState.revision)
            ? nextState.revision
            : null;
        const savedLocal = await this.writeLocal(nextState);
        this.lastSyncStatus = { ok: true, conflict: false, status: 200 };

        if (this.backendAvailable) {
          try {
            const query =
              expectedRevision !== null ? `?if_revision=${encodeURIComponent(expectedRevision)}` : "";
            const resp = await fetch(`/api/import${query}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(savedLocal),
            });
            if (resp.status === 409) {
              this.lastSyncStatus = { ok: false, conflict: true, status: 409 };
              return savedLocal;
            }
            if (resp.ok) {
              const res = await resp.json();
              if (res && typeof res.revision === "number") {
                savedLocal.revision = res.revision;
                await this.writeLocal(savedLocal);
              }
              this.lastSyncStatus = { ok: true, conflict: false, status: resp.status };
            } else {
              this.lastSyncStatus = { ok: false, conflict: false, status: resp.status };
            }
          } catch (_err) {
            this.backendAvailable = false;
            this.mode = "standalone";
            this.lastSyncStatus = { ok: false, conflict: false, status: 0 };
          }
        }
        return savedLocal;
      });
      this._saveQueue = task.catch(() => {});
      return task;
    }

    async resetToEmpty() {
      return this.saveState(EndoDB.emptyState());
    }

    async loadDemoData() {
      const demo = global.EndoLogic.generateClientDemoData();
      return this.saveState(demo);
    }

    exportAsJsonFile(state) {
      const sanitized = JSON.parse(JSON.stringify(state || EndoDB.emptyState()));
      if (sanitized.settings && typeof sanitized.settings === "object") {
        sanitized.settings.pin_hash = null;
        sanitized.settings.pin_enabled = false;
      }
      const jsonStr = JSON.stringify(sanitized, null, 2);
      const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const dateStr =
        global.EndoLogic && global.EndoLogic.getLocalIsoDate
          ? global.EndoLogic.getLocalIsoDate()
          : new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `endo-app-backup-${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }

    async hashPin(pin, existingSaltHex = null) {
      const clean = String(pin || "").trim();
      if (!global.crypto || !global.crypto.subtle || typeof TextEncoder === "undefined") {
        throw new Error("Kryptographische PIN-Sicherung erfordert HTTPS oder localhost.");
      }
      let saltBytes;
      if (existingSaltHex) {
        saltBytes = hexToBytes(existingSaltHex);
      } else {
        saltBytes = new Uint8Array(16);
        global.crypto.getRandomValues(saltBytes);
      }
      const keyMaterial = await global.crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(clean),
        "PBKDF2",
        false,
        ["deriveBits"]
      );
      const bits = await global.crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: saltBytes,
          iterations: 100000,
          hash: "SHA-256",
        },
        keyMaterial,
        256
      );
      const hashHex = bytesToHex(new Uint8Array(bits));
      return `pbkdf2$${bytesToHex(saltBytes)}$${hashHex}`;
    }

    async verifyPin(pin, storedHash) {
      const clean = String(pin || "").trim();
      const target = String(storedHash || "");
      if (!target) return false;

      if (target.startsWith("pbkdf2$")) {
        const parts = target.split("$");
        if (parts.length !== 3) return false;
        const derived = await this.hashPin(clean, parts[1]);
        return timingSafeEqualStr(derived, target);
      }

      // Abwaertskompatibilitaet fuer fruehere SHA-256 Hashes
      if (/^[0-9a-f]{64}$/i.test(target) && global.crypto && global.crypto.subtle) {
        const buf = new TextEncoder().encode(`endo-salt-v1:${clean}`);
        const digest = await global.crypto.subtle.digest("SHA-256", buf);
        const legacyHex = bytesToHex(new Uint8Array(digest));
        return timingSafeEqualStr(legacyHex, target);
      }
      return false;
    }

    getStoredPinHash(state) {
      try {
        const lsHash = localStorage.getItem(LS_PIN_KEY);
        if (lsHash) return lsHash;
      } catch (_err) {
        // Ignorieren
      }
      return state && state.settings && state.settings.pin_hash ? state.settings.pin_hash : null;
    }

    setStoredPinHash(pinHash) {
      try {
        if (pinHash) {
          localStorage.setItem(LS_PIN_KEY, pinHash);
        } else {
          localStorage.removeItem(LS_PIN_KEY);
        }
      } catch (_err) {
        // Ignorieren
      }
    }
  }

  global.EndoDB = EndoDB;
})(window);
