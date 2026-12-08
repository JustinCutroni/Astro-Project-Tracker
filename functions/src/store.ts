import type { Firestore, WriteBatch } from 'firebase-admin/firestore'

// Reads and writes one person's data, at users/{uid}/..., the same place the
// app keeps it. The server signs in as an admin, so it is this file (and the
// owner uid it is given) that keeps it to one account; firestore.rules don't
// apply to admin access.

export type CollectionName =
  | 'projects'
  | 'sessions'
  | 'frames'
  | 'cameras'
  | 'telescopes'
  | 'mounts'
  | 'filters'
  | 'locations'

export interface Store {
  all<T>(name: CollectionName): Promise<T[]>
  where<T>(name: CollectionName, field: string, value: string): Promise<T[]>
  one<T>(name: CollectionName, id: string): Promise<T | undefined>
  // Writes whole documents in one atomic batch, replacing what was there
  // (like the app's putDoc). Undefined fields are left out.
  put(writes: { name: CollectionName; doc: { id: string } }[]): Promise<void>
}

export function firestoreStore(db: Firestore, uid: string): Store {
  const col = (name: CollectionName) => db.collection('users').doc(uid).collection(name)
  // The document id is the source of truth for `id`, in case a stored record
  // is missing its own copy.
  const read = <T>(snap: FirebaseFirestore.QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot) =>
    ({ ...snap.data(), id: snap.id }) as T

  return {
    async all(name) {
      const snap = await col(name).get()
      return snap.docs.map((d) => read(d))
    },
    async where(name, field, value) {
      const snap = await col(name).where(field, '==', value).get()
      return snap.docs.map((d) => read(d))
    },
    async one(name, id) {
      if (!id || id.includes('/')) return undefined
      const snap = await col(name).doc(id).get()
      return snap.exists ? read(snap) : undefined
    },
    async put(writes) {
      if (writes.length === 0) return
      const batch: WriteBatch = db.batch()
      for (const { name, doc } of writes) batch.set(col(name).doc(doc.id), withoutUndefined(doc))
      await batch.commit()
    },
  }
}

function withoutUndefined(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutUndefined)
  if (typeof value !== 'object' || value === null || Object.getPrototypeOf(value) !== Object.prototype) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, withoutUndefined(v)]),
  )
}
