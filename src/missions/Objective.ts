import type { LevelConfig, ToyDefinition, ZoneDefinition } from "../levels/LevelConfig";

/** Immutable-type description of a mission objective in level data terms. */
export interface ObjectiveDefinition {
  id: string;
  toy: ToyDefinition;
  zone: ZoneDefinition;
  label: string;
}

export const buildObjectiveDefinitions = (level: LevelConfig): ObjectiveDefinition[] => {
  const zoneMap = new Map(level.zones.map((zone) => [zone.id, zone]));
  const result: ObjectiveDefinition[] = [];
  for (const toy of level.toys) {
    if (toy.required === false || !toy.targetZone) continue;
    const zone = zoneMap.get(toy.targetZone);
    if (!zone) continue;
    result.push({
      id: `deliver_${toy.id}`,
      toy,
      zone,
      label: `Доставить «${toy.label}» в ${zone.label.toLowerCase()}`,
    });
  }
  return result;
};
