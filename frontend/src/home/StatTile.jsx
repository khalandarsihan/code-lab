import Card from '../ui/Card.jsx'

export default function StatTile({ icon, value, label, tone = 'primary' }) {
  return (
    <Card className="stat-tile" padding="md" data-accent={tone}>
      <span className="stat-icon" aria-hidden="true">{icon}</span>
      <div>
        <p className="stat-value">{value}</p>
        <p className="stat-label">{label}</p>
      </div>
    </Card>
  )
}
