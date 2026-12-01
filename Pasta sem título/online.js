const ui = {
  form: document.querySelector("#account-form"),
  username: document.querySelector("#account-username"),
  password: document.querySelector("#account-password"),
  session: document.querySelector("#account-session"),
  name: document.querySelector("#account-name"),
  logout: document.querySelector("#account-logout"),
  roomControls: document.querySelector("#room-controls"),
  createRoom: document.querySelector("#create-room-button"),
  matchmakingRegion: document.querySelector("#matchmaking-region"),
  matchmakingButton: document.querySelector("#matchmaking-button"),
  roomCodeInput: document.querySelector("#room-code-input"),
  joinRoom: document.querySelector("#join-room-button"),
  roomCard: document.querySelector("#room-card"),
  roomCode: document.querySelector("#room-code"),
  copyCode: document.querySelector("#copy-room-code"),
  playerList: document.querySelector("#room-player-list"),
  roomCapacity: document.querySelector("#room-capacity"),
  startGame: document.querySelector("#start-online-button"),
  leaveRoom: document.querySelector("#leave-room-button"),
  status: document.querySelector("#online-status"),
};

const state = {
  user: null,
  room: null,
  playerId: null,
  socket: null,
  socketPromise: null,
};

function setStatus(message, isError = false) {
  ui.status.textContent = message;
  ui.status.classList.toggle("error", isError);
}

async function request(path, body) {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("O servidor multiplayer não está disponível. Inicie com npm start.");
  }
  if (!response.ok) throw new Error(result.error ?? "Não foi possível concluir a solicitação.");
  return result;
}

function renderRoom() {
  const hasRoom = Boolean(state.room);
  ui.roomCard.hidden = !hasRoom;
  ui.roomCode.textContent = state.room?.code ?? "";
  const isSearching = state.room?.matchmaking && state.room.status === "lobby";
  ui.matchmakingRegion.disabled = isSearching;
  ui.matchmakingButton.disabled = isSearching;
  ui.matchmakingButton.textContent = isSearching ? "BUSCA EM ANDAMENTO" : "JOGAR COM ALEATÓRIOS";
  ui.leaveRoom.textContent = isSearching ? "CANCELAR BUSCA" : "SAIR DA SALA";
  ui.playerList.replaceChildren();
  if (!state.room) {
    ui.startGame.hidden = true;
    ui.roomCapacity.textContent = "";
    return;
  }
  ui.roomCapacity.textContent = `${state.room.players.length} / 35 OPERADORES`;
  for (const player of state.room.players) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const role = document.createElement("small");
    name.textContent = player.username;
    role.textContent = player.id === state.room.ownerId ? "LÍDER" : "OPERADOR";
    item.append(name, role);
    ui.playerList.append(item);
  }
  const isOwner = state.room.ownerId === state.playerId;
  ui.startGame.hidden = !isOwner || Boolean(state.room.matchmaking);
  ui.startGame.disabled = state.room.status !== "lobby";
  ui.startGame.textContent = state.room.status === "lobby" ? "INICIAR PARTIDA" : "PARTIDA EM ANDAMENTO";
}

function setAuthenticated(user) {
  state.user = user;
  ui.form.hidden = Boolean(user);
  ui.session.hidden = !user;
  ui.roomControls.hidden = !user;
  ui.name.textContent = user?.username ?? "";
  if (!user) {
    state.room = null;
    state.playerId = null;
  }
  renderRoom();
}

function dispatchOnline(type, detail) {
  window.dispatchEvent(new CustomEvent(`online:${type}`, { detail }));
}

function updateAccountProfile(user) {
  state.user = user;
  dispatchOnline("profile", user);
}
async function loadAccountAimSettings(user) {
  if (!user?.id) {
    dispatchOnline("aim-settings", null);
    return;
  }
  try {
    const result = await request("/api/settings");
    dispatchOnline("aim-settings", { userId: user.id, aimSettings: result.aimSettings });
  } catch (error) {
    setStatus(error.message, true);
  }
}

