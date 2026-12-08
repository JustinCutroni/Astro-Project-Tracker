// The one page a person ever sees from this server: asked once, when the
// connector is added in Claude. Every value placed in it is escaped.

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface AuthorizeForm {
  params: Record<string, string> // the OAuth request, carried through as hidden fields
  redirectHost: string // where the code will be sent, shown so you can check it
  error?: string
}

export function authorizePage({ params, redirectHost, error }: AuthorizeForm): string {
  const hidden = Object.entries(params)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join('\n      ')
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>Connect Astro Project Tracker</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b0d12; color: #e8eaf0; display: grid; place-items: center; min-height: 100vh; margin: 0; }
    form { background: #161a22; padding: 2rem; border-radius: 12px; width: min(380px, 90vw); box-sizing: border-box; }
    h1 { font-size: 1.25rem; margin-top: 0; }
    p { color: #aab0bf; line-height: 1.4; }
    input[type=password] { width: 100%; box-sizing: border-box; padding: .7rem; border-radius: 8px; border: 1px solid #333a48; background: #0b0d12; color: inherit; font-size: 1rem; }
    button { margin-top: 1rem; width: 100%; padding: .7rem; border: 0; border-radius: 8px; background: #4f7cff; color: white; font-size: 1rem; cursor: pointer; }
    .error { color: #ff8080; }
    strong { color: #e8eaf0; }
  </style>
</head>
<body>
  <form method="post" action="authorize">
    <h1>Connect Astro Project Tracker</h1>
    <p>This lets Claude read and change your projects, sessions and frame batches. You'll return to <strong>${escapeHtml(redirectHost)}</strong>.</p>
    ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
    <label for="passphrase">Your connector passphrase</label>
    <input type="password" id="passphrase" name="passphrase" autocomplete="current-password" required autofocus>
    ${hidden}
    <button type="submit">Allow</button>
  </form>
</body>
</html>`
}

export function errorPage(message: string): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Can't connect</title></head>
<body style="font-family: system-ui, sans-serif; padding: 2rem"><h1>Can't connect</h1><p>${escapeHtml(message)}</p></body></html>`
}
