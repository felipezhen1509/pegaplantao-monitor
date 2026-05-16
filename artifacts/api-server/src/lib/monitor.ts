import axios from "axios";
import * as cheerio from "cheerio";
import { wrapper } from "axios-cookiejar-support";
import { CookieJar } from "tough-cookie";
import { logger } from "./logger";
import { sendNotificationEmail } from "./mailer";

const BASE_URL = "https://www.pegaplantao.com.br";
const LOGIN_URL = `${BASE_URL}/Account/Login`;
const PLANTOES_URL = `${BASE_URL}/Plantoes`;

let lastSeenPlantoes: Set<string> = new Set();
let isFirstCheck = true;

function createClient() {
  const jar = new CookieJar();
  const client = wrapper(
    axios.create({
      jar,
      withCredentials: true,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8",
        "Accept-Encoding": "gzip, deflate, br",
      },
      maxRedirects: 10,
      timeout: 30000,
    }),
  );
  return client;
}

async function login(
  client: ReturnType<typeof createClient>,
): Promise<boolean> {
  const email = process.env["PEGAPLANTAO_EMAIL"];
  const password = process.env["PEGAPLANTAO_PASSWORD"];

  if (!email || !password) {
    logger.error("PEGAPLANTAO_EMAIL or PEGAPLANTAO_PASSWORD not set");
    return false;
  }

  try {
    const loginPage = await client.get(LOGIN_URL);
    const $ = cheerio.load(loginPage.data as string);
    const token = $('input[name="__RequestVerificationToken"]').val() as string;

    const params = new URLSearchParams();
    params.append("Email", email);
    params.append("Password", password);
    if (token) {
      params.append("__RequestVerificationToken", token);
    }

    await client.post(LOGIN_URL, params.toString(), {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: LOGIN_URL,
      },
    });

    logger.info("Login attempt completed");
    return true;
  } catch (err) {
    logger.error({ err }, "Login failed");
    return false;
  }
}

function extractPlantoes(html: string): string[] {
  const $ = cheerio.load(html);
  const plantoes: string[] = [];

  $(".plantao-item, .plantao, [class*='plantao'], .card, .list-group-item").each(
    (_i, el) => {
      const text = $(el).text().trim();
      if (text && text.length > 10) {
        plantoes.push(text.replace(/\s+/g, " ").trim());
      }
    },
  );

  if (plantoes.length === 0) {
    $("table tbody tr").each((_i, el) => {
      const text = $(el).text().trim();
      if (text && text.length > 10) {
        plantoes.push(text.replace(/\s+/g, " ").trim());
      }
    });
  }

  if (plantoes.length === 0) {
    const bodyText = $("body").text();
    if (
      bodyText.toLowerCase().includes("plantão") ||
      bodyText.toLowerCase().includes("disponível") ||
      bodyText.toLowerCase().includes("vaga")
    ) {
      const mainContent = $("main, #main-content, .container, #content")
        .first()
        .text()
        .trim();
      if (mainContent && mainContent.length > 20) {
        plantoes.push(mainContent.replace(/\s+/g, " ").substring(0, 500));
      }
    }
  }

  return [...new Set(plantoes)];
}

async function checkPlantoes(): Promise<void> {
  logger.info("Starting plantão check...");

  const client = createClient();

  const loggedIn = await login(client);
  if (!loggedIn) {
    logger.error("Could not login, skipping check");
    return;
  }

  try {
    const response = await client.get(PLANTOES_URL, {
      headers: { Referer: BASE_URL },
    });

    const html = response.data as string;
    const $ = cheerio.load(html);

    const isLoggedIn =
      $("a[href*='logout'], a[href*='Logout'], .logout, #logout").length > 0 ||
      !$("input[name='Email']").length;

    if (!isLoggedIn) {
      logger.warn("Possibly not logged in after login attempt");
    }

    const currentPlantoes = extractPlantoes(html);
    logger.info({ count: currentPlantoes.length }, "Plantões found on page");

    if (isFirstCheck) {
      lastSeenPlantoes = new Set(currentPlantoes);
      isFirstCheck = false;
      logger.info(
        { count: currentPlantoes.length },
        "First check — baseline recorded, no notification sent",
      );
      return;
    }

    const newPlantoes = currentPlantoes.filter(
      (p) => !lastSeenPlantoes.has(p),
    );

    if (newPlantoes.length > 0) {
      logger.info({ count: newPlantoes.length }, "New plantões detected!");
      await sendNotificationEmail(newPlantoes);
    } else {
      logger.info("No new plantões found");
    }

    lastSeenPlantoes = new Set(currentPlantoes);
  } catch (err) {
    logger.error({ err }, "Error checking plantões page");
  }
}

export function startMonitor(): void {
  const intervalMinutes = parseInt(
    process.env["CHECK_INTERVAL_MINUTES"] ?? "5",
    10,
  );
  const intervalMs = intervalMinutes * 60 * 1000;

  logger.info({ intervalMinutes }, "Starting plantão monitor");

  checkPlantoes().catch((err) =>
    logger.error({ err }, "Initial check failed"),
  );

  setInterval(() => {
    checkPlantoes().catch((err) =>
      logger.error({ err }, "Scheduled check failed"),
    );
  }, intervalMs);
}
