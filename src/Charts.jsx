import { useId, useState } from 'react'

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
              <stop offset="0%" stopColor="#cce997" stopOpacity=".2" />
              <stop offset="100%" stopColor="#cce997" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[20, 80, 142].map(y => (
            <line
              key={y}
              x1="0"
              y1={y}
              x2={width}
              y2={y}
              stroke="#2a302a"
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
            stroke="#d2ed8a"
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
                fill="#d2ed8a"
              />
              {hovered === i && (
                <g>
                  <rect
                    x={Math.min(width - 62, Math.max(0, x - 30))}
                    y={Math.max(0, y - 30)}
                    width="60"
                    height="23"
                    rx="5"
                    fill="#e0f0bf"
                  />
                  <text
                    x={Math.min(width - 32, Math.max(30, x))}
                    y={Math.max(16, y - 14)}
                    textAnchor="middle"
                    fill="#1b241a"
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

export function Fingerprint({ skills }) {
  const centerX = 170
  const centerY = 145
  const radius = 93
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

  return (
    <div className="fingerprint-content">
      <svg
        className="fingerprint"
        viewBox="0 20 340 250"
        role="img"
        aria-label="Skill radar. Marks farther from the center indicate higher scores."
      >
        {[25, 50, 75, 100].map(value => (
          <polygon
            key={value}
            points={polygon(skills.map(() => value))}
            fill="none"
            stroke="#42513c"
          />
        ))}
        {skills.map((skill, i) => {
          const [x, y] = point(i, 100)
          return (
            <line key={skill.id} x1={centerX} y1={centerY} x2={x} y2={y} stroke="#394735" />
          )
        })}
        {complete && (
          <polygon
            points={polygon(skills.map(skill => skill.score))}
            fill="var(--lime)"
            fillOpacity=".2"
            stroke="var(--lime)"
            strokeWidth="2"
          />
        )}
        {skills.map((skill, i) => {
          if (skill.score == null) return null
          const [x, y] = point(i, skill.score)
          return (
            <g key={skill.id}>
              {!complete && <line x1={centerX} y1={centerY} x2={x} y2={y} stroke="var(--lime)" strokeWidth="2" />}
              <circle cx={x} cy={y} r="3.5" fill="var(--lime)" />
            </g>
          )
        })}
        {skills.map((skill, i) => {
          const [x, y] = point(i, 121)
          return (
            <text
              key={skill.id}
              x={x}
              y={y}
              dominantBaseline="middle"
              textAnchor={i === 0 ? 'middle' : x > centerX ? 'start' : 'end'}
              fill="#bdcbb2"
              fontSize="12"
            >
              {skill.axisLabel}
            </text>
          )
        })}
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
