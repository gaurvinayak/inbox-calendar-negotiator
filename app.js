/**
 * app.js
 * Bootstrap + UI controller: event wiring, render, localStorage glue.
 * Owns app state and the only file that touches the DOM heavily.
 */
(function () {
  var ns = (window.Negotiator = window.Negotiator || {});

  // -------------------------------------------------------
  // Constants
  // -------------------------------------------------------
  var STORAGE_KEY = "negotiator_v1";
  var SAVE_DEBOUNCE_MS = 600;

  var UTC_OFFSETS = [
    { label: "UTC−12  (Baker Is.)",   value: -12 },
    { label: "UTC−11  (Samoa)",       value: -11 },
    { label: "UTC−10  (Hawaii)",      value: -10 },
    { label: "UTC−9   (Alaska)",      value: -9  },
    { label: "UTC−8   (Los Angeles)", value: -8  },
    { label: "UTC−7   (Denver / San Francisco)", value: -7 },
    { label: "UTC−6   (Chicago)",     value: -6  },
    { label: "UTC−5   (Bogotá)",      value: -5  },
    { label: "UTC−4   (New York / EDT)", value: -4 },
    { label: "UTC−3.5 (Newfoundland)", value: -3.5 },
    { label: "UTC−3   (Buenos Aires)", value: -3 },
    { label: "UTC−2   (South Georgia)", value: -2 },
    { label: "UTC−1   (Cape Verde)", value: -1 },
    { label: "UTC+0   (London / Lisbon)", value: 0 },
    { label: "UTC+1   (Paris / Berlin)", value: 1 },
    { label: "UTC+2   (Cairo / Athens)", value: 2 },
    { label: "UTC+3   (Moscow / Riyadh)", value: 3 },
    { label: "UTC+3.5 (Tehran)",      value: 3.5 },
    { label: "UTC+4   (Dubai)",       value: 4   },
    { label: "UTC+4.5 (Kabul)",       value: 4.5 },
    { label: "UTC+5   (Karachi)",     value: 5   },
    { label: "UTC+5.5 (Mumbai / Delhi)", value: 5.5 },
    { label: "UTC+5.75 (Kathmandu)", value: 5.75 },
    { label: "UTC+6   (Dhaka)",       value: 6   },
    { label: "UTC+6.5 (Yangon)",      value: 6.5 },
    { label: "UTC+7   (Bangkok / Jakarta)", value: 7 },
    { label: "UTC+8   (Beijing / Singapore)", value: 8 },
    { label: "UTC+9   (Tokyo / Seoul)", value: 9 },
    { label: "UTC+9.5 (Adelaide)",    value: 9.5 },
    { label: "UTC+10  (Sydney)",      value: 10  },
    { label: "UTC+11  (Solomon Is.)", value: 11  },
    { label: "UTC+12  (Auckland)",    value: 12  },
    { label: "UTC+13  (Samoa DST)",   value: 13  },
  ];

  // -------------------------------------------------------
  // App State
  // -------------------------------------------------------
  var state = {
    thread: "",
    participants: [],
    params: {
      durationMin: 45,
      daysAhead: 7,
      earliestLocalHour: 7,
      latestLocalHour: 20,
      allowWeekends: false,
      topN: 8,
    },
    slots: [],
    selectedSlotIds: {}, // utcStartMin+dateStr → boolean
    parsedResult: null,
  };

  // -------------------------------------------------------
  // Persistence
  // -------------------------------------------------------
  var saveTimer = null;

  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            thread: state.thread,
            participants: state.participants,
            params: state.params,
          })
        );
        showToast("State saved");
      } catch (e) {
        console.warn("localStorage save failed", e);
      }
    }, SAVE_DEBOUNCE_MS);
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        state.thread = saved.thread || "";
        state.participants = saved.participants || [];
        state.params = Object.assign({}, state.params, saved.params || {});
        return true;
      }
    } catch (e) {
      console.warn("localStorage load failed", e);
    }
    return false;
  }

  function seedSampleData() {
    var sd = ns.sampleData;
    state.thread = sd.thread;
    state.participants = sd.participants.map(function (p) {
      return Object.assign({}, p);
    });
    state.params = Object.assign({}, state.params, sd.params);
  }

  function resetApp() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    state.slots = [];
    state.selectedSlotIds = {};
    state.parsedResult = null;
    seedSampleData();
    renderAll();
    showToast("Reset to sample data");
  }

  // -------------------------------------------------------
  // Toast
  // -------------------------------------------------------
  function showToast(msg) {
    var container = document.getElementById("toast-container");
    var t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    container.appendChild(t);
    setTimeout(function () {
      if (t.parentNode) t.parentNode.removeChild(t);
    }, 2600);
  }

  // -------------------------------------------------------
  // Utility
  // -------------------------------------------------------
  function generateId() {
    return "p" + Date.now() + Math.random().toString(36).slice(2, 6);
  }

  function slotKey(slot) {
    return slot.dateStr + "_" + slot.utcStartMin;
  }

  function selectedSlots() {
    return state.slots.filter(function (s) {
      return state.selectedSlotIds[slotKey(s)];
    });
  }

  // -------------------------------------------------------
  // Render: UTC offset dropdown options
  // -------------------------------------------------------
  function buildOffsetOptions(selected) {
    return UTC_OFFSETS.map(function (o) {
      var sel = (o.value === selected) ? ' selected' : '';
      return '<option value="' + o.value + '"' + sel + '>' + o.label + '</option>';
    }).join("");
  }

  // -------------------------------------------------------
  // Render: Participant cards
  // -------------------------------------------------------
  function renderParticipants() {
    var container = document.getElementById("participants-container");
    var html = "";

    state.participants.forEach(function (p, idx) {
      html += '<div class="participant-card" data-idx="' + idx + '">' +
        '<div class="participant-card-header">' +
          '<input type="text" class="p-name" data-idx="' + idx + '" value="' + escHtml(p.name) + '" placeholder="Participant name" aria-label="Name">' +
          '<button class="remove-btn" data-idx="' + idx + '" title="Remove participant" aria-label="Remove">✕</button>' +
        '</div>' +
        '<div class="form-group">' +
          '<label>Timezone</label>' +
          '<select class="p-tz" data-idx="' + idx + '" aria-label="Timezone">' +
            buildOffsetOptions(p.utcOffset) +
          '</select>' +
        '</div>' +
        '<div class="form-row">' +
          '<div class="form-group">' +
            '<label>Work start</label>' +
            '<input type="time" class="p-start" data-idx="' + idx + '" value="' + p.workStart + '" aria-label="Work start">' +
          '</div>' +
          '<div class="form-group">' +
            '<label>Work end</label>' +
            '<input type="time" class="p-end" data-idx="' + idx + '" value="' + p.workEnd + '" aria-label="Work end">' +
          '</div>' +
        '</div>' +
        '<div class="toggle-row">' +
          '<input type="checkbox" class="p-weekends-off" data-idx="' + idx + '" id="wo_' + idx + '" ' + (p.weekendsOff ? 'checked' : '') + '>' +
          '<label for="wo_' + idx + '" style="margin:0;font-size:0.8rem;font-weight:500;color:var(--color-text-muted)">Weekends off</label>' +
        '</div>' +
      '</div>';
    });

    html += '<button class="add-participant-btn" id="add-participant-btn" aria-label="Add participant">+ Add participant</button>';

    container.innerHTML = html;

    // Wire events
    container.querySelectorAll(".p-name").forEach(function (el) {
      el.addEventListener("input", function () {
        state.participants[+this.dataset.idx].name = this.value;
        saveState();
      });
    });
    container.querySelectorAll(".p-tz").forEach(function (el) {
      el.addEventListener("change", function () {
        state.participants[+this.dataset.idx].utcOffset = parseFloat(this.value);
        saveState();
      });
    });
    container.querySelectorAll(".p-start").forEach(function (el) {
      el.addEventListener("change", function () {
        state.participants[+this.dataset.idx].workStart = this.value;
        saveState();
      });
    });
    container.querySelectorAll(".p-end").forEach(function (el) {
      el.addEventListener("change", function () {
        state.participants[+this.dataset.idx].workEnd = this.value;
        saveState();
      });
    });
    container.querySelectorAll(".p-weekends-off").forEach(function (el) {
      el.addEventListener("change", function () {
        state.participants[+this.dataset.idx].weekendsOff = this.checked;
        saveState();
      });
    });
    container.querySelectorAll(".remove-btn").forEach(function (el) {
      el.addEventListener("click", function () {
        var idx = +this.dataset.idx;
        state.participants.splice(idx, 1);
        saveState();
        renderParticipants();
      });
    });
    var addBtn = document.getElementById("add-participant-btn");
    if (addBtn) {
      addBtn.addEventListener("click", function () {
        state.participants.push({
          id: generateId(),
          name: "New Participant",
          utcOffset: 0,
          workStart: "09:00",
          workEnd: "17:00",
          weekendsOff: true,
        });
        saveState();
        renderParticipants();
        // Focus the new card's name field
        var cards = document.querySelectorAll(".participant-card");
        if (cards.length) {
          var lastCard = cards[cards.length - 1];
          var nameInput = lastCard.querySelector(".p-name");
          if (nameInput) { nameInput.focus(); nameInput.select(); }
        }
      });
    }
  }

  // -------------------------------------------------------
  // Render: Parameters
  // -------------------------------------------------------
  function renderParams() {
    var p = state.params;
    var durationSel = document.getElementById("param-duration");
    var daysInput = document.getElementById("param-days");
    var earliestSel = document.getElementById("param-earliest");
    var latestSel = document.getElementById("param-latest");
    var weekendChk = document.getElementById("param-weekends");

    if (durationSel) durationSel.value = String(p.durationMin);
    if (daysInput) daysInput.value = String(p.daysAhead);
    if (earliestSel) earliestSel.value = String(p.earliestLocalHour);
    if (latestSel) latestSel.value = String(p.latestLocalHour);
    if (weekendChk) weekendChk.checked = p.allowWeekends;
  }

  // -------------------------------------------------------
  // Render: Slots
  // -------------------------------------------------------
  function renderSlots() {
    var container = document.getElementById("slot-list");
    var countEl = document.getElementById("results-count");
    var actionFooter = document.getElementById("action-footer");

    if (!container) return;

    if (state.slots.length === 0) {
      var noRun = state._hasRun ? "" : "";
      container.innerHTML = '<div class="empty-state">' +
        '<div class="empty-icon">📅</div>' +
        (state._hasRun
          ? '<h3>No overlap found</h3>' +
            '<p>No meeting slots fit all participants\' schedules.</p>' +
            '<div class="hint">Try widening working hours, allowing weekends, or extending the search range.</div>'
          : '<h3>Ready to find slots</h3>' +
            '<p>Configure participants and click <strong>Find slots</strong> to see ranked meeting times.</p>'
        ) +
        '</div>';
      if (countEl) countEl.textContent = "";
      updateActionFooter();
      return;
    }

    if (countEl) countEl.textContent = state.slots.length + " slot" + (state.slots.length === 1 ? "" : "s") + " found";

    var html = "";
    state.slots.forEach(function (slot) {
      var key = slotKey(slot);
      var isSelected = !!state.selectedSlotIds[key];
      var badgeCls = "badge-" + slot.fairness.badge.toLowerCase();

      var timeParts = slot.perParticipantDisplay.map(function (pp) {
        return '<span class="participant-time"><span class="participant-name">' +
          escHtml(pp.name.split(" ")[0]) + '</span> ' +
          escHtml(pp.localTime) + '</span>';
      }).join('<span style="color:var(--color-border)">·</span>');

      html += '<label class="slot-card' + (isSelected ? ' selected' : '') + '" data-key="' + escHtml(key) + '">' +
        '<div class="slot-checkbox-wrap">' +
          '<input type="checkbox" data-key="' + escHtml(key) + '"' + (isSelected ? ' checked' : '') + ' aria-label="Select slot">' +
        '</div>' +
        '<div class="slot-info">' +
          '<div class="slot-date">' + escHtml(slot.prettyDate) + '</div>' +
          '<div class="slot-times">' + timeParts + '</div>' +
          '<span class="badge ' + badgeCls + '">' + escHtml(slot.fairness.badge) + '</span>' +
        '</div>' +
        '<div class="slot-rank">#' + slot.rank + '</div>' +
      '</label>';
    });

    container.innerHTML = html;

    container.querySelectorAll("input[type=checkbox]").forEach(function (chk) {
      chk.addEventListener("change", function () {
        var key = this.dataset.key;
        if (this.checked) {
          state.selectedSlotIds[key] = true;
        } else {
          delete state.selectedSlotIds[key];
        }
        // Re-render to update selected styling
        renderSlots();
      });
    });

    updateActionFooter();
  }

  function updateActionFooter() {
    var sel = selectedSlots();
    var draftBtn = document.getElementById("btn-draft-reply");
    var icsBtn = document.getElementById("btn-download-ics");
    if (draftBtn) draftBtn.disabled = sel.length === 0;
    if (icsBtn) icsBtn.disabled = sel.length === 0;
  }

  // -------------------------------------------------------
  // HTML escape
  // -------------------------------------------------------
  function escHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // -------------------------------------------------------
  // Render: Thread textarea
  // -------------------------------------------------------
  function renderThread() {
    var ta = document.getElementById("thread-textarea");
    if (ta) ta.value = state.thread;
  }

  // -------------------------------------------------------
  // Render: Detected panel
  // -------------------------------------------------------
  function renderDetectedPanel(result) {
    var panel = document.getElementById("detected-panel");
    if (!panel) return;
    if (!result || (result.names.length === 0 && result.mentionedTimes.length === 0)) {
      panel.style.display = "none";
      return;
    }
    panel.style.display = "block";
    var html = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.5rem">' +
      '<h4>Detected in thread</h4>' +
      '<button class="dismiss-btn" id="dismiss-detected" title="Dismiss">✕</button>' +
      '</div>';

    if (result.names.length > 0) {
      html += '<div class="detected-section">' +
        '<div class="detected-label">Participants found — click to add</div>' +
        '<div class="chip-list">' +
        result.names.map(function (n) {
          return '<button class="chip add-name-chip" data-name="' + escHtml(n) + '">' + escHtml(n) + '</button>';
        }).join("") +
        '</div></div>';
    }

    if (result.mentionedTimes.length > 0) {
      html += '<div class="detected-section">' +
        '<div class="detected-label">Mentioned times / dates</div>' +
        '<div class="chip-list">' +
        result.mentionedTimes.map(function (t) {
          return '<span class="chip chip-time">' + escHtml(t.text) + '</span>';
        }).join("") +
        '</div></div>';
    }

    panel.innerHTML = html;

    panel.querySelectorAll(".add-name-chip").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var name = this.dataset.name;
        // Don't add if name already exists (case-insensitive)
        var exists = state.participants.some(function (p) {
          return p.name.toLowerCase() === name.toLowerCase();
        });
        if (!exists) {
          state.participants.push({
            id: generateId(),
            name: name,
            utcOffset: 0,
            workStart: "09:00",
            workEnd: "17:00",
            weekendsOff: true,
          });
          saveState();
          renderParticipants();
          showToast("Added " + name);
        } else {
          showToast(name + " already in list");
        }
        this.disabled = true;
        this.style.opacity = "0.4";
        this.style.cursor = "default";
      });
    });

    var dismissBtn = document.getElementById("dismiss-detected");
    if (dismissBtn) {
      dismissBtn.addEventListener("click", function () {
        panel.style.display = "none";
      });
    }
  }

  // -------------------------------------------------------
  // Render All
  // -------------------------------------------------------
  function renderAll() {
    renderThread();
    renderParticipants();
    renderParams();
    renderSlots();
  }

  // -------------------------------------------------------
  // Find Slots
  // -------------------------------------------------------
  function findSlots() {
    if (state.participants.length < 1) {
      showToast("Add at least one participant first");
      return;
    }
    state._hasRun = true;
    state.slots = ns.scheduler.findSlots(state.participants, state.params);
    state.selectedSlotIds = {};
    renderSlots();
    if (state.slots.length === 0) {
      showToast("No overlap found — try widening constraints");
    } else {
      showToast(state.slots.length + " slot(s) found!");
      // Scroll to results on mobile
      if (window.innerWidth < 900) {
        var zoneC = document.getElementById("zone-c");
        if (zoneC) zoneC.scrollIntoView({ behavior: "smooth" });
      }
    }
  }

  // -------------------------------------------------------
  // Draft reply modal
  // -------------------------------------------------------
  function openDraftModal() {
    var sel = selectedSlots();
    if (sel.length === 0) return;

    var meta = {
      title: "Meeting",
      duration: state.params.durationMin,
      organizer: state.participants[0] ? state.participants[0].name : "Organizer",
    };

    var draft = ns.email.draftReply(sel, state.participants, meta);

    var backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.id = "draft-modal";

    backdrop.innerHTML =
      '<div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="draft-modal-title">' +
        '<div class="modal-header">' +
          '<h2 id="draft-modal-title">Draft Reply Email</h2>' +
          '<button class="btn btn-ghost btn-sm" id="close-draft-modal" aria-label="Close">✕</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<textarea id="draft-email-textarea" spellcheck="true" aria-label="Draft reply email">' + escHtml(draft) + '</textarea>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button class="btn btn-secondary" id="close-draft-modal-2">Close</button>' +
          '<button class="btn btn-primary" id="copy-draft-btn">Copy to clipboard</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(backdrop);

    function closeModal() {
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    }

    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop) closeModal();
    });
    document.getElementById("close-draft-modal").addEventListener("click", closeModal);
    document.getElementById("close-draft-modal-2").addEventListener("click", closeModal);
    document.getElementById("copy-draft-btn").addEventListener("click", function () {
      var ta = document.getElementById("draft-email-textarea");
      if (navigator.clipboard) {
        navigator.clipboard.writeText(ta.value).then(function () {
          showToast("Copied to clipboard!");
        }).catch(function () {
          fallbackCopy(ta);
        });
      } else {
        fallbackCopy(ta);
      }
    });

    // Focus textarea
    setTimeout(function () {
      var ta = document.getElementById("draft-email-textarea");
      if (ta) ta.focus();
    }, 50);
  }

  function fallbackCopy(ta) {
    ta.select();
    try { document.execCommand("copy"); showToast("Copied!"); }
    catch (e) { showToast("Copy failed — please select & copy manually"); }
  }

  // -------------------------------------------------------
  // Download .ics
  // -------------------------------------------------------
  function downloadIcs() {
    var sel = selectedSlots();
    if (sel.length === 0) return;
    // Download for the first selected slot
    var slot = sel[0];
    var meta = {
      title: "Meeting",
      duration: state.params.durationMin,
    };
    ns.ics.downloadIcs(slot, meta, state.participants);
    showToast("Downloading .ics file…");
  }

  // -------------------------------------------------------
  // Parse thread
  // -------------------------------------------------------
  function parseThread() {
    var text = state.thread;
    if (!text.trim()) { showToast("Paste a thread first"); return; }
    var result = ns.parser.parseThread(text);
    state.parsedResult = result;
    renderDetectedPanel(result);
    if (result.names.length === 0 && result.mentionedTimes.length === 0) {
      showToast("Nothing detected — try a thread with name headers or times");
    } else {
      showToast(
        "Detected: " + result.names.length + " name(s), " + result.mentionedTimes.length + " time mention(s)"
      );
    }
  }

  // -------------------------------------------------------
  // Wire parameter controls
  // -------------------------------------------------------
  function wireParams() {
    var durationSel = document.getElementById("param-duration");
    var daysInput = document.getElementById("param-days");
    var earliestSel = document.getElementById("param-earliest");
    var latestSel = document.getElementById("param-latest");
    var weekendChk = document.getElementById("param-weekends");

    if (durationSel) {
      durationSel.addEventListener("change", function () {
        state.params.durationMin = parseInt(this.value, 10);
        saveState();
      });
    }
    if (daysInput) {
      daysInput.addEventListener("change", function () {
        var v = parseInt(this.value, 10);
        state.params.daysAhead = Math.max(1, Math.min(30, isNaN(v) ? 7 : v));
        saveState();
      });
    }
    if (earliestSel) {
      earliestSel.addEventListener("change", function () {
        state.params.earliestLocalHour = parseInt(this.value, 10);
        saveState();
      });
    }
    if (latestSel) {
      latestSel.addEventListener("change", function () {
        state.params.latestLocalHour = parseInt(this.value, 10);
        saveState();
      });
    }
    if (weekendChk) {
      weekendChk.addEventListener("change", function () {
        state.params.allowWeekends = this.checked;
        saveState();
      });
    }
  }

  // -------------------------------------------------------
  // Bootstrap
  // -------------------------------------------------------
  function init() {
    var loaded = loadState();
    if (!loaded) {
      seedSampleData();
    }

    renderAll();
    wireParams();

    // Thread textarea
    var threadTA = document.getElementById("thread-textarea");
    if (threadTA) {
      threadTA.addEventListener("input", function () {
        state.thread = this.value;
        saveState();
      });
    }

    // Parse button
    var parseBtn = document.getElementById("btn-parse-thread");
    if (parseBtn) parseBtn.addEventListener("click", parseThread);

    // Find slots
    var findBtn = document.getElementById("btn-find-slots");
    if (findBtn) findBtn.addEventListener("click", findSlots);

    // Draft reply
    var draftBtn = document.getElementById("btn-draft-reply");
    if (draftBtn) draftBtn.addEventListener("click", openDraftModal);

    // Download ICS
    var icsBtn = document.getElementById("btn-download-ics");
    if (icsBtn) icsBtn.addEventListener("click", downloadIcs);

    // Header buttons
    var loadSampleBtn = document.getElementById("btn-load-sample");
    if (loadSampleBtn) {
      loadSampleBtn.addEventListener("click", function () {
        seedSampleData();
        state.slots = [];
        state.selectedSlotIds = {};
        state.parsedResult = null;
        state._hasRun = false;
        saveState();
        renderAll();
        showToast("Sample data loaded");
      });
    }

    var resetBtn = document.getElementById("btn-reset");
    if (resetBtn) resetBtn.addEventListener("click", resetApp);

    // Auto-run findSlots on first load if we have participants
    if (state.participants.length > 0) {
      findSlots();
    }
  }

  // Wait for DOM
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
