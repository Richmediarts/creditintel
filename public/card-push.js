self.addEventListener('push', event => {
  const data = event.data?.json()
  event.waitUntil(self.registration.showNotification(data?.title || 'Card reminders', {
    body: data?.body || 'Review your credit card dates.',
    tag: 'payment-reminder-' + (data?.day || 'test'),
    icon: '/push-192.png'
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow('/budget/credit-cards'))
})
