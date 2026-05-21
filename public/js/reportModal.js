/* ═══════════════════════════════════════════
   Report Modal — Redesigned Clean & Minimal
   Shared module for video + chat pages
   ═══════════════════════════════════════════ */

const REPORT_CATEGORIES = [
  { key: 'nudity', label: 'Nudity / NSFW', desc: 'Explicit or sexual content' },
  { key: 'fake_camera', label: 'Fake Camera', desc: 'Pre-recorded or virtual camera' },
  { key: 'spam', label: 'Spam', desc: 'Links, products, or services' },
  { key: 'harassment', label: 'Harassment', desc: 'Bullying or targeted harassment' },
  { key: 'abuse', label: 'Abuse', desc: 'Verbal or emotional abuse' },
  { key: 'underage', label: 'Underage User', desc: 'User appears under 18' },
  { key: 'violence', label: 'Violence', desc: 'Graphic violence or harm' },
  { key: 'bot_fake', label: 'Bot / Fake', desc: 'Automated or fake profile' },
  { key: 'other', label: 'Other', desc: 'Something else not listed above' }
]

class ReportModal {
  constructor() {
    this.backdrop = null
    this.step = 1
    this.selectedCategory = null
    this.description = ''
    this.targetUserId = null
    this.chatType = 'text'
    this.submitting = false
    this.error = null
  }

  open(targetUserId, chatType = 'text') {
    if (!targetUserId) return alert('No active stranger to report.')
    this.targetUserId = targetUserId
    this.chatType = chatType
    this.step = 1
    this.selectedCategory = null
    this.description = ''
    this.error = null
    this.submitting = false
    this._render()
  }

  close() {
    if (!this.backdrop) return
    this.backdrop.classList.add('closing')
    setTimeout(() => {
      this.backdrop?.remove()
      this.backdrop = null
    }, 220)
  }

  _render() {
    // Remove existing
    document.querySelector('.rpt-backdrop')?.remove()

    this.backdrop = document.createElement('div')
    this.backdrop.className = 'rpt-backdrop'
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close()
    })

    const modal = document.createElement('div')
    modal.className = 'rpt-modal'

    modal.innerHTML = `
      <div class="rpt-header">
        <div class="rpt-header-left">
          <img src="/assets/history/report.svg" class="rpt-header-icon" alt="" />
          <span class="rpt-header-title">Report User</span>
        </div>
        <button class="rpt-close" id="rpt-close-btn" type="button" aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="1" y1="1" x2="13" y2="13"/><line x1="13" y1="1" x2="1" y2="13"/>
          </svg>
        </button>
      </div>
      <div class="rpt-body" id="rpt-body"></div>
    `

    this.backdrop.appendChild(modal)
    document.body.appendChild(this.backdrop)

    modal.querySelector('#rpt-close-btn').addEventListener('click', () => this.close())
    this._renderStep()
  }

  _renderStep() {
    const body = document.getElementById('rpt-body')
    if (!body) return
    body.innerHTML = ''

    // Progress bar
    const progress = document.createElement('div')
    progress.className = 'rpt-progress'
    for (let i = 1; i <= 3; i++) {
      const seg = document.createElement('div')
      seg.className = `rpt-progress-seg ${i === this.step ? 'active' : ''} ${i < this.step ? 'done' : ''}`
      progress.appendChild(seg)
    }
    body.appendChild(progress)

    if (this.step === 1) this._renderStep1(body)
    else if (this.step === 2) this._renderStep2(body)
    else if (this.step === 3) this._renderStep3(body)
  }

  _renderStep1(body) {
    const subtitle = document.createElement('p')
    subtitle.className = 'rpt-subtitle'
    subtitle.textContent = 'Select a reason'
    body.appendChild(subtitle)

    if (this.error) {
      const errDiv = document.createElement('div')
      errDiv.className = 'rpt-error'
      errDiv.textContent = this.error
      body.appendChild(errDiv)
      this.error = null
    }

    const list = document.createElement('div')
    list.className = 'rpt-reason-list'

    REPORT_CATEGORIES.forEach(cat => {
      const card = document.createElement('button')
      card.type = 'button'
      card.className = `rpt-reason-card ${this.selectedCategory === cat.key ? 'selected' : ''}`
      card.innerHTML = `
        <span class="rpt-reason-title">${cat.label}</span>
        <span class="rpt-reason-desc">${cat.desc}</span>
      `
      card.addEventListener('click', () => {
        this.selectedCategory = cat.key
        list.querySelectorAll('.rpt-reason-card').forEach(b => b.classList.remove('selected'))
        card.classList.add('selected')
        nextBtn.disabled = false
      })
      list.appendChild(card)
    })
    body.appendChild(list)

    const actions = document.createElement('div')
    actions.className = 'rpt-actions'
    const nextBtn = document.createElement('button')
    nextBtn.className = 'rpt-btn rpt-btn-primary'
    nextBtn.textContent = 'Continue'
    nextBtn.disabled = !this.selectedCategory
    nextBtn.addEventListener('click', () => { this.step = 2; this._renderStep() })
    actions.appendChild(nextBtn)
    body.appendChild(actions)
  }

  _renderStep2(body) {
    const subtitle = document.createElement('p')
    subtitle.className = 'rpt-subtitle'
    subtitle.textContent = 'Add details (optional)'
    body.appendChild(subtitle)

    const catLabel = REPORT_CATEGORIES.find(c => c.key === this.selectedCategory)
    if (catLabel) {
      const badge = document.createElement('div')
      badge.className = 'rpt-selected-badge'
      badge.textContent = catLabel.label
      body.appendChild(badge)
    }

    const textarea = document.createElement('textarea')
    textarea.className = 'rpt-textarea'
    textarea.placeholder = 'Describe what happened…'
    textarea.maxLength = 500
    textarea.value = this.description
    textarea.addEventListener('input', (e) => {
      this.description = e.target.value
      charCount.textContent = `${e.target.value.length}/500`
    })
    body.appendChild(textarea)

    const charCount = document.createElement('div')
    charCount.className = 'rpt-char-count'
    charCount.textContent = `${this.description.length}/500`
    body.appendChild(charCount)

    const actions = document.createElement('div')
    actions.className = 'rpt-actions'

    const backBtn = document.createElement('button')
    backBtn.className = 'rpt-btn rpt-btn-secondary'
    backBtn.textContent = 'Back'
    backBtn.addEventListener('click', () => { this.step = 1; this._renderStep() })

    const submitBtn = document.createElement('button')
    submitBtn.className = 'rpt-btn rpt-btn-danger'
    submitBtn.textContent = 'Submit Report'
    submitBtn.addEventListener('click', () => this._submit())

    actions.append(backBtn, submitBtn)
    body.appendChild(actions)
  }

  _renderStep3(body) {
    const done = document.createElement('div')
    done.className = 'rpt-done'
    done.innerHTML = `
      <div class="rpt-done-check">
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="15" stroke="#34c759" stroke-width="2"/>
          <polyline points="10,16 14,20 22,12" stroke="#34c759" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        </svg>
      </div>
      <h3 class="rpt-done-title">Report Received</h3>
      <p class="rpt-done-desc">Thank you for helping keep our community safe.<br>Our team will review this shortly.</p>
    `
    body.appendChild(done)

    const actions = document.createElement('div')
    actions.className = 'rpt-actions'
    const doneBtn = document.createElement('button')
    doneBtn.className = 'rpt-btn rpt-btn-primary'
    doneBtn.textContent = 'Done'
    doneBtn.addEventListener('click', () => this.close())
    actions.appendChild(doneBtn)
    body.appendChild(actions)
  }

  async _submit() {
    if (this.submitting) return
    this.submitting = true

    const submitBtn = this.backdrop?.querySelector('.rpt-btn-danger')
    if (submitBtn) {
      submitBtn.disabled = true
      submitBtn.innerHTML = '<span class="rpt-spinner"></span> Submitting…'
    }

    try {
      const sid = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
      const res = await fetch('/api/report-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sid}` },
        body: JSON.stringify({
          userId: this.targetUserId,
          category: this.selectedCategory,
          description: this.description,
          chatType: this.chatType
        })
      })
      const data = await res.json()

      if (!res.ok) {
        this.error = data.error || 'Failed to submit report'
        this.submitting = false
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit Report' }
        if (res.status === 429 || res.status === 409) {
          this.step = 1
          this._renderStep()
        }
        return
      }

      // Success
      this.step = 3
      this._renderStep()
    } catch (err) {
      this.error = 'Network error. Please try again.'
      this.submitting = false
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit Report' }
      this.step = 1
      this._renderStep()
    }
  }
}

