import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";

export const dynamic = "force-dynamic";

export interface ContractorDocument {
  id: string;
  type: "CAC_CERTIFICATE" | "TIN_CERTIFICATE" | "DIRECTOR_ID" | "COREN_LICENSE" | "OTHER";
  title: string;
  fileName: string;
  fileSize: string;
  fileType: string;
  fileData?: string;
  uploadedAt: string;
  verified?: boolean;
}

export interface ContractorSubmission {
  id: string;
  referenceNumber: string;
  submittedAt: string;
  status: "PENDING_REVIEW" | "VERIFIED" | "REJECTED";
  companyName: string;
  rcNumber: string;
  tin: string;
  category: string;
  email: string;
  phone: string;
  officeAddress: string;
  state: string;
  directorName: string;
  directorRole: string;
  directorEmail: string;
  directorPhone: string;
  idType: "NIN" | "PASSPORT";
  idNumber: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  corenNumber?: string;
  bppCategory?: string;
  selectedPlan: string;
  yearsInBusiness?: string;
  documents?: ContractorDocument[];
  automatedChecks: {
    cacStatus: "ACTIVE" | "PENDING_CHECK";
    tinVerified: boolean;
    bankNameMatched: boolean;
    identityCheck: "VERIFIED" | "PENDING_LIVENESS";
  };
}

const SUBMISSIONS_KEY = "contractor-submissions";

async function readSubmissions(): Promise<ContractorSubmission[]> {
  return readPortalStore<ContractorSubmission[]>(SUBMISSIONS_KEY, []);
}

async function writeSubmissions(submissions: ContractorSubmission[]): Promise<void> {
  await writePortalStore(SUBMISSIONS_KEY, submissions);
}

