/** Reporting, blocking and contact details for content members write (App Store guideline 1.2). */

export const CONTACT_EMAIL = "contact@soosu.org";
export const PRIVACY_URL = "https://soosu.org/privacy";
export const TERMS_URL = "https://soosu.org/terms";

export const RIDE_NOTE_MAX = 280;
export const REPORT_DETAILS_MAX = 500;

/** Values match the check on content_reports.reason. */
export const REPORT_REASONS = [
  { value: "offensive", label: "Offensive or hateful words" },
  { value: "harassment", label: "Harassment or threats" },
  { value: "unsafe", label: "I don't feel safe with this ride" },
  { value: "spam", label: "Spam or not a real ride" },
  { value: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export function reasonLabel(value: string): string {
  return REPORT_REASONS.find((r) => r.value === value)?.label ?? value;
}

/** Plain words for the errors raised in 20261230040000_report_and_block.sql. */
export function safetyMessage(error: { message?: string } | null | undefined): string {
  const message = error?.message ?? "";
  if (message.includes("blocked_words")) return "That has a word we don't allow. Please change it and try again.";
  if (message.includes("account_suspended")) return "Your account is suspended, so you can't post or join rides.";
  if (message.includes("ride_unavailable")) return "This ride isn't available anymore. Please pick another ride.";
  return message || "Please try again.";
}
