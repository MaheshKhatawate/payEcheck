import express, { type ErrorRequestHandler } from "express";
import multer from "multer";
import { Prisma } from "@prisma/client";
import { join } from "node:path";
import { z } from "zod";
import { db, log } from "../../packages/database/client";
import { boss, startQueue, submit } from "../../packages/database/queue";
import { data, hash, save, readJson, filePath } from "../../packages/shared/io";
import {
  filters,
  runId,
  transactions,
  exceptions,
  exceptionDetail,
  resolve,
  daily,
  httpError,
} from "./service";
import { parse } from "csv-parse/sync";
import { day } from "../../packages/core/normalize";
import { readFile } from "node:fs/promises";

const app = express();
app.set("json replacer", (_: string, v: unknown) =>
  typeof v === "bigint" ? String(v) : v,
);
app.use(express.json({ limit: "64kb" }));
const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 2, fileSize: 16 * 1024 * 1024, fields: 4 },
  fileFilter: (_req, file, cb) =>
    file.originalname.toLowerCase().endsWith(".csv")
      ? cb(null, true)
      : cb(httpError(400, "Select CSV files")),
}).fields([
  { name: "ledger", maxCount: 1 },
  { name: "settlement", maxCount: 1 },
]);
router.get("/health", async (_req, res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({ ok: true });
});
router.post("/reconciliation/runs", upload, async (req, res) => {
  const body = z
    .object({
      cutoff: z.string().optional(),
      config: z.record(z.string(), z.unknown()).optional(),
    })
    .parse(req.body ?? {});
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  let ledger = filePath("ledger"),
    settlement = filePath("settlement"),
    cutoff = body.cutoff;
  if (files && Object.keys(files).length) {
    if (!files.ledger || !files.settlement)
      throw httpError(400, "Both ledger and settlement CSVs are required");
    const store = async (f: Express.Multer.File) => {
      const p = join(data, "uploads", hash(f.buffer) + ".csv");
      await save(p, f.buffer);
      return p;
    };
    [ledger, settlement] = await Promise.all([
      store(files.ledger[0]),
      store(files.settlement[0]),
    ]);
  } else
    cutoff ??= (await readJson(join(data, "evaluation/dataset_manifest.json")))
      .cutoff;
  if (cutoff !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cutoff))
      throw httpError(400, "Invalid cutoff");
    try {
      day(cutoff);
    } catch {
      throw httpError(400, "Invalid calendar cutoff");
    }
  }
  res
    .status(202)
    .json(
      await submit(
        ledger,
        settlement,
        cutoff ?? null,
        false,
        body.config,
        !files || Object.keys(files).length === 0,
      ),
    );
});
router.get("/reconciliation/runs", async (_req, res) => {
  const rows = await db.reconciliationRun.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { attempts: { orderBy: { createdAt: "desc" }, take: 10 } },
  });
  let demoId = "";
  try {
    demoId = (await readJson(join(data, "output/reconciliation_summary.json")))
      .runId;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  res.json(rows.map((r) => ({ ...r, demo: r.id === demoId })));
});
router.get(
  "/reconciliation/runs/:id/attempts/:attemptId/progress",
  async (req, res) => {
    res.json(
      await db.runAttempt.findFirstOrThrow({
        where: { id: req.params.attemptId, runId: req.params.id },
        select: {
          id: true,
          runId: true,
          status: true,
          progress: true,
          createdAt: true,
          finishedAt: true,
          error: true,
          verify: true,
        },
      }),
    );
  },
);
router.get(
  ["/reconciliation/runs/:id", "/reconciliation/runs/:id/progress"],
  async (req, res) =>
    res.json(
      await db.reconciliationRun.findUniqueOrThrow({
        where: { id: String(req.params.id) },
        include: { attempts: { orderBy: { createdAt: "desc" } } },
      }),
    ),
);
router.post("/reconciliation/runs/:id/verify", async (req, res) => {
  const r = await db.reconciliationRun.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { ledgerFile: true, settlementFile: true },
  });
  if (!r.performance) throw httpError(409, "Wait for processing to finish");
  res
    .status(202)
    .json(
      await submit(
        r.ledgerFile.path,
        r.settlementFile.path,
        r.cutoff,
        true,
        r.config,
      ),
    );
});
router.get(
  [
    "/dashboard",
    "/reports/daily",
    "/reports/cash-movement",
    "/reports/export",
    "/transactions/ledger",
    "/transactions/settlements",
    "/matches",
    "/exceptions",
  ],
  async (req, res) => {
    const f = filters.parse(req.query),
      r = await runId(f);
    if (!r) {
      res.json(
        req.path === "/dashboard"
          ? { summary: null, days: [] }
          : req.path.startsWith("/reports")
            ? []
            : { items: [], total: 0 },
      );
      return;
    }
    if (req.path === "/dashboard" || req.path === "/reports/daily") {
      const d = await daily(r.id, f);
      res.json(req.path === "/dashboard" ? d : d.days);
      return;
    }
    if (req.path === "/reports/export") {
      const name = z
        .enum([
          "daily_reconciliation_report.csv",
          "daily_reconciliation_report.json",
          "cash_movement_report.csv",
          "exceptions.csv",
          "rejected_rows.csv",
          "reconciliation_summary.json",
        ])
        .parse(req.query.file);
      res.download(join(process.cwd(), data, "runs", r.id, name));
      return;
    }
    if (req.path === "/reports/cash-movement") {
      res.json(
        parse(
          await readFile(join(data, "runs", r.id, "cash_movement_report.csv")),
          { columns: true, skip_empty_lines: true },
        ),
      );
      return;
    }
    if (req.path === "/exceptions") {
      res.json(await exceptions(r.id, f));
      return;
    }
    res.json(
      await transactions(
        req.path === "/matches"
          ? "matches"
          : req.path.endsWith("ledger")
            ? "ledger"
            : "settlements",
        r,
        f,
      ),
    );
  },
);
router.get("/exceptions/:id", async (req, res) =>
  res.json(await exceptionDetail(req.params.id)),
);
router.get("/exceptions/:id/history", async (req, res) =>
  res.json((await exceptionDetail(req.params.id)).history),
);
router.patch("/exceptions/:id/resolve", async (req, res) =>
  res.json(await resolve(req.params.id, req.body)),
);
router.get(
  ["/evaluation", "/evaluation/rerun-verification"],
  async (req, res) => {
    const f = filters.parse(req.query),
      r = await runId(f);
    if (req.path.endsWith("verification")) {
      res.json(
        r
          ? ((
              await db.runAttempt.findFirst({
                where: { runId: r.id, verify: true, status: "COMPLETED" },
                orderBy: { createdAt: "desc" },
              })
            )?.verification ?? null)
          : null,
      );
      return;
    }
    for (const dir of [data, join(data, "seed-137")]) {
      try {
        const artifact = await readJson(
          join(dir, "output/evaluation_metrics.json"),
        );
        if (artifact.runId === r?.id) {
          res.json(artifact);
          return;
        }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
    }
    res.json(null);
  },
);
app.use("/api", router);
app.use((_req, res) => res.status(404).json({ error: "Endpoint not found" }));
app.use(((err, req, res, _next) => {
  const status =
    err instanceof z.ZodError || err instanceof multer.MulterError
      ? 400
      : err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2025"
        ? 404
        : (err.status ?? 500);
  log.error({ err, path: req.path }, "Request failed");
  res
    .status(status)
    .json({ error: status === 500 ? "Internal server error" : err.message });
}) as ErrorRequestHandler);
await startQueue();
const server = app.listen(
  Number(process.env.PORT ?? 4000),
  process.env.HOST ?? "127.0.0.1",
  () => log.info("payEcheck API ready"),
);
async function stop() {
  server.close();
  await boss.stop();
  await db.$disconnect();
  process.exit();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
