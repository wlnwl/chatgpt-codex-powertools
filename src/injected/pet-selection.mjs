export const PET_OPTIONS = Object.freeze({
  fox: '栖栖 · 狐狸',
  duck: '啪嗒 · 小鸭',
  octopus: '墨墨 · 章鱼',
  robot: '磁宝 · 机器人',
  rabbit: '星耳 · 兔子',
  'powertools-cat': 'Gemini Cat · 像素猫',
  'powertools-clawd': 'Clawd · 橙色像素宠物',
});

export const DEFAULT_PET_SKINS = Object.freeze({
  orange: 'fox',
  lilac: 'rabbit',
  prism: 'robot',
});

export function resolvePetSkins(petSkins, fallback = DEFAULT_PET_SKINS) {
  const skins = {};
  for (const slot of Object.keys(DEFAULT_PET_SKINS)) {
    const pet = petSkins?.[slot] ?? fallback?.[slot];
    skins[slot] = typeof pet === 'string' && Object.hasOwn(PET_OPTIONS, pet) ? pet : DEFAULT_PET_SKINS[slot];
  }
  return skins;
}
