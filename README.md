# Love Letter Helper

A card counter for Love Letter: log each turn in a tap or two, and it works out the odds for everyone's hand, the best Guard guess and which of your two cards to play. It works with any deck, so you can leave the Spies out.

1. Go here: https://bracketdash.github.io/love-letter/
2. Choose how many are playing (two to six) and who goes first. The others are P2, P3 and so on, in the order they play after you.
3. Open **Deck** if yours isn't the usual 21 cards. Untick a card to leave it out, or change how many there are. The classic 16-card deck is one tap. Your deck is remembered from round to round. Then tap the card you were dealt, and the round starts. With two players, tap the three cards set aside face up first, or **Skip** them.
4. On someone else's turn, tap the card they played. It asks only what that card needs: a Handmaid is one tap, and a Guard is who, the guess and whether it was right.
5. On your turn, tap the card you drew. **What to play** lists your choices, best first. Tap one to use it, or pick a card yourself.
6. **Who has what** shows the chances for each hand, how many of each card you haven't seen, and how many are left in the pile. The bold number is the best Guard guess for that player.

Everything logged is under **Turns so far**, folded away on a phone, and the deck is there too if you need to fix it mid-round. When a turn can't be true, it says so, and **Undo** takes back any change. **New round** keeps your deck and players, and lets the winner go first if the log says who won. The round is saved in your browser. The **example round** link, there before a round starts, shows one a few turns in.

## How it works

It keeps the chance of every way the other players' hands could be, and updates them all after each turn. A card someone plays could be the one they had or the one they just drew, so each turn blurs what you knew about them a little. A wrong Guard guess, a Baron, a Prince or a King sharpens it.

To do that it has to suppose how people choose. It takes it that they play either card half the time, never give away the Princess by choice, and play the Countess when the rules say so. So someone who plays the Countess is likelier to have a King or a Prince. It doesn't read anything into who people pick or what they guess, and it can't spot a bluff.

There's one shortcut. Cards you put back with your own Chancellor are known to be at the bottom of the pile, but cards someone else puts back are treated as shuffled into it.

For the advice, it makes up 3,000 rounds that fit what's known, tries each of your choices in all of them, and plays them out to the end. The percentage is how often you win the round. In the made-up rounds everyone, you included, plays simply from then on (usually the lower card, with a Guard guessing a card that's still out there), so take it as a way to compare your choices, not a promise. In a test of 150 made-up rounds with three players, following the advice won 78, and playing simply won 58.

The Spy's bonus point isn't part of the advice, which is only about winning the round.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. Its utils plugin saves the round with its undo history. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `deduce.js` (the odds and advice) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/deduce.test.js` checks decks of all kinds, what each card tells you, the questions each turn asks, logs that can't be true, that the odds match counting hundreds of thousands of made-up rounds, that whole rounds never rule out what's really there, that following the advice wins more often, and old saves. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
