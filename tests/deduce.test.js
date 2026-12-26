// Run with: npm test, or node tests/deduce.test.js   (FUZZ=n for more made-up rounds)
"use strict";
const D = require("../deduce.js");
const { seeded } = require("playset/utils").random;
const { check, eq, section, done } = require("./check.js").suite();
const { SPY, GUARD, PRIEST, BARON, HANDMAID, PRINCE, CHANCELLOR, KING, COUNTESS, PRINCESS } = D;

const FUZZ = Number(process.env.FUZZ) || 1500;
const game = (more) => D.normalize({ players: 3, mine: GUARD, ...more });
const near = (a, b, by = 1e-9) => Math.abs(a - b) <= by;
const run = (more) => { const r = D.replay(game(more)); return { ...r, odds: D.odds(r.S) }; };
const on = (q) => q.options.filter((o) => !o.off).map((o) => o.value);
const noSpies = D.EDITIONS.new.deck.map((n, c) => (c === SPY ? 0 : n));

/** A made-up round played to the end: the game as you'd have logged it, and the world after each turn. */
function made(rng, { n = 2 + Math.floor(rng() * 4), deck = D.EDITIONS.new.deck, pick = D.atRandom } = {}) {
  const first = Math.floor(rng() * n), W = D.newWorld(deck, n, first, rng, n === 2 ? 3 : 0);
  const g = D.normalize({ players: n, deck, first, faceUp: W.faceUp, mine: W.hands[0] });
  const hands = [W.hands.slice()];
  while (!W.over) {
    const d = W.pile.shift();
    g.log.push(D.playTurn(W, d, pick(W, d, rng)));
    hands.push(W.hands.slice());
  }
  return { g, hands };
}

section("The deck", () => {
  eq("21 cards in the newer game, 16 in the classic one", ["new", "classic"].map((e) => D.EDITIONS[e].deck.reduce((a, b) => a + b)), [21, 16]);
  const r = run({ deck: noSpies });
  eq("a deck without Spies has a pile two shorter", [run({}).S.pile.length, r.S.pile.length], [17, 15]);
  check("and nobody can hold one", r.odds.every((row) => row[SPY] === 0));
  check("nor is it ever offered", ["draw", "card"].every((k, i) => D.ask(D.deal(game({ deck: noSpies, first: i })), {}).options.every((o) => o.value !== SPY)));
  check("nor as a guess", D.ask(D.deal(game({ deck: noSpies, first: 1 })), { card: GUARD, target: 2 }).options.every((o) => o.value !== SPY && o.value !== GUARD));
  const odd = D.EDITIONS.classic.deck.slice();
  odd[PRINCESS] = 2; odd[PRIEST] = 0;
  const x = run({ deck: odd, mine: PRINCESS }).odds;
  check("any mix works", near(x[1][PRINCESS], 1 / 14) && x[1][PRIEST] === 0 && near(x[1][GUARD], 5 / 14));
  check("a deck that's too small is explained", /at least 5 cards/.test(D.problem(game({ deck: [0, 4, 0, 0, 0, 0, 0, 0, 0, 0] }))));
  eq("and a good one is fine", D.problem(game({})), "");
  check("the smallest good deck works", D.replay(game({ deck: [0, 4, 1, 0, 0, 0, 0, 0, 0, 0] })).S.pile.length === 1);
});

