# Design

## Directions considered

1. **Ledger.** White and cool grey, hairline rules, near-black ink, and one colour: marker-pen yellow, used only to link a task to the words it came from. Spoken words are set in a serif, everything else in a sans.
2. **Control room.** Dark, dense, monospaced. Fast for experts, but cold for a student group, and it says nothing about meetings.
3. **Wall board.** Coloured cards in columns. Friendly, but wastes space, hides dates, and looks like every other task board.

**Chosen: Ledger.** The product's promise is that every task can be traced to a sentence. A marker pen on written minutes shows that without explanation, and keeping yellow for that single meaning makes it easy to learn.

## Rules

- **Type:** Hanken Grotesk for the interface, Source Serif 4 for words taken from notes. Sizes 12, 14, 16, 20, 28. Tabular numerals for dates and counts.
- **Colour:** tokens in `src/app/globals.css`, with a dark set. Primary buttons are ink. Yellow means "source" or "selected". Red means overdue or destructive. Status always has a word beside it.
- **Layout:** lists divided by rules, not cards. The review and meeting pages put notes beside tasks; on a phone each task quotes its sentence instead.
- **Dialogs** use the browser's own `<dialog>`, which traps focus, closes on Escape and returns focus.
- **Motion:** colour changes only.
