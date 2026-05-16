import { Router, type IRouter } from "express";
import { logger } from "../lib/logger";
import { sendNotificationEmail } from "../lib/mailer";

const router: IRouter = Router();

let lastCheckTime: Date | null = null;
let checkCount = 0;

export function recordCheck(): void {
  lastCheckTime = new Date();
  checkCount++;
}

router.get("/monitor/status", (_req, res) => {
  res.json({
    status: "running",
    lastCheck: lastCheckTime?.toISOString() ?? null,
    checkCount,
    intervalMinutes: parseInt(process.env["CHECK_INTERVAL_MINUTES"] ?? "5", 10),
    notifyEmail: process.env["NOTIFY_EMAIL"],
  });
});

router.post("/monitor/test-email", async (_req, res) => {
  try {
    await sendNotificationEmail([
      "TESTE: Plantão de Teste - Hospital Exemplo - 12h às 24h - R$ 1.000",
    ]);
    res.json({ success: true, message: "E-mail de teste enviado!" });
  } catch (err) {
    logger.error({ err }, "Test email failed");
    res.status(500).json({ success: false, error: String(err) });
  }
});

export default router;
