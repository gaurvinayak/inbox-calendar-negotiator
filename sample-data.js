/**
 * sample-data.js
 * Preloaded sample thread + 3 participants for first-load demo.
 * Exposes: window.Negotiator.sampleData
 */
(function () {
  var ns = (window.Negotiator = window.Negotiator || {});

  ns.sampleData = {
    thread: [
      "From: Aisha Khan <aisha@globex.co.uk>",
      "To: Sam Rivera <sam@acme.com>",
      "Cc: Diego Morales <diego@acme.com>",
      "Subject: Re: Q3 partnership sync",
      "",
      "Hi Sam,",
      "",
      "Thanks for setting this up. I'm in London, so afternoons your time work",
      "best for me. Tuesday or Wednesday next week ideally — I'm out Thursday.",
      "",
      "Best,",
      "Aisha",
      "",
      "> On Mon, Sam Rivera wrote:",
      "> Hi both, let's find 45 minutes next week for the partnership review.",
      "> I'm in New York. Diego, you're on the West Coast, right?",
      ">",
      "> > Diego here — yep, San Francisco. Mornings are tight for me before 9,",
      "> > and I have a hard stop at 4pm my time. Tuesday afternoon (yours) is great.",
    ].join("\n"),

    participants: [
      {
        id: "p1",
        name: "Sam Rivera (You)",
        utcOffset: -4,
        workStart: "09:00",
        workEnd: "17:00",
        weekendsOff: true,
      },
      {
        id: "p2",
        name: "Aisha Khan",
        utcOffset: 1,
        workStart: "09:00",
        workEnd: "18:00",
        weekendsOff: true,
      },
      {
        id: "p3",
        name: "Diego Morales",
        utcOffset: -7,
        workStart: "08:00",
        workEnd: "16:00",
        weekendsOff: true,
      },
    ],

    params: {
      durationMin: 45,
      daysAhead: 7,
      earliestLocalHour: 7,
      latestLocalHour: 20,
      allowWeekends: false,
      topN: 8,
    },
  };
})();
