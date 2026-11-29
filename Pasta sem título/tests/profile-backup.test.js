import assert from "node:assert/strict";
import test from "node:test";
import {
  createProfileBackup,
  parseProfileBackup,
  PROFILE_BACKUP_FORMAT,
  PROFILE_BACKUP_VERSION,
  validateProfileBackup,
} from "../profile-backup.js";

test("profile backups round-trip through plain text without account credentials", () => {
  const profile = {
    username: "NeonPilot",
    coins: 450,
    rankPoints: 800,
    ownedClothing: { pants: ["uniform", "astral"] },
  };
  const backup = createProfileBackup(profile);
  const envelope = JSON.parse(backup);

  assert.equal(envelope.format, PROFILE_BACKUP_FORMAT);
  assert.equal(envelope.version, PROFILE_BACKUP_VERSION);
  assert.deepEqual(parseProfileBackup(backup), profile);
  assert.equal(backup.includes("password"), false);
});

test("profile backup parser rejects malformed, incompatible, and oversized files", () => {
  assert.throws(() => parseProfileBackup("{"), /JSON válido/);
  assert.throws(() => parseProfileBackup(JSON.stringify({
    format: PROFILE_BACKUP_FORMAT,
    version: PROFILE_BACKUP_VERSION + 1,
    profile: {},
  })), /não é um backup compatível/);
  assert.throws(() => parseProfileBackup("x".repeat(256 * 1024 + 1)), /grande demais/);
});

const schema = {
  outfitCatalog: { urban: {}, desert: {}, forest: {} },
  baseSkins: ["urban", "desert", "forest"],
  weaponSkinCatalog: { standard: {}, pulse: {} },
  clothingCatalog: {
    top: { uniform: {}, casual: {} },
    pants: { uniform: {}, cargo: {} },
    head: { none: {}, helmet: {} },
    hair: { short: {} },
  },
  defaultOwnedClothing: {
    top: ["uniform"],
    pants: ["uniform"],
    head: ["none", "helmet"],
    hair: ["short"],
  },
  passTracks: [
    { id: "tactical", name: "TÁTICO", repeatable: true, rewards: [{}] },
    { id: "rare", name: "RARO", repeatable: false, rewards: [{}, {}] },
  ],
  operatorCatalog: { vanguard: {} },
  cleanUsername: (value) => String(value ?? "").replace(/[^a-zA-Z0-9 _-]/g, "").trim().slice(0, 18) || "VANGUARD",
};

function validGameProfile() {
  return {
    username: "NeonPilot",
    coins: 450,
    xp: 250,
    rankPoints: 800,
    claimedPassTier: 2,
    ownedSkins: ["urban", "desert", "forest"],
    selectedSkin: "urban",
    ownedWeaponSkins: ["standard", "pulse"],
    equippedWeaponSkin: "pulse",
    ownedClothing: {
      top: ["uniform", "casual"],
      pants: ["uniform", "cargo"],
      head: ["none", "helmet"],
      hair: ["short"],
    },
    equippedClothing: { top: "casual", pants: "cargo", head: "helmet", hair: "short" },
    passProgress: { tactical: 200, rare: 100 },
    claimedPasses: { tactical: 2, rare: 1 },
    activePassId: "tactical",
    selectedOperator: "vanguard",
  };
}

test("profile backup validation accepts a complete profile and rejects unsafe or inconsistent data", () => {
  const profile = validGameProfile();
  assert.doesNotThrow(() => validateProfileBackup(profile, schema));

  assert.throws(() => validateProfileBackup({ ...profile, password: "must-not-import" }, schema), /campos não reconhecidos/);
  const inconsistent = {
    ...profile,
    passProgress: { ...profile.passProgress, rare: 100 },
    claimedPasses: { ...profile.claimedPasses, rare: 2 },
  };
  assert.throws(() => validateProfileBackup(inconsistent, schema), /progressão da trilha RARO/);
});
