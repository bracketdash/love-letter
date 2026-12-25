/* Love Letter Helper: the page. The odds and advice live in deduce.js. */
(() => {
  "use strict";
  const D = window.LoveDeduce;
  const STORAGE_KEY = "love-letter";
  const HISTORY_LIMIT = 200;
  const TOP_PLAYS = 3;
  const CARDS = D.NAMES.map((_, c) => c);

  const $ = (id) => document.getElementById(id);
  const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const name = (card) => D.NAMES[card];

  /* ---------- the round, saved with an undo history ---------- */

  const saved = Playset.store.read(STORAGE_KEY) || {};
  let game = D.normalize(saved.state);
  let history = Playset.store.history(HISTORY_LIMIT, saved.history, D.normalize);
  let draft = {};      // the turn being logged, as far as it's been filled in
  let now = null;      // { S, error }: the round so far
  let plays = [];      // ways to play your turn, best first
  let advised = "";    // the turn `plays` is about
  let allPlays = false;
  const cache = {};

  const ready = () => !D.problem(game);
  const who = (p) => (p === 0 ? "You" : game.names[p] || `Player ${p + 1}`);
  const whom = (p) => (p === 0 ? "you" : who(p));
  const short = (p) => (game.names[p] ? game.names[p].slice(0, 5) : `P${p + 1}`);
  const value = (card) => D.EDITIONS[game.edition].values[card];
  const inDeck = () => CARDS.filter((c) => game.deck[c]);
  const total = (deck) => deck.reduce((a, b) => a + b, 0);

  const save = () => Playset.store.write(STORAGE_KEY, { state: game, history: history.list }, { shrink: () => history.halve() });

  function change(next) {
    history.push(game);
    game = D.normalize(next);
    draft = {};
    update();
  }

  /* ---------- rows of chips ----------
     Tab goes to one chip in each row, and the arrow keys to the others. */

  /** Draw a row: each chip is { value, text, on, off, label }. The focus stays on the same chip. */
  function chips(box, list) {
    const had = box.contains(document.activeElement) ? document.activeElement.dataset.value : null;
    box.innerHTML = list.map(({ value: v, text, on, off, label }) =>
      `<button type="button" class="ps-chip" data-value="${v}" aria-pressed="${!!on}"${off ? " disabled" : ""}${label ? ` aria-label="${esc(label)}"` : ""}>${esc(text)}</button>`).join("");
    const all = [...box.children];
    const free = all.filter((b) => !b.disabled);
    const stop = free.find((b) => b.dataset.value === had) || free.find((b) => b.getAttribute("aria-pressed") === "true") || free[0];
    all.forEach((b) => { b.tabIndex = b === stop ? 0 : -1; });
    if (had !== null && stop) stop.focus({ preventScroll: true });
  }

  document.addEventListener("keydown", (e) => {
    const box = e.target.closest && e.target.closest(".chips");
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!box || !step) return;
    e.preventDefault();
    const free = [...box.children].filter((b) => !b.disabled);
    const to = free[(free.indexOf(e.target) + step + free.length) % free.length];
    free.forEach((b) => { b.tabIndex = b === to ? 0 : -1; });
    to.focus();
  });

  const onChip = (box, fn) => box.addEventListener("click", (e) => {
    const b = e.target.closest(".ps-chip");
    if (b) fn(+b.dataset.value, b);
  });

  /* ---------- the deck ---------- */

  $("deck").innerHTML = CARDS.map((c) => `<div class="deck-row"><label class="ps-check"><input type="checkbox" data-c="${c}" /><span class="value"></span> ${name(c)}</label>` +
    `<div class="ps-stepper" role="group" aria-label="How many: ${name(c)}"><button type="button" data-c="${c}" data-by="-1" aria-label="One fewer ${name(c)}">−</button><output></output><button type="button" data-c="${c}" data-by="1" aria-label="One more ${name(c)}">+</button></div></div>`).join("");

  /** The deck in a few words: how many cards, and what's been left out or changed. */
  function deckText() {
    const usual = D.EDITIONS[game.edition].deck, gone = CARDS.filter((c) => usual[c] && !game.deck[c]);
    const changed = CARDS.some((c) => game.deck[c] !== usual[c] && !gone.includes(c));
    const many = (c) => (usual[c] < 2 ? name(c) : c === D.SPY ? "Spies" : `${name(c)}s`);
    return `${total(game.deck)} cards${gone.length ? `, no ${gone.length > 2 ? `${gone.length} of the usual cards` : gone.map(many).join(" or ")}` : ""}${changed ? ", changed" : ""}`;
  }

  function drawDeck() {
    $("deck-sum").textContent = deckText();
    [...$("deck").children].forEach((row, c) => {
      const n = game.deck[c];
      row.classList.toggle("is-out", !n);
      row.querySelector("input").checked = n > 0;
      row.querySelector(".value").textContent = value(c);
      row.querySelector("output").textContent = n;
      const [less, more] = row.querySelectorAll("button");
      less.disabled = n === 0;
      more.disabled = n === D.MOST;
    });
    const usual = (e) => D.EDITIONS[e].deck.every((n, c) => n === game.deck[c]) && game.edition === e;
    $("edition").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(usual(b.dataset.edition))));
  }

  const setCount = (c, n) => change({ ...game, deck: game.deck.map((k, x) => (x === c ? n : k)) });

  $("deck").addEventListener("change", (e) => {
    const c = +e.target.dataset.c;
    setCount(c, e.target.checked ? D.EDITIONS[game.edition].deck[c] || D.EDITIONS.new.deck[c] : 0);
  });
  $("deck").addEventListener("click", (e) => {
    const b = e.target.closest("[data-by]");
    if (!b) return;
    const row = b.parentElement;
    setCount(+b.dataset.c, game.deck[b.dataset.c] + +b.dataset.by);
    if (b.disabled) [...row.querySelectorAll("button")].find((x) => !x.disabled).focus();
  });
  $("edition").addEventListener("click", (e) => {
    const b = e.target.closest("[data-edition]");
    if (b) change({ ...game, edition: b.dataset.edition, deck: D.EDITIONS[b.dataset.edition].deck });
  });

  /* ---------- setting up ---------- */

  const cardChip = (c, more) => ({ value: c, text: `${value(c)} ${name(c)}`, ...more });

  function drawSetup() {
    const n = game.names.length;
    $("count").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.n === n)));
    $("players").innerHTML = game.names.map((text, p) => (p ? `<input type="text" data-p="${p}" value="${esc(text)}" placeholder="Player ${p + 1}" aria-label="Name of player ${p + 1}" maxlength="12" autocomplete="off" />` : "")).join("");
    chips($("first"), game.names.map((_, p) => ({ value: p, text: who(p), on: p === game.first })));
    const used = (c) => game.faceUp.filter((x) => x === c).length;
    $("face-up-box").hidden = n !== 2;
    $("face-up-count").textContent = `(${game.faceUp.length} of 3)`;
    $("face-up-clear").hidden = !game.faceUp.length;
    chips($("face-up"), inDeck().map((c) => cardChip(c, {
      on: used(c) > 0, off: game.faceUp.length > 2 || used(c) + (game.mine === c) >= game.deck[c],
      ...(used(c) > 1 ? { text: `${value(c)} ${name(c)} ×${used(c)}` } : {}),
    })));
    chips($("mine"), inDeck().map((c) => cardChip(c, { on: c === game.mine, off: used(c) >= game.deck[c] })));
    const wrong = D.problem(game);
    $("problem").textContent = wrong;
    $("problem").hidden = !wrong;
    $("start").disabled = !!wrong;
    $("start").textContent = game.log.length ? "Back to the round" : "Start";
  }

  $("count").innerHTML = [2, 3, 4, 5, 6].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join("");
  $("count").addEventListener("click", (e) => {
    const b = e.target.closest("[data-n]"), n = b && +b.dataset.n;
    if (!n || n === game.names.length) return;
    // The log is about who sat where, so it can't carry over.
    change({ ...game, names: Array.from({ length: n }, (_, p) => game.names[p] || ""), log: [] });
  });

  /** Do this once nothing is being pressed. Tapping something else is what ends typing a name, and a redraw in the middle of that tap would lose it. */
  let pressing = false;
  document.addEventListener("pointerdown", () => { pressing = true; }, true);
  for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => { pressing = false; }, true);
  function afterTap(job) {
    if (!pressing) return void setTimeout(job);
    const done = new AbortController();
    for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => { done.abort(); setTimeout(job); }, { signal: done.signal });
  }

  $("players").addEventListener("change", (e) => {
    const p = +e.target.dataset.p, names = game.names.slice();
    names[p] = e.target.value.trim();
    // A name changes nothing else, so an unfinished turn stays.
    history.push(game);
    game = D.normalize({ ...game, names });
    save();
    $("undo").disabled = false;
    afterTap(() => {
      chips($("first"), game.names.map((_, q) => ({ value: q, text: who(q), on: q === game.first })));
      drawNotebook();
      drawResults();
    });
  });

  onChip($("first"), (p) => { if (p !== game.first) change({ ...game, first: p, log: [] }); });
  onChip($("face-up"), (c) => change({ ...game, faceUp: [...game.faceUp, c], log: [] }));
  $("face-up-clear").addEventListener("click", () => {
    change({ ...game, faceUp: [], log: [] });
    $("face-up").querySelector('[tabindex="0"]').focus();
  });
  onChip($("mine"), (c) => { if (c !== game.mine) change({ ...game, mine: c, log: [] }); });

  $("start").addEventListener("click", () => {
    $("setup").open = $("deck-box").open = false;
    placeSetup(false);
    focusQuestion();
  });

  /* ---------- logging a turn ---------- */

  const TITLES = {
    draw: () => "The card you drew",
    card: (by) => (by ? `What ${who(by)} played` : "The card you play"),
    target: () => "On whom",
    guess: () => "The guess",
    right: () => "Was it right?",
    out: () => "Who's out",
    next: () => "The card you drew after that",
    one: () => "The first card you drew",
    two: () => "The second card you drew",
    keep: () => "The card you keep",
    last: () => "The one you put at the very bottom",
    seen: (by, e) => ({
      [D.PRIEST]: `What ${whom(e.target)} had`,
      [D.BARON]: `The card ${whom(e.out)} had`,
      [D.KING]: "The card you got",
      [D.PRINCE]: `The card ${whom(e.target)} discarded`,
      [D.PRINCESS]: `The other card ${whom(by)} had`,
    })[e.card],
  };

  function optionText(key, v, by) {
    if (key === "right") return v ? "Yes" : "No";
    if (key === "target") return v < 0 ? "Nobody can be picked" : v === by ? (by ? "Themselves" : "Yourself") : who(v);
    if (key === "out") return v < 0 ? "Nobody, it's a tie" : who(v);
    return `${value(v)} ${name(v)}`;
  }

  /** The questions so far, answered ones included, and the one waiting for an answer. */
  function questions() {
    const rows = [], e = {};
    for (;;) {
      const q = D.ask(now.S, e);
      if (!q) return rows;
      const answer = draft[q.key], ok = q.options.some((o) => o.value === answer && !o.off);
      rows.push({ ...q, title: TITLES[q.key](now.S.turn, e), answer: ok ? answer : null });
      if (!ok) return rows;
      e[q.key] = answer;
    }
  }

  function drawNotebook() {
    $("notebook").hidden = $("play-box").hidden = !ready();
    if (!ready()) { $("latest").textContent = ""; $("log-box").hidden = true; return; }
    const { S, error } = now;
    const done = S.over || error >= 0;
    $("turn").classList.toggle("is-over", done);
    $("turn").textContent = error >= 0 ? "Something doesn't add up" : S.over ? "The round is over" : S.turn === 0 ? "Your turn" : `${who(S.turn)}'s turn`;
    const rows = done ? [] : questions();
    const box = $("questions");
    // Keep the rows that are still being asked, so the focus isn't lost.
    while (box.children.length > rows.length) box.lastChild.remove();
    rows.forEach((row, i) => {
      if (!box.children[i]) {
        const el = document.createElement("div");
        el.className = "question";
        el.innerHTML = `<h2 class="ps-label" id="q-${i}"></h2><div class="chips" role="group" aria-labelledby="q-${i}"></div>`;
        box.appendChild(el);
      }
      const el = box.children[i];
      el.dataset.key = row.key;
      el.firstChild.textContent = row.title;
      chips(el.lastChild, row.options.map((o) => ({ value: o.value, text: optionText(row.key, o.value, S.turn), on: o.value === row.answer, off: o.off })));
    });
    $("log-count").textContent = game.log.length ? `(${game.log.length})` : "";
    const names = turnOrder(), by = (i) => (names[i] === undefined ? "?" : who(names[i])), end = game.log.length - 1;
    $("latest").textContent = end < 0 ? "" : `Last logged: ${by(end)}, ${entryText(game.log[end], names[end])}.`;
    $("log-box").hidden = end < 0;
    if (error >= 0) $("log-box").open = true;
    $("log").innerHTML = game.log.map((e, i) => `<li class="${i === error ? "is-bad" : ""}"><b>${esc(by(i))}</b>: ${esc(entryText(e, names[i]))}</li>`).reverse().join("");
  }

  /** Who took each turn in the log. */
  const turnOrder = () => cache.steps.slice(0, game.log.length + 1).map(({ S }) => S.turn).slice(0, game.log.length);

  function entryText(e, by) {
    let text = name(e.card);
    const to = e.target;
    if (to === -1) return `${text}, on nobody`;
    if (to !== undefined) text += to === by ? (by ? " on themselves" : " on yourself") : ` on ${whom(to)}`;
    if (e.card === D.GUARD) {
      const hit = to === 0 ? "" : e.right ? ": right" : ": wrong";
      text += `, guessing ${name(e.guess)}${hit}`;
    }
    if (e.card === D.PRIEST && e.seen !== undefined) text += `, who had the ${name(e.seen)}`;
    if (e.card === D.BARON) text += e.out < 0 ? ": a tie" : `: ${whom(e.out)} ${e.out ? "is" : "are"} out${e.out && e.seen !== undefined ? ` with the ${name(e.seen)}` : ""}`;
    if (e.card === D.KING && e.seen !== undefined) text += `: you got the ${name(e.seen)}`;
    if (e.card === D.PRINCE) text += e.seen !== undefined ? `, discarding the ${name(e.seen)}` : e.next !== undefined ? `: you drew the ${name(e.next)}` : "";
    if (e.card === D.PRINCESS) text += " and out";
    if (e.card === D.CHANCELLOR && e.keep !== undefined) text += `, keeping the ${name(e.keep)}`;
    return text;
  }

  const focusQuestion = () => {
    const last = $("questions").lastChild, stop = last && last.querySelector('[tabindex="0"]');
    if (stop) stop.focus({ preventScroll: true });
  };

  /** Change the unfinished turn, and log it once there's nothing left to ask. */
  function setDraft(next) {
    const { entry, question } = D.fill(now.S, next);
    if (!question) change({ ...game, log: [...game.log, entry] });
    else {
      draft = entry;
      drawNotebook();
      drawResults();
      think();
    }
    focusQuestion();
  }

  $("questions").addEventListener("click", (e) => {
    const b = e.target.closest(".ps-chip");
    if (!b) return;
    // Answers after this one no longer apply.
    const next = {}, at = b.closest(".question");
    for (const row of questions()) {
      if (row.key === at.dataset.key) break;
      next[row.key] = row.answer;
    }
    next[at.dataset.key] = +b.dataset.value;
    setDraft(next);
  });

  /* ---------- what it all means ---------- */

  const percent = (x) => (x <= 0 ? 0 : x >= 1 ? 100 : Math.min(99, Math.max(1, Math.round(x * 100))));
  const adviseOn = () => (ready() && now.error < 0 && !now.S.over && now.S.turn === 0 && draft.draw !== undefined ? JSON.stringify([cache.setup, game.log, draft.draw]) : "");

  function playText(o) {
    const on = o.target > 0 ? ` on ${who(o.target)}` : o.target === 0 ? " on yourself" : "";
    const title = `${name(o.card)}${on}${o.guess !== undefined ? `, guess ${name(o.guess)}` : ""}`;
    const say = {
      [D.GUARD]: () => `${percent(o.hit)}% to be right`,
      [D.BARON]: () => `${percent(o.hit)}% you win it, ${percent(o.lose)}% you lose${percent(o.tie) ? `, ${percent(o.tie)}% tie` : ""}`,
      [D.PRINCE]: () => (o.target ? `${percent(o.hit)}% it's the Princess` : o.lose ? "You'd be out" : "Swap your card for a new one"),
      [D.KING]: () => `${percent(o.hit)}% you get a higher card`,
      [D.PRIEST]: () => "See their card",
      [D.HANDMAID]: () => "Safe until your next turn",
      [D.CHANCELLOR]: () => "Pick from three cards",
      [D.COUNTESS]: () => "Does nothing",
      [D.SPY]: () => "Does nothing now",
      [D.PRINCESS]: () => "You'd be out",
    }[o.card];
    return { title, note: o.target < 0 && [D.GUARD, D.PRIEST, D.BARON, D.KING].includes(o.card) ? "Nobody can be picked" : say() };
  }

  function drawResults() {
    const say = (text, how = "is-quiet") => { $("status").className = `ps-status ${how}`; $("status").textContent = text; };
    const good = ready() && now.error < 0;
    $("results").hidden = !good;
    $("advice").hidden = true;
    if (!ready()) return say(D.problem(game));
    if (now.error >= 0) return say(now.error === game.log.length - 1 ? "The last turn can't be true along with the ones before it. Undo it and check them."
      : `Turn ${now.error + 1} can't be true with this deck and the turns before it. Change the deck back, or undo.`, "is-error");
    const { S } = now, drawn = S.turn === 0 && !S.over && draft.draw !== undefined ? D.look(S, draft.draw) : S, odds = D.odds(drawn);
    const others = game.names.map((_, p) => p).filter((p) => p && S.alive[p]);

    if (S.over) {
      const left = S.alive.filter(Boolean).length;
      say(left > 1 ? "The pile has run out. Everyone still in shows their card, and the highest wins. Tap New round to play again."
        : S.alive[0] ? "You're the last one in, so you win the round! Tap New round to play again." : `${who(S.alive.indexOf(true))} wins the round. Tap New round to play again.`, S.alive[0] && left === 1 ? "is-done" : "is-quiet");
    } else if (!S.alive[0]) say("You're out of this round. You can keep logging, or start a new one.");
    else if (S.turn) say(`You have the ${name(S.mine)}. Log ${who(S.turn)}'s turn, then tap the card you draw to see what to play.`);
    else if (draft.draw === undefined) say(`You have the ${name(S.mine)}. Tap the card you drew to see what to play.`);
    else if (D.forced(S.mine, draft.draw)) say("You have to play the Countess.", "is-done");
    else {
      const fresh = advised === adviseOn();
      say(fresh && plays.length ? `Best play: ${playText(plays[0]).title}.` : "Thinking…", fresh ? "is-done" : "is-quiet");
      if (fresh) {
        $("advice").hidden = !plays.length;
        const list = allPlays ? plays : plays.slice(0, TOP_PLAYS);
        $("plays").innerHTML = list.map((o, i) => {
          const { title, note } = playText(o);
          return `<button type="button" data-i="${i}"><span><b>${esc(title)}</b><br /><span class="note">${esc(note)}</span></span><span class="win">${percent(o.win)}%</span></button>`;
        }).join("");
        $("more").hidden = plays.length <= TOP_PLAYS;
        $("more").textContent = allPlays ? "Show fewer" : `Show all ${plays.length}`;
      }
    }

    // Cards you haven't seen, wherever they are. The ones you put at the bottom of the pile yourself, you have.
    const left = game.deck.map((n, c) => n - S.seen[c] - (S.mine === c) - (S.turn === 0 && draft.draw === c) - drawn.pile.filter((x) => x === c).length);
    const best = others.map((p) => CARDS.filter((c) => c !== D.GUARD).reduce((a, b) => (odds[p][b] >= odds[p][a] - 1e-9 ? b : a)));
    $("odds").innerHTML = `<thead><tr><td></td>${others.map((p) => `<th scope="col"><abbr title="${esc(who(p))}">${esc(short(p))}</abbr></th>`).join("")}<th scope="col" class="left">Unseen</th></tr></thead><tbody>` +
      inDeck().map((c) => `<tr class="${left[c] <= 0 ? "is-out" : ""}"><th scope="row"><span class="value">${value(c)}</span> ${name(c)}</th>` + others.map((p, k) => {
        const x = odds[p][c];
        if (x > 0.9995) return '<td class="yes"><span aria-hidden="true">✓</span><span class="ps-sr-only">certain</span></td>';
        if (x < 1e-9) return '<td class="no"><span aria-hidden="true">·</span><span class="ps-sr-only">no</span></td>';
        return `<td class="${best[k] === c ? "is-best" : ""}">${percent(x)}</td>`;
      }).join("") + `<td class="left">${left[c]} of ${game.deck[c]}</td></tr>`).join("") + "</tbody>";
    const size = drawn.pile.length;
    $("table-hint").textContent = `The numbers are chances in 100, and the bold one is the best Guard guess. ✓ is certain and a dot is ruled out. ${size === 1 ? "1 card is" : `${size} cards are`} left in the pile.`;
  }

  /** Work out what to play, once the page has shown the tap. */
  function think() {
    const key = adviseOn();
    if (!key || key === advised || D.forced(now.S.mine, draft.draw)) return;
    setTimeout(() => {
      if (key !== adviseOn() || key === advised) return;
      // The same turn always gets the same advice.
      plays = D.advise(now.S, draft.draw, Playset.random.seeded(key));
      advised = key;
      allPlays = false;
      drawResults();
    }, 40);
  }

  $("plays").addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    const { card, target, guess } = plays[+b.dataset.i];
    const next = { draw: draft.draw, card };
    if (D.targets(now.S, 0, card).length && target >= 0) next.target = target;
    if (guess !== undefined) next.guess = guess;
    setDraft(next);
    $("turn").scrollIntoView({ block: "nearest" });
  });
  $("more").addEventListener("click", () => { allPlays = !allPlays; drawResults(); });

  /** Redraw, save, and work out what's known now. */
  function update() {
    save();
    now = ready() ? D.replay(game, cache) : null;
    drawDeck();
    drawSetup();
    drawNotebook();
    drawResults();
    if (ready() && !$("setup").open && !$("deck-box").open) placeSetup(false);
    $("undo").disabled = !history.canUndo();
  }

  /* ---------- where things go ---------- */

  // On a wide screen, what to play is at the top of the second column, over the table. On a
  // phone it comes right after the questions.
  const wide = window.matchMedia("(min-width: 960px)");
  const placeAdvice = () => (wide.matches ? $("results").before($("play-box")) : $("notebook").after($("play-box")));
  wide.addEventListener("change", placeAdvice);
  placeAdvice();

  /** The deck and the players come first until the round starts, then go under the log, out of the way. */
  function placeSetup(first) {
    if (first) $("notebook").before($("deck-box"), $("setup"));
    else $("log-box").after($("deck-box"), $("setup"));
  }

  /* ---------- everything else ---------- */

  $("undo").addEventListener("click", () => {
    if (!history.canUndo()) return;
    game = D.normalize(history.undo());
    draft = {};
    update();
    if (!ready()) { $("setup").open = true; placeSetup(true); }
    else if (game.log.length) { $("setup").open = $("deck-box").open = false; placeSetup(false); }
    if ($("undo").disabled) $("new").focus();
  });
  $("new").addEventListener("click", () => {
    change({ ...game, mine: -1, faceUp: [], log: [] });
    $("setup").open = true;
    placeSetup(true);
    $("setup").scrollIntoView({ block: "nearest" });
  });
  $("example").addEventListener("click", () => {
    // With your own deck, if it has the cards for it.
    const example = D.example(), own = { ...example, edition: game.edition, deck: game.deck };
    change(D.problem(own) || D.replay(own).error >= 0 ? example : own);
    $("setup").open = $("deck-box").open = false;
    placeSetup(false);
  });

  // There's room for the log beside the table on a wide screen; on a phone it stays folded.
  $("log-box").open = wide.matches;
  $("setup").open = !ready();
  placeSetup(!ready());
  update();
  window.LoveLetterApp = { get game() { return game; }, get now() { return now; }, get plays() { return plays; }, get draft() { return draft; }, set: change, log: setDraft };
})();
