import { useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import './App.css'

type PlantPoint = {
  id: string
  x: number
  y: number
  heading: number
  type: number
}

type PointPosition = {
  point: PlantPoint
  index: number
  cx: number
  cy: number
}

const viewWidth = 1000
const viewHeight = 620
const gridLineCount = 5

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

function isPlantPointList(value: unknown): value is PlantPoint[] {
  return Array.isArray(value) && value.every(isPlantPoint)
}

function parsePointData(value: unknown): PlantPoint[] {
  if (
    !isRecord(value) ||
    value.coordinateSystem !== 'plant-local' ||
    !isPlantPointList(value.points) ||
    value.points.length === 0
  ) {
    throw new Error('The point data file has an unexpected format or no points.')
  }

  return value.points
}

function createTicks(min: number, max: number) {
  return Array.from(
    { length: gridLineCount },
    (_, index) => min + ((max - min) * index) / (gridLineCount - 1),
  )
}

function formatCoordinate(value: number) {
  return Number(value.toFixed(2)).toString()
}

function createPointPositions(points: PlantPoint[]): PointPosition[] {
  if (points.length === 0) {
    return []
  }

  const padding = 72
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

  return points.map((point, index) => ({
    point,
    index,
    cx: mapLeft + (point.x - minX) * scale,
    cy: mapTop + mapHeight - (point.y - minY) * scale,
  }))
}

function findNearestPointIndex(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
  positions: PointPosition[],
) {
  const transform = svg.getScreenCTM()
  if (!transform || positions.length === 0) {
    return null
  }

  const screenPoint = svg.createSVGPoint()
  screenPoint.x = clientX
  screenPoint.y = clientY
  const localPoint = screenPoint.matrixTransform(transform.inverse())
  let nearestIndex: number | null = null
  let nearestDistance = 12

  for (const position of positions) {
    const distance = Math.hypot(
      (position.cx - localPoint.x) * transform.a,
      (position.cy - localPoint.y) * transform.d,
    )

    if (distance <= nearestDistance) {
      nearestDistance = distance
      nearestIndex = position.index
    }
  }

  return nearestIndex
}

function App() {
  const [points, setPoints] = useState<PlantPoint[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadPoints() {
      setLoading(true)
      setError(null)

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
        setSelectedIndex(null)
        setHoveredIndex(null)
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'An unexpected error occurred while loading point data.',
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadPoints()
    return () => controller.abort()
  }, [retryCount])

  const positions = useMemo(() => createPointPositions(points), [points])
  const activeIndex = hoveredIndex ?? selectedIndex
  const activePosition =
    activeIndex === null ? undefined : positions[activeIndex]
  const selectedPoint =
    selectedIndex === null ? undefined : points[selectedIndex]

  function handleMapKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (points.length === 0) {
      return
    }

    if (event.key === 'Escape') {
      setSelectedIndex(null)
      setHoveredIndex(null)
      return
    }

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault()
      setHoveredIndex(null)
      setSelectedIndex((current) =>
        current === null ? 0 : (current + 1) % points.length,
      )
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault()
      setHoveredIndex(null)
      setSelectedIndex((current) =>
        current === null
          ? points.length - 1
          : (current - 1 + points.length) % points.length,
      )
    }
  }

  return (
    <main className="map-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">QR ATLAS</p>
          <h1>Plant point map</h1>
          <p className="page-description">
            Explore plant-local points by location, ID, and type.
          </p>
        </div>
        <div className="point-count">
          <span className="count-value">
            {loading ? '—' : points.length.toLocaleString()}
          </span>
          <span className="count-label">points</span>
        </div>
      </header>

      <section className="map-panel" aria-label="Plant point map">
        <div className="map-toolbar">
          <div className="legend" aria-label="Point types">
            <span className="legend-item">
              <span className="legend-swatch type-one" />
              Type 1
            </span>
            <span className="legend-item">
              <span className="legend-swatch type-two" />
              Type 2
            </span>
          </div>
          <div className="map-hint" id="map-hint">
            Hover or tap a point to see its ID. Select one to pin its details.
          </div>
          {selectedPoint && (
            <button
              className="clear-button"
              type="button"
              onClick={() => setSelectedIndex(null)}
            >
              Clear selection
            </button>
          )}
        </div>

        {loading ? (
          <div className="map-message" role="status">
            Loading point data…
          </div>
        ) : error ? (
          <div className="map-message error-message" role="alert">
            <p>{error}</p>
            <button
              className="retry-button"
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="map-stage">
            <svg
              className={`point-map${hoveredIndex === null ? '' : ' has-point-hover'}`}
              viewBox={`0 0 ${viewWidth} ${viewHeight}`}
              role="group"
              aria-label={`Map of ${points.length} points. Use arrow keys to cycle through points and Escape to clear selection.`}
              aria-describedby="map-hint"
              tabIndex={0}
              onKeyDown={handleMapKeyDown}
              onPointerMove={(event) =>
                setHoveredIndex(
                  findNearestPointIndex(
                    event.currentTarget,
                    event.clientX,
                    event.clientY,
                    positions,
                  ),
                )
              }
              onPointerLeave={() => setHoveredIndex(null)}
              onClick={(event) =>
                setSelectedIndex(
                  findNearestPointIndex(
                    event.currentTarget,
                    event.clientX,
                    event.clientY,
                    positions,
                  ),
                )
              }
            >
              <rect
                className="map-background"
                x="0"
                y="0"
                width={viewWidth}
                height={viewHeight}
              />

              {positions.length > 0 && (
                <MapGrid positions={positions} />
              )}

              {positions.map(({ point, index, cx, cy }) => (
                <g
                  key={`${point.id}-${index}`}
                  className={`map-point type-${point.type}${activeIndex === index ? ' is-active' : ''}`}
                  aria-hidden="true"
                  pointerEvents="none"
                >
                  <circle className="point-dot" cx={cx} cy={cy} r="3" />
                  <title>
                    Point {point.id}, type {point.type}
                  </title>
                </g>
              ))}

              {activePosition && (
                <PointLabel
                  id={activePosition.point.id}
                  x={activePosition.cx}
                  y={activePosition.cy}
                />
              )}
            </svg>
          </div>
        )}
      </section>

      <section className="point-details" aria-live="polite">
        {selectedPoint ? (
          <>
            <div className="details-heading">
              <div>
                <p className="eyebrow">SELECTED POINT</p>
                <h2>{selectedPoint.id}</h2>
              </div>
              <span className={`type-badge type-${selectedPoint.type}`}>
                Type {selectedPoint.type}
              </span>
            </div>
            <dl className="coordinate-list">
              <div>
                <dt>X</dt>
                <dd>{formatCoordinate(selectedPoint.x)}</dd>
              </div>
              <div>
                <dt>Y</dt>
                <dd>{formatCoordinate(selectedPoint.y)}</dd>
              </div>
              <div>
                <dt>Heading</dt>
                <dd>{formatCoordinate(selectedPoint.heading)}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p>
            Select a point to pin its ID and coordinates here. On the map, use
            the arrow keys to cycle through points.
          </p>
        )}
      </section>
    </main>
  )
}

