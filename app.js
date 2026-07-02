import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1/+esm";

/*
  GitChess Pro
  Replace these two values with your Supabase Project URL and anon/public key.

  Supabase Dashboard:
  Project Settings -> API
*/
const SUPABASE_URL = "https://qlntibeuqpglwkeipudh.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_vrVP5kz0g6bgPa6R014CRw_kNuwBSyw";

const TABLE_NAME = "chess_matches";
const CHAT_TABLE_NAME = "chess_messages";

const START_FEN = new Chess().fen();

const hasSupabaseConfig =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("YOUR_") &&
  SUPABASE_ANON_KEY.length > 30 &&
  !SUPABASE_ANON_KEY.includes("YOUR_");

const db = hasSupabaseConfig
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const els = {
  setupWarning: document.getElementById("setupWarning"),
  connectionBadge: document.getElementById("connectionBadge"),

  authScreen: document.getElementById("authScreen"),
  playerNameInput: document.getElementById("playerNameInput"),
  saveNameBtn: document.getElementById("saveNameBtn"),
  authMessage: document.getElementById("authMessage"),

  lobbyScreen: document.getElementById("lobbyScreen"),
  playerIdText: document.getElementById("playerIdText"),
  changeNameBtn: document.getElementById("changeNameBtn"),
  createMatchBtn: document.getElementById("createMatchBtn"),
  matchIdInput: document.getElementById("matchIdInput"),
  joinMatchBtn: document.getElementById("joinMatchBtn"),
  createdLinkBox: document.getElementById("createdLinkBox"),
  matchLinkInput: document.getElementById("matchLinkInput"),
  copyLinkBtn: document.getElementById("copyLinkBtn"),
  lobbyMessage: document.getElementById("lobbyMessage"),

  gameScreen: document.getElementById("gameScreen"),
  chessBoard: document.getElementById("chessBoard"),
  gameStatus: document.getElementById("gameStatus"),
  playerColorText: document.getElementById("playerColorText"),
  turnText: document.getElementById("turnText"),
  whitePlayerText: document.getElementById("whitePlayerText"),
  blackPlayerText: document.getElementById("blackPlayerText"),
  activeMatchLinkInput: document.getElementById("activeMatchLinkInput"),
  copyActiveLinkBtn: document.getElementById("copyActiveLinkBtn"),
  fenOutput: document.getElementById("fenOutput"),
  leaveMatchBtn: document.getElementById("leaveMatchBtn"),
  resignBtn: document.getElementById("resignBtn"),
  chatMessages: document.getElementById("chatMessages"),
  chatInput: document.getElementById("chatInput"),
  sendChatBtn: document.getElementById("sendChatBtn"),
  gameMessage: document.getElementById("gameMessage"),
};

let playerId = getOrCreatePlayerId();
let playerName = localStorage.getItem("gcp_player_name") || "";
let currentMatch = null;
let playerColor = null;
let selectedSquare = null;
let realtimeChannel = null;
let chatMessages = [];

const filesWhite = ["a", "b", "c", "d", "e", "f", "g", "h"];
const filesBlack = ["h", "g", "f", "e", "d", "c", "b", "a"];

const pieceSymbols = {
  wp: "♙",
  wn: "♘",
  wb: "♗",
  wr: "♖",
  wq: "♕",
  wk: "♔",
  bp: "♟",
  bn: "♞",
  bb: "♝",
  br: "♜",
  bq: "♛",
  bk: "♚",
};

init();

function init() {
  bindEvents();

  if (!hasSupabaseConfig) {
    els.setupWarning.classList.remove("hidden");
    setConnection("offline", "Config Needed");
  } else {
    setConnection("online", "Ready");
  }

  els.playerNameInput.value = playerName;

  const matchFromUrl = getMatchIdFromUrl();

  if (playerName) {
    showLobby();
    if (matchFromUrl) {
      loadMatch(matchFromUrl);
    }
  } else {
    showScreen("auth");
    if (matchFromUrl) {
      setMessage(
        els.authMessage,
        "Enter a name first, then you will join the match link.",
        "success"
      );
    }
  }
}

