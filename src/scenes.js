// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// The on/off, mode, setpoint and fan of the unit, and the mode and setpoint
// of one zone, are already Gladys scene actions on the device features. What
// they cannot do in one step: every zone in one mode (leaving: close them
// all; back: auto). The trigger (`alert_raised`) is fired by the hub.
// -----------------------------------------------------------------------------

import { ActionFailure, ERRORS } from './texts.js';

export const ACTIONS = { ALL_ZONES: 'set_all_zones' };
// Values of the `mode` field (permanent).
export const ZONE_MODE_VALUES = ['open', 'close', 'auto'];

export const SCENE_ACTIONS = {
  async [ACTIONS.ALL_ZONES](hub, { fields }) {
    if (!ZONE_MODE_VALUES.includes(fields?.mode)) {
      throw new ActionFailure(ERRORS.invalidValue);
    }
    const zones = await hub.setAllZones(fields.mode);
    return { zones };
  },
};
