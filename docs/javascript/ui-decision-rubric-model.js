(() => {
  'use strict';

  const LEVELS = [
    [
      'Change configuration',
      'Try settings, metadata, or a filter on the existing extension.',
    ],
    [
      'Reuse a stock page',
      'Walk the whole page using its existing navigation.',
    ],
    [
      'Reuse a sub-page or swap a part',
      'Look for a stock sub-page or a way to replace one part.',
    ],
    [
      'Contribute to an existing surface',
      'Look for an input for your tab, card, action, or widget.',
    ],
    [
      'Compose a new surface',
      'Own a page or region built with stock components.',
    ],
    ['Build bespoke UI', 'Own the custom interaction, visuals, or components.'],
    [
      'Deliver a new plugin',
      'Own packaging, delivery, and upgrade coordination.',
    ],
  ];
  const REUSE_LEVELS = [0, 1, 2, 3];
  const JOURNEY_LEVELS = [0, 1, 2, 3, 4];
  const CHECKS = [
    ['pass', 'Pass'],
    ['blocked', 'Blocked'],
    ['unknown', 'Needs verification'],
  ];
  const OWNERS = [
    {
      value: 'existing',
      label: 'All steps fit in existing portal screens',
      definition:
        'Each step has a home, even if the screen needs a change such as a new template filter.',
    },
    {
      value: 'mixed',
      label: 'Some steps fit in existing screens and others need new UI',
      definition:
        'For example, users start on an existing entity page but need a new workbench to review quality findings.',
    },
    {
      value: 'intake',
      label: 'No existing portal screen fits any step',
      definition:
        'For example, the portal has nowhere to submit, review, or decide requests in a new approval workflow.',
    },
    {
      value: 'backend',
      label: 'This change only affects the backend',
      definition:
        'For example, a catalog processor enriches entity data without adding a screen or control.',
    },
  ];
  const GAPS = [
    ['wiring', 'Missing wiring or migration'],
    ['version', 'Version lag'],
    ['slot', 'Missing extension point'],
    ['primitive', 'Missing UI primitive'],
    ['domain', 'New domain interaction'],
  ];
  function blankAssessment() {
    return {
      goal: '',
      entry: '',
      owningSurface: '',
      release: '',
      owner: '',
      reuse: {
        0: { ux: '', engineering: '', evidence: '' },
        1: { ux: '', engineering: '', evidence: '' },
        2: { ux: '', engineering: '', evidence: '' },
        3: { ux: '', engineering: '', evidence: '' },
      },
      gap: '',
      action: '',
      fallback: '',
      nextEvidence: '',
      tradeoff: '',
      journey: '',
      surface: '',
      plugin: false,
      uiOwner: '',
      registrationRendering: '',
      customUI: '',
      revalidation: '',
      removalImpact: '',
      gapOwner: '',
      gapExit: '',
    };
  }

  function isBlocked(answer) {
    return answer.ux === 'blocked' || answer.engineering === 'blocked';
  }

  function contextComplete(data) {
    return Boolean(
      data.goal.trim() &&
        data.entry.trim() &&
        data.owningSurface.trim() &&
        data.release.trim() &&
        data.owner,
    );
  }

  function appliesToUI(data) {
    return data.owner === 'existing' || data.owner === 'mixed';
  }

  function hasGap(data) {
    return (
      contextComplete(data) &&
      appliesToUI(data) &&
      REUSE_LEVELS.every(level => {
        const answer = data.reuse[level];
        return isBlocked(answer) && answer.evidence.trim();
      })
    );
  }

  function proposalLevel(data) {
    if (data.journey === '' || !data.surface) return undefined;
    if (data.plugin) return 6;
    if (data.surface === 'bespoke') return 5;
    if (data.surface === 'composed') return 4;
    return data.journey;
  }

  function recommend(data) {
    if (!contextComplete(data)) {
      const missing = [
        !data.goal.trim() && 'user goal',
        !data.entry.trim() && 'starting point',
        !data.owningSurface.trim() && 'owning surface and handoffs',
        !data.release.trim() && 'target RHDH release',
        !data.owner && 'workflow fit',
      ].filter(Boolean);
      return {
        status: 'pending',
        message: `Add ${missing.join(', ')} to start the assessment.`,
      };
    }
    if (data.owner === 'intake') {
      return {
        status: 'action',
        message: 'Take the new journey to Plugin Factory intake.',
      };
    }
    if (data.owner === 'backend') {
      return {
        status: 'action',
        message:
          'Assess the backend work separately, then score the UI that presents its result.',
      };
    }

    const candidate = REUSE_LEVELS.find(level => {
      const answer = data.reuse[level];
      return answer.ux === 'pass' && answer.engineering === 'pass';
    });
    const unresolved = REUSE_LEVELS.filter(level => {
      const answer = data.reuse[level];
      return !isBlocked(answer) || !answer.evidence.trim();
    });
    if (candidate !== undefined) {
      const earlier = unresolved.find(level => level < candidate);
      return earlier === undefined
        ? {
            level: candidate,
            status: 'ready',
            message: 'This is the first option that passes both checks.',
          }
        : {
            level: candidate,
            status: 'provisional',
            message: `Verify L${earlier} or record its blocker and evidence before choosing L${candidate}.`,
          };
    }
    if (unresolved.length) {
      return {
        status: 'pending',
        message: `Finish checking L${unresolved[0]} or record its blocker and evidence.`,
      };
    }
    if (data.gap === 'wiring') {
      return {
        status: 'action',
        message: 'Fix the registration or migration and reassess reuse.',
      };
    }

    const evidence = data.nextEvidence.trim();
    const tradeoff = data.tradeoff.trim();
    if (data.action === 'accept' && data.gap) {
      const level = data.fallback;
      if (
        level !== '' &&
        data.reuse[level].engineering === 'pass' &&
        tradeoff
      ) {
        return {
          level,
          status: 'ready',
          message: `Use the available option with this accepted trade-off: ${tradeoff}`,
        };
      }
      return {
        status: 'pending',
        message:
          'Choose an available reuse option and describe the trade-off UX accepts.',
      };
    }
    if (data.action === 'wait' && data.gap && data.gap !== 'domain') {
      if (!evidence) {
        return {
          status: 'pending',
          message:
            'Record the issue and deadline, or name the target host release.',
        };
      }
      return {
        status: 'action',
        message:
          data.gap === 'version'
            ? 'Wait for the recorded host release and reassess.'
            : 'Track the recorded issue and reassess by the deadline.',
      };
    }

    const customAllowed =
      data.gap === 'domain'
        ? data.action === 'compose'
        : Boolean(data.gap && data.action === 'workaround' && evidence);
    if (!customAllowed || !tradeoff) {
      return {
        status: 'pending',
        message:
          'Record the gap and justify the next action, including an exit condition for a workaround.',
      };
    }
    const level = proposalLevel(data);
    if (level === undefined || !data.revalidation.trim()) {
      return {
        status: 'pending',
        message:
          'Describe the proposed implementation and what it would require the team to retest.',
      };
    }
    return {
      level,
      status: 'provisional',
      message:
        'Review the proposal and its justification with the UX journey owner before building.',
    };
  }

  window.UiDecisionRubric = {
    LEVELS,
    REUSE_LEVELS,
    JOURNEY_LEVELS,
    CHECKS,
    OWNERS,
    GAPS,
    blankAssessment,
    isBlocked,
    contextComplete,
    appliesToUI,
    hasGap,
    proposalLevel,
    recommend,
  };
})();
