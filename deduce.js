/* What a round of Love Letter tells you, shared by the page and the tests.
 *
 * Cards are numbered 0 to 9, lowest to highest: Spy, Guard, Priest, Baron, Handmaid, Prince,
 * Chancellor, King, Countess, Princess. Player 0 is you, and the rest sit in turn order.
 *
 * A game is { players, edition, deck, first, faceUp, mine, log }:
 *   players how many are playing, you included
 *   deck    how many of each card are being used
 *   first   who goes first
 *   faceUp  cards set aside face up before the round (three, with two players)
 *   mine    the card you were dealt, or -1
 *   log     the turns so far, as entries (see ask())
 *
 * How the odds work: for every way the other players' hands could be, we keep the chance of
 * it. The cards nobody has seen (the draw pile and the one set aside face down) are in an
 * unknown order, so any of them is as likely to be drawn as any other. Each turn updates the
 * chances. When someone plays a card, it could be the one they had or the one they just drew.
 * We take it that they pick either one half the time, but that nobody gives away the Princess
 * by choice, and that the Countess is played when the rules say it must be. Who people pick
 * and what they guess is taken to mean nothing.
 *
 * The one shortcut: cards another player puts back with the Chancellor are treated as shuffled
 * into the pile, not as being at the bottom of it.
 */
