import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'csv-parse/sync'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const inputPath = resolve(projectRoot, 'data', 'axis_table.csv')
const outputPath = resolve(projectRoot, 'public', 'data', 'axis_table.json')

const csv = await readFile(inputPath, 'utf8')
const records = parse(csv, {
  bom: true,
  columns: true,
  skip_empty_lines: true,
  trim: true,
})

if (records.length === 0) {
  throw new Error(`No data records found in ${inputPath}`)
}

const requiredColumns = ['id', 'x', 'y', 'heading', 'type']
const missingColumns = requiredColumns.filter(
  (column) => !Object.hasOwn(records[0], column),
)

if (missingColumns.length > 0) {
  throw new Error(`Missing required CSV columns: ${missingColumns.join(', ')}`)
}

function parseNumber(value, column, rowNumber) {
  if (value === undefined || value.trim() === '') {
    throw new Error(`Missing ${column} value in CSV row ${rowNumber}`)
  }

  const parsed = Number(value)
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid ${column} value "${value}" in CSV row ${rowNumber}`)
  }

  return parsed
}

const points = records.map((record, index) => {
  const rowNumber = index + 2
  const id = record.id?.trim()

  if (!id) {
    throw new Error(`Missing id value in CSV row ${rowNumber}`)
  }

  return {
    id,
    x: parseNumber(record.x, 'x', rowNumber),
    y: parseNumber(record.y, 'y', rowNumber),
    heading: parseNumber(record.heading, 'heading', rowNumber),
    type: parseNumber(record.type, 'type', rowNumber),
  }
})

const output = {
  coordinateSystem: 'plant-local',
  units: 'meters',
  points,
}

await mkdir(dirname(outputPath), { recursive: true })
await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8')

console.log(`Converted ${points.length} points to ${outputPath}`)