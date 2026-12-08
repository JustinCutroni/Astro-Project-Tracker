import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { defineSecret, defineString } from 'firebase-functions/params'
import { onRequest } from 'firebase-functions/v2/https'
import { createApp } from './app'
import { firestoreStore } from './store'

// The Claude connector, deployed as one Cloud Function named "mcp". See
// functions/README.md for setup.

const ownerUid = defineString('OWNER_UID', {
  description: 'Your user id: Firebase console > Authentication > Users > User UID.',
})
const timeZone = defineString('TIME_ZONE', {
  default: 'America/New_York',
  description: 'Your time zone, for "today" in nights-captured counts.',
})
const passphrase = defineSecret('MCP_PASSPHRASE')
const signingSecret = defineSecret('MCP_SIGNING_SECRET')

initializeApp()
const db = getFirestore()
db.settings({ ignoreUndefinedProperties: true })

function todayIn(zone: string): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date())
}

let handler: ReturnType<typeof createApp> | undefined

export const mcp = onRequest(
  { secrets: [passphrase, signingSecret], cors: false, maxInstances: 2, timeoutSeconds: 60, memory: '256MiB' },
  (req, res) => {
    // Built on first use: secrets and params are only readable at run time.
    handler ??= createApp({
      passphrase: passphrase.value(),
      signingSecret: signingSecret.value(),
      store: firestoreStore(db, ownerUid.value()),
      today: () => todayIn(timeZone.value()),
    })
    return handler(req, res)
  },
)
