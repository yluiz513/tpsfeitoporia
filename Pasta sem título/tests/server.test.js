import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import test from "node:test";
import WebSocket from "ws";
import { createApplication, MAX_PLAYERS_PER_ROOM, roomHasCapacity } from "../server.js";

test("online room capacity is 35 players", () => {
  assert.equal(MAX_PLAYERS_PER_ROOM, 35);
  assert.equal(roomHasCapacity(34), true);
  assert.equal(roomHasCapacity(35), false);
});

function createSocket(url, origin, cookie) {
  const socket = new WebSocket(url, { headers: { Origin: origin, Cookie: cookie } });
  const inbox = [];
  const waiters = [];
  socket.on("message", (data) => {
    const message = JSON.parse(data.toString());
    const waiterIndex = waiters.findIndex(({ type }) => type === message.type);
    if (waiterIndex >= 0) waiters.splice(waiterIndex, 1)[0].resolve(message);
    else inbox.push(message);
  });
  return {
    socket,
    async waitFor(type) {
      const messageIndex = inbox.findIndex((message) => message.type === type);
      if (messageIndex >= 0) return inbox.splice(messageIndex, 1)[0];
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), 5000);
        waiters.push({
          type,
          resolve: (message) => {
            clearTimeout(timer);
            resolve(message);
          },
        });
      });
    },
  };
}

