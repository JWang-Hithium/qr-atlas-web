export type PlantPoint = {
  id: string
  x: number
  y: number
  heading: number
  type: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPlantPoint(value: unknown): value is PlantPoint {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y) &&
    typeof value.heading === 'number' &&
    Number.isFinite(value.heading) &&
    typeof value.type === 'number' &&
    Number.isFinite(value.type)
  )
}

export function parsePointData(value: unknown): PlantPoint[] {
  if (
    !isRecord(value) ||
    value.coordinateSystem !== 'plant-local' ||
    value.units !== 'meters' ||
    !Array.isArray(value.points) ||
    !value.points.every(isPlantPoint) ||
    value.points.length === 0
  ) {
    throw new Error('The point data file has an unexpected format or no points.')
  }

  return value.points
}
