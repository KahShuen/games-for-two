const COLORS = ['red', 'blue', 'green', 'yellow', 'orange', 'purple'];
const CODE_LENGTH = 4;
const MAX_GUESSES = 10;

function createRoomState(roomId) {
  return {
    id: roomId,
    game: 'mastermind',
    players: [],
    phase: 'waiting',
    codemakerIndex: 0,
    secretCode: null,
    guesses: [],
    maxGuesses: MAX_GUESSES,
    roundNumber: 1,
    roundResult: null,
    roundHistory: [],
    allowDuplicates: true,
    codebreakerDraft: null,
  };
}

function getPlayerView(room, playerId) {
  const playerIndex = room.players.findIndex((p) => p.id === playerId);
  const isCodemaker = playerIndex === room.codemakerIndex && playerIndex !== -1;

  return {
    id: room.id,
    game: room.game,
    players: room.players.map((p) => ({ id: p.id, name: p.name, score: p.score, slot: p.slot })),
    phase: room.phase,
    codemakerIndex: room.codemakerIndex,
    yourIndex: playerIndex,
    yourRole: playerIndex === -1 ? null : isCodemaker ? 'codemaker' : 'codebreaker',
    secretCode:
      isCodemaker && room.secretCode
        ? room.secretCode
        : room.phase === 'round-end'
          ? room.secretCode
          : null,
    partnerDraft: isCodemaker ? room.codebreakerDraft : null,
    partnerName: room.players[1 - room.codemakerIndex]?.name ?? 'Partner',
    guesses: room.guesses,
    maxGuesses: room.maxGuesses,
    roundNumber: room.roundNumber,
    roundResult: room.roundResult,
    roundHistory: room.roundHistory,
    colors: COLORS,
    codeLength: CODE_LENGTH,
  };
}

function startRound(room) {
  room.phase = 'setting-code';
  room.secretCode = null;
  room.guesses = [];
  room.roundResult = null;
  room.codebreakerDraft = null;
}

function setSecretCode(room, code) {
  if (code.length !== CODE_LENGTH) {
    throw new Error('Code must be exactly 4 colors');
  }
  if (!code.every((c) => COLORS.includes(c))) {
    throw new Error('Invalid color in code');
  }
  if (!room.allowDuplicates && new Set(code).size !== code.length) {
    throw new Error('Duplicate colors are not allowed');
  }

  room.secretCode = code;
  room.phase = 'guessing';
  room.codebreakerDraft = { pegs: [null, null, null, null], activeSlot: 0, hoverColor: null };
}

function submitGuess(room, guess) {
  if (room.phase !== 'guessing') {
    throw new Error('Not accepting guesses right now');
  }
  if (guess.length !== CODE_LENGTH) {
    throw new Error('Guess must be exactly 4 colors');
  }
  if (!guess.every((c) => COLORS.includes(c))) {
    throw new Error('Invalid color in guess');
  }
  if (room.guesses.length >= room.maxGuesses) {
    throw new Error('No guesses remaining');
  }

  room.guesses.push({ pegs: guess, feedback: null });
  room.phase = 'giving-feedback';
  room.codebreakerDraft = null;
}

function updateCodebreakerDraft(room, draft) {
  if (room.phase !== 'guessing') return;

  const pegs = draft.pegs;
  const activeSlot = draft.activeSlot;

  if (!Array.isArray(pegs) || pegs.length !== CODE_LENGTH) {
    throw new Error('Invalid draft');
  }
  if (!pegs.every((c) => c === null || COLORS.includes(c))) {
    throw new Error('Invalid color in draft');
  }
  if (activeSlot < 0 || activeSlot >= CODE_LENGTH) {
    throw new Error('Invalid active slot');
  }

  room.codebreakerDraft = {
    pegs: [...pegs],
    activeSlot,
    hoverColor: draft.hoverColor ?? null,
  };
}

function submitFeedback(room, { red, white }) {
  if (room.phase !== 'giving-feedback') {
    throw new Error('No guess awaiting feedback');
  }

  const redCount = Number(red);
  const whiteCount = Number(white);

  if (!Number.isInteger(redCount) || !Number.isInteger(whiteCount)) {
    throw new Error('Feedback counts must be whole numbers');
  }
  if (redCount < 0 || whiteCount < 0 || redCount + whiteCount > CODE_LENGTH) {
    throw new Error('Feedback pegs must total between 0 and 4');
  }

  const pending = room.guesses[room.guesses.length - 1];
  if (!pending || pending.feedback !== null) {
    throw new Error('No guess awaiting feedback');
  }

  pending.feedback = { red: redCount, white: whiteCount };

  if (redCount === CODE_LENGTH) {
    endRound(room, 'codebreaker');
    return;
  }

  if (room.guesses.length >= room.maxGuesses) {
    endRound(room, 'codemaker');
    return;
  }

  room.phase = 'guessing';
  room.codebreakerDraft = { pegs: [null, null, null, null], activeSlot: 0, hoverColor: null };
}

function endRound(room, winner) {
  const guessCount = room.guesses.length;
  const codemaker = room.players[room.codemakerIndex];
  const codebreaker = room.players[1 - room.codemakerIndex];

  if (winner === 'codebreaker') {
    codemaker.score += guessCount;
  } else {
    codemaker.score += room.maxGuesses;
  }

  room.roundResult = {
    winner,
    guessCount,
    secretCode: [...room.secretCode],
    codemakerName: codemaker.name,
    codebreakerName: codebreaker.name,
  };

  room.roundHistory.push({
    roundNumber: room.roundNumber,
    codemakerName: codemaker.name,
    codebreakerName: codebreaker.name,
    winner,
    guessCount,
    maxGuesses: room.maxGuesses,
  });

  room.phase = 'round-end';
}

function nextRound(room) {
  room.codemakerIndex = 1 - room.codemakerIndex;
  room.roundNumber += 1;
  startRound(room);
}

module.exports = {
  COLORS,
  CODE_LENGTH,
  MAX_GUESSES,
  createRoomState,
  getPlayerView,
  startRound,
  setSecretCode,
  submitGuess,
  updateCodebreakerDraft,
  submitFeedback,
  nextRound,
};
