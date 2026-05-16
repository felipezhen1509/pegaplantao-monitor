import nodemailer from "nodemailer";
import { logger } from "./logger";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env["GMAIL_USER"],
    pass: process.env["GMAIL_APP_PASSWORD"],
  },
});

export async function sendNotificationEmail(plantoes: string[]): Promise<void> {
  const to = process.env["NOTIFY_EMAIL"];
  const from = process.env["GMAIL_USER"];

  if (!to || !from) {
    logger.error("NOTIFY_EMAIL or GMAIL_USER not set");
    return;
  }

  const listHtml = plantoes
    .map((p) => `<li style="margin-bottom:8px;">${p}</li>`)
    .join("");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #2563eb;">🏥 Plantão Disponível no PegaPlantão!</h2>
      <p>Foram encontrados <strong>${plantoes.length}</strong> plantão(ões) disponível(is):</p>
      <ul style="background: #f3f4f6; padding: 16px 32px; border-radius: 8px;">
        ${listHtml}
      </ul>
      <p>
        <a href="https://www.pegaplantao.com.br/Plantoes"
           style="background:#2563eb;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;margin-top:8px;">
          Ver Plantões
        </a>
      </p>
      <p style="color:#6b7280;font-size:12px;margin-top:24px;">
        Esta notificação foi enviada automaticamente pelo monitor de plantões.
      </p>
    </div>
  `;

  await transporter.sendMail({
    from: `"Monitor PegaPlantão" <${from}>`,
    to,
    subject: `🏥 ${plantoes.length} Plantão(ões) Disponível(is) - PegaPlantão`,
    html,
  });

  logger.info({ count: plantoes.length, to }, "Notification email sent");
}
