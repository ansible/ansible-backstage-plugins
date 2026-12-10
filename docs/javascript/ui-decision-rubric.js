(() => {
  'use strict';

  const {
    LEVELS,
    REUSE_LEVELS,
    JOURNEY_LEVELS,
    CHECKS,
    OWNERS,
    GAPS,
    blankAssessment,
    isBlocked,
    appliesToUI,
    hasGap,
    proposalLevel,
    recommend,
  } = window.UiDecisionRubric;
  const GLOBAL_KEY = '__uiDecisionRubricState';
  const SCORE_CIRCUMFERENCE = 2 * Math.PI * 52;

  function normalizeAssessment(data = {}) {
    const defaults = blankAssessment();
    const assessment = {
      ...defaults,
      ...data,
      reuse: { ...defaults.reuse, ...data.reuse },
    };
    REUSE_LEVELS.forEach(level => {
      assessment.reuse[level] = {
        ...defaults.reuse[level],
        ...data.reuse?.[level],
      };
    });
    return assessment;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => {
      const entities = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };
      return entities[character];
    });
  }

  function textField(label, field, value, placeholder, multiline = false) {
    const id = `rubric-${field.replace(/[^a-z0-9-]/gi, '-')}`;
    const control = multiline
      ? `<textarea id="${id}" data-field="${field}" rows="2"${
          placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : ''
        }>${escapeHtml(value)}</textarea>`
      : `<input id="${id}" type="text" data-field="${field}" value="${escapeHtml(
          value,
        )}"${placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : ''}>`;
    return `<div class="rubric-field"><label for="${id}">${label}</label>${control}</div>`;
  }

  function radioGroup(legend, field, value, options, name = field) {
    const choices = options
      .map(([optionValue, label, definition]) => {
        const id = `rubric-${name}-${optionValue}`;
        return `<label class="rubric-radio" for="${id}">
          <input id="${id}" type="radio" name="rubric-${name}" data-field="${field}" value="${optionValue}"${
            value === optionValue ? ' checked' : ''
          }>
          <span><span class="rubric-radio__label">${label}</span>${
            definition
              ? `<span class="rubric-radio__definition">${definition}</span>`
              : ''
          }</span>
        </label>`;
      })
      .join('');
    return `<fieldset class="rubric-radio-group"><legend>${legend}</legend><div class="rubric-radio-group__options">${choices}</div></fieldset>`;
  }

  function selectField(label, field, value, options) {
    const id = `rubric-${field.replace(/[^a-z0-9-]/gi, '-')}`;
    const choices = [
      `<option value="" disabled${
        value === '' ? ' selected' : ''
      }>Choose an option</option>`,
      ...options.map(([optionValue, title]) => {
        const selected =
          String(value) === String(optionValue) ? ' selected' : '';
        return `<option value="${optionValue}"${selected}>${title}</option>`;
      }),
    ].join('');
    return `<div class="rubric-field"><label for="${id}">${label}</label><select id="${id}" data-field="${field}">${choices}</select></div>`;
  }

  function contextFields(data) {
    return `<div class="rubric-fields">
      ${textField(
        'What does the user need to do?',
        'goal',
        data.goal,
        'Choose and run an execution environment template',
      )}
      <div class="rubric-field-pair">
        ${textField(
          'Where does the user start?',
          'entry',
          data.entry,
          'Execution Environments page',
        )}
        <div class="rubric-field rubric-release-field">
          <label for="rubric-release">Target RHDH release</label>
          <input id="rubric-release" type="text" data-field="release" value="${escapeHtml(
            data.release,
          )}" placeholder="For example, 2.1.0">
          <p class="rubric-field-help"><a href="https://access.redhat.com/products/red-hat-developer-hub/" target="_blank" rel="noopener noreferrer">Browse available RHDH versions</a></p>
        </div>
      </div>
      ${textField(
        'Which page, tab, or form will users use at each step? Include handoffs.',
        'owningSurface',
        data.owningSurface,
        'For example: Catalog → entity page → Software Template.',
        true,
      )}
      ${radioGroup(
        'Where would users do this work?',
        'owner',
        data.owner,
        OWNERS.map(({ value, label, definition }) => [
          value,
          label,
          definition,
        ]),
        'owner',
      )}
      <p class="rubric-definition-link"><a href="#decision-steps">Workflow definitions in the decision tree</a></p>
    </div>`;
  }

  function reuseStatusGroup(data, level, property, title) {
    const answer = data.reuse[level];
    const options = CHECKS.map(([value, label]) => [value, label, '']);
    const fieldName = `reuse-${level}-${property}`;
    return radioGroup(
      title,
      'reuse',
      answer[property],
      options,
      fieldName,
    ).replaceAll(
      `data-field="reuse"`,
      `data-field="reuse" data-level="${level}" data-property="${property}"`,
    );
  }

  function reuseFields(data) {
    return `<div class="rubric-fields rubric-reuse-fields">
      ${REUSE_LEVELS.map(level => {
        const answer = data.reuse[level];
        const evidence = isBlocked(answer)
          ? textField(
              `Why can’t you use L${level}? Say what you checked.`,
              `reuse-${level}-evidence`,
              answer.evidence,
              'Link to the settings schema, code, walkthrough, or issue you checked.',
              true,
            ).replace(
              `data-field="reuse-${level}-evidence"`,
              `data-field="reuse" data-level="${level}" data-property="evidence"`,
            )
          : '';
        return `<section class="rubric-reuse-level" aria-labelledby="rubric-level-${level}">
          <h3 id="rubric-level-${level}">L${level} · ${LEVELS[level][0]}</h3>
          <p>${LEVELS[level][1]}</p>
          <div class="rubric-field-pair rubric-check-pair">
            ${reuseStatusGroup(
              data,
              level,
              'ux',
              "Does it meet the user's goal?",
            )}
            ${reuseStatusGroup(
              data,
              level,
              'engineering',
              'Does it work in the target release?',
            )}
          </div>
          ${evidence}
        </section>`;
      }).join('')}
    </div>`;
  }

  function gapFields(data) {
    const gapChoices = GAPS.map(([value, label]) => [value, label]);
    let nextFields = '';
    if (data.gap === 'wiring') {
      nextFields =
        '<p>Enable the feature or finish the migration, then check the reuse options again.</p>';
    } else if (data.gap === 'domain') {
      nextFields = '<p>Propose UI for this product-specific interaction.</p>';
    } else if (data.gap) {
      const actions = [
        ['accept', 'Use available UI and accept its limitation'],
        ['wait', 'Wait for the fix'],
        ['workaround', 'Propose a temporary workaround'],
      ];
      nextFields = radioGroup(
        'How should the team proceed?',
        'action',
        data.action,
        actions,
        'action',
      );
    }

    let details = '';
    if (data.action === 'accept') {
      const supported = REUSE_LEVELS.filter(
        level => data.reuse[level].engineering === 'pass',
      );
      details = selectField(
        'Which option will ship?',
        'fallback',
        data.fallback,
        supported.map(level => [
          String(level),
          `L${level} — ${LEVELS[level][0]}`,
        ]),
      );
    }
    if (data.action === 'wait' || data.action === 'workaround') {
      const label =
        data.gap === 'version'
          ? 'RHDH release that includes the fix'
          : data.action === 'wait'
            ? 'Issue to track and deadline to review it'
            : 'Issue and check for removing the workaround';
      details += textField(label, 'nextEvidence', data.nextEvidence, '', true);
    } else if (data.gap && data.gap !== 'domain') {
      details += textField(
        'Issue, target release, or link (if applicable)',
        'nextEvidence',
        data.nextEvidence,
        '',
        true,
      );
    }
    if (data.action && data.action !== 'wait') {
      details += textField(
        data.action === 'accept'
          ? 'What limitation will users accept?'
          : 'Why does this UI need to be custom?',
        'tradeoff',
        data.tradeoff,
        '',
        true,
      );
    }
    if (data.gap) {
      details += textField(
        'Which team will own this change?',
        'gapOwner',
        data.gapOwner,
        'Name the team responsible for the UI, fix, or upgrade.',
      );
      details += textField(
        'How will the team know this change is complete or the workaround can be removed?',
        'gapExit',
        data.gapExit,
        'Name the test or release that will confirm this.',
        true,
      );
    }

    return `<div class="rubric-fields">
      ${selectField(
        'What is blocking this change?',
        'gap',
        data.gap,
        gapChoices,
      )}
      ${nextFields}
      ${details}
    </div>`;
  }

  function proposalFields(data) {
    const journey = JOURNEY_LEVELS.map(level => [
      String(level),
      `L${level} — ${LEVELS[level][0]}`,
    ]);
    const surfaces = [
      ['stock', 'Use existing built-in UI'],
      ['composed', 'Build a page from built-in components · L4'],
      ['bespoke', 'Build custom UI · L5'],
    ];
    return `<div class="rubric-fields">
      ${selectField(
        'Which reuse level will this proposal use?',
        'journey',
        data.journey,
        journey,
      )}
      ${selectField(
        'What UI will your team build and maintain?',
        'surface',
        data.surface,
        surfaces,
      )}
      <label class="rubric-checkbox" for="rubric-plugin">
        <input id="rubric-plugin" type="checkbox" data-field="plugin"${
          data.plugin ? ' checked' : ''
        }>
        <span>Create a new frontend plugin (L6)</span>
      </label>
      ${textField(
        'Which team will maintain this UI?',
        'uiOwner',
        data.uiOwner,
        'Name the team responsible for support and upgrades.',
      )}
      ${textField(
        'How will the app enable it, and what will users see?',
        'registrationRendering',
        data.registrationRendering,
        'Name the input or route that loads it, and the UI that appears.',
        true,
      )}
      ${textField(
        'What custom UI will the team maintain?',
        'customUI',
        data.customUI,
        'Name the components, interactions, or domain behavior.',
        true,
      )}
      ${textField(
        'What will the team retest for each RHDH release?',
        'revalidation',
        data.revalidation,
        'List the routes, page areas, interactions, or packages you maintain.',
        true,
      )}
      ${textField(
        'What could change if the team removes or replaces this UI?',
        'removalImpact',
        data.removalImpact,
        'For example, routes, templates, extension IDs, or plugin consumers.',
        true,
      )}
    </div>`;
  }

  function levelName(level) {
    return level === undefined ? '' : `L${level} · ${LEVELS[level][0]}`;
  }

  function checkName(value) {
    return (
      {
        pass: 'Yes',
        blocked: 'No',
        unknown: 'Not sure',
      }[value] || 'Not answered'
    );
  }

  function singleLine(value, fallback) {
    return value.trim().replace(/\s+/g, ' ') || fallback;
  }

  function reviewFields(state) {
    const data = state.data;
    const result = recommend(data);
    const proposal = proposalLevel(data);
    const scoreIsReady =
      proposal !== undefined &&
      ['ready', 'provisional'].includes(result.status);
    const statusText = {
      ready: 'Ready',
      provisional: 'Needs review',
      pending: 'More information needed',
      action: 'Next action',
    }[result.status];
    const scoreResult = scoreIsReady
      ? `<div class="rubric-review-result__score">
          <div class="rubric-score-circle" role="img" aria-label="Overall customization level ${escapeHtml(
            levelName(proposal),
          )}">
            <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
              <circle class="rubric-score-circle__track" cx="60" cy="60" r="52"></circle>
              <circle class="rubric-score-circle__progress" cx="60" cy="60" r="52" transform="rotate(-90 60 60)" stroke-dasharray="${SCORE_CIRCUMFERENCE}" stroke-dashoffset="${SCORE_CIRCUMFERENCE}" data-score-progress data-circumference="${SCORE_CIRCUMFERENCE}"></circle>
            </svg>
            <span class="rubric-score-circle__value" data-score-count data-score-target="${proposal}" aria-hidden="true">L0</span>
          </div>
          <div class="rubric-review-result__details">
            <p class="rubric-score-label">Overall customization level</p>
            <h3 id="rubric-result-heading">${escapeHtml(
              LEVELS[proposal][0],
            )}</h3>
            <p class="rubric-score-status">${statusText}</p>
            ${
              result.level !== undefined
                ? `<p class="rubric-score-recommendation"><span>Lowest reuse level that works</span><strong>${levelName(
                    result.level,
                  )}</strong></p>`
                : ''
            }
            <p>${escapeHtml(result.message)}</p>
          </div>
        </div>`
      : `<div class="rubric-review-result__pending">
          <h3 id="rubric-result-heading">${statusText}</h3>
          <p>${escapeHtml(result.message)}</p>
          ${
            result.status === 'pending'
              ? `<p class="rubric-score-pending">The overall customization level will appear when you finish the assessment.${
                  proposal !== undefined
                    ? ` Proposed so far: ${escapeHtml(levelName(proposal))}.`
                    : ''
                }</p>`
              : ''
          }
        </div>`;
    const evidenceRows = appliesToUI(data)
      ? `<div class="rubric-review-section">
          <h3>Reuse checks</h3>
          <dl class="rubric-review-list">${REUSE_LEVELS.map(level => {
            const answer = data.reuse[level];
            return `<div class="rubric-review-row"><dt>L${level} · ${
              LEVELS[level][0]
            }</dt><dd>User goal: ${checkName(answer.ux)}; target release: ${checkName(
              answer.engineering,
            )}${
              answer.evidence.trim()
                ? `<br>${escapeHtml(answer.evidence.trim())}`
                : ''
            }</dd></div>`;
          }).join('')}</dl>
        </div>`
      : '';
    const gapSummary = data.gap
      ? `<div class="rubric-review-row"><dt>Missing feature and next step</dt><dd>${
          GAPS.find(([value]) => value === data.gap)?.[1] || data.gap
        }${
          data.action
            ? ` · ${
                {
                  accept: 'Accept',
                  wait: 'Wait',
                  workaround: 'Workaround',
                  compose: 'Product-specific UI',
                }[data.action] || data.action
              }`
            : ''
        }${
          data.nextEvidence ? `<br>${escapeHtml(data.nextEvidence.trim())}` : ''
        }</dd></div>`
      : '';
    const tradeoff = data.tradeoff.trim()
      ? `<div class="rubric-review-row"><dt>Accepted limitation</dt><dd>${escapeHtml(
          data.tradeoff.trim(),
        )}</dd></div>`
      : '';
    const ownership = data.revalidation.trim()
      ? `<div class="rubric-review-row"><dt>What to retest each release</dt><dd>${escapeHtml(
          data.revalidation.trim(),
        )}</dd></div>`
      : '';

    return `<div class="rubric-review">
      <section class="rubric-review-result" aria-labelledby="rubric-result-heading">
        ${scoreResult}
      </section>
      <dl class="rubric-review-list">
        <div class="rubric-review-row"><dt>Goal and starting point</dt><dd>${escapeHtml(
          data.goal || 'Not entered',
        )}${
          data.entry ? `<br>Starts at: ${escapeHtml(data.entry)}` : ''
        }</dd></div>
        <div class="rubric-review-row"><dt>Target release</dt><dd>${escapeHtml(
          data.release || 'Not entered',
        )}</dd></div>
        ${gapSummary}
        ${tradeoff}
        ${ownership}
      </dl>
      ${evidenceRows}
      <section class="rubric-record" aria-labelledby="rubric-record-heading">
        <h3 id="rubric-record-heading">ADR draft</h3>
        <pre class="rubric-record-preview">${escapeHtml(
          markdownRecord(state),
        )}</pre>
      </section>
      <div class="rubric-copy">
        <button class="rubric-button" type="button" data-action="copy">Copy ADR draft (Markdown)</button>
        <span class="rubric-copy-status" aria-live="polite">${escapeHtml(
          state.copyMessage || '',
        )}</span>
      </div>
    </div>`;
  }

  function getSteps(data) {
    const steps = [{ id: 'context', title: 'Context' }];
    if (data.owner !== 'intake' && data.owner !== 'backend') {
      steps.push({ id: 'reuse', title: 'Reuse' });
      if (hasGap(data)) steps.push({ id: 'gap', title: 'Gap' });
      steps.push({ id: 'proposal', title: 'Proposal' });
    }
    steps.push({ id: 'review', title: 'Review' });
    return steps;
  }

  function stepperMarkup(steps, activeStep) {
    const activeIndex = Math.max(
      0,
      steps.findIndex(step => step.id === activeStep),
    );
    return `<nav class="rubric-stepper" aria-label="Assessment steps"><ol>${steps
      .map(
        (step, index) => `
      <li class="${index === activeIndex ? 'is-current' : ''}${
        index < activeIndex ? ' is-complete' : ''
      }">
        <button type="button" data-step="${step.id}"${
          index === activeIndex ? ' aria-current="step"' : ''
        }>
          <span class="rubric-stepper__marker" aria-hidden="true">${
            index + 1
          }</span>
          <span class="rubric-stepper__label">${step.title}</span>
        </button>
      </li>`,
      )
      .join('')}</ol></nav>`;
  }

  function stepContent(state, step) {
    const data = state.data;
    if (step.id === 'context') return contextFields(data);
    if (step.id === 'reuse') return reuseFields(data);
    if (step.id === 'gap') return gapFields(data);
    if (step.id === 'proposal') return proposalFields(data);
    return reviewFields(state);
  }

  function markdownRecord(state) {
    const data = state.data;
    const recommendation = recommend(data);
    const proposal = proposalLevel(data);
    const productFit =
      {
        existing: 'The workflow uses existing Portal screens',
        mixed: 'The workflow uses existing screens and adds UI',
        intake: 'Plugin Factory needs to review this new workflow',
        backend: 'This is a backend-only change. Assess its UI separately.',
      }[data.owner] || '[Product fit not selected]';
    const recommendationText =
      recommendation.level !== undefined
        ? `${
            recommendation.status === 'ready'
              ? 'Recommended'
              : 'Recommendation to review'
          } ${levelName(recommendation.level)}. ${singleLine(
            recommendation.message,
            '[Recommendation details]',
          )}`
        : `${
            recommendation.status === 'action'
              ? 'Next action'
              : 'More information needed'
          }: ${singleLine(recommendation.message, '[Recommendation details]')}`;
    const surfaceDescription = {
      stock: 'existing built-in UI',
      composed: 'a page built from existing components',
      bespoke: 'custom UI',
    }[data.surface];
    const proposed =
      proposal !== undefined
        ? `${levelName(proposal)} (${surfaceDescription}; user journey level L${
            data.journey
          }${data.plugin ? '; new frontend plugin' : ''})`
        : '[Describe the proposed implementation]';
    const cell = value =>
      singleLine(value, 'Not assessed').replace(/\|/g, '\\|');
    const localDate = new Date();
    const date = [
      localDate.getFullYear(),
      String(localDate.getMonth() + 1).padStart(2, '0'),
      String(localDate.getDate()).padStart(2, '0'),
    ].join('-');
    const alternatives = appliesToUI(data)
      ? [
          '| Level | Alternative | User-goal check | Target-release check | Evidence if it fails |',
          '| --- | --- | --- | --- | --- |',
          ...REUSE_LEVELS.map(level => {
            const answer = data.reuse[level];
            return `| L${level} | ${LEVELS[level][0]} | ${checkName(
              answer.ux,
            )} | ${checkName(answer.engineering)} | ${cell(answer.evidence)} |`;
          }),
        ].join('\n')
      : `${productFit}. UI reuse options were not assessed.`;
    const proposalComparison =
      proposal !== undefined ? `\n\nProposed implementation: ${proposed}.` : '';
    const gap = data.gap
      ? [
          `**Gap:** ${
            GAPS.find(([value]) => value === data.gap)?.[1] || data.gap
          }`,
          `**Owner:** ${cell(data.gapOwner)}`,
          `**Next action:** ${
            {
              accept: 'Use available UI and accept its limitation',
              wait: 'Wait for the fix',
              workaround: 'Use a temporary workaround',
              compose: 'Build UI for this product-specific task',
            }[data.action] ||
            (data.gap === 'wiring'
              ? 'Enable it or complete the migration, then check reuse again'
              : 'Not selected')
          }`,
          `**Tracking reference or release:** ${cell(data.nextEvidence)}`,
          `**Completion or removal check:** ${cell(data.gapExit)}`,
        ].join('\n\n')
      : 'No gap or workaround recorded.';
    return [
      `# ADR-XXX: ${singleLine(data.goal, '[Decision title]')}`,
      '',
      '**Audience:** [common, host, or third-party]',
      '**Status:** Proposed',
      `**Date:** ${date}`,
      '**Deciders:** [Name the decision-makers]',
      '',
      '## Context',
      '',
      `Users need to ${singleLine(
        data.goal,
        '[describe the user goal]',
      )}. They start at ${singleLine(
        data.entry,
        '[entry point]',
      )}. These pages or forms own the steps: ${singleLine(
        data.owningSurface,
        '[pages, tabs, forms, and handoffs]',
      )}. Target RHDH release: ${singleLine(
        data.release,
        '[target release]',
      )}. ${productFit}.`,
      '',
      '## Alternatives Considered',
      '',
      alternatives,
      '',
      '## Decision',
      '',
      `${recommendationText}${proposalComparison}`,
      '',
      `Registration and rendering: ${singleLine(
        data.registrationRendering,
        '[Say how the app enables it and what users will see]',
      )}.`,
      '',
      '## Consequences',
      '',
      `- UI owner: ${singleLine(
        data.uiOwner,
        '[Owning team]',
      )}. UI to maintain: ${singleLine(
        data.customUI,
        '[Describe the UI the team will maintain]',
      )}.`,
      `- Retest on each supported RHDH release: ${singleLine(
        data.revalidation,
        '[Retest plan]',
      )}.`,
      `- Removal or replacement affects: ${singleLine(
        data.removalImpact,
        '[Removal impact]',
      )}.`,
      `- Accepted limitation or cost: ${singleLine(
        data.tradeoff,
        '[Describe the accepted limitation or cost]',
      )}.`,
      '',
      '### Gap and follow-up',
      '',
      gap,
      '',
      '## Related',
      '',
      '- [Add related ADRs, if applicable]',
    ].join('\n');
  }

  function captureFocus(root) {
    const active = document.activeElement;
    if (!active || !root.contains(active)) return null;
    const stepButton = active.closest('.rubric-stepper button[data-step]');
    if (stepButton) return { kind: 'step', value: stepButton.dataset.step };
    const actionButton = active.closest('button[data-action]');
    if (actionButton)
      return { kind: 'action', value: actionButton.dataset.action };
    if (!active.dataset.field) return null;
    let start = null;
    let end = null;
    try {
      start = active.selectionStart;
      end = active.selectionEnd;
    } catch (_error) {
      // Radio, checkbox, and select controls do not expose a text selection.
    }
    return {
      field: active.dataset.field,
      level: active.dataset.level,
      property: active.dataset.property,
      value: active.value,
      type: active.type,
      start,
      end,
    };
  }

  function restoreFocus(root, focus) {
    if (!focus) return;
    if (focus.kind === 'step') {
      [...root.querySelectorAll('.rubric-stepper button[data-step]')]
        .find(element => element.dataset.step === focus.value)
        ?.focus({ preventScroll: true });
      return;
    }
    if (focus.kind === 'action') {
      [...root.querySelectorAll('button[data-action]')]
        .find(element => element.dataset.action === focus.value)
        ?.focus({ preventScroll: true });
      return;
    }
    const candidates = [...root.querySelectorAll('[data-field]')].filter(
      element =>
        element.dataset.field === focus.field &&
        (focus.level || '') === (element.dataset.level || '') &&
        (focus.property || '') === (element.dataset.property || ''),
    );
    const target = candidates.find(
      element => element.type !== 'radio' || element.value === focus.value,
    );
    if (!target) return;
    target.focus({ preventScroll: true });
    if (
      focus.start !== null &&
      typeof target.setSelectionRange === 'function'
    ) {
      try {
        target.setSelectionRange(focus.start, focus.end);
      } catch (_error) {
        // Some input types do not support selection ranges.
      }
    }
  }

  function focusWizardTop(root, activeStep) {
    root.scrollIntoView({ block: 'start' });
    [...root.querySelectorAll('.rubric-stepper button[data-step]')]
      .find(button => button.dataset.step === activeStep)
      ?.focus({ preventScroll: true });
  }

  function animateScore(root, state) {
    if (state.scoreAnimationFrame !== undefined) {
      cancelAnimationFrame(state.scoreAnimationFrame);
      state.scoreAnimationFrame = undefined;
    }
    const counter = root.querySelector('[data-score-count]');
    const progressRing = root.querySelector('[data-score-progress]');
    if (!counter || !progressRing) return;

    const target = Number(counter.dataset.scoreTarget);
    const circumference = Number(progressRing.dataset.circumference);
    const setScore = value => {
      counter.textContent = `L${value}`;
      progressRing.style.strokeDashoffset = String(
        circumference * (1 - value / 6),
      );
    };
    const finish = () => setScore(target);

    if (state.lastAnimatedScore === target) {
      finish();
      return;
    }
    state.lastAnimatedScore = target;

    if (
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      finish();
      return;
    }

    const duration = 950;
    const startedAt = performance.now();
    const tick = now => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const score = target * eased;
      counter.textContent = `L${Math.floor(score)}`;
      progressRing.style.strokeDashoffset = String(
        circumference * (1 - score / 6),
      );
      if (progress < 1) {
        state.scoreAnimationFrame = window.requestAnimationFrame(tick);
      } else {
        state.scoreAnimationFrame = undefined;
        finish();
      }
    };
    state.scoreAnimationFrame = window.requestAnimationFrame(tick);
  }

  function render(root, state, preserveFocus = false) {
    const focus = preserveFocus ? captureFocus(root) : null;
    const steps = getSteps(state.data);
    if (!steps.some(step => step.id === state.step)) state.step = 'context';
    const activeIndex = steps.findIndex(step => step.id === state.step);
    const step = steps[activeIndex];
    const previous = steps[activeIndex - 1];
    const next = steps[activeIndex + 1];
    if (step.id !== 'review' && state.scoreAnimationFrame !== undefined) {
      cancelAnimationFrame(state.scoreAnimationFrame);
      state.scoreAnimationFrame = undefined;
    }
    if (step.id !== 'review') state.lastAnimatedScore = undefined;
    const footer = `<footer class="rubric-footer">
      <button class="rubric-button rubric-button--secondary" type="button" data-step="${
        previous ? previous.id : ''
      }"${previous ? '' : ' disabled'}>Back</button>
      ${
        next
          ? `<button class="rubric-button" type="button" data-step="${next.id}">Continue to ${next.title}</button>`
          : ''
      }
    </footer>`;
    root.innerHTML = `${stepperMarkup(
      steps,
      state.step,
    )}<section class="rubric-step" aria-label="${step.title}">${stepContent(
      state,
      step,
    )}</section>${footer}`;
    restoreFocus(root, focus);
    if (step.id === 'review') animateScore(root, state);
  }

  function setField(data, element) {
    const field = element.dataset.field;
    let value = element.type === 'checkbox' ? element.checked : element.value;
    if (field === 'reuse') {
      const level = Number(element.dataset.level);
      const property = element.dataset.property;
      data.reuse[level] = { ...data.reuse[level], [property]: value };
      return;
    }
    if (field === 'journey') value = value === '' ? '' : Number(value);
    if (field === 'fallback') value = value === '' ? '' : Number(value);
    if (field === 'gap') {
      data.gap = value;
      data.action = value === 'domain' ? 'compose' : '';
      data.fallback = '';
      data.nextEvidence = '';
      data.tradeoff = '';
      return;
    }
    if (field === 'action') {
      data.action = value;
      data.nextEvidence = '';
      data.tradeoff = '';
      return;
    }
    data[field] = value;
  }

  async function copyRecord(state) {
    const text = markdownRecord(state);
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    if (!copied) throw new Error('Clipboard copy was blocked');
  }

  function initialize() {
    const root = document.getElementById('ui-decision-rubric');
    if (!root || root.dataset.initialized === 'true') return;
    root.dataset.initialized = 'true';
    const state = window[GLOBAL_KEY] || {};
    state.data = normalizeAssessment(state.data);
    state.step ||= 'context';
    state.copyMessage ||= '';
    window[GLOBAL_KEY] = state;
    render(root, state);

    root.addEventListener('input', event => {
      const control = event.target.closest('[data-field]');
      if (!control || !['INPUT', 'TEXTAREA'].includes(control.tagName)) return;
      if (control.type === 'radio' || control.type === 'checkbox') return;
      setField(state.data, control);
      if (state.step === 'review') render(root, state, true);
    });

    root.addEventListener('change', event => {
      const control = event.target.closest('[data-field]');
      if (!control) return;
      setField(state.data, control);
      state.copyMessage = '';
      if (control.type === 'text' || control.tagName === 'TEXTAREA') return;
      render(root, state, true);
    });

    root.addEventListener('click', async event => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'copy') {
        try {
          await copyRecord(state);
          state.copyMessage = 'ADR draft copied.';
        } catch (_error) {
          state.copyMessage =
            'Could not copy. Select and copy the ADR draft manually.';
        }
        render(root, state, true);
        return;
      }
      const step = event.target.closest('[data-step]')?.dataset.step;
      if (step && getSteps(state.data).some(item => item.id === step)) {
        state.step = step;
        render(root, state);
        focusWizardTop(root, state.step);
      }
    });
  }

  initialize();
  if (typeof document$ !== 'undefined') document$.subscribe(initialize);
})();
