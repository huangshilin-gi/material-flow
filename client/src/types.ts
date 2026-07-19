export type Role = 'user' | 'assistant'

export type StepStatus = 'running' | 'completed' | 'warning' | 'error'

export type Message = {
  id: string
  role: Role
  content: string
}

export type SnapshotRecord = {
  title: string
  content: string
  metadata: Record<string, unknown>
}

export type Snapshot = {
  id: string
  node: string
  step: string
  tool?: string
  status: StepStatus
  result?: string
  records?: SnapshotRecord[]
}

export type Source = {
  content: string
  metadata: Record<string, unknown>
}

export type StreamEvent =
  | ({ type: 'snapshot' } & Snapshot)
  | { type: 'token'; content: string }
  | { type: 'done'; sources: Source[] }
  | { type: 'error'; message: string }
