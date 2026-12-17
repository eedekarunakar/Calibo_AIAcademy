import nodemailer from "nodemailer";
import { requireRule } from "./rules";

export function mailConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASSWORD &&
    process.env.SMTP_FROM,
  );
}

export async function sendMail(to: string, subject: string, text: string) {
  requireRule(
    mailConfigured(),
    "Email delivery is not configured. Contact your administrator.",
    503,
  );
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_PORT === "465",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  await transport.sendMail({ from: process.env.SMTP_FROM, to, subject, text });
}