function bindEvents() {
  els.saveNameBtn.addEventListener("click", savePlayerName);

  els.playerNameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") savePlayerName();
  });

  els.changeNameBtn.addEventListener("click", () => {
    showScreen("auth");
    els.playerNameInput.focus();
  });

  els.createMatchBtn.addEventListener("click", createMatch);

  els.joinMatchBtn.addEventListener("click", () => {
    const matchId = els.matchIdInput.value.trim();
    if (!matchId) {
      setMessage(els.lobbyMessage, "Please paste a match ID first.", "error");
      return;
    }

    loadMatch(matchId);
  });

  els.copyLinkBtn.addEventListener("click", () => {
    copyText(els.matchLinkInput.value, els.lobbyMessage);
  });

  els.copyActiveLinkBtn.addEventListener("click", () => {
    copyText(els.activeMatchLinkInput.value, els.gameMessage);
  });

  els.leaveMatchBtn.addEventListener("click", () => {
    selectedSquare = null;
    showLobby();
  });

  els.resignBtn.addEventListener("click", resignMatch);

    els.sendChatBtn.addEventListener("click", sendChatMessage);

    els.chatInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        sendChatMessage();
    }
    });

  window.addEventListener("beforeunload", () => {
    if (db && realtimeChannel) {
      db.removeChannel(realtimeChannel);
    }
  });
}

function savePlayerName() {
  const name = els.playerNameInput.value.trim();

  if (name.length < 2) {
    setMessage(els.authMessage, "Please enter at least 2 characters.", "error");
    return;
  }

  playerName = name;
  localStorage.setItem("gcp_player_name", playerName);

  showLobby();

  const matchFromUrl = getMatchIdFromUrl();
  if (matchFromUrl) {
    loadMatch(matchFromUrl);
  }
}

function showScreen(screen) {
  els.authScreen.classList.add("hidden");
  els.lobbyScreen.classList.add("hidden");
  els.gameScreen.classList.add("hidden");

  if (screen === "auth") els.authScreen.classList.remove("hidden");
  if (screen === "lobby") els.lobbyScreen.classList.remove("hidden");
  if (screen === "game") els.gameScreen.classList.remove("hidden");
}

function showLobby() {
  showScreen("lobby");
  els.playerIdText.textContent = `${playerName} (${shortId(playerId)})`;
}

async function createMatch() {
  if (!requireConfig()) return;

  setBusy(els.createMatchBtn, true, "Creating...");
  setMessage(els.lobbyMessage, "Creating your match...", "");

  try {
    const { data, error } = await db
      .from(TABLE_NAME)
      .insert({
        board_fen: START_FEN,
        white_player: playerId,
        black_player: null,
        current_turn: "white",
      })
      .select()
      .single();

    if (error) throw error;

    currentMatch = data;
    playerColor = "white";
    selectedSquare = null;

    const link = buildMatchLink(data.id);
    els.matchLinkInput.value = link;
    els.createdLinkBox.classList.remove("hidden");

    updateUrlMatchId(data.id);
    await subscribeToMatch(data.id);

    showGame();
    setMessage(
      els.lobbyMessage,
      "Match created. Send the link to your friend.",
      "success"
    );
  } catch (error) {
    setMessage(els.lobbyMessage, readableError(error), "error");
  } finally {
    setBusy(els.createMatchBtn, false, "Create Match");
  }
}

async function loadMatch(matchId) {
  if (!requireConfig()) return;

  setMessage(els.lobbyMessage, "Loading match...", "");
  setConnection("connecting", "Connecting");

  try {
    const { data, error } = await db
      .from(TABLE_NAME)
      .select("*")
      .eq("id", matchId)
      .single();

    if (error) throw error;
    if (!data) throw new Error("Match not found.");

    currentMatch = data;

    if (currentMatch.white_player === playerId) {
      playerColor = "white";
    } else if (currentMatch.black_player === playerId) {
      playerColor = "black";
    } else if (!currentMatch.black_player) {
      await joinAsBlack(matchId);
    } else {
      playerColor = "spectator";
    }

    selectedSquare = null;
    updateUrlMatchId(matchId);
    await subscribeToMatch(matchId);
    showGame();

    if (playerColor === "spectator") {
      setMessage(
        els.gameMessage,
        "This match already has two players. You are spectating.",
        "success"
      );
    }
  } catch (error) {
    setConnection("online", "Ready");
    setMessage(els.lobbyMessage, readableError(error), "error");
  }
}