(function (root) {
  "use strict";

  const SPY = 0, GUARD = 1, PRIEST = 2, BARON = 3, HANDMAID = 4, PRINCE = 5, CHANCELLOR = 6, KING = 7, COUNTESS = 8, PRINCESS = 9;
  const NAMES = ["Spy", "Guard", "Priest", "Baron", "Handmaid", "Prince", "Chancellor", "King", "Countess", "Princess"];
  const KINDS = NAMES.length;
  const EDITIONS = {
    new: { deck: [2, 6, 2, 2, 2, 2, 2, 1, 1, 1], values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] },
    classic: { deck: [0, 5, 2, 2, 2, 2, 0, 1, 1, 1], values: [0, 1, 2, 3, 4, 5, 6, 6, 7, 8] },
  };
  const MOST = 9; // the most of any one card
  const NEEDS_TARGET = [GUARD, PRIEST, BARON, PRINCE, KING];
  const SLIP = 0.001; // the chance that someone gives away the Princess by choice

  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const isCard = (c) => Number.isInteger(c) && c >= 0 && c < KINDS;
  const other = (a, b, c) => (a === c ? b : a);

  /** Do the rules make you play the Countess with these two cards? */
  const forced = (a, b) => (a === COUNTESS && (b === KING || b === PRINCE)) || (b === COUNTESS && (a === KING || a === PRINCE));

  /** The cards you may play from these two. */
  const playable = (a, b) => (a === b ? [a] : forced(a, b) ? [COUNTESS] : [a, b]);

  /** The chance that someone holding a and b plays c. */
  function chanceOf(c, a, b) {
    if (a === b) return 1;
    if (forced(a, b)) return c === COUNTESS ? 1 : 0;
    if (a === PRINCESS || b === PRINCESS) return c === PRINCESS ? SLIP : 1 - SLIP;
    return 0.5;
  }

  /* ---------- the game ---------- */

  const count = (list, c) => list.reduce((n, x) => n + (x === c), 0);

  /** What's wrong with this setup, in words, or "" if a round can start. */
  function problem({ players, deck, faceUp, mine }) {
    const spare = sum(deck) - 1 - faceUp.length - players;
    if (spare < 1) return `That deck is too small. With ${players} players it needs at least ${players + 2 + faceUp.length} cards.`;
    if (mine < 0) return "Tap the card you were dealt.";
    return "";
  }

  /** A saved game from an older or broken copy: keep what makes sense. */
  function normalize(game) {
    const g = game && typeof game === "object" ? game : {};
    // Older saves had a list of names.
    const many = Array.isArray(g.names) ? g.names.length : g.players;
    const players = Number.isInteger(many) ? Math.min(6, Math.max(2, many)) : 2;
    const edition = g.edition === "classic" ? "classic" : "new";
    const ok = Array.isArray(g.deck) && g.deck.length === KINDS && g.deck.every((n) => Number.isInteger(n) && n >= 0 && n <= MOST);
    const deck = (ok ? g.deck : EDITIONS[edition].deck).slice();
    const faceUp = [];
    if (players === 2 && Array.isArray(g.faceUp)) for (const c of g.faceUp) if (isCard(c) && faceUp.length < 3 && count(faceUp, c) < deck[c]) faceUp.push(c);
    const mine = isCard(g.mine) && deck[g.mine] > count(faceUp, g.mine) ? g.mine : -1;
    const first = Number.isInteger(g.first) && g.first >= 0 && g.first < players ? g.first : 0;
    const log = mine >= 0 && Array.isArray(g.log) ? g.log.filter((e) => e && typeof e === "object" && isCard(e.card)).map((e) => ({ ...e })) : [];
    return { players, edition, deck, first, faceUp, mine, log };
  }

  /* ---------- the chances ----------
     One number for every way the others could hold cards. The place in the list is their hands
     written as a number, one digit each, with a 0 for anyone who's out. */

  /** The round before anyone has played. */
  function deal(game) {
    const others = game.players - 1;
    const everyone = Array(game.players).fill(false);
    const S = {
      n: game.players, deck: game.deck, alive: everyone.map(() => true), safe: everyone.slice(),
      turn: game.first, mine: game.mine, held: [], seen: game.faceUp.reduce((s, c) => (s[c]++, s), Array(KINDS).fill(0)),
      pile: Array(Math.max(0, sum(game.deck) - 1 - game.faceUp.length - game.players)).fill(-1), // top first; -1 is a card you don't know
      p: new Float64Array(KINDS ** others), over: false,
    };
    const left = unseen(S);
    const go = (q, at, w) => {
      if (q > others) { S.p[at] = w; return; }
      const all = sum(left);
      for (let c = 0; c < KINDS; c++) {
        if (!left[c]) continue;
        const chance = left[c] / all;
        left[c]--;
        go(q + 1, at + c * KINDS ** (q - 1), w * chance);
        left[c]++;
      }
    };
    go(1, 0, 1);
    return S;
  }

  const copy = (S) => ({ ...S, alive: S.alive.slice(), safe: S.safe.slice(), held: S.held.slice(), seen: S.seen.slice(), pile: S.pile.slice(), p: S.p.slice() });

  /** Cards that could be in someone else's hand, or anywhere in the pile that you don't know. */
  function unseen(S) {
    const left = S.deck.map((n, c) => n - S.seen[c]);
    if (S.mine >= 0) left[S.mine]--;
    for (const c of S.held) left[c]--;
    for (const c of S.pile) if (c >= 0) left[c]--;
    return left;
  }

  /** Go through every way the hands could be: fn(place, chance, hands, rest, how many are in rest).
   *  `rest` is the cards that would be left in the pile and face down. */
  function each(S, fn) {
    const base = unseen(S), hands = Array(S.n).fill(-1), rest = Array(KINDS);
    hands[0] = S.mine;
    for (let at = 0; at < S.p.length; at++) {
      const w = S.p[at];
      if (!w) continue;
      for (let c = 0; c < KINDS; c++) rest[c] = base[c];
      let x = at, bad = false;
      for (let q = 1; q < S.n; q++) {
        const c = x % KINDS;
        x = (x - c) / KINDS;
        if (!S.alive[q]) continue;
        hands[q] = c;
        if (--rest[c] < 0) bad = true;
      }
      if (!bad) fn(at, w, hands, rest, sum(rest));
    }
  }

  /** Replace the chances: fn gets the same as in each(), and add(place, chance) to say what they become. */
  function update(S, fn) {
    const next = new Float64Array(S.p.length);
    const add = (at, w) => { next[at] += w; };
    each(S, (at, w, hands, rest, all) => fn(add, at, w, hands, rest, all));
    S.p = next;
  }

  const step = (q) => KINDS ** (q - 1);

  /** You draw a card, and see what it is. */
  function draw(S, card) {
    const top = S.pile.length ? S.pile[0] : -1;
    if (top >= 0) {
      if (top !== card) S.p.fill(0);
    } else update(S, (add, at, w, hands, rest, all) => { if (rest[card] > 0) add(at, w * rest[card] / all); });
    S.pile.shift();
  }

  /** Someone else draws a card and plays one. */
  function theirPlay(S, q, card) {
    const top = S.pile[0], move = step(q);
    update(S, (add, at, w, hands, rest, all) => {
      const had = hands[q];
      const chance = (d) => (top >= 0 ? +(top === d) : rest[d] / all);
      if (had === card) {
        for (let d = 0; d < KINDS; d++) {
          const c = chance(d) && chance(d) * chanceOf(card, had, d);
          if (c) add(at + (d - had) * move, w * c);
        }
      } else {
        const c = chance(card) * chanceOf(card, had, card);
        if (c) add(at, w * c);
      }
    });
    S.pile.shift();
    S.seen[card]++;
  }

  /** Someone is out, and shows the card they had. */
  function knockOut(S, q, card) {
    if (q) update(S, (add, at, w, hands) => { if (hands[q] === card) add(at - card * step(q), w); });
    else S.mine = -1;
    S.alive[q] = false;
    S.safe[q] = false;
    S.seen[card]++;
  }

  const keepIf = (S, fn) => update(S, (add, at, w, hands) => { if (fn(hands)) add(at, w); });

  /* ---------- what to ask about a turn ----------
     An entry is one turn, with only the answers that turn needs:
       draw    the card you drew (your turns)
       card    the card played
       target  who it was played on, or -1 when there was nobody
       guess   a Guard's guess
       right   whether the guess was right: 1 or 0 (not asked when it was about you)
       out     who a Baron knocked out, or -1 for a tie
       seen    a card you got to see: by Priest, Baron, King or Prince, or held by someone who's out
       next    the card you drew after a Prince made you discard
       one, two, keep, last   your Chancellor: the cards drawn, the one kept, and the one put at the very bottom */

  /** Who can be picked for this card. */
  function targets(S, by, card) {
    const list = [];
    for (let k = 1; k < S.n; k++) {
      const q = (by + k) % S.n;
      if (S.alive[q] && !S.safe[q]) list.push(q);
    }
    if (card === PRINCE) list.push(by);
    return list;
  }

  /**
   * The next thing to ask about an unfinished entry, or null when there's nothing left:
   * { key, options: [{ value, off }] }. An option is off when it can't be true.
   */
  function ask(S, e) {
    const by = S.turn, has = (key) => Number.isInteger(e[key]);
    const left = S.deck.map((n, c) => n - S.seen[c]);
    if (S.mine >= 0) left[S.mine]--;
    const cards = (key, fits = () => true, from = left) => ({ key, options: from.map((n, c) => ({ value: c, off: n <= 0 || !fits(c) })).filter((o) => S.deck[o.value]) });
    const people = (list) => ({ key: "target", options: list.map((q) => ({ value: q, off: false })) });

    if (by === 0) {
      if (!has("draw")) return cards("draw", (c) => !(S.pile[0] >= 0) || S.pile[0] === c);
      left[e.draw]--;
      const can = playable(S.mine, e.draw);
      if (!has("card") || !can.includes(e.card)) return { key: "card", options: [...new Set([S.mine, e.draw])].map((c) => ({ value: c, off: !can.includes(c) })) };
    } else {
      if (!has("card")) return cards("card");
      left[e.card]--;
    }
    const kept = by === 0 ? other(S.mine, e.draw, e.card) : -1; // your other card
    const mine = by === 0 ? kept : S.mine;
    const { card } = e;

    if (card === PRINCESS) return by === 0 || has("seen") ? null : cards("seen");
    if (card === CHANCELLOR) return by ? null : drawsAfter(S.pile.length);
    if (!NEEDS_TARGET.includes(card)) return null;

    const list = targets(S, by, card);
    if (!has("target")) return list.length ? people(list) : { key: "target", options: [{ value: -1, off: false }] };
    const to = e.target;
    if (to < 0) return null;
    if (card === GUARD) {
      if (!has("guess")) return { key: "guess", options: S.deck.map((n, c) => ({ value: c, off: false })).filter((o) => S.deck[o.value] && o.value !== GUARD) };
      return to === 0 || has("right") ? null : { key: "right", options: [{ value: 0, off: false }, { value: 1, off: left[e.guess] <= 0 }] };
    }
    if (card === PRIEST) return by === 0 && !has("seen") ? cards("seen") : null;
    if (card === KING) return (by === 0 || to === 0) && !has("seen") ? cards("seen") : null;
    if (card === BARON) {
      if (!has("out")) return { key: "out", options: [{ value: to, off: false }, { value: by, off: false }, { value: -1, off: false }] };
      if (e.out < 0 || e.out === 0 || has("seen")) return null; // you know your own card
      return cards("seen", (c) => !(by === 0 || to === 0) || c < mine);
    }
    // A Prince: the target's card is seen, and you see what you draw if that's you.
    if (to) return has("seen") ? null : cards("seen");
    return mine === PRINCESS || has("next") ? null : cards("next");

    /** What you did with your Chancellor. A card still in the deck may be drawn; `size` is how many are in the pile. */
    function drawsAfter(size) {
      const pile = S.pile.slice(1); // your own draw came off the top
      const n = Math.min(2, Math.max(0, size - 1));
      if (!n) return null;
      if (!has("one")) return cards("one", (c) => !(pile[0] >= 0) || pile[0] === c);
      left[e.one]--;
      if (n > 1 && !has("two")) return cards("two", (c) => !(pile[1] >= 0) || pile[1] === c);
      const all = n > 1 ? [kept, e.one, e.two] : [kept, e.one];
      if (!has("keep") || !all.includes(e.keep)) return { key: "keep", options: [...new Set(all)].map((c) => ({ value: c, off: false })) };
      const back = all.slice();
      back.splice(back.indexOf(e.keep), 1);
      if (n < 2 || back[0] === back[1] || back.includes(e.last)) return null;
      return { key: "last", options: back.map((c) => ({ value: c, off: false })) };
    }
  }

  // Answers with only one thing they could be are filled in, but never what was drawn or played.
  const FILL = ["target", "seen", "keep"];

  /** Fill in what goes without saying, and say what to ask next: { entry, question }. */
  function fill(S, entry) {
    const e = { ...entry };
    for (;;) {
      const question = ask(S, e);
      if (!question) return { entry: e, question: null };
      const on = question.options.filter((o) => !o.off);
      if (on.length !== 1 || !FILL.includes(question.key)) return { entry: e, question };
      e[question.key] = on[0].value;
    }
  }

  /* ---------- a turn ---------- */

  /** The round after a turn, or null if it can't have happened. */
  function take(before, e) {
    if (before.over || !before.alive[before.turn]) return null;
    for (const q of ["target", "out"]) if (e[q] !== undefined && !(Number.isInteger(e[q]) && e[q] >= -1 && e[q] < before.n)) return null;
    if (["draw", "card", "guess", "seen", "next", "one", "two", "keep", "last"].some((k) => e[k] !== undefined && !isCard(e[k]))) return null;
    if (ask(before, e)) return null;
    const S = copy(before), by = S.turn, { card } = e, to = e.target;
    if (NEEDS_TARGET.includes(card)) {
      const list = targets(S, by, card);
      if (list.length ? !list.includes(to) : to !== -1) return null;
    }
    if (by === 0) {
      draw(S, e.draw);
      S.mine = other(S.mine, e.draw, card);
      S.seen[card]++;
    } else theirPlay(S, by, card);

    if (card === HANDMAID) S.safe[by] = true;
    else if (card === PRINCESS) knockOut(S, by, by ? e.seen : S.mine);
    else if (card === CHANCELLOR) chancellor(S, by, e);
    else if (to >= 0 && card === GUARD) {
      if (to === 0) { if (S.mine === e.guess) knockOut(S, 0, S.mine); }
      else if (e.right) knockOut(S, to, e.guess);
      else keepIf(S, (h) => h[to] !== e.guess);
    } else if (to >= 0 && card === PRIEST) {
      if (by === 0) keepIf(S, (h) => h[to] === e.seen);
    } else if (to >= 0 && card === BARON) {
      if (e.out < 0) keepIf(S, (h) => h[by] === h[to]);
      else {
        const winner = e.out === by ? to : by;
        if (e.out !== by && e.out !== to) return null;
        keepIf(S, (h) => h[winner] > h[e.out]);
        knockOut(S, e.out, e.out ? e.seen : S.mine);
      }
    } else if (to >= 0 && card === KING) {
      const q = by || to;
      if (by === 0 || to === 0) {
        // They hold your card now, and you hold theirs.
        const gave = S.mine;
        update(S, (add, at, w, h) => { if (h[q] === e.seen) add(at + (gave - e.seen) * step(q), w); });
        S.mine = e.seen;
      } else update(S, (add, at, w, h) => add(at + (h[to] - h[by]) * step(by) + (h[by] - h[to]) * step(to), w));
    } else if (to >= 0 && card === PRINCE) {
      const had = to ? e.seen : S.mine;
      if (had === PRINCESS) knockOut(S, to, had);
      else if (to) {
        const top = S.pile.length ? S.pile[0] : -1;
        update(S, (add, at, w, h, rest, all) => {
          if (h[to] !== had) return;
          for (let d = 0; d < KINDS; d++) {
            const c = top >= 0 ? +(top === d) : rest[d] / all;
            if (c) add(at + (d - had) * step(to), w * c);
          }
        });
        S.pile.shift();
        S.seen[had]++;
      } else {
        S.seen[had]++;
        S.mine = -1;
        draw(S, e.next);
        S.mine = e.next;
      }
    }

    const all = sum(S.p);
    if (!(all > 0)) return null;
    for (let i = 0; i < S.p.length; i++) S.p[i] /= all;
    S.over = !S.pile.length || S.alive.filter(Boolean).length < 2;
    if (!S.over) {
      do S.turn = (S.turn + 1) % S.n; while (!S.alive[S.turn]);
      S.safe[S.turn] = false;
    }
    return S;
  }

  function chancellor(S, by, e) {
    const n = Math.min(2, S.pile.length);
    if (!n) return;
    if (by === 0) {
      const all = [S.mine, e.one];
      draw(S, e.one);
      S.held.push(e.one);
      if (n > 1) {
        draw(S, e.two);
        all.push(e.two);
      }
      S.held = [];
      all.splice(all.indexOf(e.keep), 1);
      if (all.length > 1 && all[1] !== e.last) all.reverse();
      S.mine = e.keep;
      S.pile.push(...all);
      return;
    }
    // They keep any of the cards, as likely as each other. The rest go back among the ones you don't know.
    const tops = S.pile.slice(0, n), move = step(by);
    update(S, (add, at, w, h, rest, all) => {
      const share = w / (n + 1);
      add(at, share);
      for (const top of tops) {
        if (top >= 0) add(at + (top - h[by]) * move, share);
        else for (let d = 0; d < KINDS; d++) if (rest[d] > 0) add(at + (d - h[by]) * move, share * rest[d] / all);
      }
    });
    S.pile = [...S.pile.slice(n), ...Array(n).fill(-1)];
  }

  /** Play the whole log: { S, error }, where `error` is the first turn that can't be true, or -1. */
  function replay(game, cache = null) {
    const setup = JSON.stringify([game.deck, game.players, game.first, game.faceUp, game.mine]);
    // Only the turns that changed since last time are worked out again.
    const steps = cache && cache.setup === setup ? cache.steps : [];
    let S = steps.length ? steps[0].S : deal(game);
    if (!steps.length) steps.push({ S, key: "" });
    let error = -1;
    for (let i = 0; i < game.log.length; i++) {
      const key = JSON.stringify(game.log[i]);
      if (steps[i + 1] && steps[i + 1].key === key) { S = steps[i + 1].S; continue; }
      steps.length = i + 1;
      const next = take(S, game.log[i]);
      if (!next) { error = i; break; }
      S = next;
      steps.push({ S, key });
    }
    if (cache) { cache.setup = setup; cache.steps = steps; }
    return { S, error };
  }

  /** The round once you've drawn a card, but before you play. It's empty if you can't have drawn it. */
  function look(before, drawn) {
    const S = copy(before);
    draw(S, drawn);
    S.held = [drawn];
    return S;
  }

  /** The chance that each player holds each card: odds[player][card]. */
  function odds(S) {
    const out = Array.from({ length: S.n }, () => Array(KINDS).fill(0));
    let all = 0;
    each(S, (at, w, hands) => {
      all += w;
      for (let q = 1; q < S.n; q++) if (S.alive[q]) out[q][hands[q]] += w;
    });
    for (const row of out) for (let c = 0; c < KINDS; c++) row[c] /= all || 1;
    if (S.mine >= 0) out[0][S.mine] = 1;
    return out;
  }

  /* ---------- made-up rounds, for the advice and the tests ----------
     A world is a round where every card is known: { hands, pile, down, alive, safe, turn, over }. */

  /** Deal a round. */
  function newWorld(deck, n, first, rng, faceUp = 0) {
    const cards = deck.flatMap((k, c) => Array(k).fill(c));
    shuffle(cards, rng);
    return { hands: cards.splice(0, n), down: cards.pop(), faceUp: cards.splice(0, faceUp), pile: cards, alive: Array(n).fill(true), safe: Array(n).fill(false), turn: first, over: false };
  }

  function shuffle(list, rng) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /** Something to draw worlds from that fit what's known. */
  function sampler(S) {
    const places = [], sums = [];
    let all = 0;
    each(S, (at, w) => { places.push(at); sums.push(all += w); });
    const base = unseen(S);
    return (rng) => {
      const x = rng() * all;
      let lo = 0, hi = sums.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sums[mid] > x) hi = mid; else lo = mid + 1; }
      const rest = base.slice(), hands = [S.mine];
      let at = places[lo];
      for (let q = 1; q < S.n; q++) {
        const c = at % KINDS;
        at = (at - c) / KINDS;
        hands.push(S.alive[q] ? c : -1);
        if (S.alive[q]) rest[c]--;
      }
      const cards = shuffle(rest.flatMap((k, c) => Array(Math.max(0, k)).fill(c)), rng);
      const pile = S.pile.map((c) => (c >= 0 ? c : cards.pop()));
      return { hands, down: cards.pop(), pile, alive: S.alive.slice(), safe: S.safe.slice(), turn: S.turn, over: S.over };
    };
  }

  /** Play one turn in a world, with `pick(world, drawn)` choosing { card, target, guess, keep, last }.
   *  Gives back the entry you'd log for it. */
  function playTurn(W, drawn, choice) {
    const by = W.turn, { card, target } = choice, e = { card };
    if (by === 0) e.draw = drawn;
    W.hands[by] = other(W.hands[by], drawn, card);
    const me = W.hands[by];
    const out = (q) => { W.alive[q] = false; W.safe[q] = false; W.hands[q] = -1; };
    if (NEEDS_TARGET.includes(card)) e.target = target;
    if (card === HANDMAID) W.safe[by] = true;
    else if (card === PRINCESS) { if (by) e.seen = me; out(by); }
    else if (card === CHANCELLOR && W.pile.length) {
      const got = W.pile.splice(0, 2), all = [me, ...got];
      const keep = choice.keep(all);
      W.hands[by] = keep;
      if (by === 0) { e.one = got[0]; if (got.length > 1) e.two = got[1]; e.keep = keep; }
      all.splice(all.indexOf(keep), 1);
      if (by === 0 && all.length > 1 && all[0] !== all[1]) e.last = all[1];
      W.pile.push(...all);
    } else if (target >= 0 && NEEDS_TARGET.includes(card)) {
      const theirs = W.hands[target];
      if (card === GUARD) {
        e.guess = choice.guess;
        if (target) e.right = +(theirs === choice.guess);
        if (theirs === choice.guess) out(target);
      } else if (card === PRIEST) { if (by === 0) e.seen = theirs; }
      else if (card === BARON) {
        e.out = me === theirs ? -1 : me > theirs ? target : by;
        if (e.out > 0) e.seen = W.hands[e.out];
        if (e.out >= 0) out(e.out);
      } else if (card === KING) {
        if (by === 0 || target === 0) e.seen = by === 0 ? theirs : me;
        W.hands[by] = theirs;
        W.hands[target] = me;
      } else {
        if (target) e.seen = theirs;
        if (theirs === PRINCESS) out(target);
        else {
          W.hands[target] = W.pile.length ? W.pile.shift() : W.down;
          if (target === 0) e.next = W.hands[0];
        }
      }
    }
    W.over = !W.pile.length || W.alive.filter(Boolean).length < 2;
    if (!W.over) {
      do W.turn = (W.turn + 1) % W.hands.length; while (!W.alive[W.turn]);
      W.safe[W.turn] = false;
    }
    return e;
  }

  const oneOf = (list, rng) => list[Math.floor(rng() * list.length)];

  /** Choices for the rest of a turn once the card is picked: anyone who can be, and a Guard's guess at a card still out there. */
  function details(W, card, rng, keep) {
    const by = W.turn, list = targets({ n: W.hands.length, alive: W.alive, safe: W.safe }, by, card);
    if (card === PRINCE && list.length > 1) list.pop(); // on yourself only when there's nobody else
    const target = list.length ? oneOf(list, rng) : -1;
    let guess = PRINCESS;
    if (card === GUARD && target >= 0) {
      const out = [W.down, ...W.pile, ...W.hands.filter((c, q) => c >= 0 && q !== by)].filter((c) => c !== GUARD);
      if (out.length) guess = oneOf(out, rng);
    }
    return { card, target, guess, keep };
  }

  /** Plays either card at random, and guesses anything, as the odds suppose people do. */
  function atRandom(W, drawn, rng) {
    const can = playable(W.hands[W.turn], drawn).filter((c, i, a) => a.length < 2 || c !== PRINCESS);
    return { ...details(W, oneOf(can, rng), rng, (all) => oneOf(all, rng)), guess: oneOf([SPY, PRIEST, BARON, HANDMAID, PRINCE, CHANCELLOR, KING, COUNTESS, PRINCESS], rng) };
  }

  /** Plays a bit more like a person: usually the lower card, and keeps the best from a Chancellor. */
  function sensibly(W, drawn, rng) {
    const can = playable(W.hands[W.turn], drawn).sort((a, b) => a - b);
    const card = can.length > 1 && (can[1] === PRINCESS || rng() < 0.75) ? can[0] : can[can.length - 1];
    return details(W, card, rng, (all) => Math.max(...all));
  }

  /** Your share of the round once it's over: all of it, or part of a tie. */
  function share(W) {
    if (!W.alive[0]) return 0;
    const best = Math.max(...W.hands);
    return W.hands[0] === best ? 1 / W.hands.filter((c) => c === best).length : 0;
  }

  /* ---------- advice ---------- */

  /**
   * The ways to play your turn after drawing `drawn`, best first. Each is
   * { card, target, guess, win, hit, tie, lose }: `win` is how often it won in made-up rounds
   * played on from here, and the rest are exact chances for a Guard, Baron or Prince.
   */
  function advise(before, drawn, rng = Math.random, rounds = 3000) {
    const S = look(before, drawn);
    if (!sum(S.p)) return [];
    const chance = odds(S), options = [];
    const can = playable(S.mine, drawn);
    for (const card of can.length > 1 ? can.filter((c) => c !== PRINCESS) : can) {
      const kept = other(S.mine, drawn, card);
      const list = NEEDS_TARGET.includes(card) ? targets(S, 0, card) : [];
      if (!list.length) options.push({ card, target: -1 });
      for (const target of list) {
        const row = chance[target];
        if (card === GUARD) {
          const best = row.map((hit, guess) => ({ hit, guess })).filter((x) => x.guess !== GUARD && S.deck[x.guess]).sort((a, b) => b.hit - a.hit || b.guess - a.guess);
          for (const { hit, guess } of best.slice(0, 2)) if (hit > 0 || guess === best[0].guess) options.push({ card, target, guess, hit });
        } else if (card === BARON) {
          options.push({ card, target, hit: sum(row.slice(0, kept)), tie: row[kept], lose: sum(row.slice(kept + 1)) });
        } else if (card === PRINCE) options.push({ card, target, hit: target ? row[PRINCESS] : 0, lose: target ? 0 : +(kept === PRINCESS) });
        else if (card === KING) options.push({ card, target, hit: sum(row.slice(kept + 1)) });
        else options.push({ card, target });
      }
    }
    // Every option is tried in the same made-up rounds, so luck favors none of them.
    const world = sampler(S);
    for (const o of options) o.win = 0;
    for (let i = 0; i < rounds; i++) {
      const start = world(rng);
      for (const o of options) {
        const W = { ...start, hands: start.hands.slice(), pile: start.pile.slice(), alive: start.alive.slice(), safe: start.safe.slice() };
        playTurn(W, drawn, { ...o, keep: (all) => Math.max(...all) });
        while (!W.over && W.alive[0]) {
          const d = W.pile.shift();
          playTurn(W, d, sensibly(W, d, rng));
        }
        o.win += share(W);
      }
    }
    for (const o of options) o.win /= rounds;
    return options.sort((a, b) => b.win - a.win);
  }

  /** A round a few turns in, to show how it works. */
  function example() {
    return normalize({
      players: 4, edition: "new", deck: EDITIONS.new.deck, first: 1, faceUp: [], mine: BARON, log: [
        { card: PRIEST, target: 2 },
        { card: GUARD, target: 3, guess: PRINCE, right: 0 },
        { card: HANDMAID },
        { draw: GUARD, card: GUARD, target: 1, guess: PRINCE, right: 0 },
        { card: BARON, target: 2, out: 2, seen: PRIEST },
        { card: PRINCE, target: 1, seen: KING },
      ],
    });
  }

  const api = {
    SPY, GUARD, PRIEST, BARON, HANDMAID, PRINCE, CHANCELLOR, KING, COUNTESS, PRINCESS, NAMES, KINDS, EDITIONS, MOST,
    forced, playable, problem, normalize, deal, targets, ask, fill, take, replay, look, odds, unseen, newWorld, playTurn, atRandom, sensibly, share, advise, example,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LoveDeduce = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
