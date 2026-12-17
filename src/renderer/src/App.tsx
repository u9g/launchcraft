import { useCallback, useEffect, useRef, useState } from 'react'
import { FolderOpen, Play, Plus, Square, Trash2 } from 'lucide-react'
import type { Instance, Progress as ProgressInfo } from '../../preload'
import { NewInstanceDialog } from './NewInstanceDialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

export default function App(): React.JSX.Element {
  const [instances, setInstances] = useState<Instance[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [logs, setLogs] = useState<Record<string, string[]>>({})
  const [progress, setProgress] = useState<Record<string, ProgressInfo | undefined>>({})
  const [username, setUsername] = useState(() => localStorage.username || 'Player')
  const [wizardOpen, setWizardOpen] = useState(false)

  const refresh = useCallback(async (select?: string) => {
    const list = await window.api.list()
    setInstances(list)
    setSelected((cur) => {
      const want = select ?? cur
      return list.some((i) => i.id === want) ? want : (list[0]?.id ?? null)
    })
  }, [])

  useEffect(() => {
    refresh()
    const offs = [
      window.api.on('log', ({ id, line }) => setLogs((l) => ({ ...l, [id]: [...(l[id] ?? []), line] }))),
      window.api.on('progress', ({ id, ...p }) => setProgress((pr) => ({ ...pr, [id]: p }))),
      window.api.on('state', ({ id, running }) => {
        setProgress((pr) => ({ ...pr, [id]: undefined }))
        setInstances((list) => list.map((i) => (i.id === id ? { ...i, running } : i)))
      })
    ]
    return () => offs.forEach((off) => off())
  }, [refresh])

  const instance = instances.find((i) => i.id === selected)

  return (
    <div className="flex h-screen">
      <aside className="flex w-60 flex-col border-r bg-sidebar text-sidebar-foreground">
        <div className="flex items-center justify-between p-3">
          <span className="font-semibold">Instances</span>
          <Button size="icon" variant="outline" title="New instance" onClick={() => setWizardOpen(true)}>
            <Plus />
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-0.5 px-2">
            {instances.map((i) => (
              <button
                key={i.id}
                onClick={() => setSelected(i.id)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-sidebar-accent',
                  i.id === selected && 'bg-sidebar-accent text-sidebar-accent-foreground'
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {i.running && <span className="size-2 shrink-0 rounded-full bg-green-500" />}
                  <span className="truncate">{i.name}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{i.version}</span>
              </button>
            ))}
          </div>
        </ScrollArea>
        <div className="flex flex-col gap-2 border-t p-3">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            spellCheck={false}
            value={username}
            onChange={(e) => {
              setUsername(e.target.value)
              localStorage.username = e.target.value
            }}
          />
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col gap-4 p-6">
        {instance ? (
          <InstanceView
            key={instance.id}
            instance={instance}
            log={logs[instance.id] ?? []}
            progress={progress[instance.id]}
            onLaunch={() => {
              setLogs((l) => ({ ...l, [instance.id]: [] }))
              setProgress((pr) => ({ ...pr, [instance.id]: { stage: 'Starting', done: 0, total: 0 } }))
              window.api.launch(instance.id, username || 'Player')
            }}
            onDelete={async () => {
              if (instance.running) await window.api.kill(instance.id)
              await window.api.remove(instance.id)
              refresh()
            }}
          />
        ) : (
          <div className="m-auto flex flex-col items-center gap-3 text-muted-foreground">
            <p>No instances yet.</p>
            <Button onClick={() => setWizardOpen(true)}>
              <Plus /> New instance
            </Button>
          </div>
        )}
      </main>

      <NewInstanceDialog open={wizardOpen} onOpenChange={setWizardOpen} onCreated={(id) => refresh(id)} />
    </div>
  )
}

function InstanceView({
  instance,
  log,
  progress,
  onLaunch,
  onDelete
}: {
  instance: Instance
  log: string[]
  progress?: ProgressInfo
  onLaunch: () => void
  onDelete: () => void
}): React.JSX.Element {
  const logRef = useRef<HTMLPreElement>(null)
  const stick = useRef(true)

  useEffect(() => {
    const el = logRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [log])

  return (
    <>
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold">{instance.name}</h1>
        <Badge variant="secondary">Minecraft {instance.version}</Badge>
      </div>
      <div className="flex gap-2">
        {instance.running ? (
          <Button variant="destructive" onClick={() => window.api.kill(instance.id)}>
            <Square /> Kill
          </Button>
        ) : (
          <Button disabled={!!progress} onClick={onLaunch}>
            <Play /> {progress ? 'Preparing…' : 'Launch'}
          </Button>
        )}
        <Button variant="outline" onClick={() => window.api.folder(instance.id)}>
          <FolderOpen /> Open folder
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline">
              <Trash2 /> Delete
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{instance.name}”?</AlertDialogTitle>
              <AlertDialogDescription>Its worlds and settings will be lost.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onDelete}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {progress && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            {progress.stage}
            {progress.total > 0 && ` (${progress.done}/${progress.total})`}
          </p>
          <Progress value={progress.total ? (progress.done / progress.total) * 100 : null} />
        </div>
      )}
      <pre
        ref={logRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 20
        }}
        className="min-h-0 flex-1 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap"
      >
        {log.join('\n')}
      </pre>
    </>
  )
}
