import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js";
import {
  createProfileBackup,
  parseProfileBackup,
  PROFILE_BACKUP_MAX_SIZE,
  validateProfileBackup,
} from "./profile-backup.js";

const MOBILE_MODE = new URLSearchParams(location.search).get("mobile") === "1";
const canvas = document.querySelector("#game");
const mapCanvas = document.querySelector("#map");
const mapCtx = mapCanvas.getContext("2d");
const $ = (selector) => document.querySelector(selector);
const ui = {
  hud: $("#hud"),
  zoneStatus: $("#zone-status"),
  zoneTimer: $("#zone-timer"),
  objective: $("#objective"),
  mapLabel: $("#map-label"),
  mapCode: $("#minimap-label"),
  roundLabel: $("#round-label"),
  wave: $("#wave"),
  enemyCount: $("#enemy-count"),
  health: $("#health-text"),
  healthBar: $("#health-bar"),
  shieldText: $("#shield-text"),
  shieldBar: $("#shield-bar"),
  ammo: $("#ammo"),
  reserve: $("#reserve"),
  weaponType: $("#weapon-type"),
  weaponName: $("#weapon-name"),
  weaponLevel: $("#weapon-level"),
  reloadBar: $("#reload-bar"),
  pickupPrompt: $("#pickup-prompt"),
  pickupName: $("#pickup-name"),
  hitMarker: $("#hit-marker"),
  coverHint: $("#cover-hint"),
  shieldHint: $("#shield-hint"),
  damage: $("#damage-vignette"),
  killfeed: $("#killfeed"),
  toast: $("#toast"),
  crosshair: $("#crosshair"),
  scanOverlay: $("#scan-overlay"),
  onlinePlayerTags: $("#online-player-tags"),
  scanChip: $("#scan-chip"),
  scanStatus: $("#scan-status"),
  specialChip: $("#special-chip"),
  specialStatus: $("#special-status"),
  evolveChip: $("#evolve-chip"),
  evolveStatus: $("#evolve-status"),
  markChip: $("#mark-chip"),
  markStatus: $("#mark-status"),
  breachChip: $("#breach-chip"),
  breachStatus: $("#breach-status"),
};

const GRAPHICS_SETTINGS_KEY = "operation-neon-graphics";
const AIM_SETTINGS_KEY = "operation-neon-aim-settings";
const DEFAULT_AIM_SETTINGS = Object.freeze({ cameraSensitivity: 65, aimAssist: 75, headPull: 35, aimLock: 80, aimSmoothing: 70 });
function sanitizeAimSettings(value) {
  return Object.fromEntries(Object.entries(DEFAULT_AIM_SETTINGS).map(([key, fallback]) => [
    key, Number.isFinite(value?.[key]) ? Math.round(THREE.MathUtils.clamp(value[key], 0, 100)) : fallback,
  ]));
}
function loadAimSettings() {
  try { return sanitizeAimSettings(JSON.parse(localStorage.getItem(AIM_SETTINGS_KEY) ?? "null")); }
  catch { return { ...DEFAULT_AIM_SETTINGS }; }
}
let aimSettings = loadAimSettings();
let aimSettingsAccountId = null;
const MOBILE_MODE_GAME = new URLSearchParams(location.search).get("mobile") === "1";
const GRAPHICS_PROFILES = {
  performance: { maxPixelRatio: 0.7, shadows: false },
  balanced: { maxPixelRatio: 1.2, shadows: true },
  high: { maxPixelRatio: 1.75, shadows: true },
};
function loadGraphicsSettings() {
  const fallback = { quality: "balanced", fpsLimit: 60 };
  try {
    const saved = JSON.parse(localStorage.getItem(GRAPHICS_SETTINGS_KEY) ?? "null");
    return {
      quality: Object.hasOwn(GRAPHICS_PROFILES, saved?.quality) ? saved.quality : fallback.quality,
      fpsLimit: [0, 30, 60].includes(saved?.fpsLimit) ? saved.fpsLimit : fallback.fpsLimit,
    };
  } catch (error) {
    console.error("Não foi possível carregar as configurações gráficas.", error);
    return fallback;
  }
}
const graphicsSettings = loadGraphicsSettings();
let lastFrameTimestamp = 0;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE_MODE_GAME, powerPreference: "high-performance" });
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
function applyGraphicsSettings() {
  const profile = MOBILE_MODE_GAME ? GRAPHICS_PROFILES.performance : GRAPHICS_PROFILES[graphicsSettings.quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = MOBILE_MODE_GAME ? false : profile.shadows;
  lastFrameTimestamp = 0;
}
applyGraphicsSettings();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, 0.1, 140);
const aimLookTarget = new THREE.PerspectiveCamera();
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock();
const worldGroup = new THREE.Group();
scene.add(worldGroup);

const outfitColors = {
  urban: { cloth: 0x627b71, vest: 0x3d5148, trim: 0x69dce1, helmet: 0x7d9082 },
  desert: { cloth: 0x9a835d, vest: 0x66543a, trim: 0xe8c27d, helmet: 0xb09a6f },
  forest: { cloth: 0x49634c, vest: 0x293e32, trim: 0x8bc68e, helmet: 0x677c5d },
  ember: { cloth: 0xa84b35, vest: 0x523837, trim: 0xffc15e, helmet: 0xe77b51 },
  arctic: { cloth: 0x78939b, vest: 0x465d68, trim: 0x73ddff, helmet: 0xc9e2dd },
};
const SHOOTER_RANKS = [
  { name: "BRONZE", xp: 0 },
  { name: "FERRO", xp: 150 },
  { name: "OURO", xp: 400 },
  { name: "PLATINA", xp: 800 },
  { name: "DIAMANTE", xp: 1400 },
  { name: "MESTRE", xp: 2200 },
  { name: "PROFISSIONAL", xp: 3500 },
];
const MARKSMAN_SHIRT_POINTS = SHOOTER_RANKS[2].xp;
const clothingCatalog = {
  top: {
    uniform: { name: "Uniforme atual", type: "uniform" },
    casual: { name: "Moletom casual", type: "casual", cloth: 0x52677a, vest: 0x344653, plate: 0x475f6e, trim: 0xd8bd83, hood: true },
    street: { name: "Jaqueta urbana", type: "casual", cloth: 0x386875, vest: 0x254751, plate: 0x467c83, trim: 0x75eeef },
    tee: { name: "Camiseta de campo", type: "casual", cloth: 0x9b6b4c, vest: 0x554536, plate: 0x554536, trim: 0xe9c58b },
    bomber: { name: "Jaqueta bomber", type: "casual", cloth: 0x80504e, vest: 0x503a40, plate: 0x503a40, trim: 0xe5a466 },
    marksman: { name: "Camisa de Patente", type: "casual", cloth: 0x334c54, vest: 0x26373e, plate: 0x26373e, trim: 0xf0c657, rankPatch: true },
    ember: { name: "Jaqueta brasa", cloth: 0xa84b35, vest: 0x523837, plate: 0x74443a, trim: 0xffc15e },
    neon: { name: "Jaqueta neon", cloth: 0x60428a, vest: 0x392c58, plate: 0x554080, trim: 0x85e9ff },
    astral: { name: "Jaqueta astral", type: "casual", cloth: 0x493282, vest: 0x281e50, plate: 0x6a4fb5, trim: 0xf2d477, hood: true, glow: true },
    boreal: { name: "Jaqueta boreal", type: "casual", cloth: 0x708d94, vest: 0x364b56, plate: 0x526d7d, trim: 0x9de8ef, hood: true },
    redline: { name: "Jaqueta linha rubra", type: "casual", cloth: 0x853b3c, vest: 0x482b34, plate: 0x69323a, trim: 0xffb05e },
  },
  pants: {
    uniform: { name: "Calça do uniforme", type: "uniform" },
    cargo: { name: "Calça cargo", cloth: 0x52623e, knee: 0x718354, trim: 0xa1c76b },
    jeans: { name: "Jeans urbano", cloth: 0x394d70, knee: 0x52698b, trim: 0x9bb7d5 },
    joggers: { name: "Calça jogger", cloth: 0x353b43, knee: 0x515963, trim: 0xd6a969 },
    frost: { name: "Calça geada", cloth: 0x607880, knee: 0xa4ced9, trim: 0x73ddff },
    astral: { name: "Calça astral", cloth: 0x493282, knee: 0x8c62dc, trim: 0xf2d477 },
    boreal: { name: "Calça boreal", cloth: 0x526c78, knee: 0xa2d8dc, trim: 0x9de8ef },
    redline: { name: "Calça linha rubra", cloth: 0x562f36, knee: 0x9a4549, trim: 0xffb05e },
  },
  head: {
    none: { name: "Sem acessório", type: "none" },
    helmet: { name: "Capacete tático", type: "helmet" },
    cap: { name: "Boina de campo", type: "cap", color: 0xb08a54, brim: 0x594a35 },
    visor: { name: "Visor neon", type: "visor", color: 0x395d64, trim: 0x47cbd6 },
    astral: { name: "Elmo astral", type: "astral", color: 0x493282, trim: 0xf2d477 },
    boreal: { name: "Capacete boreal", type: "helmet", color: 0x718c94, trim: 0x9de8ef },
    redline: { name: "Visor rubro", type: "visor", color: 0x71333e, trim: 0xffb05e },
  },
  hair: {
    short: { name: "Corte curto", color: 0x342c28, style: "short" },
    fade: { name: "Degradê", color: 0x272322, style: "fade" },
    curls: { name: "Cachos", color: 0x30231f, style: "curls" },
    long: { name: "Rabo de cavalo", color: 0x593a2c, style: "long" },
    astral: { name: "Cabelo cometa", color: 0x9168d6, style: "long" },
  },
};
const defaultOwnedClothing = {
  top: ["uniform", "casual", "street", "tee", "bomber"],
  pants: ["uniform", "cargo", "jeans", "joggers"],
  head: ["none", "helmet", "cap"],
  hair: ["short", "fade", "curls", "long"],
};
const passTracks = [
  {
    id: "tactical",
    name: "OPERAÇÃO TÁTICA",
    description: "Recompensas de campo: moedas e equipamentos para seu operador.",
    repeatable: true,
    rewards: [{ coins: 50 }],
  },
  {
    id: "neon",
    name: "FESTIVAL NEON",
    description: "Uma trilha colorida com roupas exclusivas e créditos de operação.",
    rewards: [
      { coins: 50 },
      { unlock: { slot: "top", item: "neon" } },
      { unlock: { slot: "top", item: "ember" } },
      { unlock: { slot: "pants", item: "frost" } },
      { unlock: { slot: "head", item: "visor" } },
    ],
  },
  {
    id: "legendary",
    name: "RELÍQUIA ASTRAL",
    description: "Trilha mítica de 12 níveis. Monte o conjunto e ganhe a raríssima Calça Astral no final.",
    rewards: [
      { coins: 75 },
      { coins: 100 },
      { coins: 150 },
      { coins: 175 },
      { coins: 200 },
      { unlock: { slot: "top", item: "astral" } },
      { unlock: { slot: "head", item: "astral" } },
      { unlock: { slot: "hair", item: "astral" } },
      { weaponSkin: "starfall" },
      { coins: 250 },
      { weaponSkin: "astral" },
      { unlock: { slot: "pants", item: "astral" } },
    ],
  },
  {
    id: "boreal",
    name: "BASTIÃO BOREAL",
    description: "Equipamento polar e acabamento congelado para quem domina a estação.",
    rewards: [
      { coins: 75 },
      { unlock: { slot: "top", item: "boreal" } },
      { coins: 100 },
      { unlock: { slot: "pants", item: "boreal" } },
      { weaponSkin: "boreal" },
      { coins: 150 },
      { unlock: { slot: "head", item: "boreal" } },
      { coins: 200 },
    ],
  },
  {
    id: "redline",
    name: "FRONTEIRA RUBRA",
    description: "Uma coleção de assalto com roupa de campo e acabamentos em brasa.",
    rewards: [
      { coins: 75 },
      { unlock: { slot: "top", item: "redline" } },
      { coins: 100 },
      { unlock: { slot: "pants", item: "redline" } },
      { weaponSkin: "redline" },
      { coins: 150 },
      { unlock: { slot: "head", item: "redline" } },
      { coins: 200 },
    ],
  },
];
const OPERATOR_CATALOG = {
  vanguard: { name: "VANGUARD", role: "DEFESA", passive: "Escudo regenera mais rápido.", ability: "PULSO DE ESCUDO", abilityDescription: "Restaura o escudo e concede proteção breve.", abilityCooldown: 24, accent: 0x66e4ed, moveSpeed: 5.2, shieldDrain: 18, shieldRegen: 15 },
  scout: { name: "NOVA", role: "BATEDORA", passive: "Mais mobilidade e radar ampliado.", ability: "PULSO DE RECON", abilityDescription: "Revela inimigos próximos através de obstáculos.", abilityCooldown: 20, accent: 0x9eea81, moveSpeed: 6, shieldDrain: 22, shieldRegen: 11, scanDuration: 8, scanCooldown: 12 },
  medic: { name: "LUMA", role: "MÉDICA", passive: "Recupera vida ao eliminar inimigos.", ability: "INJEÇÃO MÉDICA", abilityDescription: "Recupera uma parte da sua vida.", abilityCooldown: 26, accent: 0xff93ad, moveSpeed: 5.2, shieldDrain: 22, shieldRegen: 11, killHeal: 20 },
  striker: { name: "KAI", role: "ASSALTO", passive: "Headshots causam dano extra.", ability: "AVANÇO TÁTICO", abilityDescription: "Avança com proteção; a KAI-9 fica mais rápida e forte durante o impulso.", abilityCooldown: 21, accent: 0xffc15e, moveSpeed: 5.5, shieldDrain: 22, shieldRegen: 11, headshotMultiplier: 1.2 },
};
const skinPrices = { ember: 150, arctic: 250 };
const baseSkins = ["urban", "desert", "forest"];
const clothingPrices = {
  top: { ember: 150, neon: 180 },
  pants: { frost: 210 },
  head: { visor: 120 },
};
const WEAPON_SKIN_CATALOG = {
  standard: { name: "PADRÃO", price: 0, body: 0x64716e, accent: 0xb5c5bd },
  pulse: { name: "PULSO NEON", price: 180, body: 0x245768, accent: 0x56e5ed },
  ember: { name: "BRASA", price: 220, body: 0x583a33, accent: 0xff9560 },
  prism: { name: "PRISMA", price: 300, body: 0x43355f, accent: 0xc98dff },
  starfall: { name: "CHUVA ESTELAR", price: 0, passOnly: true, body: 0x493282, accent: 0xf2d477 },
  astral: { name: "FENDA ASTRAL", price: 0, passOnly: true, body: 0x281e50, accent: 0xc7a3ff },
  boreal: { name: "GELO BOREAL", price: 0, passOnly: true, body: 0x3e6573, accent: 0x9de8ef },
  redline: { name: "LINHA RUBRA", price: 0, passOnly: true, body: 0x562f36, accent: 0xffb05e },
};
const profileStorageKey = "operation-neon-profile";
function cleanUsername(value) {
  return String(value ?? "").replace(/[^a-zA-Z0-9 _-]/g, "").trim().slice(0, 18) || "VANGUARD";
}
function loadProfile() {
  const fallback = {
    username: "VANGUARD",
    coins: 0,
    xp: 0,
    rankPoints: 0,
    claimedPassTier: 0,
    ownedSkins: [...baseSkins],
    selectedSkin: "urban",
    ownedWeaponSkins: ["standard"],
    equippedWeaponSkin: "standard",
    ownedClothing: Object.fromEntries(Object.entries(defaultOwnedClothing).map(([slot, items]) => [slot, [...items]])),
    equippedClothing: { top: "uniform", pants: "uniform", head: "helmet", hair: "short" },
    passProgress: Object.fromEntries(passTracks.map(({ id }) => [id, 0])),
    claimedPasses: Object.fromEntries(passTracks.map(({ id }) => [id, 0])),
    activePassId: "tactical",
    selectedOperator: "vanguard",
  };
  try {
    const stored = localStorage.getItem(profileStorageKey);
    if (!stored) return fallback;
    const saved = JSON.parse(stored);
    const owned = Array.isArray(saved.ownedSkins)
      ? [...baseSkins, ...saved.ownedSkins.filter((skin) => Object.hasOwn(outfitColors, skin))]
      : [...baseSkins];
    const xp = Number.isFinite(saved.xp) ? Math.max(0, Math.floor(saved.xp)) : 0;
    const rankPoints = Number.isFinite(saved.rankPoints)
      ? Math.max(0, Math.floor(saved.rankPoints))
      : 0;
    const ownedWeaponSkins = Array.isArray(saved.ownedWeaponSkins)
      ? [...new Set(["standard", ...saved.ownedWeaponSkins.filter((skin) => Object.hasOwn(WEAPON_SKIN_CATALOG, skin))])]
      : ["standard"];
    const equippedWeaponSkin = ownedWeaponSkins.includes(saved.equippedWeaponSkin) ? saved.equippedWeaponSkin : "standard";
    const savedPassProgress = saved.passProgress && typeof saved.passProgress === "object" ? saved.passProgress : {};
    const passProgress = Object.fromEntries(passTracks.map((pass) => {
      const { id } = pass;
      const progress = Number.isFinite(savedPassProgress[id])
        ? Math.max(0, Math.floor(savedPassProgress[id]))
        : id === "tactical" ? xp : 0;
      const progressLimit = pass.repeatable ? Number.MAX_SAFE_INTEGER : pass.rewards.length * 100;
      return [id, Math.min(progressLimit, progress)];
    }));
    const savedClaimedPasses = saved.claimedPasses && typeof saved.claimedPasses === "object" ? saved.claimedPasses : {};
    const legacyClaimedTier = Number.isFinite(saved.claimedPassTier) ? Math.max(0, Math.floor(saved.claimedPassTier)) : 0;
    const claimedPasses = Object.fromEntries(passTracks.map(({ id, rewards }) => {
      const claimed = Number.isFinite(savedClaimedPasses[id])
        ? Math.max(0, Math.floor(savedClaimedPasses[id]))
        : id === "tactical" ? legacyClaimedTier : 0;
      const earned = Math.floor(passProgress[id] / 100);
      return [id, Math.min(id === "tactical" ? earned : rewards.length, earned, claimed)];
    }));
    const savedOwnedClothing = saved.ownedClothing && typeof saved.ownedClothing === "object" ? saved.ownedClothing : {};
    const ownedClothing = Object.fromEntries(Object.entries(clothingCatalog).map(([slot, items]) => {
      const savedItems = Array.isArray(savedOwnedClothing[slot])
        ? savedOwnedClothing[slot].filter((item) => Object.hasOwn(items, item))
        : [];
      return [slot, [...new Set([...defaultOwnedClothing[slot], ...savedItems])]];
    }));
    if (rankPoints >= MARKSMAN_SHIRT_POINTS) {
      if (!ownedClothing.top.includes("marksman")) ownedClothing.top.push("marksman");
    } else {
      ownedClothing.top = ownedClothing.top.filter((item) => item !== "marksman");
    }
    const savedEquippedClothing = saved.equippedClothing && typeof saved.equippedClothing === "object" ? saved.equippedClothing : {};
    const equippedClothing = Object.fromEntries(Object.keys(clothingCatalog).map((slot) => {
      const item = savedEquippedClothing[slot];
      return [slot, ownedClothing[slot].includes(item) ? item : defaultOwnedClothing[slot][0]];
    }));
    return {
      username: cleanUsername(saved.username),
      coins: Number.isFinite(saved.coins) ? Math.max(0, Math.floor(saved.coins)) : 0,
      xp,
      rankPoints,
      claimedPassTier: legacyClaimedTier,
      ownedSkins: [...new Set(owned)],
      selectedSkin: owned.includes(saved.selectedSkin) ? saved.selectedSkin : "urban",
      ownedWeaponSkins,
      equippedWeaponSkin,
      ownedClothing,
      equippedClothing,
      passProgress,
      claimedPasses,
      activePassId: passTracks.some(({ id }) => id === saved.activePassId) ? saved.activePassId : "tactical",
      selectedOperator: Object.hasOwn(OPERATOR_CATALOG, saved.selectedOperator) ? saved.selectedOperator : "vanguard",
    };
  } catch (error) {
    console.error("Não foi possível carregar o perfil salvo.", error);
    return fallback;
  }
}
const profile = loadProfile();
const WEAPONS = [
  { id: "mx15", name: "MX15", type: "ARMA DE CURTO ALCANCE", magazine: 15, reserve: 200, damage: 34, headshot: 82, interval: 125, reload: 1.15, range: 32, spread: 0.003, pellets: 1 },
  {
    id: "xr16", name: "XR-16", type: "FUZIL DE ASSALTO", magazine: 30, reserve: 120, damage: 38, headshot: 100, interval: 115, reload: 1.35, range: 85, spread: 0.0015, pellets: 1,
    evolution: {
      2: { damage: 44, headshot: 112, interval: 102, spread: 0.0013 },
      3: { damage: 50, headshot: 126, interval: 94, spread: 0.001 },
    },
  },
  { id: "viper", name: "VIPER-9", type: "SUBMETRALHADORA", magazine: 36, reserve: 144, damage: 24, headshot: 52, interval: 88, reload: 1.2, range: 62, spread: 0.004, pellets: 1 },
  { id: "breaker", name: "BREAKER-12", type: "ESCOPETA", magazine: 8, reserve: 48, damage: 12, headshot: 18, interval: 720, reload: 1.7, range: 30, spread: 0.075, pellets: 7 },
  {
    id: "sentinel", name: "SENTINEL", type: "FUZIL DE PRECISÃO", magazine: 12, reserve: 60, damage: 72, headshot: 150, interval: 460, reload: 1.6, range: 110, spread: 0.0004, pellets: 1,
    evolution: {
      2: { damage: 82, headshot: 170, interval: 430 },
      3: { damage: 96, headshot: 195, interval: 400 },
    },
  },
  { id: "mammoth", name: "MAMUTE", type: "METRALHADORA LEVE", magazine: 60, reserve: 240, damage: 28, headshot: 64, interval: 125, reload: 2.1, range: 72, spread: 0.009, pellets: 1 },
  {
    id: "v12", name: "12 GAUGE", type: "ESPINGARDA EVOLUTIVA", magazine: 8, reserve: 48, damage: 14, headshot: 21, interval: 620, reload: 1.55, range: 28, spread: 0.045, pellets: 8, evolutionName: "V12",
    evolution: {
      2: { name: "12 GAUGE II", damage: 16, headshot: 24, interval: 500, spread: 0.035 },
      3: { name: "V12", damage: 18, headshot: 28, interval: 360, spread: 0.025, pellets: 9 },
    },
  },
  { id: "kai9", name: "KAI-9 RUSH", type: "SMG DE ASSALTO", magazine: 36, reserve: 180, damage: 27, headshot: 62, interval: 78, reload: 1.1, range: 46, spread: 0.012, pellets: 1 },
];
const STARTING_WEAPON_INDEX = 0;
const MAX_WEAPONS = 6;
const WEAPON_EVOLUTION_KILLS = [2, 6];
const KAI_RUSH_WEAPON_INDEX = 7;
const MAP_CATALOG = {
  city: { name: "ILHA NEON", code: "DZ-04", landmark: "DISTRITO NEON" },
  desert: { name: "ILHA DO POSTO", code: "IL-09", landmark: "POSTO FRONTEIRA" },
  forest: { name: "MATA SOMBRIA", code: "MT-11", landmark: "SANTUÁRIO VERDE" },
  harbor: { name: "PORTO CELESTE", code: "PC-07", landmark: "DOCA CELESTE" },
  arctic: { name: "BASE GLACIAL", code: "BG-03", landmark: "ESTAÇÃO BOREAL" },
};
const MAP_PALETTES = {
  city: { sky: 0x83c6cb, fog: 0x9bc7a3, ocean: 0x2d8192, beach: 0xe6d09a, ground: 0x76967a, inner: 0x566f4f, hemiSky: 0xe4f6df, hemiGround: 0x425d46, sun: 0xffe6ad },
  desert: { sky: 0x9bcbd8, fog: 0xb9c6a5, ocean: 0x357d91, beach: 0xd4bd85, ground: 0xc4a767, inner: 0x9b8967, hemiSky: 0xf3e7c7, hemiGround: 0x75603c, sun: 0xffd69a },
  forest: { sky: 0x8dbcb1, fog: 0x8caa86, ocean: 0x286a73, beach: 0xb8a77c, ground: 0x527648, inner: 0x3f603c, hemiSky: 0xd9efd1, hemiGround: 0x354c36, sun: 0xf4e7b5 },
  harbor: { sky: 0x8ec9db, fog: 0x9abdb8, ocean: 0x246e86, beach: 0xd7c59a, ground: 0x738a78, inner: 0x526e5f, hemiSky: 0xe4f4e7, hemiGround: 0x435b50, sun: 0xffdfaa },
  arctic: { sky: 0xb4d8e6, fog: 0xaac6ce, ocean: 0x2d7189, beach: 0xd9e4dc, ground: 0xa9c4c6, inner: 0x83a6a8, hemiSky: 0xecf7ff, hemiGround: 0x536e76, sun: 0xe5f2ff },
};
const MAP_SIZE = 480;
const ISLAND_RADIUS = 220;
const MAP_LIMIT = ISLAND_RADIUS - 1.3;
const groundTextureCache = new Map();
const structureTextureCache = new Map();
let activeStructureTexture = null;
const BR_ZONE_RADII = [198, 165, 136, 108, 80, 56, 35, 18];
const state = {
  map: "city",
  mapChoice: "city",
  gameMode: "squad",
  online: false,
  onlinePlayerId: null,
  onlineSpawn: null,
  onlineInputElapsed: 0,
  onlineInputSequence: 0,
  onlineJumpRequested: false,
  onlineReloadRequested: false,
  onlineDead: false,
  outfit: profile.selectedSkin,
  running: false,
  paused: false,
  gameOver: false,
  wave: 1,
  zoneCenterX: 0,
  zoneCenterZ: 0,
  zoneRadius: 0,
  zoneStage: 0,
  zoneTimer: 90,
  zoneDamageTimer: 1,
  zoneOutside: false,
  zoneMesh: null,
  health: 100,
  weaponIndex: STARTING_WEAPON_INDEX,
  ownedWeapons: new Set([STARTING_WEAPON_INDEX]),
  ammo: WEAPONS.map(({ magazine, reserve }, index) => index === STARTING_WEAPON_INDEX
    ? { magazine, reserve }
    : { magazine: 0, reserve: 0 }),
  weaponLevels: WEAPONS.map(() => 1),
  weaponKills: WEAPONS.map(() => 0),
  shield: 100,
  shieldActive: false,
  reload: 0,
  fireCooldown: 0,
  invulnerable: 0,
  dodge: 0,
  dodgeCooldown: 0,
  jumpHeight: 0,
  jumpVelocity: 0,
  scanTimer: 0,
  scanCooldown: 0,
  markTimer: 0,
  markedEnemy: null,
  breachCooldown: 0,
  specialCooldown: 0,
  dropActive: false,
  dropAltitude: 0,
  airDropTimer: 14,
  crouchToggled: false,
  dashRemaining: 0,
  aimTarget: null,
  aimLockActive: false,
  aiming: false,
  targetScanTimer: 0,
  yaw: 0,
  pitch: -0.05,
  touchMoveX: 0,
  touchMoveZ: 0,
  mouseDown: false,
  inCover: false,
  toastTimer: 0,
};

