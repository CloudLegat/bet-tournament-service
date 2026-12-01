import type { DecimalAmount } from './decimal-amount'

import { DECIMAL_SCALE } from './decimal-amount'
import { Points } from './points'

export const convertToPoints = (win: DecimalAmount, rate: DecimalAmount): Points | undefined =>
  Points.fromMicro((win.scaled * rate.scaled * 1_000_000n) / (DECIMAL_SCALE * DECIMAL_SCALE))
