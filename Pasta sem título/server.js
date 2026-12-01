import { createServer } from "node:http";
import { randomBytes, randomInt, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { readFile, mkdir, rename, writeFile, chmod } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";

const scrypt = promisify(scryptCallback);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ACCOUNT_FORMAT = "operation-neon-account-store";
const ACCOUNT_VERSION = 1;
const DEFAULT_AIM_SETTINGS = Object.freeze({ cameraSensitivity: 65, aimAssist: 75, headPull: 35, aimLock: 80, aimSmoothing: 70 });
const AIM_SETTING_KEYS = Object.keys(DEFAULT_AIM_SETTINGS);
function sanitizeAimSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULT_AIM_SETTINGS };
  return Object.fromEntries(AIM_SETTING_KEYS.map((key) => [key,
    Number.isFinite(value[key]) ? Math.round(Math.max(0, Math.min(100, value[key]))) : DEFAULT_AIM_SETTINGS[key],
  ]));
}
const SESSION_COOKIE = "on_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const MAX_PLAYERS_PER_ROOM = 35;
export const SERVER_TICK_RATE = 30;
export function roomHasCapacity(playerCount) {
  return playerCount < MAX_PLAYERS_PER_ROOM;
}
const MATCHMAKING_REGIONS = new Set(["brazil", "south-america", "north-america", "europe", "asia-pacific"]);
const MAP_COORDINATE_LIMIT = 218.7;
const SERVER_MOVE_SPEED = 6;
const SERVER_JUMP_VELOCITY = 8.2;
const SERVER_GRAVITY = 20;
const AIRDROP_DESCENT_SPEED = 7.5;
const MAX_WEBSOCKET_MESSAGE_BYTES = 2048;
const MAX_WEBSOCKET_MESSAGES_PER_SECOND = 120;
const MAX_INPUTS_PER_SECOND = 40;
const SIMULATION_STEP_SECONDS = 1 / SERVER_TICK_RATE;
const DEFAULT_MATCHMAKING_WINDOW_MS = 12_000;
const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const OUTFITS = new Set(["urban", "desert", "forest", "ember", "arctic"]);
const PASSWORD_HASH_BYTES = 64;
const PASSWORD_SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const MAP_IDS = new Set(["city", "desert", "forest", "harbor", "arctic"]);
const GAME_MODES = new Set(["squad", "battle-royale"]);
const WEAPON_STATS = {
  mx15: { damage: 34, headshot: 82, range: 32, interval: 125 },
  xr16: { damage: 38, headshot: 100, range: 85, interval: 115 },
  viper: { damage: 24, headshot: 52, range: 62, interval: 88 },
  breaker: { damage: 84, headshot: 126, range: 30, interval: 720 },
  sentinel: { damage: 72, headshot: 150, range: 110, interval: 460 },
  mammoth: { damage: 28, headshot: 64, range: 72, interval: 125 },
  v12: { damage: 112, headshot: 168, range: 28, interval: 620 },
  kai9: { damage: 27, headshot: 62, range: 46, interval: 78 },
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidAccountStore(value) {
  return isRecord(value)
    && value.format === ACCOUNT_FORMAT
    && value.version === ACCOUNT_VERSION
    && Array.isArray(value.accounts)
    && value.accounts.every((account) => isRecord(account)
      && typeof account.id === "string"
      && typeof account.username === "string"
      && typeof account.usernameKey === "string"
      && typeof account.salt === "string"
      && /^[a-f0-9]{32}$/.test(account.salt)
      && typeof account.passwordHash === "string"
      && /^[a-f0-9]{128}$/.test(account.passwordHash)
      && Number.isSafeInteger(account.rankPoints)
      && account.rankPoints >= 0
      && typeof account.createdAt === "string");
}

function parseCookies(header = "") {
  return Object.fromEntries(header.split(";").map((part) => {
    const separator = part.indexOf("=");
    if (separator < 0) return ["", ""];
    return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }).filter(([name]) => name));
}

function getClientIp(request) {
  return request.socket.remoteAddress ?? "unknown";
}

function getRequestOrigin(request) {
  if (process.env.PUBLIC_ORIGIN) return new URL(process.env.PUBLIC_ORIGIN).origin;
  const trustedProxy = process.env.TRUST_PROXY === "1";
  const protocol = trustedProxy
    ? request.headers["x-forwarded-proto"]?.split(",")[0].trim()
    : request.socket.encrypted ? "https" : "http";
  const host = trustedProxy
    ? request.headers["x-forwarded-host"]?.split(",")[0].trim()
    : request.headers.host;
  if (!["http", "https"].includes(protocol) || !host) return null;
  return `${protocol}://${host}`;
}

function isSameOrigin(request, origin) {
  if (typeof origin !== "string") return false;
  try {
    return new URL(origin).origin === getRequestOrigin(request);
  } catch {
    return false;
  }
}

function setSecurityHeaders(response, secureCookies) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data:; connect-src 'self' https://cdn.jsdelivr.net ws: wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  );
  if (secureCookies) response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

function sendJson(response, status, payload, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  response.end(JSON.stringify(payload));
}

function readJsonBody(request, limit = 4096) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > limit) {
        reject(Object.assign(new Error("Request body is too large"), { status: 413 }));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function setSessionCookie(response, token, maxAge, secureCookies) {
  const secure = secureCookies ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`,
  );
}

function validateCredentials(username, password) {
  return typeof username === "string"
    && /^[A-Za-z0-9_]{3,18}$/.test(username)
    && typeof password === "string"
    && password.length >= 12
    && Buffer.byteLength(password, "utf8") <= 128;
}

function roomCode() {
  return Array.from({ length: 6 }, () => ROOM_CODE_CHARS[randomInt(ROOM_CODE_CHARS.length)]).join("");
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function hasExactKeys(value, expectedKeys) {
  const keys = Object.keys(value);
  return keys.length === expectedKeys.length && expectedKeys.every((key) => Object.hasOwn(value, key));
}

function normalizeAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export async function createApplication({
  dataDir = process.env.DATA_DIR ?? path.join(ROOT, "data"),
  matchmakingWindowMs = DEFAULT_MATCHMAKING_WINDOW_MS,
} = {}) {
  if (!Number.isInteger(matchmakingWindowMs) || matchmakingWindowMs < 1 || matchmakingWindowMs > 60_000) {
    throw new RangeError("matchmakingWindowMs must be between 1 and 60000.");
  }
  const accountsPath = path.join(dataDir, "accounts.json");
  const secureCookies = process.env.SECURE_COOKIES === "1"
    || (process.env.NODE_ENV === "production" && process.env.SECURE_COOKIES !== "0");
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  await chmod(dataDir, 0o700);

  let accountStore;
  try {
    accountStore = JSON.parse(await readFile(accountsPath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw new Error(`Account store could not be read: ${error.message}`);
    accountStore = { format: ACCOUNT_FORMAT, version: ACCOUNT_VERSION, accounts: [] };
  }
  if (!isValidAccountStore(accountStore)) {
    throw new Error("Account store has an unsupported or corrupt format; it was not overwritten.");
  }

  const sessions = new Map();
  const rooms = new Map();
  const activeSockets = new Map();
  const rateLimits = new Map();
  const matchmakingRooms = new Map();
  const matchmakingTimers = new Map();
  let accountMutation = Promise.resolve();
  const webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WEBSOCKET_MESSAGE_BYTES,
    perMessageDeflate: false,
  });

  async function saveAccounts() {
    const temporaryPath = path.join(dataDir, `accounts.${randomUUID()}.tmp`);
    const serialized = JSON.stringify(accountStore, null, 2);
    try {
      await writeFile(temporaryPath, serialized, { encoding: "utf8", mode: 0o600, flag: "wx" });
      await rename(temporaryPath, accountsPath);
      await chmod(accountsPath, 0o600);
    } catch (error) {
      throw new Error(`Account store could not be saved: ${error.message}`);
    }
  }

  async function finishRoom(room, winnerId) {
    if (room.status !== "playing" || room.finishing) return;
    room.finishing = true;
    try {
      await mutateAccounts(() => {
        for (const player of room.players.values()) {
          const account = accountStore.accounts.find(({ id }) => id === player.accountId);
          if (!account) throw new Error("A player account no longer exists.");
          account.rankPoints = Math.min(
            Number.MAX_SAFE_INTEGER,
            account.rankPoints + (player.accountId === winnerId ? 30 : 10),
          );
          player.rankPoints = account.rankPoints;
        }
      });
    } catch (error) {
      room.finishing = false;
      broadcastRoom(room, { type: "error", message: "A patente não pôde ser atualizada. Seus dados continuam protegidos." });
      throw error;
    }
    room.status = "finished";
    emitRoomState(room);
    for (const player of room.players.values()) {
      sendSocket(player.socket, { type: "rank-update", rankPoints: player.rankPoints });
    }
    broadcastRoom(room, { type: "game-finished", winnerId });
  }

  function mutateAccounts(callback) {
    const operation = accountMutation.then(async () => {
      const previousAccounts = accountStore.accounts.map((account) => ({ ...account }));
      try {
        const result = await callback();
        await saveAccounts();
        return result;
      } catch (error) {
        accountStore.accounts = previousAccounts;
        throw error;
      }
    });
    accountMutation = operation.catch(() => {});
    return operation;
  }

  function consumeRateLimit(key, limit, windowMs) {
    const now = Date.now();
    if (rateLimits.size > 5000) {
      for (const [rateKey, record] of rateLimits) {
        if (now >= record.resetAt) rateLimits.delete(rateKey);
      }
    }
    const record = rateLimits.get(key);
    if (!record || now >= record.resetAt) {
      rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (record.count >= limit) return false;
    record.count++;
    return true;
  }

  function consumeSocketRateLimit(socket, key, limit) {
    const now = Date.now();
    const record = socket[key];
    if (!record || now - record.startedAt >= 1000) {
      socket[key] = { startedAt: now, count: 1 };
      return true;
    }
    if (record.count >= limit) return false;
    record.count++;
    return true;
  }

  function resolveSession(request) {
    const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
    if (!token) return null;
    const session = sessions.get(token);
    if (!session) return null;
    if (Date.now() >= session.expiresAt) {
      sessions.delete(token);
      return null;
    }
    const account = accountStore.accounts.find(({ id }) => id === session.accountId);
    if (!account) {
      sessions.delete(token);
      return null;
    }
    return { token, account };
  }

  function issueSession(response, account) {
    for (const [existingToken, session] of sessions) {
      if (session.accountId === account.id) sessions.delete(existingToken);
    }
    activeSockets.get(account.id)?.close(4003, "Session replaced");
    const token = randomBytes(32).toString("base64url");
    sessions.set(token, { accountId: account.id, expiresAt: Date.now() + SESSION_TTL_MS });
    setSessionCookie(response, token, Math.floor(SESSION_TTL_MS / 1000), secureCookies);
  }

  function roomSummary(room) {
    return {
      code: room.code,
      ownerId: room.ownerId,
      status: room.status,
      mode: room.mode,
      map: room.map,
      matchmaking: room.matchmaking ?? false,
      region: room.region ?? null,
      players: [...room.players.values()].map(({ accountId, username, health }) => ({
        id: accountId,
        username,
        health,
      })),
    };
  }

  function sendSocket(socket, payload) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  }

  function broadcastRoom(room, payload) {
    for (const player of room.players.values()) sendSocket(player.socket, payload);
  }

  function emitRoomState(room) {
    broadcastRoom(room, { type: "room-state", room: roomSummary(room) });
  }

  function clearMatchmakingState(room) {
    const timer = matchmakingTimers.get(room.code);
    if (timer) clearTimeout(timer);
    matchmakingTimers.delete(room.code);
    if (room.region && matchmakingRooms.get(room.region) === room) {
      matchmakingRooms.delete(room.region);
    }
  }

  function leaveRoom(socket) {
    const code = socket.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    socket.roomCode = null;
    if (!room) return;
    const player = room.players.get(socket.account.id);
    if (!player || player.socket !== socket) return;
    room.players.delete(socket.account.id);
    if (room.ownerId === socket.account.id) {
      room.ownerId = room.players.keys().next().value ?? null;
    }
    if (room.players.size === 0) {
      rooms.delete(code);
      clearMatchmakingState(room);
      return;
    }
    emitRoomState(room);
    broadcastRoom(room, { type: "player-left", playerId: socket.account.id });
  }

  function createOrJoinRoom(socket, room) {
    if (room.status !== "lobby") {
      sendSocket(socket, { type: "error", message: "A partida já começou." });
      return false;
    }
    if (!roomHasCapacity(room.players.size)) {
      sendSocket(socket, { type: "error", message: "A sala está cheia." });
      return false;
    }
    leaveRoom(socket);
    const player = {
      accountId: socket.account.id,
      username: socket.account.username,
      socket,
      pose: { x: 0, y: 0, z: 12, yaw: 0, pitch: -0.05 },
      input: { moveX: 0, moveZ: 0, yaw: 0, pitch: -0.05, shoot: false, reload: false, jump: false, weapon: "mx15", crouch: false },
      lastInputSequence: 0,
      jumpVelocity: 0,
      airDropActive: false,
      outfit: "urban",
      health: 100,
      lastShotAt: 0,
      invulnerableUntil: 0,
      dead: false,
    };
    room.players.set(player.accountId, player);
    socket.roomCode = room.code;
    sendSocket(socket, { type: "room-joined", room: roomSummary(room), playerId: player.accountId });
    emitRoomState(room);
    return true;
  }

  function createRoom(socket) {
    leaveRoom(socket);
    let code;
    do {
      code = roomCode();
    } while (rooms.has(code));
    const room = {
      code,
      ownerId: socket.account.id,
      status: "lobby",
      mode: "squad",
      map: "city",
      players: new Map(),
    };
    rooms.set(code, room);
    createOrJoinRoom(socket, room);
  }

  function createMatchmakingRoom(region, ownerId) {
    let code;
    do {
      code = roomCode();
    } while (rooms.has(code));
    const room = {
      code,
      ownerId,
      status: "lobby",
      mode: "squad",
      map: "city",
      players: new Map(),
      matchmaking: true,
      region,
    };
    rooms.set(code, room);
    matchmakingRooms.set(region, room);
    return room;
  }

  function startRoom(room, mode, map) {
    if (room.status !== "lobby") return;
    clearMatchmakingState(room);
    room.status = "playing";
    room.map = map;
    room.mode = mode;
    room.tick = 0;
    const spawns = {};
    const players = [...room.players.values()];
    const spawnColumns = Math.min(7, players.length);
    const spawnRows = Math.ceil(players.length / spawnColumns);
    players.forEach((player, index) => {
      player.health = 100;
      player.dead = false;
      const column = index % spawnColumns;
      const row = Math.floor(index / spawnColumns);
      const x = (column - (spawnColumns - 1) / 2) * 8;
      const z = (row - (spawnRows - 1) / 2) * 8;
      player.pose = { x, y: 48, z, yaw: 0, pitch: -0.05 };
      player.input = {
        moveX: 0,
        moveZ: 0,
        yaw: 0,
        pitch: -0.05,
        shoot: false,
        reload: false,
        jump: false,
        weapon: "mx15",
        crouch: false,
      };
      player.lastInputSequence = 0;
      player.jumpVelocity = 0;
      player.airDropActive = true;
      player.lastShotAt = 0;
      player.invulnerableUntil = Date.now() + 9000;
      spawns[player.accountId] = { x, z };
    });
    emitRoomState(room);
    broadcastRoom(room, { type: "game-start", map: room.map, mode: room.mode, spawns });
  }

  function scheduleMatchmakingStart(room) {
    if (room.players.size < 2 || matchmakingTimers.has(room.code)) return;
    const timer = setTimeout(() => {
      matchmakingTimers.delete(room.code);
      if (rooms.get(room.code) !== room || room.status !== "lobby") return;
      if (room.players.size < 2) {
        broadcastRoom(room, { type: "matchmaking:waiting", region: room.region, players: room.players.size });
        return;
      }
      const maps = [...MAP_IDS];
      startRoom(room, "squad", maps[randomInt(maps.length)]);
    }, matchmakingWindowMs);
    matchmakingTimers.set(room.code, timer);
  }

  function joinMatchmaking(socket, region) {
    if (!MATCHMAKING_REGIONS.has(region)) {
      sendSocket(socket, { type: "error", message: "Selecione uma região válida para buscar jogadores." });
      return;
    }
    leaveRoom(socket);
    let room = matchmakingRooms.get(region);
    if (!room || room.status !== "lobby" || !roomHasCapacity(room.players.size)) {
      room = createMatchmakingRoom(region, socket.account.id);
    }
    if (!createOrJoinRoom(socket, room)) return;
    matchmakingRooms.set(region, room);
    broadcastRoom(room, {
      type: "matchmaking:searching",
      region,
      players: room.players.size,
      capacity: MAX_PLAYERS_PER_ROOM,
    });
    scheduleMatchmakingStart(room);
    if (room.players.size === MAX_PLAYERS_PER_ROOM) {
      const maps = [...MAP_IDS];
      startRoom(room, "squad", maps[randomInt(maps.length)]);
    }
  }

  function handlePlayerInput(socket, payload) {
    if (!consumeSocketRateLimit(socket, "inputRateWindow", MAX_INPUTS_PER_SECOND)) {
      socket.close(4008, "Input rate exceeded");
      return;
    }
    const expectedKeys = [
      "type", "sequence", "moveX", "moveZ", "yaw", "pitch", "shoot", "reload", "jump", "weapon", "crouch",
    ];
    if (!hasExactKeys(payload, expectedKeys)
      || !Number.isSafeInteger(payload.sequence)
      || payload.sequence < 1
      || !Number.isFinite(payload.moveX)
      || !Number.isFinite(payload.moveZ)
      || Math.abs(payload.moveX) > 1
      || Math.abs(payload.moveZ) > 1
      || !Number.isFinite(payload.yaw)
      || Math.abs(payload.yaw) > 1_000_000
      || !Number.isFinite(payload.pitch)
      || payload.pitch < -0.45
      || payload.pitch > 0.35
      || ![payload.shoot, payload.reload, payload.jump, payload.crouch].every((value) => typeof value === "boolean")
      || typeof payload.weapon !== "string"
      || !Object.hasOwn(WEAPON_STATS, payload.weapon)) {
      sendSocket(socket, { type: "error", message: "Comando de jogador inválido." });
      return;
    }

    const room = rooms.get(socket.roomCode);
    const player = room?.players.get(socket.account.id);
    if (!room || room.status !== "playing" || room.finishing || !player || player.dead) {
      sendSocket(socket, { type: "error", message: "Não há partida ativa para receber comandos." });
      return;
    }
    if (payload.sequence <= player.lastInputSequence) {
      sendSocket(socket, { type: "error", message: "Comando repetido ou fora de ordem." });
      return;
    }
    player.lastInputSequence = payload.sequence;
    player.input = {
      moveX: payload.moveX,
      moveZ: payload.moveZ,
      yaw: normalizeAngle(payload.yaw),
      pitch: payload.pitch,
      shoot: payload.shoot,
      reload: payload.reload,
      jump: payload.jump,
      weapon: payload.weapon,
      crouch: payload.crouch,
    };
  }

  function handleShot(room, shooter, now) {
    const weapon = WEAPON_STATS[shooter.input.weapon];
    if (!weapon || shooter.dead || shooter.airDropActive || !shooter.input.shoot) return;
    if (now - shooter.lastShotAt < weapon.interval) return;
    shooter.lastShotAt = now;
    const yaw = shooter.pose.yaw;
    const pitch = shooter.pose.pitch;
    const pitchScale = Math.cos(pitch);
    const direction = {
      x: -Math.sin(yaw) * pitchScale,
      y: Math.sin(pitch),
      z: -Math.cos(yaw) * pitchScale,
    };
    const origin = { x: shooter.pose.x, y: shooter.pose.y + 1.35, z: shooter.pose.z };
    broadcastRoom(room, {
      type: "shot-fired",
      shooterId: shooter.accountId,
      weapon: shooter.input.weapon,
      serverTime: now,
    });

    let closestHit = null;
    for (const target of room.players.values()) {
      if (target.accountId === shooter.accountId || target.dead || now < target.invulnerableUntil) continue;
      const head = { x: target.pose.x, y: target.pose.y + 1.65, z: target.pose.z };
      const body = { x: target.pose.x, y: target.pose.y + 1.05, z: target.pose.z };
      const checkSphere = (center, radius) => {
        const offset = { x: center.x - origin.x, y: center.y - origin.y, z: center.z - origin.z };
        const along = offset.x * direction.x + offset.y * direction.y + offset.z * direction.z;
        if (along <= 0 || along > weapon.range) return null;
        const perpendicular = Math.hypot(
          offset.x - direction.x * along,
          offset.y - direction.y * along,
          offset.z - direction.z * along,
        );
        return perpendicular <= radius ? along : null;
      };
      const headDistance = checkSphere(head, 0.28);
      const bodyDistance = checkSphere(body, 0.52);
      const distance = Math.min(headDistance ?? Infinity, bodyDistance ?? Infinity);
      if (Number.isFinite(distance) && (!closestHit || distance < closestHit.distance)) {
        closestHit = { target, distance, headshot: headDistance !== null && headDistance <= (bodyDistance ?? Infinity) };
      }
    }
    if (!closestHit) return;
    const damage = closestHit.headshot ? weapon.headshot : weapon.damage;
    const target = closestHit.target;
    target.health = Math.max(0, target.health - damage);
    target.invulnerableUntil = now + 180;
    if (target.health === 0) target.dead = true;
    broadcastRoom(room, {
      type: "player-hit",
      shooterId: shooter.accountId,
      shooterName: shooter.username,
      targetId: target.accountId,
      targetHealth: target.health,
      headshot: closestHit.headshot,
      damage,
      eliminated: target.dead,
    });
    if ([...room.players.values()].filter(({ dead }) => !dead).length <= 1) {
      void finishRoom(room, shooter.accountId).catch((error) => {
        console.error(`Could not finish online room ${room.code}: ${error.message}`);
      });
    }
  }

  function tickRoom(room, now = Date.now()) {
    if (room.status !== "playing") return;
    room.tick++;
    const dt = SIMULATION_STEP_SECONDS;
    const players = [...room.players.values()];
    for (const player of players) {
      if (player.dead) continue;
      const { input, pose } = player;
      pose.yaw = input.yaw;
      pose.pitch = input.pitch;
      if (player.airDropActive) {
        pose.y = Math.max(0, pose.y - AIRDROP_DESCENT_SPEED * dt);
        if (pose.y === 0) player.airDropActive = false;
      } else {
        const inputLength = Math.hypot(input.moveX, input.moveZ);
        const scale = inputLength > 1 ? 1 / inputLength : 1;
        const speed = SERVER_MOVE_SPEED * (input.crouch ? 0.48 : 1);
        const moveX = input.moveX * scale;
        const moveZ = input.moveZ * scale;
        pose.x = clampNumber(
          pose.x + (Math.cos(pose.yaw) * moveX - Math.sin(pose.yaw) * moveZ) * speed * dt,
          -MAP_COORDINATE_LIMIT,
          MAP_COORDINATE_LIMIT,
        );
        pose.z = clampNumber(
          pose.z + (-Math.sin(pose.yaw) * moveX - Math.cos(pose.yaw) * moveZ) * speed * dt,
          -MAP_COORDINATE_LIMIT,
          MAP_COORDINATE_LIMIT,
        );
        if (input.jump && pose.y <= 0.001 && player.jumpVelocity <= 0) {
          player.jumpVelocity = SERVER_JUMP_VELOCITY;
        }
        if (pose.y > 0 || player.jumpVelocity > 0) {
          pose.y = Math.max(0, pose.y + player.jumpVelocity * dt);
          player.jumpVelocity = pose.y === 0 ? 0 : player.jumpVelocity - SERVER_GRAVITY * dt;
        }
      }
      input.jump = false;
      input.reload = false;
    }
    for (const player of players) handleShot(room, player, now);
    const snapshot = {
      type: "snapshot",
      tick: room.tick,
      serverTime: now,
      players: players.map((player) => ({
        id: player.accountId,
        username: player.username,
        pose: { ...player.pose },
        health: player.health,
        dead: player.dead,
        outfit: player.outfit,
      })),
    };
    broadcastRoom(room, snapshot);
  }

  function tickRooms() {
    const now = Date.now();
    for (const room of rooms.values()) tickRoom(room, now);
  }

  function handleSocketMessage(socket, rawMessage) {
    let payload;
    try {
      payload = JSON.parse(rawMessage.toString());
    } catch {
      sendSocket(socket, { type: "error", message: "Mensagem inválida." });
      return;
    }
    if (!isRecord(payload) || typeof payload.type !== "string") {
      sendSocket(socket, { type: "error", message: "Mensagem inválida." });
      return;
    }
    if (payload.type === "matchmaking:join") {
      joinMatchmaking(socket, payload.region);
      return;
    }
    if (payload.type === "player:input") {
      handlePlayerInput(socket, payload);
      return;
    }
    if (payload.type === "room:create") {
      createRoom(socket);
      return;
    }
    if (payload.type === "room:join") {
      const code = typeof payload.code === "string" ? payload.code.toUpperCase() : "";
      const room = rooms.get(code);
      if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code) || !room) {
        sendSocket(socket, { type: "error", message: "Sala não encontrada." });
        return;
      }
      createOrJoinRoom(socket, room);
      return;
    }
    if (payload.type === "room:leave") {
      leaveRoom(socket);
      sendSocket(socket, { type: "room-left" });
      return;
    }
    const room = rooms.get(socket.roomCode);
    if (!room) {
      sendSocket(socket, { type: "error", message: "Entre em uma sala primeiro." });
      return;
    }
    if (payload.type === "game:start") {
      if (room.ownerId !== socket.account.id || room.status !== "lobby") {
        sendSocket(socket, { type: "error", message: "Somente o líder pode iniciar a partida." });
        return;
      }
      if (room.matchmaking) {
        sendSocket(socket, { type: "error", message: "Partidas de busca regional iniciam automaticamente." });
        return;
      }
      if (!MAP_IDS.has(payload.map) || !GAME_MODES.has(payload.mode)) {
        sendSocket(socket, { type: "error", message: "Mapa ou modo inválido." });
        return;
      }
      startRoom(room, payload.mode, payload.map);
      return;
    }
    sendSocket(socket, { type: "error", message: "Ação não reconhecida." });
  }

  async function serveStatic(request, response, pathname) {
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(pathname);
    } catch {
      sendJson(response, 400, { error: "Caminho inválido." });
      return;
    }
    if (decodedPath.includes("\0") || decodedPath.split("/").some((segment) => segment.startsWith("."))) {
      sendJson(response, 404, { error: "Não encontrado." });
      return;
    }
    const relativePath = decodedPath === "/" ? "index.html" : decodedPath.slice(1);
    const isAllowed = relativePath === "index.html"
      || ["mobile.html", "mobile.css", "mobile-controls.js", "profile-backup.js", "game.js", "online.js", "styles.css"].includes(relativePath)
      || relativePath.startsWith("assets/");
    if (!isAllowed) {
      sendJson(response, 404, { error: "Não encontrado." });
      return;
    }
    const filePath = path.resolve(ROOT, relativePath);
    if (!filePath.startsWith(`${ROOT}${path.sep}`)) {
      sendJson(response, 404, { error: "Não encontrado." });
      return;
    }
    const contentTypes = {
      ".css": "text/css; charset=utf-8",
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".svg": "image/svg+xml",
    };
    try {
      const content = await readFile(filePath);
      response.writeHead(200, {
        "Content-Type": contentTypes[path.extname(filePath)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      response.end(content);
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "EISDIR") {
        sendJson(response, 404, { error: "Não encontrado." });
        return;
      }
      throw error;
    }
  }

  const server = createServer(async (request, response) => {
    setSecurityHeaders(response, secureCookies);
    const requestUrl = new URL(request.url, getRequestOrigin(request) ?? "http://localhost");
    const { pathname } = requestUrl;
    try {
      if (pathname === "/api/register" && request.method === "POST") {
        if (!isSameOrigin(request, request.headers.origin)) {
          sendJson(response, 403, { error: "Origem não autorizada." });
          return;
        }
        if (!consumeRateLimit(`register:${getClientIp(request)}`, 5, 60 * 60 * 1000)) {
          sendJson(response, 429, { error: "Muitas tentativas. Tente novamente mais tarde." });
          return;
        }
        const body = await readJsonBody(request);
        if (!validateCredentials(body?.username, body?.password)) {
          sendJson(response, 400, { error: "Use um nome de 3 a 18 caracteres (letras, números e _) e uma senha de 12 a 128 bytes." });
          return;
        }
        const username = body.username;
        const usernameKey = username.toLowerCase();
        const salt = randomBytes(16).toString("hex");
        const passwordHash = (await scrypt(body.password, salt, PASSWORD_HASH_BYTES, PASSWORD_SCRYPT_OPTIONS)).toString("hex");
        const account = await mutateAccounts(() => {
          if (accountStore.accounts.some((entry) => entry.usernameKey === usernameKey)) {
            throw Object.assign(new Error("Esse nome de usuário já está em uso."), { status: 409 });
          }
          const created = {
            id: randomUUID(),
            username,
            usernameKey,
            salt,
            passwordHash,
            rankPoints: 0,
            createdAt: new Date().toISOString(),
          };
          accountStore.accounts.push(created);
          return created;
        });
        issueSession(response, account);
        sendJson(response, 201, { user: { id: account.id, username: account.username, rankPoints: account.rankPoints } });
        return;
      }
      if (pathname === "/api/login" && request.method === "POST") {
        if (!isSameOrigin(request, request.headers.origin)) {
          sendJson(response, 403, { error: "Origem não autorizada." });
          return;
        }
        if (!consumeRateLimit(`login:${getClientIp(request)}`, 10, 10 * 60 * 1000)) {
          sendJson(response, 429, { error: "Muitas tentativas. Tente novamente mais tarde." });
          return;
        }
        const body = await readJsonBody(request);
        if (!validateCredentials(body?.username, body?.password)) {
          sendJson(response, 400, { error: "Nome de usuário ou senha inválidos." });
          return;
        }
        const usernameKey = body.username.toLowerCase();
        const account = accountStore.accounts.find((entry) => entry.usernameKey === usernameKey);
        const salt = account?.salt ?? randomBytes(16).toString("hex");
        const expectedHash = account
          ? Buffer.from(account.passwordHash, "hex")
          : Buffer.alloc(PASSWORD_HASH_BYTES);
        const suppliedHash = Buffer.from(await scrypt(body.password, salt, PASSWORD_HASH_BYTES, PASSWORD_SCRYPT_OPTIONS));
        if (!account || expectedHash.length !== suppliedHash.length || !timingSafeEqual(expectedHash, suppliedHash)) {
          sendJson(response, 401, { error: "Nome de usuário ou senha inválidos." });
          return;
        }
        issueSession(response, account);
        sendJson(response, 200, { user: { id: account.id, username: account.username, rankPoints: account.rankPoints } });
        return;
      }
      if (pathname === "/api/logout" && request.method === "POST") {
        if (!isSameOrigin(request, request.headers.origin)) {
          sendJson(response, 403, { error: "Origem não autorizada." });
          return;
        }
        const session = resolveSession(request);
        if (session) {
          sessions.delete(session.token);
          activeSockets.get(session.account.id)?.close(4003, "Signed out");
        }
        setSessionCookie(response, "", 0, secureCookies);
        sendJson(response, 200, { ok: true });
        return;
      }
      if (pathname === "/api/me" && request.method === "GET") {
        const session = resolveSession(request);
        if (!session) {
          sendJson(response, 401, { error: "Faça login para continuar." });
          return;
        }
        sendJson(response, 200, {
          user: {
            id: session.account.id,
            username: session.account.username,
            rankPoints: session.account.rankPoints,
          },
        });
        return;
      }
      if (pathname === "/api/settings" && request.method === "GET") {
        const session = resolveSession(request);
        if (!session) {
          sendJson(response, 401, { error: "Faça login para carregar suas configurações." });
          return;
        }
        sendJson(response, 200, { aimSettings: sanitizeAimSettings(session.account.aimSettings) });
        return;
      }
      if (pathname === "/api/settings" && request.method === "POST") {
        if (!isSameOrigin(request, request.headers.origin)) {
          sendJson(response, 403, { error: "Origem não autorizada." });
          return;
        }
        const session = resolveSession(request);
        if (!session) {
          sendJson(response, 401, { error: "Entre na conta para salvar suas configurações." });
          return;
        }
        const body = await readJsonBody(request);
        const settings = body?.aimSettings;
        if (!settings || typeof settings !== "object" || Array.isArray(settings)
          || AIM_SETTING_KEYS.some((key) => !Number.isFinite(settings[key]) || settings[key] < 0 || settings[key] > 100)
          || Object.keys(settings).length !== AIM_SETTING_KEYS.length
          || AIM_SETTING_KEYS.some((key) => !Object.hasOwn(settings, key))) {
          sendJson(response, 400, { error: "Configurações de mira inválidas." });
          return;
        }
        await mutateAccounts(() => {
          const account = accountStore.accounts.find(({ id }) => id === session.account.id);
          if (!account) throw new Error("A conta não está mais disponível.");
          account.aimSettings = sanitizeAimSettings(settings);
        });
        sendJson(response, 200, { aimSettings: sanitizeAimSettings(session.account.aimSettings) });
        return;
      }
      if (pathname.startsWith("/api/")) {
        sendJson(response, 404, { error: "Endpoint não encontrado." });
        return;
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        sendJson(response, 405, { error: "Método não permitido." });
        return;
      }
      await serveStatic(request, response, pathname);
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      const status = Number.isInteger(error.status) ? error.status : 500;
      if (status >= 500) console.error(`Request failed for ${pathname}: ${error.message}`);
      sendJson(response, status, { error: status >= 500 ? "Erro interno. Tente novamente." : error.message });
    }
  });

  server.on("upgrade", (request, socket, head) => {
    if (!consumeRateLimit(`websocket:${getClientIp(request)}`, 20, 60 * 1000)) {
      socket.write("HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    if (new URL(request.url, "http://localhost").pathname !== "/ws"
      || !isSameOrigin(request, request.headers.origin)) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
    const session = token && sessions.get(token);
    const account = session && Date.now() < session.expiresAt
      ? accountStore.accounts.find(({ id }) => id === session.accountId)
      : null;
    if (!account) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    if (!session) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    const previous = activeSockets.get(account.id);
    if (previous) previous.close(4001, "Account connected elsewhere");
    webSocketServer.handleUpgrade(request, socket, head, (client) => {
      client.account = account;
      client.sessionToken = token;
      client.sessionExpiresAt = session.expiresAt;
      client.roomCode = null;
      activeSockets.set(account.id, client);
      client.on("message", (rawMessage, isBinary) => {
        if (Date.now() >= client.sessionExpiresAt || !sessions.has(client.sessionToken)) {
          client.close(4003, "Session expired");
          return;
        }
        if (isBinary) {
          client.close(1003, "Text messages required");
          return;
        }
        if (rawMessage.length > MAX_WEBSOCKET_MESSAGE_BYTES) {
          client.close(1009, "Message too large");
          return;
        }
        if (!consumeSocketRateLimit(client, "messageRateWindow", MAX_WEBSOCKET_MESSAGES_PER_SECOND)) {
          client.close(4008, "Message rate exceeded");
          return;
        }
        try {
          handleSocketMessage(client, rawMessage);
        } catch (error) {
          console.error(`WebSocket action failed: ${error.message}`);
          sendSocket(client, { type: "error", message: "Não foi possível concluir a ação." });
        }
      });
      client.on("close", () => {
        leaveRoom(client);
        if (activeSockets.get(account.id) === client) activeSockets.delete(account.id);
      });
      client.on("error", (error) => console.error(`WebSocket connection error: ${error.message}`));
      sendSocket(client, {
        type: "connected",
        user: { id: account.id, username: account.username, rankPoints: account.rankPoints },
      });
    });
  });

  const simulationInterval = setInterval(tickRooms, 1000 / SERVER_TICK_RATE);
  simulationInterval.unref();

  return {
    server,
    async close() {
      clearInterval(simulationInterval);
      for (const timer of matchmakingTimers.values()) clearTimeout(timer);
      matchmakingTimers.clear();
      matchmakingRooms.clear();
      for (const socket of activeSockets.values()) socket.close();
      await new Promise((resolve, reject) => {
        webSocketServer.close((error) => error ? reject(error) : resolve());
      });
      await new Promise((resolve, reject) => {
        if (!server.listening) return resolve();
        server.close((error) => error ? reject(error) : resolve());
      });
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const application = await createApplication();
  const host = process.env.HOST ?? "127.0.0.1";
  const port = Number(process.env.PORT ?? 4174);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid TCP port.");
  application.server.listen(port, host, () => {
    console.log(`Operation Neon server listening on http://${host}:${port}`);
  });
}
