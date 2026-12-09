import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import pino from "pino";
export const db = new PrismaClient(),
  log = pino();
export const batchSize = z.coerce
  .number()
  .int()
  .min(1)
  .max(1000)
  .parse(process.env.BATCH_SIZE ?? 500);
export function* batches<T>(array: T[]) {
  for (let i = 0; i < array.length; i += batchSize)
    yield array.slice(i, i + batchSize);
}
