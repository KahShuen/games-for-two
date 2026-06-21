const socket = io();

const $ = (s) => document.querySelector(s);

const app = $('#app');
const lobby = $('#lobby');
const waiting = $('#waiting');
const game = $('#game');

const playerNameInput = $('#player-name');
const roomCodeInput = $('#room-code-input');
const createRoomBtn = $('#create-room-btn');
const joinRoomBtn = $('#join-room-btn');
const lobbyError = $('#lobby-error');
const displayRoomCode = $('#display-room-code');
const copyCodeBtn = $('#copy-code-btn');
const waitingPlayers = $('#waiting-players');

const gameTopbar = $('#game-topbar');
const phaseSetting = $('#phase-setting');
const phaseWaitingCode = $('#phase-waiting-code');
const phaseGuessing = $('#phase-guessing');
const phaseRoundEnd = $('#phase-round-end');
const roundNumSetting = $('#round-num-setting');

const codePicker = $('#code-picker');
const confirmCodeBtn = $('#confirm-code-btn');
const guessHistory = $('#guess-history');
const currentGuessRow = $('#current-guess-row');
const guessPicker = $('#guess-picker');
const submitGuessBtn = $('#submit-guess-btn');
const feedbackPanel = $('#feedback-panel');
const pendingGuess = $('#pending-guess');
const redFeedbackSlots = $('#red-feedback-slots');
const whiteFeedbackSlots = $('#white-feedback-slots');
const submitFeedbackBtn = $('#submit-feedback-btn');
const waitingFeedback = $('#waiting-feedback');

const sidebarSecret = $('#sidebar-secret');
const secretCodePegs = $('#secret-code-pegs');
const sidebarLive = $('#sidebar-live');
const liveGuessRow = $('#live-guess-row');
const liveStatus = $('#live-status');
const livePalette = $('#live-palette');
const roundHistoryList = $('#round-history-list');

const roundResultTitle = $('#round-result-title');
const roundResultDetail = $('#round-result-detail');
const revealedCode = $('#revealed-code');
const nextRoundBtn = $('#next-round-btn');
const toast = $('#toast');

let state = null;
let mySecretCode = null;
let draftCode = [null, null, null, null];
let draftGuess = [null, null, null, null];
let activeSlot = 0;
let lastPhase = null;
let lastGuessCount = 0;
let redSlots = [false, false, false, false];
let whiteSlots = [false, false, false, false];
let cachedCodemakerIndex = -1;

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 2500);
}

function isCodemaker() {
  return state && state.yourIndex === state.codemakerIndex;
}

function isCodebreaker() {
  return state && state.yourIndex >= 0 && state.yourIndex !== state.codemakerIndex;
}

function isDraftComplete(draft) {
  return draft.every((c) => c !== null);
}

function showSection(section) {
  [lobby, waiting, game].forEach((s) => s.classList.add('hidden'));
  section.classList.remove('hidden');
}

function emitDraftUpdate(hoverColor = null) {
  if (!isCodebreaker() || state?.phase !== 'guessing') return;
  socket.emit('draft-update', {
    pegs: [...draftGuess],
    activeSlot,
    hoverColor,
  });
}

function pegHtml(color) {
  return color ? `<div class="peg ${color}"></div>` : '<div class="picker-slot"></div>';
}

function feedbackSideHtml(feedback, side) {
  if (!feedback) return '';
  const n = side === 'left' ? feedback.red : feedback.white;
  return Array(n).fill(`<div class="peg key-${side === 'left' ? 'red' : 'white'}"></div>`).join('');
}

function guessRowHtml(pegs, feedback = null) {
  return `
    <div class="feedback-side feedback-left">${feedback ? feedbackSideHtml(feedback, 'left') : ''}</div>
    <div class="pegs">${pegs.map((c) => pegHtml(c)).join('')}</div>
    <div class="feedback-side feedback-right">${feedback ? feedbackSideHtml(feedback, 'right') : ''}</div>`;
}

