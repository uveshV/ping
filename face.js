export async function setupFaceFilter(rawStream, videoRawLocal, canvasElement) {
  let activeFilter = 'none'
  const ctx = canvasElement.getContext('2d')

  videoRawLocal.srcObject = rawStream
  await videoRawLocal.play()

  canvasElement.width = videoRawLocal.videoWidth || 640
  canvasElement.height = videoRawLocal.videoHeight || 480

  let latestLandmarks = null
  let animationId = null

  function onResults(results) {
    if (
      activeFilter === 'none' ||
      !results.multiFaceLandmarks ||
      results.multiFaceLandmarks.length === 0
    ) {
      latestLandmarks = null
      return
    }

    latestLandmarks = results.multiFaceLandmarks
  }

  function applyAnonymousMask(ctx, landmarks, w, h) {
    const silhouette = window.FACEMESH_FACE_OVAL || []

    if (
      silhouette.length === 0 ||
      !silhouette[0] ||
      !landmarks[silhouette[0][0]]
    ) return

    ctx.fillStyle = '#f2f2f2'
    ctx.beginPath()
    ctx.moveTo(
      landmarks[silhouette[0][0]].x * w,
      landmarks[silhouette[0][0]].y * h
    )

    for (let i = 1; i < silhouette.length; i++) {
      if (silhouette[i] && landmarks[silhouette[i][0]]) {
        ctx.lineTo(
          landmarks[silhouette[i][0]].x * w,
          landmarks[silhouette[i][0]].y * h
        )
      }
    }

    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = '#000'

    const leftEye = landmarks[468] || landmarks[130]
    const rightEye = landmarks[473] || landmarks[359]

    if (leftEye) {
      ctx.beginPath()
      ctx.arc(leftEye.x * w, leftEye.y * h, 15, 0, Math.PI * 2)
      ctx.fill()
    }

    if (rightEye) {
      ctx.beginPath()
      ctx.arc(rightEye.x * w, rightEye.y * h, 15, 0, Math.PI * 2)
      ctx.fill()
    }

    const mouth = landmarks[13]

    if (mouth) {
      ctx.beginPath()
      ctx.moveTo((mouth.x * w) - 30, mouth.y * h)
      ctx.lineTo((mouth.x * w) + 30, mouth.y * h)
      ctx.lineWidth = 4
      ctx.strokeStyle = '#000'
      ctx.stroke()
    }
  }

  const FACE_OVAL_FALLBACK = [
    [10, 338], [338, 297], [297, 332], [332, 284], [284, 251], [251, 389],
    [389, 356], [356, 454], [454, 323], [323, 361], [361, 288], [288, 397],
    [397, 365], [365, 379], [379, 400], [400, 152], [152, 148], [148, 176],
    [176, 149], [149, 150], [150, 136], [136, 172], [172, 58], [58, 132],
    [132, 93], [93, 234], [234, 127], [127, 162], [162, 21], [21, 54],
    [54, 103], [103, 67], [67, 109], [109, 10]
  ]

  function getFaceOvalPath(landmarks, w, h) {
    const silhouette = window.FACEMESH_FACE_OVAL || FACE_OVAL_FALLBACK
    const points = []
    for (let i = 0; i < silhouette.length; i++) {
      const entry = silhouette[i]
      const idx = Array.isArray(entry) ? entry[0] : entry
      const lm = landmarks[idx]
      if (lm) {
        points.push({ x: lm.x * w, y: lm.y * h })
      }
    }
    return points
  }

  function applyAnonymousOvalMask(ctx, landmarks, w, h) {
    const points = getFaceOvalPath(landmarks, w, h)
    if (points.length < 3) return

    const centroid = points.reduce((sum, p) => ({ x: sum.x + p.x, y: sum.y + p.y }), { x: 0, y: 0 })
    centroid.x /= points.length
    centroid.y /= points.length

    const bounds = points.reduce((b, p) => ({
      minX: Math.min(b.minX, p.x),
      minY: Math.min(b.minY, p.y),
      maxX: Math.max(b.maxX, p.x),
      maxY: Math.max(b.maxY, p.y)
    }), {
      minX: Infinity,
      minY: Infinity,
      maxX: -Infinity,
      maxY: -Infinity
    })

    const scale = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1) * 1.08
    const localPoints = points.map((point) => ({ x: point.x - centroid.x, y: point.y - centroid.y }))

    ctx.save()
    ctx.translate(centroid.x, centroid.y)
    ctx.rotate(Math.atan2((landmarks[473]?.y - landmarks[468]?.y || 0) * h, (landmarks[473]?.x - landmarks[468]?.x || 0) * w))
    ctx.scale(scale / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1), scale / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1))

    ctx.beginPath()
    ctx.moveTo(localPoints[0].x, localPoints[0].y)
    for (let i = 1; i < localPoints.length; i++) {
      ctx.lineTo(localPoints[i].x, localPoints[i].y)
    }
    ctx.closePath()

    const maskGrad = ctx.createRadialGradient(0, -scale * 0.05, scale * 0.08, 0, 0, scale * 0.65)
    maskGrad.addColorStop(0, 'rgba(250,250,250,0.98)')
    maskGrad.addColorStop(0.7, 'rgba(236,236,236,0.94)')
    maskGrad.addColorStop(1, 'rgba(216,216,216,0.9)')
    ctx.fillStyle = maskGrad
    ctx.fill()

    ctx.strokeStyle = 'rgba(30,30,30,0.45)'
    ctx.lineWidth = Math.max(1, scale * 0.01)
    ctx.stroke()

    const leftEye = landmarks[468] || landmarks[130]
    const rightEye = landmarks[473] || landmarks[359]
    const eyeRadius = scale * 0.08
    ctx.fillStyle = '#111'

    if (leftEye) {
      const lx = (leftEye.x * w - centroid.x) * (scale / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1))
      const ly = (leftEye.y * h - centroid.y) * (scale / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1))
      ctx.beginPath()
      ctx.ellipse(lx, ly, eyeRadius, eyeRadius * 0.55, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    if (rightEye) {
      const rx = (rightEye.x * w - centroid.x) * (scale / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1))
      const ry = (rightEye.y * h - centroid.y) * (scale / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1))
      ctx.beginPath()
      ctx.ellipse(rx, ry, eyeRadius, eyeRadius * 0.55, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    const mouth = landmarks[13]
    if (mouth) {
      const mx = (mouth.x * w - centroid.x) * (scale / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1))
      const my = (mouth.y * h - centroid.y) * (scale / Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1))
      ctx.strokeStyle = '#111'
      ctx.lineWidth = Math.max(2, scale * 0.02)
      ctx.beginPath()
      ctx.moveTo(mx - scale * 0.08, my)
      ctx.quadraticCurveTo(mx, my + scale * 0.04, mx + scale * 0.08, my)
      ctx.stroke()
    }

    ctx.restore()
  }

  let faceMesh = null

  if (window.FaceMesh) {
    faceMesh = new window.FaceMesh({
      locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
      }
    })

    faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: false,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.7
    })

    faceMesh.onResults(onResults)
  }

  let isProcessing = false
  let lastProcessTime = 0
  let lastVideoTime = -1

  async function processVideo() {
    if (
      !videoRawLocal ||
      videoRawLocal.paused ||
      videoRawLocal.ended
    ) {
      animationId = requestAnimationFrame(processVideo)
      return
    }

    if (activeFilter === 'none') {
      return
    }

    if (
      canvasElement.width !== videoRawLocal.videoWidth &&
      videoRawLocal.videoWidth > 0
    ) {
      canvasElement.width = videoRawLocal.videoWidth
      canvasElement.height = videoRawLocal.videoHeight
    }

    ctx.clearRect(
      0,
      0,
      canvasElement.width,
      canvasElement.height
    )

    ctx.drawImage(
      videoRawLocal,
      0,
      0,
      canvasElement.width,
      canvasElement.height
    )

    if (latestLandmarks && latestLandmarks.length > 0) {
      try {
        for (const landmarks of latestLandmarks) {
          if (activeFilter === 'anonymous') {
            applyAnonymousMask(
              ctx,
              landmarks,
              canvasElement.width,
              canvasElement.height
            )
          } else if (activeFilter === 'anonymousOval') {
            applyAnonymousOvalMask(
              ctx,
              landmarks,
              canvasElement.width,
              canvasElement.height
            )
          }
        }
      } catch (e) {
        console.error('Face filter error:', e)
      }
    }

    const now = performance.now()

    if (
      faceMesh &&
      !isProcessing &&
      videoRawLocal.currentTime !== lastVideoTime &&
      (now - lastProcessTime) > 100
    ) {
      lastVideoTime = videoRawLocal.currentTime
      lastProcessTime = now
      isProcessing = true

      faceMesh.send({
        image: videoRawLocal
      }).catch(console.error).finally(() => {
        isProcessing = false
      })
    }

    animationId = requestAnimationFrame(processVideo)
  }

  function startFilterLoop() {
    if (!animationId) {
      processVideo()
    }
  }

  function stopFilterLoop() {
    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = null
    }
  }

  return {
    filteredStream: canvasElement.captureStream(15),

    setFilterType: (type) => {
      activeFilter = type

      if (type !== 'none') {
        document.body.classList.add('filter-active')

        if (
          videoRawLocal &&
          videoRawLocal.readyState >= 2
        ) {
          ctx.drawImage(
            videoRawLocal,
            0,
            0,
            canvasElement.width,
            canvasElement.height
          )
        }

        startFilterLoop()
      } else {
        document.body.classList.remove('filter-active')
        stopFilterLoop()
      }
    }
  }
}
