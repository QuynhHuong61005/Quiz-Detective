import type { DetectiveCaseData } from '../../../shared/types';

export function hydrateCaseRow(caseRow: any): DetectiveCaseData {
  const meta = (caseRow.metadata as any) || {};
  return {
    id: caseRow.id,
    slug: caseRow.slug,
    title: caseRow.title,
    theme: caseRow.theme,
    summary: caseRow.summary,
    introStory: caseRow.introStory,
    resolutionTemplate: caseRow.resolutionTemplate,
    accentColor: caseRow.accentColor,
    attributes: (caseRow.attributes as any) || [],
    suspects: (caseRow.suspects as any) || [],
    victimName: meta.victimName,
    victimRole: meta.victimRole,
    crimeTime: meta.crimeTime,
    crimeLocation: meta.crimeLocation,
    introScript: meta.introScript,
    mapWidth: meta.mapWidth || 1200,
    mapHeight: meta.mapHeight || 800,
    rooms: meta.rooms || [],
    hotspots: meta.hotspots || [],
    keySpots: meta.keySpots || [],
    accusationDesk: meta.accusationDesk,
    spawnPoint: meta.spawnPoint || { x: 600, y: 540 },
  };
}
