import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, Terminal, FolderOpen, Package, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react'
import type { Account, Instance, Progress as ProgressInfo } from '../../preload'
import { AccountPanel } from './AccountPanel'
import { ModsDialog } from './ModsDialog'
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
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

export default function App(): React.JSX.Element {
  const [instances, setInstances] = useState<Instance[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [logs, setLogs] = useState<Record<string, string[]>>({})
  const [progress, setProgress] = useState<Record<string, ProgressInfo | undefined>>({})
  const [account, setAccount] = useState<Account | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [modsOpen, setModsOpen] = useState(false)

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
      <aside className="flex w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
        <div className={cn(
          'flex items-center justify-between px-5 py-5',
          window.api.isMac && 'window-drag pl-24'
        )}>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Instances</h2>
          <Button size="icon" variant="outline" title="New instance" onClick={() => setWizardOpen(true)}>
            <Plus />
          </Button>
        </div>
        <div className="overflow-y-auto overscroll-contain min-h-0 flex-1">
          <div className="flex flex-col gap-1 px-3">
            {instances.map((i) => (
              <button
                key={i.id}
                aria-pressed={i.id === selected}
                onClick={() => setSelected(i.id)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-xl p-3 text-left text-sm transition-colors hover:bg-muted',
                  i.id === selected && 'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent'
                )}
              >
                <Box className="size-5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-5 font-medium tracking-tight">{i.name}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                    {i.version}
                    {i.loader && ' · Fabric'}
                  </span>
                </span>
                {i.running && <span title="Running" className="size-2 shrink-0 rounded-full bg-primary" />}
              </button>
            ))}
          </div>
        </div>
        <AccountPanel account={account} onAccountChange={setAccount} />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col gap-5 overflow-auto p-6">
        {instance ? (
          <InstanceView
            key={instance.id}
            instance={instance}
            log={logs[instance.id] ?? []}
            progress={progress[instance.id]}
            signedIn={!!account}
            onMods={() => setModsOpen(true)}
            onRename={async (name) => {
              await window.api.rename(instance.id, name)
              setInstances((list) => list.map((i) => (i.id === instance.id ? { ...i, name } : i)))
            }}
            onLaunch={() => {
              setLogs((l) => ({ ...l, [instance.id]: [] }))
              setProgress((pr) => ({ ...pr, [instance.id]: { stage: 'Starting', done: 0, total: 0 } }))
              window.api.launch(instance.id)
            }}
            onDelete={async () => {
              await window.api.remove(instance.id)
              refresh()
            }}
          />
        ) : (
          <div className="landscape my-auto flex min-h-56 flex-col items-start justify-center gap-3 rounded-2xl border p-7">
            <h1 className="text-2xl font-semibold tracking-tight">Your first instance</h1>
            <p className="max-w-60 text-sm text-secondary-foreground">Choose a Minecraft version and give it a name to get started.</p>
            <Button size="lg" className="mt-2" onClick={() => setWizardOpen(true)}>
              <Plus /> New instance
            </Button>
          </div>
        )}
      </main>

      <NewInstanceDialog
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        onCreated={async (id, loader) => {
          await refresh(id)
          // pick mods right away; they can also be added later from the instance
          if (loader === 'fabric') setModsOpen(true)
        }}
      />
      {instance?.loader && (
        <ModsDialog
          instance={instance}
          open={modsOpen}
          onOpenChange={setModsOpen}
          onModsChange={(mods) => setInstances((list) => list.map((i) => (i.id === instance.id ? { ...i, mods } : i)))}
        />
      )}
    </div>
  )
}

function InstanceView({
  instance,
  log,
  progress,
  signedIn,
  onMods,
  onRename,
  onLaunch,
  onDelete
}: {
  instance: Instance
  log: string[]
  progress?: ProgressInfo
  signedIn: boolean
  onMods: () => void
  onRename: (name: string) => Promise<void>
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
      <header className="landscape flex min-h-40 shrink-0 flex-col items-start justify-center gap-2 rounded-2xl border p-6">
        <div className="flex gap-1.5">
          <Badge variant="secondary">Minecraft {instance.version}</Badge>
          {instance.loader && <Badge variant="secondary">Fabric {instance.loader.version}</Badge>}
        </div>
        <InstanceName name={instance.name} onRename={onRename} />
      </header>
      <div className="flex flex-wrap items-center gap-2">
        {instance.running || progress ? (
          <Button variant="destructive" onClick={() => window.api.kill(instance.id)}>
            <Square /> {instance.running ? 'Kill' : 'Cancel'}
          </Button>
        ) : (
          <Button
            size="lg"
            className="w-28 font-semibold"
            disabled={!signedIn}
            title={signedIn ? undefined : 'Sign in with Microsoft to play'}
            onClick={onLaunch}
          >
            <Play fill="currentColor" /> Launch
          </Button>
        )}
        {instance.loader && (
          <Button variant="outline" onClick={onMods}>
            <Package /> Mods{instance.mods.length > 0 && ` (${instance.mods.length})`}
          </Button>
        )}
        <Button variant="outline" onClick={() => window.api.folder(instance.id)}>
          <FolderOpen /> Open folder
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" className="ml-auto text-muted-foreground hover:text-destructive">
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
      {!signedIn && !instance.running && !progress && (
        <p className="-mt-2 text-sm text-muted-foreground">Sign in with Microsoft to launch this instance.</p>
      )}
      {progress && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            {progress.stage}
            {progress.total > 0 && ` (${progress.done}/${progress.total})`}
          </p>
          <Progress value={progress.total ? (progress.done / progress.total) * 100 : null} />
        </div>
      )}
      <section className="flex min-h-32 flex-1 flex-col overflow-hidden rounded-xl border bg-sidebar">
        <h2 className="flex items-center gap-2 border-b bg-card px-4 py-3 text-sm font-medium">
          <Terminal className="size-4 text-primary" /> Game console
          <span className="ml-auto text-xs text-muted-foreground">
            {instance.running ? 'Running' : progress ? 'Launching' : 'Idle'}
          </span>
        </h2>
        <pre
          ref={logRef}
          onScroll={(e) => {
            const el = e.currentTarget
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 20
          }}
          className="min-h-0 flex-1 overflow-auto overscroll-contain p-4 font-mono wrap-anywhere text-xs leading-relaxed whitespace-pre-wrap text-sidebar-foreground"
        >
          {log.length ? log.join('\n') : <span className="text-muted-foreground">Waiting for game output…</span>}
        </pre>
      </section>
    </>
  )
}

// the instance name: click to rename, enter or leaving the field saves, escape cancels
function InstanceName({ name, onRename }: { name: string; onRename: (name: string) => Promise<void> }): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  // escape unmounts the field, which can still fire its blur: that blur must not save
  const cancelled = useRef(false)
  const save = (): void => {
    if (cancelled.current) return
    const next = draft?.trim()
    setDraft(null)
    if (next && next !== name) void onRename(next)
  }
  return draft === null ? (
    <button
      onClick={() => {
        cancelled.current = false
        setDraft(name)
      }}
      title="Rename" className="group flex max-w-full items-center gap-2 text-left">
      <h1 className="truncate text-3xl font-semibold tracking-tight">{name}</h1>
      <Pencil className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  ) : (
    <input
      autoFocus
      aria-label="Instance name"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
        if (e.key === 'Escape') {
          cancelled.current = true
          setDraft(null)
        }
      }}
      className="w-full max-w-xl rounded-lg border bg-background/60 px-2 text-3xl font-semibold tracking-tight outline-none focus:ring-2 focus:ring-ring"
    />
  )
}
