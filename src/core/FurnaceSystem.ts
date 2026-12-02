/**
 * 护宗丹炉系统（全面替代《赵云与阿斗》毫无互动的脆皮阿斗）
 * 严格落实：
 * - #04 丹气震天喷字防死局（无空位折算灵石 + 直接 +1 熔炉进度）；
 * - #07 百分比回血统一按 maxHp（含护炉根加成）计算；
 * - V1 每局 1 次免费【护炉金身】濒死保命。
 */
export class FurnaceSystem {
  public hp = 100;
  public maxHp = 100;
  public shield = 0;
  public qi = 0; // 0..100 灵气槽
  public goldenBodyAvailable = true;
  public extraAegisCharges = 0; // 太上替劫金莲额外免死次数
  public invulnTimer = 0;

  reset(maxHp: number, extraAegis = 0): void {
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.shield = 0;
    this.qi = 0;
    this.goldenBodyAvailable = true;
    this.extraAegisCharges = extraAegis;
    this.invulnTimer = 0;
  }

  update(dt: number): void {
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }
  }

  addShield(amount: number): void {
    const cap = Math.round(this.maxHp * 0.85);
    this.shield = Math.min(cap, this.shield + Math.round(amount));
  }

  addQi(amount: number): void {
    this.qi = Math.min(100, this.qi + amount);
  }

  /** #07 锁定：统一按最大血量百分比回复 */
  healByMaxRatio(ratio: number): number {
    const gain = Math.max(1, Math.round(this.maxHp * ratio));
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + gain);
    return this.hp - before;
  }

  /**
   * 承受伤害；若触发免费【护炉金身】返回 'golden_body'，若真正归零返回 'dead'
   */
  takeDamage(rawDmg: number): 'alive' | 'golden_body' | 'dead' {
    if (this.invulnTimer > 0) return 'alive';

    let dmg = Math.max(1, Math.round(rawDmg));
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
    }

    if (dmg <= 0) return 'alive';
    this.hp -= dmg;

    if (this.hp <= 0) {
      if (this.extraAegisCharges > 0) {
        this.extraAegisCharges -= 1;
        this.hp = Math.max(1, Math.round(this.maxHp * 0.65));
        this.invulnTimer = 2.6;
        return 'golden_body';
      }
      if (this.goldenBodyAvailable) {
        this.goldenBodyAvailable = false;
        this.hp = Math.max(1, Math.round(this.maxHp * 0.35));
        this.invulnTimer = 2.2;
        return 'golden_body';
      }
      this.hp = 0;
      return 'dead';
    }

    return 'alive';
  }
}
