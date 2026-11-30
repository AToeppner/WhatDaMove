import { directionsUrl, missingMoveFields, moveMessage, startMove, uberDropoffUrl } from "@/lib/move-plan";
import { answerChoices } from "@/lib/question-bank";
import { decideTurn, DISLIKE_QUESTION } from "@/lib/readiness";
import { ACKNOWLEDGEMENTS, composeFollowUp, extractPlanningState } from "@/lib/planning-state";
import { applySpokenBridges, assembleRecommendations, recommendationBridge, recommendationTranscript } from "@/lib/recommendations";
import { acceptLead, acceptQuestion } from "@/lib/reply-guard";
import { lineupCardNote, parse40WattSchedule, parseGeorgiaTheatreFeed, parsePalomaEvents } from "@/lib/lineups";
import { chooseRecommendationVenues, dealsForPlan, eligibleVenues, offeredVenueNames, resolveVenuePick } from "@/lib/venues";

const now = new Date("2026-10-15T19:00:00Z");
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) failures.push(`${name}\n  got ${left}\n  want ${right}`);
}

const drinksNight = decideTurn(
  [{ role: "user", content: "I want to go out this friday with 4 friends for drinks" }],
  now,
);
check("drinks night party", drinksNight.state.partySize, 4);
check("drinks night date", drinksNight.state.dateText, "Friday");
check("drinks night resolved", drinksNight.state.resolvedDate, "2026-10-16");
check("drinks night activity", drinksNight.state.activity, "drinks");
check("drinks night does not ask the day", drinksNight.askFor === "date", false);
check("drinks night does not ask the count", drinksNight.askFor === "party", false);
check("drinks night does not ask the outing", drinksNight.askFor === "outing", false);
check("drinks night can ask the drink style", drinksNight.choices.includes("drinks"), true);
const cheapMargs = decideTurn(
  [{ role: "user", content: "Drinks this friday with 4 friends, we want cheap margs" }],
  now,
);
check("named drink closes the drink question", cheapMargs.choices.includes("drinks"), false);
check(
  "drink question asks the style, not whether they want drinks",
  composeFollowUp(drinksNight.state, "drinks").includes("is the food the main move"),
  false,
);
check(
  "known night cannot be asked again",
  acceptQuestion("What night do you want to go out?", drinksNight.state, "outing"),
  false,
);
check(
  "known count cannot be asked again",
  acceptQuestion("How many friends are going?", drinksNight.state, "outing"),
  false,
);
const ofMyFriends = extractPlanningState(
  [{ role: "user", content: "Going out this Friday with 4 of my friends for drinks" }],
  now,
);
check("of my friends counts", ofMyFriends.partySize, 4);
check("of my friends is drinks", ofMyFriends.activity, "drinks");
const meAndFriends = decideTurn([{ role: "user", content: "Dinner Friday, me and my 3 friends" }], now);
check("me and my 3 friends includes the organizer", meAndFriends.state.partySize, 4);
check("me and my 3 friends does not ask the count", meAndFriends.askFor === "party", false);
const naturalFriendsPrompt = decideTurn(
  [{ role: "user", content: "I have 3 friends and we want to get drinks whats the move" }],
  now,
);
check("I have 3 friends includes the organizer", naturalFriendsPrompt.state.partySize, 4);
check("I have 3 friends detects drinks", naturalFriendsPrompt.state.activity, "drinks");
check("I have 3 friends never re-asks the count", naturalFriendsPrompt.askFor === "party", false);
check("I have 3 friends asks for the missing date", naturalFriendsPrompt.askFor, "date");
check(
  "generated party repeat is rejected",
  acceptQuestion("Love it! How many people are going?", naturalFriendsPrompt.state, "date"),
  false,
);
check(
  "there are four of us is understood",
  extractPlanningState([{ role: "user", content: "There are four of us looking for drinks Friday" }], now).partySize,
  4,
);
check(
  "group of four is understood",
  extractPlanningState([{ role: "user", content: "We're a group of four looking for dinner Friday" }], now).partySize,
  4,
);
const roommates = decideTurn(
  [{ role: "user", content: "I want to go out with my 5 roommates on Friday" }],
  now,
);
check("five roommates includes the organizer", roommates.state.partySize, 6);
check("five roommates does not ask the count", roommates.askFor === "party", false);
check(
  "three friends as a word includes the organizer",
  extractPlanningState([{ role: "user", content: "Me and my three friends want dinner Friday" }], now).partySize,
  4,
);