section("What each card tells you", () => {
  let r = run({});
  check("at first, it's just what's left", near(r.odds[1][GUARD], 5 / 20) && near(r.odds[2][KING], 1 / 20));
  r = run({ first: 1, log: [{ card: GUARD, target: 2, guess: PRINCE, right: 0 }] });
  check("a wrong Guard guess rules that card out", r.odds[2][PRINCE] === 0 && r.odds[1][PRINCE] > 0);
  r = run({ first: 1, log: [{ card: GUARD, target: 2, guess: PRINCE, right: 1 }] });
  eq("a right one puts them out", [r.S.alive, r.S.seen[PRINCE], r.S.turn], [[true, true, false], 1, 0]);
  r = run({ log: [{ draw: PRIEST, card: PRIEST, target: 1, seen: KING }] });
  eq("your Priest shows you a card", r.odds[1][KING], 1);
  check("which nobody else can have", r.odds[2][KING] === 0);
  r = run({ first: 1, log: [{ card: BARON, target: 2, out: 2, seen: PRINCE }] });
  check("a Baron's winner has something higher", r.odds[1].slice(0, CHANCELLOR).every((x) => x === 0));
  r = run({ first: 1, log: [{ card: BARON, target: 2, out: -1 }] });
  check("a tie means they match", r.odds[1].every((x, c) => near(x, r.odds[2][c])) && r.odds[1][PRINCESS] === 0);
  r = run({ mine: PRINCE, log: [{ draw: BARON, card: BARON, target: 1, out: 0 }] });
  eq("losing to a Baron puts you out", [r.S.alive[0], r.S.mine, r.S.over], [false, -1, false]);
  check("and tells you theirs is higher", r.odds[1].slice(0, CHANCELLOR).every((x) => x === 0));
  r = run({ log: [{ draw: KING, card: KING, target: 1, seen: PRINCESS }] });
  eq("a King swaps hands", [r.S.mine, r.odds[1][GUARD]], [PRINCESS, 1]);
  r = run({ first: 1, log: [{ card: KING, target: 0, seen: PRIEST }] });
  eq("whoever plays it", [r.S.mine, r.odds[1][GUARD]], [PRIEST, 1]);
  r = run({ first: 1, log: [{ card: PRINCE, target: 0, next: KING }] });
  eq("a Prince makes you draw", [r.S.mine, r.S.seen[GUARD]], [KING, 1]);
  r = run({ mine: PRINCESS, first: 1, log: [{ card: PRINCE, target: 0 }] });
  check("or puts you out with the Princess", !r.S.alive[0]);
  r = run({ first: 1, log: [{ card: PRINCE, target: 2, seen: PRINCESS }] });
  check("and them with it", !r.S.alive[2]);
  check("playing a King means no Countess", run({ first: 1, log: [{ card: KING, target: 2 }] }).odds[2][COUNTESS] === 0);
  check("playing a Prince too", run({ first: 1, log: [{ card: PRINCE, target: 2, seen: GUARD }] }).odds[1][COUNTESS] === 0);
  check("playing the Countess makes a King or Prince likelier", run({ first: 1, log: [{ card: COUNTESS }] }).odds[1][KING] > run({ first: 1, log: [{ card: SPY }] }).odds[1][KING]);
  r = run({ mine: KING, log: [{ draw: CHANCELLOR, card: CHANCELLOR, one: PRIEST, two: PRINCESS, keep: PRIEST, last: PRINCESS }] });
  eq("your Chancellor puts two at the bottom", [r.S.mine, r.S.pile.slice(-3)], [PRIEST, [-1, KING, PRINCESS]]);
  check("where nobody can be holding them", r.odds[1][PRINCESS] === 0 && r.odds[2][KING] === 0);
});

section("The questions", () => {
  const S = D.deal(game({ first: 1 }));
  eq("a Handmaid needs nothing more", D.ask(S, { card: HANDMAID }), null);
  eq("a Guard asks on whom, then the guess, then if it was right", [D.ask(S, { card: GUARD }).key, D.ask(S, { card: GUARD, target: 2 }).key, D.ask(S, { card: GUARD, target: 2, guess: KING }).key], ["target", "guess", "right"]);
  eq("but not when it's your card", D.ask(S, { card: GUARD, target: 0, guess: KING }), null);
  const safe = D.take(S, { card: HANDMAID });
  eq("a Handmaid keeps them from being picked", on(D.ask(safe, { draw: PRIEST, card: PRIEST })), [0]);

  let after = D.take(D.take(D.deal(game({ first: 1 })), { card: HANDMAID }), { card: HANDMAID });
  eq("with everyone protected, a card goes on nobody", D.fill(after, { draw: PRIEST, card: PRIEST }), { entry: { draw: PRIEST, card: PRIEST, target: -1 }, question: null });
  eq("except a Prince, which goes on you", D.fill(after, { draw: PRINCE, card: PRINCE }).entry.target, 0);
  after = D.take(after, { draw: PRIEST, card: PRIEST, target: -1 });
  eq("and it wears off on their next turn", after.safe, [false, false, true]);
  eq("the Countess has to be played with a King", on(D.ask(D.deal(game({ mine: COUNTESS })), { draw: KING })), [COUNTESS]);
  check("and a turn that breaks that can't happen", D.take(D.deal(game({ mine: COUNTESS })), { draw: KING, card: KING, target: 1, seen: GUARD }) === null);
  const two = D.deal(D.normalize({ players: 2, mine: GUARD, first: 1, faceUp: [SPY, SPY, GUARD] }));
  eq("with two players the target goes without saying", D.fill(two, { card: GUARD }).entry.target, 0);
  eq("a card that's all gone can't be played", D.ask(two, {}).options[SPY].off, true);
});

