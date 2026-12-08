import type { CollectionName, Store } from '../src/store'

// An in-memory stand-in for Firestore, so the tools' rules can be tested
// without the emulator. Documents are copied in and out, like a real database.
export function memoryStore(seed: Partial<Record<CollectionName, { id: string }[]>> = {}) {
  const data = new Map<CollectionName, Map<string, unknown>>()
  const col = (name: CollectionName) => {
    if (!data.has(name)) data.set(name, new Map())
    return data.get(name)!
  }
  const copy = <T>(v: unknown) => JSON.parse(JSON.stringify(v)) as T
  for (const [name, docs] of Object.entries(seed)) for (const d of docs ?? []) col(name as CollectionName).set(d.id, copy(d))

  const store: Store & { writes: number; get<T>(name: CollectionName, id: string): T | undefined } = {
    writes: 0,
    async all<T>(name: CollectionName) {
      return [...col(name).values()].map((d) => copy<T>(d))
    },
    async where<T>(name: CollectionName, field: string, value: string) {
      return [...col(name).values()].filter((d) => (d as Record<string, unknown>)[field] === value).map((d) => copy<T>(d))
    },
    async one<T>(name: CollectionName, id: string) {
      const d = col(name).get(id)
      return d === undefined ? undefined : copy<T>(d)
    },
    async put(writes) {
      store.writes += 1
      for (const { name, doc } of writes) col(name).set(doc.id, copy(doc))
    },
    get<T>(name: CollectionName, id: string) {
      const d = col(name).get(id)
      return d === undefined ? undefined : copy<T>(d)
    },
  }
  return store
}
