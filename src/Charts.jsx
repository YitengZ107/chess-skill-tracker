import { useId, useState } from 'react'
import { STYLE_AXES } from './styleAxes.js'

export function RatingChart({ profile }) {
  const gradientId = useId().replaceAll(':', '')
  const [hovered, setHovered] = useState(null)
  const width = 580,
    height = 160,
    padX = 8,
    padY = 16
  const min = Math.floor((Math.min(...profile.trend) - 24) / 20) * 20
  const max = Math.ceil((Math.max(...profile.trend) + 24) / 20) * 20
  const points = profile.trend.map((value, index) => [
    padX + (index * (width - padX * 2)) / (profile.trend.length - 1),
    height - padY - ((value - min) / (max - min)) * (height - padY * 2),
  ])
  const line = points.map(point => point.join(',')).join(' ')
  const trendLabel =
    `Sample rating trend, ${profile.trend[0]} to ${profile.rating}`
  return (
    <div className="rating-chart">
      <div className="chart-y">
        <span>{max.toLocaleString()}</span>
        <span>{((max + min) / 2).toLocaleString()}</span>
        <span>{min.toLocaleString()}</span>
      </div>
      <div className="chart-plot">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={trendLabel}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brass)" stopOpacity=".2" />
              <stop offset="100%" stopColor="var(--brass)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[20, 80, 142].map(y => (
            <line
              key={y}
              x1="0"
              y1={y}
              x2={width}
              y2={y}
              stroke="var(--line)"
              strokeDasharray="3 5"
            />
          ))}
          <polygon
            points={`8,${height} ${line} ${width - 8},${height}`}
            fill={`url(#${gradientId})`}
          />
          <polyline
            points={line}
            fill="none"
            stroke="var(--brass)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {points.map(([x, y], i) => (
            <g
              key={i}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
            >
              <rect
                x={x - 16}
                y="0"
                width="32"
                height={height}
                fill="transparent"
              />
              <circle
                cx={x}
                cy={y}
                r={hovered === i || i === points.length - 1 ? 4 : 0}
                fill="var(--brass)"
              />
              {hovered === i && (
                <g>
                  <rect
                    x={Math.min(width - 62, Math.max(0, x - 30))}
                    y={Math.max(0, y - 30)}
                    width="60"
                    height="23"
                    rx="5"
                    fill="var(--brass-light)"
                  />
                  <text
                    x={Math.min(width - 32, Math.max(30, x))}
                    y={Math.max(16, y - 14)}
                    textAnchor="middle"
                    fill="var(--ink)"
                    fontSize="12"
                    fontWeight="700"
                  >
                    {profile.trend[i]}
                  </text>
                </g>
              )}
            </g>
          ))}
        </svg>
        <div className="chart-x">
          <span>{profile.sampleSize} games ago</span>
          <span>{Math.round((profile.sampleSize * 2) / 3)} games ago</span>
          <span>{Math.round(profile.sampleSize / 3)} games ago</span>
          <span>Latest</span>
        </div>
      </div>
    </div>
  )
}

const centerX = 195
const centerY = 145

function RadarScore({ x, y, score }) {
  // Aim into the open center on diagonal spokes and out past neighboring pins on the sides.
  const below = y < centerY
  const shift = Math.sign(x - centerX) * (Math.abs(y - centerY) < 1 ? 18 : -18)
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none" aria-hidden="true">
      <circle r="10" fill="var(--brass)" fillOpacity=".25" stroke="var(--brass)" />
      <circle r="5.5" fill="var(--text)" stroke="var(--ink)" strokeWidth="1.5" />
      <g className="radar-score" transform={`translate(0 ${below ? 34 : -34})`}>
        <path d={below ? 'M-5 -13 L0 -18 L5 -13' : 'M-5 13 L0 18 L5 13'} fill="var(--brass-light)" />
        <rect x={shift - 37} y="-14" width="74" height="28" rx="7" fill="var(--brass-light)" />
        <text x={shift} y="5" textAnchor="middle" fill="var(--ink)" fontSize="15" fontWeight="700">
          {score}<tspan fill="#684326" fontSize="12" fontWeight="600"> / 100</tspan>
        </text>
      </g>
    </g>
  )
}