async function joinAsBlack(matchId) {
  const { data, error } = await db
    .from(TABLE_NAME)
    .update({
      black_player: playerId,
    })
    .eq("id", matchId)
    .is("black_player", null)
    .select()
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    const { data: latest, error: latestError } = await db
      .from(TABLE_NAME)
      .select("*")
      .eq("id", matchId)
      .single();

    if (latestError) throw latestError;

    currentMatch = latest;

    if (latest.black_player === playerId) {
      playerColor = "black";
    } else {
      playerColor = "spectator";
    }

    return;
  }

  currentMatch = data;
  playerColor = "black";
}

async function subscribeToMatch(matchId) {
  if (!db) return;

  if (realtimeChannel) {
    await db.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }

  await loadChatMessages(matchId);

  setConnection("connecting", "Connecting");

  realtimeChannel = db
    .channel(`git-chess-pro-${matchId}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: TABLE_NAME,
        filter: `id=eq.${matchId}`,
      },
      (payload) => {
        currentMatch = payload.new;
        selectedSquare = null;
        renderEverything();
      }
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: CHAT_TABLE_NAME,
        filter: `match_id=eq.${matchId}`,
      },
      (payload) => {
        addChatMessage(payload.new);
      }
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setConnection("online", "Live Sync");
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setConnection("offline", "Sync Error");
      } else {
        setConnection("connecting", status);
      }
    });
}

function showGame() {
  showScreen("game");
  els.activeMatchLinkInput.value = buildMatchLink(currentMatch.id);
  renderEverything();
}

function renderEverything() {
  renderBoard();
  renderStatus();
}

function renderBoard() {
  if (!currentMatch) return;

  const game = new Chess(currentMatch.board_fen);
  const orientation = playerColor === "black" ? "black" : "white";
  const ranks = orientation === "black"
    ? [1, 2, 3, 4, 5, 6, 7, 8]
    : [8, 7, 6, 5, 4, 3, 2, 1];

  const files = orientation === "black" ? filesBlack : filesWhite;

  const legalTargets = getLegalTargets(game, selectedSquare);

  els.chessBoard.innerHTML = "";

  for (const rank of ranks) {
    for (const file of files) {
      const squareName = `${file}${rank}`;
      const fileIndex = filesWhite.indexOf(file);
      const isDark = (fileIndex + rank) % 2 === 1;

      const squareEl = document.createElement("div");
      squareEl.className = `square ${isDark ? "dark" : "light"}`;
      squareEl.dataset.square = squareName;

      if (squareName === selectedSquare) {
        squareEl.classList.add("selected");
      }

      if (legalTargets.includes(squareName)) {
        const targetPiece = game.get(squareName);
        squareEl.classList.add(targetPiece ? "capture" : "legal");
      }

      squareEl.addEventListener("dragover", (event) => {
        event.preventDefault();
      });

      squareEl.addEventListener("drop", (event) => {
        event.preventDefault();
        const from = event.dataTransfer.getData("text/plain");
        const to = squareEl.dataset.square;
        selectedSquare = null;
        makeMove(from, to);
      });

      squareEl.addEventListener("click", () => {
        handleSquareClick(squareName);
      });

      const piece = game.get(squareName);

      if (piece) {
        const pieceEl = document.createElement("div");
        pieceEl.className = `piece ${piece.color === "w" ? "white" : "black"}`;
        pieceEl.textContent = pieceSymbols[`${piece.color}${piece.type}`];
        pieceEl.draggable = canMovePiece(game, piece);

        pieceEl.addEventListener("dragstart", (event) => {
          if (!canMovePiece(game, piece)) {
            event.preventDefault();
            return;
          }

          selectedSquare = squareName;
          event.dataTransfer.setData("text/plain", squareName);
          event.dataTransfer.effectAllowed = "move";
          setTimeout(renderBoard, 0);
        });

        squareEl.appendChild(pieceEl);
      }

      if (shouldShowCoordinate(squareName, orientation)) {
        const coordEl = document.createElement("span");
        coordEl.className = "coord";
        coordEl.textContent = squareName;
        squareEl.appendChild(coordEl);
      }

      els.chessBoard.appendChild(squareEl);
    }
  }
}

function handleSquareClick(squareName) {
  if (!currentMatch) return;

  const game = new Chess(currentMatch.board_fen);

  if (!canPlayerMove(game)) {
    return;
  }

  const piece = game.get(squareName);

  if (selectedSquare) {
    if (selectedSquare === squareName) {
      selectedSquare = null;
      renderBoard();
      return;
    }

    const legalTargets = getLegalTargets(game, selectedSquare);

    if (legalTargets.includes(squareName)) {
      const from = selectedSquare;
      selectedSquare = null;
      makeMove(from, squareName);
      return;
    }
  }

  if (piece && canMovePiece(game, piece)) {
    selectedSquare = squareName;
  } else {
    selectedSquare = null;
  }

  renderBoard();
}

async function makeMove(from, to) {
  if (!currentMatch) return;

  const game = new Chess(currentMatch.board_fen);

  if (!canPlayerMove(game)) {
    setMessage(els.gameMessage, "It is not your turn yet.", "error");
    renderEverything();
    return;
  }

  const piece = game.get(from);

  if (!piece || piece.color !== colorToChessCode(playerColor)) {
    setMessage(els.gameMessage, "You can only move your own pieces.", "error");
    renderEverything();
    return;
  }

  let move;

  try {
    move = game.move({
      from,
      to,
      promotion: "q",
    });
  } catch {
    move = null;
  }

  if (!move) {
    setMessage(els.gameMessage, "Illegal move.", "error");
    renderEverything();
    return;
  }

  const nextTurn = chessCodeToColor(game.turn());

  setMessage(els.gameMessage, "Saving move...", "");

  try {
    const { data, error } = await db
      .from(TABLE_NAME)
      .update({
        board_fen: game.fen(),
        current_turn: nextTurn,
      })
      .eq("id", currentMatch.id)
      .eq("board_fen", currentMatch.board_fen)
      .select()
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      await reloadCurrentMatch();
      setMessage(
        els.gameMessage,
        "The board changed before your move saved. Try again.",
        "error"
      );
      return;
    }

    currentMatch = data;
    selectedSquare = null;
    setMessage(els.gameMessage, "Move saved.", "success");
    renderEverything();
  } catch (error) {
    setMessage(els.gameMessage, readableError(error), "error");
    renderEverything();
  }
}

async function reloadCurrentMatch() {
  if (!currentMatch) return;

  const { data, error } = await db
    .from(TABLE_NAME)
    .select("*")
    .eq("id", currentMatch.id)
    .single();

  if (error) throw error;

  currentMatch = data;
  renderEverything();
}

function renderStatus() {
  if (!currentMatch) return;

  const game = new Chess(currentMatch.board_fen);
  const turnColor = chessCodeToColor(game.turn());
  const hasOpponent = Boolean(currentMatch.black_player);

  els.playerColorText.textContent = capitalize(playerColor || "unknown");
  els.turnText.textContent = capitalize(turnColor);
  els.whitePlayerText.textContent = formatPlayer(currentMatch.white_player);
  els.blackPlayerText.textContent = currentMatch.black_player
    ? formatPlayer(currentMatch.black_player)
    : "Waiting...";
  els.fenOutput.value = currentMatch.board_fen;

  els.gameStatus.className = "game-status";

  const canResign =
    hasOpponent &&
    currentMatch.status !== "finished" &&
    (playerColor === "white" || playerColor === "black");

  els.resignBtn.disabled = !canResign;

  if (!hasOpponent) {
    els.gameStatus.textContent = "Waiting for Black player...";
    els.gameStatus.classList.add("waiting");
    return;
  }

  if (currentMatch.status === "finished") {
    const winnerText = currentMatch.winner
      ? capitalize(currentMatch.winner)
      : "No one";

    if (currentMatch.ended_reason === "resign") {
      els.gameStatus.textContent = `${capitalize(
        currentMatch.resigned_by
      )} resigned. ${winnerText} wins!`;
    } else {
      els.gameStatus.textContent = `${winnerText} wins!`;
    }

    els.gameStatus.classList.add("game-over");
    return;
  }

  if (game.isCheckmate()) {
    const winner = turnColor === "white" ? "Black" : "White";
    els.gameStatus.textContent = `Checkmate. ${winner} wins!`;
    els.gameStatus.classList.add("game-over");
    return;
  }

  if (game.isStalemate()) {
    els.gameStatus.textContent = "Stalemate. Draw!";
    els.gameStatus.classList.add("game-over");
    return;
  }

  if (game.isDraw()) {
    els.gameStatus.textContent = "Draw!";
    els.gameStatus.classList.add("game-over");
    return;
  }

  if (playerColor === "spectator") {
    els.gameStatus.textContent = `${capitalize(turnColor)} to move. Spectating.`;
    return;
  }

  if (turnColor === playerColor) {
    els.gameStatus.textContent = game.isCheck()
      ? "Your Turn — You are in check!"
      : "Your Turn";
    els.gameStatus.classList.add("your-turn");
  } else {
    els.gameStatus.textContent = "Opponent's Turn";
  }
}

function canPlayerMove(game) {
  if (!currentMatch) return false;
  if (currentMatch.status === "finished") return false;
  if (!currentMatch.black_player) return false;
  if (playerColor !== "white" && playerColor !== "black") return false;
  if (game.isGameOver()) return false;

  return chessCodeToColor(game.turn()) === playerColor;
}

function canMovePiece(game, piece) {
  if (!canPlayerMove(game)) return false;
  return piece.color === colorToChessCode(playerColor);
}

function getLegalTargets(game, square) {
  if (!square) return [];

  try {
    return game
      .moves({
        square,
        verbose: true,
      })
      .map((move) => move.to);
  } catch {
    return [];
  }
}

function shouldShowCoordinate(squareName, orientation) {
  if (orientation === "white") {
    return squareName.endsWith("1") || squareName.startsWith("a");
  }

  return squareName.endsWith("8") || squareName.startsWith("h");
}

async function resignMatch() {
  if (!currentMatch) return;

  if (playerColor !== "white" && playerColor !== "black") {
    setMessage(els.gameMessage, "Spectators cannot resign.", "error");
    return;
  }

  if (!currentMatch.black_player) {
    setMessage(els.gameMessage, "You cannot resign before an opponent joins.", "error");
    return;
  }

  if (currentMatch.status === "finished") {
    setMessage(els.gameMessage, "This match is already finished.", "error");
    return;
  }

  const confirmResign = confirm("Are you sure you want to resign?");

  if (!confirmResign) return;

  const winner = playerColor === "white" ? "black" : "white";

  setMessage(els.gameMessage, "Resigning match...", "");

  try {
    const { data, error } = await db
      .from(TABLE_NAME)
      .update({
        status: "finished",
        winner,
        resigned_by: playerColor,
        ended_reason: "resign",
        ended_at: new Date().toISOString(),
      })
      .eq("id", currentMatch.id)
      .neq("status", "finished")
      .select()
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      await reloadCurrentMatch();
      setMessage(els.gameMessage, "Match already finished.", "error");
      return;
    }

    currentMatch = data;
    selectedSquare = null;
    setMessage(els.gameMessage, "You resigned.", "success");
    renderEverything();
  } catch (error) {
    setMessage(els.gameMessage, readableError(error), "error");
  }
}

async function loadChatMessages(matchId) {
  chatMessages = [];

  if (!els.chatMessages) return;

  els.chatMessages.innerHTML = `<p class="chat-empty">Loading chat...</p>`;

  try {
    const { data, error } = await db
      .from(CHAT_TABLE_NAME)
      .select("*")
      .eq("match_id", matchId)
      .order("created_at", { ascending: true })
      .limit(80);

    if (error) throw error;

    chatMessages = data || [];
    renderChatMessages();
  } catch (error) {
    els.chatMessages.innerHTML = `<p class="chat-empty">Chat failed to load.</p>`;
    console.error(error);
  }
}

async function sendChatMessage() {
  if (!currentMatch) return;

  if (playerColor !== "white" && playerColor !== "black") {
    setMessage(els.gameMessage, "Spectators cannot send chat messages.", "error");
    return;
  }

  const message = els.chatInput.value.trim();

  if (!message) return;

  if (message.length > 300) {
    setMessage(els.gameMessage, "Message is too long.", "error");
    return;
  }

  els.sendChatBtn.disabled = true;

  try {
    const { data, error } = await db
      .from(CHAT_TABLE_NAME)
      .insert({
        match_id: currentMatch.id,
        player_id: playerId,
        player_name: playerName || "Player",
        message,
      })
      .select()
      .single();

    if (error) throw error;

    els.chatInput.value = "";
    addChatMessage(data);
  } catch (error) {
    setMessage(els.gameMessage, readableError(error), "error");
  } finally {
    els.sendChatBtn.disabled = false;
    els.chatInput.focus();
  }
}

function addChatMessage(message) {
  if (!message) return;

  const alreadyExists = chatMessages.some((item) => item.id === message.id);

  if (!alreadyExists) {
    chatMessages.push(message);
  }

  if (chatMessages.length > 80) {
    chatMessages = chatMessages.slice(chatMessages.length - 80);
  }

  renderChatMessages();
}

function renderChatMessages() {
  if (!els.chatMessages) return;

  if (chatMessages.length === 0) {
    els.chatMessages.innerHTML = `<p class="chat-empty">No messages yet.</p>`;
    return;
  }

  els.chatMessages.innerHTML = "";

  for (const chat of chatMessages) {
    const item = document.createElement("div");
    item.className =
      chat.player_id === playerId
        ? "chat-message mine"
        : "chat-message other";

    const name = document.createElement("span");
    name.className = "chat-name";
    name.textContent =
      chat.player_id === playerId ? "You" : chat.player_name || "Player";

    const text = document.createElement("span");
    text.className = "chat-text";
    text.textContent = chat.message;

    const time = document.createElement("span");
    time.className = "chat-time";
    time.textContent = formatChatTime(chat.created_at);

    item.appendChild(name);
    item.appendChild(text);
    item.appendChild(time);

    els.chatMessages.appendChild(item);
  }

  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
}

function formatChatTime(value) {
  if (!value) return "";

  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getOrCreatePlayerId() {
  const existingId = localStorage.getItem("gcp_player_id");

  if (existingId) return existingId;

  const newId = createSafeUUID();
  localStorage.setItem("gcp_player_id", newId);
  return newId;
}

function createSafeUUID() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }

  if (window.crypto && typeof window.crypto.getRandomValues === "function") {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (char) {
      const random = window.crypto.getRandomValues(new Uint8Array(1))[0] & 15;
      const value = char === "x" ? random : (random & 3) | 8;
      return value.toString(16);
    });
  }

  return "player-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function getMatchIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("match");
}

function updateUrlMatchId(matchId) {
  const url = new URL(window.location.href);
  url.searchParams.set("match", matchId);
  window.history.replaceState({}, "", url.toString());
}

function buildMatchLink(matchId) {
  const url = new URL(window.location.href);
  url.searchParams.set("match", matchId);
  return url.toString();
}

async function copyText(text, messageElement) {
  try {
    await navigator.clipboard.writeText(text);
    setMessage(messageElement, "Copied to clipboard.", "success");
  } catch {
    setMessage(messageElement, "Copy failed. Please copy manually.", "error");
  }
}

function requireConfig() {
  if (!hasSupabaseConfig) {
    setMessage(
      els.lobbyMessage,
      "Supabase is not configured. Add your URL and anon key in app.js.",
      "error"
    );
    setMessage(
      els.authMessage,
      "Supabase is not configured. Add your URL and anon key in app.js.",
      "error"
    );
    return false;
  }

  return true;
}

function setBusy(button, isBusy, busyText) {
  button.disabled = isBusy;
  if (isBusy) {
    button.dataset.originalText = button.textContent;
    button.textContent = busyText;
  } else {
    button.textContent = button.dataset.originalText || busyText;
  }
}

function setConnection(type, text) {
  els.connectionBadge.className = `connection-badge ${type}`;
  els.connectionBadge.textContent = text;
}

function setMessage(element, text, type) {
  element.textContent = text || "";
  element.className = `message ${type || ""}`;
}

function readableError(error) {
  console.error(error);

  if (!error) return "Something went wrong.";
  if (error.message) return error.message;
  if (typeof error === "string") return error;

  return "Something went wrong. Check the browser console.";
}

function formatPlayer(id) {
  if (!id) return "-";

  if (id === playerId) {
    return `${playerName} (${shortId(id)})`;
  }

  return `Player ${shortId(id)}`;
}

function shortId(id) {
  return String(id).slice(0, 8);
}

function chessCodeToColor(code) {
  return code === "w" ? "white" : "black";
}

function colorToChessCode(color) {
  return color === "white" ? "w" : "b";
}

function capitalize(value) {
  if (!value) return "";
  return value.charAt(0).toUpperCase() + value.slice(1);
}