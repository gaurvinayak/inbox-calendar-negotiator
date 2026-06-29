/**
 * ics.js
 * RFC 5545 .ics file generation and download.
 * Exposes: window.Negotiator.ics
 */
(function () {
  var ns = (window.Negotiator = window.Negotiator || {});

  // -------------------------------------------------------
  // Helpers
  // -------------------------------------------------------

  /** Pad a number to 2 digits */
  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  /**
   * Convert a Date + UTC minutes offset → "YYYYMMDDTHHMMSSZ" string.
   * date is a Date object representing UTC midnight of the slot's day.
   * utcStartMin is minutes since UTC midnight.
   */
  function toIcsDateTimeZ(date, utcMin) {
    var totalMs = date.getTime() + utcMin * 60000;
    var d = new Date(totalMs);
    return (
      d.getUTCFullYear() +
      pad2(d.getUTCMonth() + 1) +
      pad2(d.getUTCDate()) +
      "T" +
      pad2(d.getUTCHours()) +
      pad2(d.getUTCMinutes()) +
      "00Z"
    );
  }

  /** Generate a random UID */
  function uid() {
    var r = Math.random().toString(36).slice(2, 10);
    var t = Date.now().toString(36);
    return r + t + "@negotiator.local";
  }

  /** RFC 5545 line folding: max 75 octets per line, continuation with CRLF + space */
  function foldLine(line) {
    var out = "";
    var bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      // rough byte count (ASCII only in practice for .ics)
      if (bytes + 1 > 75) {
        out += "\r\n ";
        bytes = 1; // the leading space counts
      }
      out += ch;
      bytes++;
    }
    return out;
  }

  /** Fold all lines in an ics block */
  function foldLines(text) {
    return text
      .split("\n")
      .map(foldLine)
      .join("\r\n");
  }

  /** Escape text for ics property values */
  function escapeIcsText(str) {
    return String(str)
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\n/g, "\\n");
  }

  // -------------------------------------------------------
  // buildIcs
  // -------------------------------------------------------

  /**
   * buildIcs(slot, meta) → ics string
   *
   * slot: rankedSlot object from scheduler.findSlots
   * meta: {title, description, organizer}
   * participants: [{name, utcOffset, ...}]
   */
  function buildIcs(slot, meta, participants) {
    var now = new Date();
    var dtstamp =
      now.getUTCFullYear() +
      pad2(now.getUTCMonth() + 1) +
      pad2(now.getUTCDate()) +
      "T" +
      pad2(now.getUTCHours()) +
      pad2(now.getUTCMinutes()) +
      pad2(now.getUTCSeconds()) +
      "Z";

    var dtstart = toIcsDateTimeZ(slot.date, slot.utcStartMin);
    var dtend = toIcsDateTimeZ(slot.date, slot.utcEndMin);

    var attendeeLines = (participants || [])
      .map(function (p) {
        var email = p.email || (p.name.toLowerCase().replace(/\s+/g, ".") + "@attendee.local");
        return "ATTENDEE;CN=" + escapeIcsText(p.name) + ":mailto:" + email;
      })
      .join("\n");

    // Build description with per-participant local times
    var descParts = ["Meeting times by participant:"];
    if (slot.perParticipantDisplay) {
      slot.perParticipantDisplay.forEach(function (pp) {
        descParts.push("  " + pp.name + ": " + pp.localTime + " (local)");
      });
    }
    var description = descParts.join("\\n");

    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Inbox-to-Calendar Negotiator//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:REQUEST",
      "BEGIN:VEVENT",
      "UID:" + uid(),
      "DTSTAMP:" + dtstamp,
      "DTSTART:" + dtstart,
      "DTEND:" + dtend,
      "SUMMARY:" + escapeIcsText(meta.title || "Scheduled Meeting"),
      "DESCRIPTION:" + description,
      attendeeLines ? attendeeLines : "",
      "STATUS:CONFIRMED",
      "TRANSP:OPAQUE",
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .filter(function (l) { return l !== ""; })
      .join("\n");

    return foldLines(lines);
  }

  // -------------------------------------------------------
  // downloadIcs
  // -------------------------------------------------------

  function downloadIcs(slot, meta, participants) {
    var content = buildIcs(slot, meta, participants);
    var blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "negotiated-meeting.ics";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  ns.ics = {
    buildIcs: buildIcs,
    downloadIcs: downloadIcs,
  };
})();
