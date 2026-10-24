import { useEffect } from 'react'

/** Sets the browser tab title: "Courses · Code Lab". */
export function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · Code Lab` : 'Code Lab'
  }, [title])
}