export function Fingerprint({ skills }) {
  const [activeId, setActiveId] = useState(null)
  const radius = 103
  const point = (index, value) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / skills.length
    return [
      centerX + (Math.cos(angle) * radius * value) / 100,
      centerY + (Math.sin(angle) * radius * value) / 100,
    ]
  }
  const polygon = values =>
    values.map((value, i) => point(i, value).join(',')).join(' ')
  const complete = skills.every(skill => skill.score != null)
  const activeIndex = skills.findIndex(skill => skill.id === activeId && skill.score != null)
  const active = skills[activeIndex]
  const [pinX, pinY] = active ? point(activeIndex, active.score) : []

  return (
    <div className="fingerprint-content">
      <svg
        className="fingerprint"
        viewBox="0 0 390 290"
        role="group"
        onKeyDown={event => { if (event.key === 'Escape') setActiveId(null) }}
        aria-label={`Skill radar. ${skills.map(skill =>
          `${skill.name} ${skill.score ?? skill.status ?? 'unmeasured'}`).join(', ')}`}
      >
        {[25, 50, 75, 100].map(value => (
          <polygon
            key={value}
            points={polygon(skills.map(() => value))}
            fill="none"
            stroke="var(--grid)"
          />
        ))}
        {skills.map((skill, i) => {
          const [x, y] = point(i, 100)
          return (
            <line key={skill.id} x1={centerX} y1={centerY} x2={x} y2={y} stroke="var(--grid)"
              strokeDasharray={skill.score == null ? '3 4' : undefined} />
          )
        })}
        {complete && (
          <polygon
            points={polygon(skills.map(skill => skill.score))}
            fill="var(--brass)"
            fillOpacity=".2"
            stroke="var(--brass)"
            strokeWidth="2"
          />
        )}
        {!complete && skills.map((skill, i) => {
          const next = (i + 1) % skills.length
          if (skill.score == null || skills[next].score == null) return null
          const a = point(i, skill.score).join(',')
          const b = point(next, skills[next].score).join(',')
          return (
            <g key={skill.id}>
              <polygon points={`${centerX},${centerY} ${a} ${b}`} fill="var(--brass)" fillOpacity=".2" />
              <polyline points={`${a} ${b}`} stroke="var(--brass)" strokeWidth="2" />
            </g>
          )
        })}
        {skills.map((skill, i) => {
          const [x, y] = point(i, 116)
          const label = (
            <text
              key={skill.id}
              x={x}
              y={y}
              dominantBaseline="middle"
              textAnchor={Math.abs(x - centerX) < 1 ? 'middle' : x > centerX ? 'start' : 'end'}
              fill={skill.score == null ? 'var(--muted)' : active === skill ? 'var(--brass)' : 'var(--text)'}
              className="radar-label"
              fontWeight={active === skill ? '700' : '500'}
              fontSize="15"
            >
              {skill.axisLabel}
            </text>
          )
          if (skill.score == null) return label
          const [cx, cy] = point(i, skill.score)
          const show = () => setActiveId(skill.id)
          const hide = () => setActiveId(id => id === skill.id ? null : id)
          return (
            <g
              key={skill.id}
              className="radar-pin"
              tabIndex={0}
              role="img"
              aria-label={`${skill.name}, ${skill.score} out of 100`}
              onPointerEnter={event => { if (event.pointerType !== 'touch') show() }}
              onPointerLeave={event => { if (event.pointerType !== 'touch') hide() }}
              onFocus={show}
              onBlur={hide}
              onClick={event => {
                event.currentTarget.focus({ preventScroll: true })
                show()
              }}
            >
              <circle cx={cx} cy={cy} r="3.5" fill="var(--brass)"
                stroke="transparent" strokeWidth="22" vectorEffect="non-scaling-stroke" />
              {label}
            </g>
          )
        })}
        {active && <RadarScore x={pinX} y={pinY} score={active.score} />}
      </svg>
      <ul className="fingerprint-results" aria-label="How skills are measured">
        {skills.map(skill => (
          <li key={skill.id}>
            <strong>{skill.name}</strong>
            {skill.score == null && <span>{skill.status ?? 'Unmeasured'}</span>}
            <p>{skill.description}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Playstyle({ style, sample = false }) {
  const [explain, setExplain] = useState(false)
  const headingId = useId()
  return (
    <section className="panel playstyle-panel" aria-labelledby={headingId}>
      <div className="section-heading">
        <div>
          <h2 id={headingId}>Playstyle{sample && ' · Sample'}</h2>
          <p className="fingerprint-scope">Where your choices tend to land when both options are available. Neither end is better.</p>
        </div>
        <button type="button" className="text-button" aria-expanded={explain} onClick={() => setExplain(!explain)}>
          {explain ? 'Hide definitions' : 'Show definitions'}
        </button>
      </div>
      <ul className="style-scales">
        {STYLE_AXES.map(({ id, left, right, description }) => {
          const value = style[id]?.value
          return (
            <li key={id}>
              <div className="style-labels"><span>{left}</span><span>{right}</span></div>
              {value == null ? <span className="style-missing">Limited evidence</span> : (
                <div className="style-track" role="img" aria-label={`${value}% toward ${right}`}>
                  <span style={{ left: `${value}%` }} />
                </div>
              )}
              {explain && <p>{description}</p>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
