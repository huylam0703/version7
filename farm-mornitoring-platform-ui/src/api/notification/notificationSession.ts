export function hasNotificationSession(userId: string, role?: string) {
  const storage = localStorage.getItem('token') ? localStorage : sessionStorage
  if (!storage.getItem('token')) return false
  try {
    const user: unknown = JSON.parse(storage.getItem('user') ?? 'null')
    return typeof user === 'object' && user !== null && 'userId' in user &&
      user.userId === userId && (!role || ('role' in user && user.role === role))
  } catch {
    return false
  }
}