const parentsDinner = decideTurn(
  [{ role: "user", content: "I want to do dinner with my parents this thursday" }],
  new Date("2026-10-21T18:55:00-04:00"),
);
check("parents dinner activity", parentsDinner.state.activity, "dinner");
check("parents dinner company", parentsDinner.state.company, "parents");
check("parents dinner day", parentsDinner.state.resolvedDate, "2026-10-22");
check("parents dinner still needs a count", parentsDinner.askFor, "party");
check(
  "parents dinner does not restate the day",
  composeFollowUp(parentsDinner.state, parentsDinner.askFor!, parentsDinner.userTurns).includes(
    "dinner with your parents on Thursday",
  ),
  false,
);
const lunchForThree = decideTurn(
  [{ role: "user", content: "Lunch tomorrow downtown for 3" }],
  new Date("2026-10-21T18:55:00-04:00"),
);
check("lunch for 3 counts", lunchForThree.state.partySize, 3);
check("lunch for 3 is tomorrow", lunchForThree.state.resolvedDate, "2026-10-22");
check("lunch for 3 does not ask the count", lunchForThree.askFor === "party", false);
check(
  "lunch for 3 does not restate tomorrow",
  composeFollowUp(lunchForThree.state, lunchForThree.askFor!, lunchForThree.userTurns).includes("lunch tomorrow"),
  false,
);
const sushiFamily = decideTurn([{ role: "user", content: "Sushi on Friday with the family" }], now);
check("sushi is the cuisine", sushiFamily.state.cuisine, "sushi");
check("sushi keeps Friday", sushiFamily.state.dateText, "Friday");
check(
  "sushi reply does not restate the plan",
  composeFollowUp(sushiFamily.state, sushiFamily.askFor!, sushiFamily.userTurns).includes(
    "sushi with your family on Friday",
  ),
  false,
);

const sixFriends = [{ role: "user" as const, content: "Hi I want to go out with 6 friends on Friday" }];
const sixDecision = decideTurn(sixFriends, now);
check("six friends party", sixDecision.state.partySize, 6);
check("six friends does not re-ask party", sixDecision.askFor, "outing");
check(
  "six friends reply",
  composeFollowUp(sixDecision.state, sixDecision.askFor!, sixDecision.userTurns).endsWith(
    ", what kind of outing do you want: dinner, drinks, or something else?",
  ),
  true,
);
const bareSix = decideTurn(
  [
    { role: "user", content: "I want to go out on Friday" },
    { role: "assistant", content: "How many people are going?" },
    { role: "user", content: "6" },
  ],
  now,
);
check("bare six is the party", bareSix.state.partySize, 6);
check("bare six moves on", bareSix.askFor === "party", false);
const repeated = decideTurn(
  [
    { role: "user", content: "I want to go out on Friday" },
    { role: "assistant", content: "How many people are going?" },
    { role: "user", content: "not sure yet" },
  ],
  now,
);
check("does not ask party twice", repeated.askFor === "party", false);
const variedParty = decideTurn(
  [
    { role: "user", content: "I want to go out on Friday" },
    { role: "assistant", content: "Who all is coming with you?", topic: "party" },
    { role: "user", content: "not sure yet" },
  ],
  now,
);
check("varied party wording still counts", variedParty.askFor === "party", false);