async function postJson(origin, endpoint, body, headers = {}) {
  return fetch(`${origin}${endpoint}`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

test("accounts are hashed, sessions are protected, and completed online matches award rank points", async (context) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "operation-neon-test-"));
  const application = await createApplication({ dataDir });
  application.server.listen(0, "127.0.0.1");
  await once(application.server, "listening");
  const address = application.server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const sockets = [];
  context.after(async () => {
    for (const socket of sockets) socket.close();
    await application.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  const mobilePage = await fetch(`${origin}/mobile.html`);
  assert.equal(mobilePage.status, 200);
  assert.match(await mobilePage.text(), /index\.html\?mobile=1/);
  for (const asset of ["/mobile.css", "/mobile-controls.js", "/profile-backup.js", "/assets/operation-neon-logo.svg"]) {
    const response = await fetch(`${origin}${asset}`);
    assert.equal(response.status, 200, `${asset} should be available to the mobile entry page`);
  }

  const firstSignup = await postJson(origin, "/api/register", {
    username: "NeonAlpha",
    password: "PlayWithNeon!2026",
  });
  assert.equal(firstSignup.status, 201);
  const firstCookie = firstSignup.headers.get("set-cookie");
  assert.match(firstCookie, /HttpOnly/);
  assert.match(firstCookie, /SameSite=Strict/);
  const firstSession = firstCookie.split(";", 1)[0];

  const store = JSON.parse(await readFile(path.join(dataDir, "accounts.json"), "utf8"));
  assert.equal(store.format, "operation-neon-account-store");
  assert.equal(store.accounts[0].rankPoints, 0);
  assert.notEqual(store.accounts[0].passwordHash, "PlayWithNeon!2026");
  assert.equal(JSON.stringify(store).includes("PlayWithNeon!2026"), false);

  const duplicate = await postJson(origin, "/api/register", {
    username: "neonalpha",
    password: "AnotherPassword!2026",
  });
  assert.equal(duplicate.status, 409);

  const rejectedOrigin = await postJson(origin, "/api/register", {
    username: "BadOrigin",
    password: "AnotherPassword!2026",
  }, { Origin: "https://attacker.example" });
  assert.equal(rejectedOrigin.status, 403);

  const currentUser = await fetch(`${origin}/api/me`, { headers: { Cookie: firstSession } });
  assert.deepEqual((await currentUser.json()).user, {
    id: store.accounts[0].id,
    username: "NeonAlpha",
    rankPoints: 0,
  });

  const invalidLogin = await postJson(origin, "/api/login", {
    username: "NeonAlpha",
    password: "NotTheCorrectPassword",
  });
  assert.equal(invalidLogin.status, 401);

  const secondSignup = await postJson(origin, "/api/register", {
    username: "NeonBravo",
    password: "PlayWithNeon!2027",
  });
  assert.equal(secondSignup.status, 201);
  const secondCookie = secondSignup.headers.get("set-cookie").split(";", 1)[0];

  const socketUrl = `ws://127.0.0.1:${address.port}/ws`;
  const first = createSocket(socketUrl, origin, firstSession);
  const second = createSocket(socketUrl, origin, secondCookie);
  sockets.push(first.socket, second.socket);
  await Promise.all([once(first.socket, "open"), once(second.socket, "open")]);
  await Promise.all([first.waitFor("connected"), second.waitFor("connected")]);

  first.socket.send(JSON.stringify({ type: "room:create" }));
  const createdRoom = await first.waitFor("room-joined");
  second.socket.send(JSON.stringify({ type: "room:join", code: createdRoom.room.code }));
  await second.waitFor("room-joined");

  first.socket.send(JSON.stringify({ type: "game:start", mode: "squad", map: "city" }));
  const [firstStart, secondStart] = await Promise.all([first.waitFor("game-start"), second.waitFor("game-start")]);
  assert.deepEqual(firstStart.spawns, secondStart.spawns);
  assert.equal(Object.keys(firstStart.spawns).length, 2);
  const [firstSpawn, secondSpawn] = Object.values(firstStart.spawns);
  assert.equal(Math.abs(firstSpawn.x - secondSpawn.x), 8);
  assert.equal(firstSpawn.z, secondSpawn.z);
  await new Promise((resolve) => setTimeout(resolve, 9100));

  for (let shot = 0; shot < 3; shot++) {
    first.socket.send(JSON.stringify({
      type: "player:input",
      sequence: shot + 1,
      moveX: 0,
      moveZ: 0,
      yaw: -Math.PI / 2,
      pitch: -0.05,
      shoot: true,
      reload: false,
      jump: false,
      weapon: "mx15",
      crouch: false,
    }));
    await first.waitFor("player-hit");
    if (shot < 2) await new Promise((resolve) => setTimeout(resolve, 210));
  }
  const firstRankUpdate = await first.waitFor("rank-update");
  const secondRankUpdate = await second.waitFor("rank-update");
  assert.equal(firstRankUpdate.rankPoints, 30);
  assert.equal(secondRankUpdate.rankPoints, 10);
  assert.equal((await (await fetch(`${origin}/api/me`, { headers: { Cookie: firstSession } })).json()).user.rankPoints, 30);
  await Promise.all([first.waitFor("game-finished"), second.waitFor("game-finished")]);
});

test("regional matchmaking separates regions and starts a random-map match automatically", async (context) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "operation-neon-matchmaking-"));
  const application = await createApplication({ dataDir, matchmakingWindowMs: 120 });
  application.server.listen(0, "127.0.0.1");
  await once(application.server, "listening");
  const address = application.server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const sockets = [];
  context.after(async () => {
    for (const socket of sockets) socket.close();
    await application.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  const [firstSignup, secondSignup] = await Promise.all([
    postJson(origin, "/api/register", { username: "MatchAlpha", password: "PlayWithNeon!2028" }),
    postJson(origin, "/api/register", { username: "MatchBravo", password: "PlayWithNeon!2029" }),
  ]);
  assert.equal(firstSignup.status, 201);
  assert.equal(secondSignup.status, 201);
  const firstCookie = firstSignup.headers.get("set-cookie").split(";", 1)[0];
  const secondCookie = secondSignup.headers.get("set-cookie").split(";", 1)[0];
  const socketUrl = `ws://127.0.0.1:${address.port}/ws`;
  const first = createSocket(socketUrl, origin, firstCookie);
  const second = createSocket(socketUrl, origin, secondCookie);
  sockets.push(first.socket, second.socket);
  await Promise.all([once(first.socket, "open"), once(second.socket, "open")]);
  await Promise.all([first.waitFor("connected"), second.waitFor("connected")]);

  first.socket.send(JSON.stringify({ type: "matchmaking:join", region: "moon" }));
  assert.match((await first.waitFor("error")).message, /região válida/);

  first.socket.send(JSON.stringify({ type: "matchmaking:join", region: "brazil" }));
  const brazilRoom = (await first.waitFor("room-joined")).room;
  await first.waitFor("matchmaking:searching");
  second.socket.send(JSON.stringify({ type: "matchmaking:join", region: "europe" }));
  const europeRoom = (await second.waitFor("room-joined")).room;
  await second.waitFor("matchmaking:searching");
  assert.notEqual(brazilRoom.code, europeRoom.code);

  second.socket.send(JSON.stringify({ type: "matchmaking:join", region: "brazil" }));
  const matchedRoom = (await second.waitFor("room-joined")).room;
  assert.equal(matchedRoom.code, brazilRoom.code);
  first.socket.send(JSON.stringify({ type: "game:start", mode: "squad", map: "city" }));
  assert.match((await first.waitFor("error")).message, /iniciam automaticamente/);

  const [firstStart, secondStart] = await Promise.all([first.waitFor("game-start"), second.waitFor("game-start")]);
  assert.equal(firstStart.mode, "squad");
  assert.equal(firstStart.map, secondStart.map);
  assert.ok(["city", "desert", "forest", "harbor", "arctic"].includes(firstStart.map));
  assert.equal(Object.keys(firstStart.spawns).length, 2);
});


