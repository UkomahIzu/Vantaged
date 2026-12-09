/**
 * Vantaged Escrow Take-Rate & Split Transfer Fee Engine
 * Implements Section 2.2 – 2.4 of docs/vantaged_billing_and_monetization_plan.md
 *
 * Tier I  — Standard Build (< ₦100M):       1.50% platform fee  (98.50% to Contractor)
 * Tier II — Mid-Scale / Luxury (₦100M–₦500M): 1.00% platform fee (99.00% to Contractor)
 * Tier III — Major Commercial (> ₦500M):    0.75% platform fee  (99.25% to Contractor)
 */

export interface EscrowFeeBreakdown {
  feeTier: "Tier I: Standard Build" | "Tier II: Mid-Scale / Luxury" | "Tier III: Major Commercial";
  platformFeePercent: number;
  grossAmountNaira: number;
  platformFeeNaira: number;
  netPayoutNaira: number;
  ownerDepositTotalNaira: number;
}

export function getEscrowFeeTier(contractValueNaira: number): {
  feeTier: EscrowFeeBreakdown["feeTier"];
  platformFeePercent: number;
} {
  const cv = Number(contractValueNaira) || 0;
  if (cv > 500_000_000) {
    return {
      feeTier: "Tier III: Major Commercial",
      platformFeePercent: 0.75,
    };
  }
  if (cv >= 100_000_000) {
    return {
      feeTier: "Tier II: Mid-Scale / Luxury",
      platformFeePercent: 1.0,
    };
  }
  return {
    feeTier: "Tier I: Standard Build",
    platformFeePercent: 1.5,
  };
}

export function calculateEscrowSplit(
  grossAmountNaira: number,
  contractValueNaira?: number
): EscrowFeeBreakdown {
  const gross = Math.max(0, Math.round(Number(grossAmountNaira) || 0));
  // If contract value is omitted, fall back to gross amount (which defaults to Tier I 1.50% for standard tranches)
  const effectiveContract = Number(contractValueNaira) > 0 ? Number(contractValueNaira) : gross;
  const { feeTier, platformFeePercent } = getEscrowFeeTier(effectiveContract);

  const platformFeeNaira = Math.round(gross * (platformFeePercent / 100));
  const netPayoutNaira = Math.max(0, gross - platformFeeNaira);

  return {
    feeTier,
    platformFeePercent,
    grossAmountNaira: gross,
    platformFeeNaira,
    netPayoutNaira,
    ownerDepositTotalNaira: gross + platformFeeNaira,
  };
}