const friday = [{ role: "user" as const, content: "I want to go out with my 21+ friends on Friday" }];
const fridayDecision = decideTurn(friday, now);
check("friday mode", fridayDecision.mode, "ask");
check("friday ask", fridayDecision.askFor, "party");
check("friday party", fridayDecision.state.partySize, null);
check("friday age", fridayDecision.state.minimumAge, "21+");
check("friday date", fridayDecision.state.resolvedDate, "2026-10-16");
const fridayBody = ", how many people are going?";
const fridayReply = composeFollowUp(fridayDecision.state, fridayDecision.askFor!, fridayDecision.userTurns);
const fridayNext = composeFollowUp(fridayDecision.state, fridayDecision.askFor!, fridayDecision.userTurns + 1);
check("friday body", fridayReply.endsWith(fridayBody), true);
check("friday next body", fridayNext.endsWith(fridayBody), true);
check("friday opener", ACKNOWLEDGEMENTS.includes(fridayReply.slice(0, fridayReply.indexOf(",")) as (typeof ACKNOWLEDGEMENTS)[number]), true);
check("friday reply does not restate the plan", fridayReply.includes("you want"), false);
check("friday opener changes", fridayReply.slice(0, fridayReply.indexOf(",")) === fridayNext.slice(0, fridayNext.indexOf(",")), false);

const corrected = extractPlanningState(
  [...friday, { role: "user", content: "Make it Saturday for 4 people, $40 each" }],
  now,
);
check("corrected date", corrected.dateText, "Saturday");
check("corrected party", corrected.partySize, 4);
check("corrected basis", corrected.budgetBasis, "per_person");
check("corrected total", corrected.budgetGroupTotal, 160);
check("corrected resolved", corrected.resolvedDate, "2026-10-17");

const resized = extractPlanningState(
  [...friday, { role: "user", content: "4 people" }, { role: "user", content: "actually 6 people" }],
  now,
);
check("resized party", resized.partySize, 6);

const each = extractPlanningState(
  [{ role: "user", content: "Dinner Friday for 4 people, $60 each" }],
  now,
);
check("each total", each.budgetGroupTotal, 240);
check("each basis", each.budgetBasis, "per_person");

const group = extractPlanningState(
  [{ role: "user", content: "Dinner Friday for 4 people, $60 for everyone" }],
  now,
);
check("group total", group.budgetGroupTotal, 60);
check("group basis", group.budgetBasis, "group");

const bare = decideTurn([{ role: "user", content: "Dinner on Friday for 4 people, budget $60" }], now);
check("bare ask", bare.askFor, "budget");
check("bare basis", bare.state.budgetBasis, null);
check("bare total", bare.state.budgetGroupTotal, null);

const weekend = decideTurn([{ role: "user", content: "I want dinner with friends this weekend" }], now);
check("weekend mode", weekend.mode, "ask");
check("weekend ask", weekend.askFor, "date");
check("weekend resolved", weekend.state.resolvedDate, null);
const weekendReply = composeFollowUp(weekend.state, weekend.askFor!, weekend.userTurns);
check(
  "weekend body",
  weekendReply.endsWith(", which day, Saturday or Sunday?"),
  true,
);

const conflict = extractPlanningState(
  [{ role: "user", content: "Alex is free 6pm to 8pm. Sam is free 9pm to 11pm." }],
  now,
);
check("conflict", conflict.scheduleConflict, true);
check(
  "conflict reply",
  composeFollowUp(conflict, "date"),
  "There isn’t a time everyone listed can make. Should we try another day?",
);

const overlap = extractPlanningState(
  [{ role: "user", content: "Alex is free 6pm to 9pm. Sam is free 7pm to 10pm." }],
  now,
);
check("overlap", overlap.scheduleOverlap, "7pm-9pm");
check("overlap conflict", overlap.scheduleConflict, false);

const numeric = extractPlanningState([{ role: "user", content: "Dinner on 10/18/2026" }], now);
check("numeric date", numeric.resolvedDate, "2026-10-18");

