import { useState } from 'react'
import type { FormEvent } from 'react'
import type { PlantPoint } from '../pointData'
import './PointSearchPanel.css'

type Props = {
  points: PlantPoint[]
  onSelectPoint: (index: number) => void
  onNoMatch: () => void
}

function PointSearchPanel({ points, onSelectPoint, onNoMatch }: Props) {
  const [searchQuery, setSearchQuery] = useState('')
  const [searchMessage, setSearchMessage] = useState<string | null>(null)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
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
      onNoMatch()
      return
    }

    setSearchMessage(null)
    onSelectPoint(pointIndex)
  }

  return (
    <form
      className="point-search-panel"
      role="search"
      aria-label="Find a point by ID"
      onSubmit={handleSubmit}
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
  )
}

export default PointSearchPanel
