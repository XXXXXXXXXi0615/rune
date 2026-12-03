import {
  projectAnniversaries,
  type AnniversaryProjection,
  type AnniversaryProjectionInput,
} from './anniversaryProjection';

/** Single shared derivation entry for future Calendar and Home consumers. */
export function selectAnniversaryProjection(input: AnniversaryProjectionInput): readonly AnniversaryProjection[] {
  return projectAnniversaries(input);
}

export function selectAnniversariesToday(projections: readonly AnniversaryProjection[]): readonly AnniversaryProjection[] {
  return projections.filter((projection) => projection.daysUntilNext === 0);
}

export function selectNextAnniversary(projections: readonly AnniversaryProjection[]): AnniversaryProjection | null {
  return projections
    .filter((projection) => projection.daysUntilNext != null)
    .reduce<AnniversaryProjection | null>((nearest, projection) => {
      if (!nearest || projection.daysUntilNext! < nearest.daysUntilNext!) return projection;
      return nearest;
    }, null);
}