function MapGrid({ positions }: { positions: PointPosition[] }) {
  const minX = Math.min(...positions.map(({ point }) => point.x))
  const maxX = Math.max(...positions.map(({ point }) => point.x))
  const minY = Math.min(...positions.map(({ point }) => point.y))
  const maxY = Math.max(...positions.map(({ point }) => point.y))
  const minPositionX = Math.min(...positions.map(({ cx }) => cx))
  const maxPositionX = Math.max(...positions.map(({ cx }) => cx))
  const minPositionY = Math.min(...positions.map(({ cy }) => cy))
  const maxPositionY = Math.max(...positions.map(({ cy }) => cy))

  const xTicks = createTicks(minX, maxX)
  const yTicks = createTicks(minY, maxY)
  const xPositions = createTicks(minPositionX, maxPositionX)
  const yPositions = createTicks(maxPositionY, minPositionY)

  return (
    <g className="map-grid" aria-hidden="true">
      {xTicks.map((tick, index) => (
        <g key={`x-${index}`}>
          <line
            className="grid-line"
            x1={xPositions[index]}
            y1={minPositionY}
            x2={xPositions[index]}
            y2={maxPositionY}
          />
          <text
            className="grid-label"
            x={xPositions[index]}
            y={maxPositionY + 25}
            textAnchor="middle"
          >
            {formatCoordinate(tick)}
          </text>
        </g>
      ))}
      {yTicks.map((tick, index) => (
        <g key={`y-${index}`}>
          <line
            className="grid-line"
            x1={minPositionX}
            y1={yPositions[index]}
            x2={maxPositionX}
            y2={yPositions[index]}
          />
          <text
            className="grid-label"
            x={minPositionX - 12}
            y={yPositions[index] + 4}
            textAnchor="end"
          >
            {formatCoordinate(tick)}
          </text>
        </g>
      ))}
      <text
        className="axis-label"
        x={(minPositionX + maxPositionX) / 2}
        y={viewHeight - 12}
        textAnchor="middle"
      >
        X coordinate
      </text>
      <text
        className="axis-label"
        x="18"
        y={(minPositionY + maxPositionY) / 2}
        textAnchor="middle"
        transform={`rotate(-90 18 ${(minPositionY + maxPositionY) / 2})`}
      >
        Y coordinate
      </text>
    </g>
  )
}

function PointLabel({ id, x, y }: { id: string; x: number; y: number }) {
  const labelWidth = Math.max(58, id.length * 9 + 20)
  const labelX = x + labelWidth + 18 > viewWidth ? x - labelWidth - 12 : x + 12
  const labelY = y < 38 ? y + 28 : y - 12

  return (
    <g className="point-label" pointerEvents="none">
      <rect
        x={labelX}
        y={labelY - 21}
        width={labelWidth}
        height="30"
        rx="8"
      />
      <text x={labelX + 10} y={labelY}>
        {id}
      </text>
    </g>
  )
}

export default App
