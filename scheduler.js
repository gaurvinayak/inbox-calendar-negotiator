/**
 * scheduler.js
 * Core engine: timezone math, overlap computation, slot ranking, fairness scoring.
 * Pure functions — no DOM access.
 * Exposes: window.Negotiator.scheduler
 */
(function () {
  var ns = (window.Negotiator = window.Negotiator || {});

  // --- Ranking weights (tune here) ---
  var W_FAIRNESS = 0.6;
  var W_EARLY = 0.4;

  // -------------------------------------------------------
  // Utility helpers
  // -------------------------------------------------------

  /** Parse "HH:MM" → total minutes since midnight */
  function hhmm(str) {
    var parts = str.split(":");
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
  }

  /** Format UTC minutes-since-midnight → "HH:MM" */
  function fmtMinutes(m) {
    m = ((m % 1440) + 1440) % 1440; // normalise
    var h = Math.floor(m / 60);
    var min = m % 60;
    return (h < 10 ? "0" : "") + h + ":" + (min < 10 ? "0" : "") + min;
  }

  /** Format UTC minutes-since-midnight → "h:mm AM/PM" */
  function fmtAmPm(m) {
    m = ((m % 1440) + 1440) % 1440;
    var h = Math.floor(m / 60);
    var min = m % 60;
    var ampm = h < 12 ? "AM" : "PM";
    var h12 = h % 12 || 12;
    return h12 + ":" + (min < 10 ? "0" : "") + min + " " + ampm;
  }

  /**
   * Convert a participant's local working window to UTC minutes on a given date.
   * Returns array of {start, end} UTC intervals (may wrap across day boundary).
   * utcOffset is a number like -4, +1, +5.5 (hours).
   */
  function localWindowToUtc(workStart, workEnd, utcOffset) {
    var localStart = hhmm(workStart);
    var localEnd = hhmm(workEnd);
    var offsetMin = utcOffset * 60; // positive = east of UTC

    var utcStart = localStart - offsetMin;
    var utcEnd = localEnd - offsetMin;

    // Normalise to [0, 2880) to handle wrap-around simply
    // We'll represent as raw numbers; callers intersect within [0, 1440)
    return [{ start: utcStart, end: utcEnd }];
  }

  /**
   * Intersect a list of UTC intervals (each {start, end}) with [0, 1440).
   * Returns array of {start, end} intervals that are within a single UTC day.
   */
  function clipToDay(intervals) {
    var result = [];
    intervals.forEach(function (iv) {
      // Interval may span multiple days; clip to [0, 1440)
      var s = iv.start;
      var e = iv.end;

      // Shift by multiples of 1440 until in range
      if (e <= 0 || s >= 1440) return; // entirely outside day
      var cs = Math.max(s, 0);
      var ce = Math.min(e, 1440);
      if (ce > cs) result.push({ start: cs, end: ce });

      // Also handle day-before wrap: if s < 0 but e > 0 we captured it above.
    });
    return result;
  }

  /**
   * Intersect two lists of intervals (each sorted, non-overlapping).
   * Returns the overlapping sub-intervals.
   */
  function intersectIntervalLists(listA, listB) {
    var result = [];
    var i = 0,
      j = 0;
    while (i < listA.length && j < listB.length) {
      var a = listA[i],
        b = listB[j];
      var s = Math.max(a.start, b.start);
      var e = Math.min(a.end, b.end);
      if (e > s) result.push({ start: s, end: e });
      if (a.end < b.end) i++;
      else j++;
    }
    return result;
  }

  /**
   * Given a list of UTC intervals and a meeting duration, generate candidate
   * start times (UTC minutes) at granularity of 30 minutes.
   */
  function generateCandidates(intervals, durationMin, granularity) {
    granularity = granularity || 30;
    var candidates = [];
    intervals.forEach(function (iv) {
      // Round start up to next granularity boundary
      var s = Math.ceil(iv.start / granularity) * granularity;
      while (s + durationMin <= iv.end) {
        candidates.push(s);
        s += granularity;
      }
    });
    return candidates;
  }

  // -------------------------------------------------------
  // Fairness / comfort scoring
  // -------------------------------------------------------

  /**
   * Comfort score for a local time (minutes since midnight).
   * Returns 0 (ideal) to 1 (edge/bad).
   * Peak comfort: 9-11am and 2-4pm.
   * Acceptable: 8am-6pm.
   * Bad: outside working hours (not expected, but capped).
   */
  function discomfort(localMinutes) {
    var h = localMinutes / 60;
    // Very comfortable zones
    if ((h >= 9 && h <= 11) || (h >= 14 && h <= 16)) return 0;
    // Morning ramp up
    if (h >= 8 && h < 9) return (9 - h);           // 0→1
    if (h > 11 && h < 14) return (h - 11) / 3;    // 0→1
    if (h > 16 && h <= 18) return (h - 16) / 2;   // 0→1
    // Early morning / late evening
    if (h >= 6 && h < 8) return 1 + (8 - h);
    if (h > 18 && h <= 21) return 1 + (h - 18);
    return 2; // outside all reasonable bounds
  }

  /**
   * Fairness score for a candidate UTC start (mins), given all participants.
   * Returns {score, badge, perParticipant[]}.
   * score=0 best, higher=worse.
   */
  function fairnessScore(utcStartMin, participants) {
    var perP = participants.map(function (p) {
      var localMin = ((utcStartMin + p.utcOffset * 60) % 1440 + 1440) % 1440;
      var d = discomfort(localMin);
      return { name: p.name, localMin: localMin, discomfort: d };
    });
    // Worst-off participant's discomfort drives the score
    var maxD = Math.max.apply(
      null,
      perP.map(function (x) {
        return x.discomfort;
      })
    );
    var badge = maxD <= 0.2 ? "Great" : maxD <= 0.8 ? "OK" : "Skewed";
    return { score: maxD, badge: badge, perParticipant: perP };
  }

  // -------------------------------------------------------
  // Date helpers
  // -------------------------------------------------------

  function isWeekend(date) {
    var d = date.getUTCDay();
    return d === 0 || d === 6;
  }

  /** Format a UTC date as "YYYY-MM-DD" */
  function isoDate(date) {
    var y = date.getUTCFullYear();
    var m = date.getUTCMonth() + 1;
    var d = date.getUTCDate();
    return (
      y +
      "-" +
      (m < 10 ? "0" : "") +
      m +
      "-" +
      (d < 10 ? "0" : "") +
      d
    );
  }

  /** Format a UTC date as "Weekday, Mon DD, YYYY" */
  function prettyDate(date) {
    var days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var months = [
      "Jan","Feb","Mar","Apr","May","Jun",
      "Jul","Aug","Sep","Oct","Nov","Dec",
    ];
    return (
      days[date.getUTCDay()] +
      ", " +
      months[date.getUTCMonth()] +
      " " +
      date.getUTCDate() +
      ", " +
      date.getUTCFullYear()
    );
  }

  // -------------------------------------------------------
  // Main: findSlots
  // -------------------------------------------------------

  /**
   * findSlots(participants, params) → rankedSlot[]
   *
   * participants: [{id, name, utcOffset, workStart, workEnd, weekendsOff}]
   * params: {durationMin, daysAhead, earliestLocalHour, latestLocalHour, allowWeekends, topN}
   *
   * rankedSlot: {
   *   date: Date (UTC midnight),
   *   dateStr: string,
   *   prettyDate: string,
   *   utcStartMin: number,
   *   utcEndMin: number,
   *   fairness: {score, badge, perParticipant[]},
   *   rank: number,
   *   perParticipantDisplay: [{name, localTime, localMinutes}]
   * }
   */
  function findSlots(participants, params) {
    if (!participants || participants.length === 0) return [];

    var duration = params.durationMin || 45;
    var daysAhead = params.daysAhead || 7;
    var earliestUtcOffset = 0; // we filter by local time per participant below
    var allowWeekends = params.allowWeekends || false;
    var topN = params.topN || 8;

    // Start from tomorrow UTC midnight
    var today = new Date();
    var startDate = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 1)
    );

    var allCandidates = [];
    var dayIndex = 0;

    for (var di = 0; di < daysAhead * 2 && allCandidates.length < 200; di++) {
      var date = new Date(startDate.getTime() + di * 86400000);

      if (!allowWeekends && isWeekend(date)) continue;

      dayIndex++;

      // For each participant, compute their available UTC intervals for this date
      var participantIntervals = participants.map(function (p) {
        var rawIntervals = localWindowToUtc(p.workStart, p.workEnd, p.utcOffset);
        // Also consider the previous UTC day wrapping into this one
        var prevDayIntervals = localWindowToUtc(p.workStart, p.workEnd, p.utcOffset).map(
          function (iv) {
            return { start: iv.start - 1440, end: iv.end - 1440 };
          }
        );
        // Combine and clip to [0, 1440)
        var combined = rawIntervals.concat(prevDayIntervals);
        return clipToDay(combined);
      });

      // Intersect all participants' intervals
      var overlap = participantIntervals[0] || [];
      for (var pi = 1; pi < participantIntervals.length; pi++) {
        overlap = intersectIntervalLists(overlap, participantIntervals[pi]);
      }

      if (overlap.length === 0) continue;

      // Generate candidates (30-min granularity)
      var candidates = generateCandidates(overlap, duration, 30);

      candidates.forEach(function (utcStartMin) {
        var utcEndMin = utcStartMin + duration;

        // Filter: each participant's local start time must be within their earliest/latest preference
        var valid = participants.every(function (p) {
          var localStart = ((utcStartMin + p.utcOffset * 60) % 1440 + 1440) % 1440;
          var localH = localStart / 60;
          return (
            localH >= (params.earliestLocalHour || 7) &&
            localH + duration / 60 <= (params.latestLocalHour || 20)
          );
        });

        if (!valid) return;

        allCandidates.push({
          date: date,
          dateStr: isoDate(date),
          prettyDate: prettyDate(date),
          utcStartMin: utcStartMin,
          utcEndMin: utcEndMin,
          dayIndex: dayIndex,
        });
      });
    }

    // Score and rank
    var ranked = allCandidates.map(function (slot, idx) {
      var fairness = fairnessScore(slot.utcStartMin, participants);
      var earlinessNorm = (slot.dayIndex - 1) / Math.max(daysAhead, 1) +
        slot.utcStartMin / 1440 / daysAhead;
      var composite = W_FAIRNESS * fairness.score + W_EARLY * earlinessNorm;

      var perParticipantDisplay = participants.map(function (p) {
        var localMin = ((slot.utcStartMin + p.utcOffset * 60) % 1440 + 1440) % 1440;
        return {
          name: p.name,
          localTime: fmtAmPm(localMin),
          localMinutes: localMin,
        };
      });

      return Object.assign({}, slot, {
        fairness: fairness,
        composite: composite,
        rank: idx,
        perParticipantDisplay: perParticipantDisplay,
      });
    });

    ranked.sort(function (a, b) {
      return a.composite - b.composite;
    });

    // Re-assign rank after sort
    ranked.forEach(function (s, i) {
      s.rank = i + 1;
    });

    return ranked.slice(0, topN);
  }

  // -------------------------------------------------------
  // Inline sanity assertions (runs once on load)
  // -------------------------------------------------------
  (function selfTest() {
    // hhmm
    console.assert(hhmm("09:00") === 540, "hhmm 09:00");
    console.assert(hhmm("17:30") === 1050, "hhmm 17:30");

    // localWindowToUtc: NY (UTC-4), 9am-5pm local → 13:00-21:00 UTC
    var iv = localWindowToUtc("09:00", "17:00", -4);
    console.assert(iv[0].start === 780, "NY 9am UTC start");  // 9*60 - (-4*60) = 540+240=780
    console.assert(iv[0].end === 1260, "NY 5pm UTC end");   // 17*60+240=1260

    // intersect
    var a = [{ start: 100, end: 300 }, { start: 400, end: 600 }];
    var b = [{ start: 200, end: 500 }];
    var r = intersectIntervalLists(a, b);
    console.assert(r.length === 2, "intersect length");
    console.assert(r[0].start === 200 && r[0].end === 300, "intersect first");
    console.assert(r[1].start === 400 && r[1].end === 500, "intersect second");

    // discomfort
    console.assert(discomfort(600) === 0, "10am comfort=0"); // 10:00
    console.assert(discomfort(480) <= 1, "8am comfort low");
  })();

  // Expose public API
  ns.scheduler = {
    findSlots: findSlots,
    fmtAmPm: fmtAmPm,
    isoDate: isoDate,
    prettyDate: prettyDate,
    hhmm: hhmm,
  };
})();
