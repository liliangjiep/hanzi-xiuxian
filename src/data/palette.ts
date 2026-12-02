/**
 * 宋代矿物水墨高定色板（全站主页/战斗页/弹窗/战报海报 100% 锁死共用）
 */
export const PALETTE = {
  // 宣纸背景渐变
  paperLight: '#F3EDE2',
  paperWarm: '#E4D8C3',
  paperDeep: '#D5C5AA',

  // 远山黛青云雾
  inkMountain: '#4B5968',
  inkCloudDeep: '#2E3844',
  inkMist: 'rgba(75, 89, 104, 0.14)',

  // 棋盘与卡片檀木
  boardSlotBg: '#DDD1BC',
  boardSlotLocked: '#CFC1A8',
  boardLine: '#B69B72',
  boardFrontWarn: 'rgba(200, 62, 55, 0.14)',

  // 主墨色（严禁使用纯黑 #000000）
  inkChar: '#1F1B18',
  inkMuted: '#5C5349',
  inkSubtle: '#8A7D6B',

  // 印泥朱砂红（高光 / 按钮 / 品阶印 / 暴击）
  cinnabar: '#C83E37',
  cinnabarDark: '#992822',
  cinnabarGlow: 'rgba(200, 62, 55, 0.28)',

  // 哑光琥珀鎏金
  gold: '#C98A2B',
  goldBright: '#E8B858',
  goldSoft: 'rgba(201, 138, 43, 0.24)',

  // 青玉与护盾色
  jadeGreen: '#2F9E77',
  jadePale: '#DCECE4',
  iceBlue: '#2F6FD0'
} as const;

export interface TierVisualStyle {
  tier: number;
  name: string;
  sealChar: string;
  powerMult: number;
  juProducePer3s: number;
  jadeTop: string;
  jadeBottom: string;
  border: string;
  glow: string;
  textColor: string;
}

/** 6 阶品阶视觉与倍率配置（凡 -> 灵 -> 玄 -> 地 -> 天 -> 仙） */
export const TIER_STYLES: Record<number, TierVisualStyle> = {
  1: {
    tier: 1,
    name: '凡品',
    sealChar: '凡',
    powerMult: 1.0,
    juProducePer3s: 4,
    jadeTop: '#FAF6EE',
    jadeBottom: '#E7DEC9',
    border: '#9C8B72',
    glow: 'rgba(156, 139, 114, 0)',
    textColor: '#1F1B18'
  },
  2: {
    tier: 2,
    name: '灵品',
    sealChar: '灵',
    powerMult: 2.4,
    juProducePer3s: 10,
    jadeTop: '#E5F5EE',
    jadeBottom: '#9EDAC3',
    border: '#2F9E77',
    glow: 'rgba(47, 158, 119, 0.28)',
    textColor: '#133A2C'
  },
  3: {
    tier: 3,
    name: '玄品',
    sealChar: '玄',
    powerMult: 5.5,
    juProducePer3s: 24,
    jadeTop: '#E6F0FC',
    jadeBottom: '#A2C4F2',
    border: '#2F6FD0',
    glow: 'rgba(47, 111, 208, 0.32)',
    textColor: '#152E56'
  },
  4: {
    tier: 4,
    name: '地品',
    sealChar: '地',
    powerMult: 12.0,
    juProducePer3s: 56,
    jadeTop: '#F2E9FE',
    jadeBottom: '#C8A9F8',
    border: '#7C3AED',
    glow: 'rgba(124, 58, 237, 0.36)',
    textColor: '#2E145C'
  },
  5: {
    tier: 5,
    name: '天品',
    sealChar: '天',
    powerMult: 26.0,
    juProducePer3s: 130,
    jadeTop: '#FFF6DC',
    jadeBottom: '#F5CE78',
    border: '#D97706',
    glow: 'rgba(217, 119, 6, 0.45)',
    textColor: '#4A2605'
  },
  6: {
    tier: 6,
    name: '仙品',
    sealChar: '仙',
    powerMult: 60.0,
    juProducePer3s: 300,
    jadeTop: '#FFE9E6',
    jadeBottom: '#F49C95',
    border: '#C83E37',
    glow: 'rgba(200, 62, 55, 0.55)',
    textColor: '#5A110E'
  },
  7: {
    tier: 7,
    name: '圣品',
    sealChar: '圣',
    powerMult: 145.0,
    juProducePer3s: 620,
    jadeTop: '#E2FBF5',
    jadeBottom: '#6EE7B7',
    border: '#047857',
    glow: 'rgba(4, 120, 87, 0.58)',
    textColor: '#064E3B'
  },
  8: {
    tier: 8,
    name: '帝品',
    sealChar: '帝',
    powerMult: 350.0,
    juProducePer3s: 1300,
    jadeTop: '#F5E8FF',
    jadeBottom: '#C084FC',
    border: '#6B21A8',
    glow: 'rgba(107, 33, 168, 0.62)',
    textColor: '#3B0764'
  },
  9: {
    tier: 9,
    name: '鸿蒙',
    sealChar: '鸿',
    powerMult: 860.0,
    juProducePer3s: 2800,
    jadeTop: '#FFF7D6',
    jadeBottom: '#F59E0B',
    border: '#991B1B',
    glow: 'rgba(217, 119, 6, 0.72)',
    textColor: '#7F1D1D'
  }
};

export const MAX_TILE_TIER = 9;

/** 大数值清爽简写（防止高阶神品字块或高层伤害撑爆文字框） */
export function formatCompactNum(val: number): string {
  const n = Math.round(val);
  if (n >= 100000000) return `${(n / 100000000).toFixed(1)}亿`;
  if (n >= 100000) return `${Math.round(n / 10000)}万`;
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return `${n}`;
}
