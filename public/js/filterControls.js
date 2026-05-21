// Chatrandom-style filter controls with horizontal scroll tray
export function setupFilterControls(onFilterSelect) {
  const container = document.getElementById('filter-controls-container')
  if (!container) return

  // Clear existing buttons
  container.innerHTML = ''

  // Chatrandom-style filter definitions with icons
  const filters = [
    { 
      id: 'none', 
      label: 'No Mask', 
      icon: '🎭',
      preview: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
    },
    { 
      id: 'anonymous', 
      label: 'Anonymous', 
      icon: '👤',
      preview: 'linear-gradient(135deg, #434343 0%, #000000 100%)'
    },
    { 
      id: 'anonymousOval', 
      label: 'Anonymous Oval', 
      icon: '🛡️',
      preview: 'linear-gradient(135deg, #2f2f2f 0%, #000000 100%)'
    },
    { 
      id: 'textureOval', 
      label: 'Texture Mask', 
      icon: '🧩',
      preview: 'linear-gradient(135deg, #8f8f8f 0%, #1a1a1a 100%)'
    },
    { 
      id: 'skull', 
      label: 'Skull', 
      icon: '💀', 
      preview: 'linear-gradient(135deg, #4b4b4b 0%, #101010 100%)'
    },
    { 
      id: 'sunglasses', 
      label: 'Sunglasses', 
      icon: '🕶️',
      preview: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)'
    },
    { 
      id: 'glasses', 
      label: 'Glasses', 
      icon: '👓',
      preview: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)'
    },
    { 
      id: 'potato', 
      label: 'Potato', 
      icon: '🥔',
      preview: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)'
    },
    { 
      id: 'cartoon', 
      label: 'Cartoon', 
      icon: '🎨',
      preview: 'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)'
    },
    { 
      id: 'heart', 
      label: 'Heart', 
      icon: '💖',
      preview: 'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)'
    },
    { 
      id: 'star', 
      label: 'Star', 
      icon: '⭐',
      preview: 'linear-gradient(135deg, #f6d365 0%, #fda085 100%)'
    }
  ]

  // Create the tray container
  const tray = document.createElement('div')
  tray.className = 'filter-tray'

  filters.forEach((filter, index) => {
    const btn = document.createElement('button')
    btn.className = 'filter-item'
    if (filter.id === 'none') btn.classList.add('active')
    btn.dataset.filter = filter.id

    // Create visual preview circle
    const preview = document.createElement('div')
    preview.className = 'filter-preview'
    preview.style.background = filter.preview
    
    // Create icon
    const icon = document.createElement('span')
    icon.className = 'filter-icon'
    icon.textContent = filter.icon
    
    // Create label
    const label = document.createElement('span')
    label.className = 'filter-label'
    label.textContent = filter.label

    // Assemble the button
    preview.appendChild(icon)
    btn.appendChild(preview)
    btn.appendChild(label)

    btn.addEventListener('click', () => {
      // Update active state
      container.querySelectorAll('.filter-item').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
      
      // Notify parent
      if (onFilterSelect) {
        onFilterSelect(filter.id)
      }
    })

    tray.appendChild(btn)
  })

  // Add navigation arrows
  const navLeft = document.createElement('button')
  navLeft.className = 'filter-nav filter-nav-left'
  navLeft.innerHTML = '‹'
  navLeft.addEventListener('click', () => {
    tray.scrollBy({ left: -150, behavior: 'smooth' })
  })

  const navRight = document.createElement('button')
  navRight.className = 'filter-nav filter-nav-right'
  navRight.innerHTML = '›'
  navRight.addEventListener('click', () => {
    tray.scrollBy({ left: 150, behavior: 'smooth' })
  })

  container.appendChild(navLeft)
  container.appendChild(tray)
  container.appendChild(navRight)
  toggleFilterUI(false)
}

export function toggleFilterUI(show) {
  const container = document.getElementById('filter-controls-container')
  if (!container) return
  
  container.classList.toggle('visible', !!show)
  container.setAttribute('aria-hidden', show ? 'false' : 'true')
}
