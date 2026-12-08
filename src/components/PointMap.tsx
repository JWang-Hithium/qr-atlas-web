import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch, PointerEvent, SetStateAction } from 'react'
import {
  findNearestPointIndex,
  getDistance,
  getMidpoint,
  getSvgPosition,
  getTooltipPosition,
  maxScale,
  minScale,
  viewHeight,
  viewWidth,
} from '../mapGeometry'
import type { MapGeometry, PointTransform, Position } from '../mapGeometry'
import type { PlantPoint } from '../pointData'
import './PointMap.css'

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

type Bounds = {
  left: number
  top: number
  right: number
  bottom: number
}

type Props = {
  points: PlantPoint[]
  geometry: MapGeometry
  transform: PointTransform
  onTransformChange: Dispatch<SetStateAction<PointTransform>>
  hoveredPointIndex: number | null
  onHoverPointChange: (index: number | null) => void
  selectedPointIndex: number | null
  onSelectPoint: (index: number | null) => void
}

const pointDisplaySize = 3
const cullingOverscan = 32

function getSvgScreenMetrics(svg: SVGSVGElement) {
  const matrix = svg.getScreenCTM()
  if (!matrix) {
    return null
  }

  const rect = svg.getBoundingClientRect()
  const screenCorners = [
    { x: rect.left - cullingOverscan, y: rect.top - cullingOverscan },
    { x: rect.right + cullingOverscan, y: rect.top - cullingOverscan },
    { x: rect.right + cullingOverscan, y: rect.bottom + cullingOverscan },
    { x: rect.left - cullingOverscan, y: rect.bottom + cullingOverscan },
  ]
  const svgCorners = screenCorners.map(({ x, y }) => {
    const point = svg.createSVGPoint()
    point.x = x
    point.y = y
    const position = point.matrixTransform(matrix.inverse())
    return { x: position.x, y: position.y }
  })

  return {
    scale: Math.hypot(matrix.a, matrix.b),
    bounds: {
      left: Math.min(...svgCorners.map((point) => point.x)),
      top: Math.min(...svgCorners.map((point) => point.y)),
      right: Math.max(...svgCorners.map((point) => point.x)),
      bottom: Math.max(...svgCorners.map((point) => point.y)),
    },
  }
}

function PointMap({
  points,
  geometry,
  transform,
  onTransformChange,
  hoveredPointIndex,
  onHoverPointChange,
  selectedPointIndex,
  onSelectPoint,
}: Props) {
  const [tooltipStyle, setTooltipStyle] = useState<{
    left: number
    top: number
  } | null>(null)
  const [svgScreenScale, setSvgScreenScale] = useState(1)
  const [svgViewportBounds, setSvgViewportBounds] = useState<Bounds>({
    left: 0,
    top: 0,
    right: viewWidth,
    bottom: viewHeight,
  })
  const mapRef = useRef<SVGSVGElement>(null)
  const pointerPositions = useRef(new Map<number, Position>())
  const gesture = useRef<Gesture | null>(null)
  const tooltipIndex = hoveredPointIndex ?? selectedPointIndex
  const tooltipPoint =
    tooltipIndex === null ? undefined : points[tooltipIndex]
  const tooltipPosition =
    tooltipIndex === null ? undefined : geometry.positions[tooltipIndex]

  useLayoutEffect(() => {
    const svg = mapRef.current
    if (!svg) {
      return
    }

    const updateScreenMetrics = () => {
      const metrics = getSvgScreenMetrics(svg)
      if (metrics) {
        setSvgScreenScale(metrics.scale)
        setSvgViewportBounds(metrics.bounds)
      }
    }
    const resizeObserver = new ResizeObserver(updateScreenMetrics)
    resizeObserver.observe(svg)
    updateScreenMetrics()
    return () => resizeObserver.disconnect()
  }, [])

  useEffect(() => {
    const mapElement = mapRef.current
    if (!mapElement) {
      return
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const position = getSvgPosition(
        mapElement,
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

      onTransformChange((current) => {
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
  }, [onTransformChange])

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
      onHoverPointChange(null)
      onSelectPoint(
        findNearestPointIndex(
          event.currentTarget,
          event.clientX,
          event.clientY,
          geometry.positions,
          transform,
          20,
        ),
      )
    } else {
      onHoverPointChange(null)
      onSelectPoint(null)
    }

    if (pointerPositions.current.size === 1) {
      gesture.current = {
        kind: 'pan',
        lastPosition: position,
        pointerType: event.pointerType,
        startClientPosition: { x: event.clientX, y: event.clientY },
      }
    } else if (pointerPositions.current.size === 2) {
      onSelectPoint(null)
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
          geometry.positions,
          transform,
          12,
        )
        onHoverPointChange(index)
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

    if (
      pointerPositions.current.size >= 2 &&
      gesture.current?.kind === 'pinch'
    ) {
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

      onTransformChange({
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
        onSelectPoint(null)
      }
      onTransformChange((current) => ({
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
      onHoverPointChange(null)
    }
  }

  const pointSquareSize = Math.max(
    geometry.squareSize,
    pointDisplaySize / (svgScreenScale * transform.scale),
  )
  const pointHighlightPadding = 3 / (svgScreenScale * transform.scale)
  const visibleBounds = useMemo(
    () => ({
      left: (svgViewportBounds.left - transform.x) / transform.scale,
      top: (svgViewportBounds.top - transform.y) / transform.scale,
      right: (svgViewportBounds.right - transform.x) / transform.scale,
      bottom: (svgViewportBounds.bottom - transform.y) / transform.scale,
    }),
    [svgViewportBounds, transform.scale, transform.x, transform.y],
  )
  const visibleGridSquares = useMemo(
    () =>
      geometry.gridSquares.flatMap((square, index) =>
        square.x <= visibleBounds.right &&
        square.x + square.size >= visibleBounds.left &&
        square.y <= visibleBounds.bottom &&
        square.y + square.size >= visibleBounds.top
          ? [{ square, index }]
          : [],
      ),
    [geometry.gridSquares, visibleBounds],
  )
  const visiblePoints = useMemo(
    () =>
      geometry.positions.flatMap((position, index) => {
        const halfSize = pointSquareSize / 2
        return position.x + halfSize >= visibleBounds.left &&
          position.x - halfSize <= visibleBounds.right &&
          position.y + halfSize >= visibleBounds.top &&
          position.y - halfSize <= visibleBounds.bottom
          ? [{ position, index }]
          : []
      }),
    [geometry.positions, pointSquareSize, visibleBounds],
  )

  return (
    <>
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
          {visibleGridSquares.map(({ square, index }) => (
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
          {visiblePoints.map(({ position, index }) => (
            <rect
              key={`${points[index].id}-${index}`}
              className="point-square"
              x={position.x - pointSquareSize / 2}
              y={position.y - pointSquareSize / 2}
              width={pointSquareSize}
              height={pointSquareSize}
              aria-hidden="true"
            />
          ))}
          {tooltipIndex !== null && tooltipPosition && (
            <rect
              className="point-highlight"
              x={
                tooltipPosition.x -
                pointSquareSize / 2 -
                pointHighlightPadding
              }
              y={
                tooltipPosition.y -
                pointSquareSize / 2 -
                pointHighlightPadding
              }
              width={pointSquareSize + pointHighlightPadding * 2}
              height={pointSquareSize + pointHighlightPadding * 2}
              aria-hidden="true"
            />
          )}
        </g>
      </svg>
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
    </>
  )
}

export default PointMap
