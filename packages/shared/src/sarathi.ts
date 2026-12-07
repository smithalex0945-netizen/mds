/**
 * Stage 10 — Sarathi workflow + RTO export pack.
 *
 * What "Sarathi integration" means here — and what it does NOT mean:
 * - The app stores a student's Sarathi application number ONLY with their
 *   explicit consent (consent timestamp + consenting staff user are
 *   recorded), and links out to the public Sarathi portal so staff or the
 *   student can check status there in a browser.
 * - There is NO live Sarathi/Vahan API, NO scraping, NO auto-booking of
 *   test slots, and NO storage of Sarathi passwords/credentials. The links
 *   below are static deep links to parivahan.gov.in/sarathi; the app never
 *   fetches them. Any request body carrying credential-like fields is
 *   rejected by the API's strict create schema.
 *
 * Reminder date rules (grounded in the licence workflow, not in a live
 * feed): a learner licence holder becomes eligible for the driving test
 * 30 days after the LL is issued; an LL is valid for 180 days from issue;
 * the app warns 14 days before expiry. A retest reminder fires when a
 * RETEST_REQUIRED stage has no later TEST_BOOKED stage.
 */

/** Public Sarathi portal. Links are data, never fetched by the app. */
export const SARATHI_BASE_URL = "https://parivahan.gov.in/sarathi";

export const SARATHI_LINKS = {
  home: `${SARATHI_BASE_URL}/sarathiHomePublic.do`,
  applyLearnerLicence: `${SARATHI_BASE_URL}/sarathiHomePublic.do`,
  applyDrivingLicence: `${SARATHI_BASE_URL}/sarathiHomePublic.do`,
  applicationStatus: `${SARATHI_BASE_URL}/applStatus.do`,
  drivingLicenceServices: `${SARATHI_BASE_URL}/sarathiHomePublic.do`,
  slotBooking: `${SARATHI_BASE_URL}/sarathiHomePublic.do`,
} as const;

/** Deep links for one student. The application number is only included in the status link when recorded with consent. */
export function sarathiLinks(applicationNo: string | null): Record<string, string> {
  return {
    home: SARATHI_LINKS.home,
    applyLearnerLicence: SARATHI_LINKS.applyLearnerLicence,
    applyDrivingLicence: SARATHI_LINKS.applyDrivingLicence,
    applicationStatus: applicationNo
      ? `${SARATHI_LINKS.applicationStatus}?applno=${encodeURIComponent(applicationNo)}`
      : SARATHI_LINKS.applicationStatus,
    drivingLicenceServices: SARATHI_LINKS.drivingLicenceServices,
    // Slot booking is a link for a human to open, never an automated booking.
    slotBooking: SARATHI_LINKS.slotBooking,
  };
}

/** Days after LL issue before the driving test can be taken. */
export const LL_TEST_WAIT_DAYS = 30;
/** Learner licence validity, in days from issue. */
export const LL_VALIDITY_DAYS = 180;
/** Warn this many days before the LL expires. */
export const LL_EXPIRY_WARNING_DAYS = 14;

export type SarathiApplicationKind = "LL" | "DL";
export type SarathiApplicationStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";

export type SarathiDocumentType =
  | "PROOF_OF_AGE"
  | "PROOF_OF_ADDRESS"
  | "PHOTOGRAPH"
  | "FORM_2"
  | "FORM_5"
  | "MEDICAL_CERTIFICATE_FORM_1A"
  | "LL_COPY"
  | "FEE_RECEIPT"
  | "OTHER";

export type SarathiDocumentStatus = "PENDING" | "SUBMITTED" | "VERIFIED" | "REJECTED";

export type FeePurpose = "LL_FEE" | "DL_FEE" | "TEST_FEE" | "OTHER";

/** Human labels for the document checklist. */
export const SARATHI_DOCUMENT_LABELS: Record<SarathiDocumentType, string> = {
  PROOF_OF_AGE: "Proof of age",
  PROOF_OF_ADDRESS: "Proof of address",
  PHOTOGRAPH: "Photograph",
  FORM_2: "Form 2 — application for learner licence",
  FORM_5: "Form 5 — driving school completion certificate",
  MEDICAL_CERTIFICATE_FORM_1A: "Medical certificate — Form 1A",
  LL_COPY: "Learner licence copy",
  FEE_RECEIPT: "Fee payment receipt",
  OTHER: "Other document",
};

/**
 * Documents the RTO expects at each stage. Form 1A (medical certificate)
 * is conditional in practice (transport licences, applicants 40+), so it
 * is listed as optional for DL rather than a hard blocker.
 */
export const SARATHI_DOCUMENT_CHECKLIST: Record<
  SarathiApplicationKind,
  Array<{ type: SarathiDocumentType; required: boolean }>
> = {
  LL: [
    { type: "PROOF_OF_AGE", required: true },
    { type: "PROOF_OF_ADDRESS", required: true },
    { type: "PHOTOGRAPH", required: true },
    { type: "FORM_2", required: true },
    { type: "FEE_RECEIPT", required: true },
  ],
  DL: [
    { type: "LL_COPY", required: true },
    { type: "FORM_5", required: true },
    { type: "PHOTOGRAPH", required: true },
    { type: "FEE_RECEIPT", required: true },
    { type: "MEDICAL_CERTIFICATE_FORM_1A", required: false },
  ],
};

export const FEE_PURPOSE_LABELS: Record<FeePurpose, string> = {
  LL_FEE: "Learner licence fee",
  DL_FEE: "Driving licence fee",
  TEST_FEE: "Driving test fee",
  OTHER: "Other fee",
};

/** Adds whole days to an ISO date and returns an ISO date (YYYY-MM-DD). */
export function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(isoDate) + days * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Whole days from `fromIso` to `toIso` (negative when `toIso` is earlier). */
export function daysBetweenIso(fromIso: string, toIso: string): number {
  return Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / (24 * 60 * 60 * 1000));
}
