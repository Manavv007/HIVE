import { useState } from 'react'
import report from '../geo/roof/impact.json'
import './impact.css'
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
    </section>
  )
}
