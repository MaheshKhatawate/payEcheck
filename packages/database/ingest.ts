import { createReadStream } from "node:fs";
import { parse } from "csv-parse";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { db, batchSize } from "./client";
import { data, hash, headers, save } from "../shared/io";
import { normalize, type Kind } from "../core/normalize";
import type { InputFile, Prisma } from "@prisma/client";

export async function register(path: string, kind: Kind) {
  const bytes = await readFile(path),
    digest = hash(bytes),
    id = kind + "-" + digest,
    stored = join(data, "store", id + ".csv");
  await save(stored, bytes);
  return db.inputFile.upsert({
    where: { id },
    create: { id, digest, kind, path: stored },
    update: {},
  });
}
type Raw = { ordinal: number; raw: string; record: string[] };
export async function ingest(file: InputFile) {
  const kind = file.kind as Kind,
    seen = new Set<string>();
  const stream = createReadStream(file.path),
    parser = stream.pipe(
      parse({
        bom: true,
        raw: true,
        relax_column_count: true,
        max_record_size: 65536,
      }),
    );
  stream.on("error", (e) => parser.destroy(e));
  let ordinal = 0,
    buffer: Raw[] = [];
  async function flush(rows: Raw[]) {
    await db.$transaction(async (tx) => {
      await tx.stagingRow.createMany({
        data: rows.map((r) => ({
          fileId: file.id,
          ordinal: r.ordinal,
          raw: r.raw,
          status: "STAGED",
        })),
        skipDuplicates: true,
      });
      const ledgers: Prisma.LedgerTransactionCreateManyInput[] = [],
        settlements: Prisma.SettlementTransactionCreateManyInput[] = [],
        rejects: Prisma.RejectedRowCreateManyInput[] = [];
      for (const r of rows) {
        try {
          const item = normalize(kind, r.record, file.id, r.ordinal);
          if (seen.has(item.sourceId))
            throw Error("Repeated source identifier");
          seen.add(item.sourceId);
          if ("method" in item && item.method !== undefined)
            ledgers.push(item as Prisma.LedgerTransactionCreateManyInput);
          else
            settlements.push(
              item as Prisma.SettlementTransactionCreateManyInput,
            );
        } catch (err) {
          rejects.push({
            id: file.id + ":" + r.ordinal,
            fileId: file.id,
            ordinal: r.ordinal,
            raw: r.raw,
            sourceId: r.record[0] ?? "",
            reason: err instanceof Error ? err.message : "Invalid row",
          });
        }
      }
      await tx.ledgerTransaction.createMany({
        data: ledgers,
        skipDuplicates: true,
      });
      await tx.settlementTransaction.createMany({
        data: settlements,
        skipDuplicates: true,
      });
      await tx.rejectedRow.createMany({ data: rejects, skipDuplicates: true });
      await tx.stagingRow.updateMany({
        where: {
          fileId: file.id,
          ordinal: { in: [...ledgers, ...settlements].map((r) => r.ordinal) },
          status: "STAGED",
        },
        data: { status: "ACCEPTED" },
      });
      for (const r of rejects)
        await tx.stagingRow.update({
          where: { fileId_ordinal: { fileId: file.id, ordinal: r.ordinal } },
          data: { status: "REJECTED", reason: r.reason },
        });
    });
  }
  for await (const { record, raw } of parser) {
    if (ordinal++ === 0) {
      if (JSON.stringify(record) !== JSON.stringify(headers[kind]))
        throw Error("Invalid " + kind + " CSV header");
      continue;
    }
    buffer.push({ ordinal: ordinal - 1, raw, record });
    if (buffer.length === batchSize) {
      await flush(buffer);
      buffer = [];
    }
  }
  if (!ordinal) throw Error("Empty " + kind + " file");
  if (buffer.length) await flush(buffer);
}
