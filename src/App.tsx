import { useEffect, useMemo, useState } from 'react'
import './App.css'
import PointMap from './components/PointMap'
import PointSearchPanel from './components/PointSearchPanel'
import {
  createMapGeometry,
  maxScale,
  minScale,
  viewHeight,
  viewWidth,
} from './mapGeometry'
import type { PointTransform } from './mapGeometry'
import { parsePointData } from './pointData'
import type { PlantPoint } from './pointData'

function App() {
  const [points, setPoints] = useState<PlantPoint[]>([])
  const [error, setError] = useState<string | null>(null)
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(
    null,
  )
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(
    null,
  )
  const [transform, setTransform] = useState<PointTransform>({
    x: 0,
    y: 0,
    scale: minScale,
  })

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

  const mapGeometry = useMemo(() => createMapGeometry(points), [points])

  function handleNoSearchMatch() {
    setHoveredPointIndex(null)
    setSelectedPointIndex(null)
  }

  function handleSelectPoint(index: number) {
    const position = mapGeometry.positions[index]
    setHoveredPointIndex(null)
    setSelectedPointIndex(index)
    setTransform({
      scale: maxScale,
      x: viewWidth / 2 - position.x * maxScale,
      y: viewHeight / 2 - position.y * maxScale,
    })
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
      <PointMap
        points={points}
        geometry={mapGeometry}
        transform={transform}
        onTransformChange={setTransform}
        hoveredPointIndex={hoveredPointIndex}
        onHoverPointChange={setHoveredPointIndex}
        selectedPointIndex={selectedPointIndex}
        onSelectPoint={setSelectedPointIndex}
      />
      <PointSearchPanel
        points={points}
        onSelectPoint={handleSelectPoint}
        onNoMatch={handleNoSearchMatch}
      />
    </main>
  )
}

export default App
