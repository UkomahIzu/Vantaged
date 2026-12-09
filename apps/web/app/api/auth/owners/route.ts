import { NextResponse } from "next/server";
import { readDbJson, writeDbJson } from "../../../../lib/localDb";

export const dynamic = "force-dynamic";

export interface StoredOwnerAccount {
  id: string;
  fullName: string;
  email: string;
  password: string;
  phone: string;
  countryCode: string;
  role: string;
  idMethod: "NIN" | "PASSPORT";
  idNumber: string;
  orgName?: string;
  rcNumber?: string;
  stateRegion?: string;
  currency?: "NGN" | "USD";
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  tierId?: string;
  extraSlots?: number;
  is2FAEnabled?: boolean;
  createdAt: string;
  updatedAt?: string;
}

const FILE = "owner-accounts.json";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const identifier = searchParams.get("identifier")?.trim().toLowerCase();
  const owners = readDbJson<StoredOwnerAccount[]>(FILE, []);

  if (identifier) {
    const cleanPhone = identifier.replace(/\s+/g, "");
    const found = owners.find(
      (o) =>
        o.email.trim().toLowerCase() === identifier ||
        o.phone.replace(/\s+/g, "") === cleanPhone
    );
    if (!found) {
      return NextResponse.json({ success: true, data: null });
    }
    const { password: _, ...safe } = found;
    return NextResponse.json({ success: true, data: safe });
  }

  return NextResponse.json({
    success: true,
    data: owners.map(({ password: _, ...safe }) => safe),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = body?.action as "signup" | "signin" | "google";
    const owners = readDbJson<StoredOwnerAccount[]>(FILE, []);

    if (action === "signup") {
      const normalizedEmail = String(body.email || "").trim().toLowerCase();
      if (!normalizedEmail || !body.password || !String(body.fullName || "").trim()) {
        return NextResponse.json(
          { success: false, error: "Please fill in your full name, email, and password." },
          { status: 400 }
        );
      }

      const duplicate = owners.find(
        (u) => u.email.trim().toLowerCase() === normalizedEmail
      );
      if (duplicate) {
        return NextResponse.json(
          {
            success: false,
            error: "An account with this email already exists. Please log in instead.",
          },
          { status: 409 }
        );
      }

      const created: StoredOwnerAccount = {
        id: `own-${Date.now()}`,
        fullName: String(body.fullName).trim(),
        email: normalizedEmail,
        password: String(body.password),
        phone: String(body.phone || "").trim(),
        countryCode: String(body.countryCode || "+234"),
        role: String(body.role || "Owner Admin"),
        idMethod: body.idMethod === "PASSPORT" ? "PASSPORT" : "NIN",
        idNumber: String(body.idNumber || "").trim(),
        orgName: body.orgName ? String(body.orgName).trim() : undefined,
        rcNumber: body.rcNumber ? String(body.rcNumber).trim() : undefined,
        createdAt: new Date().toISOString(),
      };

      writeDbJson(FILE, [created, ...owners]);
      const { password: _, ...safe } = created;
      return NextResponse.json({ success: true, data: safe });
    }

    if (action === "signin") {
      const normalizedEmail = String(body.email || "").trim().toLowerCase();
      const matched = owners.find(
        (u) => u.email.trim().toLowerCase() === normalizedEmail
      );
      if (!matched || matched.password !== String(body.password || "")) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid email or password. Please check your credentials and try again.",
          },
          { status: 401 }
        );
      }
      const { password: _, ...safe } = matched;
      return NextResponse.json({ success: true, data: safe });
    }

    if (action === "google") {
      const normalizedEmail = String(body.email || "").trim().toLowerCase();
      const matched = owners.find(
        (u) => u.email.trim().toLowerCase() === normalizedEmail
      );
      if (!matched) {
        return NextResponse.json(
          {
            success: false,
            error: `No registered Vantaged Owner account found for ${body.email || "this Google account"}. Please sign up first.`,
          },
          { status: 404 }
        );
      }
      const { password: _, ...safe } = matched;
      return NextResponse.json({ success: true, data: safe });
    }

    return NextResponse.json(
      { success: false, error: "Invalid auth action." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[api/auth/owners] error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const {
      id,
      email,
      fullName,
      newEmail,
      phone,
      countryCode,
      role,
      orgName,
      rcNumber,
      stateRegion,
      currency,
      bankName,
      accountNumber,
      accountName,
      tierId,
      extraSlots,
      addExtraSlots,
      is2FAEnabled,
      currentPassword,
      newPassword,
    } = body || {};

    if (!id && !email) {
      return NextResponse.json(
        { success: false, error: "Owner id or email is required." },
        { status: 400 }
      );
    }

    const owners = readDbJson<StoredOwnerAccount[]>(FILE, []);
    const normalizedEmail = email ? String(email).trim().toLowerCase() : "";
    const idx = owners.findIndex(
      (o) =>
        (id && o.id === id) ||
        (normalizedEmail && o.email.trim().toLowerCase() === normalizedEmail)
    );

    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Owner account not found." },
        { status: 404 }
      );
    }

    const current = owners[idx];

    if (newPassword !== undefined) {
      if (currentPassword !== undefined && current.password !== String(currentPassword)) {
        return NextResponse.json(
          { success: false, error: "Current password is incorrect." },
          { status: 401 }
        );
      }
      if (String(newPassword).length < 6) {
        return NextResponse.json(
          { success: false, error: "New password must be at least 6 characters." },
          { status: 400 }
        );
      }
    }

    const nextEmail = newEmail ? String(newEmail).trim().toLowerCase() : current.email;
    if (nextEmail !== current.email.trim().toLowerCase()) {
      const clash = owners.some(
        (o, i) => i !== idx && o.email.trim().toLowerCase() === nextEmail
      );
      if (clash) {
        return NextResponse.json(
          { success: false, error: "Another account already uses this email." },
          { status: 409 }
        );
      }
    }

    const nextExtraSlots =
      typeof extraSlots === "number"
        ? Math.max(0, extraSlots)
        : typeof addExtraSlots === "number"
        ? Math.max(0, (Number(current.extraSlots) || 0) + addExtraSlots)
        : current.extraSlots;

    const updated: StoredOwnerAccount = {
      ...current,
      ...(fullName !== undefined && String(fullName).trim()
        ? { fullName: String(fullName).trim() }
        : {}),
      email: nextEmail,
      ...(phone !== undefined ? { phone: String(phone).trim() } : {}),
      ...(countryCode !== undefined ? { countryCode: String(countryCode).trim() } : {}),
      ...(role !== undefined ? { role: String(role).trim() } : {}),
      ...(orgName !== undefined ? { orgName: String(orgName).trim() } : {}),
      ...(rcNumber !== undefined ? { rcNumber: String(rcNumber).trim() } : {}),
      ...(stateRegion !== undefined ? { stateRegion: String(stateRegion).trim() } : {}),
      ...(currency === "NGN" || currency === "USD" ? { currency } : {}),
      ...(bankName !== undefined ? { bankName: String(bankName).trim() } : {}),
      ...(accountNumber !== undefined ? { accountNumber: String(accountNumber).trim() } : {}),
      ...(accountName !== undefined ? { accountName: String(accountName).trim() } : {}),
      ...(tierId !== undefined ? { tierId: String(tierId) } : {}),
      ...(nextExtraSlots !== undefined ? { extraSlots: nextExtraSlots } : {}),
      ...(typeof is2FAEnabled === "boolean" ? { is2FAEnabled } : {}),
      ...(newPassword !== undefined ? { password: String(newPassword) } : {}),
      updatedAt: new Date().toISOString(),
    };

    owners[idx] = updated;
    writeDbJson(FILE, owners);
    const { password: _, ...safe } = updated;
    return NextResponse.json({ success: true, data: safe });
  } catch (err) {
    console.error("[api/auth/owners] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
