/**
 * live.js — トップの最上部の「動く画面」。class="pdl" の要素の中に、文書のウィンドウとポップアウトを作成して動作させる。
 *
 * 使い方: <div class="pdl" data-figure="c3"></div> を配置し、live.css・figures.js（図のデータ）・このファイルの順番に読み込む。
 *   data-figure は図の色の案（c1・c2・c3。make-live-figures.mjs の VARIANTS）。PlotdownLive.setFigure(要素, 案) で切り替える。
 * 動作の順番（製品の動作と同じ順番。ポップアウトを開いている間、製品の文書は編集できない）:
 *   1. 文書に `## ` と見出しの文字を入力する（`## ` の後の空白で見出しになる）。Enter の後に 1 文を入力する（`**` で囲むと太字になる）
 *   2. 図のポップアウトを開く。矢印の行の `A -> B` までを 50 ミリ秒未満の間隔で入力し、入力が止まると文書の図に矢印が描画される。
 *      続くラベルは 1 文字ごとに 50 ミリ秒以上の間隔で入力し、文書の図のラベルも 1 文字ずつ長くなる
 *      （製品のポップアウトは入力が 50 ミリ秒止まるたびに文書へ送信する。図は、その時点のコードを PlantUML で描画した SVG）
 *   3. 最後の状態で停止し、最初に戻る
 * 動きを減らす設定（prefers-reduced-motion）では最後の状態を表示して停止する。画面に表示されていない間は停止する。
 */