function getWeaponStats(index) {
  const weapon = WEAPONS[index];
  if (!weapon) return undefined;
  let stats = weapon;
  if (weapon.evolution) {
    const level = state.weaponLevels[index] ?? 1;
    const upgrade = weapon.evolution[level];
    if (upgrade) {
      stats = {
        ...weapon,
        ...upgrade,
        name: upgrade.name ?? (level === 3 ? weapon.evolutionName ?? weapon.name : weapon.name),
      };
    }
  }
  if (index === KAI_RUSH_WEAPON_INDEX && profile.selectedOperator === "striker" && state.dashRemaining > 0) {
    return { ...stats, damage: Math.round(stats.damage * 1.2), interval: Math.round(stats.interval * 0.88) };
  }
  return stats;
}

const keys = new Set();
const enemies = [];
const allies = [];
const coverMeshes = [];
const coverBounds = [];
const breakableWalls = [];
const tracers = [];
const weaponPickups = [];
const targetMeshes = [];
const onlinePlayers = new Map();
const clockTarget = new THREE.Vector3();
const cameraOffset = new THREE.Vector3();
const forwardVector = new THREE.Vector3();
const rightVector = new THREE.Vector3();
const dashVector = new THREE.Vector3();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.05);
const rayOrigin = new THREE.Vector3();
const squadMarkerWorld = new THREE.Vector3();
const squadMarkerProjected = new THREE.Vector3();
let player;
let playerParts;
let playerSquadNode = null;
let playerMixer = null;
let selectedOutfit = outfitColors[state.outfit];
let hitMarkerTimer = 0;
let damageTimer = 0;
let lastShotAt = 0;
let toastHideTimer = 0;
let lastMouseX = null;
let lastMouseY = null;
let nearbyWeaponPickup = null;
let insertionPlane = null;
let planeFlightTime = 0;

const material = (color, roughness = 0.82, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function makeFabricMaterial() {
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = 128;
  colorCanvas.height = 128;
  const colorContext = colorCanvas.getContext("2d");
  colorContext.fillStyle = "#d8d8d8";
  colorContext.fillRect(0, 0, 128, 128);
  colorContext.strokeStyle = "rgba(255,255,255,.28)";
  colorContext.lineWidth = 1;
  for (let offset = -128; offset < 256; offset += 6) {
    colorContext.beginPath();
    colorContext.moveTo(offset, 0);
    colorContext.lineTo(offset + 128, 128);
    colorContext.stroke();
  }
  colorContext.strokeStyle = "rgba(0,0,0,.12)";
  for (let offset = -128; offset < 256; offset += 6) {
    colorContext.beginPath();
    colorContext.moveTo(offset, 128);
    colorContext.lineTo(offset + 128, 0);
    colorContext.stroke();
  }
  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(2, 2);

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bumpContext = bumpCanvas.getContext("2d");
  bumpContext.fillStyle = "#808080";
  bumpContext.fillRect(0, 0, 128, 128);
  bumpContext.strokeStyle = "#b0b0b0";
  bumpContext.lineWidth = 1;
  for (let offset = -128; offset < 256; offset += 6) {
    bumpContext.beginPath();
    bumpContext.moveTo(offset, 0);
    bumpContext.lineTo(offset + 128, 128);
    bumpContext.stroke();
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  return { map: colorMap, bumpMap, bumpScale: 0.012 };
}
const fabricMaterial = makeFabricMaterial();

function saveProfile() {
  try {
    localStorage.setItem(profileStorageKey, JSON.stringify(profile));
  } catch (error) {
    console.error("Não foi possível salvar o perfil do operador.", error);
    showToast("PERFIL NÃO SALVO · ARMAZENAMENTO INDISPONÍVEL");
  }
}

function updateProfileUI() {
  const operator = OPERATOR_CATALOG[profile.selectedOperator] ?? OPERATOR_CATALOG.vanguard;
  $("#operator-name").textContent = profile.username;
  $("#operator-hud-name").firstChild.textContent = `${operator.name} `;
  $("#lobby-name").textContent = profile.username;
  $("#lobby-operator-title").textContent = operator.name;
  $("#character-role").textContent = operator.role;
  $("#character-portrait b").textContent = operator.name[0];
  $("#character-portrait").style.setProperty("--operator-accent", `#${operator.accent.toString(16).padStart(6, "0")}`);
  $("#character-ability-name").textContent = operator.ability;
  $("#character-ability-description").textContent = operator.abilityDescription;
  $("#username-input").value = profile.username;
  $("#equipped-skin-label").textContent = {
    urban: "FANTASMA",
    desert: "AREIA",
    forest: "VÉRTICE",
    ember: "BRASA",
    arctic: "GEADA",
  }[state.outfit] ?? "FANTASMA";
  $("#coin-count").textContent = profile.coins;
  $("#locker-coins").textContent = profile.coins;
  document.querySelectorAll(".operator-option, .character-option").forEach((button) => {
    button.classList.toggle("active", button.dataset.operator === profile.selectedOperator);
  });
  document.querySelectorAll(".mode-option").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === state.gameMode);
  });
  $(".rank").firstChild.textContent = `${operator.name} `;
  $("#special-name").textContent = operator.ability;
  $("#special-name").setAttribute("title", operator.abilityDescription);
  $(".operator-icon").style.setProperty("--operator-accent", `#${operator.accent.toString(16).padStart(6, "0")}`);
  applyOperatorVisual();
  updateSpecialHUD();
  updateBattlePassUI();
  updateWardrobeUI();
  updateShooterRankUI();
  updateWeaponSkinStoreUI();

  document.querySelectorAll(".store-action").forEach((button) => {
    const skin = button.dataset.skin;
    const owned = profile.ownedSkins.includes(skin);
    button.textContent = owned
      ? state.outfit === skin ? "EQUIPADO" : "EQUIPAR"
      : `COMPRAR · ${skinPrices[skin]} ◈`;
    button.classList.toggle("equipped", owned && state.outfit === skin);
  });
  document.querySelectorAll(".outfit-option").forEach((button) => {
    button.classList.toggle("selected", button.dataset.outfit === state.outfit);
  });
}

function getShooterRank(xp) {
  let rankIndex = 0;
  for (let index = 1; index < SHOOTER_RANKS.length; index++) {
    if (xp < SHOOTER_RANKS[index].xp) break;
    rankIndex = index;
  }
  const current = SHOOTER_RANKS[rankIndex];
  const next = SHOOTER_RANKS[rankIndex + 1] ?? null;
  return {
    current,
    next,
    progress: next
      ? ((xp - current.xp) / (next.xp - current.xp)) * 100
      : 100,
  };
}

function updateShooterRankUI() {
  const { current, next, progress } = getShooterRank(profile.rankPoints);
  $("#shooter-special-rank").hidden = !/^copilot$/i.test(profile.username);
  $("#shooter-rank-name").textContent = current.name;
  const rankIcon = $("#shooter-rank-icon");
  const rankId = current.name.toLowerCase();
  rankIcon.src = `assets/ranks/${rankId}.svg`;
  rankIcon.alt = `Insígnia de patente ${current.name}`;
  $("#shooter-rank-xp").textContent = String(profile.rankPoints);
  $("#shooter-rank-progress").style.width = `${progress}%`;
  $("#shooter-rank-next").textContent = next
    ? `${next.xp - profile.rankPoints} PTS PARA ${next.name}`
    : "PATENTE MÁXIMA";
}

function updateGraphicsSettingsUI() {
  $("#graphics-quality").value = graphicsSettings.quality;
  $("#fps-limit").value = String(graphicsSettings.fpsLimit);
  $("#settings-status").textContent = `Perfil ${{
    performance: "Desempenho",
    balanced: "Equilibrado",
    high: "Alto",
  }[graphicsSettings.quality]} · ${graphicsSettings.fpsLimit ? `${graphicsSettings.fpsLimit} FPS` : "FPS sem limite"}.`;
}
function updateAimSettingsUI() {
  for (const [key, id] of Object.entries({
    cameraSensitivity: "camera-sensitivity",
    aimAssist: "aim-assist",
    headPull: "head-pull",
    aimLock: "aim-lock",
    aimSmoothing: "aim-smoothing",
  })) {
    const input = document.getElementById(id);
    const output = document.getElementById(`${id}-value`);
    if (input) input.value = String(aimSettings[key]);
    if (output) output.value = String(aimSettings[key]);
  }
}
function applyAimSettings(value, accountId = null) {
  aimSettings = sanitizeAimSettings(value);
  aimSettingsAccountId = accountId;
  try { localStorage.setItem(AIM_SETTINGS_KEY, JSON.stringify(aimSettings)); } catch {}
  updateAimSettingsUI();
}
async function saveAimSettings() {
  aimSettings = sanitizeAimSettings({
    cameraSensitivity: Number($("#camera-sensitivity").value),
    aimAssist: Number($("#aim-assist").value),
    headPull: Number($("#head-pull").value),
    aimLock: Number($("#aim-lock").value),
    aimSmoothing: Number($("#aim-smoothing").value),
  });
  updateAimSettingsUI();
  try { localStorage.setItem(AIM_SETTINGS_KEY, JSON.stringify(aimSettings)); } catch {}
  if (!aimSettingsAccountId) {
    $("#settings-status").textContent = "Sensi salva neste dispositivo. Entre na conta para sincronizar.";
    return;
  }
  try {
    const response = await fetch("/api/settings", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aimSettings }),
    });
    if (!response.ok) throw new Error("Não foi possível sincronizar a sensi.");
    $("#settings-status").textContent = "Sensi salva na sua conta e neste dispositivo.";
  } catch {
    $("#settings-status").textContent = "Sensi salva neste dispositivo; sincronização da conta indisponível.";
  }
}

function saveGraphicsSettings() {
  const quality = $("#graphics-quality").value;
  const fpsLimit = Number($("#fps-limit").value);
  if (!Object.hasOwn(GRAPHICS_PROFILES, quality) || ![0, 30, 60].includes(fpsLimit)) {
    throw new Error("Configuração gráfica inválida.");
  }
  graphicsSettings.quality = quality;
  graphicsSettings.fpsLimit = fpsLimit;
  applyGraphicsSettings();
  updateGraphicsSettingsUI();
  try {
    localStorage.setItem(GRAPHICS_SETTINGS_KEY, JSON.stringify(graphicsSettings));
  } catch (error) {
    console.error("Não foi possível salvar as configurações gráficas.", error);
    $("#settings-status").textContent = "Aplicadas nesta sessão, mas não salvas no navegador.";
    showToast("CONFIGURAÇÕES NÃO SALVAS");
  }
}

function applyOperatorVisual() {
  if (!playerParts) return;
  const accent = OPERATOR_CATALOG[profile.selectedOperator].accent;
  playerParts.parts.badge.material.color.setHex(accent);
  playerParts.parts.badge.material.emissive.setHex(accent);
  playerParts.parts.badge.material.emissiveIntensity = 0.3;
  playerParts.parts.helmetBand.material.color.setHex(accent);
  playerParts.parts.helmetBand.material.emissive.setHex(accent);
}

function awardXP(amount) {
  const activePass = profile.activePassId;
  const pass = passTracks.find(({ id }) => id === activePass) ?? passTracks[0];
  const previousTier = Math.floor(profile.passProgress[activePass] / 100);
  profile.xp += amount;
  const progressCap = pass.repeatable ? Number.MAX_SAFE_INTEGER : pass.rewards.length * 100;
  profile.passProgress[activePass] = Math.min(progressCap, profile.passProgress[activePass] + amount);
  const nextTier = Math.floor(profile.passProgress[activePass] / 100);
  saveProfile();
  updateProfileUI();
  if (nextTier > previousTier) showToast("NOVO NÍVEL NO PASSE · RECOMPENSA LIBERADA");
}

function updateBattlePassUI() {
  const pass = passTracks.find(({ id }) => id === profile.activePassId) ?? passTracks[0];
  const progress = profile.passProgress[pass.id];
  const tier = pass.repeatable ? Math.floor(progress / 100) : Math.min(pass.rewards.length, Math.floor(progress / 100));
  const claimed = profile.claimedPasses[pass.id];
  const claimable = Math.max(0, tier - claimed);
  const currentXP = !pass.repeatable && tier === pass.rewards.length ? 100 : progress % 100;
  const reward = getPassReward(pass, claimed);
  const rewardItem = reward.unlock ? clothingCatalog[reward.unlock.slot][reward.unlock.item] : null;
  const rewardWeaponSkin = reward.weaponSkin ? WEAPON_SKIN_CATALOG[reward.weaponSkin] : null;
  const completed = !pass.repeatable && claimed === pass.rewards.length;

  document.querySelectorAll(".pass-choice").forEach((button) => {
    button.classList.toggle("active", button.dataset.pass === pass.id);
  });
  $("#page-pass").classList.toggle("rare-track", pass.id === "legendary");
  $("#pass-description").textContent = pass.description;
  $("#pass-level").textContent = completed ? "MAX" : String(tier + 1).padStart(2, "0");
  $("#pass-xp").textContent = currentXP;
  $("#pass-progress").style.width = `${currentXP}%`;
  $("#pass-reward-name").textContent = completed
    ? "TRILHA CONCLUÍDA"
    : rewardItem ? rewardItem.name.toUpperCase()
      : rewardWeaponSkin ? rewardWeaponSkin.name
        : `NÍVEL ${claimed + 1} · MOEDAS`;
  $("#pass-reward-detail").textContent = completed
    ? "TODAS AS RECOMPENSAS FORAM RESGATADAS"
    : rewardItem
      ? `PEÇA EXCLUSIVA · ${reward.unlock.slot === "pants" ? "CALÇAS" : reward.unlock.slot === "head" ? "ACESSÓRIO" : "JAQUETA"}`
      : rewardWeaponSkin ? "ACABAMENTO VISUAL PARA ARMAS"
        : `${reward.coins} MOEDAS DE VANGUARD`;
  $("#pass-reward-icon").textContent = completed ? "✓" : rewardItem || rewardWeaponSkin ? "✦" : "◈";
  $("#pass-reward-value").textContent = completed ? "OK" : rewardItem ? "ITEM" : rewardWeaponSkin ? "SKIN" : `+${reward.coins}`;
  $("#claim-count").textContent = claimable ? `+${claimable}` : "0";
  $("#claim-label").textContent = claimable ? "RESGATAR RECOMPENSA" : completed ? "PASSE CONCLUÍDO" : "GANHE XP";
  $("#claim-reward").disabled = claimable === 0;
  $("#pass-note").textContent = claimable
    ? `${claimable} recompensa${claimable === 1 ? "" : "s"} disponível${claimable === 1 ? "" : "is"} para resgate.`
    : completed
      ? "Trilha concluída. Suas recompensas já foram resgatadas."
      : `Ganhe XP jogando com ${pass.name} selecionado para avançar.`;
}

function updateWardrobeUI() {
  const passHints = {
    "top:astral": "RELÍQUIA · NÍVEL 6",
    "pants:astral": "RELÍQUIA · NÍVEL 12",
    "head:astral": "RELÍQUIA · NÍVEL 7",
    "hair:astral": "RELÍQUIA · NÍVEL 8",
    "top:boreal": "BASTIÃO · NÍVEL 2",
    "pants:boreal": "BASTIÃO · NÍVEL 4",
    "head:boreal": "BASTIÃO · NÍVEL 7",
    "top:redline": "FRONTEIRA · NÍVEL 2",
    "pants:redline": "FRONTEIRA · NÍVEL 4",
    "head:redline": "FRONTEIRA · NÍVEL 7",
  };
  document.querySelectorAll(".gear-option").forEach((button) => {
    const { slot, item } = button.dataset;
    const owned = profile.ownedClothing[slot]?.includes(item) ?? false;
    const price = clothingPrices[slot]?.[item];
    const equipped = profile.equippedClothing[slot] === item;
    button.disabled = !owned && !price;
    button.classList.toggle("equipped", equipped);
    button.classList.toggle("locked", !owned);
    button.querySelector(".gear-state").textContent = equipped
      ? "EQUIPADO"
      : owned ? "EQUIPAR"
        : passHints[`${slot}:${item}`] ?? (item === "marksman" ? `PATENTE OURO · ${MARKSMAN_SHIRT_POINTS} PTS`
            : price ? `COMPRAR · ${price} ◈`
              : "DESBLOQUEIE NO PASSE");
  });
}

function updateWeaponSkinStoreUI() {
  document.querySelectorAll(".weapon-skin-action").forEach((button) => {
    const skinId = button.dataset.weaponSkin;
    const skin = WEAPON_SKIN_CATALOG[skinId];
    if (!skin) return;
    const owned = profile.ownedWeaponSkins.includes(skinId);
    button.disabled = !owned && (skin.passOnly || profile.coins < skin.price);
    button.textContent = owned
      ? profile.equippedWeaponSkin === skinId ? "EQUIPADA" : "EQUIPAR"
      : skin.passOnly ? "DISPONÍVEL NO PASSE" : `COMPRAR · ${skin.price} ◈`;
    button.classList.toggle("equipped", owned && profile.equippedWeaponSkin === skinId);
  });
}

function selectBattlePass(passId) {
  if (!passTracks.some(({ id }) => id === passId)) return;
  profile.activePassId = passId;
  saveProfile();
  updateProfileUI();
}

function selectOperator(operatorId) {
  if (!Object.hasOwn(OPERATOR_CATALOG, operatorId)) return;
  profile.selectedOperator = operatorId;
  saveProfile();
  updateProfileUI();
  showToast(`${OPERATOR_CATALOG[operatorId].name} · ${OPERATOR_CATALOG[operatorId].role}`);
}

function selectGameMode(mode) {
  if (!["battle-royale", "squad"].includes(mode) || mode === state.gameMode) return;
  state.gameMode = mode;
  buildWorld();
  updateProfileUI();
  showToast(mode === "squad" ? "MODO ESQUADRÃO · 4 VS 4" : "BATTLE ROYALE · 12 JOGADORES");
}

function equipClothing(slot, item) {
  if (!clothingCatalog[slot]?.[item]) return;
  if (!profile.ownedClothing[slot].includes(item)) {
    const price = clothingPrices[slot]?.[item];
    if (!price) return;
    if (profile.coins < price) {
      showToast("MOEDAS INSUFICIENTES · AVANCE NO PASSE DE BATALHA");
      return;
    }
    profile.coins -= price;
    profile.ownedClothing[slot].push(item);
  }
  profile.equippedClothing[slot] = item;
  if (slot === "hair" && !["none", "cap"].includes(clothingCatalog.head[profile.equippedClothing.head].type)) {
    profile.equippedClothing.head = "none";
  }
  applyOutfitColors();
  applyClothing();
  saveProfile();
  updateProfileUI();
  showToast(`${clothingCatalog[slot][item].name.toUpperCase()} EQUIPADO`);
}

function getPassReward(pass, tierIndex) {
  return pass.repeatable ? pass.rewards[0] : pass.rewards[Math.min(tierIndex, pass.rewards.length - 1)];
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  applyGraphicsSettings();
}
window.addEventListener("resize", resize);

function makeGroundTexture(map) {
  if (groundTextureCache.has(map)) return groundTextureCache.get(map);
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 256;
  textureCanvas.height = 256;
  const c = textureCanvas.getContext("2d");
  const groundColor = MAP_PALETTES[map].ground.toString(16).padStart(6, "0");
  c.fillStyle = `#${groundColor}`;
  c.fillRect(0, 0, 256, 256);
  const isDesert = map === "desert";
  for (let i = 0; i < 900; i++) {
    const tone = isDesert ? 75 + Math.random() * 55 : map === "arctic" ? 175 + Math.random() * 50 : 50 + Math.random() * 45;
    c.fillStyle = map === "forest"
      ? `rgba(${20 + Math.random() * 45},${55 + Math.random() * 55},${20 + Math.random() * 30},${Math.random() * 0.24})`
      : `rgba(${tone},${tone},${tone},${Math.random() * 0.13})`;
    const size = 1 + Math.random() * 4;
    if (map === "forest") {
      c.beginPath();
      c.ellipse(Math.random() * 256, Math.random() * 256, size * 2.2, size, Math.random(), 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillRect(Math.random() * 256, Math.random() * 256, size, size);
    }
  }
  if (map === "city") {
    c.strokeStyle = "rgba(12,18,17,.13)";
    c.lineWidth = 2;
    for (let n = 0; n < 256; n += 64) {
      c.beginPath(); c.moveTo(n, 0); c.lineTo(n, 256); c.stroke();
      c.beginPath(); c.moveTo(0, n); c.lineTo(256, n); c.stroke();
    }
  } else if (map === "harbor") {
    c.strokeStyle = "rgba(19,35,39,.2)";
    c.lineWidth = 3;
    for (let n = 0; n <= 256; n += 32) {
      c.beginPath(); c.moveTo(n, 0); c.lineTo(n, 256); c.stroke();
      c.beginPath(); c.moveTo(0, n); c.lineTo(256, n); c.stroke();
    }
    c.strokeStyle = "rgba(186,102,64,.18)";
    c.lineWidth = 1;
    for (let n = 14; n < 256; n += 48) {
      c.beginPath(); c.moveTo(n, 0); c.lineTo(n - 8, 256); c.stroke();
    }
  } else if (map === "desert") {
    c.strokeStyle = "rgba(111,82,43,.2)";
    c.lineWidth = 1.4;
    for (let row = 10; row < 256; row += 25) {
      c.beginPath();
      c.moveTo(0, row);
      c.bezierCurveTo(68, row - 9, 178, row + 12, 256, row - 5);
      c.stroke();
    }
  } else if (map === "arctic") {
    c.strokeStyle = "rgba(63,108,119,.28)";
    c.lineWidth = 1.4;
    for (let row = 20; row < 256; row += 45) {
      c.beginPath();
      c.moveTo(Math.random() * 90, row);
      c.lineTo(118, row + 12);
      c.lineTo(136, row - 7);
      c.lineTo(256, row + 6);
      c.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(12, 12);
  groundTextureCache.set(map, texture);
  return texture;
}

function makeStructureTexture(map) {
  if (structureTextureCache.has(map)) return structureTextureCache.get(map);
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 256;
  textureCanvas.height = 256;
  const context = textureCanvas.getContext("2d");
  context.fillStyle = map === "harbor" ? "#a5aaa3" : map === "arctic" ? "#d5e0dc" : map === "desert" ? "#c4b38f" : "#b4b8aa";
  context.fillRect(0, 0, 256, 256);
  if (map === "harbor") {
    context.fillStyle = "rgba(56,76,81,.16)";
    context.fillRect(0, 0, 256, 256);
    context.strokeStyle = "rgba(39,54,58,.38)";
    context.lineWidth = 4;
    for (let x = 12; x < 256; x += 22) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, 256); context.stroke();
    }
    context.strokeStyle = "rgba(167,82,51,.34)";
    context.lineWidth = 3;
    for (let y = 28; y < 256; y += 86) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(256, y + 7); context.stroke();
    }
  } else if (map === "arctic") {
    context.strokeStyle = "rgba(77,116,124,.2)";
    context.lineWidth = 2;
    for (let y = 0; y <= 256; y += 48) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(256, y); context.stroke();
    }
    context.strokeStyle = "rgba(255,255,255,.55)";
    for (let x = 18; x < 256; x += 38) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x - 9, 256); context.stroke();
    }
  } else if (map === "desert") {
    context.strokeStyle = "rgba(104,76,43,.22)";
    context.lineWidth = 2;
    for (let y = 14; y < 256; y += 28) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(256, y + 13); context.stroke();
    }
    context.fillStyle = "rgba(85,62,38,.22)";
    for (let x = 18; x < 256; x += 48) context.fillRect(x, 0, 2, 256);
  } else {
    context.strokeStyle = "rgba(56,69,60,.26)";
    context.lineWidth = 3;
    for (let y = 12; y <= 256; y += 42) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(256, y); context.stroke();
    }
    context.strokeStyle = "rgba(226,224,202,.55)";
    context.lineWidth = 2;
    for (let x = 24; x < 256; x += 64) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, 256); context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.6, 1.6);
  structureTextureCache.set(map, texture);
  return texture;
}

function clearWorld() {
  for (const enemy of enemies) disposeCharacter(enemy.model);
  for (const ally of allies) disposeCharacter(ally.model);
  enemies.length = 0;
  allies.length = 0;
  coverMeshes.length = 0;
  activeStructureTexture = null;
  coverBounds.length = 0;
  breakableWalls.length = 0;
  weaponPickups.length = 0;
  state.ownedWeapons = new Set([STARTING_WEAPON_INDEX]);
  nearbyWeaponPickup = null;
  ui.pickupPrompt.hidden = true;
  targetMeshes.length = 0;
  tracers.length = 0;
  state.markedEnemy = null;
  state.aimTarget = null;
  state.aimLockActive = false;
  state.dropActive = false;
  state.dropAltitude = 0;
  state.airDropTimer = 14;
  state.zoneRadius = 0;
  state.zoneStage = 0;
  state.zoneTimer = 90;
  state.zoneDamageTimer = 1;
  state.zoneOutside = false;
  state.zoneMesh = null;
  ui.zoneStatus.hidden = true;
  for (const remotePlayer of onlinePlayers.values()) remotePlayer.marker.remove();
  onlinePlayers.clear();
  ui.onlinePlayerTags.replaceChildren();
  state.specialCooldown = 0;
  state.crouchToggled = false;
  $(".mobile-crouch")?.setAttribute("aria-pressed", "false");
  state.touchMoveX = 0;
  state.touchMoveZ = 0;
  state.dashRemaining = 0;
  keys.clear();
  insertionPlane = null;
  planeFlightTime = 0;
  $("#crouch-button").setAttribute("aria-pressed", "false");
  ui.scanOverlay.replaceChildren();
  while (worldGroup.children.length) {
    const child = worldGroup.children[0];
    worldGroup.remove(child);
    disposeObject(child);
  }
}

function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const item of materials) item.dispose();
    }
  });
}

function disposeCharacter(group) {
  if (!group) return;
  if (group.parent) group.parent.remove(group);
  disposeObject(group);
}