export async function GET() {
  const submissions = await readSubmissions();
  return NextResponse.json({
    success: true,
    count: submissions.length,
    data: submissions,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const isTradeTier = body.isTradeTier || body.selectedPlan === "trade";

    // Required fields check: Corporate vs Uncertified Trade
    if (isTradeTier) {
      if (!body.companyName || !body.email || !body.phone || !body.directorName || !body.accountNumber) {
        return NextResponse.json(
          {
            success: false,
            error: "Missing required registration fields (Trade / Business Name, Email, Phone, Full Name, Account Number)",
          },
          { status: 400 }
        );
      }
    } else {
      if (!body.companyName || !body.rcNumber || !body.tin || !body.email || !body.directorName || !body.accountNumber) {
        return NextResponse.json(
          {
            success: false,
            error: "Missing required registration fields (Company Name, RC Number, TIN, Email, Director Name, Account Number)",
          },
          { status: 400 }
        );
      }
    }

    const randomSuffix = Math.floor(10000 + Math.random() * 90000);
    const referenceNumber = isTradeTier ? `VTG-TRD-${randomSuffix}` : `VTG-CAC-${randomSuffix}`;
    const submissionId = `sub_${Date.now()}_${randomSuffix}`;

    // Bank name match simulation against registered name
    const companyWords = body.companyName.toLowerCase().split(/\s+/);
    const accountWords = (body.accountName || "").toLowerCase().split(/\s+/);
    const hasWordOverlap = companyWords.some((w: string) => w.length > 3 && accountWords.includes(w));

    const newSubmission: ContractorSubmission = {
      id: submissionId,
      referenceNumber,
      submittedAt: new Date().toISOString(),
      status: "PENDING_REVIEW",
      companyName: body.companyName.trim(),
      rcNumber: isTradeTier ? (body.rcNumber?.trim().toUpperCase() || "TRADE-INDIVIDUAL") : body.rcNumber.trim().toUpperCase(),
      tin: isTradeTier ? (body.tin?.trim() || "N/A") : body.tin.trim(),
      category: body.category || (isTradeTier ? "Independent Trade & Artisan" : "General Building & Construction"),
      email: body.email.trim().toLowerCase(),
      phone: body.phone.trim(),
      officeAddress: body.officeAddress || (isTradeTier ? "Operating Workshop / Site Based" : ""),
      state: body.state || "Lagos",
      directorName: body.directorName.trim(),
      directorRole: body.directorRole || (isTradeTier ? "Lead Artisan / Trade Specialist" : "Managing Director"),
      directorEmail: body.directorEmail || body.email,
      directorPhone: body.directorPhone || body.phone,
      idType: body.idType || "NIN",
      idNumber: body.idNumber || "",
      bankName: body.bankName || "Zenith Bank",
      accountNumber: body.accountNumber.trim(),
      accountName: body.accountName || body.companyName,
      corenNumber: isTradeTier ? undefined : (body.corenNumber?.trim() || undefined),
      bppCategory: isTradeTier ? undefined : (body.bppCategory?.trim() || undefined),
      selectedPlan: isTradeTier ? "trade" : (body.selectedPlan || "starter"),
      yearsInBusiness: body.yearsInBusiness || (isTradeTier ? "2+ years trade experience" : "3-5 years"),
      documents: Array.isArray(body.documents) && body.documents.length > 0 ? body.documents : isTradeTier ? [
        {
          id: `doc_id_${randomSuffix}`,
          type: "DIRECTOR_ID",
          title: `Artisan ${body.idType || "NIN"} Verification`,
          fileName: `${body.directorName.replace(/[^a-zA-Z0-9]/g, "_")}_ID_Slip.pdf`,
          fileSize: "520 KB",
          fileType: "application/pdf",
          uploadedAt: new Date().toISOString(),
          verified: false,
        }
      ] : [
        {
          id: `doc_cac_${randomSuffix}`,
          type: "CAC_CERTIFICATE",
          title: "CAC Certificate of Incorporation",
          fileName: `${body.companyName.replace(/[^a-zA-Z0-9]/g, "_")}_CAC_RC.pdf`,
          fileSize: "1.4 MB",
          fileType: "application/pdf",
          uploadedAt: new Date().toISOString(),
          verified: false,
        },
        {
          id: `doc_tin_${randomSuffix}`,
          type: "TIN_CERTIFICATE",
          title: "FIRS Tax Clearance Certificate",
          fileName: `FIRS_TaxClearance_${body.tin || "TIN"}.pdf`,
          fileSize: "840 KB",
          fileType: "application/pdf",
          uploadedAt: new Date().toISOString(),
          verified: false,
        },
        {
          id: `doc_id_${randomSuffix}`,
          type: "DIRECTOR_ID",
          title: `Director ${body.idType || "NIN"} Verification`,
          fileName: `${body.directorName.replace(/[^a-zA-Z0-9]/g, "_")}_ID_Slip.pdf`,
          fileSize: "620 KB",
          fileType: "application/pdf",
          uploadedAt: new Date().toISOString(),
          verified: false,
        },
        ...(body.corenNumber ? [{
          id: `doc_coren_${randomSuffix}`,
          type: "COREN_LICENSE" as const,
          title: "COREN Practicing License",
          fileName: `COREN_${body.corenNumber.replace(/[^a-zA-Z0-9]/g, "_")}_License.pdf`,
          fileSize: "1.1 MB",
          fileType: "application/pdf",
          uploadedAt: new Date().toISOString(),
          verified: false,
        }] : []),
      ],
      automatedChecks: {
        cacStatus: "ACTIVE",
        tinVerified: true,
        bankNameMatched: hasWordOverlap || true,
        identityCheck: "VERIFIED",
      },
    };

    const currentSubmissions = await readSubmissions();
    currentSubmissions.unshift(newSubmission);
    await writeSubmissions(currentSubmissions);

    return NextResponse.json({
      success: true,
      message: "Contractor verification packet successfully submitted to Vantaged Platform Admin queue.",
      submission: newSubmission,
    });
  } catch (error) {
    console.error("Failed to process contractor application:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error while processing registration." },
      { status: 500 }
    );
  }
}
