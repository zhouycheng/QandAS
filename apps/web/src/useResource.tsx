import { useEffect, useState } from 'react'
import { LoaderCircle, RefreshCw } from 'lucide-react'

export function useResource<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{key: string; value?: T; error?: string}>()
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    setState(undefined)
    load(controller.signal).then(value => {
      if (!controller.signal.aborted) setState({key, value})
    }, error => {
      if (!controller.signal.aborted) setState({key, error: error.message || '加载失败，请重试'})
    })
    return () => controller.abort()
  }, [key, version])
  return { ...(state?.key === key && state), retry: () => setVersion(v => v + 1) }
}
export function Status({ error, retry }: { error?: string; retry: () => void }) {
  return <div className="status" role="status">{error ? <>{error}<button onClick={retry} className="btn"><RefreshCw size={16}/>重试</button></> :
    <><LoaderCircle size={21} className="spin" />正在加载…</>}</div>
}