function handleSocketMessage(event) {
  let message;
  try {
    message = JSON.parse(event.data);
  } catch {
    setStatus("O servidor enviou uma resposta inválida.", true);
    return;
  }
  if (message.type === "connected") {
    state.user = message.user;
    ui.name.textContent = message.user.username;
    updateAccountProfile(message.user);
  } else if (message.type === "room-joined") {
    state.room = message.room;
    state.playerId = message.playerId;
    renderRoom();
    setStatus(message.room.matchmaking
      ? `Buscando jogadores em ${message.room.region}. Aguarde o início automático da partida.`
      : `Sala ${message.room.code} pronta. Convide seus amigos com esse código.`);
  } else if (message.type === "room-state") {
    state.room = message.room;
    renderRoom();
  } else if (message.type === "matchmaking:searching") {
    setStatus(`Buscando jogadores em ${message.region} · ${message.players}/${message.capacity}.`);
  } else if (message.type === "matchmaking:waiting") {
    setStatus(`Ainda procurando jogadores em ${message.region}. ${message.players} na fila.`);
  } else if (message.type === "room-left") {
    state.room = null;
    state.playerId = null;
    renderRoom();
    setStatus("Você saiu da sala.");
  } else if (message.type === "player-state") {
    dispatchOnline("player-state", message.player);
  } else if (message.type === "player-left") {
    dispatchOnline("player-left", message);
  } else if (message.type === "game-start") {
    dispatchOnline("game-start", {
      ...message,
      playerId: state.playerId,
      spawn: message.spawns?.[state.playerId] ?? { x: 0, z: 12 },
    });
    setStatus(`Partida iniciada · ${state.room?.code ?? ""}`);
  } else if (message.type === "player-hit") {
    dispatchOnline("player-hit", message);
  } else if (message.type === "rank-update") {
    if (state.user) {
      updateAccountProfile({ ...state.user, rankPoints: message.rankPoints });
      setStatus(`Patente atualizada: ${message.rankPoints} pontos. Só partidas online dão pontos.`);
    }
  } else if (message.type === "game-finished") {
    dispatchOnline("game-finished", message);
  } else if (message.type === "error") {
    setStatus(message.message, true);
  }
}