const downtown = chooseRecommendationVenues("I want a restaurant located downtown");
check("downtown offers three", downtown.length, 3);
check(
  "downtown stays off milledge",
  downtown.every((venue) => !String(venue.facts.address).toLowerCase().includes("milledge")),
  true,
);
check(
  "downtown restaurants serve food",
  downtown.every((venue) => /restaurant|cafe|food/.test(venue.kind)),
  true,
);
const shownDowntown = downtown[0]?.name ?? "";
const anotherDowntown = chooseRecommendationVenues("I want a restaurant located downtown", { exclude: [shownDowntown] });
check("another round drops the shown place", anotherDowntown.some((venue) => venue.name === shownDowntown), false);
check(
  "a shown name is remembered",
  offeredVenueNames([{ role: "assistant", content: shownDowntown }]).includes(shownDowntown),
  true,
);
const mexican = chooseRecommendationVenues("Dinner with my family, Mexican tacos");
check("mexican has three", mexican.length, 3);
const vague = chooseRecommendationVenues("I want to go out with my friends");
check("vague offers three", vague.length, 3);
const names = mexican.map((venue) => venue.name);
check(
  "second bridge",
  recommendationBridge(1, names),
  `If ${names[0]} doesn’t sound like the move to you, try ${names[1]}.`,
);
check("third bridge", recommendationBridge(2, names), `If neither of those is the move, try ${names[2]}.`);
const cards = assembleRecommendations(
  mexican,
  extractPlanningState([{ role: "user", content: "Dinner Friday at 7pm" }], now),
);
check("first has no bridge", cards[0].bridge, null);
check("second names the first", cards[1].bridge, `If ${names[0]} doesn’t sound like the move to you, try ${names[1]}.`);
check("card has address", Boolean(cards[0].address), true);
check("card lists features", cards[0].features.length > 0, true);
const listed = eligibleVenues("out");
const byId = (id: string) => listed.find((venue) => venue.id === id);
const cardPlan = extractPlanningState([{ role: "user", content: "Dinner Friday" }], now);
const zzCard = assembleRecommendations([byId("zz_simones")!], cardPlan)[0];
check("restaurant drink line", zzCard?.ageLine, "Must be 21+ to drink");
check("restaurant menu link", zzCard?.menuHref, "https://www.zzandsimones.com/menus");
check("restaurant reservation link", zzCard?.reservationHref, "https://www.zzandsimones.com/reservations");
const wattCard = assembleRecommendations([byId("40_watt")!], cardPlan)[0];
check("live music drink line", wattCard?.ageLine, "Must be 21+ to drink");
check("live music omits a missing menu", wattCard?.menuHref ?? null, null);
check("live music omits a missing reservation", wattCard?.reservationHref ?? null, null);
check("live music transcript skips the missing links", wattCard ? recommendationTranscript(wattCard).includes("Menu:") : true, false);
const brewCard = assembleRecommendations([byId("creature_comforts")!], cardPlan)[0];
check("brewery entry line", brewCard?.ageLine, "Must be 21+ to enter");
const magnoliasCard = assembleRecommendations([byId("magnolias")!], cardPlan)[0];
check("bar entry line", magnoliasCard?.ageLine, "Must be 21+ to enter");
check("bar shows a menu when the record has one", magnoliasCard?.menuHref, "https://www.magnoliasath.com/drinkspecials");
check("bar omits a missing reservation", magnoliasCard?.reservationHref ?? null, null);
const under21 = eligibleVenues("drinks with someone under 21");
check("under 21 drops bars", under21.some((venue) => venue.kind === "bar"), false);
check("under 21 drops breweries", under21.some((venue) => venue.kind === "brewery"), false);
check("under 21 keeps live music", under21.some((venue) => venue.kind === "live_music_venue"), true);
const concertPlaces = eligibleVenues("I want a concert on Friday");
check("concert includes the 40 watt", concertPlaces.some((venue) => venue.id === "40_watt"), true);
check("concert includes georgia theatre", concertPlaces.some((venue) => venue.id === "georgia_theatre"), true);
check("concert includes paloma", concertPlaces.some((venue) => venue.id === "paloma_park"), true);
check("concert leaves out a dinner-only place", concertPlaces.some((venue) => venue.id === "zz_simones"), false);
const eventNight = decideTurn([{ role: "user", content: "I want to go to an event on Friday with 4 friends" }], now);
check("event is the outing", eventNight.state.activity, "event");
check("event does not ask the outing", eventNight.askFor === "outing", false);
check("event does not ask the count", eventNight.askFor === "party", false);
const wattShows = parse40WattSchedule(`
<div class="row">
  <p>Doors<br>7:00 PM</p>
  <p><strong>Show</strong></p>
  <p><strong>8:00 PM</strong></p>
  <p class="h4">Tuesday, November 10, 2026</p>
  <p>EMBER SOUTH PRESENTS:</p>
  <p class="h3">THE FAINT</p>
  <p>COMA THERAPY</p>
  <p>Tickets: $30 in advance // $35 at the door</p>
  <a href="https://www.eventbrite.com/e/example">Tickets</a>
</div>`);
check("40 watt show is the faint", wattShows[0]?.headliner, "THE FAINT");
check("40 watt show date", wattShows[0]?.dates, ["2026-11-10"]);
check("40 watt doors", wattShows[0]?.doors, "7:00 PM");
check("40 watt ticket link", wattShows[0]?.ticketUrl, "https://www.eventbrite.com/e/example");
const theatreShows = parseGeorgiaTheatreFeed(JSON.stringify({
  events: [{
    active: true,
    age: "All Ages",
    eventDateTimeISO: "2026-11-11T19:30:00-05:00",
    doorDateTime: "2026-11-11T18:30:00",
    ticketPriceLow: "",
    ticketing: { url: "https://www.axs.com/events/1559269/example" },
    title: { headlinersText: "Beauty School Dropout", supportingText: "No Love For The Middle Child" },
  }],
}));
check("georgia headliner", theatreShows[0]?.headliner, "Beauty School Dropout");
check("georgia show time", theatreShows[0]?.showTime, "7:30 PM");
check("georgia door time", theatreShows[0]?.doors, "6:30 PM");
check("georgia skips a blank price", theatreShows[0]?.price, null);
const palomaShows = parsePalomaEvents(`<p>Tuesday 10 Nov</p><p>2026-11-10</p><h3>Trivia Night</h3><p>7pm - 9pm</p>`);
check("paloma event", palomaShows[0]?.headliner, "Trivia Night");
check("paloma event date", palomaShows[0]?.dates, ["2026-11-10"]);
check(
  "card names the listed show",
  lineupCardNote(
    { source: { venueId: "40_watt", name: "40 Watt Club", url: "https://www.40watt.com/schedule/", reader: "40-watt-schedule" }, ok: true, shows: wattShows },
    "2026-11-10",
  )?.includes("THE FAINT"),
  true,
);
check(
  "card does not invent a show on another night",
  lineupCardNote(
    { source: { venueId: "40_watt", name: "40 Watt Club", url: "https://www.40watt.com/schedule/", reader: "40-watt-schedule" }, ok: true, shows: wattShows },
    "2026-11-12",
  ),
  "No show listed on the venue calendar for that date.",
);
const bourbon = assembleRecommendations(
  chooseRecommendationVenues("Bourbon Cellar"),
  extractPlanningState([{ role: "user", content: "Drinks on Friday" }], now),
)[0];
check("bourbon address", bourbon.address, "146 E Clayton St, Athens, GA 30601");
check("bourbon feature", bourbon.features.includes("Bourbon"), true);
check("bourbon price stays out of features", bourbon.features.some((feature) => feature.includes("$")), false);
check("bourbon description uses the take", bourbon.description.includes("Classier and calmer atmosphere"), true);
check("bourbon cellar is not the bourbon bar", chooseRecommendationVenues("Bourbon Cellar")[0]?.id, "bourbon_cellar");

