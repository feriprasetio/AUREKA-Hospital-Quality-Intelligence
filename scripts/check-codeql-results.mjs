import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function summarizeCodeqlResults(reports) {
  if (!Array.isArray(reports) || reports.length === 0) throw new Error('No CodeQL SARIF reports found')
  let runs = 0, total = 0
  const counts = Object.create(null)
  for (const report of reports) {
    if (report?.version !== '2.1.0' || !Array.isArray(report.runs) || !report.runs.length) throw new Error('Invalid CodeQL SARIF report')
    for (const run of report.runs) {
      if (!Array.isArray(run.results)) throw new Error('Missing CodeQL results')
      runs++
      for (const result of run.results) {
        if (result?.kind && !['fail','review'].includes(result.kind)) continue
        if (typeof result?.ruleId !== 'string' || !result.ruleId) throw new Error('Missing CodeQL rule identifier')
        total++
        counts[result.ruleId] = (counts[result.ruleId] ?? 0) + 1
      }
    }
  }
  return { runs, total, rules: Object.fromEntries(Object.entries(counts).sort(([a],[b]) => a.localeCompare(b))) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const directory = process.argv[2]
    if (!directory) throw new Error('SARIF directory is required')
    const reports = readdirSync(directory).filter(name => name.endsWith('.sarif')).map(name => JSON.parse(readFileSync(join(directory, name), 'utf8')))
    const summary = summarizeCodeqlResults(reports)
    // Never print locations, snippets, messages, or paths from security findings.
    console.log('CodeQL result counts:', JSON.stringify(summary))
    if (summary.total !== 0) {
      console.error('CodeQL gate failed: actionable findings remain.')
      process.exitCode = 1
    }
  } catch {
    console.error('CodeQL gate failed: could not verify SARIF results.')
    process.exitCode = 1
  }
}
