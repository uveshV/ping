// Advanced Face Filter with proper MediaPipe Face Mesh tracking
export async function setupFaceFilter(rawStream, videoRawLocal, canvasElement) {
  let activeFilter = 'none'
  const ctx = canvasElement.getContext('2d', { willReadFrequently: false })

  videoRawLocal.srcObject = rawStream
  videoRawLocal.play().catch((e) => console.error('videoRawLocal play error:', e))

  // Set canvas to match video resolution
  const updateCanvasSize = () => {
    if (videoRawLocal.videoWidth && videoRawLocal.videoHeight) {
      canvasElement.width = videoRawLocal.videoWidth
      canvasElement.height = videoRawLocal.videoHeight
    }
  }
  updateCanvasSize()

  let latestLandmarks = null
  let animationId = null
  let isRunning = false
  let faceTexture = new Image()
  let textureLoaded = false

  faceTexture.onload = () => {
    textureLoaded = true
  }
  faceTexture.onerror = () => {
    textureLoaded = false
  }
  faceTexture.crossOrigin = 'anonymous'
  faceTexture.src = '/favicon/filter1.png'

  // Face tracking state for smooth movement
  let lastFacePosition = { x: 0, y: 0, scale: 1, angle: 0 }
  const SMOOTHING = 0.35

  const FACE_OVAL_FALLBACK = [
    [10, 338], [338, 297], [297, 332], [332, 284], [284, 251], [251, 389],
    [389, 356], [356, 454], [454, 323], [323, 361], [361, 288], [288, 397],
    [397, 365], [365, 379], [379, 400], [400, 152], [152, 148], [148, 176],
    [176, 149], [149, 150], [150, 136], [136, 172], [172, 58], [58, 132],
    [132, 93], [93, 234], [234, 127], [127, 162], [162, 21], [21, 54],
    [54, 103], [103, 67], [67, 109], [109, 10]
  ]

  // Calculate face rotation angle from eye landmarks
  function getFaceAngle(landmarks, w, h) {
    const le = landmarks[468] || landmarks[33]
    const re = landmarks[473] || landmarks[263]
    if (!le || !re) return 0
    return Math.atan2((re.y - le.y) * h, (re.x - le.x) * w)
  }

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

  // Get face bounding box from landmarks
  function getFaceBounds(landmarks, w, h) {
    if (!landmarks || landmarks.length === 0) return null
    
    let minX = 1, maxX = 0, minY = 1, maxY = 0
    
    // Use key face points for bounding box
    const facePoints = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 400, 148, 176, 149, 150, 169, 170, 171, 175, 396, 369, 395, 394, 364, 365, 397, 288, 361, 323, 454, 356, 389, 251, 284, 332, 338, 10, 109, 67, 103, 54, 21, 162, 127]
    
    for (const idx of facePoints) {
      if (landmarks[idx]) {
        minX = Math.min(minX, landmarks[idx].x)
        maxX = Math.max(maxX, landmarks[idx].x)
        minY = Math.min(minY, landmarks[idx].y)
        maxY = Math.max(maxY, landmarks[idx].y)
      }
    }
    
    return {
      x: minX * w,
      y: minY * h,
      width: (maxX - minX) * w,
      height: (maxY - minY) * h,
      centerX: ((minX + maxX) / 2) * w,
      centerY: ((minY + maxY) / 2) * h
    }
  }

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

  // Smooth face position for natural movement
  function smoothFacePosition(newPos) {
    const angleDelta = ((newPos.angle - lastFacePosition.angle + Math.PI) % (2 * Math.PI)) - Math.PI
    lastFacePosition.x += (newPos.x - lastFacePosition.x) * SMOOTHING
    lastFacePosition.y += (newPos.y - lastFacePosition.y) * SMOOTHING
    lastFacePosition.scale += (newPos.scale - lastFacePosition.scale) * SMOOTHING
    lastFacePosition.angle += angleDelta * SMOOTHING
    return lastFacePosition
  }

  function getHeadYaw(landmarks) {
    const le = landmarks[468] || landmarks[33]
    const re = landmarks[473] || landmarks[263]
    if (!le || !re) return 0
    const centerX = (le.x + re.x) / 2
    return clamp((centerX - 0.5) * 2, -0.24, 0.24)
  }

  function smoothSilhouette(points) {
    const len = points.length
    return points.map((point, index) => {
      const prev = points[(index + len - 1) % len]
      const next = points[(index + 1) % len]
      return {
        x: (prev.x + point.x + next.x) / 3,
        y: (prev.y + point.y + next.y) / 3
      }
    })
  }

  function getFaceOvalPoints(landmarks, w, h) {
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
    const points = smoothSilhouette(getFaceOvalPoints(landmarks, w, h))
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

    const faceSpan = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1)
    const faceScale = faceSpan * 1.08
    const angle = getFaceAngle(landmarks, w, h)
    const yaw = getHeadYaw(landmarks)
    const perspectiveX = 1 - Math.abs(yaw) * 0.08
    const perspectiveY = 1 + Math.abs(yaw) * 0.04
    const smoothed = smoothFacePosition({ x: centroid.x, y: centroid.y, scale: faceScale, angle })
    const scaleFactor = smoothed.scale / faceSpan

    ctx.save()
    ctx.translate(smoothed.x, smoothed.y)
    ctx.rotate(smoothed.angle)
    ctx.scale(perspectiveX, perspectiveY)

    const localPoints = points.map((point) => ({
      x: (point.x - centroid.x) * scaleFactor,
      y: (point.y - centroid.y) * scaleFactor
    }))

    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(localPoints[0].x, localPoints[0].y)
    for (let i = 1; i <= localPoints.length; i++) {
      const current = localPoints[i % localPoints.length]
      const previous = localPoints[(i - 1) % localPoints.length]
      const mid = {
        x: (previous.x + current.x) * 0.5,
        y: (previous.y + current.y) * 0.5
      }
      ctx.quadraticCurveTo(previous.x, previous.y, mid.x, mid.y)
    }
    ctx.closePath()

    ctx.shadowColor = 'rgba(0,0,0,0.18)'
    ctx.shadowBlur = smoothed.scale * 0.02
    ctx.shadowOffsetY = smoothed.scale * 0.01

    const maskGradient = ctx.createRadialGradient(0, -smoothed.scale * 0.08, smoothed.scale * 0.08, 0, 0, smoothed.scale * 0.7)
    maskGradient.addColorStop(0, 'rgba(255,255,255,0.98)')
    maskGradient.addColorStop(0.5, 'rgba(238,238,238,0.96)')
    maskGradient.addColorStop(1, 'rgba(210,210,210,0.92)')
    ctx.fillStyle = maskGradient
    ctx.fill()

    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    ctx.strokeStyle = 'rgba(38,38,38,0.32)'
    ctx.lineWidth = Math.max(1.2, smoothed.scale * 0.012)
    ctx.stroke()

    const topLight = ctx.createRadialGradient(-smoothed.scale * 0.08, -smoothed.scale * 0.24, 0, 0, 0, smoothed.scale * 0.5)
    topLight.addColorStop(0, 'rgba(255,255,255,0.28)')
    topLight.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = topLight
    ctx.fill()

    const leftShadow = ctx.createRadialGradient(-smoothed.scale * 0.25, smoothed.scale * 0.05, 0, -smoothed.scale * 0.25, smoothed.scale * 0.05, smoothed.scale * 0.38)
    leftShadow.addColorStop(0, 'rgba(0,0,0,0.08)')
    leftShadow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = leftShadow
    ctx.fill()

    const rightShadow = ctx.createRadialGradient(smoothed.scale * 0.25, smoothed.scale * 0.05, 0, smoothed.scale * 0.25, smoothed.scale * 0.05, smoothed.scale * 0.38)
    rightShadow.addColorStop(0, 'rgba(0,0,0,0.08)')
    rightShadow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = rightShadow
    ctx.fill()

    const leftEye = landmarks[468] || landmarks[33]
    const rightEye = landmarks[473] || landmarks[263]
    const noseTop = landmarks[1] || landmarks[6]
    const noseBottom = landmarks[2] || landmarks[5]
    const mouth = landmarks[13]
    const chin = landmarks[152]
    const eyeRadius = Math.max(smoothed.scale * 0.085, 1)

    ctx.fillStyle = '#111'
    if (leftEye) {
      const lx = (leftEye.x * w - centroid.x) * scaleFactor
      const ly = (leftEye.y * h - centroid.y) * scaleFactor
      const eyeFill = ctx.createRadialGradient(lx, ly, 0, lx, ly, eyeRadius * 1.1)
      eyeFill.addColorStop(0, 'rgba(20,20,22,0.98)')
      eyeFill.addColorStop(1, 'rgba(15,15,18,0.9)')
      ctx.fillStyle = eyeFill
      ctx.beginPath()
      ctx.ellipse(lx, ly, eyeRadius, eyeRadius * 0.56, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.beginPath()
      ctx.ellipse(lx - eyeRadius * 0.18, ly - eyeRadius * 0.18, eyeRadius * 0.22, eyeRadius * 0.11, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    if (rightEye) {
      const rx = (rightEye.x * w - centroid.x) * scaleFactor
      const ry = (rightEye.y * h - centroid.y) * scaleFactor
      const eyeFill = ctx.createRadialGradient(rx, ry, 0, rx, ry, eyeRadius * 1.1)
      eyeFill.addColorStop(0, 'rgba(20,20,22,0.98)')
      eyeFill.addColorStop(1, 'rgba(15,15,18,0.9)')
      ctx.fillStyle = eyeFill
      ctx.beginPath()
      ctx.ellipse(rx, ry, eyeRadius, eyeRadius * 0.56, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.beginPath()
      ctx.ellipse(rx - eyeRadius * 0.18, ry - eyeRadius * 0.18, eyeRadius * 0.22, eyeRadius * 0.11, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    if (noseTop && noseBottom) {
      const nx = (noseTop.x * w - centroid.x) * scaleFactor
      const ny = (noseTop.y * h - centroid.y) * scaleFactor
      const nnx = (noseBottom.x * w - centroid.x) * scaleFactor
      const nny = (noseBottom.y * h - centroid.y) * scaleFactor
      ctx.fillStyle = 'rgba(15,15,18,0.96)'
      ctx.beginPath()
      ctx.moveTo(nx, ny)
      ctx.quadraticCurveTo(nx - smoothed.scale * 0.05, ny + smoothed.scale * 0.14, nnx, nny)
      ctx.quadraticCurveTo(nx + smoothed.scale * 0.05, ny + smoothed.scale * 0.14, nx, ny)
      ctx.closePath()
      ctx.fill()
    }

    if (mouth && chin) {
      const mx = (mouth.x * w - centroid.x) * scaleFactor
      const my = (mouth.y * h - centroid.y) * scaleFactor
      const cx = (chin.x * w - centroid.x) * scaleFactor
      const cy = (chin.y * h - centroid.y) * scaleFactor
      const jawDepth = Math.max(1, smoothed.scale * 0.04)
      ctx.strokeStyle = 'rgba(20,20,22,0.72)'
      ctx.lineWidth = Math.max(2, smoothed.scale * 0.018)
      ctx.beginPath()
      ctx.moveTo(mx - smoothed.scale * 0.1, my + smoothed.scale * 0.02)
      ctx.lineTo(mx + smoothed.scale * 0.1, my + smoothed.scale * 0.02)
      ctx.stroke()
      const toothCount = 7
      for (let i = 0; i < toothCount; i++) {
        const tx = mx - smoothed.scale * 0.09 + (i / (toothCount - 1)) * smoothed.scale * 0.18
        const toothHeight = smoothed.scale * 0.035 * (1 - Math.abs(i - (toothCount - 1) / 2) / ((toothCount - 1) / 2) * 0.55)
        ctx.fillStyle = 'rgba(255,255,255,0.95)'
        ctx.beginPath()
        ctx.moveTo(tx, my + smoothed.scale * 0.02)
        ctx.lineTo(tx + smoothed.scale * 0.01, my + smoothed.scale * 0.02 + toothHeight)
        ctx.lineTo(tx + smoothed.scale * 0.03, my + smoothed.scale * 0.02 + toothHeight)
        ctx.lineTo(tx + smoothed.scale * 0.03, my + smoothed.scale * 0.02)
        ctx.closePath()
        ctx.fill()
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.15)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(mx - smoothed.scale * 0.095, my + smoothed.scale * 0.02)
      ctx.lineTo(mx + smoothed.scale * 0.095, my + smoothed.scale * 0.02)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(mx - smoothed.scale * 0.045, my + smoothed.scale * 0.02)
      ctx.lineTo(mx - smoothed.scale * 0.045, my + smoothed.scale * 0.02 + smoothed.scale * 0.03)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(mx + smoothed.scale * 0.045, my + smoothed.scale * 0.02)
      ctx.lineTo(mx + smoothed.scale * 0.045, my + smoothed.scale * 0.02 + smoothed.scale * 0.03)
      ctx.stroke()
    }

    ctx.restore()
  }

  function applyTextureOvalMask(ctx, landmarks, w, h) {
    if (!faceTexture || !faceTexture.complete || faceTexture.naturalWidth === 0) return

    const points = smoothSilhouette(getFaceOvalPoints(landmarks, w, h))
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

    const faceSpan = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1)
    const angle = getFaceAngle(landmarks, w, h)
    const yaw = getHeadYaw(landmarks)
    const perspectiveX = 1 - Math.abs(yaw) * 0.08
    const perspectiveY = 1 + Math.abs(yaw) * 0.04
    const smoothed = smoothFacePosition({ x: centroid.x, y: centroid.y, scale: faceSpan * 1.08, angle })
    const scaleFactor = smoothed.scale / faceSpan

    const textureWidth = faceSpan * 1.16
    const textureHeight = textureWidth * (faceTexture.naturalHeight / faceTexture.naturalWidth)
    const textureOffsetY = -smoothed.scale * 0.05

    const localPoints = points.map((point) => ({
      x: (point.x - centroid.x) * scaleFactor,
      y: (point.y - centroid.y) * scaleFactor
    }))

    ctx.save()
    ctx.translate(smoothed.x, smoothed.y)
    ctx.rotate(smoothed.angle)
    ctx.scale(perspectiveX, perspectiveY)

    ctx.beginPath()
    ctx.moveTo(localPoints[0].x, localPoints[0].y)
    for (let i = 1; i <= localPoints.length; i++) {
      const current = localPoints[i % localPoints.length]
      const previous = localPoints[(i - 1) % localPoints.length]
      const mid = {
        x: (previous.x + current.x) * 0.5,
        y: (previous.y + current.y) * 0.5
      }
      ctx.quadraticCurveTo(previous.x, previous.y, mid.x, mid.y)
    }
    ctx.closePath()
    ctx.clip()

    ctx.globalAlpha = 0.94
    ctx.drawImage(faceTexture, -textureWidth / 2, -textureHeight / 2 + textureOffsetY, textureWidth, textureHeight)
    ctx.globalAlpha = 1

    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = 'rgba(0,0,0,0.1)'
    ctx.fillRect(-textureWidth / 2, -textureHeight / 2 + textureOffsetY, textureWidth, textureHeight)

    const leftEye = landmarks[468] || landmarks[33]
    const rightEye = landmarks[473] || landmarks[263]
    const eyeRadius = Math.max(smoothed.scale * 0.09, 1)

    const makeSoftHole = (cx, cy, rx, ry) => {
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry) * 1.2)
      gradient.addColorStop(0, 'rgba(0,0,0,1)')
      gradient.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    if (leftEye) {
      const lx = (leftEye.x * w - centroid.x) * scaleFactor
      const ly = (leftEye.y * h - centroid.y) * scaleFactor
      ctx.globalCompositeOperation = 'destination-out'
      makeSoftHole(lx, ly, eyeRadius * 0.92, eyeRadius * 0.55)
      ctx.globalCompositeOperation = 'source-over'
    }
    if (rightEye) {
      const rx = (rightEye.x * w - centroid.x) * scaleFactor
      const ry = (rightEye.y * h - centroid.y) * scaleFactor
      ctx.globalCompositeOperation = 'destination-out'
      makeSoftHole(rx, ry, eyeRadius * 0.92, eyeRadius * 0.55)
      ctx.globalCompositeOperation = 'source-over'
    }

    const noseTop = landmarks[1] || landmarks[6]
    const noseBottom = landmarks[2] || landmarks[5]
    if (noseTop && noseBottom) {
      const nx = (noseTop.x * w - centroid.x) * scaleFactor
      const ny = (noseTop.y * h - centroid.y) * scaleFactor
      const nnx = (noseBottom.x * w - centroid.x) * scaleFactor
      const nny = (noseBottom.y * h - centroid.y) * scaleFactor
      const noseWidth = Math.max(smoothed.scale * 0.08, 1)
      ctx.globalCompositeOperation = 'destination-out'
      makeSoftHole((nx + nnx) * 0.5, (ny + nny) * 0.5, noseWidth * 0.45, noseWidth * 0.28)
      ctx.globalCompositeOperation = 'source-over'
    }

    ctx.restore()
  }

  function applySkullMask(ctx, landmarks, w, h) {
    const points = smoothSilhouette(getFaceOvalPoints(landmarks, w, h))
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

    const faceSpan = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1)
    const faceScale = faceSpan * 1.08
    const angle = getFaceAngle(landmarks, w, h)
    const yaw = getHeadYaw(landmarks)
    const perspectiveX = 1 - Math.abs(yaw) * 0.08
    const perspectiveY = 1 + Math.abs(yaw) * 0.04
    const smoothed = smoothFacePosition({ x: centroid.x, y: centroid.y, scale: faceScale, angle })
    const scaleFactor = smoothed.scale / faceSpan

    ctx.save()
    ctx.translate(smoothed.x, smoothed.y)
    ctx.rotate(smoothed.angle)
    ctx.scale(perspectiveX, perspectiveY)

    const localPoints = points.map((point) => ({
      x: (point.x - centroid.x) * scaleFactor,
      y: (point.y - centroid.y) * scaleFactor
    }))

    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(localPoints[0].x, localPoints[0].y)
    for (let i = 1; i <= localPoints.length; i++) {
      const current = localPoints[i % localPoints.length]
      const previous = localPoints[(i - 1) % localPoints.length]
      const mid = {
        x: (previous.x + current.x) * 0.5,
        y: (previous.y + current.y) * 0.5
      }
      ctx.quadraticCurveTo(previous.x, previous.y, mid.x, mid.y)
    }
    ctx.closePath()

    const baseGradient = ctx.createLinearGradient(0, -smoothed.scale * 0.22, 0, smoothed.scale * 0.76)
    baseGradient.addColorStop(0, '#f8f7f4')
    baseGradient.addColorStop(0.35, '#e5e2dd')
    baseGradient.addColorStop(0.65, '#d2cfca')
    baseGradient.addColorStop(1, '#b8b5b0')
    ctx.fillStyle = baseGradient
    ctx.fill()

    ctx.strokeStyle = 'rgba(24,24,24,0.24)'
    ctx.lineWidth = Math.max(1.5, smoothed.scale * 0.014)
    ctx.stroke()

    const ambientShade = ctx.createRadialGradient(0, smoothed.scale * 0.12, 0, 0, smoothed.scale * 0.12, smoothed.scale * 0.75)
    ambientShade.addColorStop(0, 'rgba(255,255,255,0)')
    ambientShade.addColorStop(1, 'rgba(0,0,0,0.10)')
    ctx.fillStyle = ambientShade
    ctx.fill()

    const topHighlight = ctx.createRadialGradient(-smoothed.scale * 0.06, -smoothed.scale * 0.26, 0, 0, 0, smoothed.scale * 0.65)
    topHighlight.addColorStop(0, 'rgba(255,255,255,0.25)')
    topHighlight.addColorStop(0.35, 'rgba(255,255,255,0)')
    ctx.fillStyle = topHighlight
    ctx.fill()

    const cheekShade = ctx.createRadialGradient(-smoothed.scale * 0.24, smoothed.scale * 0.08, 0, -smoothed.scale * 0.24, smoothed.scale * 0.08, smoothed.scale * 0.3)
    cheekShade.addColorStop(0, 'rgba(0,0,0,0.14)')
    cheekShade.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = cheekShade
    ctx.fill()

    const cheekShadeR = ctx.createRadialGradient(smoothed.scale * 0.24, smoothed.scale * 0.08, 0, smoothed.scale * 0.24, smoothed.scale * 0.08, smoothed.scale * 0.3)
    cheekShadeR.addColorStop(0, 'rgba(0,0,0,0.14)')
    cheekShadeR.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = cheekShadeR
    ctx.fill()

    const leftEye = landmarks[468] || landmarks[33]
    const rightEye = landmarks[473] || landmarks[263]
    const noseTop = landmarks[1] || landmarks[6]
    const noseBottom = landmarks[2] || landmarks[5]
    const mouth = landmarks[13]
    const chin = landmarks[152]
    const eyeWidth = Math.max(smoothed.scale * 0.09, 1)
    const eyeHeight = eyeWidth * 0.54

    const drawEyeCavity = (cx, cy, isLeft) => {
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, eyeWidth * 1.4)
      gradient.addColorStop(0, 'rgba(0,0,0,0.98)')
      gradient.addColorStop(0.45, 'rgba(4,4,6,0.97)')
      gradient.addColorStop(1, 'rgba(12,12,16,0.86)')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.ellipse(cx, cy, eyeWidth * 1.02, eyeHeight * 1.08, isLeft ? -0.08 : 0.08, 0, Math.PI * 2)
      ctx.fill()

      const innerShadow = ctx.createRadialGradient(cx, cy, 0, cx, cy, eyeWidth * 0.7)
      innerShadow.addColorStop(0, 'rgba(255,255,255,0)')
      innerShadow.addColorStop(1, 'rgba(0,0,0,0.4)')
      ctx.fillStyle = innerShadow
      ctx.beginPath()
      ctx.ellipse(cx, cy, eyeWidth * 0.9, eyeHeight * 0.95, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    if (leftEye) {
      const lx = (leftEye.x * w - centroid.x) * scaleFactor
      const ly = (leftEye.y * h - centroid.y) * scaleFactor
      drawEyeCavity(lx, ly, true)
    }
    if (rightEye) {
      const rx = (rightEye.x * w - centroid.x) * scaleFactor
      const ry = (rightEye.y * h - centroid.y) * scaleFactor
      drawEyeCavity(rx, ry, false)
    }

    if (noseTop && noseBottom) {
      const nx = (noseTop.x * w - centroid.x) * scaleFactor
      const ny = (noseTop.y * h - centroid.y) * scaleFactor
      const nnx = (noseBottom.x * w - centroid.x) * scaleFactor
      const nny = (noseBottom.y * h - centroid.y) * scaleFactor
      const noseWidth = Math.abs(nnx - nx) * 0.7
      const noseHeight = Math.max(smoothed.scale * 0.12, 1)

      ctx.fillStyle = 'rgba(14,14,18,0.95)'
      ctx.beginPath()
      ctx.moveTo(nx, ny)
      ctx.quadraticCurveTo(nx - noseWidth * 0.6, ny + noseHeight * 0.5, nnx, nny)
      ctx.quadraticCurveTo(nx + noseWidth * 0.6, ny + noseHeight * 0.5, nx, ny)
      ctx.closePath()
      ctx.fill()

      const noseInner = ctx.createRadialGradient(nx, ny + noseHeight * 0.2, 0, nx, ny + noseHeight * 0.2, noseHeight * 0.9)
      noseInner.addColorStop(0, 'rgba(255,255,255,0)')
      noseInner.addColorStop(1, 'rgba(0,0,0,0.42)')
      ctx.fillStyle = noseInner
      ctx.beginPath()
      ctx.moveTo(nx, ny)
      ctx.quadraticCurveTo(nx - noseWidth * 0.6, ny + noseHeight * 0.5, nnx, nny)
      ctx.quadraticCurveTo(nx + noseWidth * 0.6, ny + noseHeight * 0.5, nx, ny)
      ctx.closePath()
      ctx.fill()
    }

    if (mouth && chin) {
      const mx = (mouth.x * w - centroid.x) * scaleFactor
      const my = (mouth.y * h - centroid.y) * scaleFactor
      const cx = (chin.x * w - centroid.x) * scaleFactor
      const cy = (chin.y * h - centroid.y) * scaleFactor
      const teethWidth = smoothed.scale * 0.176
      const toothColumns = 9
      const toothSpacing = teethWidth / (toothColumns - 1)
      const baseY = my + smoothed.scale * 0.025
      const gumHeight = smoothed.scale * 0.035

      ctx.fillStyle = 'rgba(30,30,30,0.12)'
      ctx.beginPath()
      ctx.moveTo(mx - teethWidth / 2, baseY)
      ctx.quadraticCurveTo(mx, baseY - gumHeight * 0.3, mx + teethWidth / 2, baseY)
      ctx.lineTo(mx + teethWidth / 2, baseY + gumHeight)
      ctx.quadraticCurveTo(mx, baseY + gumHeight * 1.3, mx - teethWidth / 2, baseY + gumHeight)
      ctx.closePath()
      ctx.fill()

      ctx.fillStyle = 'rgba(245,245,245,0.96)'
      for (let i = 0; i < toothColumns; i++) {
        const tx = mx - teethWidth / 2 + toothSpacing * i
        const toothTop = baseY
        const toothBottom = baseY + gumHeight * (0.8 + Math.abs(i - (toothColumns - 1) / 2) / ((toothColumns - 1) / 2) * 0.05)
        ctx.beginPath()
        ctx.moveTo(tx, toothTop)
        ctx.lineTo(tx + smoothed.scale * 0.012, toothBottom)
        ctx.lineTo(tx + smoothed.scale * 0.026, toothBottom)
        ctx.lineTo(tx + smoothed.scale * 0.026, toothTop)
        ctx.closePath()
        ctx.fill()
      }

      ctx.strokeStyle = 'rgba(0,0,0,0.14)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(mx - teethWidth / 2, baseY)
      ctx.lineTo(mx + teethWidth / 2, baseY)
      ctx.stroke()

      for (let i = 1; i < toothColumns; i++) {
        const tx = mx - teethWidth / 2 + toothSpacing * i
        ctx.beginPath()
        ctx.moveTo(tx + smoothed.scale * 0.013, baseY)
        ctx.lineTo(tx + smoothed.scale * 0.013, baseY + gumHeight * 0.7)
        ctx.stroke()
      }
    }

    const crackLines = [
      { x: -smoothed.scale * 0.05, y: -smoothed.scale * 0.1, dx: -smoothed.scale * 0.05, dy: -smoothed.scale * 0.18 },
      { x: smoothed.scale * 0.1, y: -smoothed.scale * 0.02, dx: smoothed.scale * 0.14, dy: -smoothed.scale * 0.16 },
      { x: -smoothed.scale * 0.08, y: smoothed.scale * 0.18, dx: -smoothed.scale * 0.05, dy: smoothed.scale * 0.30 }
    ]
    ctx.strokeStyle = 'rgba(80,80,80,0.3)'
    ctx.lineWidth = Math.max(0.8, smoothed.scale * 0.005)
    crackLines.forEach(({ x, y, dx, dy }) => {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + dx * 0.45, y + dy * 0.35)
      ctx.lineTo(x + dx * 0.67, y + dy * 0.64)
      ctx.stroke()
    })

    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    const texturePoints = [
      { x: -smoothed.scale * 0.18, y: -smoothed.scale * 0.12 },
      { x: smoothed.scale * 0.2, y: smoothed.scale * 0.02 },
      { x: -smoothed.scale * 0.06, y: smoothed.scale * 0.24 }
    ]
    texturePoints.forEach(({ x, y }) => {
      for (let i = 0; i < 8; i++) {
        ctx.beginPath()
        ctx.arc(x + (i - 4) * smoothed.scale * 0.009, y + (i % 2) * smoothed.scale * 0.01, smoothed.scale * 0.0035, 0, Math.PI * 2)
        ctx.fill()
      }
    })

    ctx.restore()
  }

  // Apply Anonymous Mask - Guy Fawkes style
  function applyAnonymousMask(ctx, landmarks, w, h) {
    const faceBounds = getFaceBounds(landmarks, w, h)
    if (!faceBounds) return
    const { centerX, centerY, width, height } = faceBounds
    const s = Math.max(width, height) * 1.15
    const angle = getFaceAngle(landmarks, w, h)
    const le = landmarks[468] || landmarks[33]
    const re = landmarks[473] || landmarks[263]
    const nose = landmarks[1]
    const mouth = landmarks[13]
    const chin = landmarks[152]

    ctx.save()
    ctx.translate(centerX, centerY)
    ctx.rotate(angle)

    // Face base - ivory with gradient
    const faceGrad = ctx.createRadialGradient(0, 0, s * 0.1, 0, 0, s * 0.55)
    faceGrad.addColorStop(0, '#f5f0e8')
    faceGrad.addColorStop(0.7, '#e8ddd0')
    faceGrad.addColorStop(1, '#d4c5b0')
    ctx.beginPath()
    ctx.ellipse(0, 0, s * 0.46, s * 0.56, 0, 0, Math.PI * 2)
    ctx.fillStyle = faceGrad
    ctx.fill()
    ctx.strokeStyle = '#8a7d6b'
    ctx.lineWidth = 1.5
    ctx.stroke()

    // Eyebrow arches
    ctx.strokeStyle = '#3d2b1f'
    ctx.lineWidth = s * 0.018
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-s * 0.28, -s * 0.2)
    ctx.quadraticCurveTo(-s * 0.15, -s * 0.32, -s * 0.02, -s * 0.22)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(s * 0.28, -s * 0.2)
    ctx.quadraticCurveTo(s * 0.15, -s * 0.32, s * 0.02, -s * 0.22)
    ctx.stroke()

    // Eye holes - almond shaped dark
    const eyeW = s * 0.12, eyeH = s * 0.07
    ;[[-s * 0.16, -s * 0.12], [s * 0.16, -s * 0.12]].forEach(([ex, ey]) => {
      ctx.beginPath()
      ctx.ellipse(ex, ey, eyeW, eyeH, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#111'
      ctx.fill()
    })

    // Nose shadow
    ctx.fillStyle = 'rgba(120,100,80,0.25)'
    ctx.beginPath()
    ctx.moveTo(0, -s * 0.06)
    ctx.lineTo(-s * 0.04, s * 0.06)
    ctx.lineTo(s * 0.04, s * 0.06)
    ctx.closePath()
    ctx.fill()

    // Mustache
    ctx.fillStyle = '#2a1f14'
    ctx.beginPath()
    ctx.moveTo(0, s * 0.1)
    ctx.quadraticCurveTo(-s * 0.2, s * 0.08, -s * 0.22, s * 0.18)
    ctx.quadraticCurveTo(-s * 0.1, s * 0.14, 0, s * 0.13)
    ctx.quadraticCurveTo(s * 0.1, s * 0.14, s * 0.22, s * 0.18)
    ctx.quadraticCurveTo(s * 0.2, s * 0.08, 0, s * 0.1)
    ctx.fill()

    // Goatee
    ctx.beginPath()
    ctx.moveTo(-s * 0.04, s * 0.2)
    ctx.quadraticCurveTo(0, s * 0.35, s * 0.04, s * 0.2)
    ctx.fillStyle = '#2a1f14'
    ctx.fill()

    // Smile line
    ctx.strokeStyle = '#8a6d50'
    ctx.lineWidth = s * 0.012
    ctx.beginPath()
    ctx.arc(0, s * 0.12, s * 0.1, 0.2, Math.PI - 0.2)
    ctx.stroke()

    ctx.restore()
  }

  // Apply Sunglasses - Aviator style with gradient lenses
  function applySunglasses(ctx, landmarks, w, h) {
    const le = landmarks[468] || landmarks[33]
    const re = landmarks[473] || landmarks[263]
    const nose = landmarks[6]
    if (!le || !re || !nose) return
    const faceBounds = getFaceBounds(landmarks, w, h)
    if (!faceBounds) return
    const s = Math.max(faceBounds.width, faceBounds.height) * 1.1
    const angle = getFaceAngle(landmarks, w, h)
    const midX = (le.x + re.x) / 2 * w
    const midY = (le.y + re.y) / 2 * h
    const eyeDist = Math.hypot((re.x - le.x) * w, (re.y - le.y) * h)
    const lW = eyeDist * 0.52, lH = eyeDist * 0.42

    ctx.save()
    ctx.translate(midX, midY)
    ctx.rotate(angle)
    const leX = -eyeDist / 2, reX = eyeDist / 2

    // Frame - gold
    ctx.strokeStyle = '#b8960c'
    ctx.lineWidth = s * 0.018

    // Draw aviator lens shape
    const drawLens = (cx) => {
      ctx.beginPath()
      ctx.moveTo(cx - lW * 0.9, -lH * 0.3)
      ctx.quadraticCurveTo(cx - lW, -lH, cx, -lH)
      ctx.quadraticCurveTo(cx + lW, -lH, cx + lW * 0.9, -lH * 0.3)
      ctx.quadraticCurveTo(cx + lW * 0.85, lH * 0.8, cx, lH)
      ctx.quadraticCurveTo(cx - lW * 0.85, lH * 0.8, cx - lW * 0.9, -lH * 0.3)
      ctx.closePath()
    }

    // Left lens fill
    drawLens(leX)
    const lg = ctx.createLinearGradient(leX, -lH, leX, lH)
    lg.addColorStop(0, 'rgba(40,30,20,0.88)')
    lg.addColorStop(0.5, 'rgba(60,45,30,0.82)')
    lg.addColorStop(1, 'rgba(30,20,15,0.9)')
    ctx.fillStyle = lg
    ctx.fill()
    ctx.stroke()

    // Right lens fill
    drawLens(reX)
    ctx.fillStyle = lg
    ctx.fill()
    ctx.stroke()

    // Bridge
    ctx.lineWidth = s * 0.015
    ctx.beginPath()
    ctx.moveTo(leX + lW * 0.85, -lH * 0.1)
    ctx.quadraticCurveTo(0, -lH * 0.5, reX - lW * 0.85, -lH * 0.1)
    ctx.stroke()

    // Temple arms
    ctx.lineWidth = s * 0.012
    ctx.beginPath()
    ctx.moveTo(leX - lW * 0.9, -lH * 0.3)
    ctx.lineTo(leX - lW * 1.6, -lH * 0.1)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(reX + lW * 0.9, -lH * 0.3)
    ctx.lineTo(reX + lW * 1.6, -lH * 0.1)
    ctx.stroke()

    // Lens shine highlights
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.beginPath()
    ctx.ellipse(leX - lW * 0.25, -lH * 0.4, lW * 0.28, lH * 0.18, -0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(reX - lW * 0.25, -lH * 0.4, lW * 0.28, lH * 0.18, -0.3, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  // Apply Stylish Glasses - Round hipster with tinted lenses
  function applyGlasses(ctx, landmarks, w, h) {
    const le = landmarks[468] || landmarks[33]
    const re = landmarks[473] || landmarks[263]
    if (!le || !re) return
    const faceBounds = getFaceBounds(landmarks, w, h)
    if (!faceBounds) return
    const s = Math.max(faceBounds.width, faceBounds.height) * 1.1
    const angle = getFaceAngle(landmarks, w, h)
    const midX = (le.x + re.x) / 2 * w
    const midY = (le.y + re.y) / 2 * h
    const eyeDist = Math.hypot((re.x - le.x) * w, (re.y - le.y) * h)
    const r = eyeDist * 0.32

    ctx.save()
    ctx.translate(midX, midY)
    ctx.rotate(angle)
    const leX = -eyeDist / 2, reX = eyeDist / 2

    // Tortoiseshell frame color
    ctx.strokeStyle = '#5c3317'
    ctx.lineWidth = s * 0.022

    // Left lens
    ctx.beginPath()
    ctx.arc(leX, 0, r, 0, Math.PI * 2)
    const tintL = ctx.createRadialGradient(leX, 0, r * 0.1, leX, 0, r)
    tintL.addColorStop(0, 'rgba(180,210,240,0.08)')
    tintL.addColorStop(1, 'rgba(160,195,230,0.18)')
    ctx.fillStyle = tintL
    ctx.fill()
    ctx.stroke()

    // Right lens
    ctx.beginPath()
    ctx.arc(reX, 0, r, 0, Math.PI * 2)
    ctx.fillStyle = tintL
    ctx.fill()
    ctx.stroke()

    // Bridge
    ctx.lineWidth = s * 0.016
    ctx.beginPath()
    ctx.moveTo(leX + r * 0.9, -r * 0.15)
    ctx.quadraticCurveTo(0, -r * 0.6, reX - r * 0.9, -r * 0.15)
    ctx.stroke()

    // Temple arms with slight curve
    ctx.lineWidth = s * 0.014
    ctx.beginPath()
    ctx.moveTo(leX - r, 0)
    ctx.quadraticCurveTo(leX - r * 1.3, -r * 0.15, leX - r * 1.7, r * 0.1)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(reX + r, 0)
    ctx.quadraticCurveTo(reX + r * 1.3, -r * 0.15, reX + r * 1.7, r * 0.1)
    ctx.stroke()

    // Lens reflections
    ctx.fillStyle = 'rgba(255,255,255,0.12)'
    ctx.beginPath()
    ctx.ellipse(leX - r * 0.2, -r * 0.3, r * 0.22, r * 0.12, -0.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(reX - r * 0.2, -r * 0.3, r * 0.22, r * 0.12, -0.4, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  // Apply Potato Face - with gradient and texture
  function applyPotato(ctx, landmarks, w, h) {
    const faceBounds = getFaceBounds(landmarks, w, h)
    if (!faceBounds) return
    const { centerX, centerY, width, height } = faceBounds
    const s = Math.max(width, height) * 1.2
    const angle = getFaceAngle(landmarks, w, h)

    ctx.save()
    ctx.translate(centerX, centerY)
    ctx.rotate(angle)

    // Potato body with gradient
    const pg = ctx.createRadialGradient(0, s * 0.05, s * 0.08, 0, 0, s * 0.6)
    pg.addColorStop(0, '#e8c89a')
    pg.addColorStop(0.5, '#d4a574')
    pg.addColorStop(1, '#b08050')
    ctx.beginPath()
    ctx.ellipse(0, 0, s * 0.5, s * 0.6, 0, 0, Math.PI * 2)
    ctx.fillStyle = pg
    ctx.fill()
    ctx.strokeStyle = '#8a6a3e'
    ctx.lineWidth = 1.5
    ctx.stroke()

    // Potato dimples/spots
    const spots = [[-s*0.25,-s*0.3], [s*0.3,-s*0.15], [-s*0.15,s*0.35], [s*0.2,s*0.28]]
    spots.forEach(([sx, sy]) => {
      ctx.fillStyle = 'rgba(140,100,55,0.3)'
      ctx.beginPath()
      ctx.ellipse(sx, sy, s * 0.035, s * 0.025, Math.random(), 0, Math.PI * 2)
      ctx.fill()
    })

    // Sprout on top
    ctx.strokeStyle = '#5a8a3a'
    ctx.lineWidth = s * 0.02
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(0, -s * 0.55)
    ctx.quadraticCurveTo(-s * 0.08, -s * 0.72, -s * 0.04, -s * 0.78)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, -s * 0.55)
    ctx.quadraticCurveTo(s * 0.06, -s * 0.7, s * 0.08, -s * 0.76)
    ctx.stroke()

    // Eyes with white sclera
    const eyeY = -s * 0.08
    ;[[-s * 0.16, eyeY], [s * 0.16, eyeY]].forEach(([ex, ey], i) => {
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.ellipse(ex, ey, s * 0.08, s * 0.09, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#5a4020'
      ctx.lineWidth = 1
      ctx.stroke()
      // Pupil
      ctx.fillStyle = '#222'
      ctx.beginPath()
      ctx.arc(ex + (i === 0 ? s * 0.01 : -s * 0.01), ey, s * 0.04, 0, Math.PI * 2)
      ctx.fill()
      // Highlight
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.arc(ex + (i === 0 ? -s * 0.015 : s * 0.015), ey - s * 0.025, s * 0.015, 0, Math.PI * 2)
      ctx.fill()
    })

    // Happy mouth
    ctx.strokeStyle = '#6b4520'
    ctx.lineWidth = s * 0.022
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(0, s * 0.16, s * 0.13, 0.15, Math.PI - 0.15)
    ctx.stroke()

    ctx.restore()
  }

  // Apply Cartoon Mask - Anime style
  function applyCartoon(ctx, landmarks, w, h) {
    const faceBounds = getFaceBounds(landmarks, w, h)
    if (!faceBounds) return
    const { centerX, centerY, width, height } = faceBounds
    const s = Math.max(width, height) * 1.15
    const angle = getFaceAngle(landmarks, w, h)

    ctx.save()
    ctx.translate(centerX, centerY)
    ctx.rotate(angle)

    // Face base with skin gradient
    const fg = ctx.createRadialGradient(0, -s * 0.05, s * 0.1, 0, s * 0.05, s * 0.58)
    fg.addColorStop(0, '#ffe4c4')
    fg.addColorStop(1, '#f5cfa0')
    ctx.beginPath()
    ctx.ellipse(0, 0, s * 0.48, s * 0.58, 0, 0, Math.PI * 2)
    ctx.fillStyle = fg
    ctx.fill()

    // Blush - gradient circles
    ;[[-s * 0.3, s * 0.12], [s * 0.3, s * 0.12]].forEach(([bx, by]) => {
      const bg = ctx.createRadialGradient(bx, by, 0, bx, by, s * 0.1)
      bg.addColorStop(0, 'rgba(255,140,140,0.55)')
      bg.addColorStop(1, 'rgba(255,180,180,0)')
      ctx.beginPath()
      ctx.ellipse(bx, by, s * 0.1, s * 0.06, 0, 0, Math.PI * 2)
      ctx.fillStyle = bg
      ctx.fill()
    })

    // Big anime eyes
    const eyeY = -s * 0.06
    ;[[-s * 0.16, eyeY], [s * 0.16, eyeY]].forEach(([ex, ey], i) => {
      // White
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.ellipse(ex, ey, s * 0.11, s * 0.13, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#4a3520'
      ctx.lineWidth = s * 0.008
      ctx.stroke()

      // Iris gradient
      const ig = ctx.createRadialGradient(ex, ey, s * 0.01, ex, ey, s * 0.065)
      ig.addColorStop(0, '#6bb5ff')
      ig.addColorStop(0.6, '#3a7bd5')
      ig.addColorStop(1, '#1a4a8a')
      ctx.fillStyle = ig
      ctx.beginPath()
      ctx.arc(ex, ey + s * 0.01, s * 0.065, 0, Math.PI * 2)
      ctx.fill()

      // Pupil
      ctx.fillStyle = '#111'
      ctx.beginPath()
      ctx.arc(ex, ey + s * 0.015, s * 0.032, 0, Math.PI * 2)
      ctx.fill()

      // Large highlight
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.ellipse(ex - s * 0.03, ey - s * 0.04, s * 0.025, s * 0.03, -0.3, 0, Math.PI * 2)
      ctx.fill()
      // Small highlight
      ctx.beginPath()
      ctx.arc(ex + s * 0.02, ey + s * 0.03, s * 0.012, 0, Math.PI * 2)
      ctx.fill()
    })

    // Eyebrows - expressive arched
    ctx.strokeStyle = '#6b4520'
    ctx.lineWidth = s * 0.018
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-s * 0.28, -s * 0.24)
    ctx.quadraticCurveTo(-s * 0.16, -s * 0.32, -s * 0.04, -s * 0.24)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(s * 0.04, -s * 0.24)
    ctx.quadraticCurveTo(s * 0.16, -s * 0.32, s * 0.28, -s * 0.24)
    ctx.stroke()

    // Small nose
    ctx.fillStyle = 'rgba(180,130,90,0.3)'
    ctx.beginPath()
    ctx.ellipse(0, s * 0.06, s * 0.025, s * 0.015, 0, 0, Math.PI * 2)
    ctx.fill()

    // Mouth - cute smile
    ctx.fillStyle = '#e74c3c'
    ctx.beginPath()
    ctx.ellipse(0, s * 0.18, s * 0.09, s * 0.04, 0, 0, Math.PI)
    ctx.fill()
    // Lip highlight
    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.beginPath()
    ctx.ellipse(0, s * 0.17, s * 0.04, s * 0.012, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  // Apply Heart Filter
  function applyHeart(ctx, landmarks, w, h) {
    const faceBounds = getFaceBounds(landmarks, w, h)
    if (!faceBounds) return

    const { centerX, centerY, width, height } = faceBounds
    const scale = Math.max(width, height) * 1.1

    // Draw hearts on cheeks
    const leftCheek = { x: centerX - scale * 0.28, y: centerY + scale * 0.15 }
    const rightCheek = { x: centerX + scale * 0.28, y: centerY + scale * 0.15 }

    const drawHeart = (x, y, size) => {
      ctx.fillStyle = '#ff4757'
      ctx.beginPath()
      ctx.moveTo(x, y + size * 0.3)
      ctx.bezierCurveTo(x, y, x - size, y, x - size, y + size * 0.3)
      ctx.bezierCurveTo(x - size, y + size * 0.6, x, y + size * 0.9, x, y + size)
      ctx.bezierCurveTo(x, y + size * 0.9, x + size, y + size * 0.6, x + size, y + size * 0.3)
      ctx.bezierCurveTo(x + size, y, x, y, x, y + size * 0.3)
      ctx.fill()
    }

    drawHeart(leftCheek.x, leftCheek.y, scale * 0.15)
    drawHeart(rightCheek.x, rightCheek.y, scale * 0.15)
  }

  // Apply Star Filter
  function applyStar(ctx, landmarks, w, h) {
    const faceBounds = getFaceBounds(landmarks, w, h)
    if (!faceBounds) return

    const { centerX, centerY, width, height } = faceBounds
    const scale = Math.max(width, height) * 1.1

    // Draw stars around face
    const drawStar = (cx, cy, outerR, innerR, points, rotation) => {
      ctx.fillStyle = '#ffd700'
      ctx.beginPath()
      for (let i = 0; i < points * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR
        const angle = (i * Math.PI) / points - Math.PI / 2 + rotation
        const x = cx + Math.cos(angle) * r
        const y = cy + Math.sin(angle) * r
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.fill()
    }

    // Stars on cheeks
    drawStar(centerX - scale * 0.3, centerY + scale * 0.12, scale * 0.06, scale * 0.025, 5, 0)
    drawStar(centerX + scale * 0.3, centerY + scale * 0.12, scale * 0.06, scale * 0.025, 5, 0)
    
    // Star on forehead
    drawStar(centerX, centerY - scale * 0.35, scale * 0.08, scale * 0.035, 5, 0)
  }

  // Main filter applicator
  function applyFilter(ctx, landmarks, w, h) {
    switch (activeFilter) {
      case 'anonymous':
        applyAnonymousMask(ctx, landmarks, w, h)
        break
      case 'anonymousOval':
        applyAnonymousOvalMask(ctx, landmarks, w, h)
        break
      case 'textureOval':
        applyTextureOvalMask(ctx, landmarks, w, h)
        break
      case 'skull':
        applySkullMask(ctx, landmarks, w, h)
        break
      case 'sunglasses':
        applySunglasses(ctx, landmarks, w, h)
        break
      case 'glasses':
        applyGlasses(ctx, landmarks, w, h)
        break
      case 'potato':
        applyPotato(ctx, landmarks, w, h)
        break
      case 'cartoon':
        applyCartoon(ctx, landmarks, w, h)
        break
      case 'heart':
        applyHeart(ctx, landmarks, w, h)
        break
      case 'star':
        applyStar(ctx, landmarks, w, h)
        break
    }
  }

  let faceMesh = null

  const initFaceMesh = () => {
    if (faceMesh) return
    if (window.FaceMesh) {
      faceMesh = new window.FaceMesh({
        locateFile: (file) => {
          return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
        }
      })

      faceMesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: true, // Enable refined landmarks for better tracking
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      })

      faceMesh.onResults(onResults)
      console.log('FaceMesh initialized dynamically')
    }
  }

  initFaceMesh()

  // Performance: throttle MediaPipe processing
  let isProcessing = false
  let lastProcessTime = 0
  const PROCESS_INTERVAL = 50 // Process every 50ms (20 FPS) for smoother tracking
  let lastVideoTime = -1

  // Throttle canvas drawing
  const CANVAS_DRAW_INTERVAL = 33 // ~30 FPS
  let lastDrawTime = 0

  let filteredStream = null

  const createFilteredStream = () => {
    if (filteredStream) {
      filteredStream.getTracks().forEach(t => t.stop())
    }
    filteredStream = canvasElement.captureStream(30)
    return filteredStream
  }

  createFilteredStream()

  async function processVideo() {
    if (!isRunning) return

    const now = performance.now()

    if (!videoRawLocal || videoRawLocal.paused || videoRawLocal.ended) {
      animationId = requestAnimationFrame(processVideo)
      return
    }

    // Throttle canvas drawing
    if (now - lastDrawTime < CANVAS_DRAW_INTERVAL) {
      animationId = requestAnimationFrame(processVideo)
      return
    }
    lastDrawTime = now

    // Sync canvas size with video
    if (canvasElement.width !== videoRawLocal.videoWidth && videoRawLocal.videoWidth > 0) {
      updateCanvasSize()
    }

    // Clear and draw video frame (always draw for stable stream, even when activeFilter is 'none')
    ctx.clearRect(0, 0, canvasElement.width, canvasElement.height)
    ctx.drawImage(videoRawLocal, 0, 0, canvasElement.width, canvasElement.height)

    // Apply filter if landmarks available
    if (activeFilter !== 'none' && latestLandmarks && latestLandmarks.length > 0) {
      try {
        for (const landmarks of latestLandmarks) {
          applyFilter(ctx, landmarks, canvasElement.width, canvasElement.height)
        }
      } catch (e) {
        console.error('Face filter error:', e)
      }
    }

    // Dynamic FaceMesh initialization if script loaded late
    if (!faceMesh && window.FaceMesh) {
      initFaceMesh()
    }

    // Process next frame with MediaPipe
    const shouldProcess = 
      activeFilter !== 'none' &&
      faceMesh &&
      !isProcessing &&
      (now - lastProcessTime) >= PROCESS_INTERVAL &&
      videoRawLocal.currentTime !== lastVideoTime

    if (shouldProcess) {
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
    if (!isRunning) {
      isRunning = true
      createFilteredStream()
      processVideo()
    }
  }

  function stopFilterLoop() {
    isRunning = false
    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = null
    }
    ctx.clearRect(0, 0, canvasElement.width, canvasElement.height)
  }

  // Start the canvas rendering loop immediately so the raw stream is ready right away
  isRunning = true
  processVideo()

  return {
    getFilteredStream: () => filteredStream,

    setFilterType: (type) => {
      activeFilter = type

      if (type !== 'none') {
        document.body.classList.add('filter-active')
        startFilterLoop()
      } else {
        document.body.classList.remove('filter-active')
        // Ensure loop stays running for raw camera stream
        isRunning = true
        if (!animationId) {
          processVideo()
        }
      }
    },

    getFilterType: () => activeFilter,

    destroy: () => {
      stopFilterLoop()
      if (faceMesh) {
        faceMesh.close()
        faceMesh = null
      }
      if (filteredStream) {
        filteredStream.getTracks().forEach(t => t.stop())
        filteredStream = null
      }
    }
  }
}