section("Logs that can't be true", () => {
  eq("the turn that doesn't fit is found", run({ first: 1, log: [{ card: GUARD, target: 2, guess: KING, right: 1 }, { draw: PRIEST, card: PRIEST, target: 1, seen: GUARD }, { card: KING, target: 0, seen: SPY }] }).error, 2);
  eq("so is one that isn't finished", run({ first: 1, log: [{ card: GUARD, target: 2 }] }).error, 0);
  eq("so is nonsense", run({ first: 1, log: [{ card: GUARD, target: 9, guess: 44, right: 7 }] }).error, 0);
  for (const junk of [null, 4, {}, { players: "x", deck: [1], log: [null, 3, { card: 99 }], mine: 50, first: -2 }]) {
    const g = D.normalize(junk);
    check(`${JSON.stringify(junk)} is a fresh game`, g.players === 2 && g.mine === -1 && !g.log.length && g.deck.length === 10);
  }
  eq("a save with names keeps the number of players", D.normalize({ names: ["", "Ann", "", "Cara"] }).players, 4);
  eq("two to six players", [1, 9].map((players) => D.normalize({ players }).players), [2, 6]);
  const ex = D.example();
  eq("the example adds up", [D.replay(ex).error, D.replay(ex).S.turn], [-1, 0]);
  const cache = {};
  D.replay({ ...ex, log: ex.log.slice(0, 3) }, cache);
  D.replay(ex, cache);
  eq("working from the last answer gives the same one", D.odds(D.replay({ ...ex, log: ex.log.slice(0, 5) }, cache).S), D.odds(D.replay({ ...ex, log: ex.log.slice(0, 5) }).S));
});

section("Against counting made-up rounds", () => {
  // Play many rounds, keep the ones that went just like these, and count who held what.
  const deck = [0, 3, 1, 1, 1, 2, 0, 1, 1, 1], rest = deck.slice();
  rest[GUARD]--; // you always have a Guard
  const logs = [
    [{ card: GUARD, target: 2, guess: PRINCE, right: 0 }, { card: HANDMAID }],
    [{ card: PRINCE, target: 2, seen: GUARD }],
    [{ card: COUNTESS }, { card: BARON, target: 1, out: -1 }],
    [{ card: PRIEST, target: 0 }, { card: KING, target: 1 }],
    [{ card: BARON, target: 2, out: 2, seen: PRIEST }],
  ];
  const rng = seeded("count"), counts = logs.map(() => [1, 2].map(() => Array(10).fill(0))), kept = logs.map(() => 0);
  const lines = logs.map((log) => log.map((e) => JSON.stringify(e)));
  for (let i = 0; i < 400000; i++) {
    const W = D.newWorld(rest, 2, 0, rng);
    Object.assign(W, { hands: [GUARD, ...W.hands], alive: [true, true, true], safe: [false, false, false], turn: 1 });
    let going = lines.map((_, k) => k);
    for (let t = 0; t < 2 && going.length && !W.over; t++) {
      const d = W.pile.shift(), line = JSON.stringify(D.playTurn(W, d, D.atRandom(W, d, rng)));
      going = going.filter((k) => lines[k][t] === line);
      for (const k of going) if (lines[k].length === t + 1) { kept[k]++; counts[k].forEach((row, q) => { if (W.alive[q + 1]) row[W.hands[q + 1]]++; }); }
    }
  }
  logs.forEach((log, k) => {
    const { odds, error } = run({ deck, first: 1, log });
    const worst = Math.max(...counts[k].flatMap((row, q) => row.map((n, c) => Math.abs(n / kept[k] - odds[q + 1][c]))));
    check(`${log.map((e) => D.NAMES[e.card]).join(", then ")} (${kept[k]} rounds)`, error < 0 && kept[k] > 200 && worst < 4 * Math.sqrt(0.25 / kept[k]), [error, kept[k], worst]);
  });
});

