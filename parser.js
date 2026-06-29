/**
 * parser.js
 * Email-thread heuristics: name & time extraction.
 * Exposes: window.Negotiator.parser
 */
(function () {
  var ns = (window.Negotiator = window.Negotiator || {});

  // -------------------------------------------------------
  // Name extraction heuristics
  // -------------------------------------------------------

  /**
   * Extract candidate participant names from an email thread.
   * Looks at From/To/Cc headers, greeting lines, and sign-offs.
   */
  function extractNames(text) {
    var names = [];

    // From/To/Cc header names: "John Smith <john@example.com>"
    var headerRe = /^(?:From|To|Cc|Reply-To):(.+)$/gim;
    var m;
    while ((m = headerRe.exec(text)) !== null) {
      var headerVal = m[1];
      // "Name <email>" pattern
      var namedEmail = /([A-Z][a-zA-ZÀ-ÿ]+(?: [A-Z][a-zA-ZÀ-ÿ]+)+)\s*</g;
      var nm;
      while ((nm = namedEmail.exec(headerVal)) !== null) {
        names.push(nm[1].trim());
      }
    }

    // Greeting lines: "Hi John,", "Dear Maria,"
    var greetRe = /(?:Hi|Hey|Hello|Dear|Thanks?[,.]?\s+)\s+([A-Z][a-zA-ZÀ-ÿ]+)[\s,!]/g;
    while ((m = greetRe.exec(text)) !== null) {
      names.push(m[1].trim());
    }

    // Sign-off lines (short capitalized word at start of a line, preceded by "Best,", "Regards,", etc.)
    var signoffRe = /(?:Best|Regards|Cheers|Thanks|Sincerely)[,.]?\s*\n([A-Z][a-zA-ZÀ-ÿ]+)/g;
    while ((m = signoffRe.exec(text)) !== null) {
      names.push(m[1].trim());
    }

    // Deduplicate
    var seen = {};
    return names.filter(function (n) {
      if (n.length < 2) return false;
      if (seen[n.toLowerCase()]) return false;
      seen[n.toLowerCase()] = true;
      return true;
    });
  }

  // -------------------------------------------------------
  // Time/date extraction heuristics
  // -------------------------------------------------------

  var WEEKDAY_RE = /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/gi;
  var TIME_RE = /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/gi;
  var RELATIVE_RE = /\b(next\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|week)|tomorrow|today|morning|afternoon|evening|EOD|end of day)\b/gi;
  var DATE_SLASH_RE = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;

  function extractTimes(text) {
    var mentions = [];
    var m;

    while ((m = WEEKDAY_RE.exec(text)) !== null) {
      mentions.push({ type: "weekday", text: m[0] });
    }
    while ((m = TIME_RE.exec(text)) !== null) {
      mentions.push({ type: "time", text: m[0].trim() });
    }
    while ((m = RELATIVE_RE.exec(text)) !== null) {
      mentions.push({ type: "relative", text: m[0].trim() });
    }
    while ((m = DATE_SLASH_RE.exec(text)) !== null) {
      mentions.push({ type: "date", text: m[0].trim() });
    }

    // Deduplicate by text (case-insensitive)
    var seen = {};
    return mentions.filter(function (x) {
      var key = x.text.toLowerCase();
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  // -------------------------------------------------------
  // LLM/NLP stub — intentionally unimplemented
  // -------------------------------------------------------

  /**
   * STUB: a real NLP/LLM integration would POST `text` to an endpoint
   * and return structured {participants, constraints, timezones}.
   * Intentionally left unimplemented to keep the app offline & key-free.
   *
   * To implement: replace the body with a fetch() call to your preferred
   * LLM provider (e.g. OpenAI /v1/chat/completions) with a system prompt
   * instructing it to extract scheduling data as JSON.
   */
  function llmParseStub(text) {
    // Falls back to heuristic parse
    return parseThread(text);
  }

  // -------------------------------------------------------
  // Public API
  // -------------------------------------------------------

  function parseThread(text) {
    return {
      names: extractNames(text),
      mentionedTimes: extractTimes(text),
    };
  }

  ns.parser = {
    parseThread: parseThread,
    llmParseStub: llmParseStub,
    extractNames: extractNames,
    extractTimes: extractTimes,
  };
})();
