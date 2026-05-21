import { WEBSOCKET_URL } from './env.js'

if (!WEBSOCKET_URL) {
  throw new Error('Forgot to initialze some variables')
}

WebSocket.prototype.init = function () {
  this.channels = new Map()
  this.addEventListener('message', (message) => {
    const { channel, data } = JSON.parse(message.data.toString())
    this.propagate(channel, data)
  })
}

WebSocket.prototype.emit = function (channel, data) {
  if (this.readyState !== WebSocket.OPEN) {
    console.warn('WebSocket emit ignored because socket is not open:', this.readyState, channel)
    return
  }
  this.send(JSON.stringify({ channel, data }))
}

WebSocket.prototype.register = function (channel, callback) {
  this.channels.set(channel, callback)
}

WebSocket.prototype.propagate = function (channel, data) {
  const callback = this.channels.get(channel)
  if (!callback) return
  callback(data)
}

export const createSocket = async () => {
  return new Promise(resolve => {
    const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
    const url = sessionId ? `${WEBSOCKET_URL}?sessionId=${encodeURIComponent(sessionId)}` : WEBSOCKET_URL
    const ws = new WebSocket(url)

    ws.addEventListener('open', async () => {
      ws.init()

      setInterval(function () {
        if (ws.readyState === WebSocket.OPEN) {
          ws.emit('peopleOnline')
        }
      }, 30000)

      resolve(ws)
    })
  })
}
