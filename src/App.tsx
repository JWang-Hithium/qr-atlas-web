import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, PointerEvent } from 'react'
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
  gridSquares: { x: number; y: number; size: number }[]
}

type Gesture =
  | {
      kind: 'pan'
      lastPosition: Position
      pointerType: string
      startClientPosition: Position
    }
  | {
      kind: 'pinch'
      startDistance: number
      startTransform: PointTransform
      pointAtMidpoint: Position
    }

const viewWidth = 1000
const viewHeight = 620
const minScale = 1
const maxScale = 320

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

function findNearestPointIndex(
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

function getTooltipPosition(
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

function createMapGeometry(points: PlantPoint[]): MapGeometry {
  if (points.length === 0) {
    return { positions: [], squareSize: 0, gridSquares: [] }
  }

  const padding = 48
  const gridSpacingMeters = 10
  const squareSideMeters = 0.036
  const minX = Math.floor(Math.min(...points.map((point) => point.x)) / gridSpacingMeters) * gridSpacingMeters
  const maxX = Math.max(
    Math.ceil(Math.max(...points.map((point) => point.x)) / gridSpacingMeters) * gridSpacingMeters,
    minX + gridSpacingMeters,
  )
  const minY = Math.floor(Math.min(...points.map((point) => point.y)) / gridSpacingMeters) * gridSpacingMeters
  const maxY = Math.max(
    Math.ceil(Math.max(...points.map((point) => point.y)) / gridSpacingMeters) * gridSpacingMeters,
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

function App() {
  const [points, setPoints] = useState<PlantPoint[]>([])
  const [error, setError] = useState<string | null>(null)
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(
    null,
  )
  const [pressedPointIndex, setPressedPointIndex] = useState<number | null>(
    null,
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [searchMessage, setSearchMessage] = useState<string | null>(null)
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
  const tooltipIndex = hoveredPointIndex ?? pressedPointIndex
  const tooltipPoint =
    tooltipIndex === null ? undefined : points[tooltipIndex]
  const tooltipPosition =
    tooltipIndex === null ? undefined : mapGeometry.positions[tooltipIndex]
  const [tooltipStyle, setTooltipStyle] = useState<{
    left: number
    top: number
  } | null>(null)

  useLayoutEffect(() => {
    const svg = mapRef.current
    if (tooltipIndex === null || !tooltipPosition || !svg) {
      setTooltipStyle(null)
      return
    }

    const updatePosition = () => {
      setTooltipStyle(getTooltipPosition(svg, tooltipPosition, transform))
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    return () => window.removeEventListener('resize', updatePosition)
  }, [tooltipIndex, tooltipPosition, transform])

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = searchQuery.trim()
    if (!query) {
      return
    }

    const pointIndex = points.findIndex(
      (point) => point.id.toLowerCase() === query.toLowerCase(),
    )
    if (pointIndex === -1) {
      setSearchMessage(`No point found with ID "${query}".`)
      setPressedPointIndex(null)
      setHoveredPointIndex(null)
      return
    }

    const position = mapGeometry.positions[pointIndex]
    setSearchMessage(null)
    setHoveredPointIndex(null)
    setPressedPointIndex(pointIndex)
    setTransform({
      scale: maxScale,
      x: viewWidth / 2 - position.x * maxScale,
      y: viewHeight / 2 - position.y * maxScale,
    })
  }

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

    if (event.pointerType === 'touch') {
      setHoveredPointIndex(null)
      setPressedPointIndex(
        findNearestPointIndex(
          event.currentTarget,
          event.clientX,
          event.clientY,
          mapGeometry.positions,
          transform,
          20,
        ),
      )
    } else {
      setHoveredPointIndex(null)
      setPressedPointIndex(null)
    }

    if (pointerPositions.current.size === 1) {
      gesture.current = {
        kind: 'pan',
        lastPosition: position,
        pointerType: event.pointerType,
        startClientPosition: { x: event.clientX, y: event.clientY },
      }
    } else if (pointerPositions.current.size === 2) {
      setPressedPointIndex(null)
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
      if (event.pointerType === 'mouse') {
        const index = findNearestPointIndex(
          event.currentTarget,
          event.clientX,
          event.clientY,
          mapGeometry.positions,
          transform,
          12,
        )
        setHoveredPointIndex((current) => (current === index ? current : index))
      }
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
      if (
        gesture.current.pointerType === 'touch' &&
        Math.hypot(
          event.clientX - gesture.current.startClientPosition.x,
          event.clientY - gesture.current.startClientPosition.y,
        ) > 10
      ) {
        setPressedPointIndex(null)
      }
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
      gesture.current = {
        kind: 'pan',
        lastPosition,
        pointerType: 'mouse',
        startClientPosition: { x: event.clientX, y: event.clientY },
      }
    } else {
      gesture.current = null
    }
  }

  function handlePointerLeave(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === 'mouse') {
      setHoveredPointIndex(null)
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
        onPointerLeave={handlePointerLeave}
      >
        <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.scale})`}>
          {mapGeometry.gridSquares.map((square, index) => (
            <rect
              key={index}
              className="grid-square"
              x={square.x}
              y={square.y}
              width={square.size}
              height={square.size}
              aria-hidden="true"
            />
          ))}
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
      <form
        className="point-search-panel"
        role="search"
        aria-label="Find a point by ID"
        onSubmit={handleSearchSubmit}
      >
        <label className="point-search-label" htmlFor="point-search-input">
          Search point ID
        </label>
        <div className="point-search-controls">
          <input
            id="point-search-input"
            className="point-search-input"
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Enter point ID"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value)
              setSearchMessage(null)
            }}
            disabled={points.length === 0}
          />
          <button
            className="point-search-button"
            type="submit"
            disabled={!searchQuery.trim() || points.length === 0}
          >
            Find
          </button>
        </div>
        {searchMessage && (
          <p className="point-search-message" role="status">
            {searchMessage}
          </p>
        )}
      </form>
      {tooltipPoint && tooltipStyle && (
        <div className="point-tooltip" role="tooltip" style={tooltipStyle}>
          <strong>{tooltipPoint.id}</strong>
          <span>
            X {tooltipPoint.x.toFixed(4)} m | Y {tooltipPoint.y.toFixed(4)} m
          </span>
          <span>
            Type {tooltipPoint.type} | Heading {tooltipPoint.heading}
          </span>
        </div>
      )}
    </main>
  )
}

export default App
