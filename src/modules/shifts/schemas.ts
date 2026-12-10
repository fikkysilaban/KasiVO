import { z } from "zod";
import { optionalText, rupiahString } from "@/lib/zod-helpers";

export const openShiftSchema = z.object({ openingCash: rupiahString("Modal kas awal") });
export const closeShiftSchema = z.object({ shiftId: z.string().min(1), countedCash: rupiahString("Uang di laci"), note: optionalText(500) });
