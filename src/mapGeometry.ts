import type { PlantPoint } from './pointData'

export type Position = {
  x: number
  y: number
}

export type PointTransform = Position & {
  scale: number
}

export type MapGeometry = {
  positions: Position[]
  squareSize: number
  gridSquares: { x: number; y: number; size: number }[]
}

export const viewWidth = 1000
export const viewHeight = 620
export const minScale = 1
export const maxScale = 320

export function getSvgPosition(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): Position | null {
  const matrix = svg.getScreenCTM()
  if (!matrix) {
    return null
  }

  const screenPosition = svg.createSVGPoint()
  screenPosition.x = clientX
  screenPosition.y = clientY
  const position = screenPosition.matrixTransform(matrix.inverse())

  return { x: position.x, y: position.y }
}

export function getDistance(first: Position, second: Position) {
  return Math.hypot(first.x - second.x, first.y - second.y)
}

export function getMidpoint(first: Position, second: Position): Position {
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
  }
}

export function findNearestPointIndex(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
  positions: Position[],
  transform: PointTransform,
  maxDistance: number,
) {
  const mapPosition = getSvgPosition(svg, clientX, clientY)
  const matrix = svg.getScreenCTM()
  if (!mapPosition || !matrix) {
    return null
  }

  const pointPosition = {
    x: (mapPosition.x - transform.x) / transform.scale,
    y: (mapPosition.y - transform.y) / transform.scale,
  }
  const scaleX = Math.abs(matrix.a * transform.scale)
  const scaleY = Math.abs(matrix.d * transform.scale)
  let nearestIndex: number | null = null
  let nearestDistance = maxDistance

  positions.forEach((position, index) => {
    const distance = Math.hypot(
      (position.x - pointPosition.x) * scaleX,
      (position.y - pointPosition.y) * scaleY,
    )

    if (distance <= nearestDistance) {
      nearestDistance = distance
      nearestIndex = index
    }
  })

  return nearestIndex
}

export function getTooltipPosition(
  svg: SVGSVGElement,
  pointPosition: Position,
  transform: PointTransform,
) {
  const matrix = svg.getScreenCTM()
  if (!matrix) {
    return null
  }

  const anchor = svg.createSVGPoint()
  anchor.x = pointPosition.x * transform.scale + transform.x
  anchor.y = pointPosition.y * transform.scale + transform.y
  const screenPosition = anchor.matrixTransform(matrix)
  const bounds = svg.getBoundingClientRect()
  const width = Math.min(220, Math.max(0, bounds.width - 16))
  const height = 82
  const pointX = screenPosition.x - bounds.left
  const pointY = screenPosition.y - bounds.top
  let left = pointX + 12
  let top = pointY - height - 12

  if (left + width > bounds.width - 8) {
    left = pointX - width - 12
  }
  if (top < 8) {
    top = pointY + 12
  }

  return {
    left: Math.max(8, Math.min(left, bounds.width - width - 8)),
    top: Math.max(8, Math.min(top, bounds.height - height - 8)),
  }
}

export function createMapGeometry(points: PlantPoint[]): MapGeometry {
  if (points.length === 0) {
    return { positions: [], squareSize: 0, gridSquares: [] }
  }

  const padding = 48
  const gridSpacingMeters = 10
  const squareSideMeters = 0.036
  const minX =
    Math.floor(
      Math.min(...points.map((point) => point.x)) / gridSpacingMeters,
    ) * gridSpacingMeters
  const maxX = Math.max(
    Math.ceil(
      Math.max(...points.map((point) => point.x)) / gridSpacingMeters,
    ) * gridSpacingMeters,
    minX + gridSpacingMeters,
  )
  const minY =
    Math.floor(
      Math.min(...points.map((point) => point.y)) / gridSpacingMeters,
    ) * gridSpacingMeters
  const maxY = Math.max(
    Math.ceil(
      Math.max(...points.map((point) => point.y)) / gridSpacingMeters,
    ) * gridSpacingMeters,
    minY + gridSpacingMeters,
  )
  const rangeX = maxX - minX
  const rangeY = maxY - minY
  const scale = Math.min(
    (viewWidth - padding * 2) / rangeX,
    (viewHeight - padding * 2) / rangeY,
  )
  const mapWidth = rangeX * scale
  const mapHeight = rangeY * scale
  const mapLeft = (viewWidth - mapWidth) / 2
  const mapTop = (viewHeight - mapHeight) / 2
  const gridSquareSize = gridSpacingMeters * scale
  const gridSquares = []

  for (let x = minX; x < maxX; x += gridSpacingMeters) {
    for (let y = minY; y < maxY; y += gridSpacingMeters) {
      gridSquares.push({
        x: mapLeft + (x - minX) * scale,
        y: mapTop + mapHeight - (y - minY + gridSpacingMeters) * scale,
        size: gridSquareSize,
      })
    }
  }

  return {
    positions: points.map((point) => ({
      x: mapLeft + (point.x - minX) * scale,
      y: mapTop + mapHeight - (point.y - minY) * scale,
    })),
    squareSize: squareSideMeters * scale,
    gridSquares,
  }
}
