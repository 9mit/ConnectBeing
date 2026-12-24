/**
 * Authentic 2-Player Uno Engine (108-card deck) with Zero-Peek Projection.
 * Server holds the authoritative full state (hands + draw pile).
 * Clients ONLY ever receive `UnoClientView` via `projectUnoStateForUser()`,
 * guaranteeing zero card leakage even via DevTools / WebSocket inspection.
 */

export type UnoColor = "red" | "yellow" | "green" | "blue";
export type UnoValue =
  | "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
  | "skip" | "reverse" | "draw2"
  | "wild" | "wild4";

export interface UnoCard {
  id: string;
  color: UnoColor | "wild";
  value: UnoValue;
}

export interface UnoState {
  playerAId: string;
  playerBId: string;
  hands: { a: UnoCard[]; b: UnoCard[] };
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  activeColor: UnoColor;
  turn: "a" | "b";
  drawnCardId: string | null; // if current player drew a card this turn and can play or pass
  unoCalledBy: { a: boolean; b: boolean };
  winner: "a" | "b" | null;
  lastEvent: {
    id: number;
    actor: "a" | "b";
    kind: "play" | "draw" | "pass" | "uno" | "catch" | "win" | "start";
    message: string;
    card?: UnoCard;
    chosenColor?: UnoColor;
  } | null;
  eventSeq: number;
}

export interface UnoClientView {
  playerAId: string;
  playerBId: string;
  mySeat: "a" | "b";
  myHand: UnoCard[];
  opponentHandCount: number;
  drawPileCount: number;
  discardTop: UnoCard;
  recentDiscards: UnoCard[];
  activeColor: UnoColor;
  turn: "a" | "b";
  isMyTurn: boolean;
  drawnCardId: string | null;
  myUnoCalled: boolean;
  opponentUnoCalled: boolean;
  canCatchOpponent: boolean;
  winner: "a" | "b" | null;
  lastEvent: UnoState["lastEvent"];
  eventSeq: number;
}

const COLORS: UnoColor[] = ["red", "yellow", "green", "blue"];

