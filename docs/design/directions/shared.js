// Shared renderer for the #480 design directions. Each direction page sets
// window.DIRECTION and its own CSS tokens; this file draws the 4 screens
// (Landing, Today, Find Jobs, Applications) once in light and once in dark.
// Every block carries data-c="<shadcn component>" so the source component is
// visible with the "Show components" toggle.
(function () {
  var D = window.DIRECTION;
  var STEPS = [
    { key: "find", label: "Find", hint: "12 new matches", n: 12 },
    { key: "prep", label: "Prep", hint: "1 needs your facts", n: 1 },
    { key: "apply", label: "Apply", hint: "1 ready to approve", n: 1 },
    { key: "track", label: "Track", hint: "4 sent so far", n: 4 },
  ];
  var JOBS = [
    {
      t: "Senior Frontend Engineer",
      c: "Linear",
      l: "Remote · EU",
      s: 92,
      r: [
        "React + TypeScript, 6 yrs verified",
        "Remote matches your preference",
      ],
      b: null,
    },
    {
      t: "Staff Product Engineer",
      c: "Vercel",
      l: "Remote · Global",
      s: 87,
      r: ["Next.js production work verified", "Salary in your range"],
      b: null,
    },
    {
      t: "Frontend Lead",
      c: "Ramp",
      l: "New York · Hybrid",
      s: 74,
      r: ["Leadership claim verified"],
      b: "Needs US work authorization",
    },
    {
      t: "Software Engineer, Growth",
      c: "Notion",
      l: "Remote · EU",
      s: 69,
      r: ["Experiment tooling experience"],
      b: null,
    },
  ];
  var APPS = [
    {
      t: "Senior Frontend Engineer",
      c: "Linear",
      st: "Ready to approve",
      tone: "warn",
      step: "Apply",
      d: "Today",
    },
    {
      t: "Product Engineer",
      c: "Raycast",
      st: "Needs your facts",
      tone: "warn",
      step: "Prep",
      d: "Today",
    },
    {
      t: "Frontend Engineer",
      c: "Figma",
      st: "Submitted · confirmed",
      tone: "ok",
      step: "Track",
      d: "2 days ago",
    },
    {
      t: "UI Engineer",
      c: "Stripe",
      st: "Interview Thu 10:00",
      tone: "muted",
      step: "Track",
      d: "4 days ago",
    },
    {
      t: "Web Engineer",
      c: "Spotify",
      st: "Outcome unknown",
      tone: "warn",
      step: "Track",
      d: "1 week ago",
    },
    {
      t: "Engineer II",
      c: "Shopify",
      st: "Rejected",
      tone: "bad",
      step: "Track",
      d: "2 weeks ago",
    },
  ];

  function el(html) {
    var t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }
  function icon(name) {
    var p =
      {
        find: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
        prep: '<path d="M4 20h16"/><path d="M6 16 16 6l2 2L8 18H6z"/>',
        apply: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
        track: '<path d="M3 12h4l3 8 4-16 3 8h4"/>',
        today:
          '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
        career:
          '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
        check: '<path d="m5 12 5 5 9-10"/>',
      }[name] || "";
    return (
      '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      p +
      "</svg>"
    );
  }
  function badge(text, tone) {
    return (
      '<span data-c="Badge" class="badge t-' +
      (tone || "muted") +
      '">' +
      text +
      "</span>"
    );
  }
  function btn(text, kind) {
    return (
      '<button data-c="Button" class="btn ' +
      (kind || "primary") +
      '">' +
      text +
      "</button>"
    );
  }

  // --- Step strip: the 4-step story, drawn differently per direction -------
  function steps(active, withCounts) {
    var cls = "steps steps-" + D.steps;
    return (
      '<ol data-c="' +
      D.stepsComponent +
      '" class="' +
      cls +
      '">' +
      STEPS.map(function (s, i) {
        return (
          '<li class="step' +
          (s.key === active ? " on" : "") +
          '"><span class="dot">' +
          (D.steps === "rail" ? icon(s.key) : i + 1) +
          '</span><span class="lbl"><b>' +
          s.label +
          "</b>" +
          (withCounts ? "<small>" + s.hint + "</small>" : "") +
          "</span></li>"
        );
      }).join("") +
      "</ol>"
    );
  }

  // --- App shell ------------------------------------------------------------
  function shell(page, active, body) {
    if (D.shell === "topbar") {
      var tabs = ["Today", "Find Jobs", "Applications", "My Career"]
        .map(function (n) {
          return '<a class="' + (n === page ? "on" : "") + '">' + n + "</a>";
        })
        .join("");
      return (
        '<div class="app topbar"><header data-c="NavigationMenu" class="tb"><span class="logo">NextJob</span><nav>' +
        tabs +
        '</nav><span class="sp"></span><span data-c="Avatar" class="avatar">SA</span></header><main>' +
        body +
        "</main></div>"
      );
    }
    var nav;
    if (D.shell === "steps") {
      nav =
        '<a class="' +
        (page === "Today" ? "on" : "") +
        '">' +
        icon("today") +
        'Today</a><div class="grp">Your search</div>' +
        STEPS.map(function (s) {
          var on =
            (page === "Find Jobs" && s.key === "find") ||
            (page === "Applications" && s.key === active);
          return (
            '<a class="' +
            (on ? "on" : "") +
            '">' +
            icon(s.key) +
            s.label +
            '<span class="cnt">' +
            s.n +
            "</span></a>"
          );
        }).join("") +
        '<div class="grp">Profile</div><a>' +
        icon("career") +
        "My Career</a>";
    } else {
      nav = [
        ["Today", "today"],
        ["Find Jobs", "find"],
        ["Applications", "track"],
        ["My Career", "career"],
      ]
        .map(function (n) {
          return (
            '<a class="' +
            (n[0] === page ? "on" : "") +
            '">' +
            icon(n[1]) +
            n[0] +
            "</a>"
          );
        })
        .join("");
    }
    return (
      '<div class="app sidebar"><aside data-c="Sidebar"><span class="logo">NextJob</span><nav>' +
      nav +
      '</nav><div class="me" data-c="Avatar"><span class="avatar">SA</span>Sara A.</div></aside><main>' +
      body +
      "</main></div>"
    );
  }
  function head(title, sub, action) {
    return (
      '<div class="ph"><div><h1>' +
      title +
      "</h1><p>" +
      sub +
      "</p></div>" +
      (action ? btn(action) : "") +
      "</div>"
    );
  }

  // --- Screens --------------------------------------------------------------
  function landing() {
    var mini =
      '<div class="mini" data-c="Card">' +
      steps("apply", true) +
      '<div class="mrow"><b>Senior Frontend Engineer · Linear</b>' +
      badge("Ready to approve", "warn") +
      btn("Approve & open", "primary sm") +
      "</div></div>";
    return (
      '<div class="land"><header class="lnav" data-c="NavigationMenu"><span class="logo">NextJob</span><nav><a>Product</a><a>Pricing</a><a>Privacy</a></nav><span class="sp"></span>' +
      btn("Sign in", "ghost") +
      btn("Try it free") +
      "</header>" +
      '<section class="hero"><div class="hcopy">' +
      badge("Only facts you have verified", "ok") +
      "<h1>" +
      D.headline +
      '</h1><p>Paste your CV once. NextJob finds roles that fit, prepares each application from your verified facts, and tracks every reply. You approve each one, submit it yourself, and confirm it was sent.</p><div class="cta">' +
      btn("Paste your CV — free preview") +
      btn("See how it works", "outline") +
      '</div></div><div class="hshot">' +
      mini +
      "</div></section>" +
      '<section class="how" data-c="Card"><h2>How it works</h2>' +
      steps(null, false) +
      '<div class="howg">' +
      [
        [
          "Find",
          "Roles from Greenhouse, Lever and Ashby, scored with reasons and deal-breakers.",
        ],
        [
          "Prep",
          "A CV and answers built only from facts you verified. No invented skills.",
        ],
        [
          "Apply",
          "Approve, and NextJob opens the job's application page. Where supported, the extension fills it in. You submit, then confirm; NextJob keeps a receipt.",
        ],
        [
          "Track",
          "Replies, interviews and outcomes in one list, with the next step.",
        ],
      ]
        .map(function (x) {
          return "<div><b>" + x[0] + "</b><p>" + x[1] + "</p></div>";
        })
        .join("") +
      "</div></section></div>"
    );
  }
  function today() {
    var body =
      head(
        "Good morning, Sara",
        "1 application is ready for you to approve.",
        "Review 1 application",
      ) +
      steps("apply", true) +
      '<div class="grid2"><div data-c="Card" class="card"><h3>Do next</h3>' +
      [
        ["Approve the Linear application", "Apply", "warn", "Review"],
        ["Add your end date at Acme", "Prep", "warn", "Add fact"],
        ["Prep Vercel — 87% match", "Find", "muted", "Prep"],
        ["Interview with Stripe Thu 10:00", "Track", "muted", "Prepare"],
      ]
        .map(function (r) {
          return (
            '<div class="row"><div><b>' +
            r[0] +
            "</b>" +
            badge(r[1], r[2]) +
            "</div>" +
            btn(r[3], "outline sm") +
            "</div>"
          );
        })
        .join("") +
      '</div><div data-c="Card" class="card"><h3>Your profile</h3><div data-c="Progress" class="prog"><span style="width:78%"></span></div><p class="mut">31 of 40 facts verified</p><div class="row"><b>9 facts to check</b>' +
      btn("Check facts", "ghost sm") +
      "</div></div></div>";
    return shell("Today", "apply", body);
  }
  function jobs() {
    var body =
      head(
        "Find Jobs",
        "Roles that fit your verified profile, best first.",
        null,
      ) +
      steps("find", false) +
      '<div class="filters"><div data-c="InputGroup" class="input">' +
      icon("find") +
      "Frontend, remote, EU</div>" +
      ["Remote", "Salary ≥ €90k", "Visa not needed"]
        .map(function (f) {
          return '<span data-c="Toggle" class="chip">' + f + "</span>";
        })
        .join("") +
      "</div>" +
      JOBS.map(function (j) {
        return (
          '<div data-c="Item" class="job"><div data-c="Meter" class="score"><b>' +
          j.s +
          '</b><small>fit</small></div><div class="jb"><b>' +
          j.t +
          '</b><span class="mut">' +
          j.c +
          " · " +
          j.l +
          "</span><ul>" +
          j.r
            .map(function (r) {
              return "<li>" + icon("check") + r + "</li>";
            })
            .join("") +
          (j.b ? '<li class="bad">✕ ' + j.b + "</li>" : "") +
          "</ul></div>" +
          btn(
            j.b ? "Not eligible" : "Prep application",
            j.b ? "outline sm dis" : "primary sm",
          ) +
          "</div>"
        );
      }).join("");
    return shell("Find Jobs", "find", body);
  }
  function apps() {
    var body =
      head(
        "Applications",
        "Everything you have prepared, sent and heard back on.",
        "Approve 1 ready",
      ) +
      steps("track", true) +
      '<div data-c="Tabs" class="tabs"><a class="on">All 6</a><a>Needs you 3</a><a>Waiting 2</a><a>Closed 1</a></div><table data-c="Table"><thead><tr><th>Role</th><th>Step</th><th>Status</th><th>Updated</th><th></th></tr></thead><tbody>' +
      APPS.map(function (a) {
        return (
          "<tr><td><b>" +
          a.t +
          '</b><span class="mut"> · ' +
          a.c +
          "</span></td><td>" +
          a.step +
          "</td><td>" +
          badge(a.st, a.tone) +
          '</td><td class="mut">' +
          a.d +
          "</td><td>" +
          (a.tone === "warn" ? btn("Open", "outline sm") : "") +
          "</td></tr>"
        );
      }).join("") +
      "</tbody></table>";
    return shell("Applications", "track", body);
  }

  // --- Mount ----------------------------------------------------------------
  var screens = [
    ["Landing", landing],
    ["Today", today],
    ["Find Jobs", jobs],
    ["Applications", apps],
  ];
  var root = document.getElementById("screens");
  screens.forEach(function (s) {
    root.appendChild(el('<h2 class="sname">' + s[0] + "</h2>"));
    var pair = el('<div class="pair"></div>');
    ["light", "dark"].forEach(function (mode) {
      var f = el(
        '<figure class="frame ' +
          mode +
          '"><figcaption>' +
          mode +
          "</figcaption></figure>",
      );
      f.appendChild(el('<div class="screen">' + s[1]() + "</div>"));
      pair.appendChild(f);
    });
    root.appendChild(pair);
  });
  document.getElementById("toggle").addEventListener("change", function (e) {
    document.body.classList.toggle("show-c", e.target.checked);
  });
})();
