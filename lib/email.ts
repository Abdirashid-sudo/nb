import { Resend } from "resend";

const apiKey = process.env.RESEND_API_KEY ?? "";
const from = process.env.RESEND_FROM_EMAIL ?? "NB Courier <onboarding@resend.dev>";
const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

function senderAddress(value: string): string {
  const match = value.match(/<([^>]+)>/);
  return (match ? match[1] : value).trim();
}

const configuredAdminRecipients = (process.env.ADMIN_NOTIFICATION_EMAIL ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
// Never silently drop new-registration alerts: fall back to the verified
// sender mailbox when a dedicated admin distribution list is not configured.
const adminRecipients = configuredAdminRecipients.length
  ? configuredAdminRecipients
  : [senderAddress(from)].filter(Boolean);

let client: Resend | null = null;

export function emailConfigured(): boolean {
  return !!apiKey;
}

function resend(): Resend | null {
  if (!apiKey) return null;
  if (!client) client = new Resend(apiKey);
  return client;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface SendResult {
  ok: boolean;
  skipped?: boolean;
  error?: string;
}

export async function sendEmail(options: {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}): Promise<SendResult> {
  const to = (Array.isArray(options.to) ? options.to : [options.to])
    .map((value) => value.trim())
    .filter(Boolean);
  if (to.length === 0) return { ok: false, error: "No recipient address." };

  const r = resend();
  if (!r) {
    console.info(`[email] skipped (RESEND_API_KEY not set): ${options.subject}`);
    return { ok: false, skipped: true };
  }

  try {
    const { error } = await r.emails.send({
      from,
      to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      replyTo: options.replyTo,
    });
    if (error) {
      console.error(`[email] failed from "${from}" for "${options.subject}"`, error);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email send failed.";
    console.error(`[email] failed from "${from}" for "${options.subject}"`, message);
    return { ok: false, error: message };
  }
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f4f6f3;font-family:Inter,Arial,sans-serif;color:#142625;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e2e2;border-radius:12px;padding:28px;">
      <p style="margin:0 0 4px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#5d7169;font-weight:700;">NB Courier</p>
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.25;">${escapeHtml(title)}</h1>
      ${body}
      <p style="margin:24px 0 0;font-size:12px;color:#5d7169;">This message was sent by NB Courier. Replies go to the operations team.</p>
    </div>
  </body>
</html>`;
}

export async function sendRegistrationReceived(input: {
  to: string;
  organizationName: string;
  contact?: string;
}): Promise<SendResult> {
  const name = escapeHtml(input.organizationName);
  return sendEmail({
    to: input.to,
    subject: `We received your registration — ${input.organizationName}`,
    text: [
      `Thanks${input.contact ? `, ${input.contact}` : ""}.`,
      "",
      `We received the registration request for ${input.organizationName}. It is pending review by an NB Courier administrator.`,
      "Once approved, you can sign in and manage your organization's team.",
      "",
      `Sign in: ${appUrl}/login`,
      "",
      "NB Courier",
    ].join("\n"),
    html: layout(
      "Registration received",
      `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Thanks${input.contact ? `, ${escapeHtml(input.contact)}` : ""}.</p>
       <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">We received the registration request for <strong>${name}</strong>. It is pending review by an NB Courier administrator.</p>
       <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Once approved, you can sign in and manage your organization&apos;s team.</p>
       <p style="margin:0;"><a href="${appUrl}/login" style="display:inline-block;background:#1d4a45;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600;">Sign in</a></p>`
    ),
  });
}

export async function sendAdminNewRegistration(input: {
  organizationName: string;
  contact?: string;
  email?: string;
  note?: string;
}): Promise<SendResult> {
  if (adminRecipients.length === 0) {
    console.warn("[email] skipped admin notification (no admin or sender address configured)");
    return { ok: false, skipped: true };
  }
  if (configuredAdminRecipients.length === 0) {
    console.info("[email] ADMIN_NOTIFICATION_EMAIL not set; using the sender mailbox for admin alerts");
  }
  const details = [
    `Organization: ${input.organizationName}`,
    input.contact ? `Contact: ${input.contact}` : "",
    input.email ? `Email: ${input.email}` : "",
    input.note ? `Details: ${input.note}` : "",
  ].filter(Boolean);
  const htmlDetails = details
    .map((line) => `<li style="margin:0 0 6px;font-size:14px;line-height:1.5;">${escapeHtml(line)}</li>`)
    .join("");
  return sendEmail({
    to: adminRecipients,
    subject: `New client organization registration — ${input.organizationName}`,
    text: [
      "A new client organization registered and needs approval.",
      "",
      ...details,
      "",
      `Review: ${appUrl}/app`,
      "",
      "NB Courier",
    ].join("\n"),
    html: layout(
      "New registration pending review",
      `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">A new client organization registered and needs approval.</p>
       <ul style="margin:0 0 16px;padding-left:20px;">${htmlDetails}</ul>
       <p style="margin:0;"><a href="${appUrl}/app" style="display:inline-block;background:#1d4a45;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600;">Review in Administration</a></p>`
    ),
    replyTo: input.email || undefined,
  });
}

export async function sendOrganizationApproved(input: {
  to: string;
  organizationName: string;
}): Promise<SendResult> {
  const name = escapeHtml(input.organizationName);
  return sendEmail({
    to: input.to,
    subject: `Your organization is approved — ${input.organizationName}`,
    text: [
      `Good news — ${input.organizationName} has been approved.`,
      "",
      "You can now sign in to request deliveries, track stops and manage your organization's users.",
      "",
      `Sign in: ${appUrl}/login`,
      "",
      "NB Courier",
    ].join("\n"),
    html: layout(
      "Your organization is approved",
      `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Good news — <strong>${name}</strong> has been approved.</p>
       <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">You can now sign in to request deliveries, track stops and manage your organization&apos;s users.</p>
       <p style="margin:0;"><a href="${appUrl}/login" style="display:inline-block;background:#1d4a45;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600;">Sign in</a></p>`
    ),
  });
}

export async function sendStaffInvitation(input: {
  to: string;
  role: string;
  displayName?: string;
  actionLink: string;
}): Promise<SendResult> {
  const greeting = input.displayName ? `Hi ${input.displayName},` : "Hello,";
  return sendEmail({
    to: input.to,
    subject: "You're invited to the NB Courier workspace",
    text: [
      greeting,
      "",
      `An NB Courier Administrator created a ${input.role} account for you.`,
      "Use the link below to accept the invitation and set your password.",
      "",
      input.actionLink,
      "",
      "If you were not expecting this invitation, you can ignore this message.",
      "",
      "NB Courier",
    ].join("\n"),
    html: layout(
      "You're invited to NB Courier",
      `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">${escapeHtml(greeting)}</p>
       <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">An NB Courier Administrator created a <strong>${escapeHtml(input.role)}</strong> account for you.</p>
       <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Use the button below to accept the invitation and set your password. The link is time-limited.</p>
       <p style="margin:0 0 16px;"><a href="${escapeHtml(input.actionLink)}" style="display:inline-block;background:#1d4a45;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600;">Accept invitation</a></p>
       <p style="margin:0;font-size:12.5px;color:#5d7169;">If you were not expecting this invitation, you can ignore this message.</p>`
    ),
  });
}

export async function sendClientInvitation(input: {
  to: string;
  role: string;
  organizationName: string;
  displayName?: string;
  actionLink: string;
}): Promise<SendResult> {
  const greeting = input.displayName ? `Hi ${input.displayName},` : "Hello,";
  return sendEmail({
    to: input.to,
    subject: `You're invited to ${input.organizationName} on NB Courier`,
    text: [
      greeting,
      "",
      `${input.organizationName} added you to their NB Courier account as a ${input.role}.`,
      "Use the link below to accept the invitation and set your password.",
      "",
      input.actionLink,
      "",
      "If you were not expecting this invitation, you can ignore this message.",
      "",
      "NB Courier",
    ].join("\n"),
    html: layout(
      "You're invited to NB Courier",
      `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">${escapeHtml(greeting)}</p>
       <p style="margin:0 0 12px;font-size:14px;line-height:1.6;"><strong>${escapeHtml(input.organizationName)}</strong> added you to their NB Courier account as a <strong>${escapeHtml(input.role)}</strong>.</p>
       <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Use the button below to accept the invitation and set your password. The link is time-limited.</p>
       <p style="margin:0 0 16px;"><a href="${escapeHtml(input.actionLink)}" style="display:inline-block;background:#1d4a45;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600;">Accept invitation</a></p>
       <p style="margin:0;font-size:12.5px;color:#5d7169;">If you were not expecting this invitation, you can ignore this message.</p>`
    ),
  });
}
