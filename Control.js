export function setupFilterControls(onFilterSelect) {
  const container = document.getElementById('filter-controls-container')
  if (!container) return

  const filters = [
    { id: 'none', label: 'Normal' },
    { id: 'anonymous', label: 'Anonymous Mask' },
    { id: 'anonymousOval', label: 'Anonymous Oval Mask' }
  ]

  filters.forEach(filter => {
    const btn = document.createElement('button')
    btn.className = 'filter-btn'
    if (filter.id === 'none') btn.classList.add('active')
    btn.textContent = filter.label
    btn.dataset.filter = filter.id

    btn.addEventListener('click', () => {
      // Update active state
      container.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
      // Notify parent
      if (onFilterSelect) {
        onFilterSelect(filter.id)
      }
    })

    container.appendChild(btn)
  })
}

export function toggleFilterUI(show) {
  const container = document.getElementById('filter-controls-container')
  if (!container) return
  container.style.display = show ? 'flex' : 'none'
}