function renderBoard(guesses) {
  guessHistory.innerHTML = guesses
    .map(({ pegs, feedback }) => `<div class="guess-row">${guessRowHtml(pegs, feedback)}</div>`)
    .join('');
}

function renderRoundHistory(history) {
  if (!history?.length) {
    roundHistoryList.innerHTML = '<li class="empty-history">No rounds yet</li>';
    return;
  }
  roundHistoryList.innerHTML = history
    .map((r) => {
      if (r.winner === 'codebreaker') {
        return `<li><strong>R${r.roundNumber}</strong> ${r.codebreakerName} cracked it in <strong>${r.guessCount}</strong> tries</li>`;
      }
      return `<li><strong>R${r.roundNumber}</strong> ${r.codebreakerName} didn't crack it (${r.maxGuesses} tries)</li>`;
    })
    .join('');
}

function renderTopbar(state) {
  const cm = state.players[state.codemakerIndex];
  const cb = state.players[1 - state.codemakerIndex];
  const role =
    state.yourRole === 'codemaker'
      ? `You set the code · ${cb?.name} guesses`
      : `You guess · ${cm?.name} set the code`;

  gameTopbar.innerHTML = `
    <div class="topbar-scores">
      ${state.players.map((p, i) => `<span class="score-pill${i === state.codemakerIndex && state.phase !== 'round-end' ? ' active' : ''}">${p.name}: ${p.score}</span>`).join('')}
    </div>
    <span class="topbar-round">Round ${state.roundNumber}</span>
    <span class="topbar-role">${role}</span>`;
}

function renderSidebarSecret(code) {
  if (!isCodemaker() || !code) {
    sidebarSecret.classList.add('hidden');
    return;
  }
  sidebarSecret.classList.remove('hidden');
  secretCodePegs.innerHTML = code.map((c) => `<div class="peg ${c}"></div>`).join('');
}

function renderLiveDraft(data) {
  if (!data || data.phase !== 'guessing') {
    if (sidebarLive) sidebarLive.classList.add('hidden');
    return;
  }

  if (!isCodemaker()) {
    sidebarLive.classList.add('hidden');
    return;
  }

  sidebarLive.classList.remove('hidden');
  const draft = data.draft || { pegs: [null, null, null, null], activeSlot: 0, hoverColor: null };
  const pegs = draft.pegs;
  const slotIdx = draft.activeSlot ?? 0;
  const colors = state?.colors || ['red', 'blue', 'green', 'yellow', 'orange', 'purple'];

  liveGuessRow.innerHTML = `
    <div class="feedback-side feedback-left"></div>
    <div class="pegs">
      ${pegs
        .map((c, i) => {
          if (c) return `<div class="peg ${c}"></div>`;
          return `<div class="picker-slot${i === slotIdx ? ' active' : ''}"></div>`;
        })
        .join('')}
    </div>
    <div class="feedback-side feedback-right"></div>`;

  livePalette.innerHTML = colors
    .map(
      (c) =>
        `<div class="peg ${c}${draft.hoverColor === c ? ' hovering' : ''}" title="${c}"></div>`
    )
    .join('');

  const filled = pegs.filter(Boolean).length;
  if (draft.hoverColor) {
    liveStatus.textContent = `Hovering: ${draft.hoverColor}`;
  } else if (filled === 0) {
    liveStatus.textContent = 'Waiting for first pick…';
  } else if (filled < 4) {
    liveStatus.textContent = `${filled}/4 placed · slot ${slotIdx + 1}`;
  } else {
    liveStatus.textContent = 'Ready to submit!';
  }
}

