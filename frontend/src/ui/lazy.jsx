import { Component, Suspense, use } from 'react'
import { useTranslation } from 'react-i18next'
import ErrorState from './ErrorState.jsx'
import Skeleton from './Skeleton.jsx'

/**
 * A component whose code is fetched the first time it is shown (Vite turns the import() into a separate file).
 * `Lazy.preload()` fetches it ahead of time (tests do this, so a component renders at once); after that it renders
 * without any waiting. Show it inside <LazyBoundary>.
 */
export function lazyComponent(load) {
  let promise = null
  let Loaded = null
  // A failed fetch stays failed (so the error reaches <LazyBoundary>) until the person asks to try again: `retryLoad` clears it.
  const preload = () =>
    (promise ??= load().then(
      (m) => (Loaded = m.default ?? m),
      (e) => {
        throw Object.assign(e instanceof Error ? e : new Error(String(e)), { retryLoad: () => { promise = null } })
      },
    ))
  function Lazy(props) {
    if (!Loaded) use(preload())
    return <Loaded {...props} />
  }
  Lazy.preload = preload
  return Lazy
}

/** A calm placeholder the size of a workspace while its code arrives. */
export function WorkspaceSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="workspace lazy-skeleton" role="status" aria-busy="true" aria-label={t('common.loading')}>
      <Skeleton height={36} radius="10px" />
      <Skeleton height={220} radius="14px" />
      <Skeleton width="60%" height={20} />
    </div>
  )
}

class Boundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) {
    return { error }
  }
  render() {
    if (this.state.error) return <Failed error={this.state.error} onRetry={() => {
        this.state.error.retryLoad?.()
        this.setState({ error: null })
      }} />
    return this.props.children
  }
}

function Failed({ error, onRetry }) {
  const { t } = useTranslation()
  return (
    <div className="workspace">
      <ErrorState title={t('ui.couldNotLoad')} message={error?.message ?? ''} onRetry={onRetry} />
    </div>
  )
}

/** Loading placeholder while a lazy part arrives, and a "Try again" if it could not be fetched (offline). */
export function LazyBoundary({ children, fallback = <WorkspaceSkeleton /> }) {
  return (
    <Boundary>
      <Suspense fallback={fallback}>{children}</Suspense>
    </Boundary>
  )
}
