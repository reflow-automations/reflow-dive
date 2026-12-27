/** Goes on by itself as soon as the computer answers again. */
async function look() {
  const reply = await fetch('/me', { signal: AbortSignal.timeout(5000) }).catch(() => null)
  if (reply && reply.status < 500) location.replace('/')
}
document.getElementById('again').addEventListener('click', () => location.replace('/'))
setInterval(look, 6000)