function buildPicker(container, draft, onChange, { live = false } = {}) {
  container.innerHTML = '';
  container.className = 'picker-horizontal-inner';

  const slotsWrap = document.createElement('div');
  slotsWrap.className = 'peg-row picker-slots';
  draft.forEach((color, i) => {
    const slot = document.createElement('div');
    slot.className = color ? `peg ${color}` : 'picker-slot';
    slot.addEventListener('click', () => {
      activeSlot = i;
      if (live) emitDraftUpdate(null);
    });
    slotsWrap.appendChild(slot);
  });

  const divider = document.createElement('div');
  divider.className = 'picker-divider';
  divider.textContent = '|';

  const palette = document.createElement('div');
  palette.className = 'color-palette inline-palette';
  (state?.colors || []).forEach((color) => {
    const peg = document.createElement('div');
    peg.className = `peg ${color}`;
    if (live) {
      peg.addEventListener('mouseenter', () => emitDraftUpdate(color));
      peg.addEventListener('mouseleave', () => emitDraftUpdate(null));
    }
    peg.addEventListener('click', () => {
      draft[activeSlot] = color;
      if (activeSlot < 3) activeSlot++;
      buildPicker(container, draft, onChange, { live });
      onChange();
      if (live) emitDraftUpdate(null);
    });
    palette.appendChild(peg);
  });

  container.appendChild(slotsWrap);
  container.appendChild(divider);
  container.appendChild(palette);
}

function buildFeedbackBanks() {
  const render = (el, slots, type) => {
    el.innerHTML = '';
    slots.forEach((on, i) => {
      const hole = document.createElement('div');
      hole.className = `feedback-hole${on ? ` filled key-${type}` : ''}`;
      hole.addEventListener('click', () => {
        if (on) slots[i] = false;
        else if (redSlots.filter(Boolean).length + whiteSlots.filter(Boolean).length < 4) slots[i] = true;
        else showToast('Max 4 feedback pegs');
        buildFeedbackBanks();
      });
      el.appendChild(hole);
    });
  };
  render(redFeedbackSlots, redSlots, 'red');
  render(whiteFeedbackSlots, whiteSlots, 'white');
}

function resetFeedback() {
  redSlots = [false, false, false, false];
  whiteSlots = [false, false, false, false];
  buildFeedbackBanks();
}

function renderGame(state) {
  app.classList.add('wide');
  renderTopbar(state);
  renderRoundHistory(state.roundHistory);

  const secret = isCodemaker() ? state.secretCode || mySecretCode : null;
  if (state.phase === 'setting-code' && isCodemaker() && isDraftComplete(draftCode)) {
    renderSidebarSecret(draftCode);
  } else {
    renderSidebarSecret(secret);
  }

  [phaseSetting, phaseWaitingCode, phaseGuessing, phaseRoundEnd].forEach((p) =>
    p.classList.add('hidden')
  );

  if (state.phase === 'setting-code') {
    roundNumSetting.textContent = state.roundNumber;
    if (isCodemaker()) {
      phaseSetting.classList.remove('hidden');
      if (lastPhase !== 'setting-code') {
        draftCode = [null, null, null, null];
        activeSlot = 0;
        buildPicker(codePicker, draftCode, () => {
          confirmCodeBtn.disabled = !isDraftComplete(draftCode);
          renderSidebarSecret(isDraftComplete(draftCode) ? draftCode : null);
        });
        confirmCodeBtn.disabled = true;
      }
    } else {
      phaseWaitingCode.classList.remove('hidden');
    }
    sidebarLive.classList.add('hidden');
  } else if (state.phase === 'guessing' || state.phase === 'giving-feedback') {
    phaseGuessing.classList.remove('hidden');
    renderBoard(state.guesses);

    feedbackPanel.classList.add('hidden');
    waitingFeedback.classList.add('hidden');
    currentGuessRow.classList.add('hidden');

    if (state.phase === 'giving-feedback') {
      sidebarLive.classList.add('hidden');
      const pending = state.guesses[state.guesses.length - 1];
      if (isCodemaker() && pending?.feedback === null) {
        feedbackPanel.classList.remove('hidden');
        pendingGuess.innerHTML = pending.pegs.map((c) => `<div class="peg ${c}"></div>`).join('');
        if (lastPhase !== 'giving-feedback') resetFeedback();
      } else if (isCodebreaker()) {
        waitingFeedback.classList.remove('hidden');
      }
    } else if (isCodebreaker()) {
      sidebarLive.classList.add('hidden');
      currentGuessRow.classList.remove('hidden');
      const reset = lastPhase !== 'guessing' || lastGuessCount !== state.guesses.length;
      if (reset) {
        draftGuess = [null, null, null, null];
        activeSlot = 0;
        buildPicker(guessPicker, draftGuess, () => {
          submitGuessBtn.disabled = !isDraftComplete(draftGuess);
        }, { live: true });
        submitGuessBtn.disabled = true;
        emitDraftUpdate(null);
      }
    } else if (isCodemaker()) {
      renderLiveDraft({ phase: state.phase, draft: state.partnerDraft });
    }
  } else if (state.phase === 'round-end') {
    sidebarLive.classList.add('hidden');
    phaseRoundEnd.classList.remove('hidden');
    const r = state.roundResult;
    roundResultTitle.textContent =
      r.winner === 'codebreaker'
        ? `${r.codebreakerName} cracked it!`
        : `${r.codemakerName} wins the round`;
    roundResultDetail.textContent =
      r.winner === 'codebreaker'
        ? `${r.guessCount} guesses used.`
        : `Code survived all ${state.maxGuesses} guesses.`;
    revealedCode.innerHTML = r.secretCode.map((c) => `<div class="peg ${c}"></div>`).join('');
  }

  lastPhase = state.phase;
  lastGuessCount = state.guesses?.length ?? 0;
}