function buildDeck(randomFloat: () => number): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  for (const color of COLORS) {
    deck.push({ id: `${color}-0-${seq++}`, color, value: "0" });
    for (const v of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw2"] as UnoValue[]) {
      deck.push({ id: `${color}-${v}-${seq++}`, color, value: v });
      deck.push({ id: `${color}-${v}-${seq++}`, color, value: v });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `wild-${seq++}`, color: "wild", value: "wild" });
    deck.push({ id: `wild4-${seq++}`, color: "wild", value: "wild4" });
  }
  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(randomFloat() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function drawCards(
  drawPile: UnoCard[],
  discardPile: UnoCard[],
  count: number,
  randomFloat: () => number,
): { drawn: UnoCard[]; drawPile: UnoCard[]; discardPile: UnoCard[] } {
  const nextDraw = [...drawPile];
  let nextDiscard = [...discardPile];
  const drawn: UnoCard[] = [];

  for (let i = 0; i < count; i++) {
    if (nextDraw.length === 0) {
      if (nextDiscard.length <= 1) break;
      const top = nextDiscard[nextDiscard.length - 1];
      const reshuffle = nextDiscard.slice(0, -1);
      for (let k = reshuffle.length - 1; k > 0; k--) {
        const j = Math.floor(randomFloat() * (k + 1));
        [reshuffle[k], reshuffle[j]] = [reshuffle[j], reshuffle[k]];
      }
      nextDraw.push(...reshuffle);
      nextDiscard = [top];
    }
    const card = nextDraw.pop();
    if (card) drawn.push(card);
  }

  return { drawn, drawPile: nextDraw, discardPile: nextDiscard };
}

export function createInitialUnoState(
  playerAId: string,
  playerBId: string,
  randomFloat: () => number = Math.random,
): UnoState {
  let deck = buildDeck(randomFloat);
  const handA = deck.splice(0, 7);
  const handB = deck.splice(0, 7);

  // Pick a non-wild starter card if possible
  let startIdx = deck.findIndex((c) => c.color !== "wild" && c.value !== "draw2" && c.value !== "skip" && c.value !== "reverse");
  if (startIdx === -1) startIdx = deck.findIndex((c) => c.color !== "wild");
  if (startIdx === -1) startIdx = 0;
  const [starter] = deck.splice(startIdx, 1);
  const activeColor: UnoColor = starter.color === "wild" ? "red" : starter.color;

  return {
    playerAId,
    playerBId,
    hands: { a: handA, b: handB },
    drawPile: deck,
    discardPile: [starter],
    activeColor,
    turn: "a",
    drawnCardId: null,
    unoCalledBy: { a: false, b: false },
    winner: null,
    lastEvent: {
      id: 1,
      actor: "a",
      kind: "start",
      message: "Cards dealt — 7 each! First play sets the rhythm.",
      card: starter,
    },
    eventSeq: 1,
  };
}

export function canPlayUnoCard(
  card: UnoCard,
  top: UnoCard,
  activeColor: UnoColor,
): boolean {
  if (card.color === "wild") return true;
  if (card.color === activeColor) return true;
  if (card.value === top.value) return true;
  return false;
}

export function getUnoTurnUserId(state: UnoState): string | null {
  if (state.winner) return null;
  return state.turn === "a" ? state.playerAId : state.playerBId;
}

export function getUnoWinnerUserId(state: UnoState): string | null {
  if (!state.winner) return null;
  return state.winner === "a" ? state.playerAId : state.playerBId;
}

function getSeat(state: UnoState, userId: string): "a" | "b" | null {
  if (userId === state.playerAId) return "a";
  if (userId === state.playerBId) return "b";
  return null;
}

function oppSeat(seat: "a" | "b"): "a" | "b" {
  return seat === "a" ? "b" : "a";
}

export function applyUnoPlayCard(
  state: UnoState,
  userId: string,
  cardId: string,
  chosenColor?: UnoColor,
  randomFloat: () => number = Math.random,
): { ok: true; state: UnoState } | { ok: false; error: string } {
  if (state.winner) return { ok: false, error: "Game is already over." };
  const seat = getSeat(state, userId);
  if (!seat || seat !== state.turn) return { ok: false, error: "It is not your turn." };

  const hand = state.hands[seat];
  const cardIdx = hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return { ok: false, error: "Card not found in your hand." };

  if (state.drawnCardId && state.drawnCardId !== cardId) {
    return { ok: false, error: "You must play the card you just drew or pass." };
  }

  const card = hand[cardIdx];
  const top = state.discardPile[state.discardPile.length - 1];
  if (!canPlayUnoCard(card, top, state.activeColor)) {
    return { ok: false, error: "That card does not match the active color or value." };
  }

  let nextColor: UnoColor = state.activeColor;
  if (card.color === "wild") {
    if (!chosenColor || !COLORS.includes(chosenColor)) {
      return { ok: false, error: "Choose a color for your Wild card." };
    }
    nextColor = chosenColor;
  } else {
    nextColor = card.color;
  }

  const opp = oppSeat(seat);
  const nextHands = {
    a: [...state.hands.a],
    b: [...state.hands.b],
  };
  nextHands[seat] = hand.filter((_, i) => i !== cardIdx);
  let nextDiscard = [...state.discardPile, card];
  let nextDraw = [...state.drawPile];
  const seq = state.eventSeq + 1;
  const unoCalledBy = { ...state.unoCalledBy };

  // Reset opponent UNO flag only if they now have >1 card; reset own if >1
  if (nextHands[seat].length !== 1) unoCalledBy[seat] = false;

  if (nextHands[seat].length === 0) {
    return {
      ok: true,
      state: {
        ...state,
        hands: nextHands,
        discardPile: nextDiscard,
        drawPile: nextDraw,
        activeColor: nextColor,
        drawnCardId: null,
        winner: seat,
        eventSeq: seq,
        lastEvent: {
          id: seq,
          actor: seat,
          kind: "win",
          message: "Out of cards — UNO Victory!",
          card,
          chosenColor: card.color === "wild" ? nextColor : undefined,
        },
      },
    };
  }

  // Standard 2-player Uno rules: Skip & Reverse skip opponent (play again!)
  let nextTurn: "a" | "b" = opp;
  let message = `Played ${formatCardName(card)}.`;

  if (card.value === "skip") {
    nextTurn = seat;
    message = `Skipped partner — play again!`;
  } else if (card.value === "reverse") {
    nextTurn = seat;
    message = `Reversed turn — play again!`;
  } else if (card.value === "draw2") {
    const res = drawCards(nextDraw, nextDiscard, 2, randomFloat);
    nextHands[opp] = [...nextHands[opp], ...res.drawn];
    nextDraw = res.drawPile;
    nextDiscard = res.discardPile;
    unoCalledBy[opp] = false;
    nextTurn = seat;
    message = `Partner draws 2 cards — play again!`;
  } else if (card.value === "wild4") {
    const res = drawCards(nextDraw, nextDiscard, 4, randomFloat);
    nextHands[opp] = [...nextHands[opp], ...res.drawn];
    nextDraw = res.drawPile;
    nextDiscard = res.discardPile;
    unoCalledBy[opp] = false;
    nextTurn = seat;
    message = `Wild Draw 4 (${nextColor.toUpperCase()})! Partner draws 4!`;
  } else if (card.value === "wild") {
    message = `Wild! Active color is now ${nextColor.toUpperCase()}.`;
  }

  return {
    ok: true,
    state: {
      ...state,
      hands: nextHands,
      drawPile: nextDraw,
      discardPile: nextDiscard,
      activeColor: nextColor,
      turn: nextTurn,
      drawnCardId: null,
      unoCalledBy,
      eventSeq: seq,
      lastEvent: {
        id: seq,
        actor: seat,
        kind: "play",
        message,
        card,
        chosenColor: card.color === "wild" ? nextColor : undefined,
      },
    },
  };
}

export function applyUnoDrawCard(
  state: UnoState,
  userId: string,
  randomFloat: () => number = Math.random,
): { ok: true; state: UnoState } | { ok: false; error: string } {
  if (state.winner) return { ok: false, error: "Game is already over." };
  const seat = getSeat(state, userId);
  if (!seat || seat !== state.turn) return { ok: false, error: "It is not your turn." };
  if (state.drawnCardId) return { ok: false, error: "You already drew a card — play it or pass." };

  const res = drawCards(state.drawPile, state.discardPile, 1, randomFloat);
  if (res.drawn.length === 0) {
    return {
      ok: true,
      state: {
        ...state,
        turn: oppSeat(seat),
        eventSeq: state.eventSeq + 1,
        lastEvent: {
          id: state.eventSeq + 1,
          actor: seat,
          kind: "pass",
          message: "Deck empty — turn passed.",
        },
      },
    };
  }

  const drawnCard = res.drawn[0];
  const nextHands = {
    a: [...state.hands.a],
    b: [...state.hands.b],
  };
  nextHands[seat] = [...nextHands[seat], drawnCard];
  const unoCalledBy = { ...state.unoCalledBy, [seat]: false };
  const top = res.discardPile[res.discardPile.length - 1];
  const playable = canPlayUnoCard(drawnCard, top, state.activeColor);
  const seq = state.eventSeq + 1;

  if (playable) {
    return {
      ok: true,
      state: {
        ...state,
        hands: nextHands,
        drawPile: res.drawPile,
        discardPile: res.discardPile,
        drawnCardId: drawnCard.id,
        unoCalledBy,
        eventSeq: seq,
        lastEvent: {
          id: seq,
          actor: seat,
          kind: "draw",
          message: "Drew a playable card — play it or pass.",
        },
      },
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      hands: nextHands,
      drawPile: res.drawPile,
      discardPile: res.discardPile,
      turn: oppSeat(seat),
      drawnCardId: null,
      unoCalledBy,
      eventSeq: seq,
      lastEvent: {
        id: seq,
        actor: seat,
        kind: "draw",
        message: "Drew a card — turn passed.",
      },
    },
  };
}

export function applyUnoPass(
  state: UnoState,
  userId: string,
): { ok: true; state: UnoState } | { ok: false; error: string } {
  if (state.winner) return { ok: false, error: "Game is already over." };
  const seat = getSeat(state, userId);
  if (!seat || seat !== state.turn) return { ok: false, error: "It is not your turn." };
  if (!state.drawnCardId) return { ok: false, error: "Draw a card before passing." };

  const seq = state.eventSeq + 1;
  return {
    ok: true,
    state: {
      ...state,
      turn: oppSeat(seat),
      drawnCardId: null,
      eventSeq: seq,
      lastEvent: {
        id: seq,
        actor: seat,
        kind: "pass",
        message: "Kept the drawn card and passed turn.",
      },
    },
  };
}

export function applyUnoCall(
  state: UnoState,
  userId: string,
): { ok: true; state: UnoState } | { ok: false; error: string } {
  if (state.winner) return { ok: false, error: "Game is already over." };
  const seat = getSeat(state, userId);
  if (!seat) return { ok: false, error: "Not a player in this game." };
  if (state.hands[seat].length !== 1) {
    return { ok: false, error: "You can only call UNO when you have 1 card left!" };
  }
  const seq = state.eventSeq + 1;
  return {
    ok: true,
    state: {
      ...state,
      unoCalledBy: { ...state.unoCalledBy, [seat]: true },
      eventSeq: seq,
      lastEvent: {
        id: seq,
        actor: seat,
        kind: "uno",
        message: "UNO! One card left!",
      },
    },
  };
}

export function applyUnoCatch(
  state: UnoState,
  userId: string,
  randomFloat: () => number = Math.random,
): { ok: true; state: UnoState } | { ok: false; error: string } {
  if (state.winner) return { ok: false, error: "Game is already over." };
  const seat = getSeat(state, userId);
  if (!seat) return { ok: false, error: "Not a player in this game." };
  const opp = oppSeat(seat);
  if (state.hands[opp].length !== 1 || state.unoCalledBy[opp]) {
    return { ok: false, error: "Nothing to catch right now." };
  }

  const res = drawCards(state.drawPile, state.discardPile, 2, randomFloat);
  const nextHands = {
    a: [...state.hands.a],
    b: [...state.hands.b],
  };
  nextHands[opp] = [...nextHands[opp], ...res.drawn];
  const seq = state.eventSeq + 1;

  return {
    ok: true,
    state: {
      ...state,
      hands: nextHands,
      drawPile: res.drawPile,
      discardPile: res.discardPile,
      unoCalledBy: { ...state.unoCalledBy, [opp]: false },
      eventSeq: seq,
      lastEvent: {
        id: seq,
        actor: seat,
        kind: "catch",
        message: "Caught without calling UNO! +2 penalty cards!",
      },
    },
  };
}

export function projectUnoStateForUser(
  state: UnoState,
  userId: string,
): UnoClientView {
  if (userId !== state.playerAId && userId !== state.playerBId) {
    throw new Error("User is not a participant in this Uno game.");
  }
  const seat: "a" | "b" = userId === state.playerBId ? "b" : "a";
  const opp = oppSeat(seat);
  return {
    playerAId: state.playerAId,
    playerBId: state.playerBId,
    mySeat: seat,
    myHand: state.hands[seat],
    opponentHandCount: state.hands[opp].length,
    drawPileCount: state.drawPile.length,
    discardTop: state.discardPile[state.discardPile.length - 1],
    recentDiscards: state.discardPile.slice(-4),
    activeColor: state.activeColor,
    turn: state.turn,
    isMyTurn: !state.winner && state.turn === seat,
    drawnCardId: state.turn === seat ? state.drawnCardId : null,
    myUnoCalled: state.unoCalledBy[seat],
    opponentUnoCalled: state.unoCalledBy[opp],
    canCatchOpponent: !state.winner && state.hands[opp].length === 1 && !state.unoCalledBy[opp],
    winner: state.winner,
    lastEvent: state.lastEvent,
    eventSeq: state.eventSeq,
  };
}

export function formatCardName(card: UnoCard): string {
  const vMap: Record<UnoValue, string> = {
    "0": "0", "1": "1", "2": "2", "3": "3", "4": "4",
    "5": "5", "6": "6", "7": "7", "8": "8", "9": "9",
    skip: "Skip",
    reverse: "Reverse",
    draw2: "+2",
    wild: "Wild",
    wild4: "Wild +4",
  };
  if (card.color === "wild") return vMap[card.value];
  return `${card.color[0].toUpperCase()}${card.color.slice(1)} ${vMap[card.value]}`;
}
