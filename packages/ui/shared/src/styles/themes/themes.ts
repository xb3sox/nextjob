import { blue } from "./colors/blue";
import { emerald } from "./colors/emerald";
import { gray } from "./colors/gray";
import { green } from "./colors/green";
import { ink } from "./colors/ink";
import { orange } from "./colors/orange";
import { pipeline } from "./colors/pipeline";
import { red } from "./colors/red";
import { rose } from "./colors/rose";
import { stone } from "./colors/stone";
import { violet } from "./colors/violet";
import { yellow } from "./colors/yellow";

import type { ThemeColor, ThemeColors } from "../../types";

export const themes: Record<ThemeColor, ThemeColors> = {
  emerald,
  orange,
  blue,
  gray,
  green,
  red,
  rose,
  stone,
  violet,
  yellow,
  ink,
  pipeline,
};
