import { config } from "../config.js";

/**
 * Sends the password reset email. With no SMTP configured (local development) the link is
 * printed to the API console instead, so the flow can be tested without an email provider.
 */
export async function sendPasswordResetEmail(to: string, link: string) {
  const text =
    `Someone asked to reset the password for your Ledger account (${to}).\n\n` +
    `Reset it here (link works once and expires in 30 minutes):\n${link}\n\n` +
    `If this wasn't you, ignore this email. Your password won't change.`;

  if (!config.smtp.host) {
    if (config.isProd) {
      console.error("[mail] SMTP_HOST is not set; cannot send password reset email.");
      return;
    }
    console.log(`\n[mail] (dev, no SMTP configured) Password reset link for ${to}:\n[mail] ${link}\n`);
    return;
  }

  const nodemailer = (await import("nodemailer")).default;
  const transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
  await transport.sendMail({ from: config.smtp.from, to, subject: "Reset your Ledger password", text });
}
