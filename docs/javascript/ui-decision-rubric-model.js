(() => {
  'use strict';

  const LEVELS = [
    [
      'Change configuration',
      'Try settings or metadata for an existing feature, or add a filter.',
    ],
    [
      'Reuse a built-in page',
      'Use the existing page and navigation for the full task.',
    ],
    [
      'Reuse a sub-page or replace a part',
      'Look for an existing sub-page or a supported way to replace one part.',
    ],
    [
      'Add UI to an existing page',
      'Check whether the page accepts a tab, card, action, or widget.',
    ],
    [
      'Build a page from built-in components',
      'Reuse Backstage UI components, then maintain the page you build.',
    ],
    [
      'Build custom UI',
      'Maintain custom interactions, visuals, or components.',
    ],
    [
      'Create a frontend plugin',
      'Maintain plugin packaging, releases, and upgrades.',
    ],
  ];
  const REUSE_LEVELS = [0, 1, 2, 3];
  const JOURNEY_LEVELS = [0, 1, 2, 3, 4];
  const CHECKS = [
    ['pass', 'Yes'],
    ['blocked', 'No'],
    ['unknown', 'Not sure'],
  ];
  const OWNERS = [
    {
      value: 'existing',
      label: 'All steps fit in existing Portal screens',
      definition:
        'Each step can use an existing screen. You may still need a change, such as a new template filter.',
    },
    {
      value: 'mixed',
      label: 'Some steps fit existing screens; others need new UI',
      definition:
        'For example, users start on an entity page, then need a new workbench to review quality findings.',
    },
    {
      value: 'intake',
      label: 'No existing Portal screen fits this workflow',
      definition:
        'For example, the Portal has no screen to submit, review, or approve requests in a new workflow.',
    },
    {
      value: 'backend',
      label: 'This change affects only the backend',
      definition:
        'For example, a Catalog processor adds data to entities without adding a screen or control.',
    },
  ];
  const GAPS = [
    ['wiring', 'Feature not enabled or migration incomplete'],
    ['version', 'Feature needs a newer RHDH release'],
    ['slot', 'Page cannot accept this UI'],
    ['primitive', 'No reusable UI component'],
    ['domain', 'New product-specific interaction'],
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
        !data.owningSurface.trim() && 'pages, tabs, forms, and handoffs',
        !data.release.trim() && 'target RHDH release',
        !data.owner && 'where users will do the work',
      ].filter(Boolean);
      return {
        status: 'pending',
        message: `Add ${missing.join(', ')} to start the assessment.`,
      };
    }
    if (data.owner === 'intake') {
      return {
        status: 'action',
        message: 'Ask Plugin Factory to review the new workflow.',
      };
    }
    if (data.owner === 'backend') {
      return {
        status: 'action',
        message:
          'Assess the backend change separately. Score the UI that shows its results.',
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
            message:
              'This is the first option that works for users and in the target release.',
          }
        : {
            level: candidate,
            status: 'provisional',
            message: `Check L${earlier}, or explain why you cannot use it and what you checked before choosing L${candidate}.`,
          };
    }
    if (unresolved.length) {
      return {
        status: 'pending',
        message: `Finish checking L${unresolved[0]}, or explain why you cannot use it and what you checked.`,
      };
    }
    if (data.gap === 'wiring') {
      return {
        status: 'action',
        message:
          'Enable the feature or finish the migration, then check the reuse options again.',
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
          message: `Use the available option and accept this limitation: ${tradeoff}`,
        };
      }
      return {
        status: 'pending',
        message:
          'Choose a reuse option that works in the target release. Describe the limitation the design reviewer accepts.',
      };
    }
    if (data.action === 'wait' && data.gap && data.gap !== 'domain') {
      if (!evidence) {
        return {
          status: 'pending',
          message:
            'Record the issue and deadline, or name the RHDH release that will include the fix.',
        };
      }
      return {
        status: 'action',
        message:
          data.gap === 'version'
            ? 'Wait for that RHDH release, then review the options again.'
            : 'Track the issue and review the options by the deadline.',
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
          'Explain the gap and why you chose this action. For a workaround, say when to remove it.',
      };
    }
    const level = proposalLevel(data);
    if (level === undefined || !data.revalidation.trim()) {
      return {
        status: 'pending',
        message: 'Describe the proposal and what the team must retest.',
      };
    }
    return {
      level,
      status: 'provisional',
      message:
        'Review the proposal with the UX owner for this workflow before building.',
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
