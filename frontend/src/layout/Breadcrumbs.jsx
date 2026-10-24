import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

/** items: [{ label, to? }]. The last one is the current page and is not a link. */
export default function Breadcrumbs({ items }) {
  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      <ol>
        {items.map((item, i) => {
          const last = i === items.length - 1
          return (
            <li key={`${item.label}-${i}`}>
              {last || !item.to ? <span aria-current={last ? 'page' : undefined}>{item.label}</span> : <Link to={item.to}>{item.label}</Link>}
              {!last && <ChevronRight size={14} aria-hidden="true" className="ds-icon-flip" />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