(function () {
  "use strict";

  /** 図のデータ（figures.js。make-live-figures.mjs の出力）と文書の倍率 */
  const FIG = window.PD_LIVE_FIGURES;
  const ZOOM = 1.25;
  /** 文書に入力する見出しと文（`**` は入力する文字。閉じの `**` の入力で太字になる） */
  const HEADING = "Booking flow";
  const SENTENCE = "The diagram shows what happens when an employee **books a room**.";
  /** ポップアウトに最初から表示するコードと、入力する矢印の行（見本の文書 Design.md の Booking flow） */
  const CODE_HEAD = ["@startuml", "!theme plain", "actor Employee #D9EFE3", 'participant "Web app" as Web #D3E3FA', 'participant "Booking API" as API #D3E3FA', "database Calendar #F9E3B0", ""];
  const CODE_TAIL = "@enduml";
  const ARROWS = [
    "Employee -> Web : Choose room and time",
    "Web -> API : Create booking",
    "API -> Calendar : Is the room free?",
    "Calendar --> API : Yes",
    "API --> Web : Booking confirmed",
    "Web --> Employee : Show confirmation",
  ];
  /** 入力の間隔（ミリ秒）。ポップアウトは入力が 50 ミリ秒止まると文書へ送信する。code は図を更新しない入力（50 ミリ秒未満）、
   *  label は 1 文字ごとに図を更新するラベルの入力（50 ミリ秒以上）、draw は入力が止まってから図が更新されるまで、arrow はラベルの入力を開始するまで */
  const T = { idle: 800, mark: 130, head: 65, enter: 280, text: 45, outline: 500, open: 450, settle: 550, code: 36, draw: 150, arrow: 300, label: 70, line: 450, hold: 3500, fade: 250 };

  const svg = (w, h, vb, body) => `<svg width="${w}" height="${h}" viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;
  const stroke = (d, sw) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const ICON = {
    sidebar: svg(16, 16, "0 0 16 16", '<rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M6 3v10" fill="none" stroke="currentColor" stroke-width="1.1"/>'),
    down: svg(16, 16, "0 0 16 16", stroke("M4.5 6.5L8 10l3.5-3.5", 1.4)),
    chevron: svg(14, 14, "0 0 16 16", stroke("M6 4l4 4-4 4", 1.4)),
    explorer: svg(16, 16, "0 0 16 16", stroke("M2 4.5h4l1.2 1.5H14v7.5H2z", 1.1)),
    search: svg(16, 16, "0 0 16 16", '<circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.2"/>' + stroke("M10.2 10.2l3.6 3.6", 1.3)),
    outline: svg(16, 16, "0 0 16 16", stroke("M2.5 3.5h11M5 6.5h8.5M7.5 9.5h6M5 12.5h8.5", 1.1)),
    collapse: svg(16, 16, "0 0 16 16", stroke("M5.5 3.5h7v7M3.5 5.5h7v7h-7z", 1.1) + stroke("M5.3 9h3.4", 1.1)),
    md: svg(16, 16, "0 0 208 128", '<rect x="5" y="5" width="198" height="118" rx="10" fill="none" stroke="currentColor" stroke-width="10"/><path d="m30 98v-68h20l20 25 20-25h20v68h-20v-39l-20 25-20-25v39zm125 0-30-33h20v-35h20v35h20z" fill="currentColor"/>'),
    lamp: svg(12, 12, "0 0 12 12", '<circle cx="6" cy="6" r="3.5" fill="currentColor"/>'),
    important: svg(20, 20, "0 0 16 16", '<path d="M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v9.5A1.75 1.75 0 0 1 14.25 13H8.06l-2.573 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25Zm1.75-.25a.25.25 0 0 0-.25.25v9.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-9.5a.25.25 0 0 0-.25-.25Zm7 2.25v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z"/>'),
    pause: '<svg class="pdl-pause" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" fill="currentColor"/></svg>',
    play: '<svg class="pdl-play" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 1.2l7.5 4.8L3 10.8z" fill="currentColor"/></svg>',
  };
  /** Windows のタイトルバーのボタン（最小化・最大化・閉じる） */
  const OS_BUTTONS = '<div class="pdl-os">'
    + `<span>${svg(10, 10, "0 0 10 10", '<path d="M0 5.5h10" stroke="currentColor" stroke-width="1"/>')}</span>`
    + `<span>${svg(10, 10, "0 0 10 10", '<rect x=".5" y=".5" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1"/>')}</span>`
    + `<span>${svg(10, 10, "0 0 10 10", '<path d="M0 0l10 10M10 0L0 10" stroke="currentColor" stroke-width="1"/>')}</span></div>`;
  const CARET = '<span class="pdl-caret"></span>';

  /** 文書のウィンドウの HTML（タイトルの行・メニューバー・サイドバー・文書・ステータスバー。順番と文字は Store の写真 1 と同じ） */
  function mainHtml() {
    const tab = (name, active) => `<div class="pdl-tab${active ? " is-active" : ""}"><span>${name}</span>`
      + `${active ? '<span class="pdl-dirty" data-pdl="dirty" hidden></span>' : ""}<span class="pdl-x">×</span></div>`;
    const file = (name, selected) => `<div class="pdl-node${selected ? " is-selected" : ""}"><span class="pdl-fi">${ICON.md}</span>${name}</div>`;
    const item = (text, cls, attr = "") => `<div class="pdl-oitem ${cls}"${attr}>${text}</div>`;
    const row = (cells, tag = "td") => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join("")}</tr>`;
    return '<div class="pdl-win pdl-main">'
      + `<div class="pdl-title"><div class="pdl-toggle"><span class="pdl-ib">${ICON.sidebar}</span></div><div class="pdl-gap"></div>`
      + `<div class="pdl-tabs">${tab("Architecture.md")}${tab("Design.md", true)}${tab("Meeting Notes.md")}${tab("Runbook.md")}<span class="pdl-ib pdl-add">+</span></div>`
      + `<div class="pdl-grab"></div><span class="pdl-ib">${ICON.down}</span>${OS_BUTTONS}</div>`
      + `<div class="pdl-menu">${["File", "Edit", "Paragraph", "Format", "Insert", "View", "Help"].map((m) => `<span>${m}</span>`).join("")}</div>`
      + '<div class="pdl-body"><div class="pdl-side"><div class="pdl-upper">'
      + `<div class="pdl-switcher"><span class="pdl-switch is-on">${ICON.explorer}</span><span class="pdl-switch">${ICON.search}</span>`
      + `<span class="pdl-switch">${ICON.outline}</span><span class="pdl-switch is-trailing">${ICON.collapse}</span></div>`
      + `<div class="pdl-node"><span class="pdl-chev">${ICON.chevron}</span>Room Booking</div>`
      + `<div class="pdl-children">${file("Architecture.md")}${file("Design.md", true)}${file("Meeting Notes.md")}${file("Runbook.md")}</div>`
      + '</div><div class="pdl-split"></div><div class="pdl-lower"><div class="pdl-ohead">Outline</div>'
      + item("Room Booking", "is-l1") + item("Goals", "is-active") + item(HEADING, "", ' data-pdl="outline" hidden')
      + item("Rules", "") + item("Booking states", "") + item("API", "") + item("Why we build this", "")
      + '</div></div><div class="pdl-handle"></div>'
      + '<div class="pdl-editor"><div class="pdl-doc">'
      + "<ul><li>Book a room in less than 30 seconds.<sup>[1]</sup></li><li>Never allow two bookings for the same room at the same time.</li>"
      + "<li>Free a room automatically when nobody checks in.</li></ul>"
      + `<div data-pdl="typed"></div><div class="pdl-fig" data-pdl="fig"></div>`
      + "<h2>Rules</h2><table>" + row(["Rule", "Value", "Reason"], "th") + row(["Longest booking", "4 hours", "Keeps rooms available"])
      + row(["Check-in window", "10 minutes", "Frees rooms that stay empty"]) + row(["Booking horizon", "30 days", "Matches the office calendar"]) + "</table>"
      + `<div class="pdl-alert"><div class="pdl-alert-title">${ICON.important}Important</div>`
      + "<p>A booking is confirmed only after the calendar accepts it. The web app must not show a room as booked before that.</p></div>"
      + '</div><div class="pdl-scroll"><div class="pdl-thumb"></div></div></div></div>'
      + `<div class="pdl-status"><span>768 px</span><span>125%</span><span>LF</span><span>UTF-8</span><span class="pdl-lamp">${ICON.lamp}</span></div>`
      + "</div>";
  }

  /** ポップアウトのウィンドウの HTML（タイトルの行とソースの表示） */
  function popHtml() {
    return `<div class="pdl-win pdl-pop" data-pdl="pop" hidden><div class="pdl-band">PlantUML${OS_BUTTONS}</div><div class="pdl-cm" data-pdl="cm"></div></div>`;
  }

  /** PlantUML の 1 行を色付けした HTML にする（製品のソースの表示の GitHub Light の色と、色の値の前の四角。Store の写真 1 と同じ） */
  function highlight(line) {
    const name = (s) => s.replace(/"[^"]*"|\bas\b|#?\w+/g, (m) => (m[0] === '"' ? `<span class="s">${m}</span>` : m === "as" ? '<span class="k">as</span>' : `${m[0] === "#" ? `<span class="pdl-swatch" style="background-color:${m}"></span>` : ""}<span class="n">${m}</span>`));
    let m;
    if (/^@(startuml|enduml)$/.test(line)) return `<span class="k">${line}</span>`;
    if ((m = /^(!theme)( .*)?$/.exec(line))) return `<span class="p">${m[1]}</span>${m[2] ? ` <span class="n">${m[2].slice(1)}</span>` : ""}`;
    if ((m = /^(actor|participant|database)( .*)$/.exec(line))) return `<span class="k">${m[1]}</span>${name(m[2])}`;
    if ((m = /^(\w+)( +)(--?>)( *)(\w*)(.*)$/.exec(line))) {
      return `<span class="n">${m[1]}</span>${m[2]}<span class="k">${m[3].replace(">", "&gt;")}</span>${m[4]}${m[5] ? `<span class="n">${m[5]}</span>` : ""}${m[6].replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}`;
    }
    return line.replace(/>/g, "&gt;");
  }

  /** 文の入力済みの部分を HTML にする。閉じの `**` まで入力済みの範囲は太字、途中は入力した文字のまま */
  const sentenceHtml = (typed) => typed.replace(/\*\*([^*]+)\*\*/, "<strong>$1</strong>");

  function mount(root) {
    if (!FIG) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    root.setAttribute("role", "img");
    const alt = root.getAttribute("aria-label") || root.querySelector("img")?.getAttribute("alt");
    root.setAttribute("aria-label", alt || "A Plotdown window showing a design document with a sequence diagram, and in front of it a smaller window with the PlantUML code of the diagram");
    root.innerHTML = `<div class="pdl-canvas" aria-hidden="true">${mainHtml()}${popHtml()}</div>`;
    const q = (name) => root.querySelector(`[data-pdl="${name}"]`);
    const el = { typed: q("typed"), dirty: q("dirty"), outline: q("outline"), pop: q("pop"), cm: q("cm"), fig: q("fig") };
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pdl-ctl";
    button.setAttribute("aria-label", "Pause animation");
    button.innerHTML = ICON.pause + ICON.play;
    root.after(button);
    /* ボタンは .pdl の左上を基準に配置するので、.pdl と同じ親の中で .pdl の位置に合わせる */
    const place = () => {
      root.style.setProperty("--pdl-s", String(root.clientWidth / 1804));
      button.style.setProperty("--pdl-s", String(root.clientWidth / 1804));
      button.style.marginLeft = `${root.offsetLeft}px`;
      button.style.marginTop = `${root.offsetTop}px`;
    };
    new ResizeObserver(place).observe(root);
    place();

    /* 画面の状態を更新する関数 */
    let code = [];
    let caretLine = 0;
    const showTyped = (html) => { el.typed.innerHTML = html; };
    /* 図の状態（FIG.states の位置）を SVG にして表示する。基になる SVG の数値を差分の値に、ラベルの文字と仮の色を置き換える */
    let shown = 0;
    const cache = new Map();
    const figureSvg = (at, name) => {
      const state = FIG.states[at];
      const diff = new Map();
      for (let i = 0; i < state.d.length; i += 2) diff.set(state.d[i], state.d[i + 1]);
      let n = 0;
      let out = FIG.bases[state.b].replace(/-?\d+(?:\.\d+)?/g, (num) => { const v = diff.get(n); n += 1; return v === undefined ? num : v; }).replace("\u0001", () => state.t);
      for (const key of Object.keys(FIG.place)) out = out.split(FIG.place[key]).join(FIG.colors[name][key]);
      return out.replace(/ width="([\d.]+)" height="([\d.]+)">/, (_m, w, h) => ` width="${w * ZOOM}" height="${h * ZOOM}">`);
    };
    const showFigure = (at) => {
      shown = at;
      const name = FIG.colors[root.dataset.figure] ? root.dataset.figure : "c3";
      const key = `${name}:${at}`;
      if (!cache.has(key)) cache.set(key, figureSvg(at, name));
      el.fig.innerHTML = cache.get(key);
    };
    const showCode = () => {
      el.cm.innerHTML = code.map((line, i) => `<div class="pdl-line${i === caretLine ? " is-active" : ""}"><span class="pdl-no">${i + 1}</span>`
        + `<span class="pdl-code">${highlight(line)}${i === caretLine ? CARET : ""}</span></div>`).join("");
    };
    const first = () => {
      code = [...CODE_HEAD, CODE_TAIL];
      caretLine = CODE_HEAD.length - 1;
      showTyped(`<p>${CARET}&#8203;</p>`);
      showFigure(0);
      showCode();
      el.dirty.hidden = true;
      el.outline.hidden = true;
      el.pop.hidden = true;
      root.classList.remove("is-resetting");
    };

    /* 動作の一覧。[直前の動作からの待ち時間（ミリ秒）, 動作] の順番に実行する */
    const steps = [];
    const add = (wait, run) => steps.push([wait, run]);
    const h2 = `<h2>${HEADING}</h2>`;
    add(T.idle, () => { showTyped(`<p>#${CARET}</p>`); el.dirty.hidden = false; });
    add(T.mark, () => showTyped(`<p>##${CARET}</p>`));
    add(T.mark, () => showTyped(`<h2>${CARET}&#8203;</h2>`));
    for (let i = 1; i <= HEADING.length; i++) add(T.head, () => showTyped(`<h2>${HEADING.slice(0, i)}${CARET}</h2>`));
    add(T.enter, () => showTyped(`${h2}<p>${CARET}&#8203;</p>`));
    for (let i = 1; i <= SENTENCE.length; i++) add(i === 1 ? T.enter : T.text, () => showTyped(`${h2}<p>${sentenceHtml(SENTENCE.slice(0, i))}${CARET}</p>`));
    add(T.outline, () => { el.outline.hidden = false; });
    add(T.open, () => { showTyped(`${h2}<p>${sentenceHtml(SENTENCE)}</p>`); el.pop.hidden = false; });
    ARROWS.forEach((arrow, n) => {
      add(n === 0 ? T.settle : T.line, () => { code.splice(caretLine + 1, 0, ""); caretLine += 1; showCode(); });
      const cut = arrow.indexOf(" : ");
      const type = (i) => { code[caretLine] = arrow.slice(0, i); showCode(); };
      const figs = FIG.lines[n];
      for (let i = 1; i <= cut; i++) add(T.code, () => type(i));
      add(T.draw, () => showFigure(figs.none));
      for (let i = cut + 1; i <= cut + 4; i++) add(i === cut + 1 ? T.arrow : T.code, () => type(i));
      /* ラベルの 2 文字目からは、1 文字を入力するときに、その前の文字までのコードで描画した図を表示する */
      for (let k = 2; k <= figs.label.length; k++) add(T.label, () => { type(cut + 3 + k); showFigure(figs.label[k - 2]); });
      add(T.draw, () => showFigure(figs.label[figs.label.length - 1]));
    });

    /* 進行。next は実行済みの動作の数。停止している間（ボタンで停止・画面に表示されていない）はタイマーを設定しない */
    let next = 0;
    let timer = 0;
    let paused = reduce.matches;
    let visible = false;
    const finish = () => { first(); steps.forEach(([, run]) => run()); next = steps.length; };
    const tick = () => {
      timer = 0;
      if (next < steps.length) {
        steps[next][1]();
        next += 1;
        schedule();
      } else if (!root.classList.contains("is-resetting")) {
        root.classList.add("is-resetting");
        timer = window.setTimeout(tick, T.fade);
      } else {
        first();
        next = 0;
        schedule();
      }
    };
    const schedule = () => {
      if (timer || paused || !visible || document.hidden) return;
      const wait = next < steps.length ? steps[next][0] : root.classList.contains("is-resetting") ? T.fade : T.hold;
      timer = window.setTimeout(tick, wait);
    };
    const stop = () => { window.clearTimeout(timer); timer = 0; };
    const sync = () => {
      button.setAttribute("aria-pressed", String(paused));
      root.classList.toggle("is-paused", paused);
      if (paused) { stop(); if (root.classList.contains("is-resetting")) { first(); next = 0; } } else schedule();
    };
    button.addEventListener("click", () => { paused = !paused; sync(); });
    reduce.addEventListener("change", () => { paused = reduce.matches; if (paused) finish(); sync(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else schedule(); });
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) schedule(); else stop();
    }, { threshold: 0.2 }).observe(root);

    /* 図の色の案を切り替える */
    root.pdlSetFigure = (name) => { root.dataset.figure = name; showFigure(shown); };
    if (paused) finish(); else first();
    sync();
  }

  window.PlotdownLive = {
    mount,
    setFigure: (root, name) => root.pdlSetFigure && root.pdlSetFigure(name),
  };
  document.querySelectorAll(".pdl").forEach(mount);
})();