async function connectSocket() {
  if (state.socket?.readyState === WebSocket.OPEN) return state.socket;
  if (state.socketPromise) return state.socketPromise;
  state.socketPromise = new Promise((resolve, reject) => {
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${location.host}/ws`);
    const timeout = window.setTimeout(() => {
      socket.close();
      reject(new Error("Tempo esgotado ao conectar com a sala online."));
    }, 8000);
    socket.addEventListener("open", () => {
      clearTimeout(timeout);
      state.socket = socket;
      resolve(socket);
    }, { once: true });
    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Não foi possível conectar. Confirme se o servidor está ativo."));
    }, { once: true });
    socket.addEventListener("message", handleSocketMessage);
    socket.addEventListener("close", (event) => {
      if (state.socket === socket) {
        state.socket = null;
        state.room = null;
        state.playerId = null;
        renderRoom();
        if (![1000, 4001, 4003].includes(event.code)) setStatus("Conexão com a sala encerrada.", true);
      }
    });
  }).finally(() => {
    state.socketPromise = null;
  });
  return state.socketPromise;
}

async function sendSocket(payload) {
  const socket = await connectSocket();
  if (socket.readyState !== WebSocket.OPEN) throw new Error("A conexão com o servidor foi encerrada.");
  socket.send(JSON.stringify(payload));
}

ui.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const action = event.submitter?.value;
  if (!["login", "register"].includes(action)) return;
  const username = ui.username.value.trim();
  const password = ui.password.value;
  try {
    setStatus(action === "register" ? "Criando conta protegida…" : "Entrando…");
    const result = await request(`/api/${action}`, { username, password });
    setAuthenticated(result.user);
    updateAccountProfile(result.user);
    await loadAccountAimSettings(result.user);
    ui.password.value = "";
    setStatus(`Conectado como ${result.user.username}.`);
  } catch (error) {
    setStatus(error.message, true);
  }
});

ui.logout.addEventListener("click", async () => {
  try {
    if (state.socket?.readyState === WebSocket.OPEN) {
      state.socket.send(JSON.stringify({ type: "room:leave" }));
      state.socket.close(1000, "Signed out");
    }
    await request("/api/logout", {});
    setAuthenticated(null);
    updateAccountProfile(null);
    dispatchOnline("aim-settings", null);
    setStatus("Você saiu da conta.");
  } catch (error) {
    setStatus(error.message, true);
  }
});

ui.createRoom.addEventListener("click", async () => {
  try {
    setStatus("Criando sala privada…");
    await sendSocket({ type: "room:create" });
  } catch (error) {
    setStatus(error.message, true);
  }
});

ui.matchmakingButton.addEventListener("click", async () => {
  const region = ui.matchmakingRegion.value;
  try {
    setStatus(`Procurando jogadores em ${ui.matchmakingRegion.selectedOptions[0].textContent}…`);
    await sendSocket({ type: "matchmaking:join", region });
  } catch (error) {
    setStatus(error.message, true);
  }
});

ui.joinRoom.addEventListener("click", async () => {
  const code = ui.roomCodeInput.value.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
    setStatus("Digite um código de sala válido com 6 caracteres.", true);
    return;
  }
  try {
    setStatus("Entrando na sala…");
    await sendSocket({ type: "room:join", code });
  } catch (error) {
    setStatus(error.message, true);
  }
});

ui.startGame.addEventListener("click", async () => {
  if (!state.room || state.room.ownerId !== state.playerId) return;
  const selectedMap = document.documentElement.dataset.mapId ?? "city";
  try {
    await sendSocket({ type: "game:start", mode: "squad", map: selectedMap });
  } catch (error) {
    setStatus(error.message, true);
  }
});

ui.leaveRoom.addEventListener("click", async () => {
  try {
    await sendSocket({ type: "room:leave" });
  } catch (error) {
    setStatus(error.message, true);
  }
});

ui.copyCode.addEventListener("click", async () => {
  if (!state.room) return;
  try {
    await navigator.clipboard.writeText(state.room.code);
    setStatus("Código da sala copiado.");
  } catch {
    setStatus(`Compartilhe o código ${state.room.code} com seus amigos.`);
  }
});

window.addEventListener("game:online-pose", (event) => {
  if (state.socket?.readyState !== WebSocket.OPEN || state.room?.status !== "playing") return;
  const pose = event.detail;
  state.socket.send(JSON.stringify({ type: "player:pose", pose }));
});

window.addEventListener("game:online-shot", (event) => {
  if (state.socket?.readyState !== WebSocket.OPEN || state.room?.status !== "playing") return;
  state.socket.send(JSON.stringify({ type: "player:shoot", ...event.detail }));
});

window.addEventListener("game:online-ended", () => {
  if (state.socket?.readyState === WebSocket.OPEN) {
    state.socket.send(JSON.stringify({ type: "room:leave" }));
  }
  state.room = null;
  state.playerId = null;
  renderRoom();
});

try {
  const result = await request("/api/me");
  setAuthenticated(result.user);
  updateAccountProfile(result.user);
  await loadAccountAimSettings(result.user);
  setStatus(`Conectado como ${result.user.username}.`);
} catch (error) {
  if (error.message === "Faça login para continuar.") {
    setStatus("Entre ou crie uma conta para jogar online.");
  } else {
    setStatus("Servidor não iniciado. Rode npm start para criar contas e salas online.", true);
  }
}
