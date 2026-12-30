// Resolves or rejects with a promise, unless it outlives timeoutMs. The timer is cleared as soon as
// the promise settles, and a value or failure that arrives after the deadline is ignored.
export const withTimeout = (promise, timeoutMs, error = () => new Error('Timed out')) => {
  let timer = null
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(error()), timeoutMs)
  })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}
