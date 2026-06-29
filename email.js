/**
 * email.js
 * Reply-email draft templating with per-recipient local-time rendering.
 * Exposes: window.Negotiator.email
 */
(function () {
  var ns = (window.Negotiator = window.Negotiator || {});

  /**
   * Format UTC minutes + a date object into a human-readable date+time string
   * for a given UTC offset.
   */
  function formatLocalDateTime(date, utcStartMin, utcOffset) {
    var localMin = ((utcStartMin + utcOffset * 60) % 1440 + 1440) % 1440;
    var h = Math.floor(localMin / 60);
    var min = localMin % 60;
    var ampm = h < 12 ? "AM" : "PM";
    var h12 = h % 12 || 12;
    var timeStr =
      h12 + ":" + (min < 10 ? "0" : "") + min + " " + ampm;

    // Compute the actual local date (offset may push into next/prev day)
    var totalUtcMin = date.getTime() / 60000 + utcStartMin;
    var localDate = new Date((totalUtcMin + utcOffset * 60) * 60000);
    var days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    var months = ["January", "February", "March", "April", "May", "June",
                  "July", "August", "September", "October", "November", "December"];
    var dayName = days[localDate.getUTCDay()];
    var monthName = months[localDate.getUTCMonth()];
    var dayNum = localDate.getUTCDate();
    var year = localDate.getUTCFullYear();

    return dayName + ", " + monthName + " " + dayNum + ", " + year + " at " + timeStr;
  }

  /** Format offset number (e.g. -4, 5.5) as UTC label */
  function offsetLabel(offset) {
    var sign = offset >= 0 ? "+" : "-";
    var abs = Math.abs(offset);
    var h = Math.floor(abs);
    var m = Math.round((abs - h) * 60);
    return "UTC" + sign + h + (m ? ":" + (m < 10 ? "0" : "") + m : "");
  }

  /**
   * draftReply(slots, participants, meta) → string
   *
   * slots: array of selected rankedSlot objects (1 or more)
   * participants: [{name, utcOffset, ...}]
   * meta: {title, duration, organizer}
   */
  function draftReply(slots, participants, meta) {
    var title = meta.title || "Meeting";
    var organizer = meta.organizer || participants[0].name;
    var duration = meta.duration || 45;

    var lines = [];
    lines.push("Hi all,");
    lines.push("");

    if (slots.length === 1) {
      var slot = slots[0];
      lines.push(
        "I'd like to propose the following time for our " + title + " (" + duration + " min):"
      );
      lines.push("");
      participants.forEach(function (p) {
        var localStr = formatLocalDateTime(slot.date, slot.utcStartMin, p.utcOffset);
        lines.push("  • " + p.name + ": " + localStr + " (" + offsetLabel(p.utcOffset) + ")");
      });
      lines.push("");
      lines.push("Please let me know if this works for everyone.");
    } else {
      lines.push(
        "I'd like to propose the following options for our " +
          title +
          " (" +
          duration +
          " min). Please let me know which works best:"
      );
      lines.push("");
      slots.forEach(function (slot, idx) {
        lines.push("Option " + (idx + 1) + ":");
        participants.forEach(function (p) {
          var localStr = formatLocalDateTime(slot.date, slot.utcStartMin, p.utcOffset);
          lines.push("  • " + p.name + ": " + localStr + " (" + offsetLabel(p.utcOffset) + ")");
        });
        lines.push("");
      });
      lines.push("Please reply with your preferred option.");
    }

    lines.push("");
    lines.push(
      "I'll send a calendar invite once we confirm. Feel free to suggest an alternative if none of these work."
    );
    lines.push("");
    lines.push("Best,");
    lines.push(organizer);

    return lines.join("\n");
  }

  ns.email = {
    draftReply: draftReply,
    formatLocalDateTime: formatLocalDateTime,
    offsetLabel: offsetLabel,
  };
})();
