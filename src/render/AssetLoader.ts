declare const wx: any;

export type AssetKey =
  | 'bg_home'
  | 'bg_battle'
  | 'bg_pvp'
  | 'furnace_jade'
  | 'furnace_melt'
  | 'spirit_brush'
  | 'scroll_ornament'
  | 'btn_primary'
  | 'btn_secondary'
  | 'app_icon'
  | 'boss_bear'
  | 'boss_fox'
  | 'boss_tortoise'
  | 'boss_tiger'
  | 'boss_demon50'
  | 'boss_emperor100'
  | 'boss_kunpeng'
  | 'boss_sword_emp'
  | 'boss_chaos1500'
  | 'unit_melee_guard'
  | 'unit_melee_blade'
  | 'unit_ranged_sword'
  | 'unit_ranged_mage'
  | 'unit_ranged_thunder'
  | 'unit_ranged_ice'
  | 'unit_ranged_wind'
  | 'unit_support_array'
  | 'unit_summon_qilin'
  | 'unit_patriarch'
  | 'sect_sword_tower';

const ASSET_PATHS: Record<AssetKey, string> = {
  bg_home: 'assets/bg_home.webp',
  bg_battle: 'assets/bg_battle.webp',
  bg_pvp: 'assets/bg_pvp.webp',
  furnace_jade: 'assets/furnace_jade.png',
  furnace_melt: 'assets/furnace_melt.png',
  spirit_brush: 'assets/spirit_brush.png',
  scroll_ornament: 'assets/scroll_panel_ornament.png',
  btn_primary: 'assets/btn_primary.png',
  btn_secondary: 'assets/btn_secondary.png',
  app_icon: 'assets/app_icon.png',
  boss_bear: 'assets/boss_bear.png',
  boss_fox: 'assets/boss_fox.png',
  boss_tortoise: 'assets/boss_tortoise.png',
  boss_tiger: 'assets/boss_tiger.png',
  boss_demon50: 'assets/boss_demon50.png',
  boss_emperor100: 'assets/boss_emperor100.png',
  boss_kunpeng: 'assets/boss_kunpeng.png',
  boss_sword_emp: 'assets/boss_sword_emp.png',
  boss_chaos1500: 'assets/boss_chaos1500.png',
  unit_melee_guard: 'assets/unit_melee_guard.png',
  unit_melee_blade: 'assets/unit_melee_blade.png',
  unit_ranged_sword: 'assets/unit_ranged_sword.png',
  unit_ranged_mage: 'assets/unit_ranged_mage.png',
  unit_ranged_thunder: 'assets/unit_ranged_thunder.png',
  unit_ranged_ice: 'assets/unit_ranged_ice.png',
  unit_ranged_wind: 'assets/unit_ranged_wind.png',
  unit_support_array: 'assets/unit_support_array.png',
  unit_summon_qilin: 'assets/unit_summon_qilin.png',
  unit_patriarch: 'assets/unit_patriarch.png',
  sect_sword_tower: 'assets/sect_sword_tower.png'
};

/**
 * 将八大基础真言、六大绝世融合字与万能道字统一映射至 10 类 3D 玉雕修仙小人模型
 */
export function getCharFigurineKey(charKey: string): AssetKey {
  switch (charKey) {
    case 'dun':
    case 'fusion_lian':
      return 'unit_melee_guard';
    case 'jian':
    case 'zhan':
    case 'fusion_lu':
      return 'unit_melee_blade';
    case 'fusion_yu':
    case 'di':
      return 'unit_ranged_sword';
    case 'lei':
    case 'xing':
    case 'fusion_zhu':
    case 'fusion_zhou':
      return 'unit_ranged_thunder';
    case 'huo':
    case 'fusion_fen':
      return 'unit_ranged_mage';
    case 'bing':
    case 'hun':
    case 'fusion_jie':
      return 'unit_ranged_ice';
    case 'feng':
    case 'du':
      return 'unit_ranged_wind';
    case 'zhen':
    case 'ju':
    case 'fusion_xian':
      return 'unit_support_array';
    case 'sheng':
      return 'unit_patriarch';
    case 'long':
    case 'wildcard_dao':
    default:
      return 'unit_summon_qilin';
  }
}

export class AssetLoader {
  private images = new Map<AssetKey, HTMLImageElement | any>();

  async loadAll(): Promise<void> {
    const entries = Object.entries(ASSET_PATHS) as Array<[AssetKey, string]>;
    await Promise.all(
      entries.map(
        ([key, src]) =>
          new Promise<void>((resolve) => {
            const img =
              typeof wx !== 'undefined' && typeof wx.createImage === 'function'
                ? wx.createImage()
                : new Image();
            img.onload = () => {
              this.images.set(key, img);
              resolve();
            };
            img.onerror = () => {
              resolve();
            };
            img.src = src;
          })
      )
    );
  }

  get(key: AssetKey): HTMLImageElement | any | undefined {
    return this.images.get(key);
  }
}
