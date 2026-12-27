import { useState } from 'react'
import report from '../geo/roof/impact.json'
import './impact.css'
import { sensitivity } from './robustness.mjs'
import rawTrials from '../docs/phase17.jsonl?url'
import performanceData from '../docs/performance.json'
const policies = {
  density: 'Roof density',
  uncertainty: 'Uncertainty',
  grid: 'Grid order',
  random: 'Random',
}
const entries = Object.entries(report.blocks)
export function Impact() {
  const [count, set] = useState(10)
  const [block, select] = useState('all')
  const sample = entries.filter(([id]) => block === 'all' || block === id)
  const rows = (Object.keys(policies) as (keyof typeof policies)[]).map((key) => ({
    key,
    value: sample.reduce((sum, [, b]) => sum + b[key][count - 1], 0) / sample.length,
  }))
  const check = sensitivity(report.blocks, count)
  const percent = (value: number) => (value > 0 ? '+' : '') + value.toFixed(1) + '%'
  const base = rows[3].value
  const diff = ((rows[0].value - base) * 100) / base
  const ceiling = Math.max(...rows.map((r) => r.value))
  return (
    <section className="impact" aria-label="Inspection comparison">
      <small className="eyebrow">2020–21 · REFERENCE BENCHMARK</small>
      <h2>
        How much can the first {count} {count === 1 ? 'cell' : 'cells'} reveal?
      </h2>
      <p>
        Start with 48 cells and no prior correction. Each bar estimates how many buildings missed by the
        roof model fall in the cells you inspect.
      </p>
      <div className="budgetControls">
        <label>
          Cells per block <strong>{count} / 48</strong>
          <input
            type="range"
            min="1"
            max="48"
            value={count}
            onChange={(e) => set(Number(e.target.value))}
          />
        </label>
        <label>
          Study area
          <select value={block} onChange={(e) => select(e.target.value)}>
            <option value="all">Four-block average</option>
            {entries.map(([id]) => (
              <option value={id} key={id}>
                Block {id}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div aria-live="polite">
        {rows.map(({ key, value }) => (
          <div className="comparison" key={key}>
            <span>{policies[key]}</span>
            <div>
              <i style={{ width: (100 * value) / ceiling + '%' }} />
            </div>
            <strong>{value.toFixed(2)}</strong>
          </div>
        ))}
        <p>
          <b>
            {Math.abs(diff) < 0.05
              ? 'Density and random cover the same number of misses.'
              : 'Density covers ' +
                Math.abs(diff).toFixed(1) +
                '% ' +
                (diff > 0 ? 'more' : 'fewer') +
                ' misses than random.'}
          </b>{' '}
          Every fifth ranked pick is a random audit.
        </p>
      </div>
      {block === 'all' && (
        <div className="robustness">
          <strong>Does one area drive the result?</strong>
          <p>
            Against random order, density leads in {check.wins} of 4 blocks, ties in {check.ties} and
            trails in {check.losses}.
          </p>
          <p>
            {count === 48 ? (
              'Every order covers all 48 cells.'
            ) : (
              <>
                Leave out one block at a time and the difference ranges from{' '}
                <b>
                  {percent(check.low)} to {percent(check.high)}
                </b>
                . This shows how much the result depends on location. It is not a confidence interval.
              </>
            )}
          </p>
        </div>
      )}
      <details>
        <summary>What these numbers mean</summary>
        <p>
          Across four separate blocks the model missed 229 reference buildings under the matching rule.
          Each miss counts in one cell. The chart averages over every possible audit choice, assuming all
          model results are ready and a perfect reviewer spots every miss. At 48 cells all methods cover
          the same area.
        </p>
        <p>
          These blocks were used to compare strategies before. This measures coverage on the same survey
          year. It cannot establish historical changes, hours saved or volunteer accuracy.
        </p>
      </details>
      <details className="timings">
        <summary>Browser performance across 20 local runs</summary>
        <p>
          Each run processed all 48 cells. Five runs per setup, with one or two browser contexts sharing
          one machine. Times cover the start click through the last accepted result.
        </p>
        <table>
          <caption>Median time, observed range and combined worker transfers</caption>
          <thead>
            <tr>
              <th scope="col">Setup</th>
              <th scope="col">Seconds</th>
              <th scope="col">Total MB</th>
            </tr>
          </thead>
          <tbody>
            {performanceData.groups.map((g) => (
              <tr key={g.cache + g.clients}>
                <th scope="row">
                  {g.clients} × {g.cache === 'cold' ? 'first visit' : 'repeat'}
                </th>
                <td>
                  <b>{(g.medianMs / 1000).toFixed(2)}</b>
                  <br />
                  <small>
                    {(g.minMs / 1000).toFixed(2)}–{(g.maxMs / 1000).toFixed(2)}
                  </small>
                </td>
                <td>{(g.medianTotalBytes / 1000000).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Chromium {performanceData.environment.chrome} · Node {performanceData.environment.node}. Repeat
          visits reused cached files. Transfers exclude the initial page. These local timings cannot
          predict performance on a volunteer’s phone or network.
        </p>
        <a href={rawTrials} download="hive-browser-trials.jsonl">
          Download all 20 runs (JSONL)
        </a>
      </details>
    </section>
  )
}