const fridayPlan = extractPlanningState([{ role: "user", content: "Drinks on Friday with 4 friends" }], now);
const nines = eligibleVenues("drinks bar").find((venue) => venue.id === "9ds");
check("athens update bars load", Boolean(nines), true);
const ninesCard = nines ? assembleRecommendations([nines], fridayPlan)[0] : null;
check("friday card shows the friday special", ninesCard?.description.includes("Friday special"), true);
check("friday card names the source", ninesCard?.description.includes("@athensupdate"), true);
const silver = eligibleVenues("drinks bar").find((venue) => venue.id === "silver_dollar");
check("silver deals merge into silver dollar", silver?.sourced_deals.some((deal) => /Tequila Tuesday/.test(deal.summary ?? "")), true);
check("no duplicate silver dollar", eligibleVenues("drinks bar").filter((venue) => venue.id === "silver_dollar").length, 1);
const bourbonBar = eligibleVenues("drinks bar").find((venue) => venue.id === "bourbon");
const saturday = extractPlanningState([{ role: "user", content: "Drinks on Saturday" }], now);
check(
  "gameday-only deals stay out without a game",
  bourbonBar ? dealsForPlan(bourbonBar, saturday.resolvedDate).length : -1,
  0,
);
check(
  "gameday-only deals show for a game",
  bourbonBar ? dealsForPlan(bourbonBar, saturday.resolvedDate, "drinks before the game").length : 0,
  1,
);

