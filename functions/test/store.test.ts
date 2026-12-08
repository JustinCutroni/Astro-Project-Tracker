import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { firestoreStore } from '../src/store'

// The real Firestore access, against the local emulator (`npm run test:mcp`
// starts it). The server is an admin, so this is what keeps it to one account.

let app: App
let db: Firestore

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run this with `npm run test:mcp`, which starts the emulator.')
  app = initializeApp({ projectId: 'demo-astro-mcp-test' }, 'store-test')
  db = getFirestore(app)
})

afterAll(() => deleteApp(app))

beforeEach(async () => {
  await db.recursiveDelete(db.collection('users'))
})

describe('firestoreStore', () => {
  it("reads and writes only the owner's data, under users/{uid}", async () => {
    await db.doc('users/someone-else/projects/x').set({ id: 'x', target: 'Not yours' })
    const store = firestoreStore(db, 'owner')
    await store.put([{ name: 'projects', doc: { id: 'p1', target: 'M31' } as { id: string } }])

    expect((await db.doc('users/owner/projects/p1').get()).data()).toEqual({ id: 'p1', target: 'M31' })
    expect(await store.all('projects')).toEqual([{ id: 'p1', target: 'M31' }])
    expect(await store.one('projects', 'x')).toBeUndefined()
  })

  it('leaves out undefined fields, also inside nested gear', async () => {
    const store = firestoreStore(db, 'owner')
    await store.put([
      { name: 'sessions', doc: { id: 's1', projectId: 'p1', notes: undefined, gear: { camera: { id: 'c', defaultGain: undefined } } } as { id: string } },
    ])
    expect((await db.doc('users/owner/sessions/s1').get()).data()).toEqual({ id: 's1', projectId: 'p1', gear: { camera: { id: 'c' } } })
  })

  it('finds documents by a field, and refuses ids that would leave the collection', async () => {
    const store = firestoreStore(db, 'owner')
    await store.put([
      { name: 'frames', doc: { id: 'a', sessionId: 's1' } as { id: string } },
      { name: 'frames', doc: { id: 'b', sessionId: 's2' } as { id: string } },
    ])
    expect((await store.where('frames', 'sessionId', 's1')).map((f) => (f as { id: string }).id)).toEqual(['a'])
    expect(await store.one('projects', '../../someone-else/projects/x')).toBeUndefined()
    expect(await store.one('projects', '')).toBeUndefined()
  })

  it('takes the id from the document path when the stored record lacks one', async () => {
    await db.doc('users/owner/projects/p9').set({ target: 'M8' })
    expect(await firestoreStore(db, 'owner').one('projects', 'p9')).toEqual({ id: 'p9', target: 'M8' })
  })
})