test("aim sensitivity is stored per authenticated account", async (context) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "operation-neon-aim-settings-"));
  const application = await createApplication({ dataDir });
  application.server.listen(0, "127.0.0.1");
  await once(application.server, "listening");
  const address = application.server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  context.after(async () => {
    await application.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  const signup = await postJson(origin, "/api/register", {
    username: "AimAlpha",
    password: "AimAssist!2026",
  });
  assert.equal(signup.status, 201);
  const cookie = signup.headers.get("set-cookie").split(";", 1)[0];

  const defaultsResponse = await fetch(`${origin}/api/settings`, { headers: { Cookie: cookie } });
  assert.equal(defaultsResponse.status, 200);
  assert.deepEqual((await defaultsResponse.json()).aimSettings, {
    cameraSensitivity: 65,
    aimAssist: 75,
    headPull: 35,
    aimLock: 80,
    aimSmoothing: 70,
  });

  const aimSettings = {
    cameraSensitivity: 58,
    aimAssist: 72,
    headPull: 41,
    aimLock: 83,
    aimSmoothing: 67,
  };
  const saveResponse = await postJson(origin, "/api/settings", { aimSettings }, { Cookie: cookie });
  assert.equal(saveResponse.status, 200);
  assert.deepEqual((await saveResponse.json()).aimSettings, aimSettings);

  const reloadResponse = await fetch(`${origin}/api/settings`, { headers: { Cookie: cookie } });
  assert.deepEqual((await reloadResponse.json()).aimSettings, aimSettings);

  const invalidResponse = await postJson(origin, "/api/settings", {
    aimSettings: { ...aimSettings, headPull: 150 },
  }, { Cookie: cookie });
  assert.equal(invalidResponse.status, 400);

  const secondSignup = await postJson(origin, "/api/register", {
    username: "AimBravo",
    password: "AimAssist!2027",
  });
  const secondCookie = secondSignup.headers.get("set-cookie").split(";", 1)[0];
  const secondSettings = await fetch(`${origin}/api/settings`, { headers: { Cookie: secondCookie } });
  assert.deepEqual((await secondSettings.json()).aimSettings, {
    cameraSensitivity: 65,
    aimAssist: 75,
    headPull: 35,
    aimLock: 80,
    aimSmoothing: 70,
  });

  const stored = JSON.parse(await readFile(path.join(dataDir, "accounts.json"), "utf8"));
  assert.deepEqual(stored.accounts[0].aimSettings, aimSettings);
  assert.equal(stored.accounts[1].aimSettings, undefined);
});