function addBox(parent, x, y, z, width, height, depth, color, options = {}) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    material(color, options.roughness ?? 0.86, options.material ?? {}),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, x, y, z, radiusTop, radiusBottom, height, color, segments = 8) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
    material(color),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addGround(map) {
  const palette = MAP_PALETTES[map];
  activeStructureTexture = makeStructureTexture(map);
  scene.background = new THREE.Color(palette.sky);
  scene.fog = new THREE.Fog(palette.fog, 250, 560);
  camera.far = 600;
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshStandardMaterial({ color: palette.ocean, roughness: 0.3, metalness: 0.12 }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.85;
  worldGroup.add(ocean);

  const beach = new THREE.Mesh(
    new THREE.ShapeGeometry(createIslandOutline(ISLAND_RADIUS), 72),
    new THREE.MeshStandardMaterial({ color: palette.beach, roughness: 1 }),
  );
  beach.rotation.x = -Math.PI / 2;
  beach.position.y = -0.12;
  beach.receiveShadow = true;
  worldGroup.add(beach);

  const ground = new THREE.Mesh(
    new THREE.ShapeGeometry(createIslandOutline(ISLAND_RADIUS - 7), 72),
    new THREE.MeshStandardMaterial({ map: makeGroundTexture(map), roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.035;
  ground.receiveShadow = true;
  worldGroup.add(ground);

  const coast = new THREE.Mesh(
    new THREE.TorusGeometry(ISLAND_RADIUS - 2.8, 0.28, 4, 128),
    new THREE.MeshBasicMaterial({ color: 0xe7efcf, transparent: true, opacity: 0.52 }),
  );
  coast.rotation.x = -Math.PI / 2;
  coast.position.y = -0.02;
  worldGroup.add(coast);

  const hemi = new THREE.HemisphereLight(palette.hemiSky, palette.hemiGround, map === "desert" ? 1.65 : 1.35);
  worldGroup.add(hemi);
  const sun = new THREE.DirectionalLight(palette.sun, map === "desert" ? 2.25 : 2.35);
  sun.position.set(map === "desert" ? -17 : -10, 28, map === "desert" ? 12 : -16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -160;
  sun.shadow.camera.right = 160;
  sun.shadow.camera.top = 160;
  sun.shadow.camera.bottom = -160;
  sun.shadow.bias = -0.0004;
  worldGroup.add(sun);
  addIslandLandmarks(map);
  if (map === "city" || map === "harbor") {
    const glow = new THREE.PointLight(0x55bbbe, 48, 23, 2);
    glow.position.set(-11, 5, -12);
    worldGroup.add(glow);
    const warm = new THREE.PointLight(0xd38c54, 25, 17, 2);
    warm.position.set(13, 4, 12);
    worldGroup.add(warm);
  }
}

function createIslandOutline(radius) {
  const shape = new THREE.Shape();
  const pointCount = 128;
  for (let index = 0; index <= pointCount; index++) {
    const angle = (index / pointCount) * Math.PI * 2;
    const edge = 1 + Math.sin(angle * 5 + 0.7) * 0.025 + Math.sin(angle * 9 - 0.4) * 0.018;
    const x = Math.cos(angle) * radius * edge;
    const z = Math.sin(angle) * radius * edge;
    if (index === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  }
  return shape;
}

function addIslandLandmarks(map) {
  const treeColors = map === "desert"
    ? [0x77865a, 0x899361, 0x697a53]
    : map === "arctic" ? [0x78999a, 0x8eaa9f, 0x648686]
      : map === "forest" ? [0x315e3b, 0x3e7545, 0x537e48]
        : [0x527b50, 0x6d9657, 0x457354];
  const isDesert = map === "desert";
  for (const [x, z, scale] of [
    [-76, -43, 1.15], [-70, 51, 0.95], [76, -48, 1.2], [73, 56, 1.05],
    [-48, -76, 0.9], [42, 75, 1.1], [0, -82, 1.25], [-3, 82, 1],
    [-82, 4, 0.9], [83, 8, 0.85], [59, 21, 0.85], [-57, -8, 0.95],
    [-112, -46, 1.25], [-106, 66, 1.1], [112, -67, 1.15], [121, 24, 1.2],
    [-43, 118, 1.15], [48, -119, 1.1], [6, 125, 1.3], [3, -126, 1.2],
  ]) {
    const trunk = addCylinder(worldGroup, x, 1.25 * scale, z, 0.17 * scale, 0.25 * scale, 2.5 * scale, 0x554536, 7);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55 * scale, 1), material(treeColors[Math.floor(Math.random() * treeColors.length)]));
    crown.position.set(x, 3.2 * scale, z);
    crown.scale.y = 1.25;
    crown.castShadow = true;
    worldGroup.add(crown);
    coverMeshes.push(trunk);
    coverBounds.push({ x, z, halfWidth: 0.35 * scale, halfDepth: 0.35 * scale, height: 3 * scale });
  }
  const dockColor = isDesert ? 0x85734e : map === "arctic" ? 0x7d9696 : 0x776a4f;
  for (const [x, z, rotation] of [[-12, -132, 0], [18, 131, Math.PI]]) {
    const dock = new THREE.Group();
    dock.position.set(x, -0.08, z);
    dock.rotation.y = rotation;
    worldGroup.add(dock);
    for (let plank = 0; plank < 7; plank++) {
      addBox(dock, 0, 0.1, -plank * 1.05, 5, 0.2, 0.92, dockColor);
    }
    for (const side of [-1, 1]) {
      for (const post of [0, -3, -6]) addCylinder(dock, side * 2, 0.12, post, 0.14, 0.16, 1.15, 0x594a35, 7);
    }
  }
  for (const [x, z, color] of [[-73, -9, 0x6d7268], [68, 8, 0x847b62], [1, 69, 0x747c66], [-2, -69, 0x646e60]]) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(4.5, 1), material(color));
    rock.position.set(x, 1.8, z);
    rock.scale.set(1.5, 0.7, 1.2);
    rock.castShadow = true;
    worldGroup.add(rock);
    coverMeshes.push(rock);
    coverBounds.push({ x, z, halfWidth: 5.2, halfDepth: 4.2, height: 3.5 });
  }
}

function addCharacterStage() {
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.45, 0.14, 48),
    material(0x263936, 0.65, { metalness: 0.28 }),
  );
  plinth.position.set(0, 0.02, 12);
  plinth.receiveShadow = true;
  worldGroup.add(plinth);
  const trim = new THREE.Mesh(
    new THREE.TorusGeometry(2.08, 0.045, 6, 48),
    new THREE.MeshBasicMaterial({ color: 0x66e4ed }),
  );
  trim.rotation.x = -Math.PI / 2;
  trim.position.set(0, 0.11, 12);
  worldGroup.add(trim);
  const spotlight = new THREE.SpotLight(0xb7f5e8, 24, 28, Math.PI / 6, 0.55, 1.4);
  spotlight.position.set(-5, 11, 15);
  spotlight.target.position.set(0, 1, 12);
  worldGroup.add(spotlight, spotlight.target);
}

function createParachute() {
  const canopy = new THREE.Group();
  const colors = [0x66e4ed, 0xe9b875, 0xf0eee7, 0x4b8c76, 0xe76f5b, 0x66e4ed];
  colors.forEach((color, index) => {
    const panel = new THREE.Mesh(
      new THREE.SphereGeometry(2.55, 6, 6, (index / colors.length) * Math.PI * 2, Math.PI / colors.length, 0, Math.PI / 2),
      material(color, 0.6, { side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.08 }),
    );
    panel.position.y = 5.2;
    panel.scale.y = 0.62;
    canopy.add(panel);
  });
  for (let index = 0; index < 6; index++) {
    const angle = (index / 6) * Math.PI * 2;
    const line = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(Math.cos(angle) * 2.2, 4.95, Math.sin(angle) * 2.2),
      new THREE.Vector3(Math.cos(angle) * 0.34, 2.15, Math.sin(angle) * 0.34),
    ]);
    canopy.add(new THREE.Line(line, new THREE.LineBasicMaterial({ color: 0xe8dfc7 })));
  }
  canopy.visible = false;
  return canopy;
}

function createInsertionPlane() {
  const plane = new THREE.Group();
  addBox(plane, 0, 0, 0, 10.5, 0.78, 0.92, 0x455b59);
  addBox(plane, -0.5, 0.42, 0, 3.2, 0.35, 0.68, 0x334745);
  addBox(plane, 0, 0.08, 0, 0.85, 0.08, 15, 0x667773);
  addBox(plane, -4.5, 0.22, 0, 1.65, 0.18, 3.4, 0x536866);
  addBox(plane, 4.5, 0.22, 0, 1.65, 0.18, 3.4, 0x536866);
  const cockpit = addBox(plane, -1.15, 0.52, 0, 1.25, 0.52, 0.72, 0x85d7dc, {
    material: { metalness: 0.35, roughness: 0.22, transparent: true, opacity: 0.72 },
  });
  cockpit.rotation.z = -0.18;
  for (const side of [-1, 1]) {
    const propeller = addBox(plane, 5.36, 0.04, 0, 0.11, 2.2, 0.11, 0xc8d4c9);
    propeller.rotation.x = side * 0.3;
  }
  plane.traverse((part) => {
    if (part.isMesh) part.castShadow = true;
  });
  plane.position.set(-112, 52, 12);
  plane.rotation.y = 0;
  worldGroup.add(plane);
  return plane;
}

function addCollider(x, z, width, depth, height, color, options = {}) {
  const colliderOptions = {
    ...options,
    material: { ...(activeStructureTexture ? { map: activeStructureTexture } : {}), ...options.material },
  };
  const mesh = addBox(worldGroup, x, height / 2, z, width, height, depth, color, colliderOptions);
  coverMeshes.push(mesh);
  const bounds = { x, z, halfWidth: width / 2, halfDepth: depth / 2, height };
  coverBounds.push(bounds);
  if (options.breakable) {
    const wall = { mesh, bounds, health: options.health ?? 3, maxHealth: options.health ?? 3 };
    mesh.userData.wall = wall;
    breakableWalls.push(wall);
  }
  return mesh;
}

function addBreachWall(x, z, color, accent) {
  const wall = addCollider(x, z, 7, 0.55, 2.7, color, { breakable: true, health: 3 });
  for (const stripeX of [-2.7, 0, 2.7]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 2.35, 0.04), material(accent, 0.5, { emissive: accent, emissiveIntensity: 0.09 }));
    stripe.position.set(stripeX, 0, 0.3);
    wall.add(stripe);
  }
}

function addSandbags(x, z, length = 4, angle = 0, color = 0x71694e) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = angle;
  worldGroup.add(group);
  for (let i = 0; i < length; i++) {
    addBox(group, (i - (length - 1) / 2) * 0.75, 0.31, 0, 0.83, 0.62, 0.7, color);
    addBox(group, (i - (length - 1) / 2) * 0.75 + 0.32, 0.84, 0, 0.75, 0.48, 0.68, color);
  }
  const worldX = x, worldZ = z;
  coverBounds.push({ x: worldX, z: worldZ, halfWidth: length * 0.4, halfDepth: 0.8, height: 1.4, angle });
  const combined = group;
  combined.traverse((node) => {
    if (node.isMesh) coverMeshes.push(node);
  });
  return group;
}

function addBarrel(x, z, color = 0x667064) {
  const barrel = addCylinder(worldGroup, x, 0.56, z, 0.42, 0.42, 1.12, color, 12);
  addCylinder(worldGroup, x, 1.1, z, 0.43, 0.43, 0.07, 0x313a35, 12);
  coverMeshes.push(barrel);
  coverBounds.push({ x, z, halfWidth: 0.42, halfDepth: 0.42, height: 1.15 });
}

function addLamp(x, z, color = 0xa2c2a8) {
  addCylinder(worldGroup, x, 2.2, z, 0.08, 0.12, 4.4, 0x303a36, 7);
  addBox(worldGroup, x + 0.32, 4.34, z, 0.72, 0.11, 0.12, 0x313c38);
  const lamp = new THREE.PointLight(color, 10, 10, 2);
  lamp.position.set(x + 0.5, 4.12, z);
  worldGroup.add(lamp);
}

function addOuterStructures(buildings, roofColor, accentColors) {
  buildings.forEach(([x, z, width, depth, height, color], index) => {
    addCollider(x, z, width, depth, height, color);
    addBox(worldGroup, x, height + 0.18, z, width + 0.5, 0.36, depth + 0.5, roofColor);
    addBox(
      worldGroup,
      x,
      height * 0.48,
      z + depth / 2 + 0.08,
      width * 0.48,
      0.46,
      0.14,
      accentColors[index % accentColors.length],
      { castShadow: false },
    );
    for (const side of [-1, 1]) {
      addBox(worldGroup, x + side * width * 0.3, height * 0.72, z + depth / 2 + 0.09, 0.7, 0.8, 0.12, 0x25312d, { castShadow: false });
    }
  });
}

function addCity(map = "city") {
  addGround(map);
  const concrete = 0x525b55;
  const darkConcrete = 0x596c61;
  const facadeColors = [0xe47c61, 0x5ebcb1, 0xeab85e, 0x788dd0];
  // Ruined building shells frame the playable streets, leaving several routes through the middle.
  let facadeIndex = 0;
  for (const building of [
    [-34, -26, 13, 13, 10], [-18, -36, 12, 10, 9], [3, -37, 15, 11, 12],
    [32, -31, 15, 12, 11], [-37, 1, 11, 16, 10], [38, 8, 12, 14, 11],
    [-31, 35, 17, 12, 10], [-6, 39, 15, 10, 9], [22, 38, 17, 10, 11],
  ]) {
    const [x, z, w, d, h] = building;
    addCollider(x, z, w, d, h, darkConcrete);
    addBox(worldGroup, x, h + 0.18, z, w + 0.4, 0.35, d + 0.4, 0x6a7269);
    addBox(worldGroup, x, h * 0.6, z - d / 2 - 0.06, w * 0.18, 1.4, 0.12, 0x222c29, { castShadow: false });
    addBox(worldGroup, x, h * 0.42, z + d / 2 + 0.07, w * 0.44, 0.42, 0.12, facadeColors[facadeIndex++ % facadeColors.length], { castShadow: false });
  }
  for (const [x, z, w, h, d, color] of [
    [-22, -9, 6, 1.65, 1.1, concrete], [-10, -18, 5, 1.35, 1.2, 0x5c655c],
    [8, -14, 7, 1.7, 1.15, 0x59645b], [23, -10, 5, 1.55, 1.25, concrete],
    [-24, 11, 6, 1.65, 1.2, 0x4c5751], [-7, 10, 5, 1.4, 1.2, concrete],
    [11, 13, 6, 1.7, 1.1, 0x515e58], [25, 17, 5, 1.5, 1.2, 0x53615a],
    [-17, 25, 7, 1.55, 1.1, concrete], [3, 26, 6, 1.4, 1.2, 0x59645b],
    [20, 29, 5, 1.6, 1.2, concrete], [-30, -15, 4, 2.6, 3.2, 0x4c5a54],
    [31, -23, 3.8, 2.4, 3.8, 0x54645d], [-1, -28, 4.5, 2.5, 3.5, 0x47534e],
  ]) {
    addCollider(x, z, w, d, h, color);
    addBox(worldGroup, x, h + 0.05, z, w + 0.13, 0.1, d + 0.13, 0x879087);
  }
  addSandbags(-13, -2, 4, 0.12);
  addSandbags(17, 3, 4, Math.PI / 2);
  addSandbags(-2, 20, 3, -0.2);
  addBarrel(-18, -13, 0x74816c);
  addBarrel(19, -20, 0x616d60);
  addBarrel(28, 11, 0x69705d);
  addLamp(-13, -20);
  addLamp(16, 24, 0xffd09a);
  addBreachWall(0, -3, 0x27747a, 0xf5bd62);
  for (const [x, z, color] of [[-5, 6, 0xf17862], [6, 23, 0x64c9b8], [26, 0, 0xf4c66b]]) {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(1.3, 20), material(color, 1, { side: THREE.DoubleSide }));
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(x, 0.025, z);
    worldGroup.add(pad);
  }

  for (const [x, z, color] of [[-25, -24, 0x687263], [27, -29, 0x53614d], [-27, 24, 0x65745d], [30, 26, 0x596957]]) {
    const trunk = addCylinder(worldGroup, x, 1.4, z, 0.2, 0.32, 2.8, 0x443d32, 6);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), material(color));
    crown.position.set(x, 3.9, z);
    crown.castShadow = true;
    worldGroup.add(crown);
    coverMeshes.push(trunk);
    coverBounds.push({ x, z, halfWidth: 0.35, halfDepth: 0.35, height: 2.8 });
  }
  addOuterStructures(
    [
      [-55, -54, 16, 14, 11, 0x54645b],
      [55, -55, 17, 14, 13, 0x56635b],
      [-56, 53, 18, 14, 10, 0x5c6b5d],
      [55, 53, 16, 14, 12, 0x4f6058],
    ],
    0x738276,
    [0xe47c61, 0x5ebcb1, 0xeab85e],
  );
  addSandbags(-49, -30, 4, 0.18);
  addSandbags(48, -22, 4, Math.PI / 2);
  addSandbags(-49, 27, 3, -0.14);
  addBarrel(44, 43, 0x72816b);
}

function addDesert() {
  addGround("desert");
  const sand = 0x9d8b68;
  const dustyMetal = 0x6c6552;
  for (const [x, z, w, d, h] of [
    [-35, -29, 13, 12, 5.2], [-18, -37, 14, 8, 4.4], [20, -35, 19, 10, 4.8],
    [37, -17, 10, 17, 5.4], [-39, 8, 10, 19, 4.6], [36, 30, 12, 13, 4.5],
    [-25, 37, 18, 9, 4.1], [1, 39, 14, 8, 4.3],
  ]) {
    addCollider(x, z, w, d, h, 0x74664d);
    addBox(worldGroup, x, h + 0.12, z, w + 0.3, 0.24, d + 0.3, 0xa08c68);
    addBox(worldGroup, x, h * 0.45, z - d / 2 - 0.08, w * 0.24, 0.9, 0.12, 0x453e31, { castShadow: false });
  }
  for (const [x, z, w, h, d, color] of [
    [-24, -12, 7, 1.55, 1.4, 0x746b55], [-10, -19, 5, 1.8, 1.25, dustyMetal],
    [8, -17, 7, 1.5, 1.25, 0x877557], [25, -10, 6, 1.65, 1.3, dustyMetal],
    [-23, 5, 7, 1.5, 1.25, 0x7d7159], [-7, 11, 5, 1.65, 1.3, 0x75674f],
    [11, 11, 7, 1.6, 1.25, 0x857456], [26, 14, 5, 1.5, 1.4, dustyMetal],
    [-17, 24, 6, 1.6, 1.4, 0x76674d], [2, 26, 6, 1.45, 1.3, 0x837358],
    [20, 28, 7, 1.55, 1.3, 0x766b54], [-31, -17, 3.5, 2.6, 3.5, 0x77705a],
    [32, -26, 4, 2.6, 4.2, 0x796f58], [0, -31, 3, 2.5, 3.4, 0x7b705a],
  ]) {
    addCollider(x, z, w, d, h, color);
    addBox(worldGroup, x, h + 0.05, z, w + 0.15, 0.1, d + 0.15, 0xb2996a);
  }
  addSandbags(-14, -4, 5, 0.06, 0x8b7957);
  addSandbags(17, 2, 4, Math.PI / 2, 0x877653);
  addSandbags(-2, 20, 4, -0.18, 0x8b7957);
  addBarrel(-19, -13, 0x66614d);
  addBarrel(19, -20, 0x71664f);
  addBarrel(29, 7, 0x68604a);
  addLamp(-13, -22, 0xffc777);
  addLamp(17, 25, 0xffc777);
  addBreachWall(0, -3, 0x95623f, 0x78cad3);

  for (const [x, z] of [[-27, -24], [28, -29], [-29, 26], [31, 27], [5, -5], [-34, -3]]) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15 + Math.random() * 0.9, 0), material(0x8d7957));
    rock.position.set(x, 0.56, z);
    rock.scale.set(1.4, 0.8, 1);
    rock.castShadow = true;
    worldGroup.add(rock);
    coverMeshes.push(rock);
    coverBounds.push({ x, z, halfWidth: 1.1, halfDepth: 0.85, height: 1.5 });
  }
  addOuterStructures(
    [
      [-55, -54, 16, 14, 6, 0x786a50],
      [55, -55, 17, 14, 7, 0x806f51],
      [-56, 53, 18, 14, 5, 0x776a51],
      [55, 53, 16, 14, 6, 0x72664f],
    ],
    0xa08c68,
    [0xb76b48, 0xd79c54, 0x79a96c],
  );
  addSandbags(-49, -30, 4, 0.18, 0x8b7957);
  addSandbags(48, -22, 4, Math.PI / 2, 0x877653);
  addSandbags(-49, 27, 3, -0.14, 0x8b7957);
  addBarrel(44, 43, 0x71664f);
}

function addForestMap() {
  addGround("forest");
  const stone = 0x59644b;
  const timber = 0x70573c;
  for (const [x, z] of [[-13, -12], [13, -12], [-13, 12], [13, 12]]) {
    addCollider(x, z, 1.25, 1.25, 3.7, stone);
    addBox(worldGroup, x, 3.82, z, 1.5, 0.3, 1.5, 0x77815d);
  }
  for (const z of [-12, 12]) addBox(worldGroup, 0, 3.8, z, 27, 0.45, 1.05, 0x697555);
  addBox(worldGroup, -13, 3.8, 0, 1.05, 0.45, 24, 0x697555);
  addBox(worldGroup, 13, 3.8, 0, 1.05, 0.45, 24, 0x697555);
  addBreachWall(0, -27, 0x475847, 0x9bd776);

  for (const [x, z, width, depth, height, color] of [
    [-43, -34, 13, 12, 5.2, 0x5c654c], [43, -34, 13, 12, 5.2, 0x52644d],
    [-43, 35, 14, 11, 4.8, 0x657051], [43, 35, 14, 11, 5.6, 0x58654d],
  ]) {
    addCollider(x, z, width, depth, height, color);
    const roof = addBox(worldGroup, x, height + 0.8, z, width + 1.3, 0.28, depth + 1.3, timber);
    roof.rotation.z = x < 0 ? -0.035 : 0.035;
    addBox(worldGroup, x, height * 0.42, z + depth / 2 + 0.09, width * 0.34, 1.05, 0.14, 0x344337, { castShadow: false });
    addBox(worldGroup, x - width * 0.28, height * 0.45, z + depth / 2 + 0.1, 0.9, 0.9, 0.15, 0xb9a777, { castShadow: false });
  }
  for (const [x, z, direction] of [[-61, 0, -1], [61, 0, 1]]) {
    addCollider(x, z, 4.4, 4.4, 7.4, 0x67583f);
    addBox(worldGroup, x, 7.55, z, 6.8, 0.45, 6.8, 0x4d6249);
    addBox(worldGroup, x + direction * 3.3, 6.2, z, 3.2, 0.28, 1.3, 0x70573c);
    const ladder = addBox(worldGroup, x - direction * 2.25, 3.55, z + 2.25, 0.16, 5.7, 0.18, 0x9b8054);
    ladder.rotation.z = -direction * 0.08;
  }
  for (const [x, z] of [[-30, 0], [30, 0], [0, 49], [0, -49]]) {
    const fallenLog = addCylinder(worldGroup, x, 0.58, z, 0.62, 0.62, 9.5, timber, 9);
    fallenLog.rotation.z = Math.PI / 2;
    coverMeshes.push(fallenLog);
    coverBounds.push({ x, z, halfWidth: 4.8, halfDepth: 0.65, height: 1.25 });
  }
  addSandbags(-48, -12, 4, 0.16, 0x5d6b4c);
  addSandbags(48, 14, 4, Math.PI / 2, 0x5d6b4c);
  addBarrel(-34, 45, 0x54664c);
  addLamp(-19, -36, 0xb3d98d);
}

function addHarborMap() {
  addGround("harbor");
  const addContainer = (x, z, color) => {
    const body = addCollider(x, z, 9, 4, 3.25, color, { material: { metalness: 0.18, roughness: 0.68 } });
    addBox(worldGroup, x, 3.38, z, 9.25, 0.26, 4.25, 0x344c56, { material: { metalness: 0.24 } });
    for (const ribX of [-3.6, -1.8, 0, 1.8, 3.6]) {
      const rib = addBox(worldGroup, x + ribX, 1.65, z + 2.06, 0.11, 2.9, 0.08, 0xc3b89e, { castShadow: false });
      rib.material.roughness = 0.58;
    }
    addBox(worldGroup, x + 3.65, 1.65, z + 2.1, 0.12, 2.7, 0.11, 0x39464a, { castShadow: false });
    return body;
  };
  for (const [x, z, color] of [
    [-34, -26, 0xa96045], [-5, -26, 0x547b81], [24, -26, 0xd5a64f],
    [-34, 18, 0x557064], [-5, 18, 0xb46a48], [24, 18, 0x526f83],
  ]) addContainer(x, z, color);

  addCollider(-56, -3, 17, 16, 6.3, 0x50636a);
  addBox(worldGroup, -56, 6.55, -3, 18, 0.34, 17, 0x738a87);
  for (const x of [-61, -51]) addBox(worldGroup, x, 3.5, 5.1, 2.2, 2.1, 0.16, 0x25383d, { castShadow: false });

  const craneX = 56;
  const craneZ = -2;
  const mast = addCylinder(worldGroup, craneX, 6.2, craneZ, 0.42, 0.62, 12.4, 0x395762, 10);
  addBox(worldGroup, craneX - 2, 12.35, craneZ, 15, 0.55, 1.1, 0xd49a4c);
  addBox(worldGroup, craneX + 4.2, 10.1, craneZ, 0.35, 4.4, 0.35, 0x344a54);
  addBox(worldGroup, craneX + 4.2, 7.75, craneZ, 5.1, 0.25, 3.4, 0x9e5e43);
  coverMeshes.push(mast);
  coverBounds.push({ x: craneX, z: craneZ, halfWidth: 0.7, halfDepth: 0.7, height: 12.5 });

  for (let plank = 0; plank < 10; plank++) {
    const z = 51 + plank * 1.7;
    addBox(worldGroup, 0, 0.2, z, 8, 0.35, 1.55, plank % 2 ? 0x746b55 : 0x88765d);
  }
  for (const x of [-3.2, 3.2]) {
    for (const z of [53, 60, 67]) addCylinder(worldGroup, x, 0.1, z, 0.2, 0.24, 1.4, 0x3e5960, 8);
  }
  addSandbags(-17, 0, 4, 0, 0x64706a);
  addSandbags(39, 38, 4, Math.PI / 2, 0x64706a);
  addBarrel(-46, 22, 0xa35e42);
  addBarrel(39, -43, 0x61706a);
  addLamp(-48, -17, 0xb4e4dc);
  addLamp(30, 38, 0xffc777);
  addBreachWall(0, -3, 0x426b70, 0x67d9dc);
}