const sixState = sixDecision.state;
check("luna may ask the outing", acceptQuestion("Friday with six friends, got it. Dinner, drinks, or both?", sixState), true);
check("luna cannot re-ask the count", acceptQuestion("How many people are going?", sixState), false);
check("luna cannot book", acceptQuestion("Want me to book a table?", sixState), false);
check("two questions are rejected", acceptQuestion("Dinner? And what time?", sixState), false);
check("lead with a question is rejected", acceptLead("Want Mexican?"), false);
const spoken = applySpokenBridges(cards, [
  `If ${cards[0].name} doesn’t sound like the move to you, try ${cards[1].name}.`,
  "Try somewhere I invented.",
]);
check("spoken bridge kept", spoken[1].bridge?.includes(cards[1].name), true);
check("invented bridge dropped", spoken[2].bridge, cards[2].bridge);

const dinnerAsk = decideTurn([{ role: "user", content: "Dinner on Friday for 4 friends" }], now);
check("dinner offers location", dinnerAsk.choices.includes("location"), true);
check("dinner offers cuisine", dinnerAsk.choices.includes("cuisine"), true);
check("dinner offers both room questions", dinnerAsk.choices.includes("service") && dinnerAsk.choices.includes("room"), true);
check("dinner does not offer drinks", dinnerAsk.choices.includes("drinks"), false);
check(
  "location fallback",
  composeFollowUp(dinnerAsk.state, "location", dinnerAsk.userTurns).includes("anywhere in Athens"),
  true,
);
const dinnerDowntown = decideTurn(
  [
    { role: "user", content: "Dinner on Friday for 4 friends" },
    {
      role: "assistant",
      content: "Do yall have a location preference? Downtown, Milledge, Normaltown, Five Points, campus, or anywhere in Athens?",
    },
    { role: "user", content: "Downtown" },
  ],
  now,
);
check("downtown closes location", dinnerDowntown.choices.includes("location"), false);
check("downtown still offers price", dinnerDowntown.choices.includes("price"), true);
check(
  "price fallback",
  composeFollowUp(dinnerDowntown.state, "price", 1).includes("mid-range meal") &&
    composeFollowUp(dinnerDowntown.state, "price", 1).includes("you and your friends"),
  true,
);
const dinnerReady = decideTurn(
  [
    { role: "user", content: "Dinner on Friday for 4 friends" },
    {
      role: "assistant",
      content: "Do yall have a location preference? Downtown, Milledge, Normaltown, Five Points, campus, or anywhere in Athens?",
    },
    { role: "user", content: "Downtown" },
    {
      role: "assistant",
      content: "What would you and your friends prefer: a budget meal, a mid-range meal, an upscale meal, or no preference on price?",
    },
    { role: "user", content: "A budget meal" },
  ],
  now,
);
check("ready to propose", dinnerReady.mode, "propose");
const oneRoom = decideTurn(
  [
    { role: "user", content: "Dinner on Friday for 4 friends" },
    { role: "assistant", content: "Do you want a sit-down dinner, somewhere casual, or no preference?" },
    { role: "user", content: "Somewhere casual" },
  ],
  now,
);
check("one room question closes the other", oneRoom.choices.includes("service") || oneRoom.choices.includes("room"), false);
const alreadyNarrow = decideTurn(
  [{ role: "user", content: "Dinner on Friday for 4 friends downtown, something expensive" }],
  now,
);
check("stated price and place stay open for other questions", alreadyNarrow.mode, "ask");
check("stated place is not asked again", alreadyNarrow.choices.includes("location"), false);
check("stated price is not asked again", alreadyNarrow.choices.includes("price"), false);
const drinksAsk = decideTurn([{ role: "user", content: "Drinks on Friday for 4 friends downtown" }], now);
check("drinks ask style", drinksAsk.choices.includes("drinks"), true);
check("drinks skip the food question", drinksAsk.choices.includes("cuisine"), false);
const capped = decideTurn(
  Array.from({ length: 5 }, () => ({ role: "user" as const, content: "Dinner on Friday for 4 friends" })),
  now,
);
check("fifth turn proposes", capped.mode, "propose");
const downtownPool = eligibleVenues("I want a restaurant located downtown");
check("downtown pool is a real choice", downtownPool.length > 2, true);
check(
  "downtown pool excludes milledge and bars",
  downtownPool.every(
    (venue) => !String(venue.facts.address).toLowerCase().includes("milledge") && /restaurant|cafe|food/.test(venue.kind),
  ),
  true,
);
check("rejected id is dropped", resolveVenuePick(["not_a_place", downtownPool[0]?.id], downtownPool), null);
check("two ids are not enough when three fit", resolveVenuePick([downtownPool[1]?.id, downtownPool[0]?.id], downtownPool), null);
check(
  "luna order is kept",
  resolveVenuePick([downtownPool[2]?.id, downtownPool[0]?.id, downtownPool[1]?.id], downtownPool)?.map((venue) => venue.id),
  [downtownPool[2]?.id, downtownPool[0]?.id, downtownPool[1]?.id],
);
check(
  "price question must offer the tiers",
  acceptQuestion("Want something fancy?", dinnerDowntown.state, "price"),
  false,
);
check(
  "exact price question is accepted",
  acceptQuestion(
    "What would you and your friends prefer: a budget meal, a mid-range meal, an upscale meal, or no preference on price?",
    dinnerDowntown.state,
    "price",
  ),
  true,
);

