import { FormationReveal } from "./FormationReveal.js";
import { smooth } from "./Field.js";

// 每张画的归位顺序、纹理归属和飞行轨迹沿用 V4。把中段留给可辨识的笔触接合，
// 而不是在两幅画之间再停留一段只有失焦色块的时间。旧画和远景仍按原钟运行。
export function incomingTime(_t) {
  return _t + .084 * smooth(.13, .38, _t) * (1 - smooth(.56, .92, _t));
}

// 归位末段的运动已小于一根轮廓线的宽度。让这根线在笔束贴合时接到原画，
// 而非在静止笔束下再从头走 4.5% 时长的复焦过程。三个绘制后端共用此偏移。
export const handoffLead = .042;

export class LocalFocusReveal extends FormationReveal {
  setCompact(_value) {
    if (this.m_focusMode === _value) return;
    this.m_focusMode = _value;
    super.setCompact(_value);
    const draw = this.m_drawFormation;
    this.m_drawFormation = (ctx, asset, t, incoming, box, dark) =>
      draw(ctx, asset, incoming ? incomingTime(t) : t, incoming, box, dark);
  }

  drawPlate(_plate, _t, _incoming, _dark) {
    if (!_incoming || !_plate.formation || _t >= .98) {
      return super.drawPlate(_plate, _t, _incoming, _dark);
    }
    // 只改变静止底图接住纹理的时刻，飞行中的同一笔仍使用原始 arrival。
    if (!_plate.localFocus) {
      const form = _plate.formation;
      _plate.localFocus = Object.assign(Object.create(_plate), {
        formation: {...form, arrival: Float32Array.from(form.arrival, t => t - handoffLead)}
      });
    }
    return super.drawPlate(_plate.localFocus, incomingTime(_t), true, _dark);
  }
}
