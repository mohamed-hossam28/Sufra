export const genders = ["woman", "man"] as const;
export type Gender = (typeof genders)[number] | "another";

export const profileStatuses = ["student", "worker", "other"] as const;
export type ProfileStatus = (typeof profileStatuses)[number];

export interface AccountProfile {
  publicCode: string;
  accountStatus: "active" | "stopped";
  profileComplete: boolean;
  gender: Gender | null;
  profileStatus: ProfileStatus | null;
}

export type AccountSnapshot =
  | { state: "unverified" }
  | { state: "profile_incomplete" | "ready" | "stopped"; account: AccountProfile };

export type ParticipationReason =
  | "email_unverified"
  | "account_stopped"
  | "profile_incomplete"
  | null;

export interface ParticipationEligibility {
  allowed: boolean;
  reason: ParticipationReason;
}

export interface ProfileInput {
  adultConfirmed: true;
  gender: Gender;
  profileStatus: ProfileStatus;
}
