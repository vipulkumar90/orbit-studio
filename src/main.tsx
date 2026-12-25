const c = document.createElement('canvas')
c.width = c.height = 400
document.body.append('Orbit Studio', c)
const g = c.getContext('2d')!
const grad = g.createRadialGradient(200, 200, 20, 200, 200, 190)
grad.addColorStop(0, '#d8432b')
grad.addColorStop(1, '#1f6e9c')
g.strokeStyle = grad
const p = new Path2D()
for (let i = 0; i <= 2000; i++) {
  const t = (i / 2000) * Math.PI * 6
  p.lineTo(200 + 120 * Math.cos(t) + 65 * Math.cos((5 / 3) * t), 200 + 120 * Math.sin(t) - 65 * Math.sin((5 / 3) * t))
}
g.stroke(p)