function addArcticMap() {
  addGround("arctic");
  const ice = 0x78969b;
  for (const [x, z, width, depth, height] of [
    [-38, -31, 17, 13, 5.3], [37, -31, 17, 13, 5.3],
    [-39, 31, 17, 13, 5.1], [38, 31, 17, 13, 5.7],
  ]) {
    addCollider(x, z, width, depth, height, ice, { material: { metalness: 0.12, roughness: 0.52 } });
    addBox(worldGroup, x, height + 0.18, z, width + 0.45, 0.36, depth + 0.45, 0xc6d8d6);
    for (const windowX of [-width * 0.28, width * 0.28]) {
      addBox(worldGroup, x + windowX, height * 0.55, z + depth / 2 + 0.08, 2.7, 0.7, 0.14, 0x426c78, {
        material: { emissive: 0x286476, emissiveIntensity: 0.12 },
        castShadow: false,
      });
    }
  }
  addCollider(0, -48, 26, 11, 4.2, 0x617d84);
  addBox(worldGroup, 0, 4.38, -48, 27, 0.36, 12, 0xb6d0d2);
  addBox(worldGroup, 0, 2.15, -41.7, 5.4, 2.3, 0.16, 0x304b56, { castShadow: false });
  addBreachWall(0, 10, 0x526e76, 0x73dfff);

  addCollider(0, -16, 9, 9, 1.2, 0x566e77);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4.5, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    material(0x9ebbc0, 0.42, { metalness: 0.16 }),
  );
  dome.position.set(0, 1.15, -16);
  dome.scale.y = 0.72;
  dome.castShadow = true;
  worldGroup.add(dome);
  for (const angle of [0, Math.PI / 2]) {
    const rail = addBox(worldGroup, 0, 0.55, -16, 13, 0.12, 0.12, 0x3e5962);
    rail.rotation.y = angle;
  }
  for (const [x, z, scale] of [[-62, -5, 1], [63, 12, 1.15], [-9, 59, 0.9], [10, -70, 1.2], [67, 55, 0.9], [-68, 51, 1.05]]) {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(2.2 * scale, 6.5 * scale, 5), material(0x8db6bc, 0.35, { metalness: 0.12 }));
    shard.position.set(x, 3.1 * scale, z);
    shard.rotation.y = x * 0.03;
    shard.castShadow = true;
    worldGroup.add(shard);
    coverMeshes.push(shard);
    coverBounds.push({ x, z, halfWidth: 1.7 * scale, halfDepth: 1.7 * scale, height: 6.4 * scale });
  }
  for (const x of [-54, 54]) {
    addCylinder(worldGroup, x, 5, 3, 0.16, 0.22, 10, 0x445c65, 8);
    addBox(worldGroup, x, 10.2, 3, 4.8, 0.24, 0.24, 0x73dfff);
  }
  addSandbags(-20, 2, 4, 0.1, 0x839da0);
  addSandbags(20, 3, 4, Math.PI / 2, 0x839da0);
  addBarrel(-26, -7, 0x5e808a);
  addLamp(-17, -45, 0x95dfff);
  addLamp(17, 44, 0x95dfff);
}

function addMapExpansion(map) {
  if (map === "city") {
    addOuterStructures([
      [-118, -84, 19, 17, 13, 0x505c57], [116, -86, 20, 17, 15, 0x465b59],
      [-119, 83, 21, 17, 12, 0x5b6258], [117, 91, 20, 18, 14, 0x4e5e5a],
      [0, 157, 26, 13, 9, 0x59645b],
    ], 0x737e74, [0xe47c61, 0x5ebcb1, 0xeab85e, 0x788dd0]);
    for (const [x, z] of [[-90, -140], [95, 137], [-145, 15], [149, -5]]) {
      addBarrel(x, z, 0x5c6963);
      addLamp(x + 5, z, 0x83d7d2);
    }
  } else if (map === "desert") {
    addOuterStructures([
      [-122, -89, 20, 16, 7, 0x786a50], [122, -91, 18, 18, 6, 0x806f51],
      [-124, 90, 22, 17, 7, 0x776a51], [124, 94, 19, 17, 6, 0x72664f],
    ], 0xa08c68, [0xb76b48, 0xd79c54, 0x79a96c]);
    for (const [x, z, scale] of [[-154, -31, 1], [153, 44, 1.2], [-76, 158, 0.9], [79, -162, 1.1]]) {
      const dune = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), material(0xb69b66, 1));
      dune.position.set(x, 2.8 * scale, z);
      dune.scale.set(18 * scale, 4.2 * scale, 12 * scale);
      dune.castShadow = true;
      worldGroup.add(dune);
      coverMeshes.push(dune);
      coverBounds.push({ x, z, halfWidth: 17 * scale, halfDepth: 11 * scale, height: 7 * scale });
    }
  } else if (map === "forest") {
    for (const [x, z, tone] of [
      [-147, -88, 0x315e3b], [-140, -55, 0x3e7545], [-148, 83, 0x537e48],
      [145, -87, 0x315e3b], [150, -48, 0x3e7545], [145, 92, 0x537e48],
      [-74, 164, 0x315e3b], [-32, 174, 0x3e7545], [38, 170, 0x537e48], [80, 160, 0x315e3b],
    ]) {
      const trunk = addCylinder(worldGroup, x, 3.2, z, 0.38, 0.52, 6.4, 0x554536, 7);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(4.4, 11, 7), material(tone, 0.92));
      crown.position.set(x, 9.2, z);
      crown.castShadow = true;
      worldGroup.add(crown);
      coverMeshes.push(trunk);
      coverBounds.push({ x, z, halfWidth: 0.8, halfDepth: 0.8, height: 6.5 });
    }
    for (const [x, z] of [[-125, 0], [125, 0], [0, 137], [0, -142]]) {
      addCollider(x, z, 13, 11, 5, 0x59684d);
      addBox(worldGroup, x, 5.8, z, 14.5, 0.32, 12.5, 0x755b3e);
    }
  } else if (map === "harbor") {
    for (const [x, z, color] of [
      [-125, -92, 0xa96045], [-99, -92, 0x547b81], [119, -88, 0xd5a64f],
      [145, -88, 0x557064], [-121, 92, 0xb46a48], [-95, 92, 0x526f83],
      [119, 93, 0x557064], [145, 93, 0xa96045],
    ]) {
      addCollider(x, z, 9, 4, 3.25, color, { material: { metalness: 0.18, roughness: 0.68 } });
      addBox(worldGroup, x, 3.4, z, 9.3, 0.26, 4.3, 0x344c56);
      for (const ribX of [-3, 0, 3]) addBox(worldGroup, x + ribX, 1.65, z + 2.07, 0.12, 2.8, 0.08, 0xc3b89e, { castShadow: false });
    }
    addCollider(0, 151, 34, 15, 4.5, 0x526b70);
    addBox(worldGroup, 0, 4.7, 151, 35, 0.35, 16, 0x8e6e52);
    for (const x of [-14, 14]) addCylinder(worldGroup, x, 0.7, 161, 0.24, 0.28, 1.4, 0x3e5960, 8);
  } else {
    for (const [x, z, width, depth, height] of [
      [-128, -91, 18, 15, 5.5], [128, -91, 18, 15, 5.5],
      [-128, 92, 18, 15, 5.5], [128, 92, 18, 15, 5.5],
      [0, 157, 27, 16, 6],
    ]) {
      addCollider(x, z, width, depth, height, 0x718c94, { material: { metalness: 0.12, roughness: 0.5 } });
      addBox(worldGroup, x, height + 0.2, z, width + 0.5, 0.38, depth + 0.5, 0xc6d8d6);
      addBox(worldGroup, x, height * 0.52, z + depth / 2 + 0.08, width * 0.42, 0.75, 0.14, 0x426c78, {
        material: { emissive: 0x286476, emissiveIntensity: 0.12 },
        castShadow: false,
      });
    }
    for (const [x, z, scale] of [[-167, 13, 1.25], [164, -20, 1], [-74, 167, 1.1], [72, 165, 1.2]]) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(5 * scale, 15 * scale, 5), material(0x8db6bc, 0.35, { metalness: 0.12 }));
      shard.position.set(x, 7 * scale, z);
      shard.castShadow = true;
      worldGroup.add(shard);
      coverMeshes.push(shard);
      coverBounds.push({ x, z, halfWidth: 4 * scale, halfDepth: 4 * scale, height: 14 * scale });
    }
  }
}

function addMapSpecialLandmark(map) {
  const sites = {
    city: [98, -19, 18, 15, 17, 0x344c50, 0x54cdd0, 0xf0c657],
    desert: [-101, 18, 19, 15, 8, 0x786044, 0xb78349, 0xf3cb64],
    forest: [101, -54, 17, 15, 9, 0x34563d, 0x527f50, 0x9bd776],
    harbor: [-105, 26, 22, 16, 11, 0x425d69, 0x627c84, 0x4abbd0],
    arctic: [-103, -58, 21, 17, 13, 0x758e97, 0xa9c8d0, 0x73dfff],
  };
  const [x, z, width, depth, height, wall, roof, accent] = sites[map];
  addCollider(x, z, width, depth, height, wall);
  addBox(worldGroup, x, height + 0.18, z, width + 0.5, 0.36, depth + 0.5, roof);
  addBox(worldGroup, x, height * 0.52, z + depth / 2 + 0.1, width * 0.54, 0.52, 0.16, accent, { castShadow: false });

  if (map === "city") {
    addBreachWall(x - 15, z + 3, 0x2d6871, 0x58e0e0);
    addLamp(x + 13, z + 11, 0x68e4ed);
  } else if (map === "desert") {
    addBox(worldGroup, x + 17, 3.2, z - 5, 0.7, 6.4, 0.7, 0x564835);
    addBox(worldGroup, x + 17, 6.5, z - 5, 5.2, 0.35, 3.4, 0xe7bd72);
    addBarrel(x - 14, z + 12, 0xc07b43);
  } else if (map === "forest") {
    for (const offset of [-9, -3, 4, 10]) {
      const trunk = addCylinder(worldGroup, x + offset, 2, z - 12, 0.2, 0.3, 4, 0x564735, 7);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4, 1), material(0x397047));
      crown.position.set(x + offset, 5.1, z - 12);
      crown.scale.y = 1.3;
      crown.castShadow = true;
      worldGroup.add(crown);
      coverMeshes.push(trunk);
      coverBounds.push({ x: x + offset, z: z - 12, halfWidth: 0.4, halfDepth: 0.4, height: 4 });
    }
    addSandbags(x - 15, z + 12, 4, 0.15, 0x536d48);
  } else if (map === "harbor") {
    for (const [offset, color] of [[-13, 0xa96045], [-5, 0x547b81], [5, 0xd5a64f], [13, 0x557064]]) {
      const container = addCollider(x + offset, z + 15, 6, 5, 4, color);
      addBox(worldGroup, x + offset, 4.12, z + 15, 6.3, 0.22, 5.3, 0x344750);
      container.rotation.y = offset % 2 ? 0.04 : -0.04;
    }
    const crane = addCylinder(worldGroup, x + 18, 5, z - 7, 0.18, 0.3, 10, 0x354c56, 8);
    addBox(worldGroup, x + 12, 9.7, z - 7, 12, 0.45, 0.55, accent);
    coverMeshes.push(crane);
    coverBounds.push({ x: x + 18, z: z - 7, halfWidth: 0.4, halfDepth: 0.4, height: 10 });
  } else {
    for (const offset of [-8, 0, 8]) {
      addCylinder(worldGroup, x + offset, 5, z - 13, 0.13, 0.18, 10, 0x576f78, 8);
      addBox(worldGroup, x + offset, 10.1, z - 13, 1.9, 0.18, 0.18, accent);
    }
    addBarrel(x + 15, z + 12, 0x6ba8b5);
  }
}

function buildWorld() {
  clearWorld();
  const mapBuilders = {
    city: () => addCity("city"),
    desert: addDesert,
    forest: addForestMap,
    harbor: addHarborMap,
    arctic: addArcticMap,
  };
  mapBuilders[state.map]();
  addMapExpansion(state.map);
  addMapSpecialLandmark(state.map);
  addCharacterStage();

  state.weaponIndex = STARTING_WEAPON_INDEX;
  state.ownedWeapons = new Set([STARTING_WEAPON_INDEX]);
  state.weaponLevels = WEAPONS.map(() => 1);
  state.weaponKills = WEAPONS.map(() => 0);
  state.ammo = WEAPONS.map(({ magazine, reserve }, index) => index === STARTING_WEAPON_INDEX
    ? { magazine, reserve }
    : { magazine: 0, reserve: 0 });
  if (player) disposeCharacter(player);
  playerParts = createCharacter(state.outfit, true);
  player = playerParts.group;
  player.position.set(0, 0, 12);
  player.rotation.y = 0;
  worldGroup.add(player);
  if (!playerSquadNode) playerSquadNode = createSquadNumberBadge(1);
  ui.scanOverlay.append(playerSquadNode);
  createWeaponPickup(1, 0, 7, 150);
  createWeaponPickup(2, -4, 6, 180);
  createWeaponPickup(3, 4, 6, 56);
  createWeaponPickup(4, -8, -2, 72);
  createWeaponPickup(5, 8, -2, 260);
  createWeaponPickup(6, 0, -45, 56);
  if (profile.selectedOperator === "striker") createWeaponPickup(KAI_RUSH_WEAPON_INDEX, -12, -92, 180);
  createAmmoPickup(1, 2, 9, 60);
  createAmmoPickup(2, -6, 6, 72);
  createAmmoPickup(3, 4, 9, 24);
  createAmmoPickup(4, -8, -4, 36);
  createAmmoPickup(5, 8, -4, 120);
  createAmmoPickup(6, 3, -45, 24);
  if (profile.selectedOperator === "striker") createAmmoPickup(KAI_RUSH_WEAPON_INDEX, -15, -90, 72);
  applyOutfitColors();
  applyClothing();
  camera.position.set(-1.05, 3.5, 19.7);
  camera.lookAt(2, 2.82, 6.8);

  state.health = 100;
  state.shield = 100;
  state.wave = 1;
  state.reload = 0;
  state.shieldActive = false;
  state.scanTimer = 0;
  state.markedEnemy = null;
  updateScanOverlay();
  state.dodge = 0;
  state.jumpHeight = 0;
  state.jumpVelocity = 0;
  state.scanTimer = 0;
  state.scanCooldown = 0;
  state.markTimer = 0;
  state.breachCooldown = 0;
  state.targetScanTimer = 0;
  state.gameOver = false;
  state.running = false;
  state.paused = false;
  if (!state.online) {
    if (state.gameMode === "squad") spawnSquadTeams();
    else spawnBattleRoyale();
  }
  updateHUD();
  updateMapLabels();
}

function createWeaponModel(id, level = 1, skinId = "standard") {
  const model = new THREE.Group();
  const dark = 0x252e2e;
  const metal = 0x59645f;
  if (id === "mx15") {
    addBox(model, 0, 0, 0, 0.13, 0.14, 0.42, 0x303b3e);
    addBox(model, 0, 0.045, 0.14, 0.055, 0.035, 0.36, 0x7b8886);
    addBox(model, 0, -0.13, -0.015, 0.085, 0.19, 0.11, 0x252d2f);
    addBox(model, 0, -0.18, 0.11, 0.1, 0.16, 0.09, 0x39463f);
    addBox(model, 0, 0.015, 0.32, 0.04, 0.04, 0.16, 0x89908a);
  } else if (id === "viper") {
    addBox(model, 0, 0, 0, 0.15, 0.15, 0.46, dark);
    addBox(model, 0, 0.055, 0.17, 0.06, 0.035, 0.45, metal);
    addBox(model, 0, -0.14, -0.01, 0.1, 0.2, 0.12, dark);
    addBox(model, 0, 0.01, 0.43, 0.045, 0.045, 0.18, 0x89908a);
    addBox(model, 0, -0.19, 0.05, 0.08, 0.18, 0.09, 0x39463f);
  } else if (id === "breaker") {
    addBox(model, 0, 0, -0.02, 0.17, 0.17, 0.54, dark);
    addBox(model, 0, 0.045, 0.26, 0.07, 0.07, 0.68, metal);
    addBox(model, 0, -0.13, -0.18, 0.11, 0.18, 0.29, 0x39463f);
    addBox(model, 0, -0.14, 0.14, 0.13, 0.22, 0.16, dark);
    addBox(model, 0, 0.035, 0.05, 0.22, 0.1, 0.18, 0x697565);
  } else if (id === "sentinel") {
    addBox(model, 0, 0, -0.04, 0.16, 0.16, 0.56, dark);
    addBox(model, 0, 0.045, 0.26, 0.055, 0.055, 1.02, metal);
    addBox(model, 0, -0.14, -0.16, 0.1, 0.2, 0.25, 0x39463f);
    addBox(model, 0, 0.15, 0.04, 0.12, 0.13, 0.27, 0x313a39);
    addBox(model, 0, 0.15, 0.05, 0.055, 0.08, 0.32, 0x89908a);
  } else if (id === "mammoth") {
    addBox(model, 0, 0, 0, 0.2, 0.19, 0.85, 0x323d38);
    addBox(model, 0, 0.055, 0.32, 0.1, 0.065, 0.78, metal);
    addBox(model, 0, -0.16, -0.05, 0.12, 0.24, 0.17, 0x252d2a);
    addBox(model, 0, -0.15, 0.16, 0.17, 0.23, 0.22, 0x56644b);
    addBox(model, 0, 0.17, 0.06, 0.11, 0.14, 0.2, 0x39463f);
  } else if (id === "v12") {
    addBox(model, 0, 0, 0, 0.2, 0.17, 0.5, 0x3d4742);
    addBox(model, 0, 0.055, 0.27, 0.08, 0.075, 0.68, 0x778079);
    addBox(model, 0, 0, 0.54, 0.14, 0.13, 0.16, 0x303a36);
    addBox(model, 0, -0.15, -0.08, 0.13, 0.2, 0.22, 0x634737);
    addBox(model, 0, -0.1, 0.19, 0.09, 0.18, 0.2, 0x39463f);
    addBox(model, 0, 0.16, 0.06, 0.12, 0.11, 0.17, 0xd4a652);
    if (level >= 2) addBox(model, 0, 0.11, 0.31, 0.1, 0.035, 0.38, 0xe9b875);
    if (level >= 3) {
      addBox(model, 0, -0.19, 0.12, 0.12, 0.045, 0.15, 0xffd66e);
      addBox(model, 0, 0.22, 0.08, 0.04, 0.035, 0.16, 0xffd66e);
    }
  } else if (id === "kai9") {
    addBox(model, 0, 0, 0.02, 0.15, 0.15, 0.43, 0x26373e);
    addBox(model, 0, 0.055, 0.22, 0.055, 0.055, 0.38, 0x596f78);
    addBox(model, 0, -0.13, -0.04, 0.095, 0.2, 0.16, 0x28353b);
    addBox(model, 0, -0.16, 0.1, 0.09, 0.2, 0.09, 0x445257);
    addBox(model, 0, 0, 0.45, 0.06, 0.06, 0.16, 0x55d9e7);
    addBox(model, 0, -0.08, 0.48, 0.13, 0.08, 0.2, 0x25343c);
  } else {
    addBox(model, 0, 0, 0, 0.16, 0.17, 0.82, dark);
    addBox(model, 0, 0.07, 0.29, 0.07, 0.05, 0.67, metal);
    addBox(model, 0, -0.15, -0.02, 0.11, 0.23, 0.14, 0x282e2a);
    addBox(model, 0, 0.015, 0.44, 0.045, 0.045, 0.33, 0x89908a);
    addBox(model, 0, 0.18, 0.06, 0.09, 0.12, 0.16, 0x39463f);
  }
  const weaponDetails = {
    mx15: [[0, 0.12, 0.1, 0.045, 0.035, 0.14, 0x55d9e7]],
    xr16: [[0, 0.2, 0.04, 0.13, 0.07, 0.22, 0x263b38], [0, -0.21, 0.05, 0.1, 0.04, 0.15, 0x9bdf93]],
    viper: [[0, 0.08, 0.53, 0.075, 0.07, 0.12, 0x323d40]],
    breaker: [[0, -0.08, 0.25, 0.2, 0.055, 0.27, 0x8a6c4b]],
    sentinel: [[0, 0.22, 0.03, 0.14, 0.035, 0.05, 0x9bbcff]],
    mammoth: [[0, -0.015, 0.19, 0.24, 0.2, 0.28, 0x565a39]],
    v12: [[0, 0.1, 0.53, 0.16, 0.045, 0.04, 0xffcc58]],
    kai9: [[0, 0.11, 0.16, 0.09, 0.035, 0.2, 0x55d9e7]],
  };
  for (const [x, y, z, width, height, depth, color] of weaponDetails[id] ?? []) {
    addBox(model, x, y, z, width, height, depth, color);
  }
  const sightPositions = {
    mx15: [-0.08, 0.34],
    xr16: [-0.06, 0.55],
    viper: [-0.05, 0.35],
    breaker: [-0.1, 0.52],
    sentinel: [-0.12, 0.74],
    mammoth: [-0.08, 0.62],
    v12: [-0.08, 0.55],
    kai9: [-0.06, 0.34],
  }[id] ?? [-0.08, 0.4];
  if (id === "sentinel") {
    addBox(model, 0, 0.24, 0.25, 0.13, 0.12, 0.42, 0x26394a);
    addBox(model, 0, 0.25, 0.25, 0.035, 0.045, 0.25, 0x9bbcff);
    addBox(model, 0, 0.18, sightPositions[0], 0.08, 0.04, 0.09, metal);
  } else {
    addBox(model, 0, 0.16, sightPositions[0], 0.045, 0.08, 0.045, metal);
    addBox(model, 0, 0.16, sightPositions[1], 0.045, 0.08, 0.045, metal);
    addBox(model, 0, 0.205, (sightPositions[0] + sightPositions[1]) / 2, 0.08, 0.035, 0.12, 0x273b40);
    addBox(model, 0, 0.228, (sightPositions[0] + sightPositions[1]) / 2, 0.025, 0.012, 0.035, id === "kai9" ? 0x55d9e7 : 0xe9b875);
  }
  const finish = WEAPON_SKIN_CATALOG[skinId] ?? WEAPON_SKIN_CATALOG.standard;
  if (skinId !== "standard") {
    model.traverse((part) => {
      if (!part.isMesh || !part.material?.color) return;
      part.material.color.lerp(new THREE.Color(finish.body), 0.38);
      part.material.metalness = 0.28;
    });
    addBox(model, 0, 0.118, 0.04, 0.035, 0.018, 0.46, finish.accent);
  }
  model.userData.weaponSkinId = skinId;
  model.userData.weaponId = id;
  model.position.set(0.42, 1.3, 0.28);
  model.rotation.x = -0.06;
  return model;
}

function createWeaponPickup(weaponIndex, x, z, ammoCount, level = 1) {
  const weapon = WEAPONS[weaponIndex];
  const group = new THREE.Group();
  group.position.set(x, 0.12, z);

  const weaponModel = createWeaponModel(weapon.id, level);
  weaponModel.position.set(0, 0.32, 0);
  weaponModel.rotation.y = Math.PI * 0.25;
  weaponModel.scale.setScalar(0.78);
  group.add(weaponModel);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.025, 6, 28),
    new THREE.MeshBasicMaterial({ color: weapon.id === "breaker" ? 0xffc15e : 0x66e4ed }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  group.add(halo);
  const innerHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.012, 5, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }),
  );
  innerHalo.rotation.x = -Math.PI / 2;
  innerHalo.position.y = 0.05;
  group.add(innerHalo);
  worldGroup.add(group);
  weaponPickups.push({ group, kind: "weapon", weaponIndex, ammoCount, level, phase: Math.random() * Math.PI * 2 });
}

function createAmmoPickup(weaponIndex, x, z, ammoCount) {
  const weapon = WEAPONS[weaponIndex];
  const group = new THREE.Group();
  group.position.set(x, 0.1, z);
  const crate = new THREE.Group();
  addBox(crate, 0, 0.16, 0, 0.54, 0.3, 0.42, 0x38443c);
  addBox(crate, 0, 0.32, 0, 0.58, 0.055, 0.45, 0xd7b85e);
  addBox(crate, 0, 0.17, 0.22, 0.22, 0.11, 0.018, 0x202925);
  addBox(crate, 0, 0.17, 0.235, 0.12, 0.035, 0.02, 0xffd66e);
  group.add(crate);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.025, 6, 28),
    new THREE.MeshBasicMaterial({ color: 0xffd66e }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  worldGroup.add(group);
  weaponPickups.push({
    group, kind: "ammo", weaponIndex, ammoCount,
    phase: Math.random() * Math.PI * 2,
  });
}

function createAirdrop(x, z) {
  const group = new THREE.Group();
  group.position.set(x, 38, z);
  const crate = new THREE.Group();
  addBox(crate, 0, 0.24, 0, 1.05, 0.48, 0.88, 0x7f4537);
  addBox(crate, 0, 0.5, 0, 1.12, 0.09, 0.94, 0xe7bd62);
  addBox(crate, 0, 0.25, 0.46, 0.4, 0.15, 0.04, 0x172322);
  addBox(crate, 0, 0.25, 0.49, 0.22, 0.05, 0.025, 0xffda73);
  group.add(crate);
  const canopy = createParachute();
  canopy.visible = true;
  canopy.scale.setScalar(1.05);
  canopy.position.y = -0.5;
  group.add(canopy);
  const flare = new THREE.PointLight(0xff9a5c, 12, 18, 2);
  flare.position.set(0, 1.1, 0);
  group.add(flare);
  worldGroup.add(group);
  weaponPickups.push({
    group, kind: "airdrop", weaponIndex: 0, ammoCount: 0,
    phase: Math.random() * Math.PI * 2, landed: false,
  });
}

function scheduleAirdrop(dt) {
  if (!state.running || state.dropActive) return;
  state.airDropTimer -= dt;
  if (state.airDropTimer > 0) return;
  const airDropCount = weaponPickups.filter((pickup) => pickup.kind === "airdrop").length;
  if (airDropCount < 2) {
    const landingSites = [
      [-112, -42], [-68, -109], [11, -117], [74, -86], [112, -30],
      [105, 70], [36, 112], [-44, 106], [-110, 65], [-121, 0], [-46, 14],
    ];
    const start = Math.floor(Math.random() * landingSites.length);
    for (let offset = 0; offset < landingSites.length; offset++) {
      const [x, z] = landingSites[(start + offset) % landingSites.length];
      if (!collidesAt(x, z, 3)) {
        createAirdrop(x, z);
        showToast("AIRDROP DETECTADO · LOCALIZA O SINAL DOURADO");
        break;
      }
    }
  }
  state.airDropTimer = 34;
}

function updateWeaponPickups(dt) {
  let closestPickup = null;
  let closestDistance = 3.2;
  for (const pickup of weaponPickups) {
    pickup.phase += dt * 1.7;
    if (pickup.kind === "airdrop") {
      if (!pickup.landed) {
        pickup.group.position.y = Math.max(0.08, pickup.group.position.y - dt * 4.2);
        if (pickup.group.position.y <= 0.08) {
          pickup.landed = true;
          pickup.group.children[1].visible = false;
        }
      } else {
        pickup.group.children[0].rotation.y += dt * 0.18;
      }
    } else {
      const weaponModel = pickup.group.children[0];
      weaponModel.position.y = 0.32 + Math.sin(pickup.phase) * 0.07;
      weaponModel.rotation.y += dt * 0.18;
    }

    const distance = Math.hypot(
      player.position.x - pickup.group.position.x,
      player.position.z - pickup.group.position.z,
    );
    if (pickup.kind === "airdrop" && !pickup.landed) continue;
    if (distance < closestDistance) {
      closestPickup = pickup;
      closestDistance = distance;
    }
  }
  nearbyWeaponPickup = closestPickup;
  ui.pickupPrompt.hidden = !closestPickup;
  ui.pickupPrompt.querySelector("span").textContent = closestPickup?.kind === "airdrop" ? "ABRIR SUPRIMENTOS" : "PEGAR ITEM";
  if (closestPickup) {
    const weaponName = closestPickup.kind === "weapon"
      ? getWeaponStats(closestPickup.weaponIndex).name
      : WEAPONS[closestPickup.weaponIndex].name;
    ui.pickupName.textContent = closestPickup.kind === "airdrop"
      ? "AIRDROP · SUPRIMENTO RARO"
      : closestPickup.kind === "ammo"
        ? `MUNIÇÃO ${weaponName} · +${closestPickup.ammoCount}`
        : `${weaponName} · ${closestPickup.ammoCount} MUNIÇÕES`;
  }
}

