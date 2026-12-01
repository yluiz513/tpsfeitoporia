export const PROFILE_BACKUP_FORMAT = "operation-neon-profile-backup";
export const PROFILE_BACKUP_VERSION = 1;
export const PROFILE_BACKUP_MAX_SIZE = 256 * 1024;

export function createProfileBackup(profile) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    throw new TypeError("O perfil não pode ser exportado.");
  }
  const contents = JSON.stringify({
    format: PROFILE_BACKUP_FORMAT,
    version: PROFILE_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    profile,
  }, null, 2);
  if (new TextEncoder().encode(contents).byteLength > PROFILE_BACKUP_MAX_SIZE) {
    throw new RangeError("O perfil excede o tamanho máximo do backup.");
  }
  return contents;
}

export function parseProfileBackup(contents) {
  if (typeof contents !== "string" || new TextEncoder().encode(contents).byteLength > PROFILE_BACKUP_MAX_SIZE) {
    throw new Error("O arquivo não é válido ou é grande demais.");
  }

  let backup;
  try {
    backup = JSON.parse(contents);
  } catch (error) {
    throw new Error("O arquivo .txt não contém um backup JSON válido.", { cause: error });
  }

  if (!backup || typeof backup !== "object" || Array.isArray(backup)
    || backup.format !== PROFILE_BACKUP_FORMAT
    || backup.version !== PROFILE_BACKUP_VERSION
    || !backup.profile || typeof backup.profile !== "object" || Array.isArray(backup.profile)) {
    throw new Error("Este arquivo não é um backup compatível do Operation Neon.");
  }
  return backup.profile;
}

export function validateProfileBackup(saved, schema) {
  const {
    outfitCatalog,
    baseSkins,
    weaponSkinCatalog,
    clothingCatalog,
    defaultOwnedClothing,
    passTracks,
    operatorCatalog,
    cleanUsername,
  } = schema;
  const expectedFields = [
    "username", "coins", "xp", "rankPoints", "claimedPassTier", "ownedSkins", "selectedSkin",
    "ownedWeaponSkins", "equippedWeaponSkin", "ownedClothing", "equippedClothing",
    "passProgress", "claimedPasses", "activePassId", "selectedOperator",
  ];
  const fieldsWithAim = [...expectedFields, "aimSettings"];
  const aimSettingKeys = ["cameraSensitivity", "aimAssist", "headPull", "aimLock", "aimSmoothing"];
  const fail = (message) => { throw new Error(message); };
  const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
  const hasExactKeys = (value, keys) => isRecord(value)
    && keys.length === Object.keys(value).length
    && keys.every((key) => Object.hasOwn(value, key));
  const uniqueKnownItems = (items, catalog) => Array.isArray(items)
    && new Set(items).size === items.length
    && items.every((item) => typeof item === "string" && Object.hasOwn(catalog, item));

  if (!isRecord(saved) || !(hasExactKeys(saved, expectedFields) || hasExactKeys(saved, fieldsWithAim))) {
    fail("O arquivo está incompleto ou contém campos não reconhecidos.");
  }
  if (Object.hasOwn(saved, "aimSettings")) {
    if (!hasExactKeys(saved.aimSettings, aimSettingKeys)
      || aimSettingKeys.some((key) => !Number.isInteger(saved.aimSettings[key]) || saved.aimSettings[key] < 0 || saved.aimSettings[key] > 100)) {
      fail("As configurações de mira no arquivo não são válidas.");
    }
  }
  if (typeof saved.username !== "string" || saved.username.length > 18 || cleanUsername(saved.username) !== saved.username) {
    fail("O nick salvo no arquivo não é válido.");
  }
  for (const field of ["coins", "xp", "rankPoints", "claimedPassTier"]) {
    if (!isCount(saved[field])) fail(`O valor de ${field} no arquivo não é válido.`);
  }
  if (!uniqueKnownItems(saved.ownedSkins, outfitCatalog)
    || !baseSkins.every((skin) => saved.ownedSkins.includes(skin))
    || !saved.ownedSkins.includes(saved.selectedSkin)) {
    fail("As roupas de operador no arquivo não são válidas.");
  }
  if (!uniqueKnownItems(saved.ownedWeaponSkins, weaponSkinCatalog)
    || !saved.ownedWeaponSkins.includes("standard")
    || !saved.ownedWeaponSkins.includes(saved.equippedWeaponSkin)) {
    fail("As skins de armas no arquivo não são válidas.");
  }
  const clothingSlots = Object.keys(clothingCatalog);
  if (!hasExactKeys(saved.ownedClothing, clothingSlots) || !hasExactKeys(saved.equippedClothing, clothingSlots)) {
    fail("As peças de roupa no arquivo não são válidas.");
  }
  for (const slot of clothingSlots) {
    if (!uniqueKnownItems(saved.ownedClothing[slot], clothingCatalog[slot])
      || !defaultOwnedClothing[slot].every((item) => saved.ownedClothing[slot].includes(item))
      || !saved.ownedClothing[slot].includes(saved.equippedClothing[slot])) {
      fail(`As peças da categoria ${slot} no arquivo não são válidas.`);
    }
  }
  if (!Object.hasOwn(operatorCatalog, saved.selectedOperator)
    || !passTracks.some(({ id }) => id === saved.activePassId)) {
    fail("O operador ou o passe ativo no arquivo não é válido.");
  }

  const passIds = passTracks.map(({ id }) => id);
  if (!hasExactKeys(saved.passProgress, passIds) || !hasExactKeys(saved.claimedPasses, passIds)) {
    fail("A progressão dos passes no arquivo não é válida.");
  }
  for (const pass of passTracks) {
    const progress = saved.passProgress[pass.id];
    const claimed = saved.claimedPasses[pass.id];
    const earned = Math.floor(progress / 100);
    const claimLimit = pass.repeatable ? earned : Math.min(earned, pass.rewards.length);
    const progressLimit = pass.repeatable ? Number.MAX_SAFE_INTEGER : pass.rewards.length * 100;
    if (!isCount(progress) || progress > progressLimit || !isCount(claimed) || claimed > claimLimit) {
      fail(`A progressão da trilha ${pass.name} no arquivo não é válida.`);
    }
  }
}
