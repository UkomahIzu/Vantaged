import { NextResponse } from "next/server";
import { readDbJson, writeDbJson } from "../../../lib/localDb";

export const dynamic = "force-dynamic";

const FILE = "conversations.json";

function mergeMessages(existing: any[] = [], incoming: any[] = []): any[] {
  if (!incoming || incoming.length === 0) return existing;
  const seen = new Set(existing.map((m) => m?.id).filter(Boolean));
  const merged = [...existing];
  for (const m of incoming) {
    if (!m?.id || !seen.has(m.id)) {
      merged.push(m);
      if (m?.id) seen.add(m.id);
    }
  }
  return merged;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const ownerId = searchParams.get("ownerId");
  const companyId = searchParams.get("companyId");
  let threads = await readDbJson<any[]>(FILE, []);

  if (ownerId) {
    threads = threads.filter((t) => !t.ownerId || t.ownerId === ownerId);
  }
  if (companyId) {
    threads = threads.filter((t) => !t.companyId || t.companyId === companyId);
  }

  return NextResponse.json({ success: true, data: threads });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const threads = await readDbJson<any[]>(FILE, []);

    if (body.action === "append_message") {
      const {
        conversationId,
        projectId,
        projectTitle,
        ownerId,
        ownerName,
        companyId,
        contractorName,
        contractorCompany,
        messageId,
        sender,
        senderName,
        text,
        timestamp,
      } = body;

      let idx = threads.findIndex(
        (t) =>
          t.id === conversationId ||
          (projectId && t.projectId === projectId)
      );

      const newMsg = {
        id: messageId || `msg-${Date.now()}`,
        sender,
        senderName,
        text: String(text || "").trim(),
        timestamp:
          timestamp ||
          new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        status: "delivered",
      };

      if (idx === -1) {
        // Auto-create the conversation atomically so append_message never 404s or races
        const created = {
          id: conversationId || `conv-${projectId || Date.now()}`,
          projectId: projectId || "",
          projectTitle: projectTitle || "Building Project",
          ownerId: ownerId || undefined,
          companyId: companyId || undefined,
          ownerName: ownerName || "Client",
          ownerPhone: "Verified Owner",
          contractorName: contractorName || "Project Director",
          contractorRole: "Project Director",
          contractorCompany: contractorCompany || "Construction Firm",
          contractorPhone: "Verified Builder",
          avatar:
            "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face",
          isOnline: true,
          lastMessage: newMsg.text,
          lastMessageTime: newMsg.timestamp,
          ownerUnreadCount: sender === "contractor" ? 1 : 0,
          contractorUnreadCount: sender === "owner" ? 1 : 0,
          messages: [newMsg],
        };
        threads.unshift(created);
        await writeDbJson(FILE, threads);
        return NextResponse.json({ success: true, data: created });
      }

      const t = threads[idx];
      const existingMsgs = Array.isArray(t.messages) ? t.messages : [];
      const alreadyHas = existingMsgs.some((m: any) => m.id === newMsg.id);
      const nextMessages = alreadyHas ? existingMsgs : [...existingMsgs, newMsg];

      threads[idx] = {
        ...t,
        projectTitle: t.projectTitle || projectTitle || "Building Project",
        ownerId: t.ownerId || ownerId,
        companyId: t.companyId || companyId,
        ownerName: t.ownerName && t.ownerName !== "Client" ? t.ownerName : ownerName || t.ownerName || "Client",
        contractorCompany:
          t.contractorCompany && t.contractorCompany !== "Construction Firm"
            ? t.contractorCompany
            : contractorCompany || t.contractorCompany || "Construction Firm",
        lastMessage: newMsg.text,
        lastMessageTime: newMsg.timestamp,
        ownerUnreadCount: sender === "contractor" ? (t.ownerUnreadCount || 0) + 1 : 0,
        contractorUnreadCount: sender === "owner" ? (t.contractorUnreadCount || 0) + 1 : 0,
        messages: nextMessages,
      };
      await writeDbJson(FILE, threads);
      return NextResponse.json({ success: true, data: threads[idx] });
    }

    // Ensure or upsert conversation thread — NEVER wipe existing messages with an empty array!
    const idx = threads.findIndex(
      (t) => t.id === body.id || (body.projectId && t.projectId === body.projectId)
    );
    if (idx >= 0) {
      const existing = threads[idx];
      const mergedMsgs = mergeMessages(existing.messages || [], body.messages || []);
      const lastMsg = mergedMsgs[mergedMsgs.length - 1];
      threads[idx] = {
        ...existing,
        ...body,
        messages: mergedMsgs,
        lastMessage: lastMsg?.text || existing.lastMessage || body.lastMessage,
        lastMessageTime: lastMsg?.timestamp || existing.lastMessageTime || body.lastMessageTime,
        ownerUnreadCount: existing.ownerUnreadCount ?? body.ownerUnreadCount ?? 0,
        contractorUnreadCount: existing.contractorUnreadCount ?? body.contractorUnreadCount ?? 0,
      };
      await writeDbJson(FILE, threads);
      return NextResponse.json({ success: true, data: threads[idx] });
    }

    threads.unshift(body);
    await writeDbJson(FILE, threads);
    return NextResponse.json({ success: true, data: body });
  } catch (err) {
    console.error("[api/conversations] POST error:", err);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { conversationId, viewer } = await request.json();
    const threads = await readDbJson<any[]>(FILE, []);
    const idx = threads.findIndex((t) => t.id === conversationId);
    if (idx === -1) {
      return NextResponse.json({ success: false, error: "Conversation not found." }, { status: 404 });
    }
    const current = threads[idx];
    const alreadyZero =
      viewer === "owner"
        ? (current.ownerUnreadCount || 0) === 0
        : (current.contractorUnreadCount || 0) === 0;
    if (alreadyZero) {
      return NextResponse.json({ success: true, data: current });
    }
    threads[idx] =
      viewer === "owner"
        ? { ...current, ownerUnreadCount: 0 }
        : { ...current, contractorUnreadCount: 0 };
    await writeDbJson(FILE, threads);
    return NextResponse.json({ success: true, data: threads[idx] });
  } catch (err) {
    console.error("[api/conversations] PATCH error:", err);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
