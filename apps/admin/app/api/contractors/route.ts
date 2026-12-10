import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";
import type { ContractorRecord } from "../../../data/contractorsData";

export const dynamic = "force-dynamic";

function formatActiveSlotsLabel(
  plan: ContractorRecord["plan"],
  slotsUsed: number,
  slotsMax: number
): string {
  if (slotsMax === 999) {
    return `${slotsUsed} / Unlimited`;
  }
  if (plan === "Starter Builder") {
    return slotsUsed === 0
      ? "0 / 1 (Free Slot Available)"
      : `${slotsUsed} / 1 (Active Free Slot)`;
  }
  return `${slotsUsed} / ${slotsMax}`;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const projectsFor = searchParams.get("projectsFor");

    const [dynamicProjects, overrides, submissions] = await Promise.all([
      readPortalStore<any[]>("projects", []),
      readPortalStore<Record<string, Partial<ContractorRecord>>>(
        "contractor-overrides",
        {}
      ),
      readPortalStore<any[]>("contractor-submissions", []),
    ]);

    if (projectsFor) {
      const filtered = dynamicProjects.filter(
        (p) => p.contractorId === projectsFor || p.companyId === projectsFor
      );
      return NextResponse.json({
        success: true,
        count: filtered.length,
        data: filtered,
      });
    }

    let contractors: ContractorRecord[] = [];

    submissions.forEach((sub) => {
      if (sub.status === "VERIFIED") {
        const existing = contractors.find(
          (c) =>
            c.id === sub.id ||
            (sub.rcNumber &&
              sub.rcNumber !== "TRADE-INDIVIDUAL" &&
              c.rcNumber.toLowerCase() === String(sub.rcNumber).toLowerCase())
        );

        if (!existing) {
          const isTrade =
            sub.selectedPlan === "trade" || sub.rcNumber === "TRADE-INDIVIDUAL";

          const planName: ContractorRecord["plan"] = isTrade
            ? "Independent Trade"
            : sub.selectedPlan === "consortium" ||
              sub.selectedPlan === "Prime Consortium"
            ? "Prime Consortium"
            : sub.selectedPlan === "starter" ||
              sub.selectedPlan === "Starter Builder"
            ? "Starter Builder"
            : "Verified Builder";

          const slotsMax =
            planName === "Prime Consortium"
              ? 999
              : planName === "Starter Builder" || planName === "Independent Trade"
              ? 1
              : 3;

          const createdProjectsCount = dynamicProjects.filter(
            (p) =>
              p.contractorId === sub.id ||
              p.companyId === sub.id ||
              (p.companyName &&
                sub.companyName &&
                String(p.companyName).toLowerCase() ===
                  String(sub.companyName).toLowerCase())
          ).length;

          const badges = isTrade
            ? ["ID Verified", "Trade Tier"]
            : ["COREN Verified", "CAC Certified"];

          contractors.push({
            id: sub.id,
            name: sub.companyName || "Accredited Contractor",
            rcNumber: sub.rcNumber || `RC-${Date.now().toString().slice(-7)}`,
            tin: sub.tin || "Pending",
            director: sub.directorName || "Managing Director",
            directorRole: sub.directorRole || "Managing Director",
            directorEmail:
              sub.directorEmail || sub.email || "director@contractor.ng",
            directorPhone: sub.directorPhone || sub.phone || "+234 800 000 0000",
            state: sub.state || "Lagos",
            officeAddress: sub.officeAddress || "Corporate Office",
            category: sub.category || "General Building & Construction",
            plan: planName,
            status: "VERIFIED",
            badges,
            activeSlots: formatActiveSlotsLabel(
              planName,
              createdProjectsCount,
              slotsMax
            ),
            slotsUsed: createdProjectsCount,
            slotsMax,
            freeSlotUsed: createdProjectsCount > 0,
            bankName: sub.bankName || "Zenith Bank",
            accountNumber: sub.accountNumber || "0000000000",
            accountName: sub.accountName || sub.companyName || "Corporate Account",
            joinedDate: new Date(sub.submittedAt || Date.now()).toLocaleDateString(
              "en-GB",
              {
                day: "2-digit",
                month: "short",
                year: "numeric",
              }
            ),
          });
        }
      }
    });

    contractors = contractors.map((c) =>
      overrides[c.id] ? { ...c, ...overrides[c.id] } : c
    );

    return NextResponse.json({
      success: true,
      count: contractors.length,
      data: contractors,
    });
  } catch (error) {
    console.error("[admin/api/contractors] GET error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load contractors", data: [] },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, status, plan, slotsUsed, slotsMax } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Contractor ID required" },
        { status: 400 }
      );
    }

    const overrides = await readPortalStore<
      Record<string, Partial<ContractorRecord>>
    >("contractor-overrides", {});
    const currentOverride = overrides[id] || {};

    const updatedOverride = {
      ...currentOverride,
      ...(status !== undefined ? { status } : {}),
      ...(plan !== undefined ? { plan } : {}),
      ...(slotsUsed !== undefined ? { slotsUsed } : {}),
      ...(slotsMax !== undefined ? { slotsMax } : {}),
      ...(slotsUsed !== undefined || slotsMax !== undefined
        ? {
            activeSlots:
              (slotsMax ?? currentOverride.slotsMax ?? 3) === 999
                ? `${slotsUsed ?? currentOverride.slotsUsed ?? 0} / Unlimited`
                : `${slotsUsed ?? currentOverride.slotsUsed ?? 0} / ${
                    slotsMax ?? currentOverride.slotsMax ?? 3
                  }`,
          }
        : {}),
    };

    overrides[id] = updatedOverride;
    await writePortalStore("contractor-overrides", overrides);

    return NextResponse.json({ success: true, id, override: updatedOverride });
  } catch (error) {
    console.error("[admin/api/contractors] PATCH error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Update failed",
      },
      { status: 500 }
    );
  }
}
