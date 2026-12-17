import { describe, it, expect } from 'vitest';
import { Group } from 'three';
import { Arsenal } from '../src/combat';
import { Motion } from '../src/motion';
import { animateGun } from '../src/handling';
import { WEAPON_ORDER, FIXED_STEP } from '../src/config';

describe('持枪与动作时间线', () => {
  it('重武器慢于手枪，开镜到位后切换武器会解除瞄准', () => {
    const aim = new Motion(),
      a = new Arsenal();
    const step = () => aim.update(FIXED_STEP, 0, 0, 0, true, false, true, a.handling);
    a.switchTo('lmg');
    for (let i = 0; i < 18; i++) step();
    expect(aim.aim).toBeLessThan(0.5);
    aim.lower();
    expect(aim.aim).toBe(0);
    a.switchTo('pistol');
    for (let i = 0; i < 18; i++) step();
    expect(aim.aim).toBe(1);
  });
  it('扫射产生横向偏移和上抬，停火后两者都恢复', () => {
    const m = new Motion();
    let maxDrift = 0;
    for (let j = 0; j < 6; j++) {
      m.fire(0.013, 0.75, 9);
      maxDrift = Math.max(maxDrift, Math.abs(m.drift));
      for (let i = 0; i < 12; i++) m.update(FIXED_STEP, 0, 0, 0, true, false, true, 9);
    }
    expect(m.climb).toBeGreaterThan(0.01);
    expect(maxDrift).toBeGreaterThan(0.001);
    for (let i = 0; i < 240; i++) m.update(FIXED_STEP, 0, 0, 0, true, false, true, 9);
    expect(m.drift).toBeCloseTo(0, 5);
    expect(m.climb).toBeCloseTo(0, 5);
  });
  it.each(WEAPON_ORDER)('%s 换弹中段移动供弹部件，结束后恢复持枪', (id) => {
    const a = new Arsenal(),
      m = new Motion();
    const rig = {
      hand: new Group(),
      mag: new Group(),
      action: new Group(),
      loader: new Group(),
      grip: new Group(),
    };
    const guns = { [id]: rig } as unknown as Parameters<typeof animateGun>[0];
    a.switchTo(id);
    a.ammo[id]--;
    a.reload();
    a.update(a.config.reload * 0.5);
    animateGun(guns, a, m, 0);
    if (id === 'shotgun') expect(rig.loader.visible).toBe(true);
    else expect(rig.mag.position.y).toBeLessThan(-100);
    if (id === 'lmg') expect(rig.loader.rotation.x).toBeLessThan(-0.9);
    a.update(a.config.reload * 0.51);
    animateGun(guns, a, m, 0);
    expect(rig.hand.position.length()).toBeCloseTo(0);
    expect(rig.mag.position.length()).toBeCloseTo(0);
    expect(rig.loader.rotation.x).toBeCloseTo(0);
    expect(a.ammo[id]).toBe(a.config.capacity);
  });
});