section("Made-up rounds, start to finish", () => {
  for (const [name, deck] of [["the full deck", D.EDITIONS.new.deck], ["no Spies", noSpies], ["the classic deck", D.EDITIONS.classic.deck]]) {
    const rng = seeded(name), bins = Array.from({ length: 10 }, () => ({ said: 0, was: 0, n: 0 }));
    let bad = 0, turns = 0;
    for (let i = 0; i < FUZZ / 3; i++) {
      const { g, hands } = made(rng, { deck });
      const cache = {};
      for (let t = 0; t <= g.log.length; t++) {
        const { S, error } = D.replay({ ...g, log: g.log.slice(0, t) }, cache);
        const odds = D.odds(S);
        turns++;
        if (error >= 0 || S.alive[0] !== hands[t][0] >= 0 || (S.alive[0] && S.mine !== hands[t][0])) { bad++; break; }
        for (let q = 1; q < S.n; q++) {
          if (S.alive[q] !== hands[t][q] >= 0 || (S.alive[q] && !(odds[q][hands[t][q]] > 0))) { bad++; break; }
          if (S.alive[q]) odds[q].forEach((x, c) => { if (x > 0 && x < 1) { const b = bins[Math.min(9, Math.floor(x * 10))]; b.said += x; b.was += hands[t][q] === c; b.n++; } });
        }
      }
    }
    eq(`${name}: what's really there is never ruled out (${turns} turns)`, bad, 0);
    const off = bins.filter((b) => b.n > 300).map((b) => Math.abs(b.said - b.was) / b.n);
    check(`${name}: things said to be 30% likely happen about 30% of the time`, off.length >= 4 && Math.max(...off) < 0.05, off.map((x) => +x.toFixed(3)));
  }
});

section("The advice", () => {
  const rng = seeded("advice");
  const S = D.replay(D.example()).S;
  const list = D.advise(S, HANDMAID, rng, 300);
  check("every card you may play is there, best first", [HANDMAID, BARON].every((c) => list.some((o) => o.card === c)) && list.every((o, i) => !i || list[i - 1].win >= o.win));
  const drawn = D.odds(D.look(D.deal(game({ mine: PRIEST })), PRIEST));
  check("a card you've just drawn is one they can't have", drawn[1][PRIEST] === 0 && near(drawn[1][GUARD], 6 / 19));
  const known = D.replay(game({ log: [{ draw: PRIEST, card: PRIEST, target: 1, seen: PRINCESS }, { card: HANDMAID }, { card: SPY }] }));
  check("someone who's protected isn't picked", D.replay(game({ first: 1, log: [{ card: HANDMAID }, { card: SPY }] })).S && D.advise(D.replay(game({ first: 1, log: [{ card: HANDMAID }, { card: SPY }] })).S, PRIEST, rng, 50).every((o) => o.target !== 1));
  check("(that log is fine)", known.error === -1);
  const sure = D.replay(game({ mine: GUARD, log: [{ draw: PRIEST, card: PRIEST, target: 1, seen: PRINCESS }, { card: SPY }, { card: SPY }] })).S;
  const top = D.advise(sure, HANDMAID, rng, 2000)[0];
  eq("if you know they hold the Princess, guess it", [top.card, top.target, top.guess, top.hit], [GUARD, 1, PRINCESS, 1]);
  check("you're never told to give away the Princess", D.advise(D.deal(game({ mine: PRINCESS })), GUARD, rng, 50).every((o) => o.card === GUARD));
  const own = D.advise(D.deal(game({ mine: PRINCE })), PRINCESS, rng, 300);
  check("or to use a Prince on yourself while holding it", own[0].target !== 0 && own.find((o) => o.target === 0).lose === 1);

  // Follow it for whole rounds against people who play sensibly.
  let smart = 0, plain = 0;
  const rounds = 150;
  for (let i = 0; i < rounds; i++) {
    for (const follow of [true, false]) {
      const r = seeded(`round ${i}`), W = D.newWorld(noSpies, 3, i % 3, r);
      const g = D.normalize({ players: 3, deck: noSpies, first: i % 3, mine: W.hands[0] }), cache = {};
      while (!W.over && W.alive[0]) {
        const d = W.pile.shift();
        let choice = D.sensibly(W, d, r);
        if (follow && W.turn === 0) choice = { ...D.advise(D.replay(g, cache).S, d, r, 60)[0], keep: (all) => Math.max(...all) };
        g.log.push(D.playTurn(W, d, choice));
      }
      if (follow) smart += D.share(W); else plain += D.share(W);
    }
  }
  check(`following it wins more rounds of ${rounds} (${smart.toFixed(1)} against ${plain.toFixed(1)})`, smart > plain * 1.2, [smart, plain]);
  console.log(`  followed: ${smart.toFixed(1)}, not: ${plain.toFixed(1)} of ${rounds}`);
});

done();
