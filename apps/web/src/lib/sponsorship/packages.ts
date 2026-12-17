export type SponsorshipPackage = {
  readonly days: number;
  readonly priceUsd: number;
};

export const SPONSORSHIP_PACKAGES: readonly SponsorshipPackage[] = [
  { days: 14, priceUsd: 3_499 },
  { days: 30, priceUsd: 4_999 },
  { days: 45, priceUsd: 7_999 },
];