// Singleton
window.ReportModal = new ReportModal()

// ═══════════════════════════════════════════
// Real-time Moderation Enforcement Listener
// Shows warning/ban overlay when admin takes action
// ═══════════════════════════════════════════
window.ModerationEnforcer = {
  _shown: false,

  showOverlay(action, message) {
    if (this._shown) return
    this._shown = true

    const overlay = document.createElement('div')
    overlay.className = 'rpt-backdrop'
    overlay.style.zIndex = '999999'

    const isWarning = action === 'warning'
    const modal = document.createElement('div')
    modal.className = 'rpt-modal'
    modal.style.maxWidth = '380px'

    modal.innerHTML = `
      <div class="rpt-header" style="border-bottom-color: ${isWarning ? 'rgba(245,158,11,0.15)' : 'rgba(239,68,68,0.15)'}">
        <div class="rpt-header-left">
          <span class="rpt-header-title">${isWarning ? 'Warning' : 'Account Suspended'}</span>
        </div>
      </div>
      <div class="rpt-body" style="text-align:center; padding: 28px 24px;">
        <div class="rpt-done-check" style="margin-bottom:16px">
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
            <circle cx="20" cy="20" r="18" stroke="${isWarning ? '#f59e0b' : '#ef4444'}" stroke-width="2"/>
            <text x="20" y="26" text-anchor="middle" font-size="20" fill="${isWarning ? '#f59e0b' : '#ef4444'}">${isWarning ? '!' : '×'}</text>
          </svg>
        </div>
        <h3 style="color: #1d2939; font-size: 15px; font-weight: 600; margin: 0 0 8px">${isWarning ? 'You have been warned' : 'Your account has been suspended'}</h3>
        <p style="color: #64748b; font-size: 13px; margin: 0 0 20px; line-height: 1.6">${message || (isWarning ? 'A moderator has issued a warning for your behavior. Please follow community guidelines.' : 'A moderator has suspended your account for violating community guidelines.')}</p>
        ${isWarning ? '<button class="rpt-btn rpt-btn-primary" id="mod-dismiss-btn" style="width:100%">I Understand</button>' : '<p style="color:#94a3b8;font-size:11px">You will be redirected shortly…</p>'}
      </div>
    `
    overlay.appendChild(modal)
    document.body.appendChild(overlay)

    if (isWarning) {
      modal.querySelector('#mod-dismiss-btn')?.addEventListener('click', () => {
        overlay.classList.add('closing')
        setTimeout(() => { overlay.remove(); this._shown = false }, 220)
      })
    } else {
      setTimeout(() => {
        localStorage.removeItem('sessionId')
        sessionStorage.removeItem('sessionId')
        window.location.href = '/'
      }, 3000)
    }
  }
}
