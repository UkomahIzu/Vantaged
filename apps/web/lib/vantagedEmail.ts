export interface RepInviteEmailParams {
  repName: string;
  repEmail: string;
  ownerName: string;
  ownerEmail: string;
  discipline: string;
  title: string;
  projectTitle: string;
  linkCode: string;
  activationUrl: string;
  expiresAtIso: string;
}

export function buildRepInvitePlainText(params: RepInviteEmailParams): {
  subject: string;
  body: string;
} {
  const expiryFormatted = new Date(params.expiresAtIso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const subject = `Vantaged Invitation: ${params.ownerName} appointed you as Client Representative (${params.projectTitle})`;

  const body = [
    `Hello ${params.repName},`,
    ``,
    `${params.ownerName} (${params.ownerEmail}) has invited you to join Vantaged as an authorized Client Representative for "${params.projectTitle}".`,
    ``,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `REPRESENTATIVE INVITATION DETAILS`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `Invited By:        ${params.ownerName} (${params.ownerEmail})`,
    `Assigned Project:  ${params.projectTitle}`,
    `Role / Title:      ${params.title} (${params.discipline})`,
    `Unique Link Code:  ${params.linkCode}`,
    `Valid Until:       ${expiryFormatted}`,
    ``,
    `HOW TO ACTIVATE YOUR ACCOUNT:`,
    `1. Open your activation link:`,
    `   ${params.activationUrl}`,
    `2. Confirm your unique Link Code: ${params.linkCode}`,
    `3. Set your password to link your account to ${params.ownerName}.`,
    ``,
    `Security Notice: For your protection, all delegated permissions start OFF until ${params.ownerName} enables specific modules after you activate your account.`,
    ``,
    `— Vantaged Construction Oversight Platform`,
    `https://vantaged.app`,
  ].join("\n");

  return { subject, body };
}

export function buildRepInviteHtml(params: RepInviteEmailParams): string {
  const expiryFormatted = new Date(params.expiresAtIso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Vantaged Representative Invitation</title>
</head>
<body style="margin:0;padding:0;background-color:#F7F7FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#261A66;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#FFFFFF;border:1px solid #E2E0EC;border-radius:16px;overflow:hidden;box-shadow:0 12px 32px rgba(38,26,102,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#261A66 0%,#4D1E7B 45%,#EF5F18 100%);padding:28px 32px;color:#FFFFFF;">
              <div style="font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;opacity:0.9;margin-bottom:6px;">
                VANTAGED · REPRESENTATIVE ONBOARDING
              </div>
              <div style="font-size:22px;font-weight:800;line-height:1.25;">
                You've Been Invited as a Client Representative
              </div>
              <div style="font-size:13px;opacity:0.9;margin-top:6px;">
                Sent on behalf of <strong>${esc(params.ownerName)}</strong> (${esc(params.ownerEmail)})
              </div>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:28px 32px;">
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#261A66;">
                Hello <strong>${esc(params.repName)}</strong>,
              </p>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#484564;">
                <strong>${esc(params.ownerName)}</strong> has appointed you as a Client Representative on Vantaged for <strong>${esc(params.projectTitle)}</strong>. Use your unique Link Code below to activate your account and connect with the project owner.
              </p>

              <!-- Link Code Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F7F7FA;border:1px solid #E2E0EC;border-radius:12px;margin-bottom:22px;">
                <tr>
                  <td align="center" style="padding:20px;">
                    <div style="font-size:10px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#7C7894;margin-bottom:6px;">
                      YOUR UNIQUE LINK CODE (VALID UNTIL ${esc(expiryFormatted)})
                    </div>
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:24px;font-weight:900;letter-spacing:3px;color:#261A66;padding:10px 18px;background:#FFFFFF;border:1px dashed #EF5F18;border-radius:8px;display:inline-block;">
                      ${esc(params.linkCode)}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Metadata Table -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:24px;font-size:13px;border-collapse:collapse;">
                <tr>
                  <td style="padding:8px 0;color:#7C7894;border-bottom:1px solid #EFEEF5;">Invited By</td>
                  <td align="right" style="padding:8px 0;font-weight:700;color:#261A66;border-bottom:1px solid #EFEEF5;">${esc(params.ownerName)} (${esc(params.ownerEmail)})</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#7C7894;border-bottom:1px solid #EFEEF5;">Assigned Project</td>
                  <td align="right" style="padding:8px 0;font-weight:700;color:#261A66;border-bottom:1px solid #EFEEF5;">${esc(params.projectTitle)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 0;color:#7C7894;border-bottom:1px solid #EFEEF5;">Role &amp; Discipline</td>
                  <td align="right" style="padding:8px 0;font-weight:700;color:#261A66;border-bottom:1px solid #EFEEF5;">${esc(params.title)} · ${esc(params.discipline)}</td>
                </tr>
              </table>

              <!-- CTA Button -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
                <tr>
                  <td align="center">
                    <a href="${esc(params.activationUrl)}" style="display:inline-block;padding:13px 28px;background:#EF5F18;color:#FFFFFF;text-decoration:none;font-weight:800;font-size:14px;border-radius:8px;">
                      Activate Representative Account →
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 14px;font-size:12px;line-height:1.5;color:#7C7894;text-align:center;">
                Or copy and open this activation URL in your browser:<br />
                <a href="${esc(params.activationUrl)}" style="color:#D84C0B;word-break:break-all;">${esc(params.activationUrl)}</a>
              </p>

              <div style="padding:12px 14px;background:#FFF4EE;border:1px solid #FDCAA9;border-radius:8px;font-size:12px;color:#B33C08;line-height:1.5;">
                <strong>Security Notice:</strong> All delegated permissions start turned OFF by default until <strong>${esc(params.ownerName)}</strong> enables specific modules after you activate your account.
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 32px;background:#F7F7FA;border-top:1px solid #EFEEF5;font-size:11px;color:#7C7894;text-align:center;">
              © 2026 Vantaged Platform Technologies · Verified Construction Oversight
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendRepInviteEmailViaResend(
  params: RepInviteEmailParams
): Promise<{ sent: boolean; provider: "resend" | "manual"; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { sent: false, provider: "manual" };
  }

  const fromAddress =
    process.env.VANTAGED_EMAIL_FROM || "Vantaged <onboarding@resend.dev>";
  const { subject, body: text } = buildRepInvitePlainText(params);
  const html = buildRepInviteHtml(params);

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [params.repEmail],
        reply_to: params.ownerEmail || undefined,
        subject,
        html,
        text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error("[vantagedEmail] Resend API error:", res.status, errText);
      return {
        sent: false,
        provider: "resend",
        error: `Email provider returned ${res.status}`,
      };
    }

    return { sent: true, provider: "resend" };
  } catch (err: any) {
    console.error("[vantagedEmail] Resend network error:", err);
    return {
      sent: false,
      provider: "resend",
      error: err?.message || "Email delivery failed",
    };
  }
}
