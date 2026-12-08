import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import './App.css'

type PlantPoint = {
  id: string
  x: number
  y: number
  heading: number
  type: number
}

type Position = {
  x: number
  y: number
}

type PointTransform = Position & {
  scale: number
}

type MapGeometry = {
  positions: Position[]
  squareSize: number
}

type Gesture =
  | { kind: 'pan'; lastPosition: Position }
  | {
      kind: 'pinch'
      startDistance: number
      startTransform: PointTransform
      pointAtMidpoint: Position
    }

const viewWidth = 1000
const viewHeight = 620
const minScale = 1
const maxScale = 32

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

function parsePointData(value: unknown): PlantPoint[] {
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

function getSvgPosition(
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

function getDistance(first: Position, second: Position) {
  return Math.hypot(first.x - second.x, first.y - second.y)
}

function getMidpoint(first: Position, second: Position): Position {
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
  }
}

function createMapGeometry(points: PlantPoint[]): MapGeometry {
  if (points.length === 0) {
    return { positions: [], squareSize: 0 }
  }

  const padding = 48
  const squareSideMeters = 0.036
  const minX = Math.min(...points.map((point) => point.x))
  const maxX = Math.max(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxY = Math.max(...points.map((point) => point.y))
  const rangeX = maxX - minX || 1
  const rangeY = maxY - minY || 1
  const scale = Math.min(
    (viewWidth - padding * 2) / rangeX,
    (viewHeight - padding * 2) / rangeY,
  )
  const mapWidth = rangeX * scale
  const mapHeight = rangeY * scale
  const mapLeft = (viewWidth - mapWidth) / 2
  const mapTop = (viewHeight - mapHeight) / 2

  return {
    positions: points.map((point) => ({
      x: mapLeft + (point.x - minX) * scale,
      y: mapTop + mapHeight - (point.y - minY) * scale,
    })),
    squareSize: squareSideMeters * scale,
  }
}

function App() {
  const [points, setPoints] = useState<PlantPoint[]>([])
  const [error, setError] = useState<string | null>(null)
  const [transform, setTransform] = useState<PointTransform>({
    x: 0,
    y: 0,
    scale: minScale,
  })
  const mapRef = useRef<SVGSVGElement>(null)
  const pointerPositions = useRef(new Map<number, Position>())
  const gesture = useRef<Gesture | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadPoints() {
      try {
        const response = await fetch(
          `${import.meta.env.BASE_URL}data/axis_table.json`,
          { signal: controller.signal },
        )

        if (!response.ok) {
          throw new Error(
            `Could not load point data (${response.status} ${response.statusText}).`,
          )
        }

        const data: unknown = await response.json()
        setPoints(parsePointData(data))
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'An unexpected error occurred while loading point data.',
          )
        }
      }
    }

    void loadPoints()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const mapElement = mapRef.current
    if (!mapElement) {
      return
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const svg = mapRef.current
      if (!svg) {
        return
      }

      const position = getSvgPosition(
        svg,
        event.clientX,
        event.clientY,
      )
      if (!position) {
        return
      }

      const delta =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? event.deltaY * 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? event.deltaY * viewHeight
            : event.deltaY

      setTransform((current) => {
        const scale = Math.min(
          maxScale,
          Math.max(minScale, current.scale * Math.exp(-delta * 0.001)),
        )
        const zoomRatio = scale / current.scale

        return {
          scale,
          x: position.x - (position.x - current.x) * zoomRatio,
          y: position.y - (position.y - current.y) * zoomRatio,
        }
      })
    }

    mapElement.addEventListener('wheel', handleWheel, { passive: false })
    return () => mapElement.removeEventListener('wheel', handleWheel)
  }, [error])

  const mapGeometry = useMemo(() => createMapGeometry(points), [points])

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return
    }

    const position = getSvgPosition(
      event.currentTarget,
      event.clientX,
      event.clientY,
    )
    if (!position) {
      return
    }

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    pointerPositions.current.set(event.pointerId, position)

    if (pointerPositions.current.size === 1) {
      gesture.current = { kind: 'pan', lastPosition: position }
    } else if (pointerPositions.current.size === 2) {
      const [first, second] = [...pointerPositions.current.values()]
      const midpoint = getMidpoint(first, second)

      gesture.current = {
        kind: 'pinch',
        startDistance: Math.max(getDistance(first, second), 1),
        startTransform: transform,
        pointAtMidpoint: {
          x: (midpoint.x - transform.x) / transform.scale,
          y: (midpoint.y - transform.y) / transform.scale,
        },
      }
    }
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    if (!pointerPositions.current.has(event.pointerId)) {
      return
    }

    const position = getSvgPosition(
      event.currentTarget,
      event.clientX,
      event.clientY,
    )
    if (!position) {
      return
    }

    pointerPositions.current.set(event.pointerId, position)

    if (pointerPositions.current.size >= 2 && gesture.current?.kind === 'pinch') {
      const [first, second] = [...pointerPositions.current.values()]
      const midpoint = getMidpoint(first, second)
      const distance = getDistance(first, second)
      const scale = Math.min(
        maxScale,
        Math.max(
          minScale,
          gesture.current.startTransform.scale *
            (distance / gesture.current.startDistance),
        ),
      )

      setTransform({
        scale,
        x: midpoint.x - gesture.current.pointAtMidpoint.x * scale,
        y: midpoint.y - gesture.current.pointAtMidpoint.y * scale,
      })
    } else if (gesture.current?.kind === 'pan') {
      const deltaX = position.x - gesture.current.lastPosition.x
      const deltaY = position.y - gesture.current.lastPosition.y
      gesture.current.lastPosition = position
      setTransform((current) => ({
        ...current,
        x: current.x + deltaX,
        y: current.y + deltaY,
      }))
    }
  }

  function handlePointerEnd(event: PointerEvent<SVGSVGElement>) {
    pointerPositions.current.delete(event.pointerId)

    if (pointerPositions.current.size === 1) {
      const [lastPosition] = pointerPositions.current.values()
      gesture.current = { kind: 'pan', lastPosition }
    } else {
      gesture.current = null
    }
  }

  if (error) {
    return (
      <main className="map-error" role="alert">
        Unable to display the point map: {error}
      </main>
    )
  }

  return (
    <main className="map-page">
      <svg
        ref={mapRef}
        className="point-map"
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        role="img"
        aria-label={`Map showing ${points.length} plant points. Scroll or pinch to zoom; drag to pan.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.scale})`}>
          {mapGeometry.positions.map((position, index) => (
            <rect
              key={`${points[index].id}-${index}`}
              className="point-square"
              x={position.x - mapGeometry.squareSize / 2}
              y={position.y - mapGeometry.squareSize / 2}
              width={mapGeometry.squareSize}
              height={mapGeometry.squareSize}
              aria-hidden="true"
            />
          ))}
        </g>
      </svg>
    </main>
  )
}

export default App