const shown = [
  { role: "user" as const, content: "Dinner on Friday for 4 friends" },
  { role: "assistant" as const, content: "If Place A doesn’t sound like the move to you, try Place B." },
];
const rejected = decideTurn([...shown, { role: "user", content: "I don't like those" }], now);
check("bare rejection asks what they dislike", rejected.revision, "ask");
const detailed = decideTurn(
  [...shown, { role: "user", content: "I don't like those, too loud and too expensive" }],
  now,
);
check("detailed rejection still starts with the apology", detailed.revision, "ask");
const frustrated = decideTurn([...shown, { role: "user", content: "I am frustrated. I need better recommendations." }], now);
check("frustration starts the repair flow", frustrated.revision, "ask");
const notWanted = decideTurn([...shown, { role: "user", content: "This is not what I wanted." }], now);
check("not what I wanted starts the repair flow", notWanted.revision, "ask");
const recommendationError = decideTurn(
  [...shown, { role: "user", content: "I asked for Mexican and you recommended sushi." }],
  now,
);
check("specific recommendation error immediately repairs", recommendationError.revision, "narrow");
check("specific recommendation error preserves corrected cuisine", recommendationError.state.cuisine, "mexican");
const afterApology = [
  ...shown,
  { role: "user" as const, content: "I don't like those" },
  { role: "assistant" as const, content: DISLIKE_QUESTION },
  { role: "user" as const, content: "They're just not it" },
];
check("basic dislike gets a first follow-up", decideTurn(afterApology, now).revision, "probe");
check(
  "basic dislike gets a second follow-up",
  decideTurn(
    [...afterApology, { role: "assistant", content: "Do you want somewhere quieter?" }, { role: "user", content: "Sure" }],
    now,
  ).revision,
  "probe",
);
check(
  "two follow-ups then one new place",
  decideTurn(
    [
      ...afterApology,
      { role: "assistant", content: "Do you want somewhere quieter?" },
      { role: "user", content: "Sure" },
      { role: "assistant", content: "Want to stay downtown?" },
      { role: "user", content: "Yes" },
    ],
    now,
  ).revision,
  "narrow",
);
const rich = [
  ...shown,
  { role: "user" as const, content: "I don't like those, too loud and too expensive" },
  { role: "assistant" as const, content: DISLIKE_QUESTION },
  { role: "user" as const, content: "Quieter and cheaper." },
];
check("detailed dislike gets one follow-up", decideTurn(rich, now).revision, "probe");
check(
  "one follow-up is enough when they already explained",
  decideTurn([...rich, { role: "assistant", content: "Downtown or anywhere?" }, { role: "user", content: "Downtown" }], now).revision,
  "narrow",
);
check("a liked plan stays", decideTurn([...shown, { role: "user", content: "Sounds good" }], now).revision, "keep");

