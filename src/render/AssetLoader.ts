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
  | 'unit_melee_guard'
  | 'unit_ranged_sword'
  | 'unit_ranged_mage'
  | 'unit_summon_qilin';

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
  unit_melee_guard: 'assets/unit_melee_guard.png',
  unit_ranged_sword: 'assets/unit_ranged_sword.png',
  unit_ranged_mage: 'assets/unit_ranged_mage.png',
  unit_summon_qilin: 'assets/unit_summon_qilin.png'
};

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
