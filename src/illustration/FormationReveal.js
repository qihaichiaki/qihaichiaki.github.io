import { Reveal } from "./Reveal.js";
import { quickPlate, drawQuick } from "./QuickFormation.js";
import { drawFormation } from "./Formation.js";

export class FormationReveal extends Reveal {
  setCompact(_value) {
    this.m_compact = _value;
    this.m_drawFormation = _value ? drawQuick : drawFormation;
  }

  prepare(_asset, _moving = true) {
    if (!this.m_compact || !_moving) return super.prepare(_asset, _moving);
    const plate = super.prepare(_asset, false);
    if (!plate.quick) plate.quick = quickPlate(plate);
    return plate.quick;
  }
}