check("weekend day offers Saturday and Sunday", answerChoices("date", weekend.state.dateText), ["Saturday", "Sunday"]);
check("a named day has no day buttons", answerChoices("date", "Friday"), []);
check("patio offers the three choices", answerChoices("patio", null), ["Patio", "Indoors", "No preference"]);
check("outing offers dinner, drinks, or something else", answerChoices("outing", null), [
  "Dinner",
  "Drinks",
  "Something else",
]);
check("party size stays typed", answerChoices("party", weekend.state.dateText), []);
check("a recommendation has no buttons", answerChoices(null, weekend.state.dateText), []);

const dinnerMove = startMove(
  { id: "card-dinner", name: "Five & Ten", address: "1073 S Milledge Ave, Athens, GA 30605" },
  [{ role: "user", content: "Dinner on Friday at 7pm" }],
  now,
);
check("dinner move keeps the place", dinnerMove.venueName, "Five & Ten");
check("dinner move date is Friday", dinnerMove.date, "2026-10-16");
check("dinner move time", dinnerMove.time, "7 PM");
check("dinner move activity", dinnerMove.activity, "dinner");
check(
  "dinner message names the calendar date",
  moveMessage(dinnerMove)?.includes("Friday, October 16, 2026, at 7 PM for dinner."),
  true,
);
const drinksMove = startMove(
  { id: "card-drinks", name: "Allgood Lounge", address: "256 E Clayton St, Athens, GA 30601" },
  [{ role: "user", content: "Drinks on Friday at 9pm" }],
  now,
);
check("drinks message says drinks", moveMessage(drinksMove)?.includes("for drinks."), true);
const musicMove = startMove(
  { id: "card-music", name: "40 Watt Club", address: "285 W Washington St, Athens, GA 30601" },
  [{ role: "user", content: "Live music on Friday at 8pm" }],
  now,
);
check("live music message says live music", moveMessage(musicMove)?.includes("for live music."), true);
const noTime = startMove(
  { id: "card-time", name: "Five & Ten", address: "1073 S Milledge Ave, Athens, GA 30605" },
  [{ role: "user", content: "Dinner on Friday" }],
  now,
);
check("missing time blocks the message", moveMessage(noTime), null);
check("missing time is named", missingMoveFields(noTime).includes("time"), true);
const weekendOnly = startMove(
  { id: "card-weekend", name: "Five & Ten", address: "1073 S Milledge Ave, Athens, GA 30605" },
  [{ role: "user", content: "Dinner this weekend at 7pm" }],
  now,
);
check("a weekend without a day stays blank", weekendOnly.date, "");
check("a blank date is not invented", moveMessage(weekendOnly), null);
const noAddress = startMove(
  { id: "card-address", name: "Mystery Room", address: null },
  [{ role: "user", content: "Dinner on Friday at 7pm" }],
  now,
);
check("missing address has no ride link", uberDropoffUrl(noAddress.venueName, noAddress.address), null);
check("missing address has no directions", directionsUrl(noAddress.address), null);
const edited = { ...dinnerMove, time: "8:30 PM", activity: "dinner and drinks" };
check("edited plan uses the new time", moveMessage(edited)?.includes("at 8:30 PM for dinner and drinks."), true);
const ride = uberDropoffUrl("Five & Ten", "1073 S Milledge Ave, Athens, GA 30605");
check("uber link leaves pickup to Uber", ride?.includes("pickup=my_location"), true);
check("uber link prefills the address", ride?.includes(encodeURIComponent("1073 S Milledge Ave, Athens, GA 30605")), true);
check("uber link does not book a product", ride?.includes("product_id"), false);
check(
  "directions use the address",
  directionsUrl("1073 S Milledge Ave, Athens, GA 30605")?.includes(encodeURIComponent("1073 S Milledge Ave, Athens, GA 30605")),
  true,
);

if (failures.length > 0) {
  console.error(failures.join("\n\n"));
  process.exit(1);
}
console.log("planning checks passed");