function collectWeaponPickup() {
  const pickup = nearbyWeaponPickup;
  if (!state.running || !pickup) return;
  if (pickup.kind === "airdrop") {
    const available = WEAPONS.map((weapon, index) => index)
      .filter((index) => index !== STARTING_WEAPON_INDEX
        && !state.ownedWeapons.has(index)
        && (index !== KAI_RUSH_WEAPON_INDEX || profile.selectedOperator === "striker"));
    if (available.length && state.ownedWeapons.size < 6) {
      const lootIndex = available[Math.floor(Math.random() * available.length)];
      const weapon = WEAPONS[lootIndex];
      state.ownedWeapons.add(lootIndex);
      state.weaponLevels[lootIndex] = 1;
      state.weaponKills[lootIndex] = 0;
      state.ammo[lootIndex] = { magazine: weapon.magazine, reserve: weapon.reserve };
      selectWeapon(lootIndex);
      showToast(`AIRDROP · ${weapon.name} OBTIDA`);
    } else {
      const ammo = state.ammo[state.weaponIndex];
      const weapon = getWeaponStats(state.weaponIndex);
      ammo.reserve = Math.min(weapon.reserve, ammo.reserve + Math.ceil(weapon.magazine * 0.6));
      state.health = Math.min(100, state.health + 20);
      showToast("AIRDROP · MUNIÇÃO E KIT MÉDICO");
    }
    removeWeaponPickup(pickup);
    updateHUD();
    return;
  }
  if (pickup.kind === "ammo") {
    if (!state.ownedWeapons.has(pickup.weaponIndex)) {
      showToast(`PEGUE A ${WEAPONS[pickup.weaponIndex].name} PARA USAR ESTA MUNIÇÃO`);
      return;
    }
    if (pickup.weaponIndex === KAI_RUSH_WEAPON_INDEX && profile.selectedOperator !== "striker") {
      showToast("KAI-9 RUSH · ARMA EXCLUSIVA DO KAI");
      return;
    }
    const ammo = state.ammo[pickup.weaponIndex];
    const pickupWeapon = getWeaponStats(pickup.weaponIndex);
    const maxReserve = pickupWeapon.reserve;
    const amount = Math.min(maxReserve - ammo.reserve, pickup.ammoCount);
    if (amount <= 0) {
      showToast("RESERVA DE MUNIÇÃO CHEIA");
      return;
    }
    ammo.reserve += amount;
    removeWeaponPickup(pickup);
    updateHUD();
    showToast(`+${amount} MUNIÇÕES · ${pickupWeapon.name}`);
    return;
  }

  const oldWeaponIndex = state.weaponIndex;
  const oldWeaponAmmo = state.ammo[oldWeaponIndex];
  if (!state.ownedWeapons.has(pickup.weaponIndex) && state.ownedWeapons.size >= MAX_WEAPONS) {
    const dropPosition = player.position.clone().add(new THREE.Vector3(
      Math.sin(state.yaw) * 1.3, 0, Math.cos(state.yaw) * 1.3,
    ));
    createWeaponPickup(oldWeaponIndex, dropPosition.x, dropPosition.z, oldWeaponAmmo.magazine + oldWeaponAmmo.reserve, state.weaponLevels[oldWeaponIndex]);
    state.ownedWeapons.delete(oldWeaponIndex);
  }

  const weapon = WEAPONS[pickup.weaponIndex];
  if (state.ownedWeapons.has(pickup.weaponIndex)) {
    state.ammo[pickup.weaponIndex].reserve = Math.min(
      weapon.reserve,
      state.ammo[pickup.weaponIndex].reserve + pickup.ammoCount,
    );
    removeWeaponPickup(pickup);
    updateHUD();
    showToast(`MUNIÇÃO COLETADA · ${weapon.name}`);
    return;
  }
  state.ownedWeapons.add(pickup.weaponIndex);
  state.weaponLevels[pickup.weaponIndex] = pickup.level ?? 1;
  state.ammo[pickup.weaponIndex] = {
    magazine: Math.min(weapon.magazine, Math.max(0, pickup.ammoCount)),
    reserve: Math.min(weapon.reserve, Math.max(0, pickup.ammoCount - weapon.magazine)),
  };
  removeWeaponPickup(pickup);
  selectWeapon(pickup.weaponIndex);
  showToast(`${weapon.name} COLETADA · MOCHILA ${state.ownedWeapons.size}/6`);
}

function removeWeaponPickup(pickup) {
  const index = weaponPickups.indexOf(pickup);
  if (index >= 0) weaponPickups.splice(index, 1);
  worldGroup.remove(pickup.group);
  disposeObject(pickup.group);
  nearbyWeaponPickup = null;
  ui.pickupPrompt.hidden = true;
}

