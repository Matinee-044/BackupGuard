
import { useLanguage } from '../i18n/language-context'

export default function StatCard({
  title,
  value,
  description,
  icon: Icon,
  color
}) {
  const { localizeTree } = useLanguage()

  return localizeTree(
    <div className="stat-card">

      <div className="stat-card-top">
        <span>{title}</span>

        <div className={`stat-card-icon ${color}`}>
          <Icon size={21} />
        </div>
      </div>

      <h3>{value}</h3>

      <p>{description}</p>

    </div>
  )
}
