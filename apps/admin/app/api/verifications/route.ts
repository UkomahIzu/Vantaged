import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";
import { provisionContractorAccount } from "../../../lib/provisionContractor";

export const dynamic = "force-dynamic";

const SUBMISSIONS_KEY = "contractor-submissions";

export async function GET() {
  const submissions = await readPortalStore<any[]>(SUBMISSIONS_KEY, []);
  return NextResponse.json({
    success: true,
    count: submissions.length,
    data: submissions,
  });
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const {
      id,
      status,
      rejectionReason,
      rejectionNotes,
      documentVerification,
      directorCredentials,
    } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Submission ID is required" },
        { status: 400 }
      );
    }

    const submissions = await readPortalStore<any[]>(SUBMISSIONS_KEY, []);
    const index = submissions.findIndex((s) => s.id === id);

    if (index === -1) {
      return NextResponse.json(
        { success: false, error: "Submission not found" },
        { status: 404 }
      );
    }

    const current = submissions[index];
    const loginEmail =
      status === "VERIFIED"
        ? String(
            directorCredentials?.email ||
              current.directorEmail ||
              current.email ||
              ""
          )
            .trim()
            .toLowerCase()
        : undefined;
    const loginPassword =
      status === "VERIFIED"
        ? String(
            directorCredentials?.password ||
              `VTG-${Math.floor(1000 + Math.random() * 9000)}!`
          ).trim()
        : undefined;

    // Persist submission WITHOUT storing plaintext password in Postgres
    const updatedStored = {
      ...current,
      ...(status ? { status } : {}),
      ...(status === "VERIFIED"
        ? {
            verifiedAt: new Date().toISOString(),
            issuedDirectorEmail: loginEmail,
          }
        : {}),
      ...(rejectionReason !== undefined ? { rejectionReason } : {}),
      ...(rejectionNotes !== undefined ? { rejectionNotes } : {}),
      ...(documentVerification && current.documents
        ? {
            documents: current.documents.map((doc: any) =>
              doc.id === documentVerification.documentId
                ? { ...doc, verified: documentVerification.verified }
                : doc
            ),
          }
        : {}),
    };

    // Atomically provision the Director login in Supabase Auth + Postgres
    if (status === "VERIFIED" && loginEmail && loginPassword) {
      await provisionContractorAccount({
        companyName: current.companyName,
        rcNumber: current.rcNumber || "RC-VERIFIED",
        directorName: current.directorName,
        email: loginEmail,
        password: loginPassword,
        role: "Director",
        phone: current.directorPhone || current.phone,
        submissionId: current.id,
        issuedBy: "Vantaged Admin",
      });
    }

    submissions[index] = updatedStored;
    await writePortalStore(SUBMISSIONS_KEY, submissions);

    return NextResponse.json({
      success: true,
      message: `Submission ${id} updated to ${updatedStored.status}`,
      data: {
        ...updatedStored,
        // Returned once in-memory for Admin to copy/dispatch; never persisted to Postgres
        ...(loginPassword ? { issuedDirectorPassword: loginPassword } : {}),
      },
    });
  } catch (err: any) {
    console.error("[admin/api/verifications] PATCH error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Internal server error while updating submission",
      },
      { status: 500 }
    );
  }
}