function createCharacter(outfit, isPlayer = false, enemyVariant = 0, team = "red", isRemotePlayer = false) {
  const enemyUniforms = [
    { cloth: 0xa3574c, vest: 0x594044, trim: 0xff8874, helmet: 0x855047 },
    { cloth: 0x977044, vest: 0x534431, trim: 0xffc46a, helmet: 0xa48a58 },
    { cloth: 0x755d89, vest: 0x423958, trim: 0xd7a4ff, helmet: 0x68567c },
  ];
  const allyUniforms = [
    { cloth: 0x397d83, vest: 0x254d55, trim: 0x78e0d7, helmet: 0x4f9895 },
    { cloth: 0x536e9a, vest: 0x303f5e, trim: 0x9bc7ff, helmet: 0x758cb5 },
  ];
  const colors = isPlayer
    ? outfitColors[outfit]
    : team === "blue"
      ? allyUniforms[enemyVariant % allyUniforms.length]
      : enemyUniforms[enemyVariant % enemyUniforms.length];
  const group = new THREE.Group();
  group.userData.team = isPlayer ? "blue" : team;
  const parts = {};
  const makePart = (name, geometry, color, x, y, z, options = {}) => {
    const mesh = new THREE.Mesh(geometry, material(color, 0.72, options.material ?? {}));
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    parts[name] = mesh;
    return mesh;
  };
  const sphere = new THREE.SphereGeometry(0.2, 10, 8);
  const torso = makePart("torso", new THREE.CapsuleGeometry(0.22, 0.48, 5, 9), colors.cloth, 0, 1.31, 0, {
    material: fabricMaterial,
  });
  torso.rotation.x = -0.05;
  makePart("neck", new THREE.CapsuleGeometry(0.1, 0.12, 3, 6), 0x3d4742, 0, 1.78, 0);
  makePart("vest", new THREE.BoxGeometry(0.57, 0.62, 0.36), colors.vest, 0, 1.35, -0.035);
  makePart("chestPlate", new THREE.BoxGeometry(0.39, 0.24, 0.055), colors.helmet, 0, 1.48, 0.198);
  makePart("chestStripe", new THREE.BoxGeometry(0.28, 0.04, 0.02), colors.trim, 0, 1.57, 0.23);
  makePart("strapLeft", new THREE.BoxGeometry(0.045, 0.28, 0.035), colors.helmet, -0.235, 1.46, 0.192);
  makePart("strapRight", new THREE.BoxGeometry(0.045, 0.28, 0.035), colors.helmet, 0.235, 1.46, 0.192);
  makePart("belt", new THREE.BoxGeometry(0.56, 0.12, 0.34), 0x282e2a, 0, 0.98, 0);
  makePart("beltBuckle", new THREE.BoxGeometry(0.16, 0.1, 0.035), colors.trim, 0, 0.98, 0.185);
  makePart("pouch1", new THREE.BoxGeometry(0.14, 0.16, 0.12), colors.helmet, -0.18, 1.07, 0.22);
  makePart("pouch2", new THREE.BoxGeometry(0.14, 0.16, 0.12), colors.helmet, 0.18, 1.07, 0.22);
  makePart("pouchFastener1", new THREE.BoxGeometry(0.07, 0.035, 0.018), colors.trim, -0.18, 1.105, 0.284);
  makePart("pouchFastener2", new THREE.BoxGeometry(0.07, 0.035, 0.018), colors.trim, 0.18, 1.105, 0.284);
  makePart("head", new THREE.SphereGeometry(0.22, 12, 10), 0xb38b71, 0, 1.96, 0.015);
  makePart("helmet", new THREE.SphereGeometry(0.25, 12, 8, 0, Math.PI * 2, 0, 1.65), colors.helmet, 0, 2.07, 0.005);
  makePart("helmetBrim", new THREE.BoxGeometry(0.49, 0.06, 0.33), colors.vest, 0, 2.02, 0.05);
  const astralCrest = makePart("astralCrest", new THREE.ConeGeometry(0.075, 0.34, 6), 0xf2d477, 0, 2.31, 0.015, {
    material: { emissive: 0xf2d477, emissiveIntensity: 0.22, metalness: 0.25 },
  });
  astralCrest.visible = false;
  for (const side of [-1, 1]) {
    const wing = makePart(`astralWing${side}`, new THREE.BoxGeometry(0.2, 0.055, 0.14), 0xf2d477, side * 0.2, 2.13, 0.015, {
      material: { emissive: 0x8c62dc, emissiveIntensity: 0.18, metalness: 0.25 },
    });
    wing.rotation.z = side * -0.22;
    wing.visible = false;
  }
  makePart("visor", new THREE.BoxGeometry(0.35, 0.075, 0.09), 0x202c31, 0, 2, 0.19, { material: { metalness: 0.35 } });
  makePart("eyeLeft", new THREE.SphereGeometry(0.025, 8, 6), 0x9be5df, -0.07, 1.955, 0.213, {
    material: { emissive: 0x215458, emissiveIntensity: 0.18 },
  });
  makePart("eyeRight", new THREE.SphereGeometry(0.025, 8, 6), 0x9be5df, 0.07, 1.955, 0.213, {
    material: { emissive: 0x215458, emissiveIntensity: 0.18 },
  });
  makePart("helmetBand", new THREE.BoxGeometry(0.28, 0.03, 0.02), colors.trim, 0, 2.02, 0.245, { material: { emissive: colors.trim, emissiveIntensity: 0.16 } });
  const fieldCap = makePart("fieldCap", new THREE.SphereGeometry(0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xb08a54, 0, 2.03, 0);
  fieldCap.visible = false;
  const capBrim = makePart("capBrim", new THREE.BoxGeometry(0.34, 0.035, 0.2), 0x594a35, 0, 2.005, 0.16);
  capBrim.visible = false;
  makePart("faceMask", new THREE.BoxGeometry(0.26, 0.12, 0.07), 0x303a38, 0, 1.88, 0.16);
  makePart("earpiece", new THREE.BoxGeometry(0.08, 0.15, 0.13), colors.vest, -0.22, 1.99, -0.01);
  makePart("radio", new THREE.BoxGeometry(0.13, 0.2, 0.1), 0x252c29, 0.18, 1.36, -0.25);

  const armGeo = new THREE.CapsuleGeometry(0.095, 0.46, 3, 7);
  for (const side of [-1, 1]) {
    const arm = makePart(`arm${side}`, armGeo, colors.cloth, side * 0.39, 1.39, 0.03, {
      material: fabricMaterial,
    });
    arm.rotation.z = side * -0.18;
    const shoulder = makePart(`shoulder${side}`, sphere, colors.vest, side * 0.35, 1.58, 0);
    shoulder.scale.set(0.88, 0.9, 0.84);
    makePart(`elbow${side}`, new THREE.SphereGeometry(0.105, 8, 6), colors.helmet, side * 0.42, 1.29, 0.04);
    makePart(`glove${side}`, new THREE.BoxGeometry(0.15, 0.13, 0.13), 0x252d2a, side * 0.4, 1.1, 0.1);
    const leg = makePart(`leg${side}`, new THREE.CapsuleGeometry(0.105, 0.53, 3, 7), colors.vest, side * 0.16, 0.55, 0, {
      material: fabricMaterial,
    });
    leg.rotation.z = side * 0.025;
    makePart(`knee${side}`, new THREE.BoxGeometry(0.2, 0.14, 0.1), colors.cloth, side * 0.16, 0.48, 0.13);
    makePart(`kneeMark${side}`, new THREE.BoxGeometry(0.11, 0.035, 0.025), colors.trim, side * 0.16, 0.48, 0.19);
    makePart(`boot${side}`, new THREE.BoxGeometry(0.23, 0.14, 0.35), 0x222a27, side * 0.16, 0.14, 0.06);
    makePart(`bootSole${side}`, new THREE.BoxGeometry(0.24, 0.035, 0.36), 0x141b19, side * 0.16, 0.065, 0.06);
  }
  makePart("pack", new THREE.BoxGeometry(0.44, 0.52, 0.2), colors.vest, 0, 1.39, -0.29);
  makePart("radioAntenna", new THREE.CylinderGeometry(0.012, 0.018, 0.44, 6), 0x89908a, 0.16, 1.82, -0.34);
  makePart("packPocket", new THREE.BoxGeometry(0.25, 0.16, 0.035), colors.helmet, 0, 1.27, -0.405);
  makePart("badge", new THREE.BoxGeometry(0.13, 0.12, 0.025), colors.trim, -0.16, 1.48, 0.2);
  makePart("packStripe", new THREE.BoxGeometry(0.24, 0.05, 0.025), colors.trim, 0, 1.51, -0.405, {
    material: { emissive: colors.trim, emissiveIntensity: 0.1 },
  });
  const hood = makePart("hood", new THREE.TorusGeometry(0.18, 0.075, 7, 12), colors.vest, 0, 1.77, -0.14);
  hood.rotation.x = Math.PI / 2;
  hood.visible = false;
  const hair = makePart("hair", new THREE.SphereGeometry(0.22, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0x342c28, 0, 2.08, -0.01);
  hair.visible = false;
  for (const [name, x, z] of [["hairSideLeft", -0.17, 0.01], ["hairSideRight", 0.17, 0.01]]) {
    const sideHair = makePart(name, new THREE.SphereGeometry(0.075, 8, 6), 0x342c28, x, 1.99, z);
    sideHair.visible = false;
  }
  const fringe = makePart("hairFringe", new THREE.ConeGeometry(0.1, 0.22, 7), 0x342c28, 0, 2.02, 0.14);
  fringe.rotation.x = Math.PI / 2;
  fringe.visible = false;
  const ponytail = makePart("hairPonytail", new THREE.CapsuleGeometry(0.07, 0.37, 3, 7), 0x593a2c, 0, 1.78, -0.2);
  ponytail.rotation.x = -0.2;
  ponytail.visible = false;
  for (const [name, x, y, z] of [
    ["hairCurl1", -0.13, 2.08, 0.02], ["hairCurl2", 0, 2.12, -0.02],
    ["hairCurl3", 0.13, 2.08, 0.02], ["hairCurl4", 0, 2.05, 0.11],
  ]) {
    const curl = makePart(name, new THREE.SphereGeometry(0.105, 8, 7), 0x30231f, x, y, z);
    curl.visible = false;
  }

  const weaponModel = createWeaponModel(
    isPlayer ? WEAPONS[state.weaponIndex].id : "xr16",
    1,
    isPlayer ? profile.equippedWeaponSkin : "standard",
  );
  group.add(weaponModel);
  parts.rifle = weaponModel;
  if (isPlayer) {
    const parachute = createParachute();
    group.add(parachute);
    parts.parachute = parachute;
  }

  const shieldMaterial = new THREE.MeshStandardMaterial({
    color: 0x64e5ee,
    emissive: 0x0c7887,
    emissiveIntensity: 0.32,
    transparent: true,
    opacity: 0.18,
    metalness: 0.2,
    roughness: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(-0.49, 0.6);
  shieldShape.lineTo(0.49, 0.6);
  shieldShape.lineTo(0.44, -0.27);
  shieldShape.lineTo(0, -0.64);
  shieldShape.lineTo(-0.44, -0.27);
  shieldShape.closePath();
  const shield = new THREE.Mesh(new THREE.ShapeGeometry(shieldShape), shieldMaterial);
  shield.name = "shield";
  shield.position.set(0, 1.1, 0.7);
  shield.visible = false;
  group.add(shield);
  parts.shield = shield;
  if (!isPlayer && enemyVariant % 3 === 2) {
    for (const name of ["helmet", "helmetBrim", "helmetBand", "visor", "vest", "chestPlate", "chestStripe", "strapLeft", "strapRight", "pouch1", "pouch2", "pouchFastener1", "pouchFastener2", "pack", "packPocket", "packStripe", "radio", "badge", "faceMask"]) {
      parts[name].visible = false;
    }
    parts.hood.visible = true;
    parts.hood.material.color.setHex(colors.vest);
    parts.hair.visible = true;
  }
  if (isRemotePlayer) {
    for (const name of [
      "helmetBrim", "helmetBand", "eyeLeft", "eyeRight", "chestStripe", "strapLeft", "strapRight",
      "beltBuckle", "pouch1", "pouch2", "pouchFastener1", "pouchFastener2", "earpiece", "radio",
      "radioAntenna", "packPocket", "packStripe", "badge", "elbow1", "elbow-1", "kneeMark1",
      "kneeMark-1", "bootSole1", "bootSole-1",
    ]) parts[name].visible = false;
  }
  const hitMeshes = [parts.torso, parts.vest, parts.head, parts.helmet, parts.arm1, parts["arm-1"], parts.leg1, parts["leg-1"]];
  group.userData.hitMeshes = hitMeshes;
  group.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = !isRemotePlayer;
      child.receiveShadow = !isRemotePlayer;
    }
  });
  return { group, parts, hitMeshes };
}

function spawnBattleRoyale() {
  const dropZones = [
    [-151, -62], [-93, -150], [11, -164], [103, -124], [157, -47],
    [145, 91], [58, 155], [-50, 157], [-138, 100], [-168, 1], [-55, 30],
  ];
  dropZones.forEach((position, index) => createCombatBot("red", position, index));
  state.zoneCenterX = Math.round((Math.random() - 0.5) * 24);
  state.zoneCenterZ = Math.round((Math.random() - 0.5) * 24);
  state.zoneStage = 0;
  state.zoneRadius = BR_ZONE_RADII[0];
  state.zoneTimer = 90;
  state.zoneDamageTimer = 1;
  state.zoneOutside = false;
  createZoneBoundary();
  updateHUD();
}

function createZoneBoundary() {
  if (state.zoneMesh) {
    worldGroup.remove(state.zoneMesh);
    state.zoneMesh.geometry.dispose();
    state.zoneMesh.material.dispose();
  }
  const innerRadius = Math.max(0, state.zoneRadius - 2.4);
  state.zoneMesh = new THREE.Mesh(
    new THREE.RingGeometry(innerRadius, state.zoneRadius, 128),
    new THREE.MeshBasicMaterial({
      color: 0x42a5ff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  state.zoneMesh.rotation.x = -Math.PI / 2;
  state.zoneMesh.position.set(state.zoneCenterX, 0.08, state.zoneCenterZ);
  worldGroup.add(state.zoneMesh);
}

function formatZoneTimer(seconds) {
  const remaining = Math.ceil(Math.max(0, seconds));
  return `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
}

function updateBattleRoyaleZone(dt) {
  if (!state.running || state.gameMode !== "battle-royale") return;
  if (state.zoneStage < BR_ZONE_RADII.length - 1) {
    state.zoneTimer -= dt;
    if (state.zoneTimer <= 0) {
      state.zoneStage++;
      state.zoneRadius = BR_ZONE_RADII[state.zoneStage];
      state.zoneTimer = 90;
      state.zoneDamageTimer = Math.min(state.zoneDamageTimer, 0.3);
      createZoneBoundary();
      showToast(`ZONA AZUL DIMINUIU · ETAPA ${state.zoneStage + 1}`);
    }
  }
  const playerDistance = Math.hypot(player.position.x - state.zoneCenterX, player.position.z - state.zoneCenterZ);
  const outside = playerDistance > state.zoneRadius;
  if (outside !== state.zoneOutside) {
    state.zoneOutside = outside;
    showToast(outside ? "FORA DA ZONA AZUL · VOLTE PARA A ÁREA SEGURA" : "VOCÊ ESTÁ NA ZONA SEGURA");
  }
  $("#zone-status").classList.toggle("danger", outside);
  ui.zoneTimer.textContent = state.zoneStage === BR_ZONE_RADII.length - 1
    ? "FINAL"
    : formatZoneTimer(state.zoneTimer);
  state.zoneDamageTimer -= dt;
  if (state.zoneDamageTimer > 0) return;
  state.zoneDamageTimer = 1;
  if (outside) damagePlayer(7);
  for (const bot of [...enemies, ...allies]) {
    const distance = Math.hypot(bot.model.position.x - state.zoneCenterX, bot.model.position.z - state.zoneCenterZ);
    if (distance <= state.zoneRadius) continue;
    bot.health -= 12;
    if (bot.health <= 0) {
      const position = bot.model.position.clone();
      removeCombatBot(bot);
      makeImpact(position, 0x42a5ff);
    }
  }
  if (!state.online && enemies.length === 0 && state.running) finishGame(true);
  else updateHUD();
}

function spawnSquadTeams() {
  const allyPositions = [[-4, 17], [4, 17], [-7, 11]];
  const enemyPositions = [[-18, -12], [18, -15], [-25, 8], [25, 19]];
  allyPositions.forEach((position, index) => createCombatBot("blue", position, index));
  enemyPositions.forEach((position, index) => createCombatBot("red", position, index));
  ui.wave.textContent = "4V4";
  updateHUD();
}

function createCombatBot(team, position, variant) {
  const model = createCharacter("enemy", false, variant, team);
  model.group.position.set(position[0], 0, position[1]);
  worldGroup.add(model.group);
  const list = team === "blue" ? allies : enemies;
  const squadNumber = team === "blue" ? allies.length + 2 : null;
  const bot = {
    model: model.group,
    parts: model.parts,
    hitMeshes: model.hitMeshes,
    team,
    health: 100 + (state.wave - 1) * 12,
    maxHealth: 100 + (state.wave - 1) * 12,
    speed: 1.65 + Math.random() * 0.5,
    role: ["rusher", "flanker", "anchor"][variant % 3],
    strafeSign: Math.random() < 0.5 ? -1 : 1,
    strafeTimer: 1 + Math.random() * 2,
    evadeTimer: 0,
    baseCloth: model.parts.torso.material.color.getHex(),
    fireCooldown: 0.8 + Math.random() * 1.2,
    hitFlash: 0,
    walkTime: Math.random() * 5,
    tag: `${team === "blue" ? "ALIADO" : "HOSTIL"} ${String(list.length + 1).padStart(2, "0")}`,
    scanNode: createScanMarker(),
    squadNumber,
    squadNode: squadNumber ? createSquadNumberBadge(squadNumber) : null,
  };
  list.push(bot);
  ui.scanOverlay.append(bot.scanNode);
  if (bot.squadNode) ui.scanOverlay.append(bot.squadNode);
  return bot;
}

function createSquadNumberBadge(number) {
  const marker = document.createElement("span");
  marker.className = `squad-marker squad-marker-${number}`;
  marker.textContent = String(number);
  marker.setAttribute("aria-label", `Aliado ${number}`);
  marker.hidden = true;
  return marker;
}

function createScanMarker() {
  const marker = document.createElement("div");
  marker.className = "scan-marker";
  marker.hidden = true;
  const dot = document.createElement("i");
  const label = document.createElement("span");
  marker.append(dot, label);
  marker.userDataLabel = label;
  return marker;
}

function applyClothing() {
  if (!playerParts) return;
  const parts = playerParts.parts;
  const top = clothingCatalog.top[profile.equippedClothing.top];
  const pants = clothingCatalog.pants[profile.equippedClothing.pants];
  const head = clothingCatalog.head[profile.equippedClothing.head];
  const hair = clothingCatalog.hair[profile.equippedClothing.hair];
  const setColors = (names, color) => {
    for (const name of names) parts[name].material.color.setHex(color);
  };
  const tacticalGear = top.type !== "casual";
  for (const name of ["vest", "chestPlate", "chestStripe", "strapLeft", "strapRight", "pouch1", "pouch2", "pouchFastener1", "pouchFastener2", "pack", "packPocket", "packStripe", "radio", "radioAntenna", "badge", "shoulder1", "shoulder-1"]) {
    parts[name].visible = tacticalGear;
  }
  parts.hood.visible = Boolean(top.hood) && !tacticalGear;
  const showHair = head.type === "none" || head.type === "cap";
  const hairParts = ["hair", "hairSideLeft", "hairSideRight", "hairFringe", "hairPonytail", "hairCurl1", "hairCurl2", "hairCurl3", "hairCurl4"];
  for (const name of hairParts) parts[name].visible = false;
  if (showHair) {
    parts.hair.material.color.setHex(hair.color);
    if (hair.style === "short") {
      parts.hair.visible = true;
    } else if (hair.style === "fade") {
      parts.hair.visible = true;
      parts.hairSideLeft.visible = true;
      parts.hairSideRight.visible = true;
      parts.hairFringe.visible = true;
    } else if (hair.style === "curls") {
      for (const name of ["hairCurl1", "hairCurl2", "hairCurl3", "hairCurl4"]) {
        parts[name].visible = true;
        parts[name].material.color.setHex(hair.color);
      }
    } else if (hair.style === "long") {
      parts.hair.visible = true;
      parts.hairPonytail.visible = true;
      parts.hairPonytail.material.color.setHex(hair.color);
    }
    for (const name of ["hairSideLeft", "hairSideRight", "hairFringe"]) {
      parts[name].material.color.setHex(hair.color);
    }
  }
  parts.faceMask.visible = tacticalGear && head.type !== "none";

  if (top.type !== "uniform") {
    setColors(["torso", "arm1", "arm-1"], top.cloth);
    setColors(["vest", "pack", "shoulder1", "shoulder-1"], top.vest);
    setColors([
      "chestPlate", "strapLeft", "strapRight", "pouch1", "pouch2", "elbow1", "elbow-1", "packPocket",
    ], top.plate ?? top.vest);
    setColors(["chestStripe", "pouchFastener1", "pouchFastener2", "badge", "packStripe", "beltBuckle"], top.trim);
  }
  const trimColor = top.type === "uniform" ? outfitColors[state.outfit].trim : top.trim;
  parts.packStripe.material.emissive.setHex(trimColor);
  parts.packStripe.material.emissiveIntensity = top.glow ? 0.6 : 0.1;
  parts.chestStripe.material.emissive.setHex(trimColor);
  parts.chestStripe.material.emissiveIntensity = top.glow ? 0.42 : 0;
  if (top.rankPatch) {
    parts.badge.visible = true;
    parts.chestStripe.visible = true;
    setColors(["badge", "chestStripe"], top.trim);
  }
  if (pants.type !== "uniform") {
    setColors(["leg1", "leg-1"], pants.cloth);
    setColors(["knee1", "knee-1"], pants.knee ?? pants.cloth);
    setColors(["kneeMark1", "kneeMark-1"], pants.trim);
  }

  const capEquipped = head.type === "cap";
  parts.helmet.visible = head.type === "helmet" || head.type === "visor" || head.type === "astral";
  parts.helmetBrim.visible = head.type === "helmet" || head.type === "visor";
  parts.helmetBand.visible = parts.helmet.visible;
  parts.astralCrest.visible = head.type === "astral";
  parts.astralWing1.visible = head.type === "astral";
  parts["astralWing-1"].visible = head.type === "astral";
  parts.visor.visible = head.type === "visor";
  parts.fieldCap.visible = capEquipped;
  parts.capBrim.visible = capEquipped;
  if (head.type === "helmet") {
    parts.helmet.material.color.setHex(outfitColors[state.outfit].helmet);
    parts.helmetBrim.material.color.setHex(outfitColors[state.outfit].vest);
    parts.helmetBand.material.color.setHex(outfitColors[state.outfit].trim);
    parts.helmetBand.material.emissive.setHex(outfitColors[state.outfit].trim);
  } else if (head.type === "cap") {
    parts.fieldCap.material.color.setHex(head.color);
    parts.capBrim.material.color.setHex(head.brim);
  } else if (head.type === "visor") {
    parts.helmet.material.color.setHex(head.color);
    parts.helmetBrim.material.color.setHex(head.color);
    parts.helmetBand.material.color.setHex(head.trim);
    parts.helmetBand.material.emissive.setHex(head.trim);
    parts.visor.material.color.setHex(head.trim);
  } else if (head.type === "astral") {
    parts.helmet.material.color.setHex(head.color);
    parts.helmetBand.material.color.setHex(head.trim);
    parts.helmetBand.material.emissive.setHex(head.trim);
    for (const name of ["astralCrest", "astralWing1", "astralWing-1"]) {
      parts[name].material.color.setHex(head.trim);
      parts[name].material.emissive.setHex(head.color);
    }
  }
}

function applyOutfitColors() {
  if (!playerParts) return;
  const colors = outfitColors[state.outfit];
  for (const key of ["torso", "arm1", "arm-1"]) playerParts.parts[key].material.color.setHex(colors.cloth);
  for (const key of ["vest", "pack", "shoulder1", "shoulder-1", "helmetBrim"]) playerParts.parts[key].material.color.setHex(colors.vest);
  for (const key of [
    "chestPlate", "strapLeft", "strapRight", "pouch1", "pouch2", "pouchFastener1", "pouchFastener2",
    "elbow1", "elbow-1", "leg1", "leg-1", "knee1", "knee-1",
  ]) playerParts.parts[key].material.color.setHex(colors.helmet);
  playerParts.parts.helmet.material.color.setHex(colors.helmet);
  for (const key of ["helmetBand", "badge", "packStripe", "beltBuckle", "kneeMark1", "kneeMark-1"]) {
    playerParts.parts[key].material.color.setHex(colors.trim);
  }
  playerParts.parts.helmetBand.material.emissive.setHex(colors.trim);
  playerParts.parts.packStripe.material.emissive.setHex(colors.trim);
}

function selectOutfit(name) {
  if (!outfitColors[name] || !profile.ownedSkins.includes(name)) return;
  state.outfit = name;
  profile.selectedSkin = name;
  selectedOutfit = outfitColors[name];
  document.querySelectorAll(".outfit-option").forEach((button) => {
    button.classList.toggle("selected", button.dataset.outfit === name);
  });
  applyOutfitColors();
  applyClothing();
  saveProfile();
  updateProfileUI();
}

function selectMap(map) {
  if (map === "random") {
    const availableMaps = Object.keys(MAP_CATALOG).filter((mapId) => mapId !== state.map);
    state.map = availableMaps[Math.floor(Math.random() * availableMaps.length)];
  } else if (Object.hasOwn(MAP_CATALOG, map)) {
    state.map = map;
  } else {
    return;
  }
  state.mapChoice = map;
  document.querySelectorAll(".map-option").forEach((button) => {
    button.classList.toggle("selected", button.dataset.map === state.mapChoice);
  });
  buildWorld();
  showToast(`MAPA · ${MAP_CATALOG[state.map].name}`);
}

function updateMapLabels() {
  const map = MAP_CATALOG[state.map];
  document.documentElement.dataset.mapId = state.map;
  ui.mapLabel.textContent = map.name;
  ui.mapCode.textContent = map.code;
  $("#lobby-map-name").textContent = map.name;
  $("#lobby-map-landmark").textContent = map.landmark;
}

function startGame() {
  state.onlineInputElapsed = 0;
  buildWorld();
  state.running = true;
  state.paused = false;
  startAirdropSequence();
  $("#menu-screen").classList.add("hidden");
  $("#pause-screen").classList.remove("visible");
  ui.hud.classList.add("playing");
  clock.getDelta();
  lastMouseX = null;
  lastMouseY = null;
  requestMouseLock();
}

function startAirdropSequence() {
  state.dropActive = true;
  state.dropAltitude = 48;
  state.invulnerable = 9;
  state.airDropTimer = 14;
  const spawn = state.onlineSpawn ?? { x: 0, z: 12 };
  player.position.set(spawn.x, state.dropAltitude, spawn.z);
  playerParts.parts.parachute.visible = true;
  insertionPlane = createInsertionPlane();
  planeFlightTime = 0;
  showToast("SALTO INICIADO · PARAQUEDAS ABERTO");
}

function updateInsertion(dt) {
  if (insertionPlane) {
    planeFlightTime += dt;
    insertionPlane.position.x = Math.min(115, -112 + planeFlightTime * 24);
    insertionPlane.position.y = 52 + Math.sin(planeFlightTime * 2.2) * 0.6;
    if (insertionPlane.position.x >= 115) {
      worldGroup.remove(insertionPlane);
      disposeObject(insertionPlane);
      insertionPlane = null;
    }
  }
  if (!state.dropActive) return;
  state.dropAltitude = Math.max(0, state.dropAltitude - dt * 7.5);
  player.position.y = state.dropAltitude;
  if (state.dropAltitude === 0) {
    state.dropActive = false;
    playerParts.parts.parachute.visible = false;
    showToast("ATERRISSAGEM CONCLUÍDA · BOA CAÇADA");
  }
}

function requestMouseLock() {
  if (MOBILE_MODE) return;
  if (!canvas.requestPointerLock) {
    showToast("MODO ALTERNATIVO · MIRE MOVENDO O MOUSE");
    return;
  }
  try {
    const request = canvas.requestPointerLock();
    if (request && typeof request.catch === "function") {
      request.catch(() => showToast("MODO ALTERNATIVO · MIRE MOVENDO O MOUSE"));
    }
  } catch {
    showToast("MODO ALTERNATIVO · MIRE MOVENDO O MOUSE");
  }
}

function pauseGame() {
  if (!state.running || state.paused || state.gameOver) return;
  state.running = false;
  state.paused = true;
  state.mouseDown = false;
  $("#pause-screen").classList.add("visible");
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function resumeGame() {
  if (!state.paused || state.gameOver) return;
  state.paused = false;
  state.running = true;
  $("#pause-screen").classList.remove("visible");
  clock.getDelta();
  requestMouseLock();
}

function returnToMenu() {
  state.aiming = false;
  camera.fov = 54;
  camera.updateProjectionMatrix();
  ui.crosshair.classList.remove("aiming");
  const aimButton = document.querySelector(".mobile-aim-button");
  if (aimButton) aimButton.setAttribute("aria-pressed", "false");
  if (state.online) {
    window.dispatchEvent(new Event("game:online-ended"));
    state.online = false;
    state.onlinePlayerId = null;
    state.onlineSpawn = null;
  }
  state.paused = false;
  state.running = false;
  $("#pause-screen").classList.remove("visible");
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  buildWorld();
  $("#menu-screen").classList.remove("hidden");
  ui.hud.classList.remove("playing");
}

function onPointerLockChange() {
  if (!MOBILE_MODE && state.running && document.pointerLockElement !== canvas) pauseGame();
}
document.addEventListener("pointerlockchange", onPointerLockChange);

window.addEventListener("mousemove", (event) => {
  if (!state.running) return;
  if (document.pointerLockElement === canvas) {
    const sensitivity = aimSettings.cameraSensitivity / 65;
    state.yaw -= event.movementX * 0.0025 * sensitivity;
    state.pitch = THREE.MathUtils.clamp(state.pitch - event.movementY * 0.0025 * sensitivity, -0.45, 0.35);
  } else {
    if (lastMouseX !== null && lastMouseY !== null) {
      const sensitivity = aimSettings.cameraSensitivity / 65;
      state.yaw -= (event.clientX - lastMouseX) * 0.004 * sensitivity;
      state.pitch = THREE.MathUtils.clamp(state.pitch - (event.clientY - lastMouseY) * 0.004 * sensitivity, -0.45, 0.35);
    }
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
  }
});
window.addEventListener("wheel", (event) => {
  if (!state.running) return;
  event.preventDefault();
  state.pitch = THREE.MathUtils.clamp(state.pitch - event.deltaY * 0.0015, -0.45, 0.35);
}, { passive: false });
window.addEventListener("mousedown", (event) => {
  if (!state.running) return;
  if (event.button === 2) {
    state.aimLockActive = true;
    showToast("MIRA ASSISTIDA ATIVA · SEGURE PARA FIXAR O ALVO");
  } else if (event.button === 0) {
    state.mouseDown = true;
    shoot();
  }
});
window.addEventListener("mouseup", (event) => {
  if (event.button === 0 && event.target !== touchFireButton) state.mouseDown = false;
  if (event.button === 2) {
    state.aimLockActive = false;
    ui.crosshair.classList.remove("locked");
  }
});
window.addEventListener("contextmenu", (event) => event.preventDefault());
window.addEventListener("blur", () => { if (state.running) pauseGame(); });
window.addEventListener("keydown", (event) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown"].includes(event.code)) event.preventDefault();
  if (event.code === "Escape") {
    if (state.running) pauseGame();
    else if (state.paused) resumeGame();
    return;
  }
  if (event.repeat) return;
  if (!state.running) return;
  keys.add(event.code);
  if (event.code.startsWith("Digit")) {
    const index = Number(event.code.at(-1)) - 1;
    if (index >= 0 && index < WEAPONS.length) selectWeapon(index);
  }
  if (event.code === "KeyR") beginReload();
  if (event.code === "KeyT") collectWeaponPickup();
  if (event.code === "KeyJ") activateOperatorAbility();
  if (event.code === "KeyZ") evolveCurrentWeapon();
  if (event.code === "KeyQ") useScanner();
  if (event.code === "KeyF") markOpponent();
  if (event.code === "KeyG") breachNearestWall();
  if (event.code === "Space") {
    if (event.shiftKey) dodge();
    else jump();
  }
});
window.addEventListener("keyup", (event) => keys.delete(event.code));

window.addEventListener("mobile:move", (event) => {
  const { x, z } = event.detail;
  state.touchMoveX = Number.isFinite(x) ? THREE.MathUtils.clamp(x, -1, 1) : 0;
  state.touchMoveZ = Number.isFinite(z) ? THREE.MathUtils.clamp(z, -1, 1) : 0;
});
window.addEventListener("mobile:look", (event) => {
  if (!MOBILE_MODE || !state.running) return;
  const { x, y } = event.detail;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const sensitivity = aimSettings.cameraSensitivity / 65;
  state.yaw -= x * 0.0045 * sensitivity;
  state.pitch = THREE.MathUtils.clamp(state.pitch - y * 0.0045 * sensitivity, -0.45, 0.35);
});
window.addEventListener("mobile:aim", (event) => {
  if (!MOBILE_MODE) return;
  state.aimLockActive = Boolean(event.detail?.active) && aimSettings.aimAssist > 0;
  if (!state.aimLockActive) ui.crosshair.classList.remove("locked");
});
window.addEventListener("mobile:fire", (event) => {
  if (!MOBILE_MODE) return;
  state.mouseDown = Boolean(event.detail?.active) && state.running;
  if (state.mouseDown) shoot();
});
window.addEventListener("mobile:action", (event) => {
  const { action } = event.detail;
  if (action === "pause") {
    if (state.running) pauseGame();
    else if (state.paused) resumeGame();
    return;
  }
  if (!state.running) return;
  if (action === "aim") {
    state.aiming = !state.aiming;
    const aimButton = document.querySelector(".mobile-aim-button");
    if (aimButton) aimButton.setAttribute("aria-pressed", String(state.aiming));
    const precision = getWeaponStats(state.weaponIndex).type.toLowerCase().includes("precis");
    camera.fov = state.aiming ? (precision ? 25 : 38) : 54;
    camera.updateProjectionMatrix();
    ui.crosshair.classList.toggle("aiming", state.aiming);
  }
  else if (action === "special") activateOperatorAbility();
  else if (action === "reload") beginReload();
  else if (action === "interact") collectWeaponPickup();
  else if (action === "evolve") evolveCurrentWeapon();
  else if (action === "mark") markOpponent();
  else if (action === "breach") breachNearestWall();
  else if (action === "jump") jump();
  else if (action === "crouch") {
    state.crouchToggled = !state.crouchToggled;
    $("#crouch-button").setAttribute("aria-pressed", String(isCrouching()));
    $(".mobile-crouch").setAttribute("aria-pressed", String(state.crouchToggled));
    showToast(state.crouchToggled ? "AGACHADO" : "EM PÉ");
  } else if (action === "weapon-prev") cycleWeapon(-1);
  else if (action === "weapon-next") cycleWeapon(1);
});

$("#start-button").addEventListener("click", startGame);
$("#resume-button").addEventListener("click", resumeGame);
$("#menu-button").addEventListener("click", returnToMenu);
$("#restart-button").addEventListener("click", () => {
  if (state.online) {
    window.dispatchEvent(new Event("game:online-ended"));
    state.online = false;
    state.onlinePlayerId = null;
    state.onlineSpawn = null;
  }
  buildWorld();
  $("#game-over").classList.remove("visible");
  $("#menu-screen").classList.remove("hidden");
  ui.hud.classList.remove("playing");
});
document.querySelectorAll(".outfit-option").forEach((button) => {
  button.addEventListener("click", () => selectOutfit(button.dataset.outfit));
});
document.querySelectorAll(".map-option").forEach((button) => {
  button.addEventListener("click", () => selectMap(button.dataset.map));
});
document.querySelectorAll(".mode-option").forEach((button) => {
  button.addEventListener("click", () => selectGameMode(button.dataset.mode));
});
$("#graphics-quality").addEventListener("change", saveGraphicsSettings);
$("#fps-limit").addEventListener("change", saveGraphicsSettings);
function previewAimSettings() {
  aimSettings = sanitizeAimSettings({
    cameraSensitivity: Number($("#camera-sensitivity").value),
    aimAssist: Number($("#aim-assist").value),
    headPull: Number($("#head-pull").value),
    aimLock: Number($("#aim-lock").value),
    aimSmoothing: Number($("#aim-smoothing").value),
  });
  updateAimSettingsUI();
}
for (const id of ["camera-sensitivity", "aim-assist", "head-pull", "aim-lock", "aim-smoothing"]) {
  document.getElementById(id).addEventListener("input", previewAimSettings);
  document.getElementById(id).addEventListener("change", saveAimSettings);
}
window.addEventListener("online:aim-settings", (event) => {
  const detail = event.detail;
  if (!detail?.userId) {
    aimSettingsAccountId = null;
    return;
  }
  applyAimSettings(detail.aimSettings, detail.userId);
  $("#settings-status").textContent = "Sensi carregada da sua conta.";
});
const profileBackupFile = $("#profile-backup-file");
const profileBackupStatus = $("#profile-backup-status");
const importProfileButton = $("#import-profile-button");
$("#export-profile-button").addEventListener("click", () => {
  try {
    const backupProfile = {
      username: profile.username,
      coins: profile.coins,
      xp: profile.xp,
      rankPoints: profile.rankPoints,
      claimedPassTier: profile.claimedPassTier,
      ownedSkins: profile.ownedSkins,
      selectedSkin: profile.selectedSkin,
      ownedWeaponSkins: profile.ownedWeaponSkins,
      equippedWeaponSkin: profile.equippedWeaponSkin,
      ownedClothing: profile.ownedClothing,
      equippedClothing: profile.equippedClothing,
      passProgress: profile.passProgress,
      claimedPasses: profile.claimedPasses,
      activePassId: profile.activePassId,
      selectedOperator: profile.selectedOperator,
      aimSettings,
    };
    const backup = createProfileBackup(backupProfile);
    const file = new Blob([backup], { type: "text/plain;charset=utf-8" });
    const downloadUrl = URL.createObjectURL(file);
    const download = document.createElement("a");
    download.href = downloadUrl;
    download.download = `operation-neon-perfil-${new Date().toISOString().slice(0, 10)}.txt`;
    download.hidden = true;
    document.body.append(download);
    download.click();
    download.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    profileBackupStatus.textContent = "Backup baixado. Guarde o arquivo .txt para restaurar o perfil em outro navegador.";
  } catch (error) {
    console.error("Não foi possível exportar o perfil.", error);
    profileBackupStatus.textContent = `Não foi possível salvar o backup: ${error.message}`;
  }
});
$("#choose-profile-file").addEventListener("click", () => {
  profileBackupFile.value = "";
  profileBackupFile.click();
});
profileBackupFile.addEventListener("change", () => {
  const file = profileBackupFile.files?.[0];
  importProfileButton.disabled = !file
    || !file.name.toLowerCase().endsWith(".txt")
    || file.size > PROFILE_BACKUP_MAX_SIZE;
  profileBackupStatus.textContent = !file
    ? "Nenhum arquivo selecionado."
    : file.size > PROFILE_BACKUP_MAX_SIZE
      ? "O arquivo é grande demais (limite: 256 KB)."
      : !file.name.toLowerCase().endsWith(".txt")
        ? "Escolha um arquivo com extensão .txt."
        : `Arquivo selecionado: ${file.name}. Clique em LER E SALVAR PERFIL para continuar.`;
});
importProfileButton.addEventListener("click", async () => {
  const file = profileBackupFile.files?.[0];
  if (!file || importProfileButton.disabled) {
    profileBackupStatus.textContent = "Escolha um arquivo .txt válido antes de importar.";
    return;
  }
  try {
    const savedProfile = parseProfileBackup(await file.text());
    validateProfileBackup(savedProfile, {
      outfitCatalog: outfitColors,
      baseSkins,
      weaponSkinCatalog: WEAPON_SKIN_CATALOG,
      clothingCatalog,
      defaultOwnedClothing,
      passTracks,
      operatorCatalog: OPERATOR_CATALOG,
      cleanUsername,
    });
    if (!window.confirm("Importar este arquivo substituirá o perfil salvo neste navegador. Senha e sessão online não serão alteradas. Continuar?")) {
      profileBackupStatus.textContent = "Importação cancelada. O perfil atual foi mantido.";
      return;
    }
    localStorage.setItem(profileStorageKey, JSON.stringify(savedProfile));
    if (savedProfile.aimSettings) {
      const importedAimSettings = sanitizeAimSettings(savedProfile.aimSettings);
      localStorage.setItem(AIM_SETTINGS_KEY, JSON.stringify(importedAimSettings));
      if (aimSettingsAccountId) {
        await fetch("/api/settings", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ aimSettings: importedAimSettings }),
        });
      }
    }
    profileBackupStatus.textContent = "Perfil salvo. Recarregando o jogo…";
    window.location.reload();
  } catch (error) {
    console.error("Não foi possível importar o perfil.", error);
    profileBackupStatus.textContent = `Não foi possível restaurar o arquivo: ${error.message}`;
  }
});
document.querySelectorAll(".operator-option, .character-option").forEach((button) => {
  button.addEventListener("click", () => selectOperator(button.dataset.operator));
});
ui.specialChip.addEventListener("click", activateOperatorAbility);
ui.evolveChip.addEventListener("click", evolveCurrentWeapon);
$("#crouch-button").addEventListener("click", () => {
  state.crouchToggled = !state.crouchToggled;
  $("#crouch-button").setAttribute("aria-pressed", String(isCrouching()));
  if (state.crouchToggled) showToast("AGACHADO");
});
const touchFireButton = $("#touch-fire-button");
const releaseTouchFire = () => {
  state.mouseDown = false;
  touchFireButton.setAttribute("aria-pressed", "false");
};
touchFireButton.addEventListener("pointerdown", (event) => {
  if (!state.running) return;
  event.preventDefault();
  state.mouseDown = true;
  touchFireButton.setAttribute("aria-pressed", "true");
  shoot();
  touchFireButton.setPointerCapture(event.pointerId);
});
touchFireButton.addEventListener("pointerup", releaseTouchFire);
touchFireButton.addEventListener("pointercancel", releaseTouchFire);
touchFireButton.addEventListener("lostpointercapture", releaseTouchFire);
document.querySelectorAll(".menu-tab").forEach((button) => {
  button.addEventListener("click", () => openMenuPage(button.dataset.page));
});
document.querySelectorAll("[data-open-page]").forEach((button) => {
  button.addEventListener("click", () => openMenuPage(button.dataset.openPage));
});
document.querySelectorAll(".store-action").forEach((button) => {
  button.addEventListener("click", () => handleSkinAction(button.dataset.skin));
});
document.querySelectorAll(".weapon-skin-action").forEach((button) => {
  button.addEventListener("click", () => handleWeaponSkinAction(button.dataset.weaponSkin));
});
document.querySelectorAll(".gear-option").forEach((button) => {
  button.addEventListener("click", () => equipClothing(button.dataset.slot, button.dataset.item));
});
document.querySelectorAll(".pass-choice").forEach((button) => {
  button.addEventListener("click", () => selectBattlePass(button.dataset.pass));
});
$("#claim-reward").addEventListener("click", claimBattlePassRewards);
$("#username-input").addEventListener("input", (event) => {
  const input = event.currentTarget;
  const cursor = input.selectionStart;
  const name = input.value.replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 18);
  if (name !== input.value) {
    input.value = name;
    input.setSelectionRange(Math.min(cursor, name.length), Math.min(cursor, name.length));
  }
  profile.username = cleanUsername(name);
  $("#operator-name").textContent = profile.username;
  $("#lobby-name").textContent = profile.username;
  saveProfile();
});

function openMenuPage(page) {
  if (!["operation", "characters", "locker", "pass", "online", "settings"].includes(page)) return;
  document.querySelectorAll(".menu-tab").forEach((button) => {
    button.classList.toggle("active", button.dataset.page === page);
  });
  document.querySelectorAll(".menu-page").forEach((section) => {
    const active = section.id === `page-${page}`;
    section.hidden = !active;
    section.classList.toggle("active", active);
  });
}

function handleSkinAction(skin) {
  if (!Object.hasOwn(outfitColors, skin)) return;
  if (profile.ownedSkins.includes(skin)) {
    selectOutfit(skin);
    const names = { urban: "FANTASMA", desert: "AREIA", forest: "VÉRTICE", ember: "BRASA", arctic: "GEADA" };
    showToast(`UNIFORME ${names[skin]} EQUIPADO`);
    return;
  }
  const price = skinPrices[skin];
  if (!price) return;
  if (profile.coins < price) {
    showToast("MOEDAS INSUFICIENTES · AVANCE NO PASSE DE BATALHA");
    return;
  }
  profile.coins -= price;
  profile.ownedSkins.push(skin);
  saveProfile();
  selectOutfit(skin);
  showToast("NOVO UNIFORME DESBLOQUEADO");
}

function handleWeaponSkinAction(skinId) {
  const skin = WEAPON_SKIN_CATALOG[skinId];
  if (!skin) return;
  if (skin.passOnly && !profile.ownedWeaponSkins.includes(skinId)) {
    showToast("SKIN EXCLUSIVA · AVANCE NO PASSE DE BATALHA");
    return;
  }
  if (!profile.ownedWeaponSkins.includes(skinId)) {
    if (profile.coins < skin.price) {
      showToast("MOEDAS INSUFICIENTES · AVANCE NO PASSE DE BATALHA");
      return;
    }
    profile.coins -= skin.price;
    profile.ownedWeaponSkins.push(skinId);
  }
  profile.equippedWeaponSkin = skinId;
  saveProfile();
  refreshEquippedWeaponModel();
  updateProfileUI();
  showToast(`SKIN ${skin.name} EQUIPADA`);
}

function claimBattlePassRewards() {
  const pass = passTracks.find(({ id }) => id === profile.activePassId);
  if (!pass) return;
  const tier = pass.repeatable
    ? Math.floor(profile.passProgress[pass.id] / 100)
    : Math.min(pass.rewards.length, Math.floor(profile.passProgress[pass.id] / 100));
  const claimed = profile.claimedPasses[pass.id];
  const claimable = tier - claimed;
  if (claimable <= 0) return;
  let coinsEarned = 0;
  const unlocked = [];
  for (let index = claimed; index < tier; index++) {
    const reward = getPassReward(pass, index);
    if (reward.coins) {
      profile.coins += reward.coins;
      coinsEarned += reward.coins;
    } else if (reward.unlock) {
      const { slot, item } = reward.unlock;
      if (!profile.ownedClothing[slot].includes(item)) profile.ownedClothing[slot].push(item);
      unlocked.push(clothingCatalog[slot][item].name);
    } else if (reward.weaponSkin) {
      const skin = WEAPON_SKIN_CATALOG[reward.weaponSkin];
      if (skin && !profile.ownedWeaponSkins.includes(reward.weaponSkin)) {
        profile.ownedWeaponSkins.push(reward.weaponSkin);
        unlocked.push(skin.name);
      }
    }
  }
  profile.claimedPasses[pass.id] = tier;
  if (pass.id === "tactical") profile.claimedPassTier = Math.max(profile.claimedPassTier, tier);
  saveProfile();
  updateProfileUI();
  const rewardSummary = [
    coinsEarned ? `+${coinsEarned} MOEDAS` : "",
    ...unlocked.map((name) => `${name.toUpperCase()} DESBLOQUEADA`),
  ].filter(Boolean).join(" · ");
  showToast(rewardSummary || "RECOMPENSA RESGATADA");
}

function selectWeapon(index) {
  if (!Number.isInteger(index) || index < 0 || index >= WEAPONS.length) return;
  if (index === KAI_RUSH_WEAPON_INDEX && profile.selectedOperator !== "striker") {
    showToast("KAI-9 RUSH · ARMA EXCLUSIVA DO KAI");
    return;
  }
  if (!state.ownedWeapons.has(index)) {
    showToast(`ENCONTRE A ${WEAPONS[index].name} NO CHÃO`);
    return;
  }
  if (index === state.weaponIndex) return;
  state.weaponIndex = index;
  state.reload = 0;
  ui.reloadBar.style.width = "0%";
  lastShotAt = 0;
  refreshEquippedWeaponModel();
  updateHUD();
  showToast(`${getWeaponStats(index).name} EQUIPADA`);
}

function cycleWeapon(direction) {
  const available = [...state.ownedWeapons].sort((a, b) => a - b);
  if (available.length < 2) {
    showToast("COLETE OUTRA ARMA PARA TROCAR");
    return;
  }
  const current = available.indexOf(state.weaponIndex);
  selectWeapon(available[(current + direction + available.length) % available.length]);
}

function refreshEquippedWeaponModel() {
  const oldModel = playerParts?.parts.rifle;
  if (!oldModel) return;
  oldModel.parent.remove(oldModel);
  disposeObject(oldModel);
  const nextModel = createWeaponModel(
    WEAPONS[state.weaponIndex].id,
    state.weaponLevels[state.weaponIndex],
    profile.equippedWeaponSkin,
  );
  playerParts.group.add(nextModel);
  playerParts.parts.rifle = nextModel;
}

function beginReload() {
  const weapon = getWeaponStats(state.weaponIndex);
  const ammo = state.ammo[state.weaponIndex];
  if (!state.running || state.reload > 0 || ammo.magazine === weapon.magazine || ammo.reserve <= 0) return;
  state.reload = weapon.reload;
  if (state.online) state.onlineReloadRequested = true;
  ui.reloadBar.style.width = "0%";
  showToast(`RECARREGANDO ${weapon.name}`);
}

function shoot() {
  const weapon = getWeaponStats(state.weaponIndex);
  const ammo = state.ammo[state.weaponIndex];
  if (!state.running || state.dropActive || state.reload > 0 || ammo.magazine <= 0) {
    if (state.running && ammo.magazine <= 0 && state.reload <= 0) beginReload();
    return;
  }
  const now = performance.now();
  if (now - lastShotAt < weapon.interval) return;
  lastShotAt = now;
  ammo.magazine--;
  state.fireCooldown = weapon.interval / 1000;

  const origin = new THREE.Vector3();
  player.localToWorld(origin.set(0.34, 1.35, 0.72));
  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const cameraUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  let tracerEnd = camera.position.clone().addScaledVector(direction, weapon.range);

  for (let pellet = 0; pellet < weapon.pellets; pellet++) {
    const shotDirection = direction.clone();
    if (weapon.spread > 0) {
      shotDirection
        .addScaledVector(cameraRight, (Math.random() - 0.5) * weapon.spread)
        .addScaledVector(cameraUp, (Math.random() - 0.5) * weapon.spread)
        .normalize();
    }
    raycaster.set(camera.position, shotDirection);
    raycaster.far = weapon.range;
    const hit = raycaster.intersectObjects([...coverMeshes, ...targetMeshes], false)[0];
    if (pellet === 0 && hit) tracerEnd = hit.point.clone();
    if (hit?.object.userData.enemy) {
      const headshot = hit.object.name === "head" || hit.object.name === "helmet";
      const headshotDamage = weapon.headshot * (OPERATOR_CATALOG[profile.selectedOperator].headshotMultiplier ?? 1);
      damageEnemy(hit.object.userData.enemy, headshot ? headshotDamage : weapon.damage, headshot);
    } else if (hit?.object.userData.wall) {
      damageWall(hit.object.userData.wall, 1);
    }
  }
  addTracer(origin, tracerEnd, weapon.id === "breaker" ? 0xffb76b : 0xffd39b);
  updateHUD();
}

function enemyShoot(enemy) {
  const from = enemy.model.position.clone().add(new THREE.Vector3(0, 1.4, 0));
  const trueTarget = player.position.clone().add(new THREE.Vector3(0, 1.15, 0));
  const moving = ["KeyW", "KeyA", "KeyS", "KeyD", "Space"].some((key) => keys.has(key));
  const hitChance = THREE.MathUtils.clamp(0.82 - from.distanceTo(trueTarget) * 0.015 - (moving ? 0.18 : 0), 0.24, 0.78);
  const hits = Math.random() < hitChance;
  const missOffset = from.distanceTo(trueTarget) * 0.025 + 0.25;
  const to = trueTarget.clone();
  if (!hits) {
    to.x += (Math.random() - 0.5) * missOffset * 2;
    to.y += (Math.random() - 0.5) * missOffset * 1.4;
  }
  const displacement = to.clone().sub(from);
  const distance = displacement.length();
  const direction = displacement.normalize();
  raycaster.set(from, direction);
  raycaster.far = distance;
  const blocker = raycaster.intersectObjects(coverMeshes, false)[0];
  const end = blocker ? blocker.point.clone() : to;
  addTracer(from, end, 0xf47768);
  enemy.fireCooldown = 3 + Math.random() * 1.2;

  if (blocker && blocker.distance < distance - 0.8) return;
  if (!hits) return;
  const toAttacker = from.clone().sub(player.position).setY(0).normalize();
  const facing = new THREE.Vector3(Math.sin(player.rotation.y), 0, Math.cos(player.rotation.y));
  if (state.shieldActive && toAttacker.dot(facing) > 0.12) {
    state.shield = Math.max(0, state.shield - 17);
    pulseShield();
    return;
  }
  if (state.invulnerable > 0 || state.dodge > 0) return;
  damagePlayer(6);
}

function findTargetUnderCrosshair() {
  if (state.aimLockActive) return findAimLockTarget();
  camera.updateMatrixWorld();
  let best = null;
  let bestScore = 0.045;
  for (const enemy of enemies) {
    const chest = enemy.model.position.clone().add(new THREE.Vector3(0, 1.35, 0));
    const projected = chest.clone().project(camera);
    if (projected.z < -1 || projected.z > 1) continue;
    const screenDistance = Math.hypot(projected.x, projected.y);
    if (screenDistance >= bestScore) continue;

    const direction = chest.sub(camera.position);
    const distance = direction.length();
    raycaster.set(camera.position, direction.normalize());
    raycaster.far = distance;
    const obstruction = raycaster.intersectObjects(coverMeshes, false)[0];
    if (obstruction && obstruction.distance < distance - 0.6) continue;
    best = enemy;
    bestScore = screenDistance;
  }
  state.aimTarget = best;
  ui.crosshair.classList.remove("locked");
  return best;
}

function findAimLockTarget() {
  camera.updateMatrixWorld();
  let best = null;
  let bestScore = Infinity;
  const candidates = enemies.includes(state.aimTarget)
    ? [state.aimTarget, ...enemies.filter((enemy) => enemy !== state.aimTarget)]
    : enemies;
  const assistRadius = 0.22 + aimSettings.aimAssist / 100 * 0.5;
  for (const enemy of candidates) {
    const head = enemy.parts.head.getWorldPosition(new THREE.Vector3());
    const projected = head.clone().project(camera);
    if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > assistRadius || Math.abs(projected.y) > assistRadius) continue;

    const direction = head.clone().sub(camera.position);
    const distance = direction.length();
    raycaster.set(camera.position, direction.normalize());
    raycaster.far = distance;
    const obstruction = raycaster.intersectObjects(coverMeshes, false)[0];
    if (obstruction && obstruction.distance < distance - 0.35) continue;

    const centerDistance = Math.hypot(projected.x, projected.y);
    const stickyBonus = enemy === state.aimTarget ? aimSettings.aimLock / 100 * 0.12 : 0;
    const score = centerDistance - stickyBonus;
    if (score < bestScore) {
      best = enemy;
      bestScore = score;
    }
  }
  state.aimTarget = best;
  ui.crosshair.classList.toggle("locked", Boolean(best) && aimSettings.aimAssist > 0);
  return best;
}

function damageWall(wall, amount) {
  if (!breakableWalls.includes(wall)) return;
  wall.health -= amount;
  wall.mesh.material.emissive.setHex(0x653d1b);
  wall.mesh.material.emissiveIntensity = 0.65;
  window.setTimeout(() => {
    if (breakableWalls.includes(wall)) {
      wall.mesh.material.emissive.setHex(0x000000);
      wall.mesh.material.emissiveIntensity = 0;
    }
  }, 140);
  if (wall.health > 0) {
    showToast(`BARREIRA DANIFICADA · ${wall.health} RESISTÊNCIA`);
    return;
  }

  worldGroup.remove(wall.mesh);
  coverMeshes.splice(coverMeshes.indexOf(wall.mesh), 1);
  coverBounds.splice(coverBounds.indexOf(wall.bounds), 1);
  breakableWalls.splice(breakableWalls.indexOf(wall), 1);
  const position = wall.mesh.position.clone();
  disposeObject(wall.mesh);
  makeImpact(position, 0xffc15e);
  awardXP(15);
  showToast("BARREIRA DESTRUIDA · PASSAGEM ABERTA");
}

function damageEnemy(enemy, amount, headshot = false) {
  if (!enemies.includes(enemy)) return;
  enemy.health -= amount;
  enemy.hitFlash = 0.12;
  enemy.evadeTimer = 0.42;
  enemy.strafeSign *= -1;
  ui.hitMarker.classList.add("active");
  hitMarkerTimer = 0.12;
  if (headshot) showToast("TIRO NA CABEÇA · DANO CRÍTICO");
  if (enemy.health <= 0) {
    const p = enemy.model.position.clone();
    removeCombatBot(enemy);
    if (Math.random() < 0.3) createAmmoPickup(state.weaponIndex, p.x, p.z, Math.ceil(getWeaponStats(state.weaponIndex).magazine * 0.75));
    gainWeaponEvolutionXP(state.weaponIndex);
    if (Math.random() < 0.18) {
      const availableLoot = WEAPONS.map((weapon, index) => index).filter((index) => !state.ownedWeapons.has(index));
      const lootIndex = availableLoot[Math.floor(Math.random() * availableLoot.length)];
      if (lootIndex !== undefined) createWeaponPickup(lootIndex, p.x, p.z + 0.7, WEAPONS[lootIndex].magazine + WEAPONS[lootIndex].reserve);
    }
    const operator = OPERATOR_CATALOG[profile.selectedOperator];
    if (operator.killHeal) {
      state.health = Math.min(100, state.health + operator.killHeal);
      updateHUD();
      showToast(`LUMA · +${operator.killHeal} VIDA`);
    }
    makeImpact(p, 0xff9a70);
    awardXP(headshot ? 40 : 25);
    const feed = document.createElement("div");
    feed.textContent = `${profile.username} · ${getWeaponStats(state.weaponIndex).name} · ${headshot ? "TIRO NA CABEÇA" : "HOSTIL ELIMINADO"}`;
    ui.killfeed.prepend(feed);
    window.setTimeout(() => feed.remove(), 2600);
    if (!state.online && ["squad", "battle-royale"].includes(state.gameMode) && enemies.length === 0 && state.running) {
      finishGame(true);
    }
  }
  updateHUD();
}

function gainWeaponEvolutionXP(index) {
  const weapon = WEAPONS[index];
  if (!weapon.evolution || state.weaponLevels[index] >= 3) return;
  const requiredKills = WEAPON_EVOLUTION_KILLS[state.weaponLevels[index] - 1];
  state.weaponKills[index] = Math.min(requiredKills, state.weaponKills[index] + 1);
  updateHUD();
  if (state.weaponKills[index] >= requiredKills) showToast(`${getWeaponStats(index).name} PRONTA PARA EVOLUIR · Z`);
}

function evolveCurrentWeapon() {
  const index = state.weaponIndex;
  const weapon = WEAPONS[index];
  if (!state.running || !weapon.evolution) return;
  const level = state.weaponLevels[index];
  if (level >= 3) {
    showToast(`${getWeaponStats(index).name} JÁ ESTÁ NO NÍVEL MÁXIMO`);
    return;
  }
  const requiredKills = WEAPON_EVOLUTION_KILLS[level - 1];
  if (state.weaponKills[index] < requiredKills) {
    showToast(`EVOLUÇÃO ${level + 1} · ${state.weaponKills[index]}/${requiredKills} ELIMINAÇÕES`);
    return;
  }
  state.weaponLevels[index]++;
  refreshEquippedWeaponModel();
  updateHUD();
  showToast(`${getWeaponStats(index).name} EVOLUIU · NÍVEL ${state.weaponLevels[index]}`);
}

function removeCombatBot(bot) {
  const roster = bot.team === "blue" ? allies : enemies;
  const index = roster.indexOf(bot);
  if (index >= 0) roster.splice(index, 1);
  if (state.markedEnemy === bot) {
    state.markedEnemy = null;
    state.markTimer = 0;
  }
  bot.scanNode.remove();
  bot.squadNode?.remove();
  disposeCharacter(bot.model);
}

function damagePlayer(amount) {
  if (state.invulnerable > 0 || state.dodge > 0) return;
  state.health = Math.max(0, state.health - amount);
  state.invulnerable = 0.22;
  ui.damage.style.opacity = "1";
  damageTimer = 0.18;
  updateHUD();
  if (state.health <= 0) finishGame();
}

function pulseShield() {
  playerParts.parts.shield.material.opacity = 0.45;
  playerParts.parts.shield.material.emissiveIntensity = 1.4;
  window.setTimeout(() => {
    if (playerParts?.parts.shield) {
      playerParts.parts.shield.material.opacity = state.shieldActive ? 0.18 : 0;
      playerParts.parts.shield.material.emissiveIntensity = 0.32;
    }
  }, 150);
}

function dodge() {
  if (!state.running || state.dodgeCooldown > 0) return;
  state.dodge = 0.55;
  state.dodgeCooldown = 1.8;
  state.invulnerable = 0.58;
  showToast("ESQUIVA");
}

function activateOperatorAbility() {
  if (!state.running || state.dropActive || state.specialCooldown > 0) return;
  const operator = OPERATOR_CATALOG[profile.selectedOperator];
  if (profile.selectedOperator === "vanguard") {
    state.shield = 100;
    state.invulnerable = Math.max(state.invulnerable, 1.1);
    updateHUD();
    showToast("VANGUARD · PULSO DE ESCUDO");
  } else if (profile.selectedOperator === "scout") {
    state.scanTimer = Math.max(state.scanTimer, operator.scanDuration);
    updateScanOverlay();
    showToast("NOVA · INIMIGOS REVELADOS");
  } else if (profile.selectedOperator === "medic") {
    if (state.health >= 100) {
      showToast("VIDA COMPLETA · INJEÇÃO NÃO NECESSÁRIA");
      return;
    }
    state.health = Math.min(100, state.health + 40);
    updateHUD();
    showToast("LUMA · INJEÇÃO MÉDICA");
  } else {
    const inputDirection = new THREE.Vector3()
      .addScaledVector(rightVector, Number(keys.has("KeyD")) - Number(keys.has("KeyA")) + state.touchMoveX)
      .addScaledVector(forwardVector, Number(keys.has("KeyW")) - Number(keys.has("KeyS")) + state.touchMoveZ);
    dashVector.copy(inputDirection.lengthSq() > 0.01
      ? inputDirection.normalize()
      : new THREE.Vector3(Math.sin(player.rotation.y), 0, Math.cos(player.rotation.y)));
    state.dashRemaining = 0.48;
    state.invulnerable = Math.max(state.invulnerable, 0.72);
    showToast("KAI · AVANÇO TÁTICO");
  }
  state.specialCooldown = operator.abilityCooldown;
  updateSpecialHUD();
}

function jump() {
  if (!state.running || state.jumpHeight > 0 || state.dodge > 0) return;
  state.jumpVelocity = 8.2;
  if (state.online) state.onlineJumpRequested = true;
}

function useScanner() {
  if (!state.running || state.gameMode === "battle-royale" || state.scanCooldown > 0) return;
  const operator = OPERATOR_CATALOG[profile.selectedOperator];
  state.scanTimer = operator.scanDuration ?? 5;
  state.scanCooldown = operator.scanCooldown ?? 16;
  showToast("RADAR ATIVO · HOSTIS DETECTADOS");
  updateScanOverlay();
}

function markOpponent() {
  if (!state.running) return;
  const target = state.aimTarget ?? enemies
    .map((enemy) => ({ enemy, distance: enemy.model.position.distanceTo(player.position) }))
    .filter(({ distance }) => distance < 30)
    .sort((a, b) => a.distance - b.distance)[0]?.enemy;
  if (!target) {
    showToast("NENHUM OPONENTE PRÓXIMO PARA MARCAR");
    return;
  }
  state.markedEnemy = target;
  state.markTimer = 12;
  updateScanOverlay();
  showToast(`${target.tag} MARCADO · 12 SEGUNDOS`);
}

function breachNearestWall() {
  if (!state.running || state.breachCooldown > 0) return;
  const target = breakableWalls
    .map((wall) => ({ wall, distance: Math.hypot(wall.bounds.x - player.position.x, wall.bounds.z - player.position.z) }))
    .filter(({ distance }) => distance < 17)
    .sort((a, b) => a.distance - b.distance)[0]?.wall;
  if (!target) {
    showToast("NENHUMA BARREIRA DESTRUTÍVEL PRÓXIMA");
    return;
  }
  state.breachCooldown = 10;
  damageWall(target, target.health);
}

function updateAbilityHUD() {
  const scanReady = state.scanCooldown <= 0;
  const breachReady = state.breachCooldown <= 0;
  ui.scanStatus.textContent = scanReady ? "PRONTO" : `${Math.ceil(state.scanCooldown)}s`;
  ui.markStatus.textContent = state.markedEnemy && state.markTimer > 0 ? "MARCADO" : "ALVO";
  ui.breachStatus.textContent = breachReady ? "PRONTO" : `${Math.ceil(state.breachCooldown)}s`;
  ui.scanChip.classList.toggle("ready", scanReady);
  ui.markChip.classList.toggle("ready", Boolean(state.markedEnemy && state.markTimer > 0));
  ui.breachChip.classList.toggle("ready", breachReady);
}

function updateSpecialHUD() {
  const ready = state.specialCooldown <= 0;
  ui.specialStatus.textContent = ready ? "PRONTO" : `${Math.ceil(state.specialCooldown)}s`;
  ui.specialChip.classList.toggle("ready", ready);
}

function updateScanOverlay() {
  if (!camera || !player) return;
  camera.updateMatrixWorld();
  for (const enemy of enemies) {
    const marked = enemy === state.markedEnemy && state.markTimer > 0;
    const detected = state.scanTimer > 0 || marked;
    enemy.scanNode.hidden = !detected;
    if (!detected) continue;
    enemy.scanNode.classList.toggle("marked", marked);
    enemy.scanNode.userDataLabel.textContent = marked ? `${enemy.tag} · MARCADO` : enemy.tag;
    const point = enemy.model.position.clone().add(new THREE.Vector3(0, 2.45, 0)).project(camera);
    const onScreen = point.z >= -1 && point.z <= 1 && Math.abs(point.x) < 1.15 && Math.abs(point.y) < 1.15;
    enemy.scanNode.style.display = onScreen ? "flex" : "none";
    if (onScreen) {
      enemy.scanNode.style.left = `${(point.x * 0.5 + 0.5) * window.innerWidth}px`;
      enemy.scanNode.style.top = `${(-point.y * 0.5 + 0.5) * window.innerHeight}px`;
    }
  }
}

function updateSquadMarkers() {
  const visible = state.running && state.gameMode === "squad" && !state.paused && !state.gameOver;
  if (playerSquadNode) {
    playerSquadNode.hidden = !visible;
    if (visible) updateSquadMarker(playerSquadNode, playerParts.parts.head);
  }
  for (const ally of allies) {
    if (!ally.squadNode) continue;
    ally.squadNode.hidden = !visible;
    if (visible) updateSquadMarker(ally.squadNode, ally.parts.head);
  }
}

function updateOnlinePlayer(playerState) {
  if (!playerState || typeof playerState.id !== "string" || playerState.id === state.onlinePlayerId) return;
  const pose = playerState.pose;
  if (!pose || !["x", "y", "z", "yaw"].every((key) => Number.isFinite(pose[key]))) return;
  let remote = onlinePlayers.get(playerState.id);
  if (!remote) {
    const outfit = Object.hasOwn(outfitColors, playerState.outfit) ? playerState.outfit : "urban";
    const character = createCharacter(outfit, false, onlinePlayers.size % 2, "blue", true);
    const marker = document.createElement("div");
    marker.className = "online-player-marker";
    marker.hidden = true;
    const name = document.createElement("span");
    const health = document.createElement("b");
    marker.append(name, health);
    ui.onlinePlayerTags.append(marker);
    worldGroup.add(character.group);
    remote = {
      group: character.group,
      hitMeshes: character.hitMeshes,
      marker,
      name,
      health,
    };
    for (const mesh of character.hitMeshes) {
      mesh.userData.onlinePlayerId = playerState.id;
      targetMeshes.push(mesh);
    }
    onlinePlayers.set(playerState.id, remote);
    updateOnlineRosterHUD();
  }
  remote.group.position.set(pose.x, pose.y, pose.z);
  remote.group.rotation.y = pose.yaw;
  remote.group.visible = !playerState.dead;
  remote.name.textContent = playerState.username;
  remote.health.textContent = playerState.dead ? "ELIMINADO" : `${Math.max(0, playerState.health)} HP`;
}

function removeOnlinePlayer(playerId) {
  const remote = onlinePlayers.get(playerId);
  if (!remote) return;
  const hitMeshes = new Set(remote.hitMeshes);
  for (let index = targetMeshes.length - 1; index >= 0; index--) {
    if (hitMeshes.has(targetMeshes[index])) targetMeshes.splice(index, 1);
  }
  remote.marker.remove();
  disposeCharacter(remote.group);
  onlinePlayers.delete(playerId);
  updateOnlineRosterHUD();
}

function updateOnlineRosterHUD() {
  if (!state.online) return;
  const playerCount = onlinePlayers.size + 1;
  ui.enemyCount.textContent = String(Math.max(0, playerCount - 1)).padStart(2, "0");
  ui.roundLabel.textContent = "JOGADORES";
  ui.wave.textContent = String(playerCount).padStart(2, "0");
  ui.objective.textContent = `PVP ONLINE · ${playerCount} OPERADOR${playerCount === 1 ? "" : "ES"}`;
}

function updateOnlinePlayerMarkers() {
  camera.updateMatrixWorld();
  for (const remote of onlinePlayers.values()) {
    if (!state.running || state.paused || state.gameOver || !remote.group.visible) {
      remote.marker.hidden = true;
      continue;
    }
    const position = remote.group.position.clone().add(new THREE.Vector3(0, 2.45, 0)).project(camera);
    const onScreen = position.z >= -1 && position.z <= 1
      && Math.abs(position.x) < 1.05
      && Math.abs(position.y) < 1.05;
    remote.marker.hidden = !onScreen;
    if (onScreen) {
      remote.marker.style.left = `${(position.x * 0.5 + 0.5) * window.innerWidth}px`;
      remote.marker.style.top = `${(-position.y * 0.5 + 0.5) * window.innerHeight}px`;
    }
  }
}

function updateSquadMarker(marker, head) {
  head.getWorldPosition(squadMarkerWorld);
  squadMarkerWorld.y += 0.34;
  squadMarkerProjected.copy(squadMarkerWorld).project(camera);
  const onScreen = squadMarkerProjected.z >= -1
    && squadMarkerProjected.z <= 1
    && Math.abs(squadMarkerProjected.x) < 1
    && Math.abs(squadMarkerProjected.y) < 1;
  marker.hidden = !onScreen;
  if (onScreen) {
    marker.style.left = `${(squadMarkerProjected.x * 0.5 + 0.5) * window.innerWidth}px`;
    marker.style.top = `${(-squadMarkerProjected.y * 0.5 + 0.5) * window.innerHeight}px`;
  }
}

function addTracer(start, end, color) {
  const geometry = new THREE.BufferGeometry().setFromPoints([start, end]);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.92 }));
  worldGroup.add(line);
  tracers.push({ line, life: 0.11 });
}

function makeImpact(position, color) {
  const geometry = new THREE.IcosahedronGeometry(0.17, 0);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  mesh.position.copy(position).add(new THREE.Vector3(0, 1.05, 0));
  worldGroup.add(mesh);
  tracers.push({ line: mesh, life: 0.22, impact: true });
}

function showToast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add("visible");
  window.clearTimeout(toastHideTimer);
  toastHideTimer = window.setTimeout(() => ui.toast.classList.remove("visible"), 1250);
}

function finishGame(victory = false) {
  if (state.gameOver) return;
  const onlineMatch = state.online;
  if (onlineMatch) {
    window.dispatchEvent(new Event("game:online-ended"));
    state.online = false;
    state.onlinePlayerId = null;
    state.onlineSpawn = null;
  }
  state.running = false;
  state.gameOver = true;
  state.shieldActive = false;
  ui.hud.classList.remove("playing");
  $("#game-over-title").textContent = victory
    ? onlineMatch ? "VITÓRIA ONLINE" : state.gameMode === "battle-royale" ? "VITÓRIA ROYALE" : "ESQUADRÃO VENCEU"
    : "VOCÊ FOI ELIMINADO";
  $("#game-over-copy").textContent = victory
    ? onlineMatch
      ? "Você ficou por último na sala e ganhou pontos de patente."
      : state.gameMode === "battle-royale"
      ? "Você é o último sobrevivente da ilha."
      : "A área está segura. Seu esquadrão garantiu a vitória."
    : onlineMatch
    ? "Você foi eliminado da sala PvP. O resultado online foi registrado."
    : state.gameMode === "squad"
      ? "O esquadrão foi derrotado. Reagrupe e tente de novo."
      : "Você foi eliminado do Battle Royale. Reagrupe e tente outra vez.";
  $("#game-over").classList.add("visible");
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function updateHUD() {
  const weapon = getWeaponStats(state.weaponIndex);
  const weaponId = WEAPONS[state.weaponIndex].id;
  const baseWeapon = WEAPONS[state.weaponIndex];
  const ammo = state.ammo[state.weaponIndex];
  const weaponImage = $("#equipped-weapon-image");
  const imagePath = `assets/weapons/${weaponId}.svg`;
  if (weaponImage.getAttribute("src") !== imagePath) weaponImage.src = imagePath;
  weaponImage.alt = `Ilustração da ${weapon.name}`;
  $("#weapon-art-name").textContent = weapon.name;
  ui.health.textContent = String(state.health).padStart(3, "0");
  ui.healthBar.style.width = `${state.health}%`;
  ui.shieldText.textContent = `${Math.ceil(state.shield)}%`;
  ui.shieldBar.style.width = `${state.shield}%`;
  ui.ammo.textContent = String(ammo.magazine).padStart(2, "0");
  ui.reserve.textContent = ammo.reserve;
  ui.weaponType.textContent = weapon.type;
  ui.weaponName.textContent = weapon.name;
  ui.weaponLevel.hidden = !baseWeapon.evolution;
  if (baseWeapon.evolution) {
    const level = state.weaponLevels[state.weaponIndex];
    const nextThreshold = WEAPON_EVOLUTION_KILLS[level - 1];
    const progress = level === 3 ? "MÁXIMO" : `${state.weaponKills[state.weaponIndex]}/${nextThreshold} ELIMINAÇÕES`;
    ui.weaponLevel.textContent = `EVOLUTIVA · NÍVEL ${level} · ${progress}`;
  }
  document.querySelectorAll(".weapon-slot").forEach((slot) => {
    const index = Number(slot.dataset.weaponIndex);
    const owned = state.ownedWeapons.has(index);
    slot.hidden = !owned;
    slot.querySelector(".weapon-slot-name").textContent = owned ? getWeaponStats(index).name : "—";
    slot.classList.toggle("active", index === state.weaponIndex);
  });
  updateEvolutionHUD();
  ui.enemyCount.textContent = String(enemies.length).padStart(2, "0");
  ui.zoneStatus.hidden = state.gameMode !== "battle-royale";
  ui.scanChip.hidden = state.gameMode === "battle-royale";
  if (state.online) {
    updateOnlineRosterHUD();
  } else if (state.gameMode === "battle-royale") {
    ui.roundLabel.textContent = "JOGADORES";
    ui.wave.textContent = String(enemies.length + 1).padStart(2, "0");
    ui.objective.textContent = `SOBREVIVA · ${enemies.length + 1} RESTANTES`;
    ui.zoneTimer.textContent = state.zoneStage === BR_ZONE_RADII.length - 1
      ? "FINAL"
      : formatZoneTimer(state.zoneTimer);
  } else {
    ui.roundLabel.textContent = state.gameMode === "squad" ? "MODO" : "ONDA";
    ui.objective.textContent = state.gameMode === "squad"
      ? `${allies.length + 1} ALIADOS · ${enemies.length} HOSTIS`
      : enemies.length ? "ELIMINE OS HOSTIS" : "ÁREA SEGURA";
  }
}

function updateEvolutionHUD() {
  const weapon = WEAPONS[state.weaponIndex];
  if (!weapon.evolution) {
    ui.evolveChip.hidden = true;
    ui.evolveChip.disabled = true;
    ui.evolveChip.classList.remove("ready");
    return;
  }
  ui.evolveChip.hidden = false;
  const level = state.weaponLevels[state.weaponIndex];
  if (level >= 3) {
    ui.evolveStatus.textContent = "MÁX";
    ui.evolveChip.disabled = true;
    ui.evolveChip.classList.remove("ready");
    return;
  }
  const requiredKills = WEAPON_EVOLUTION_KILLS[level - 1];
  const progress = state.weaponKills[state.weaponIndex];
  ui.evolveStatus.textContent = `${progress}/${requiredKills}`;
  ui.evolveChip.disabled = progress < requiredKills;
  ui.evolveChip.classList.toggle("ready", progress >= requiredKills);
}

function collidesAt(x, z, radius = 0.48) {
  if (Math.hypot(x, z) > ISLAND_RADIUS - 1) return true;
  return coverBounds.some((box) => {
    const dx = x - box.x;
    const dz = z - box.z;
    if (box.angle) {
      const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
      const localX = dx * c - dz * s;
      const localZ = dx * s + dz * c;
      return Math.abs(localX) < box.halfWidth + radius && Math.abs(localZ) < box.halfDepth + radius;
    }
    return Math.abs(dx) < box.halfWidth + radius && Math.abs(dz) < box.halfDepth + radius;
  });
}

function updatePlayer(dt) {
  if (!player) return;
  const operator = OPERATOR_CATALOG[profile.selectedOperator];
  const moveX = state.dropActive ? 0 : Number(keys.has("KeyD")) - Number(keys.has("KeyA")) + state.touchMoveX;
  const moveZ = state.dropActive ? 0 : Number(keys.has("KeyW")) - Number(keys.has("KeyS")) + state.touchMoveZ;
  forwardVector.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  rightVector.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  const direction = new THREE.Vector3()
    .addScaledVector(rightVector, moveX)
    .addScaledVector(forwardVector, moveZ);
  if (direction.lengthSq() > 0) direction.normalize();

  if (state.dodge > 0) {
    const dodgeDirection = direction.lengthSq() > 0
      ? direction
      : new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    const speed = state.dodge > 0.28 ? 13 : 7;
    tryMove(dodgeDirection.x * speed * dt, dodgeDirection.z * speed * dt);
    state.dodge = Math.max(0, state.dodge - dt);
    player.rotation.z = Math.sin((0.55 - state.dodge) * 9) * 0.35;
  } else if (state.dashRemaining > 0) {
    tryMove(dashVector.x * 18 * dt, dashVector.z * 18 * dt);
    state.dashRemaining = Math.max(0, state.dashRemaining - dt);
    player.rotation.z += (0 - player.rotation.z) * Math.min(1, dt * 12);
  } else {
    player.rotation.z += (0 - player.rotation.z) * Math.min(1, dt * 12);
    if (direction.lengthSq() > 0 && !state.dropActive) {
      const crouching = isCrouching();
      const speed = operator.moveSpeed * (crouching ? 0.48 : 1);
      tryMove(direction.x * speed * dt, direction.z * speed * dt);
      playerParts.parts.leg1.rotation.x = Math.sin(performance.now() * 0.012) * 0.58;
      playerParts.parts["leg-1"].rotation.x = -playerParts.parts.leg1.rotation.x;
      playerParts.parts.arm1.rotation.x = -0.08 + Math.sin(performance.now() * 0.012) * 0.12;
      playerParts.parts["arm-1"].rotation.x = playerParts.parts.arm1.rotation.x;
    } else {
      playerParts.parts.leg1.rotation.x *= 0.8;
      playerParts.parts["leg-1"].rotation.x *= 0.8;
      playerParts.parts.arm1.rotation.x *= 0.8;
      playerParts.parts["arm-1"].rotation.x *= 0.8;
    }
  }

  if (keys.has("PageUp")) state.pitch = Math.min(0.35, state.pitch + dt * 0.75);
  if (keys.has("PageDown")) state.pitch = Math.max(-0.45, state.pitch - dt * 0.75);
  if (!state.dropActive && (state.jumpHeight > 0 || state.jumpVelocity > 0)) {
    state.jumpHeight += state.jumpVelocity * dt;
    state.jumpVelocity -= 20 * dt;
    if (state.jumpHeight <= 0) {
      state.jumpHeight = 0;
      state.jumpVelocity = 0;
    }
  }
  if (!state.dropActive) {
    player.position.y = state.jumpHeight;
    const crouchScale = isCrouching() ? 0.72 : 1;
    player.scale.y = THREE.MathUtils.damp(player.scale.y, crouchScale, 12, dt);
  }

  const orbitDistance = 6.7;
  cameraOffset.set(
    Math.sin(state.yaw) * orbitDistance - Math.cos(state.yaw) * 1.05,
    2.4,
    Math.cos(state.yaw) * orbitDistance + Math.sin(state.yaw) * 1.05,
  );
  const desiredCamera = player.position.clone().add(cameraOffset);
  desiredCamera.y += isCrouching() ? 0.72 : 1.1;
  camera.position.lerp(desiredCamera, Math.min(1, dt * 8));
  clockTarget.set(
    player.position.x + forwardVector.x * 5.2,
    camera.position.y + Math.tan(state.pitch) * (orbitDistance + 5.2),
    player.position.z + forwardVector.z * 5.2,
  );
  camera.lookAt(clockTarget);
  camera.updateMatrixWorld();
  if (state.aimLockActive) {
    const target = findAimLockTarget();
    if (target && aimSettings.aimAssist > 0) {
      const head = target.parts.head.getWorldPosition(new THREE.Vector3());
      const chest = target.model.position.clone().add(new THREE.Vector3(0, 1.35, 0));
      const headPull = 0.55 + aimSettings.headPull / 100 * 0.45;
      const aimPoint = chest.lerp(head, headPull);
      aimLookTarget.position.copy(camera.position);
      aimLookTarget.lookAt(aimPoint);
      const tracking = aimSettings.aimAssist / 100;
      const smoothing = aimSettings.aimSmoothing / 100;
      const follow = THREE.MathUtils.clamp(dt * (2.2 + (1 - smoothing) * 5.5) * tracking, 0, 0.42);
      camera.quaternion.slerp(aimLookTarget.quaternion, follow);
      camera.updateMatrixWorld();
    }
  }

  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  aimPlane.constant = -(1.05 + player.position.y);
  const aimPoint = raycaster.ray.intersectPlane(aimPlane, new THREE.Vector3());
  if (aimPoint) {
    const lookDirection = aimPoint.clone().sub(player.position);
    lookDirection.y = 0;
    if (lookDirection.lengthSq() > 0.1) player.rotation.y = Math.atan2(lookDirection.x, lookDirection.z);
  } else {
    player.rotation.y = Math.PI + state.yaw;
  }

  state.inCover = coverBounds.some((box) => {
    const dx = player.position.x - box.x;
    const dz = player.position.z - box.z;
    const withinX = box.angle ? Math.abs(dx * Math.cos(box.angle) - dz * Math.sin(box.angle)) < box.halfWidth + 0.85 : Math.abs(dx) < box.halfWidth + 0.85;
    const withinZ = box.angle ? Math.abs(dx * Math.sin(box.angle) + dz * Math.cos(box.angle)) < box.halfDepth + 1.25 : Math.abs(dz) < box.halfDepth + 1.25;
    return box.height > 1 && withinX && withinZ;
  });
  ui.coverHint.classList.toggle("visible", state.inCover && state.running);
  ui.shieldHint.classList.toggle("visible", state.shieldActive && state.running);

  if (keys.has("KeyE") && state.shield > 0) {
    state.shieldActive = true;
    state.shield = Math.max(0, state.shield - operator.shieldDrain * dt);
  } else {
    state.shieldActive = false;
    state.shield = Math.min(100, state.shield + operator.shieldRegen * dt);
  }
  playerParts.parts.shield.visible = state.shieldActive;
  playerParts.parts.shield.material.opacity = state.shieldActive ? 0.18 : 0;
  playerParts.parts.shield.material.emissiveIntensity = state.shieldActive ? 0.32 : 0.08;
  if (state.shield <= 0.1) state.shieldActive = false;
  ui.shieldText.textContent = `${Math.ceil(state.shield)}%`;
  ui.shieldBar.style.width = `${state.shield}%`;

  if (state.mouseDown && performance.now() - lastShotAt > getWeaponStats(state.weaponIndex).interval) shoot();
  if (state.invulnerable > 0) state.invulnerable = Math.max(0, state.invulnerable - dt);
  if (state.dodgeCooldown > 0) state.dodgeCooldown = Math.max(0, state.dodgeCooldown - dt);
  state.specialCooldown = Math.max(0, state.specialCooldown - dt);
  state.scanCooldown = Math.max(0, state.scanCooldown - dt);
  state.scanTimer = Math.max(0, state.scanTimer - dt);
  state.breachCooldown = Math.max(0, state.breachCooldown - dt);
  if (state.markedEnemy && !enemies.includes(state.markedEnemy)) {
    state.markedEnemy = null;
    state.markTimer = 0;
  }
  if (state.markTimer > 0) state.markTimer = Math.max(0, state.markTimer - dt);
  if (state.markTimer === 0) state.markedEnemy = null;
  updateWeaponPickups(dt);
  state.targetScanTimer -= dt;
  if (state.targetScanTimer <= 0) {
    state.targetScanTimer = 0.1;
    findTargetUnderCrosshair();
  }
  updateAbilityHUD();
  updateSpecialHUD();
  $("#crouch-button").setAttribute("aria-pressed", String(isCrouching()));
  updateScanOverlay();
  if (state.reload > 0) {
    const weapon = getWeaponStats(state.weaponIndex);
    const ammo = state.ammo[state.weaponIndex];
    state.reload = Math.max(0, state.reload - dt);
    ui.reloadBar.style.width = `${((weapon.reload - state.reload) / weapon.reload) * 100}%`;
    if (state.reload === 0) {
      const amount = Math.min(weapon.magazine - ammo.magazine, ammo.reserve);
      ammo.magazine += amount;
      ammo.reserve -= amount;
      ui.reloadBar.style.width = "0%";
      updateHUD();
    }
  }
  updateInsertion(dt);
  scheduleAirdrop(dt);
}

function isCrouching() {
  return state.crouchToggled || keys.has("ShiftLeft") || keys.has("ShiftRight");
}

function tryMove(dx, dz) {
  const nextX = THREE.MathUtils.clamp(player.position.x + dx, -MAP_LIMIT, MAP_LIMIT);
  const nextZ = THREE.MathUtils.clamp(player.position.z + dz, -MAP_LIMIT, MAP_LIMIT);
  if (!collidesAt(nextX, player.position.z)) player.position.x = nextX;
  if (!collidesAt(player.position.x, nextZ)) player.position.z = nextZ;
}

function updateEnemies(dt) {
  const playerTarget = { isPlayer: true, position: player.position, team: "blue" };
  const allBots = [...enemies, ...allies];
  for (const bot of allBots) {
    const roster = bot.team === "blue" ? allies : enemies;
    if (!roster.includes(bot)) continue;
    bot.fireCooldown -= dt;
    bot.hitFlash = Math.max(0, bot.hitFlash - dt);
    bot.evadeTimer = Math.max(0, bot.evadeTimer - dt);
    bot.strafeTimer -= dt;
    if (bot.strafeTimer <= 0) {
      bot.strafeSign *= -1;
      bot.strafeTimer = 1.1 + Math.random() * 1.5;
    }

    const position = bot.model.position;
    const opponents = bot.team === "blue"
      ? enemies
      : state.gameMode === "squad"
        ? [...allies, playerTarget].filter((candidate) => !(candidate.isPlayer && state.dropActive))
        : state.gameMode === "battle-royale"
          ? [...enemies.filter((candidate) => candidate !== bot), playerTarget]
            .filter((candidate) => !(candidate.isPlayer && state.dropActive))
          : [playerTarget];
    let target = null;
    let targetDistance = Infinity;
    for (const candidate of opponents) {
      const candidatePosition = candidate.isPlayer ? candidate.position : candidate.model.position;
      const distance = position.distanceTo(candidatePosition);
      if (distance > 36 || distance >= targetDistance) continue;
      const from = position.clone().add(new THREE.Vector3(0, 1.35, 0));
      const to = candidatePosition.clone().add(new THREE.Vector3(0, candidate.isPlayer ? 1.1 : 1.2, 0));
      const direction = to.clone().sub(from);
      raycaster.set(from, direction.clone().normalize());
      raycaster.far = direction.length();
      const obstruction = raycaster.intersectObjects(coverMeshes, false)[0];
      if (obstruction && obstruction.distance < direction.length() - 0.4) continue;
      target = candidate;
      targetDistance = distance;
    }

    bot.walkTime += dt * (target ? 5 : 3);
    let dx = 0;
    let dz = 0;
    let distance = 0;
    if (target) {
      const targetPosition = target.isPlayer ? target.position : target.model.position;
      dx = targetPosition.x - position.x;
      dz = targetPosition.z - position.z;
      distance = Math.hypot(dx, dz);
    } else if (bot.team === "blue") {
      const index = allies.indexOf(bot);
      const formationOffset = [[-3.5, 2.2], [3.5, 2.2], [-4, -2.5]][Math.max(0, index)];
      dx = player.position.x + formationOffset[0] - position.x;
      dz = player.position.z + formationOffset[1] - position.z;
      distance = Math.hypot(dx, dz);
    }

    if (distance > 0.01) {
      const towardX = dx / distance;
      const towardZ = dz / distance;
      const engageRange = bot.role === "rusher" ? 6 : bot.role === "anchor" ? 14 : 9;
      let approach = target
        ? distance > engageRange + 2 ? 1 : distance < engageRange - 2 ? -0.65 : 0
        : distance > 2.5 ? 0.8 : 0;
      let strafe = target ? 0.58 : 0;
      if (bot.role === "rusher" && target) {
        approach = distance > 5 ? 1 : distance < 3 ? -0.5 : 0.2;
        strafe = 0.34;
      } else if (bot.role === "anchor") {
        strafe *= 0.65;
      }
      if (bot.evadeTimer > 0 && target) {
        approach = -1;
        strafe = 1.2;
      }
      const sideX = -towardZ * bot.strafeSign;
      const sideZ = towardX * bot.strafeSign;
      const moveX = (towardX * approach + sideX * strafe) * bot.speed * dt;
      const moveZ = (towardZ * approach + sideZ * strafe) * bot.speed * dt;
      if (!collidesAt(position.x + moveX, position.z, 0.42)) position.x += moveX;
      if (!collidesAt(position.x, position.z + moveZ, 0.42)) position.z += moveZ;
      bot.parts.leg1.rotation.x = Math.sin(bot.walkTime) * (Math.abs(approach) + strafe > 0.4 ? 0.48 : 0.12);
      bot.parts["leg-1"].rotation.x = -bot.parts.leg1.rotation.x;
      bot.model.rotation.y = Math.atan2(dx, dz);
    }
    if (target && bot.fireCooldown <= 0 && targetDistance < 34) shootBotAtTarget(bot, target);
    bot.parts.torso.material.color.setHex(bot.hitFlash > 0 ? 0xffd0a4 : bot.baseCloth);
  }
  targetMeshes.length = 0;
  for (const enemy of enemies) {
    for (const mesh of enemy.hitMeshes) {
      mesh.userData.enemy = enemy;
      targetMeshes.push(mesh);
    }
  }

  function shootBotAtTarget(attacker, target) {
    const from = attacker.model.position.clone().add(new THREE.Vector3(0, 1.4, 0));
    const targetPosition = target.isPlayer ? target.position : target.model.position;
    const to = targetPosition.clone().add(new THREE.Vector3(0, target.isPlayer ? 1.1 : 1.2, 0));
    const displacement = to.clone().sub(from);
    const distance = displacement.length();
    raycaster.set(from, displacement.clone().normalize());
    raycaster.far = distance;
    const blocker = raycaster.intersectObjects(coverMeshes, false)[0];
    const end = blocker ? blocker.point.clone() : to;
    addTracer(from, end, attacker.team === "blue" ? 0x66e4ed : 0xf47768);
    attacker.fireCooldown = 0.85 + Math.random() * 0.9;
    if (blocker && blocker.distance < distance - 0.5) return;

    const moving = target.isPlayer && ["KeyW", "KeyA", "KeyS", "KeyD", "Space"].some((key) => keys.has(key));
    const hitChance = THREE.MathUtils.clamp(0.7 - distance * 0.013 - (moving ? 0.22 : 0), 0.12, 0.68);
    if (Math.random() > hitChance) return;
    if (target.isPlayer) {
      if (state.invulnerable <= 0 && state.dodge <= 0) damagePlayer(5);
    } else {
      damageCombatBot(target, 18 + Math.random() * 8);
    }
  }

  function damageCombatBot(bot, amount) {
    const roster = bot.team === "blue" ? allies : enemies;
    if (!roster.includes(bot)) return;
    bot.health -= amount;
    bot.hitFlash = 0.16;
    bot.evadeTimer = 0.45;
    bot.strafeSign *= -1;
    if (bot.health > 0) return;

    const position = bot.model.position.clone();
    removeCombatBot(bot);
    makeImpact(position, bot.team === "blue" ? 0x66e4ed : 0xff9a70);
    if (Math.random() < 0.18) {
      const ammoWeapon = Math.floor(Math.random() * WEAPONS.length);
      createAmmoPickup(ammoWeapon, position.x, position.z, Math.ceil(WEAPONS[ammoWeapon].magazine * 0.5));
    }
    if (!state.online && bot.team === "red" && enemies.length === 0 && ["squad", "battle-royale"].includes(state.gameMode) && state.running) finishGame(true);
    updateHUD();
  }
}

function updateTracers(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    const tracer = tracers[i];
    tracer.life -= dt;
    if (!tracer.impact && tracer.line.material) tracer.line.material.opacity = Math.max(0, tracer.life / 0.11);
    if (tracer.life <= 0) {
      worldGroup.remove(tracer.line);
      tracer.line.geometry.dispose();
      tracer.line.material.dispose();
      tracers.splice(i, 1);
    }
  }
  if (hitMarkerTimer > 0 && (hitMarkerTimer -= dt) <= 0) ui.hitMarker.classList.remove("active");
  if (damageTimer > 0 && (damageTimer -= dt) <= 0) ui.damage.style.opacity = "0";
}

function drawMinimap() {
  const width = mapCanvas.width;
  const height = mapCanvas.height;
  const scale = width / MAP_SIZE;
  mapCtx.clearRect(0, 0, width, height);
  mapCtx.fillStyle = "#236b7b";
  mapCtx.fillRect(0, 0, width, height);
  const islandX = width / 2 - (player?.position.x ?? 0) * scale;
  const islandY = height / 2 - (player?.position.z ?? 0) * scale;
  const mapPalette = MAP_PALETTES[state.map];
  const toCssColor = (color) => `#${color.toString(16).padStart(6, "0")}`;
  mapCtx.fillStyle = toCssColor(mapPalette.beach);
  mapCtx.beginPath();
  mapCtx.arc(islandX, islandY, ISLAND_RADIUS * scale, 0, Math.PI * 2);
  mapCtx.fill();
  mapCtx.fillStyle = toCssColor(mapPalette.inner);
  mapCtx.beginPath();
  mapCtx.arc(islandX, islandY, (ISLAND_RADIUS - 7) * scale, 0, Math.PI * 2);
  mapCtx.fill();
  mapCtx.save();
  mapCtx.translate(width / 2 - (player?.position.x ?? 0) * scale, height / 2 - (player?.position.z ?? 0) * scale);
  mapCtx.scale(scale, scale);
  mapCtx.fillStyle = toCssColor(mapPalette.inner);
  for (const bound of coverBounds) {
    mapCtx.fillRect(bound.x - bound.halfWidth, bound.z - bound.halfDepth, bound.halfWidth * 2, bound.halfDepth * 2);
  }
  mapCtx.restore();
  if (state.gameMode === "battle-royale" && state.zoneRadius > 0) {
    const zoneX = width / 2 + (state.zoneCenterX - player.position.x) * scale;
    const zoneY = height / 2 + (state.zoneCenterZ - player.position.z) * scale;
    const zoneRadius = state.zoneRadius * scale;
    mapCtx.save();
    mapCtx.beginPath();
    mapCtx.arc(zoneX, zoneY, zoneRadius, 0, Math.PI * 2);
    mapCtx.fillStyle = "rgba(54, 153, 255, .13)";
    mapCtx.fill();
    mapCtx.strokeStyle = "#56b5ff";
    mapCtx.lineWidth = 2.5;
    mapCtx.shadowColor = "#2594ff";
    mapCtx.shadowBlur = 7;
    mapCtx.stroke();
    mapCtx.restore();
  }
  mapCtx.fillStyle = "#69e7e8";
  mapCtx.beginPath();
  mapCtx.arc(width / 2, height / 2, 4, 0, Math.PI * 2);
  mapCtx.fill();
  if (state.gameMode !== "battle-royale") {
    for (const enemy of enemies) {
      const x = width / 2 + (enemy.model.position.x - player.position.x) * scale;
      const y = height / 2 + (enemy.model.position.z - player.position.z) * scale;
      if (x > 0 && x < width && y > 0 && y < height) {
        mapCtx.fillStyle = "#ff7970";
        mapCtx.beginPath();
        mapCtx.arc(x, y, 3, 0, Math.PI * 2);
        mapCtx.fill();
      }
    }
  }
  for (const ally of allies) {
    const x = width / 2 + (ally.model.position.x - player.position.x) * scale;
    const y = height / 2 + (ally.model.position.z - player.position.z) * scale;
    if (x > 0 && x < width && y > 0 && y < height) {
      mapCtx.fillStyle = "#66e4ed";
      mapCtx.beginPath();
      mapCtx.arc(x, y, 2.5, 0, Math.PI * 2);
      mapCtx.fill();
    }
  }
  for (const pickup of weaponPickups) {
    if (pickup.kind !== "airdrop") continue;
    const x = width / 2 + (pickup.group.position.x - player.position.x) * scale;
    const y = height / 2 + (pickup.group.position.z - player.position.z) * scale;
    if (x > 0 && x < width && y > 0 && y < height) {
      mapCtx.fillStyle = "#ffd66e";
      mapCtx.fillRect(x - 2.5, y - 2.5, 5, 5);
    }
  }
}

function render() {
  requestAnimationFrame(render);
  const timestamp = performance.now();
  // No mobile, deixa o requestAnimationFrame acompanhar a taxa real da tela;
  // o limite configurável continua valendo na versão desktop.
  const frameInterval = MOBILE_MODE_GAME ? 0 : (graphicsSettings.fpsLimit ? 1000 / graphicsSettings.fpsLimit : 0);
  if (frameInterval && timestamp - lastFrameTimestamp < frameInterval) return;
  lastFrameTimestamp = timestamp;
  const dt = Math.min(clock.getDelta(), 0.04);
  if (state.running && !state.paused && !state.gameOver) {
    updatePlayer(dt);
    if (!state.online) updateEnemies(dt);
    updateBattleRoyaleZone(dt);
    if (state.online) {
      state.onlinePoseElapsed += dt;
      if (state.onlinePoseElapsed >= 0.05) {
        state.onlinePoseElapsed = 0;
        window.dispatchEvent(new CustomEvent("game:online-pose", {
          detail: {
            x: player.position.x,
            y: player.position.y,
            z: player.position.z,
            yaw: state.yaw,
            pitch: state.pitch,
            outfit: state.outfit,
          },
        }));
      }
    }
  }
  if (state.running && !state.paused && !state.gameOver) {
    updateSquadMarkers();
    updateOnlinePlayerMarkers();
    drawMinimap();
  }
  if (state.running && !state.paused && !state.gameOver) {
    updateTracers(dt);
    renderer.render(scene, camera);
  }
}

window.addEventListener("online:game-start", (event) => {
  const { map, mode, playerId, spawn } = event.detail;
  if (!Object.hasOwn(MAP_CATALOG, map) || !["squad", "battle-royale"].includes(mode) || typeof playerId !== "string") {
    showToast("DADOS DA PARTIDA ONLINE INVÁLIDOS");
    return;
  }
  state.online = true;
  state.onlinePlayerId = playerId;
  state.onlineSpawn = spawn && Number.isFinite(spawn.x) && Number.isFinite(spawn.z)
    ? { x: spawn.x, z: spawn.z }
    : { x: 0, z: 12 };
  state.map = map;
  state.mapChoice = map;
  state.gameMode = mode;
  document.querySelectorAll(".map-option").forEach((button) => {
    button.classList.toggle("selected", button.dataset.map === map);
  });
  document.querySelectorAll(".mode-option").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === mode);
  });
  $("#game-over").classList.remove("visible");
  startGame();
});

window.addEventListener("online:player-state", (event) => updateOnlinePlayer(event.detail));
window.addEventListener("online:player-left", (event) => removeOnlinePlayer(event.detail.playerId));
window.addEventListener("online:profile", (event) => {
  const previousRank = getShooterRank(profile.rankPoints).current;
  const rankPoints = Number.isSafeInteger(event.detail?.rankPoints) && event.detail.rankPoints >= 0
    ? event.detail.rankPoints
    : 0;
  profile.rankPoints = rankPoints;
  if (rankPoints >= MARKSMAN_SHIRT_POINTS) {
    if (!profile.ownedClothing.top.includes("marksman")) profile.ownedClothing.top.push("marksman");
  } else {
    profile.ownedClothing.top = profile.ownedClothing.top.filter((item) => item !== "marksman");
    if (profile.equippedClothing.top === "marksman") profile.equippedClothing.top = "uniform";
  }
  saveProfile();
  updateProfileUI();
  const currentRank = getShooterRank(rankPoints).current;
  if (currentRank !== previousRank) showToast(`NOVA PATENTE ONLINE · ${currentRank.name}`);
});
window.addEventListener("online:player-hit", (event) => {
  const hit = event.detail;
  if (hit.targetId === state.onlinePlayerId) {
    state.health = Math.max(0, hit.targetHealth);
    ui.damage.style.opacity = "1";
    damageTimer = 0.18;
    updateHUD();
    showToast(hit.headshot ? "VOCÊ RECEBEU UM HEADSHOT" : "VOCÊ FOI ATINGIDO");
    if (state.health <= 0) finishGame(false);
  } else {
    const target = onlinePlayers.get(hit.targetId);
    if (target) {
      target.health.textContent = hit.eliminated ? "ELIMINADO" : `${Math.max(0, hit.targetHealth)} HP`;
      target.group.visible = !hit.eliminated;
    }
    if (hit.shooterId === state.onlinePlayerId) {
      showToast(hit.headshot ? "HEADSHOT NO MULTIPLAYER" : "ALVO ATINGIDO");
    }
  }
});
window.addEventListener("online:game-finished", (event) => {
  finishGame(event.detail.winnerId === state.onlinePlayerId);
});

buildWorld();
selectOutfit(state.outfit);
updateProfileUI();
updateGraphicsSettingsUI();
updateAimSettingsUI();
render();