createRoomBtn.addEventListener('click', () => {
  lobbyError.classList.add('hidden');
  socket.emit('create-room', { playerName: playerNameInput.value.trim() || 'Player' });
});

joinRoomBtn.addEventListener('click', () => {
  lobbyError.classList.add('hidden');
  const code = roomCodeInput.value.trim().toUpperCase();
  if (!code) {
    lobbyError.textContent = 'Enter a room code.';
    lobbyError.classList.remove('hidden');
    return;
  }
  socket.emit('join-room', { roomId: code, playerName: playerNameInput.value.trim() || 'Player' });
});

copyCodeBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(displayRoomCode.textContent);
    showToast('Copied!');
  } catch {
    showToast('Copy the code manually');
  }
});

confirmCodeBtn.addEventListener('click', () => {
  if (isDraftComplete(draftCode)) {
    mySecretCode = [...draftCode];
    socket.emit('set-code', { code: [...draftCode] });
  }
});

submitGuessBtn.addEventListener('click', () => {
  if (isDraftComplete(draftGuess)) socket.emit('submit-guess', { guess: [...draftGuess] });
});

submitFeedbackBtn.addEventListener('click', () => {
  socket.emit('submit-feedback', {
    red: redSlots.filter(Boolean).length,
    white: whiteSlots.filter(Boolean).length,
  });
});

nextRoundBtn.addEventListener('click', () => socket.emit('next-round'));

socket.on('room-created', ({ roomId }) => {
  displayRoomCode.textContent = roomId;
  showSection(waiting);
});

socket.on('game-state', (newState) => {
  state = newState;
  cachedCodemakerIndex = newState.codemakerIndex;
  if (newState.secretCode) mySecretCode = newState.secretCode;

  if (newState.players.length < 2) {
    waitingPlayers.innerHTML = newState.players.map((p) => `<div class="player-chip">${p.name}</div>`).join('');
    showSection(waiting);
    return;
  }
  showSection(game);
  renderGame(newState);

  if (isCodemaker() && newState.phase === 'guessing') {
    renderLiveDraft({ phase: 'guessing', draft: newState.partnerDraft });
  }
});

socket.on('live-draft', (data) => {
  renderLiveDraft(data);
});

socket.on('error-message', (msg) => {
  if (!game.classList.contains('hidden')) showToast(msg);
  else {
    lobbyError.textContent = msg;
    lobbyError.classList.remove('hidden');
  }
});
