import "server-only";
import nodemailer from "nodemailer";

/**
 * Envoi d'emails. Deux options, selon les variables d'environnement définies dans Vercel :
 *  - Resend : RESEND_API_KEY (+ EMAIL_FROM, ex. "Inventaire Magic Parc <inventaire@magicparc.ch>")
 *  - SMTP   : SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD (+ EMAIL_FROM)
 *             (Infomaniak : mail.infomaniak.com / 465 — Gmail : smtp.gmail.com / 465 avec mot de passe d'application)
 */
export function mailConfigured() {
  return Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
}

export async function sendMail(to: string, subject: string, text: string, html: string) {
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER || "Inventaire Magic Parc <onboarding@resend.dev>";

  if (process.env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, text, html }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
    return;
  }

  if (process.env.SMTP_HOST) {
    const port = Number(process.env.SMTP_PORT || 465);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    });
    await transport.sendMail({ from, to, subject, text, html });
    return;
  }

  throw new Error("Aucun service d'envoi d'email configuré (RESEND_API_KEY ou SMTP_HOST).");
}
