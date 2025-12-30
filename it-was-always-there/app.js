const fileInput = document.getElementById('fileInput')
const targetInput = document.getElementById('targetInput')
const sourceCanvas = document.getElementById('sourceCanvas')
const outputCanvas = document.getElementById('outputCanvas')
const processing = document.getElementById('processing')
const controls = document.getElementById('controls')
const reveal = document.getElementById('reveal')
const targetMissing = document.getElementById('targetMissing')
let targetBitmap = null
let animationId = null
let assignment = null
let sourceImageData = null
let width = 0
let height = 0
function clamp(x, a, b) { return x < a ? a : x > b ? b : x }
function luminance(r, g, b) { return Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b) }
function toBuckets(lums) {
  const buckets = Array.from({ length: 256 }, () => [])
  for (let i = 0; i < lums.length; i++) buckets[lums[i]].push(i)
  return buckets
}
function bucketsToSortedIndices(buckets) {
  const out = new Array(buckets.reduce((a, b) => a + b.length, 0))
  let k = 0
  for (let i = 0; i < 256; i++) {
    const bucket = buckets[i]
    for (let j = 0; j < bucket.length; j++) out[k++] = bucket[j]
  }
  return out
}
async function loadTargetDefault() {
  try {
    const img = await fetch('./image/target.png', { cache: 'no-store' })
    if (!img.ok) throw new Error('missing')
    const blob = await img.blob()
    targetBitmap = await createImageBitmap(blob)
    targetMissing.classList.add('hidden')
  } catch {
    targetMissing.classList.remove('hidden')
  }
}
function drawBitmapToCanvas(bitmap, canvas, w, h) {
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.clearRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
}
function getImageData(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}
function setImageData(canvas, data) {
  const ctx = canvas.getContext('2d')
  ctx.putImageData(data, 0, 0)
}
function computeLuminanceArray(imageData) {
  const { data } = imageData
  const count = data.length / 4
  const lums = new Array(count)
  for (let i = 0, p = 0; i < count; i++, p += 4) lums[i] = luminance(data[p], data[p + 1], data[p + 2])
  return lums
}
function computeAssignment(srcLums, tgtLums) {
  const srcBuckets = toBuckets(srcLums)
  const tgtBuckets = toBuckets(tgtLums)
  const srcSorted = bucketsToSortedIndices(srcBuckets)
  const tgtSorted = bucketsToSortedIndices(tgtBuckets)
  const n = Math.min(srcSorted.length, tgtSorted.length)
  const map = new Int32Array(n)
  for (let i = 0; i < n; i++) map[i] = tgtSorted[i]
  return { srcSorted, tgtSorted, map }
}
function assignPixels(srcImageData, assignment, w, h, onProgress) {
  const out = new ImageData(w, h)
  const sd = srcImageData.data
  const od = out.data
  const n = assignment.srcSorted.length
  const step = Math.ceil(n / 90)
  let i = 0
  function loop() {
    const end = Math.min(n, i + step)
    for (; i < end; i++) {
      const srcIdx = assignment.srcSorted[i]
      const tgtIdx = assignment.map[i]
      const sp = srcIdx * 4
      const tp = tgtIdx * 4
      od[tp] = sd[sp]
      od[tp + 1] = sd[sp + 1]
      od[tp + 2] = sd[sp + 2]
      od[tp + 3] = sd[sp + 3]
    }
    setImageData(outputCanvas, out)
    if (onProgress) onProgress(i / n)
    if (i < n) animationId = requestAnimationFrame(loop)
  }
  loop()
}
function setReveal(percent) {
  const p = clamp(percent, 0, 100)
  const x = 100 - p
  outputCanvas.style.clipPath = `inset(0 0 0 ${x}%)`
}
async function handleSourceFile(file) {
  if (!file) return
  cancelAnimationFrame(animationId || 0)
  processing.style.opacity = '1'
  processing.style.pointerEvents = 'auto'
  const srcBitmap = await createImageBitmap(file)
  width = srcBitmap.width
  height = srcBitmap.height
  drawBitmapToCanvas(srcBitmap, sourceCanvas, width, height)
  sourceImageData = getImageData(sourceCanvas)
  if (!targetBitmap) await loadTargetDefault()
  if (!targetBitmap) {
    processing.style.opacity = '0'
    processing.style.pointerEvents = 'none'
    return
  }
  drawBitmapToCanvas(targetBitmap, outputCanvas, width, height)
  const targetData = getImageData(outputCanvas)
  const srcLums = computeLuminanceArray(sourceImageData)
  const tgtLums = computeLuminanceArray(targetData)
  processing.style.opacity = '1'
  processing.style.pointerEvents = 'auto'
  assignment = computeAssignment(srcLums, tgtLums)
  assignPixels(sourceImageData, assignment, width, height, p => {
    if (p >= 1) {
      processing.style.opacity = '0'
      processing.style.pointerEvents = 'none'
      controls.classList.remove('hidden')
      setReveal(parseInt(reveal.value, 10))
    }
  })
}
async function handleTargetFile(file) {
  if (!file) return
  targetBitmap = await createImageBitmap(file)
  targetMissing.classList.add('hidden')
  if (sourceImageData) handleSourceFile(fileInput.files[0])
}
fileInput.addEventListener('change', e => handleSourceFile(e.target.files[0]))
targetInput.addEventListener('change', e => handleTargetFile(e.target.files[0]))
reveal.addEventListener('input', e => setReveal(parseInt(e.target.value, 10)))
window.addEventListener('dragover', e => { e.preventDefault() })
window.addEventListener('drop', e => {
  e.preventDefault()
  const files = e.dataTransfer.files
  if (!files || files.length === 0) return
  const imageFile = Array.from(files).find(f => f.type.startsWith('image/'))
  if (imageFile) handleSourceFile(imageFile)
})
loadTargetDefault()

