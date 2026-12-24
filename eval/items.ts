/** Words that must appear in each decision and each open question. An empty list means nothing of that kind is in the notes. */
export type ItemCase = { id: string; notes: string; decision: string[]; question: string[] };

// Invented notes. Labels are `ai_drafted`: written by an AI assistant and not yet checked by a person.
const i = (id: string, notes: string, decision: string[] = [], question: string[] = []): ItemCase => ({ id: `items-${id}`, notes, decision, question });

export const ITEM_CASES: ItemCase[] = [
  i("01", "We agreed to launch in March.\nRahul will tell the client by Friday.", ["launch in March"]),
  i("02", "Decision: the office stays closed on 2 January.\nOpen question: who waters the plants?", ["closed on 2 January"], ["plants"]),
  i("03", "The team chose the blue logo over the green one.", ["blue logo"]),
  i("04", "Priya suggested moving to a four-day week. We will think about it.", [], []),
  i("05", "Do we need a permit for the event? Nobody knew.", [], ["permit"]),
  i("06", "Do we need a permit for the event? Karan checked: no, we do not."),
  i("07", "Budget approved: 40,000 for the trade fair.", ["40,000"]),
  i("08", "Sana: Can you send me the file, Omar?\nOmar: Yes, today."),
  i("09", "Agreed:\n- hire two interns\n- drop the print newsletter\nStill open: which intern starts first", ["interns", "newsletter"], ["intern starts first"]),
  i("10", "The coffee machine is broken again. Everyone was tired."),
  i("11", "decided 2 skip the demo this month, back in feb", ["skip the demo"]),
  i("12", "TBD: venue for the offsite, and whether partners can come", [], ["venue", "partners"]),
  i("13", "I think we should raise prices, said Tara. Leela disagreed."),
  i("14", "After a long talk the vote was 5 to 2 for the new supplier.", ["new supplier"]),
  i("15", "We are going with Postgres, not MySQL.\nHow do we migrate the old reports? Dev was not sure.", ["Postgres"], ["old reports"]),
  i("16", "Is the new hire starting Monday? Yes. Does she have a laptop? We still have to find out.", [], ["laptop"]),
  i("17", "Meeting rule from now on: no phones.", ["no phones"]),
  i("18", "Maria will ask legal if the terms are fine.\nWe do not yet know if the terms are fine.", [], ["terms"]),
  i("19", "The price will stay at 499 for existing customers. New customers pay 599 from April. All agreed.", ["499", "599"]),
  i("20", "Launch date? March or April, to be settled next time.", [], ["Launch"]),
  i("21", "Isha wondered aloud why Mondays exist."),
  i("22", "Tay hua ki launch March mein hoga.\nDemo kaun dega? Abhi pata nahi.", ["March"], ["Demo"]),
  i("23", "Hum log naya logo use karenge, sab agree hain.", ["logo"]),
  i("24", "Rahul: Shall we cancel Thursday?\nPriya: Yes, let's cancel it.\nRahul: Done, it is cancelled.", ["Thursday"]),
  i("25", "Rahul: Shall we cancel Thursday?\nPriya: Let me think.\nRahul: OK, we will come back to it.", [], ["Thursday"]),
  i("26", "The client liked version two. Sales are up 4%. The new site is live."),
  i("27", "We won't renew the parking contract. The question of bike storage remains open.", ["parking"], ["bike storage"]),
  i("28", "Nikhil will book flights. Arjun will book the hotel by Tuesday."),
  i("29", "It was decided last year to close the Pune office. Today we only reviewed the costs."),
  i("30", "Final call: support hours are 9 to 6, and refunds need a receipt.", ["9 to 6", "receipt"]),
  i("31", "Who owns the pager on weekends? How many people do we need for it?", [], ["pager", "How many"]),
  i("32", "Nothing decided on salaries today."),
];
