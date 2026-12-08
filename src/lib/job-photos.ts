export const jobPhotoKinds = ["START_METER", "END_METER", "END_SITE"] as const;

export type JobPhotoKind = (typeof jobPhotoKinds)[number];

export function isJobPhotoKind(value: string | null | undefined): value is JobPhotoKind {
  return value === "START_METER" || value === "END_METER" || value === "END_SITE";
}

export const jobPhotoLabel: Record<JobPhotoKind, string> = {
  START_METER: "Existing meter",
  END_METER: "New meter",
  END_SITE: "Job site",
};
